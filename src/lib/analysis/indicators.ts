/**
 * Pure technical-indicator math over a daily close series (oldest → newest).
 * No I/O — the analysis snapshot fetches the series and calls these. Each
 * returns null instead of a bogus number when history is too short, so a thin
 * dataset degrades honestly rather than inventing a signal.
 */

/** Mean of the last `period` values; null when there aren't that many. */
export function simpleMovingAverage(
  values: number[],
  period: number,
): number | null {
  if (period <= 0 || values.length < period) {
    return null;
  }
  const window = values.slice(values.length - period);
  return window.reduce((sum, value) => sum + value, 0) / period;
}

/** Consecutive close-to-close returns (as fractions); empty with < 2 points. */
export function dailyReturns(closes: number[]): number[] {
  const returns: number[] = [];
  for (let index = 1; index < closes.length; index += 1) {
    const previous = closes[index - 1];
    const current = closes[index];
    if (previous === undefined || current === undefined || previous === 0) {
      continue;
    }
    returns.push(current / previous - 1);
  }
  return returns;
}

/** Sample standard deviation; null with fewer than two values. */
export function sampleStandardDeviation(values: number[]): number | null {
  if (values.length < 2) {
    return null;
  }
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance =
    values.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
    (values.length - 1);
  return Math.sqrt(variance);
}

/**
 * Wilder's Relative Strength Index over `period` closes (default 14); null
 * without a full period-plus-one of history, 100 when there are no losses.
 */
export function relativeStrengthIndex(
  closes: number[],
  period = 14,
): number | null {
  if (closes.length < period + 1) {
    return null;
  }

  let gainSum = 0;
  let lossSum = 0;
  for (let index = 1; index <= period; index += 1) {
    const previous = closes[index - 1];
    const current = closes[index];
    if (previous === undefined || current === undefined) {
      return null;
    }
    const change = current - previous;
    if (change >= 0) {
      gainSum += change;
    } else {
      lossSum -= change;
    }
  }

  let averageGain = gainSum / period;
  let averageLoss = lossSum / period;
  for (let index = period + 1; index < closes.length; index += 1) {
    const previous = closes[index - 1];
    const current = closes[index];
    if (previous === undefined || current === undefined) {
      return null;
    }
    const change = current - previous;
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? -change : 0;
    averageGain = (averageGain * (period - 1) + gain) / period;
    averageLoss = (averageLoss * (period - 1) + loss) / period;
  }

  if (averageLoss === 0) {
    return 100;
  }
  const relativeStrength = averageGain / averageLoss;
  return 100 - 100 / (1 + relativeStrength);
}

/** Where `value` sits in the [low, high] band as a 0–100 percent; null if degenerate. */
export function rangePosition(
  value: number,
  low: number,
  high: number,
): number | null {
  if (high <= low) {
    return null;
  }
  return ((value - low) / (high - low)) * 100;
}

export type PriceLevel = { price: number; touches: number };

/**
 * Approximate support/resistance: bucket closes into ~1%-of-average bands and
 * return the most-touched (≥3) levels, most-touched first. A crude price-density
 * proxy, not order-book depth.
 */
export function priceLevels(closes: number[], maxLevels = 5): PriceLevel[] {
  if (closes.length === 0) {
    return [];
  }
  const average = closes.reduce((sum, value) => sum + value, 0) / closes.length;
  const bucketSize = average * 0.01;
  if (bucketSize <= 0) {
    return [];
  }

  const touchesByLevel = new Map<number, number>();
  for (const close of closes) {
    const level = Math.round(close / bucketSize) * bucketSize;
    touchesByLevel.set(level, (touchesByLevel.get(level) ?? 0) + 1);
  }

  return [...touchesByLevel.entries()]
    .filter(([, touches]) => touches >= 3)
    .map(([price, touches]) => ({ price, touches }))
    .sort((first, second) => second.touches - first.touches)
    .slice(0, maxLevels);
}
