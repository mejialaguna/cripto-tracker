/**
 * @jest-environment node
 */
import { historyFromCandles, parseRange } from '@/lib/prices/detail';
import type { Candle } from '@/lib/prices/read';

describe('parseRange', () => {
  it('accepts known ranges', () => {
    expect(parseRange('7d')).toBe('7d');
    expect(parseRange('30d')).toBe('30d');
    expect(parseRange('90d')).toBe('90d');
  });

  it('falls back to 30d for unknown or missing values', () => {
    expect(parseRange(undefined)).toBe('30d');
    expect(parseRange('1y')).toBe('30d');
  });

  it('reads the first entry when the param repeats', () => {
    expect(parseRange(['7d', '90d'])).toBe('7d');
  });
});

describe('historyFromCandles', () => {
  it('charts closes but takes the high and low from every hour', () => {
    const base = {
      open: 100,
      avgVolume: null,
      sampleCount: 24,
      completeness: 1,
    };
    const first = new Date('2026-12-21T00:00:00Z');
    const second = new Date('2026-12-22T00:00:00Z');
    const candles: Candle[] = [
      { ...base, period: first, high: 130, low: 98, close: 110 },
      { ...base, period: second, high: 112, low: 90, close: 105 },
    ];
    expect(historyFromCandles(candles)).toEqual({
      history: [
        { ts: first, price: 110 },
        { ts: second, price: 105 },
      ],
      extremes: { high: 130, low: 90 },
    });
  });

  it('has no high or low without data', () => {
    expect(historyFromCandles([])).toEqual({ history: [], extremes: null });
  });
});
