import { z } from 'zod';

import type { ModelPrice } from './pricing';

/**
 * Reads Claude prices from two public lists. Claude's own API lists models but no
 * prices. A price counts only when both lists give the same one: the spending cap
 * depends on it, and neither list is run by Anthropic. Pure.
 */

export const LITELLM_URL =
  'https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json';
export const OPENROUTER_URL = 'https://openrouter.ai/api/v1/models';

export type PriceList = Map<string, ModelPrice>;

/** Zero is refused: a free model would pass under the cap without a limit. */
const perToken = z.coerce.number().finite().positive();

/** Dollars per token to dollars per million, without floating-point drift. */
const perMillion = (dollars: number): number =>
  Number((dollars * 1_000_000).toFixed(6));

const LONG_PROMPT = /^input_cost_per_token_above_(\d+)k_tokens$/;

const litellmModel = z
  .object({
    litellm_provider: z.literal('anthropic'),
    input_cost_per_token: perToken,
    output_cost_per_token: perToken,
  })
  .loose();

function fromLitellmModel(raw: unknown): ModelPrice | null {
  const parsed = litellmModel.safeParse(raw);
  if (!parsed.success) {
    return null;
  }
  const { data } = parsed;
  const base = {
    input: perMillion(data.input_cost_per_token),
    output: perMillion(data.output_cost_per_token),
  };
  const sizes = Object.keys(data).flatMap(
    (key) => LONG_PROMPT.exec(key)?.[1] ?? [],
  );
  const [size] = sizes;
  if (size === undefined) {
    return base;
  }
  const input = perToken.safeParse(
    data[`input_cost_per_token_above_${size}k_tokens`],
  );
  const output = perToken.safeParse(
    data[`output_cost_per_token_above_${size}k_tokens`],
  );
  // We know one higher rate. A price we can't calculate is no price.
  return sizes.length > 1 || !input.success || !output.success
    ? null
    : {
        ...base,
        longPrompt: {
          aboveTokens: Number(size) * 1_000,
          input: perMillion(input.data),
          output: perMillion(output.data),
        },
      };
}

export function parseLitellm(body: unknown): PriceList {
  const prices: PriceList = new Map();
  for (const [model, raw] of Object.entries(
    z.record(z.string(), z.unknown()).parse(body),
  )) {
    const price = model.startsWith('claude-') ? fromLitellmModel(raw) : null;
    if (price !== null) {
      prices.set(model, price);
    }
  }
  return prices;
}

const openRouterList = z.object({
  data: z.array(z.object({ id: z.string(), pricing: z.unknown() })),
});

const openRouterPricing = z.object({
  prompt: perToken,
  completion: perToken,
  overrides: z
    .array(
      z.object({
        min_prompt_tokens: z.number().int().positive(),
        prompt: perToken,
        completion: perToken,
      }),
    )
    .max(1)
    .default([]),
});

/** `anthropic/claude-haiku-5.5` is `claude-haiku-5-5` at Anthropic. */
const OPENROUTER_ID = /^anthropic\/(claude-[a-z0-9.-]+)$/;

export function parseOpenRouter(body: unknown): PriceList {
  const prices: PriceList = new Map();
  for (const { id, pricing } of openRouterList.parse(body).data) {
    const model = OPENROUTER_ID.exec(id)?.[1]?.replaceAll('.', '-');
    const parsed = openRouterPricing.safeParse(pricing);
    if (model === undefined || !parsed.success) {
      continue;
    }
    const { prompt, completion, overrides } = parsed.data;
    const [long] = overrides;
    prices.set(model, {
      input: perMillion(prompt),
      output: perMillion(completion),
      ...(long !== undefined && {
        longPrompt: {
          aboveTokens: long.min_prompt_tokens,
          input: perMillion(long.prompt),
          output: perMillion(long.completion),
        },
      }),
    });
  }
  return prices;
}

function isSamePrice(a: ModelPrice, b: ModelPrice): boolean {
  return (
    a.input === b.input &&
    a.output === b.output &&
    a.longPrompt?.aboveTokens === b.longPrompt?.aboveTokens &&
    a.longPrompt?.input === b.longPrompt?.input &&
    a.longPrompt?.output === b.longPrompt?.output
  );
}

/** Models in only one list are left out of both results. */
export function comparePrices(
  first: PriceList,
  second: PriceList,
): { agreed: PriceList; different: string[] } {
  const agreed: PriceList = new Map();
  const different: string[] = [];
  for (const [model, price] of first) {
    const other = second.get(model);
    if (other === undefined) {
      continue;
    }
    if (isSamePrice(price, other)) {
      agreed.set(model, price);
    } else {
      different.push(model);
    }
  }
  return { agreed, different };
}
