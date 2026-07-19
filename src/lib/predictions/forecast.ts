import { dailyReturns, sampleStandardDeviation } from '@/lib/analysis/indicators';

import { FEATURE_LOOKBACK_HOURS } from './features';
import { predictWithLogistic } from './model-backtest';

import type { Direction } from './baselines';
import type { ObservedPrice } from './predict';

/**
 * Turns a coin's hourly series into a single, human-readable hour-ahead forecast
 * for its detail page: the shadow logistic's direction + calibrated
 * probabilities, plus a modeled 1-hour price range from recent volatility. Pure
 * — the read layer (`read.ts`) supplies the series and owns the DB.
 *
 * The live tail is often gappy (collection isn't continuous yet), so we forecast
 * from the most recent *contiguous* window rather than abstaining entirely, and
 * report the `asOf` hour so the staleness is explicit and honest.
 */

const HOUR_MS = 60 * 60 * 1000;

/** Hourly returns sampled for the typical-move band (± one standard deviation). */
const VOLATILITY_WINDOW_HOURS = 48;

export type CoinForecast = {
  /** The hour the forecast is made from (last hour with a contiguous window). */
  asOf: Date;
  /** The hour being predicted (`asOf` + 1h). */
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

/**
 * The latest index whose trailing FEATURE_LOOKBACK_HOURS+1 observations are
 * strictly hourly-contiguous, or -1 if none. Features (and so the model) need
 * that unbroken tail; scanning back from the end finds the freshest hour we can
 * still forecast from when the very latest observations are gappy.
 */
function latestContiguousEnd(series: readonly ObservedPrice[]): number {
  for (let end = series.length - 1; end >= FEATURE_LOOKBACK_HOURS; end -= 1) {
    let contiguous = true;
    for (let i = end - FEATURE_LOOKBACK_HOURS; i < end; i += 1) {
      const prev = series[i];
      const curr = series[i + 1];
      if (
        prev === undefined ||
        curr === undefined ||
        curr.bucketTs.getTime() - prev.bucketTs.getTime() !== HOUR_MS
      ) {
        contiguous = false;
        break;
      }
    }
    if (contiguous) {
      return end;
    }
  }
  return -1;
}

export function buildCoinForecast(
  series: readonly ObservedPrice[],
): CoinForecast | null {
  const end = latestContiguousEnd(series);
  const asOfPoint = end === -1 ? undefined : series[end];
  if (asOfPoint === undefined) {
    return null;
  }

  const trimmed = series.slice(0, end + 1);
  const prediction = predictWithLogistic(trimmed);
  if (prediction === null) {
    return null;
  }

  const basePrice = asOfPoint.price;
  const recentPrices = trimmed
    .slice(trimmed.length - (VOLATILITY_WINDOW_HOURS + 1))
    .map((point) => point.price);
  const sigma = sampleStandardDeviation(dailyReturns(recentPrices)) ?? 0;

  const { predictedClass, probabilities } = prediction;
  // Probability-weighted tilt: shrinks to ~0 on a near coin-flip, approaches
  // ± one typical hourly move only when the model is decisive.
  const tilt = (probabilities.up - probabilities.down) * sigma;

  return {
    asOf: asOfPoint.bucketTs,
    targetHour: new Date(asOfPoint.bucketTs.getTime() + HOUR_MS),
    basePrice,
    direction: predictedClass,
    probabilities,
    confidencePct: probabilities[predictedClass] * 100,
    targetPrice: basePrice * (1 + tilt),
    targetLow: basePrice * (1 - sigma),
    targetHigh: basePrice * (1 + sigma),
  };
}
