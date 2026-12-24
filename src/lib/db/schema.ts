import {
  bigint,
  boolean,
  date,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  vector,
} from 'drizzle-orm/pg-core';

import { EMBEDDING_DIMENSIONS } from '../ai/embedding-size';

import type { ModelPrice } from '../ai/pricing';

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

/**
 * One row per (model_version, asset, quote, target hour). Written when the
 * prediction is MADE (`actual_*` null); the actual is backfilled one hour later
 * once the target bucket's observation arrives. The composite PK keeps the
 * hourly predict/score loop idempotent — it references `assets` but never
 * mutates `price_observations`. Storing `base_price`/`actual_price` (not just
 * the class) lets any metric be recomputed later. `numeric` columns return as
 * strings; convert at read time.
 */
export const predictions = pgTable(
  'predictions',
  {
    modelVersion: text('model_version').notNull(),
    assetId: integer('asset_id')
      .notNull()
      .references(() => assets.id),
    quoteCurrency: text('quote_currency').notNull().default('usd'),
    targetBucketTs: timestamp('target_bucket_ts', {
      withTimezone: true,
    }).notNull(),
    madeAt: timestamp('made_at', { withTimezone: true }).notNull().defaultNow(),
    basePrice: numeric('base_price').notNull(),
    predictedClass: text('predicted_class')
      .$type<'up' | 'flat' | 'down'>()
      .notNull(),
    probUp: numeric('prob_up'),
    probFlat: numeric('prob_flat'),
    probDown: numeric('prob_down'),
    predictedReturn: numeric('predicted_return'),
    featureHash: text('feature_hash'),
    actualPrice: numeric('actual_price'),
    actualClass: text('actual_class').$type<'up' | 'flat' | 'down'>(),
    correct: boolean('correct'),
  },
  (table) => [
    primaryKey({
      columns: [
        table.modelVersion,
        table.assetId,
        table.quoteCurrency,
        table.targetBucketTs,
      ],
    }),
  ],
);

/**
 * Registry of model versions: how each was trained and its promotion status.
 * A version predicts and is scored while `shadow`; it is `promoted` only after
 * beating the baseline out-of-sample, per coin (see
 * `docs/prediction-experiment.md`). Baselines are registered here too
 * (`kind = 'baseline'`).
 */
export const modelVersions = pgTable('model_versions', {
  version: text('version').primaryKey(),
  kind: text('kind').notNull(),
  trainedAt: timestamp('trained_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  trainFrom: timestamp('train_from', { withTimezone: true }),
  trainTo: timestamp('train_to', { withTimezone: true }),
  params: jsonb('params'),
  status: text('status')
    .$type<'shadow' | 'promoted' | 'retired'>()
    .notNull()
    .default('shadow'),
  notes: text('notes'),
});

/**
 * What the learning AI predictor wrote down for itself, one row per daily review
 * (`src/lib/ai/predictor/review.ts`). The newest row goes into its next guesses;
 * the older ones stay, because each review is told how they worked. `dataAsOf` is
 * the last hour whose result the lessons are based on.
 */
export const predictorLessons = pgTable(
  'predictor_lessons',
  {
    modelVersion: text('model_version').notNull(),
    dataAsOf: timestamp('data_as_of', { withTimezone: true }).notNull(),
    lessons: jsonb('lessons').$type<string[]>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.modelVersion, table.dataAsOf] })],
);

/**
 * Running daily totals behind the AI caps, one row per (UTC day, key): `spend`
 * holds micro-USD (millionths of a dollar) across the AI features visitors use,
 * `spend:predictor` the same for the hourly predictor, `predictor:<HH>` its one
 * try for that hour, `predictor-review` the tries at its daily review, `visitor:<id>` that visitor's question count, `report-attempts` the
 * tries at writing the daily report, and `news-search:<HH:MM>` the site's news
 * searches in that minute. One row is not about AI: `live-prices` counts the day's
 * requests to CoinGecko for the home page. A cap check is a single
 * conditional upsert on this row, so concurrent requests can't both take the
 * last of the budget (`src/lib/ai/ledger.ts`).
 */
export const aiDailyCounters = pgTable(
  'ai_daily_counters',
  {
    day: date('day', { mode: 'string' }).notNull(),
    key: text('key').notNull(),
    amount: bigint('amount', { mode: 'number' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.day, table.key] })],
);

/**
 * One row per AI call: what was reserved before it ran and what it really cost.
 * A row left `reserved` or `failed` still counts at its reserved amount, since
 * the provider may have billed a call we never got an answer from.
 */
export const aiUsage = pgTable('ai_usage', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  day: date('day', { mode: 'string' }).notNull(),
  feature: text('feature').notNull(),
  model: text('model').notNull(),
  status: text('status')
    .$type<'reserved' | 'settled' | 'failed'>()
    .notNull()
    .default('reserved'),
  reservedMicroUsd: bigint('reserved_micro_usd', { mode: 'number' }).notNull(),
  actualMicroUsd: bigint('actual_micro_usd', { mode: 'number' }),
  inputTokens: integer('input_tokens'),
  outputTokens: integer('output_tokens'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * Claude prices from two public lists, saved once a day when both agree
 * (`src/lib/ai/price-lists.ts`). The spending cap uses them before the prices in
 * the code, so a new model needs only a setting.
 */
export const modelPrices = pgTable('model_prices', {
  model: text('model').primaryKey(),
  price: jsonb('price').$type<ModelPrice>().notNull(),
  checkedAt: timestamp('checked_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * The AI's daily market report, one per UTC day. Written once by the scheduled
 * job; every visitor reads this copy, so a page view never costs anything.
 * `body` holds plain-text paragraphs separated by blank lines.
 */
export const dailyReports = pgTable('daily_reports', {
  day: date('day', { mode: 'string' }).primaryKey(),
  headline: text('headline').notNull(),
  body: text('body').notNull(),
  /** The latest price hour the report describes. */
  dataAsOf: timestamp('data_as_of', { withTimezone: true }).notNull(),
  model: text('model').notNull(),
  /** Links to the news stories the text is based on. */
  sources: jsonb('sources')
    .$type<{ label: string; href: string }[]>()
    .notNull()
    .default([]),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * News stories about the tracked coins, found through GDELT. Only what a search
 * needs is kept, for 90 days; readers are sent to the publisher for the story.
 * `embedding` is null until the story has been embedded, so a story collected
 * while the AI cap is reached waits for a later run. There is no vector index:
 * an exact search over this few rows is fast.
 */
export const newsStories = pgTable('news_stories', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  url: text('url').notNull().unique(),
  title: text('title').notNull(),
  outlet: text('outlet').notNull(),
  summary: text('summary'),
  /** When it was published, or first seen if the page doesn't say. */
  publishedAt: timestamp('published_at', { withTimezone: true }).notNull(),
  embedding: vector('embedding', { dimensions: EMBEDDING_DIMENSIONS }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});
