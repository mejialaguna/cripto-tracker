import { and, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { assets, predictions } from '@/lib/db/schema';
import { getHourlyRange } from '@/lib/prices/read';

import {
  buildCoinForecast,
  forecastAsOf,
  VOLATILITY_WINDOW_HOURS,
} from './forecast';
import { LOGISTIC_VERSION } from './model-backtest';
import { BASELINE_VERSIONS } from './predict';

import type { Direction } from './baselines';
import type { CoinForecast } from './forecast';

/**
 * Read side of the measured experiment (`docs/prediction-experiment.md` §9) —
 * the honest scoreboard. Reports, per coin, each model's out-of-sample accuracy
 * vs the baselines and its recent calls. Accuracy is `null` until a prediction
 * has been scored (its target hour arrived), so "no data yet" is a first-class,
 * truthful state rather than a fake 0%.
 */

const RECENT_PER_COIN = 9;

const HOUR_MS = 60 * 60 * 1000;
const QUOTE = 'usd';

export type ModelScore = {
  modelVersion: string;
  made: number;
  scored: number;
  correct: number;
  /** Correct / scored as a percent; `null` until at least one is scored. */
  accuracyPct: number | null;
};

export type ScoredPrediction = {
  modelVersion: string;
  targetBucketTs: Date;
  predictedClass: Direction;
  actualClass: Direction | null;
  correct: boolean | null;
};

export type CoinScoreboard = {
  assetId: number;
  symbol: string;
  name: string;
  models: ModelScore[];
  recent: ScoredPrediction[];
};

/** Out-of-sample accuracy — `null` (not 0) when nothing has been scored yet. */
export function accuracyPct(correct: number, scored: number): number | null {
  return scored === 0 ? null : (correct / scored) * 100;
}

export async function getScoreboard(): Promise<CoinScoreboard[]> {
  const statRows = await db
    .select({
      assetId: predictions.assetId,
      symbol: assets.symbol,
      name: assets.name,
      modelVersion: predictions.modelVersion,
      made: sql<number>`count(*)::int`,
      scored: sql<number>`count(${predictions.actualClass})::int`,
      correct: sql<number>`count(*) filter (where ${predictions.correct})::int`,
    })
    .from(predictions)
    .innerJoin(assets, eq(assets.id, predictions.assetId))
    .groupBy(
      predictions.assetId,
      assets.symbol,
      assets.name,
      predictions.modelVersion,
    );

  const recentRows = await db
    .select({
      assetId: predictions.assetId,
      modelVersion: predictions.modelVersion,
      targetBucketTs: predictions.targetBucketTs,
      predictedClass: predictions.predictedClass,
      actualClass: predictions.actualClass,
      correct: predictions.correct,
    })
    .from(predictions)
    .orderBy(desc(predictions.targetBucketTs), predictions.modelVersion)
    .limit(120);

  const byCoin = new Map<number, CoinScoreboard>();
  for (const row of statRows) {
    let coin = byCoin.get(row.assetId);
    if (coin === undefined) {
      coin = {
        assetId: row.assetId,
        symbol: row.symbol,
        name: row.name,
        models: [],
        recent: [],
      };
      byCoin.set(row.assetId, coin);
    }
    coin.models.push({
      modelVersion: row.modelVersion,
      made: row.made,
      scored: row.scored,
      correct: row.correct,
      accuracyPct: accuracyPct(row.correct, row.scored),
    });
  }

  // recentRows is newest-first, so capping per coin keeps each coin's latest.
  for (const row of recentRows) {
    const coin = byCoin.get(row.assetId);
    if (coin === undefined || coin.recent.length >= RECENT_PER_COIN) {
      continue;
    }
    coin.recent.push({
      modelVersion: row.modelVersion,
      targetBucketTs: row.targetBucketTs,
      predictedClass: row.predictedClass,
      actualClass: row.actualClass,
      correct: row.correct,
    });
  }

  const scoreboard = [...byCoin.values()];
  for (const coin of scoreboard) {
    coin.models.sort((a, b) => a.modelVersion.localeCompare(b.modelVersion));
  }
  scoreboard.sort((a, b) => a.symbol.localeCompare(b.symbol));
  return scoreboard;
}

export type SharedHourScore = Pick<ModelScore, 'scored' | 'correct'> & {
  symbol: string;
  modelVersion: string;
};

/**
 * Scores per coin and model, counting only the hours for which the logistic and
 * every baseline have a scored prediction. The models started at different
 * times, so accuracy over all their hours is not a fair comparison.
 */
export async function getSharedHourScores(): Promise<SharedHourScore[]> {
  const versions = [LOGISTIC_VERSION, ...Object.values(BASELINE_VERSIONS)];
  const isScored = and(
    inArray(predictions.modelVersion, versions),
    eq(predictions.quoteCurrency, QUOTE),
    isNotNull(predictions.actualClass),
  );
  const sharedHours = db
    .select({
      assetId: predictions.assetId,
      targetBucketTs: predictions.targetBucketTs,
    })
    .from(predictions)
    .where(isScored)
    .groupBy(predictions.assetId, predictions.targetBucketTs)
    // The primary key allows one row per model and hour, so this means "all".
    .having(sql`count(*) = ${versions.length}`)
    .as('shared_hours');

  return db
    .select({
      symbol: assets.symbol,
      modelVersion: predictions.modelVersion,
      scored: sql<number>`count(*)::int`,
      correct: sql<number>`count(*) filter (where ${predictions.correct})::int`,
    })
    .from(predictions)
    .innerJoin(assets, eq(assets.id, predictions.assetId))
    .innerJoin(
      sharedHours,
      and(
        eq(sharedHours.assetId, predictions.assetId),
        eq(sharedHours.targetBucketTs, predictions.targetBucketTs),
      ),
    )
    .where(isScored)
    .groupBy(assets.symbol, predictions.modelVersion)
    .orderBy(assets.symbol, predictions.modelVersion);
}

/**
 * The shadow logistic's latest hour-ahead forecast for one coin. Reads the row
 * the hourly loop stored, so a page view never trains a model and the card
 * agrees with the scoreboard. Null when the loop has stored nothing recent — an
 * honest "no prediction" until it does.
 */
export async function getCoinForecast(
  assetId: number,
): Promise<CoinForecast | null> {
  const [row] = await db
    .select({
      targetHour: predictions.targetBucketTs,
      basePrice: predictions.basePrice,
      direction: predictions.predictedClass,
      probUp: predictions.probUp,
      probFlat: predictions.probFlat,
      probDown: predictions.probDown,
    })
    .from(predictions)
    .where(
      and(
        eq(predictions.modelVersion, LOGISTIC_VERSION),
        eq(predictions.assetId, assetId),
        eq(predictions.quoteCurrency, QUOTE),
      ),
    )
    .orderBy(desc(predictions.targetBucketTs))
    .limit(1);
  if (
    row === undefined ||
    row.probUp === null ||
    row.probFlat === null ||
    row.probDown === null
  ) {
    return null;
  }

  const asOf = forecastAsOf(row.targetHour);
  const recent = await getHourlyRange(
    assetId,
    new Date(asOf.getTime() - VOLATILITY_WINDOW_HOURS * HOUR_MS),
    asOf,
  );
  return buildCoinForecast(
    {
      targetHour: row.targetHour,
      basePrice: Number(row.basePrice),
      direction: row.direction,
      probabilities: {
        up: Number(row.probUp),
        flat: Number(row.probFlat),
        down: Number(row.probDown),
      },
    },
    recent,
    new Date(),
  );
}
