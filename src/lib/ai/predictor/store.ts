import { and, asc, eq, gt, gte, isNotNull, like, lte, or } from 'drizzle-orm';

import { env } from '@/env';
import { db } from '@/lib/db/client';
import {
  assets,
  modelVersions,
  predictions,
  predictorLessons,
} from '@/lib/db/schema';
import { returnFraction } from '@/lib/predictions/baselines';
import { AI_MODEL_KIND } from '@/lib/predictions/read';

import { predictorVersion, predictorVersionPrefixes } from './settings';

import type { CoinGuess } from './guess';
import type { LessonSet, PastGuess } from './record';
import type { Predictor } from './settings';

/** Database side of the AI predictors. */

const HOUR_MS = 60 * 60 * 1000;
const WEEK_MS = 7 * 24 * HOUR_MS;
const QUOTE = 'usd';

/**
 * Scored guesses for the 7 days up to `hour`, never later: those of both predictors,
 * and those that the same model made before with another effort or prompt.
 */
export async function getPastGuesses(hour: Date): Promise<PastGuess[]> {
  const madeBy: Record<string, PastGuess['madeBy']> = {
    [predictorVersion('learning')]: 'learning',
    [predictorVersion('plain')]: 'plain',
  };
  const rows = await db
    .select({
      symbol: assets.symbol,
      targetHour: predictions.targetBucketTs,
      modelVersion: predictions.modelVersion,
      predictedClass: predictions.predictedClass,
      probUp: predictions.probUp,
      probFlat: predictions.probFlat,
      probDown: predictions.probDown,
      basePrice: predictions.basePrice,
      actualPrice: predictions.actualPrice,
      actualClass: predictions.actualClass,
    })
    .from(predictions)
    .innerJoin(assets, eq(assets.id, predictions.assetId))
    .where(
      and(
        or(
          ...predictorVersionPrefixes().map((prefix) =>
            like(predictions.modelVersion, `${prefix}%`),
          ),
        ),
        eq(predictions.quoteCurrency, QUOTE),
        gt(predictions.targetBucketTs, new Date(hour.getTime() - WEEK_MS)),
        lte(predictions.targetBucketTs, hour),
        isNotNull(predictions.actualClass),
      ),
    )
    .orderBy(asc(predictions.targetBucketTs), asc(assets.symbol));

  return rows.flatMap((row) =>
    row.actualClass === null || row.actualPrice === null
      ? []
      : [
          {
            symbol: row.symbol,
            targetHour: row.targetHour,
            madeBy: madeBy[row.modelVersion] ?? 'earlier',
            predictedClass: row.predictedClass,
            // The AI predictors always save their chances.
            probabilities: {
              up: Number(row.probUp),
              flat: Number(row.probFlat),
              down: Number(row.probDown),
            },
            actualClass: row.actualClass,
            movedPct:
              returnFraction(Number(row.basePrice), Number(row.actualPrice)) *
              100,
          },
        ],
  );
}

/** The lessons of the 7 days before `hour`, oldest first; the last are in use. */
export async function getLessonSets(hour: Date): Promise<LessonSet[]> {
  return db
    .select({
      dataAsOf: predictorLessons.dataAsOf,
      lessons: predictorLessons.lessons,
    })
    .from(predictorLessons)
    .where(
      and(
        eq(predictorLessons.modelVersion, predictorVersion('learning')),
        gte(predictorLessons.dataAsOf, new Date(hour.getTime() - WEEK_MS)),
        lte(predictorLessons.dataAsOf, hour),
      ),
    )
    .orderBy(asc(predictorLessons.dataAsOf));
}

export async function saveLessons({
  dataAsOf,
  lessons,
}: LessonSet): Promise<void> {
  await db
    .insert(predictorLessons)
    .values({ modelVersion: predictorVersion('learning'), dataAsOf, lessons })
    .onConflictDoNothing();
}

export async function saveGuesses(
  predictor: Predictor,
  hour: Date,
  guesses: readonly CoinGuess[],
): Promise<void> {
  if (guesses.length === 0) {
    return;
  }
  const modelVersion = predictorVersion(predictor);
  await db
    .insert(modelVersions)
    .values({
      version: modelVersion,
      kind: AI_MODEL_KIND,
      status: 'shadow',
      params: {
        model: env.AI_PREDICTOR_MODEL,
        effort: env.AI_PREDICTOR_EFFORT,
        learnsFromPastGuesses: predictor === 'learning',
      },
      notes: 'Guesses live only: the model may already know older prices.',
    })
    .onConflictDoNothing({ target: modelVersions.version });
  await db
    .insert(predictions)
    .values(
      guesses.map(({ assetId, basePrice, predictedClass, probabilities }) => ({
        modelVersion,
        assetId,
        quoteCurrency: QUOTE,
        targetBucketTs: new Date(hour.getTime() + HOUR_MS),
        basePrice: String(basePrice),
        predictedClass,
        probUp: String(probabilities.up),
        probFlat: String(probabilities.flat),
        probDown: String(probabilities.down),
      })),
    )
    .onConflictDoNothing();
}
