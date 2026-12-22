import type { Candle } from '@/lib/prices/read';

export type HighLow = { high: number; low: number };

/**
 * Highest and lowest hourly price across the candles; null when there are none.
 * The coin page and the analysis snapshot both use this, so the page and the
 * chat quote the same figures.
 */
export function highLow(
  candles: readonly Pick<Candle, 'high' | 'low'>[],
): HighLow | null {
  if (candles.length === 0) {
    return null;
  }
  return {
    high: Math.max(...candles.map((candle) => candle.high)),
    low: Math.min(...candles.map((candle) => candle.low)),
  };
}
