/**
 * Token prices and the cost of a call. Pure. A price in US dollars per
 * million tokens is the same number in micro-USD per token, so costs are kept in
 * whole micro-USD and never accumulate floating-point drift.
 *
 * Prompt caching is not modelled: cache writes cost more than base input, so
 * extend this table before turning caching on.
 */

type Rate = { input: number; output: number };

export type ModelPrice = Rate & {
  /** Higher rate for the whole request once the prompt passes a size. */
  longPrompt?: Rate & { aboveTokens: number };
};

/**
 * Prices for a model without a saved one (`price-lists.ts` explains those).
 *
 * Claude: https://platform.claude.com/docs/en/about-claude/pricing (checked
 * 2026-12-23). Voyage: https://docs.voyageai.com/docs/pricing (checked
 * 2026-12-22); it is in neither price list. The free tokens of a new account are
 * ignored: the cap must hold after they run out.
 */
export const BUILT_IN_PRICES: Readonly<Record<string, ModelPrice>> = {
  'claude-haiku-5-5': {
    input: 0.1,
    output: 0.5,
    longPrompt: { aboveTokens: 100_000, input: 0.5, output: 2.5 },
  },
  'claude-sonnet-5-6': { input: 2, output: 10 },
  'claude-opus-5-6': { input: 4, output: 20 },
  'voyage-4-lite': { input: 0.02, output: 0 },
};

export type TokenUsage = { inputTokens: number; outputTokens: number };

/** Cost of one call in whole micro-USD, rounded up. */
export function costMicroUsd(price: ModelPrice, usage: TokenUsage): number {
  const { inputTokens, outputTokens } = usage;
  if (
    !Number.isInteger(inputTokens) ||
    !Number.isInteger(outputTokens) ||
    inputTokens < 0 ||
    outputTokens < 0
  ) {
    throw new RangeError('Token counts must be non-negative integers');
  }

  const rate =
    price.longPrompt !== undefined && inputTokens > price.longPrompt.aboveTokens
      ? price.longPrompt
      : price;
  return Math.ceil(inputTokens * rate.input + outputTokens * rate.output);
}
