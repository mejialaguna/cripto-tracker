import { and, eq, sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { aiDailyCounters, aiUsage, modelPrices } from '@/lib/db/schema';

import type { ModelPrice, TokenUsage } from './pricing';

/**
 * Database side of the AI caps. `budget.ts` owns the rules; this module only
 * moves the counters. The HTTP driver has no interactive transactions, so the
 * check and the increment have to be one statement.
 */

/** Separate daily totals: money spent from one never counts toward the other. */
const SPEND_KEYS = {
  app: 'spend',
  predictor: 'spend:predictor',
} as const;

export type Budget = keyof typeof SPEND_KEYS;

/**
 * Add `amount` to a daily counter only if the total stays within `cap`. Postgres
 * locks the row for the upsert, so parallel callers are checked one at a time.
 * Returns false, changing nothing, when it would go over.
 */
async function addWithinCap(
  day: string,
  key: string,
  amount: number,
  cap: number,
): Promise<boolean> {
  // The conflict branch checks the running total; the day's first insert has no
  // total to check, so an amount over the cap must be refused here.
  if (amount > cap) {
    return false;
  }

  const rows = await db
    .insert(aiDailyCounters)
    .values({ day, key, amount })
    .onConflictDoUpdate({
      target: [aiDailyCounters.day, aiDailyCounters.key],
      set: { amount: sql`${aiDailyCounters.amount} + excluded.amount` },
      setWhere: sql`${aiDailyCounters.amount} + excluded.amount <= ${cap}`,
    })
    .returning({ amount: aiDailyCounters.amount });
  return rows.length > 0;
}

export function reserveSpend(
  day: string,
  microUsd: number,
  capMicroUsd: number,
  budget: Budget,
): Promise<boolean> {
  return addWithinCap(day, SPEND_KEYS[budget], microUsd, capMicroUsd);
}

export function countVisitorQuestion(
  day: string,
  visitorId: string,
  maxQuestions: number,
): Promise<boolean> {
  return addWithinCap(day, `visitor:${visitorId}`, 1, maxQuestions);
}

/** Count one try at writing the day's report; false when they are used up. */
export function countReportAttempt(
  day: string,
  maxAttempts: number,
): Promise<boolean> {
  return addWithinCap(day, 'report-attempts', 1, maxAttempts);
}

/** Take the one try at guessing this hour; false when it was taken before. */
export function takePredictorHour(hour: Date): Promise<boolean> {
  const [day = '', time = ''] = hour.toISOString().split('T');
  return addWithinCap(day, `predictor:${time.slice(0, 2)}`, 1, 1);
}

/** Count one try at the predictor's daily review; false when they are used up. */
export function countPredictorReview(
  day: string,
  maxAttempts: number,
): Promise<boolean> {
  return addWithinCap(day, 'predictor-review', 1, maxAttempts);
}

/** Count one news search of the whole site in this minute; false when over. */
export function countNewsSearch(
  now: Date,
  maxPerMinute: number,
): Promise<boolean> {
  const [day = '', time = ''] = now.toISOString().split('T');
  return addWithinCap(day, `news-search:${time.slice(0, 5)}`, 1, maxPerMinute);
}

/** Count one request for live prices; false when the day's are used up. */
export function countLivePriceRequest(
  day: string,
  maxRequests: number,
): Promise<boolean> {
  return addWithinCap(day, 'live-prices', 1, maxRequests);
}

export async function openUsage(entry: {
  day: string;
  feature: string;
  model: string;
  reservedMicroUsd: number;
}): Promise<number> {
  const [row] = await db
    .insert(aiUsage)
    .values(entry)
    .returning({ id: aiUsage.id });
  if (!row) {
    throw new Error('Failed to open AI usage row');
  }
  return row.id;
}

/** Builds, but does not run, a change to a budget's total for the day. */
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- Drizzle's builder type is only practical to infer
function changeSpend(day: string, microUsd: number, budget: Budget) {
  return db
    .update(aiDailyCounters)
    .set({ amount: sql`${aiDailyCounters.amount} + ${microUsd}::bigint` })
    .where(
      and(
        eq(aiDailyCounters.day, day),
        eq(aiDailyCounters.key, SPEND_KEYS[budget]),
      ),
    );
}

/** Give back a reservation for a call that never reached the provider. */
export async function releaseSpend(
  day: string,
  microUsd: number,
  budget: Budget,
): Promise<void> {
  await changeSpend(day, -microUsd, budget);
}

/**
 * Replace a call's reservation with its real cost. The batch is one database
 * transaction, so the day's total and the call's row can't disagree.
 */
export async function settleUsage(entry: {
  id: number;
  day: string;
  budget: Budget;
  reservedMicroUsd: number;
  actualMicroUsd: number;
  usage: TokenUsage;
}): Promise<void> {
  await db.batch([
    changeSpend(
      entry.day,
      entry.actualMicroUsd - entry.reservedMicroUsd,
      entry.budget,
    ),
    db
      .update(aiUsage)
      .set({
        status: 'settled',
        actualMicroUsd: entry.actualMicroUsd,
        inputTokens: entry.usage.inputTokens,
        outputTokens: entry.usage.outputTokens,
      })
      .where(eq(aiUsage.id, entry.id)),
  ]);
}

export async function markUsageFailed(id: number): Promise<void> {
  await db.update(aiUsage).set({ status: 'failed' }).where(eq(aiUsage.id, id));
}

/** The last price both public lists agreed on; undefined when there is none. */
export async function savedPrice(
  model: string,
): Promise<ModelPrice | undefined> {
  const [row] = await db
    .select({ price: modelPrices.price })
    .from(modelPrices)
    .where(eq(modelPrices.model, model));
  return row?.price;
}

export async function savePrices(
  prices: ReadonlyMap<string, ModelPrice>,
): Promise<void> {
  await db
    .insert(modelPrices)
    .values([...prices].map(([model, price]) => ({ model, price })))
    .onConflictDoUpdate({
      target: modelPrices.model,
      set: { price: sql`excluded.price`, checkedAt: sql`now()` },
    });
}
