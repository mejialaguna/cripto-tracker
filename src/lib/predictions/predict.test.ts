import {
  buildBaselinePredictions,
  hourlyReturns,
  isPredictable,
  scorePrediction,
} from './predict';

import type { ObservedPrice } from './predict';

const point = (hourIndex: number, price: number): ObservedPrice => ({
  bucketTs: new Date(Date.UTC(2026, 0, 1, hourIndex)),
  price,
});

const byVersion = (recent: ObservedPrice[]): Record<string, string> =>
  Object.fromEntries(
    buildBaselinePredictions(recent).map((prediction) => [
      prediction.modelVersion,
      prediction.predictedClass,
    ]),
  );

describe('hourlyReturns', () => {
  it('computes returns between adjacent hours', () => {
    const returns = hourlyReturns([
      point(0, 100),
      point(1, 101),
      point(2, 102),
    ]);
    expect(returns).toHaveLength(2);
    expect(returns[0]).toBeCloseTo(0.01, 6);
    expect(returns[1]).toBeCloseTo(0.009901, 6);
  });

  it('drops a return that spans a gap', () => {
    // Hours 1 and 3 are two hours apart — that move is not a 1h return.
    const returns = hourlyReturns([
      point(0, 100),
      point(1, 101),
      point(3, 110),
    ]);
    expect(returns).toHaveLength(1);
    expect(returns[0]).toBeCloseTo(0.01, 6);
  });

  it('returns empty for a single point or none', () => {
    expect(hourlyReturns([point(0, 100)])).toEqual([]);
    expect(hourlyReturns([])).toEqual([]);
  });
});

describe('buildBaselinePredictions', () => {
  it('includes all three baselines for a contiguous window', () => {
    expect(byVersion([point(0, 100), point(1, 101), point(2, 103)])).toEqual({
      'baseline-flat': 'flat',
      'baseline-persistence': 'up',
      'baseline-majority': 'up',
    });
  });

  it('lets persistence and majority disagree', () => {
    // Two down moves then one up: majority down, but the last move (up) drives
    // persistence.
    expect(
      byVersion([point(0, 100), point(1, 99), point(2, 98), point(3, 99)]),
    ).toEqual({
      'baseline-flat': 'flat',
      'baseline-persistence': 'up',
      'baseline-majority': 'down',
    });
  });

  it('omits persistence when the last two hours are not adjacent', () => {
    expect(byVersion([point(0, 100), point(1, 101), point(3, 102)])).toEqual({
      'baseline-flat': 'flat',
      'baseline-majority': 'up',
    });
  });

  it('returns only flat for a single observation', () => {
    expect(byVersion([point(0, 100)])).toEqual({ 'baseline-flat': 'flat' });
  });
});

describe('scorePrediction', () => {
  it('marks a correct up call', () => {
    expect(scorePrediction(100, 102, 'up')).toEqual({
      actualClass: 'up',
      correct: true,
    });
  });

  it('reports the actual class when the call was wrong', () => {
    expect(scorePrediction(100, 98, 'up')).toEqual({
      actualClass: 'down',
      correct: false,
    });
  });

  it('treats a move within the dead-band as flat', () => {
    expect(scorePrediction(100, 100.01, 'flat')).toEqual({
      actualClass: 'flat',
      correct: true,
    });
  });
});

describe('isPredictable', () => {
  it('excludes the stablecoin and keeps the other coins', () => {
    expect(isPredictable('tether')).toBe(false);
    expect(isPredictable('bitcoin')).toBe(true);
  });
});
