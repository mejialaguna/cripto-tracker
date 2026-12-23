import { changeSince } from '@/lib/prices/change';
import {
  getDailySeries,
  getLatestPrices,
  getPastPrices,
} from '@/lib/prices/read';

const WINDOW_DAYS = 30;
const DAY_HOURS = 24;
const DAY_MS = DAY_HOURS * 60 * 60 * 1000;

export type CoinOverview = {
  assetId: number;
  symbol: string;
  name: string;
  price: number;
  /** Percent change across the window; null when its first hour is missing. */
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
 * plus two small queries per coin, fetched in parallel.
 */
export async function getMarketOverview(): Promise<CoinOverview[]> {
  const latest = await getLatestPrices();
  const to = new Date();
  const from = new Date(to.getTime() - WINDOW_DAYS * DAY_MS);

  const overview = await Promise.all(
    latest.map(async (coin): Promise<CoinOverview> => {
      const [candles, pastPrices] = await Promise.all([
        getDailySeries(coin.assetId, from, to),
        getPastPrices(coin, [WINDOW_DAYS]),
      ]);

      return {
        assetId: coin.assetId,
        symbol: coin.symbol,
        name: coin.name,
        price: coin.price,
        changePct: changeSince(coin, pastPrices, WINDOW_DAYS * DAY_HOURS),
        spark: [...candles.map((candle) => candle.close), coin.price],
        marketCap: coin.marketCap,
        volume24h: coin.volume24h,
        updatedAt: coin.bucketTs,
      };
    }),
  );

  return overview.sort((a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0));
}
