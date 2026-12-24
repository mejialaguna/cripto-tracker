import { eq } from 'drizzle-orm';

import { env } from '@/env';
import { db } from '@/lib/db/client';
import { assets, ingestionRuns, priceObservations } from '@/lib/db/schema';

import { fetchMarketPrices } from './coingecko';
import { TRACKED_COINS } from './tracked-coins';

import type { PriceObservation } from './coingecko';

const HOUR_MS = 60 * 60 * 1000;

type PriceObservationRow = typeof priceObservations.$inferInsert;

export type CollectResult = {
  runId: number;
  bucketTs: Date;
  status: 'success' | 'partial';
  requested: number;
  received: number;
  missing: string[];
};

/**
 * The hour bucket a price observed at `now` belongs to: the start of the current
 * UTC hour. The collector runs just after the hour, so bucket 22:00 holds the
 * price at about 22:00. The backfill floors its timestamps the same way, and the
 * two must agree or returns are wrong wherever their rows meet.
 * Epoch 0 is aligned to a UTC hour boundary, so flooring to the hour is exact.
 */
export function hourBucket(now: Date): Date {
  return new Date(Math.floor(now.getTime() / HOUR_MS) * HOUR_MS);
}

/**
 * Project one adapter observation onto a `price_observations` insert row.
 * `numeric` columns are strings (Postgres preserves precision as text), so the
 * numbers are stringified here; `collected_ts` is left to the column default.
 */
export function toObservationRow(
  observation: PriceObservation,
  assetId: number,
  bucketTs: Date,
): PriceObservationRow {
  return {
    assetId,
    quoteCurrency: 'usd',
    bucketTs,
    providerTs: observation.providerTs,
    price: String(observation.price),
    marketCap:
      observation.marketCap === null ? null : String(observation.marketCap),
    volume24h:
      observation.volume24h === null ? null : String(observation.volume24h),
  };
}

/**
 * Collect current prices for the tracked coins into the canonical hourly series.
 * Opens an `ingestion_runs` row for provenance, upserts idempotently on the
 * composite PK (retries/overlaps can't duplicate a bucket, and the first write
 * in the hour — the one closest to its start — wins), then finalises the
 * run. On failure the run is marked `failed` and the error re-thrown so the
 * caller (the cron route) sees it. Uses the `neon-http` client: no interactive
 * transaction, since the run row is best-effort provenance, not an atomic gate.
 */
export async function collectPrices(): Promise<CollectResult> {
  const bucketTs = hourBucket(new Date());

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

  const [run] = await db
    .insert(ingestionRuns)
    .values({
      bucketTs,
      status: 'started',
      requestedCount: TRACKED_COINS.length,
    })
    .returning({ id: ingestionRuns.id });

  if (!run) {
    throw new Error('Failed to open ingestion run');
  }
  const runId = run.id;

  try {
    const { observations, missing } = await fetchMarketPrices(
      TRACKED_COINS,
      env.COINGECKO_API_KEY,
    );

    const rows: PriceObservationRow[] = [];
    for (const observation of observations) {
      const assetId = assetIdByCoingeckoId.get(observation.coingeckoId);
      if (assetId === undefined) {
        continue;
      }
      rows.push(toObservationRow(observation, assetId, bucketTs));
    }

    if (rows.length > 0) {
      await db.insert(priceObservations).values(rows).onConflictDoNothing();
    }

    const status = missing.length > 0 ? 'partial' : 'success';
    await db
      .update(ingestionRuns)
      .set({
        status,
        receivedCount: observations.length,
        finishedAt: new Date(),
      })
      .where(eq(ingestionRuns.id, runId));

    return {
      runId,
      bucketTs,
      status,
      requested: TRACKED_COINS.length,
      received: observations.length,
      missing,
    };
  } catch (error) {
    await db
      .update(ingestionRuns)
      .set({
        status: 'failed',
        errorClass: error instanceof Error ? error.name : 'UnknownError',
        finishedAt: new Date(),
      })
      .where(eq(ingestionRuns.id, runId));
    throw error;
  }
}
