/**
 * @jest-environment node
 */
import { getAnalysisSnapshot } from '@/lib/analysis/snapshot';
import {
  getCoinDetail,
  historyFromCandles,
  parseRange,
} from '@/lib/prices/detail';
import { changeSince } from '@/lib/prices/change';
import { getMarketOverview } from '@/lib/prices/overview';
import {
  getDailySeries,
  getGapReport,
  getHourlyRange,
  getLatestPrices,
  getPastPrices,
} from '@/lib/prices/read';
import type { Candle } from '@/lib/prices/read';

jest.mock('@/lib/prices/read');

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

describe('the change over a window', () => {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const bucketTs = new Date('2026-12-23T19:00:00Z');
  const daysAgo = (days: number): Date =>
    new Date(bucketTs.getTime() - days * DAY_MS);

  it('is the same on the pages and in the chat', async () => {
    jest.mocked(getLatestPrices).mockResolvedValue([
      {
        assetId: 1,
        coingeckoId: 'bitcoin',
        symbol: 'BTC',
        name: 'Bitcoin',
        bucketTs,
        price: 100,
        marketCap: null,
        volume24h: null,
      },
    ]);
    jest.mocked(getPastPrices).mockResolvedValue([
      { bucketTs: daysAgo(1), price: 25 },
      { bucketTs: daysAgo(7), price: 80 },
      { bucketTs: daysAgo(30), price: 125 },
    ]);
    jest.mocked(getGapReport).mockResolvedValue([]);
    // The first points of the charts have other prices, which must not count.
    jest.mocked(getHourlyRange).mockResolvedValue([
      { bucketTs: daysAgo(6.9), price: 90, marketCap: null, volume24h: null },
      { bucketTs: daysAgo(1), price: 25, marketCap: null, volume24h: null },
    ]);
    jest.mocked(getDailySeries).mockResolvedValue([
      {
        period: daysAgo(30),
        open: 140,
        high: 150,
        low: 110,
        close: 115,
        avgVolume: null,
        sampleCount: 5,
        completeness: 0.2,
      },
    ]);

    const chat = await getAnalysisSnapshot('BTC');
    expect(chat?.change24hPct).toBeCloseTo(300);
    expect(chat?.change7dPct).toBeCloseTo(25);
    expect(chat?.change30dPct).toBeCloseTo(-20);

    const week = await getCoinDetail('BTC', '7d');
    const month = await getCoinDetail('BTC', '30d');
    expect(week?.changePct).toBe(chat?.change7dPct);
    expect(month?.changePct).toBe(chat?.change30dPct);

    const [card] = await getMarketOverview();
    expect(getHourlyRange).toHaveBeenLastCalledWith(1, daysAgo(1), bucketTs);
    expect(
      card &&
        changeSince(
          { bucketTs: card.updatedAt, price: card.price },
          card.history,
          24,
        ),
    ).toBe(chat?.change24hPct);
  });
});
