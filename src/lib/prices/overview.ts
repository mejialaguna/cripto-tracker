import { getHourlyRange, getLatestPrices } from '@/lib/prices/read';
import type { PricePoint } from '@/lib/prices/read';

const DAY_MS = 24 * 60 * 60 * 1000;

export type HourPrice = Pick<PricePoint, 'bucketTs' | 'price'>;

export type CoinOverview = {
  assetId: number;
  symbol: string;
  name: string;
  /** The latest saved price and its hour. */
  price: number;
  updatedAt: Date;
  /** Saved hourly prices of the 24 hours up to `updatedAt`, oldest first. */
  history: HourPrice[];
  marketCap: number | null;
  volume24h: number | null;
};

/**
 * Per-coin view model for the dashboard: the latest saved price and the last 24
 * hours. The page adds live prices to it in the browser (`live-market.tsx`).
 */
export async function getMarketOverview(): Promise<CoinOverview[]> {
  const overview = await Promise.all(
    (await getLatestPrices()).map(async (coin): Promise<CoinOverview> => {
      const history = await getHourlyRange(
        coin.assetId,
        new Date(coin.bucketTs.getTime() - DAY_MS),
        coin.bucketTs,
      );
      return {
        assetId: coin.assetId,
        symbol: coin.symbol,
        name: coin.name,
        price: coin.price,
        updatedAt: coin.bucketTs,
        history: history.map(({ bucketTs, price }) => ({ bucketTs, price })),
        marketCap: coin.marketCap,
        volume24h: coin.volume24h,
      };
    }),
  );

  return overview.sort((a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0));
}
