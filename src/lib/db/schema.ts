import {
  boolean,
  integer,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

/**
 * Reference table for the coins we track. `id` is an internal surrogate so
 * observations aren't permanently coupled to the provider's id; `coingeckoId`
 * is the provider's stable id used when fetching.
 */
export const assets = pgTable('assets', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  coingeckoId: text('coingecko_id').notNull().unique(),
  symbol: text('symbol').notNull(),
  name: text('name').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * One canonical observation per (asset, quote, hour). The composite PK enforces
 * idempotency so repeated/retried collections can't duplicate a bucket. Daily
 * and weekly series are derived from this hourly data, never stored separately.
 * `price`/`marketCap`/`volume24h` are `numeric` (arbitrary precision) — Postgres
 * returns them as strings, so precision survives; convert at read time.
 */
export const priceObservations = pgTable(
  'price_observations',
  {
    assetId: integer('asset_id')
      .notNull()
      .references(() => assets.id),
    quoteCurrency: text('quote_currency').notNull().default('usd'),
    bucketTs: timestamp('bucket_ts', { withTimezone: true }).notNull(),
    providerTs: timestamp('provider_ts', { withTimezone: true }),
    collectedTs: timestamp('collected_ts', { withTimezone: true })
      .notNull()
      .defaultNow(),
    price: numeric('price').notNull(),
    marketCap: numeric('market_cap'),
    volume24h: numeric('volume_24h'),
  },
  (table) => [
    primaryKey({
      columns: [table.assetId, table.quoteCurrency, table.bucketTs],
    }),
  ],
);

/**
 * One row per collection attempt. Lets us tell "collection failed" apart from
 * "genuinely no data" and record how many assets were requested vs received.
 */
export const ingestionRuns = pgTable('ingestion_runs', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  bucketTs: timestamp('bucket_ts', { withTimezone: true }).notNull(),
  provider: text('provider').notNull().default('coingecko'),
  status: text('status')
    .$type<'started' | 'success' | 'partial' | 'failed'>()
    .notNull(),
  requestedCount: integer('requested_count'),
  receivedCount: integer('received_count'),
  errorClass: text('error_class'),
  startedAt: timestamp('started_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
});
