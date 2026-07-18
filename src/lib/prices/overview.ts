import { getDailySeries, getLatestPrices } from '@/lib/prices/read';

const WINDOW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export type CoinOverview = {
  assetId: number;
  symbol: string;
  name: string;
  price: number;
  /** Percent change across the window; null when there's no baseline candle. */
  changePct: number | null;
  /** Daily closes across the window, with the latest price appended. */
  spark: number[];
  marketCap: number | null;
  volume24h: number | null;
  updatedAt: Date;
};

/**
 * Per-coin view model for the dashboard: current price joined to a 30-day daily
 * series (for the sparkline) and a window change. One `getLatestPrices` query
 * plus one derived daily series per coin, fetched in parallel.
 */
export async function getMarketOverview(): Promise<CoinOverview[]> {
  const latest = await getLatestPrices();
  const to = new Date();
  const from = new Date(to.getTime() - WINDOW_DAYS * DAY_MS);

  const overview = await Promise.all(
    latest.map(async (coin): Promise<CoinOverview> => {
      const candles = await getDailySeries(coin.assetId, from, to);
      const baseline = candles[0];
      const changePct =
        baseline && baseline.open > 0
          ? ((coin.price - baseline.open) / baseline.open) * 100
          : null;

      return {
        assetId: coin.assetId,
        symbol: coin.symbol,
        name: coin.name,
        price: coin.price,
        changePct,
        spark: [...candles.map((candle) => candle.close), coin.price],
        marketCap: coin.marketCap,
        volume24h: coin.volume24h,
        updatedAt: coin.bucketTs,
      };
    }),
  );

  return overview.sort((a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0));
}
