import { comparePrices, parseLitellm, parseOpenRouter } from './price-lists';
import { BUILT_IN_PRICES } from './pricing';

import type { ModelPrice } from './pricing';

const HAIKU = {
  litellm_provider: 'anthropic',
  input_cost_per_token: 1e-7,
  output_cost_per_token: 5e-7,
  input_cost_per_token_above_100k_tokens: 5e-7,
  output_cost_per_token_above_100k_tokens: 2.5e-6,
  input_cost_per_token_above_100k_tokens_batches: 2.5e-7,
};
const OPUS = {
  litellm_provider: 'anthropic',
  input_cost_per_token: 4e-6,
  output_cost_per_token: 2e-5,
};
const OPENROUTER = {
  data: [
    {
      id: 'anthropic/claude-haiku-5.5',
      pricing: {
        prompt: '0.0000001',
        completion: '0.0000005',
        overrides: [
          {
            min_prompt_tokens: 100_000,
            prompt: '0.0000005',
            completion: '0.0000025',
          },
        ],
      },
    },
    {
      id: 'anthropic/claude-opus-5.6',
      pricing: { prompt: '0.000004', completion: '0.00002' },
    },
    {
      id: 'anthropic/claude-opus-5.6:batch',
      pricing: { prompt: '0.000002', completion: '0.00001' },
    },
    {
      id: 'other/claude-opus-5.6',
      pricing: { prompt: '0.000001', completion: '0.000001' },
    },
  ],
};

describe('price lists', () => {
  it('reads the same prices from both, equal to the ones in the code', () => {
    const lists = [
      parseLitellm({ 'claude-haiku-5-5': HAIKU, 'claude-opus-5-6': OPUS }),
      parseOpenRouter(OPENROUTER),
    ];
    for (const list of lists) {
      expect(Object.fromEntries(list)).toEqual({
        'claude-haiku-5-5': BUILT_IN_PRICES['claude-haiku-5-5'],
        'claude-opus-5-6': BUILT_IN_PRICES['claude-opus-5-6'],
      });
    }
  });

  it('leaves out other providers and prices it cannot use', () => {
    expect(
      parseLitellm({
        sample_spec: 'text',
        'gpt-9': OPUS,
        'claude-a': { ...OPUS, litellm_provider: 'bedrock' },
        'claude-b': { ...OPUS, output_cost_per_token: 0 },
        'claude-c': { ...OPUS, input_cost_per_token: undefined },
        'claude-d': { ...OPUS, input_cost_per_token_above_200k_tokens: 1e-5 },
        'claude-e': {
          ...HAIKU,
          input_cost_per_token_above_200k_tokens: 1e-6,
          output_cost_per_token_above_200k_tokens: 1e-5,
        },
      }).size,
    ).toBe(0);
    expect(
      parseOpenRouter({
        data: [
          {
            id: 'anthropic/claude-a',
            pricing: { prompt: '0', completion: '0' },
          },
          { id: 'anthropic/claude-b', pricing: null },
          {
            id: 'anthropic/claude-c',
            pricing: {
              prompt: '0.000004',
              completion: '0.00002',
              overrides: [{ prompt: '0.000001', completion: '0.000001' }],
            },
          },
        ],
      }).size,
    ).toBe(0);
  });

  it('throws on a list with another shape', () => {
    expect(() => parseOpenRouter({ models: [] })).toThrow();
    expect(() => parseLitellm([])).toThrow();
  });
});

describe('comparePrices', () => {
  const price: ModelPrice = { input: 4, output: 20 };
  const long = { aboveTokens: 100_000, input: 8, output: 40 };

  it('agrees only on models that both lists price the same', () => {
    const { agreed, different } = comparePrices(
      new Map<string, ModelPrice>([
        ['same', price],
        ['changed', price],
        ['long', { ...price, longPrompt: long }],
        ['only-first', price],
      ]),
      new Map([
        ['same', { ...price }],
        ['changed', { input: 3, output: 20 }],
        ['long', price],
        ['only-second', price],
      ]),
    );
    expect([...agreed]).toEqual([['same', price]]);
    expect(different).toEqual(['changed', 'long']);
  });
});
