import { and, eq, isNull } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { assets, modelVersions, predictions } from '@/lib/db/schema';
import { getHourlyRange } from '@/lib/prices/read';
import { TRACKED_COINS } from '@/lib/prices/tracked-coins';

import {
  BASELINE_VERSIONS,
  buildBaselinePredictions,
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

/** Trailing window the majority baseline trains on (7 days). Spec §12.3 open. */
const MAJORITY_WINDOW_HOURS = 168;

/** USDT is a stablecoin (~$1) — direction is degenerate, so exclude it (spec §1). */
const EXCLUDED_COINGECKO_IDS = new Set<string>(['tether']);

type PredictionInsert = typeof predictions.$inferInsert;

const BASELINE_MODELS: (typeof modelVersions.$inferInsert)[] = [
  { version: BASELINE_VERSIONS.flat, kind: 'baseline' },
  { version: BASELINE_VERSIONS.persistence, kind: 'baseline' },
  { version: BASELINE_VERSIONS.majority, kind: 'baseline' },
];

/** Idempotently register the baseline model versions (spec §5), `shadow` by default. */
export async function registerBaselines(): Promise<void> {
  await db
    .insert(modelVersions)
    .values(BASELINE_MODELS)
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
 * After collection records hour N: score the predictions that came due for N,
 * then predict N+1 for every baseline — per coin, USDT excluded. A coin with no
 * fresh price[N] is skipped (no silent fill). Reuses the canonical hourly series
 * so nothing is recomputed.
 */
export async function runPredictionCycle(bucketTs: Date): Promise<void> {
  await registerBaselines();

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
  }
}
