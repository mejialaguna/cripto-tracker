import { and, asc, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { assets, priceObservations } from '@/lib/db/schema';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const QUOTE = 'usd';

export type LatestPrice = {
  assetId: number;
  coingeckoId: string;
  symbol: string;
  name: string;
  bucketTs: Date;
  price: number;
  marketCap: number | null;
  volume24h: number | null;
};

export type PricePoint = {
  bucketTs: Date;
  price: number;
  marketCap: number | null;
  volume24h: number | null;
};

export type Candle = {
  period: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  avgVolume: number | null;
  sampleCount: number;
  completeness: number;
};

function toNumberOrNull(value: string | null): number | null {
  return value === null ? null : Number(value);
}

/** Latest observation per asset (current price), joined with asset metadata. */
export async function getLatestPrices(): Promise<LatestPrice[]> {
  const rows = await db
    .selectDistinctOn([priceObservations.assetId], {
      assetId: assets.id,
      coingeckoId: assets.coingeckoId,
      symbol: assets.symbol,
      name: assets.name,
      bucketTs: priceObservations.bucketTs,
      price: priceObservations.price,
      marketCap: priceObservations.marketCap,
      volume24h: priceObservations.volume24h,
    })
    .from(priceObservations)
    .innerJoin(assets, eq(assets.id, priceObservations.assetId))
    .where(eq(priceObservations.quoteCurrency, QUOTE))
    .orderBy(priceObservations.assetId, desc(priceObservations.bucketTs));

  return rows.map((row) => ({
    assetId: row.assetId,
    coingeckoId: row.coingeckoId,
    symbol: row.symbol,
    name: row.name,
    bucketTs: row.bucketTs,
    price: Number(row.price),
    marketCap: toNumberOrNull(row.marketCap),
    volume24h: toNumberOrNull(row.volume24h),
  }));
}

/** Hourly observations for one asset within `[from, to]`, oldest first. */
export async function getHourlyRange(
  assetId: number,
  from: Date,
  to: Date,
): Promise<PricePoint[]> {
  const rows = await db
    .select({
      bucketTs: priceObservations.bucketTs,
      price: priceObservations.price,
      marketCap: priceObservations.marketCap,
      volume24h: priceObservations.volume24h,
    })
    .from(priceObservations)
    .where(
      and(
        eq(priceObservations.assetId, assetId),
        eq(priceObservations.quoteCurrency, QUOTE),
        gte(priceObservations.bucketTs, from),
        lte(priceObservations.bucketTs, to),
      ),
    )
    .orderBy(asc(priceObservations.bucketTs));

  return rows.map((row) => ({
    bucketTs: row.bucketTs,
    price: Number(row.price),
    marketCap: toNumberOrNull(row.marketCap),
    volume24h: toNumberOrNull(row.volume24h),
  }));
}

/**
 * A coin's prices exactly this many days before its latest one, for
 * `changeSince`. An hour that was not recorded is left out.
 */
export async function getPastPrices(
  { assetId, bucketTs: latest }: Pick<LatestPrice, 'assetId' | 'bucketTs'>,
  daysBack: readonly number[],
): Promise<Pick<PricePoint, 'bucketTs' | 'price'>[]> {
  const rows = await db
    .select({
      bucketTs: priceObservations.bucketTs,
      price: priceObservations.price,
    })
    .from(priceObservations)
    .where(
      and(
        eq(priceObservations.assetId, assetId),
        eq(priceObservations.quoteCurrency, QUOTE),
        inArray(
          priceObservations.bucketTs,
          daysBack.map((days) => new Date(latest.getTime() - days * DAY_MS)),
        ),
      ),
    );

  return rows.map(({ bucketTs, price }) => ({
    bucketTs,
    price: Number(price),
  }));
}

/**
 * Derive OHLC candles from the hourly series by UTC calendar period. Daily/weekly
 * are aggregations, never stored (ADR-002); `completeness` is sample_count over the
 * period's expected hours, so partial/sparse candles are labelled sampled.
 */
async function aggregate(
  assetId: number,
  from: Date,
  to: Date,
  unit: 'day' | 'week',
  expectedHours: number,
): Promise<Candle[]> {
  const period = sql<string>`date_trunc(${unit}, ${priceObservations.bucketTs}, 'UTC')`;

  const rows = await db
    .select({
      period,
      open: sql<string>`(array_agg(${priceObservations.price} ORDER BY ${priceObservations.bucketTs} ASC))[1]`,
      high: sql<string>`max(${priceObservations.price})`,
      low: sql<string>`min(${priceObservations.price})`,
      close: sql<string>`(array_agg(${priceObservations.price} ORDER BY ${priceObservations.bucketTs} DESC))[1]`,
      avgVolume: sql<string | null>`avg(${priceObservations.volume24h})`,
      sampleCount: sql<number>`count(*)::int`,
    })
    .from(priceObservations)
    .where(
      and(
        eq(priceObservations.assetId, assetId),
        eq(priceObservations.quoteCurrency, QUOTE),
        gte(priceObservations.bucketTs, from),
        lte(priceObservations.bucketTs, to),
      ),
    )
    // Group/order by the 1st select column (the period) by ordinal — drizzle
    // renders the date_trunc column unqualified in SELECT but qualified in
    // GROUP BY, so re-passing the expression trips "must appear in GROUP BY".
    .groupBy(sql`1`)
    .orderBy(sql`1`);

  return rows.map((row) => ({
    period: new Date(row.period),
    open: Number(row.open),
    high: Number(row.high),
    low: Number(row.low),
    close: Number(row.close),
    avgVolume: toNumberOrNull(row.avgVolume),
    sampleCount: row.sampleCount,
    completeness: Math.min(1, row.sampleCount / expectedHours),
  }));
}

export function getDailySeries(
  assetId: number,
  from: Date,
  to: Date,
): Promise<Candle[]> {
  return aggregate(assetId, from, to, 'day', 24);
}

export function getWeeklySeries(
  assetId: number,
  from: Date,
  to: Date,
): Promise<Candle[]> {
  return aggregate(assetId, from, to, 'week', 24 * 7);
}

/** The hour buckets in `[from, to]` with no observation (pure — unit-tested). */
export function findMissingHours(
  present: Date[],
  from: Date,
  to: Date,
): Date[] {
  const presentMs = new Set(present.map((date) => date.getTime()));
  const firstBucket = Math.ceil(from.getTime() / HOUR_MS) * HOUR_MS;
  const lastBucket = Math.floor(to.getTime() / HOUR_MS) * HOUR_MS;

  const gaps: Date[] = [];
  for (let ms = firstBucket; ms <= lastBucket; ms += HOUR_MS) {
    if (!presentMs.has(ms)) {
      gaps.push(new Date(ms));
    }
  }
  return gaps;
}

/** Missing hourly buckets for one asset within `[from, to]`. */
export async function getGapReport(
  assetId: number,
  from: Date,
  to: Date,
): Promise<Date[]> {
  const present = await db
    .select({ bucketTs: priceObservations.bucketTs })
    .from(priceObservations)
    .where(
      and(
        eq(priceObservations.assetId, assetId),
        eq(priceObservations.quoteCurrency, QUOTE),
        gte(priceObservations.bucketTs, from),
        lte(priceObservations.bucketTs, to),
      ),
    );

  return findMissingHours(
    present.map((row) => row.bucketTs),
    from,
    to,
  );
}
