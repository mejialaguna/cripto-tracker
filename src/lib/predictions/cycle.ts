import { and, eq, isNull } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { assets, modelVersions, predictions } from '@/lib/db/schema';
import { getHourlyRange } from '@/lib/prices/read';
import { TRACKED_COINS } from '@/lib/prices/tracked-coins';

import { FEATURE_NAMES } from './features';
import { LOGISTIC_VERSION, predictWithLogistic } from './model-backtest';
import {
  BASELINE_VERSIONS,
  buildBaselinePredictions,
  MAJORITY_WINDOW_HOURS,
  scorePrediction,
} from './predict';

import type { ObservedPrice } from './predict';

/**
 * The hourly predict/score loop (`docs/prediction-experiment.md` §6), run right
 * after collection records hour N. Thin DB orchestration over the pure logic in
 * `predict.ts`; the same untested-orchestration posture as `collectPrices`.
 */

const HOUR_MS = 60 * 60 * 1000;
const QUOTE = 'usd';

/** USDT is a stablecoin (~$1) — direction is degenerate, so exclude it (spec §1). */
const EXCLUDED_COINGECKO_IDS = new Set<string>(['tether']);

/** The logistic trains on all collected history, not just the baseline window. */
const HISTORY_START = new Date(0);

type PredictionInsert = typeof predictions.$inferInsert;

const MODEL_VERSIONS: (typeof modelVersions.$inferInsert)[] = [
  { version: BASELINE_VERSIONS.flat, kind: 'baseline' },
  { version: BASELINE_VERSIONS.persistence, kind: 'baseline' },
  { version: BASELINE_VERSIONS.majority, kind: 'baseline' },
  {
    version: LOGISTIC_VERSION,
    kind: 'logistic',
    status: 'shadow',
    params: {
      features: [...FEATURE_NAMES],
      windowHours: MAJORITY_WINDOW_HOURS,
      retrain: 'hourly-expanding-window',
    },
    notes:
      'Offline walk-forward beats baselines on balanced accuracy + log-loss on BTC/ETH; shadow until it clears the §7 gate live.',
  },
];

/**
 * Idempotently register every model version (baselines + the shadow logistic),
 * `shadow` by default. The logistic predicts and is scored alongside the
 * baselines but is never promoted until it clears the §7 gate live.
 */
export async function registerModelVersions(): Promise<void> {
  await db
    .insert(modelVersions)
    .values(MODEL_VERSIONS)
    .onConflictDoNothing({ target: modelVersions.version });
}

/**
 * Fill `actual_*` for every prediction that targeted hour N and is still open,
 * now that N's price is known. `basePrice` is per-row (the price when the
 * prediction was made), so any metric can be recomputed from stored values.
 */
async function scoreDuePredictions(
  assetId: number,
  targetBucketTs: Date,
  actualPrice: number,
): Promise<void> {
  const due = await db
    .select({
      modelVersion: predictions.modelVersion,
      basePrice: predictions.basePrice,
      predictedClass: predictions.predictedClass,
    })
    .from(predictions)
    .where(
      and(
        eq(predictions.assetId, assetId),
        eq(predictions.quoteCurrency, QUOTE),
        eq(predictions.targetBucketTs, targetBucketTs),
        isNull(predictions.actualPrice),
      ),
    );

  for (const row of due) {
    const { actualClass, correct } = scorePrediction(
      Number(row.basePrice),
      actualPrice,
      row.predictedClass,
    );
    await db
      .update(predictions)
      .set({ actualPrice: String(actualPrice), actualClass, correct })
      .where(
        and(
          eq(predictions.modelVersion, row.modelVersion),
          eq(predictions.assetId, assetId),
          eq(predictions.quoteCurrency, QUOTE),
          eq(predictions.targetBucketTs, targetBucketTs),
        ),
      );
  }
}

/** Insert this hour's N+1 predictions for a coin; idempotent on the composite PK. */
async function insertPredictions(
  assetId: number,
  targetBucketTs: Date,
  basePrice: number,
  recent: readonly ObservedPrice[],
): Promise<void> {
  const rows: PredictionInsert[] = buildBaselinePredictions(recent).map(
    (prediction) => ({
      modelVersion: prediction.modelVersion,
      assetId,
      quoteCurrency: QUOTE,
      targetBucketTs,
      basePrice: String(basePrice),
      predictedClass: prediction.predictedClass,
    }),
  );
  await db.insert(predictions).values(rows).onConflictDoNothing();
}

/**
 * Insert the shadow logistic's N+1 prediction for a coin, trained on its full
 * collected history. Skips silently when history is too thin/gappy to train or
 * build features (an honest "no prediction" this hour). Idempotent on the PK.
 */
async function insertLogisticPrediction(
  assetId: number,
  targetBucketTs: Date,
  basePrice: number,
  history: readonly ObservedPrice[],
): Promise<void> {
  const prediction = predictWithLogistic(history);
  if (prediction === null) {
    return;
  }
  await db
    .insert(predictions)
    .values({
      modelVersion: LOGISTIC_VERSION,
      assetId,
      quoteCurrency: QUOTE,
      targetBucketTs,
      basePrice: String(basePrice),
      predictedClass: prediction.predictedClass,
      probUp: String(prediction.probabilities.up),
      probFlat: String(prediction.probabilities.flat),
      probDown: String(prediction.probabilities.down),
    })
    .onConflictDoNothing();
}

/**
 * After collection records hour N: score the predictions that came due for N,
 * then predict N+1 for every baseline and the shadow logistic — per coin, USDT
 * excluded. A coin with no fresh price[N] is skipped (no silent fill). Reuses
 * the canonical hourly series so nothing is recomputed.
 */
export async function runPredictionCycle(bucketTs: Date): Promise<void> {
  await registerModelVersions();

  const targetBucketTs = new Date(bucketTs.getTime() + HOUR_MS);
  const windowStart = new Date(
    bucketTs.getTime() - MAJORITY_WINDOW_HOURS * HOUR_MS,
  );

  const assetRows = await db
    .select({ id: assets.id, coingeckoId: assets.coingeckoId })
    .from(assets);
  const assetIdByCoingeckoId = new Map(
    assetRows.map((row) => [row.coingeckoId, row.id] as const),
  );

  for (const coin of TRACKED_COINS) {
    if (EXCLUDED_COINGECKO_IDS.has(coin.coingeckoId)) {
      continue;
    }
    const assetId = assetIdByCoingeckoId.get(coin.coingeckoId);
    if (assetId === undefined) {
      continue;
    }

    const recent = await getHourlyRange(assetId, windowStart, bucketTs);
    const latest = recent[recent.length - 1];
    if (
      latest === undefined ||
      latest.bucketTs.getTime() !== bucketTs.getTime()
    ) {
      continue;
    }

    await scoreDuePredictions(assetId, bucketTs, latest.price);
    await insertPredictions(assetId, targetBucketTs, latest.price, recent);

    const history = await getHourlyRange(assetId, HISTORY_START, bucketTs);
    await insertLogisticPrediction(
      assetId,
      targetBucketTs,
      latest.price,
      history,
    );
  }
}
