import { z } from 'zod';

import { env } from '@/env';
import { db } from '@/lib/db/client';
import { assets, priceObservations } from '@/lib/db/schema';

import { TRACKED_COINS } from './tracked-coins';

const HOUR_MS = 60 * 60 * 1000;
const DEFAULT_DAYS = 90;
const INSERT_CHUNK = 500;

type PriceObservationRow = typeof priceObservations.$inferInsert;

export type BackfillResult = {
  days: number;
  totalRows: number;
  perCoin: { coingeckoId: string; rows: number }[];
};

// /coins/{id}/market_chart returns three parallel [timestampMs, value] series.
// Unknown keys are ignored; a structurally invalid response throws.
const pointSchema = z.tuple([z.number(), z.number()]);
const marketChartSchema = z.object({
  prices: z.array(pointSchema),
  market_caps: z.array(pointSchema),
  total_volumes: z.array(pointSchema),
});

/**
 * Project a /market_chart response onto `price_observations` rows for one asset.
 * Pure: each price point is floored to its UTC hour bucket, aligned by index with
 * market cap / volume, and deduped so the last point within an hour wins. Numeric
 * fields are stringified (the `numeric` columns are strings).
 */
export function marketChartToRows(
  raw: unknown,
  assetId: number,
): PriceObservationRow[] {
  const { prices, market_caps, total_volumes } = marketChartSchema.parse(raw);
  const byBucket = new Map<number, PriceObservationRow>();

  for (let i = 0; i < prices.length; i += 1) {
    const point = prices[i];
    if (point === undefined) {
      continue;
    }
    const [timestamp, price] = point;
    const bucketMs = Math.floor(timestamp / HOUR_MS) * HOUR_MS;
    const marketCap = market_caps[i]?.[1];
    const volume = total_volumes[i]?.[1];

    byBucket.set(bucketMs, {
      assetId,
      quoteCurrency: 'usd',
      bucketTs: new Date(bucketMs),
      providerTs: new Date(timestamp),
      price: String(price),
      marketCap: marketCap === undefined ? null : String(marketCap),
      volume24h: volume === undefined ? null : String(volume),
    });
  }

  return [...byBucket.values()];
}

async function fetchMarketChart(
  coingeckoId: string,
  days: number,
  apiKey: string,
): Promise<unknown> {
  const url = new URL(
    `https://api.coingecko.com/api/v3/coins/${coingeckoId}/market_chart`,
  );
  url.searchParams.set('vs_currency', 'usd');
  url.searchParams.set('days', String(days));

  const response = await fetch(url, {
    headers: { 'x-cg-demo-api-key': apiKey },
  });
  if (!response.ok) {
    throw new Error(
      `CoinGecko market_chart for ${coingeckoId} failed: ${response.status} ${response.statusText}`,
    );
  }
  return response.json();
}

/**
 * Seed historical hourly observations for the tracked coins. Separate from the
 * live collector: one keyed /market_chart call per coin, mapped to hourly buckets
 * and upserted idempotently on the composite PK — so a re-run resumes by skipping
 * buckets already filled (by an earlier backfill or the live collector).
 */
export async function backfillPrices(
  days: number = DEFAULT_DAYS,
): Promise<BackfillResult> {
  const apiKey = env.COINGECKO_API_KEY;
  if (apiKey === undefined) {
    throw new Error(
      'COINGECKO_API_KEY is required for backfill — add it to .env.local.',
    );
  }

  await db
    .insert(assets)
    .values(TRACKED_COINS.map((coin) => ({ ...coin })))
    .onConflictDoNothing({ target: assets.coingeckoId });

  const assetRows = await db
    .select({ id: assets.id, coingeckoId: assets.coingeckoId })
    .from(assets);
  const assetIdByCoingeckoId = new Map(
    assetRows.map((row) => [row.coingeckoId, row.id] as const),
  );

  let totalRows = 0;
  const perCoin: { coingeckoId: string; rows: number }[] = [];

  for (const coin of TRACKED_COINS) {
    const assetId = assetIdByCoingeckoId.get(coin.coingeckoId);
    if (assetId === undefined) {
      continue;
    }

    const raw = await fetchMarketChart(coin.coingeckoId, days, apiKey);
    const rows = marketChartToRows(raw, assetId);

    for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
      const batch = rows.slice(i, i + INSERT_CHUNK);
      await db.insert(priceObservations).values(batch).onConflictDoNothing();
    }

    totalRows += rows.length;
    perCoin.push({ coingeckoId: coin.coingeckoId, rows: rows.length });
  }

  return { days, totalRows, perCoin };
}
