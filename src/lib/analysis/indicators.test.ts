import {
  dailyReturns,
  priceLevels,
  rangePosition,
  relativeStrengthIndex,
  sampleStandardDeviation,
  simpleMovingAverage,
} from '@/lib/analysis/indicators';

describe('simpleMovingAverage', () => {
  it('averages the last `period` values', () => {
    expect(simpleMovingAverage([2, 4, 6, 8], 2)).toBe(7);
  });

  it('returns null below a full period', () => {
    expect(simpleMovingAverage([1, 2], 3)).toBeNull();
  });
});

describe('dailyReturns', () => {
  it('computes consecutive fractional returns', () => {
    const returns = dailyReturns([100, 110, 99]);
    expect(returns[0]).toBeCloseTo(0.1);
    expect(returns[1]).toBeCloseTo(-0.1);
  });

  it('is empty for a single point', () => {
    expect(dailyReturns([100])).toEqual([]);
  });
});

describe('sampleStandardDeviation', () => {
  it('uses the n-1 denominator', () => {
    expect(sampleStandardDeviation([1, 2, 3])).toBe(1);
  });

  it('returns null with fewer than two values', () => {
    expect(sampleStandardDeviation([5])).toBeNull();
  });
});

describe('relativeStrengthIndex', () => {
  it('is 100 when every step is a gain', () => {
    expect(relativeStrengthIndex([1, 2, 3], 2)).toBe(100);
  });

  it('returns null without a full period-plus-one', () => {
    expect(relativeStrengthIndex([1, 2], 2)).toBeNull();
  });
});

describe('rangePosition', () => {
  it('maps a mid value to 50 percent', () => {
    expect(rangePosition(5, 0, 10)).toBe(50);
  });

  it('returns null for a degenerate band', () => {
    expect(rangePosition(5, 5, 5)).toBeNull();
  });
});

describe('priceLevels', () => {
  it('counts touches in ~1% buckets and drops sparse levels', () => {
    expect(priceLevels([100, 100, 100, 100])).toEqual([
      { price: 100, touches: 4 },
    ]);
  });

  it('is empty without data', () => {
    expect(priceLevels([])).toEqual([]);
  });
});
