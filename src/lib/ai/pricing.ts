/**
 * Token prices for the models the app may call. Pure. A price in US dollars per
 * million tokens is the same number in micro-USD per token, so costs are kept in
 * whole micro-USD and never accumulate floating-point drift.
 *
 * Prompt caching is not modelled: cache writes cost more than base input, so
 * extend this table before turning caching on.
 */

type Rate = { input: number; output: number };

type ModelPrice = Rate & {
  /** Higher rate for the whole request once the prompt passes a size. */
  longPrompt?: Rate & { aboveTokens: number };
};

// https://platform.claude.com/docs/en/about-claude/pricing (checked 2026-12-22)
const CHAT_PRICES = {
  'claude-haiku-5-5': {
    input: 0.1,
    output: 0.5,
    longPrompt: { aboveTokens: 100_000, input: 0.5, output: 2.5 },
  },
  'claude-sonnet-5-6': { input: 2, output: 10 },
  'claude-opus-5-6': { input: 4, output: 20 },
} as const satisfies Record<string, ModelPrice>;

// https://docs.voyageai.com/docs/pricing (checked 2026-12-22). The free tokens of
// a new account are ignored: the cap must hold after they run out.
const EMBEDDING_PRICES = {
  'voyage-4-lite': { input: 0.02, output: 0 },
} as const satisfies Record<string, ModelPrice>;

const PRICES = { ...CHAT_PRICES, ...EMBEDDING_PRICES };

/** Models that write text. */
export type ChatModel = keyof typeof CHAT_PRICES;

/** Only priced models can be called: no price means no way to enforce the cap. */
export type AiModel = keyof typeof PRICES;

export const CHAT_MODELS = Object.keys(CHAT_PRICES) as ChatModel[];

export type TokenUsage = { inputTokens: number; outputTokens: number };

/** Cost of one call in whole micro-USD, rounded up. */
export function costMicroUsd(model: AiModel, usage: TokenUsage): number {
  const { inputTokens, outputTokens } = usage;
  if (
    !Number.isInteger(inputTokens) ||
    !Number.isInteger(outputTokens) ||
    inputTokens < 0 ||
    outputTokens < 0
  ) {
    throw new RangeError('Token counts must be non-negative integers');
  }

  const price: ModelPrice = PRICES[model];
  const rate =
    price.longPrompt !== undefined && inputTokens > price.longPrompt.aboveTokens
      ? price.longPrompt
      : price;
  return Math.ceil(inputTokens * rate.input + outputTokens * rate.output);
}
