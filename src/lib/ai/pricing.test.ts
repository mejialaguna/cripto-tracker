import { BUILT_IN_PRICES, costMicroUsd } from './pricing';

import type { TokenUsage } from './pricing';

function cost(model: string, usage: TokenUsage): number {
  const price = BUILT_IN_PRICES[model];
  if (price === undefined) {
    throw new Error(`No built-in price for ${model}`);
  }
  return costMicroUsd(price, usage);
}

describe('costMicroUsd', () => {
  it('prices a typical chat question', () => {
    const usage = { inputTokens: 10_000, outputTokens: 1_000 };
    expect(cost('claude-haiku-5-5', usage)).toBe(1_500);
    expect(cost('claude-sonnet-5-6', usage)).toBe(30_000);
    expect(cost('claude-opus-5-6', usage)).toBe(60_000);
  });

  it('uses the higher Haiku rate only above 100,000 prompt tokens', () => {
    expect(
      cost('claude-haiku-5-5', {
        inputTokens: 100_000,
        outputTokens: 0,
      }),
    ).toBe(10_000);
    expect(
      cost('claude-haiku-5-5', {
        inputTokens: 100_002,
        outputTokens: 2,
      }),
    ).toBe(50_006);
  });

  it('rounds a fraction of a micro-dollar up', () => {
    expect(cost('claude-haiku-5-5', { inputTokens: 1, outputTokens: 0 })).toBe(
      1,
    );
  });

  it('rejects counts that would corrupt the running total', () => {
    expect(() =>
      cost('claude-haiku-5-5', { inputTokens: NaN, outputTokens: 0 }),
    ).toThrow(RangeError);
    expect(() =>
      cost('claude-haiku-5-5', { inputTokens: 0, outputTokens: -1 }),
    ).toThrow(RangeError);
  });
});
