import {
  dailyReturns,
  rangePosition,
  relativeStrengthIndex,
  sampleStandardDeviation,
  simpleMovingAverage,
} from '@/lib/analysis/indicators';

import type { ObservedPrice } from './predict';

/**
 * As-of-N feature engineering for the measured experiment
 * (`docs/prediction-experiment.md` §4). Pure — turns the trailing hourly window
 * ending at hour N into a fixed-length numeric vector using only prices at or
 * before N (no leakage). The learned model (`logistic.ts`) consumes these; the
 * backtest (`model-backtest.ts`) builds one per scoreable hour.
 */

const HOUR_MS = 60 * 60 * 1000;

/** Strictly-contiguous hours of history required before N to build features. */
export const FEATURE_LOOKBACK_HOURS = 24;

/** Ordered feature names — `buildFeatures` returns its vector in this order. */
export const FEATURE_NAMES = [
  'ret1',
  'ret3',
  'ret6',
  'ret12',
  'rsi14',
  'smaRatio12',
  'vol12',
  'rangePos24',
] as const;

function pctReturn(from: number, to: number): number {
  return from === 0 ? 0 : to / from - 1;
}

/**
 * Feature vector as-of hour N from `window` (oldest→newest, ending at N), or
 * null when the last FEATURE_LOOKBACK_HOURS+1 observations are not strictly
 * contiguous (each 1h apart). Indicators assume evenly-spaced samples, so a gap
 * degrades honestly to "no example" rather than a fabricated value.
 */
export function buildFeatures(
  window: readonly ObservedPrice[],
): number[] | null {
  const need = FEATURE_LOOKBACK_HOURS + 1; // 25 prices → 24 hourly returns
  if (window.length < need) {
    return null;
  }

  const tail = window.slice(window.length - need);
  for (let index = 1; index < tail.length; index += 1) {
    const prev = tail[index - 1];
    const curr = tail[index];
    if (
      prev === undefined ||
      curr === undefined ||
      curr.bucketTs.getTime() - prev.bucketTs.getTime() !== HOUR_MS
    ) {
      return null;
    }
  }

  const prices = tail.map((point) => point.price);
  const last = prices[prices.length - 1];
  if (last === undefined) {
    return null;
  }
  const lag = (offset: number): number => prices[prices.length - 1 - offset] ?? last;

  const rsi = relativeStrengthIndex(prices.slice(prices.length - 15), 14);
  const sma12 = simpleMovingAverage(prices, 12);
  // dailyReturns is generic close-to-close; on this hourly tail it yields the
  // last 12 hourly returns for the realized-volatility feature.
  const vol = sampleStandardDeviation(dailyReturns(prices.slice(prices.length - 13)));
  const window24 = prices.slice(prices.length - 24);
  const range = rangePosition(last, Math.min(...window24), Math.max(...window24));

  if (rsi === null || sma12 === null || vol === null) {
    return null;
  }

  return [
    pctReturn(lag(1), last),
    pctReturn(lag(3), last),
    pctReturn(lag(6), last),
    pctReturn(lag(12), last),
    rsi / 100 - 0.5,
    pctReturn(sma12, last),
    vol,
    (range ?? 50) / 100 - 0.5,
  ];
}
