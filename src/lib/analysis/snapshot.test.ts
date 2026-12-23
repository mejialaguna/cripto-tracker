/**
 * @jest-environment node
 */
import { buildAnalysisSnapshot } from '@/lib/analysis/snapshot';
import type { Candle, LatestPrice } from '@/lib/prices/read';

function candle(close: number, avgVolume: number | null = 1000): Candle {
  return {
    period: new Date('2026-01-01T00:00:00Z'),
    open: close,
    high: close,
    low: close,
    close,
    avgVolume,
    sampleCount: 24,
    completeness: 1,
  };
}

const coin: LatestPrice = {
  assetId: 1,
  coingeckoId: 'bitcoin',
  symbol: 'BTC',
  name: 'Bitcoin',
  bucketTs: new Date('2026-01-03T00:00:00Z'),
  price: 100,
  marketCap: 2_000_000,
  volume24h: 500,
};

describe('buildAnalysisSnapshot', () => {
  it('marks regime insufficient_history without a 200-day series', () => {
    const snapshot = buildAnalysisSnapshot(
      coin,
      [candle(100)],
      {
        last30d: [],
        last90d: [],
      },
      [],
    );
    expect(snapshot.regime).toBe('insufficient_history');
    expect(snapshot.ma200).toBeNull();
    expect(snapshot.dailyCandles).toBe(1);
  });

  it('reports ATH drawdown from the highest candle high', () => {
    const candles = [candle(100), candle(90), candle(80)];
    const snapshot = buildAnalysisSnapshot(
      { ...coin, price: 80 },
      candles,
      {
        last30d: candles,
        last90d: candles,
      },
      [],
    );
    expect(snapshot.ath).toBe(100);
    expect(snapshot.drawdownFromAthPct).toBeCloseTo(-20);
  });

  it('reads the 30 and 90 day ranges from hourly highs and lows', () => {
    const last30d = [{ ...candle(100), high: 120, low: 95 }];
    const last90d = [{ ...candle(100), high: 150, low: 80 }, ...last30d];
    const snapshot = buildAnalysisSnapshot(
      coin,
      last90d,
      { last30d, last90d },
      [],
    );
    expect(snapshot).toMatchObject({
      high30d: 120,
      low30d: 95,
      high90d: 150,
      low90d: 80,
    });
  });

  it('measures price changes from the exact hour, or not at all', () => {
    const daysAgo = (days: number, price: number, minutesOff: number) => ({
      bucketTs: new Date(
        coin.bucketTs.getTime() - days * 86_400_000 + minutesOff * 60_000,
      ),
      price,
    });
    const changes = (minutesOff: number) =>
      buildAnalysisSnapshot(coin, [], { last30d: [], last90d: [] }, [
        daysAgo(1, 80, minutesOff),
        daysAgo(7, 125, minutesOff),
        daysAgo(30, 50, minutesOff),
      ]);

    const exact = changes(0);
    expect(exact.change24hPct).toBeCloseTo(25);
    expect(exact.change7dPct).toBeCloseTo(-20);
    expect(exact.change30dPct).toBeCloseTo(100);
    expect(changes(60)).toMatchObject({
      change24hPct: null,
      change7dPct: null,
      change30dPct: null,
    });
  });
});
