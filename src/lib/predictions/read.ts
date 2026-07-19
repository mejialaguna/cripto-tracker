import { desc, eq, sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { assets, predictions } from '@/lib/db/schema';

import type { Direction } from './baselines';

/**
 * Read side of the measured experiment (`docs/prediction-experiment.md` §9) —
 * the honest scoreboard. Reports, per coin, each model's out-of-sample accuracy
 * vs the baselines and its recent calls. Accuracy is `null` until a prediction
 * has been scored (its target hour arrived), so "no data yet" is a first-class,
 * truthful state rather than a fake 0%.
 */

const RECENT_PER_COIN = 9;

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
