import { costMicroUsd } from './pricing';

describe('costMicroUsd', () => {
  it('prices a typical chat question', () => {
    const usage = { inputTokens: 10_000, outputTokens: 1_000 };
    expect(costMicroUsd('claude-haiku-5-5', usage)).toBe(1_500);
    expect(costMicroUsd('claude-sonnet-5-6', usage)).toBe(30_000);
    expect(costMicroUsd('claude-opus-5-6', usage)).toBe(60_000);
  });

  it('uses the higher Haiku rate only above 100,000 prompt tokens', () => {
    expect(
      costMicroUsd('claude-haiku-5-5', {
        inputTokens: 100_000,
        outputTokens: 0,
      }),
    ).toBe(10_000);
    expect(
      costMicroUsd('claude-haiku-5-5', {
        inputTokens: 100_002,
        outputTokens: 2,
      }),
    ).toBe(50_006);
  });

  it('rounds a fraction of a micro-dollar up', () => {
    expect(
      costMicroUsd('claude-haiku-5-5', { inputTokens: 1, outputTokens: 0 }),
    ).toBe(1);
  });

  it('rejects counts that would corrupt the running total', () => {
    expect(() =>
      costMicroUsd('claude-haiku-5-5', { inputTokens: NaN, outputTokens: 0 }),
    ).toThrow(RangeError);
    expect(() =>
      costMicroUsd('claude-haiku-5-5', { inputTokens: 0, outputTokens: -1 }),
    ).toThrow(RangeError);
  });
});
