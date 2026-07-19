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
    const snapshot = buildAnalysisSnapshot(coin, [candle(100)]);
    expect(snapshot.regime).toBe('insufficient_history');
    expect(snapshot.ma200).toBeNull();
    expect(snapshot.dailyCandles).toBe(1);
  });

  it('reports ATH drawdown from the highest candle high', () => {
    const snapshot = buildAnalysisSnapshot({ ...coin, price: 80 }, [
      candle(100),
      candle(90),
      candle(80),
    ]);
    expect(snapshot.ath).toBe(100);
    expect(snapshot.drawdownFromAthPct).toBeCloseTo(-20);
  });
});
