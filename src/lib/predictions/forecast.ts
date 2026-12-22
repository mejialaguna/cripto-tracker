import { sampleStandardDeviation } from '@/lib/analysis/indicators';

import { hourlyReturns } from './predict';

import type { Direction } from './baselines';
import type { ObservedPrice } from './predict';

/**
 * Turns the shadow logistic's latest stored prediction into a human-readable
 * hour-ahead forecast for a coin's detail page, plus a modeled 1-hour price
 * range from recent volatility. The model itself is trained once an hour by
 * `cycle.ts`; nothing here trains. Pure — the read layer (`read.ts`) supplies
 * the inputs and owns the DB.
 */

const HOUR_MS = 60 * 60 * 1000;

/** Hourly returns sampled for the typical-move band (± one standard deviation). */
export const VOLATILITY_WINDOW_HOURS = 48;

/** A missed run or two still shows the last forecast; an older one is hidden. */
const MAX_FORECAST_AGE_MS = 24 * HOUR_MS;

/** A stored prediction, with its numerics already converted. */
export type StoredForecast = {
  targetHour: Date;
  basePrice: number;
  direction: Direction;
  probabilities: Record<Direction, number>;
};

export type CoinForecast = {
  /** The hour the forecast was made from (`targetHour` - 1h). */
  asOf: Date;
  /** The hour being predicted. */
  targetHour: Date;
  /** Price at `asOf` — the anchor the target and range are relative to. */
  basePrice: number;
  direction: Direction;
  probabilities: Record<Direction, number>;
  /** Probability of the predicted class, as a percent. */
  confidencePct: number;
  /** Point estimate: base tilted by the model's directional edge. */
  targetPrice: number;
  /** ± one standard deviation of recent hourly moves around the base price. */
  targetLow: number;
  targetHigh: number;
};

/** The hour a prediction was made from: one before the hour it targets. */
export function forecastAsOf(targetHour: Date): Date {
  return new Date(targetHour.getTime() - HOUR_MS);
}

/**
 * `recent` is the hourly series ending at the forecast's `asOf` hour. Returns
 * null when the prediction is too old to call a forecast, or when there aren't
 * enough adjacent hours to measure a typical move.
 */
export function buildCoinForecast(
  stored: StoredForecast,
  recent: readonly ObservedPrice[],
  now: Date,
): CoinForecast | null {
  const { targetHour, basePrice, direction, probabilities } = stored;
  const asOf = forecastAsOf(targetHour);
  if (now.getTime() - asOf.getTime() > MAX_FORECAST_AGE_MS) {
    return null;
  }

  const sigma = sampleStandardDeviation(hourlyReturns(recent));
  if (sigma === null) {
    return null;
  }

  // Probability-weighted tilt: shrinks to ~0 on a near coin-flip, approaches
  // ± one typical hourly move only when the model is decisive.
  const tilt = (probabilities.up - probabilities.down) * sigma;

  return {
    asOf,
    targetHour,
    basePrice,
    direction,
    probabilities,
    confidencePct: probabilities[direction] * 100,
    targetPrice: basePrice * (1 + tilt),
    targetLow: basePrice * (1 - sigma),
    targetHigh: basePrice * (1 + sigma),
  };
}
