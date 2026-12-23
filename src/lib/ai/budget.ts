import { env } from '@/env';
import { logError } from '@/lib/log';

import {
  countVisitorQuestion,
  markUsageFailed,
  openUsage,
  releaseSpend,
  reserveSpend,
  savedPrice,
  settleUsage,
} from './ledger';
import { BUILT_IN_PRICES, costMicroUsd } from './pricing';

import type { Budget } from './ledger';
import type { ModelPrice, TokenUsage } from './pricing';

/**
 * The one gate every AI call goes through. Everything visitors use draws on one
 * daily dollar cap. The hourly predictor has its own, so that neither can use up
 * the other's money.
 */

const MICRO_USD_PER_USD = 1_000_000;

function capUsd(budget: Budget): number {
  return budget === 'predictor'
    ? env.AI_PREDICTOR_DAILY_CAP_USD
    : env.AI_DAILY_CAP_USD;
}

export type AiCall = {
  /** What the call is for, e.g. `chat`. Recorded for the cost breakdown. */
  feature: string;
  model: string;
  /** Upper bounds, not guesses: together they set the most this call can cost. */
  maxInputTokens: number;
  /** Must equal the `max_tokens` sent to the provider. */
  maxOutputTokens: number;
  /** Whose cap the call counts toward; `app` unless given. */
  budget?: Budget;
};

/** Thrown before any money is spent; callers show a "done for today" state. */
export class DailyBudgetReachedError extends Error {
  constructor() {
    super('Daily AI budget reached');
    this.name = 'DailyBudgetReachedError';
  }
}

/** Without a price there is no way to enforce the cap, so the call never runs. */
export class UnpricedModelError extends Error {
  constructor(model: string) {
    super(
      `No price is known for ${model}. Check the name, then run: npm run prices:update`,
    );
    this.name = 'UnpricedModelError';
  }
}

export async function priceOf(model: string): Promise<ModelPrice> {
  const price = (await savedPrice(model)) ?? BUILT_IN_PRICES[model];
  if (price === undefined) {
    throw new UnpricedModelError(model);
  }
  return price;
}

/** Caps reset at midnight UTC, matching the UTC price buckets. */
export function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Reserve a call's worst-case cost, run it, then swap the reservation for the
 * real cost. If the call fails, or its cost can't be recorded, the reservation
 * stands: the day may end early, but the cap is never passed unknowingly.
 *
 * Wrap each model request separately, including every step of an agent loop, and
 * turn off the client's automatic retries (each retry can be billed).
 */
export async function withDailyBudget<T>(
  call: AiCall,
  run: () => Promise<{ result: T; usage: TokenUsage }>,
): Promise<T> {
  const day = utcDay(new Date());
  const budget = call.budget ?? 'app';
  // One price for both, so an update in between can't make them disagree.
  const price = await priceOf(call.model);
  const reservedMicroUsd = costMicroUsd(price, {
    inputTokens: call.maxInputTokens,
    outputTokens: call.maxOutputTokens,
  });
  const capMicroUsd = Math.floor(capUsd(budget) * MICRO_USD_PER_USD);

  if (!(await reserveSpend(day, reservedMicroUsd, capMicroUsd, budget))) {
    throw new DailyBudgetReachedError();
  }

  let id: number;
  try {
    id = await openUsage({
      day,
      feature: call.feature,
      model: call.model,
      reservedMicroUsd,
    });
  } catch (error) {
    // Nothing was sent to the provider, so the money goes back.
    await releaseSpend(day, reservedMicroUsd, budget).catch(() => undefined);
    throw error;
  }

  let outcome: { result: T; usage: TokenUsage };
  try {
    outcome = await run();
  } catch (error) {
    // Best effort: the provider's error matters more than the status label.
    await markUsageFailed(id).catch(() => undefined);
    throw error;
  }

  try {
    await settleUsage({
      id,
      day,
      budget,
      reservedMicroUsd,
      actualMicroUsd: costMicroUsd(price, outcome.usage),
      usage: outcome.usage,
    });
  } catch (error) {
    // The answer is already paid for, so return it. The row stays `reserved`.
    logError(`could not record the cost of AI call ${id}`, error);
  }
  return outcome.result;
}

/**
 * Count one question against a visitor's daily allowance. False means they have
 * used it up. `visitorId` must already be anonymous; never pass a raw IP.
 */
export function takeVisitorQuestion(visitorId: string): Promise<boolean> {
  return countVisitorQuestion(
    utcDay(new Date()),
    visitorId,
    env.AI_VISITOR_DAILY_QUESTIONS,
  );
}
