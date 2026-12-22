import {
  classifyReturn,
  DEFAULT_DEAD_BAND,
  predictFlat,
  predictMajority,
  predictPersistence,
  returnFraction,
} from './baselines';

import type { Direction } from './baselines';

/**
 * Pure prediction + scoring for the measured experiment
 * (`docs/prediction-experiment.md` §6). No DB access — the hourly loop
 * (`cycle.ts`) reads `price_observations` and persists; this module only turns
 * a recent price window into next-hour baseline predictions and scores due ones.
 */

const HOUR_MS = 60 * 60 * 1000;

/** Trailing window the majority baseline trains on (7 days). Spec §12.3 open. */
export const MAJORITY_WINDOW_HOURS = 168;

/** USDT is a stablecoin (~$1) — direction is degenerate, so exclude it (spec §1). */
const EXCLUDED_COINGECKO_IDS: ReadonlySet<string> = new Set(['tether']);

/** Whether the experiment makes predictions for this coin at all. */
export function isPredictable(coingeckoId: string): boolean {
  return !EXCLUDED_COINGECKO_IDS.has(coingeckoId);
}

/** Canonical `model_version` identifiers for the three baselines (spec §5). */
export const BASELINE_VERSIONS = {
  flat: 'baseline-flat',
  persistence: 'baseline-persistence',
  majority: 'baseline-majority',
} as const;

/** The minimum an observation contributes here: its hour and price. */
export type ObservedPrice = {
  bucketTs: Date;
  price: number;
};

export type BaselinePrediction = {
  modelVersion: string;
  predictedClass: Direction;
};

export type PredictionScore = {
  actualClass: Direction;
  correct: boolean;
};

/**
 * Fractional returns between *adjacent* hourly observations (exactly 1h apart)
 * in an oldest→newest series. A return spanning a gap is dropped, never treated
 * as a 1h move — the gap discipline of spec §1/§11 (no silent forward-fill).
 */
export function hourlyReturns(recent: readonly ObservedPrice[]): number[] {
  const returns: number[] = [];
  for (let i = 1; i < recent.length; i += 1) {
    const prev = recent[i - 1];
    const curr = recent[i];
    if (prev === undefined || curr === undefined) {
      continue;
    }
    if (curr.bucketTs.getTime() - prev.bucketTs.getTime() === HOUR_MS) {
      returns.push(returnFraction(prev.price, curr.price));
    }
  }
  return returns;
}

/**
 * Baseline predictions for hour N+1 from the recent series ending at N. A model
 * is included only when it has the inputs it needs: flat always; persistence
 * iff the last two observations are the adjacent N-1 → N hours; majority iff the
 * window holds ≥1 adjacent return. No fabricated inputs.
 */
export function buildBaselinePredictions(
  recent: readonly ObservedPrice[],
  deadBand: number = DEFAULT_DEAD_BAND,
): BaselinePrediction[] {
  const predictions: BaselinePrediction[] = [
    { modelVersion: BASELINE_VERSIONS.flat, predictedClass: predictFlat() },
  ];

  const last = recent[recent.length - 1];
  const prev = recent[recent.length - 2];
  if (
    last !== undefined &&
    prev !== undefined &&
    last.bucketTs.getTime() - prev.bucketTs.getTime() === HOUR_MS
  ) {
    predictions.push({
      modelVersion: BASELINE_VERSIONS.persistence,
      predictedClass: predictPersistence(
        returnFraction(prev.price, last.price),
        deadBand,
      ),
    });
  }

  const windowReturns = hourlyReturns(recent);
  if (windowReturns.length > 0) {
    predictions.push({
      modelVersion: BASELINE_VERSIONS.majority,
      predictedClass: predictMajority(windowReturns, deadBand),
    });
  }

  return predictions;
}

/**
 * Score a due prediction against the realized price at its target hour.
 * `basePrice` is price[N] as stored when the prediction was made.
 */
export function scorePrediction(
  basePrice: number,
  actualPrice: number,
  predictedClass: Direction,
  deadBand: number = DEFAULT_DEAD_BAND,
): PredictionScore {
  const actualClass = classifyReturn(
    returnFraction(basePrice, actualPrice),
    deadBand,
  );
  return { actualClass, correct: predictedClass === actualClass };
}
