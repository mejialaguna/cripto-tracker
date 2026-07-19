import { backtestModel, LOGISTIC_VERSION } from './model-backtest';

import type { ObservedPrice } from './predict';

const point = (hourIndex: number, price: number): ObservedPrice => ({
  bucketTs: new Date(Date.UTC(2026, 0, 1, hourIndex)),
  price,
});

// A deterministic oscillating series — varied up/down moves so labels span all
// three classes, contiguous so every eligible hour yields an example.
const wave = (count: number): ObservedPrice[] =>
  Array.from({ length: count }, (_, hour) =>
    point(hour, 100 + 5 * Math.sin(hour / 3) + 2 * Math.sin(hour / 7)),
  );

describe('backtestModel', () => {
  it('returns no models when there is not enough labeled history', () => {
    const result = backtestModel(wave(40));
    expect(result.models).toEqual([]);
    expect(result.trainCount + result.testCount).toBe(result.examples);
  });

  it('scores the logistic and every baseline on the same held-out test set', () => {
    const result = backtestModel(wave(400));

    expect(result.trainCount + result.testCount).toBe(result.examples);
    expect(result.testCount).toBeGreaterThan(0);

    const versions = result.models.map((entry) => entry.model);
    expect(versions).toContain(LOGISTIC_VERSION);
    expect(versions).toContain('baseline-flat');
    expect(versions).toContain('baseline-majority');
    expect(versions).toContain('baseline-persistence');

    // Fair comparison: every model is scored on the identical test hours.
    for (const entry of result.models) {
      expect(entry.scored).toBe(result.testCount);
      expect(entry.accuracyPct).not.toBeNull();
      expect(entry.accuracyPct ?? -1).toBeGreaterThanOrEqual(0);
      expect(entry.accuracyPct ?? 101).toBeLessThanOrEqual(100);
    }

    // Only the probabilistic model has a log-loss; baselines report null.
    const logistic = result.models.find((e) => e.model === LOGISTIC_VERSION);
    expect(typeof logistic?.logLoss).toBe('number');
    expect(Number.isFinite(logistic?.logLoss ?? NaN)).toBe(true);
    const majority = result.models.find((e) => e.model === 'baseline-majority');
    expect(majority?.logLoss).toBeNull();
  });

  it('is deterministic across runs', () => {
    const a = backtestModel(wave(400));
    const b = backtestModel(wave(400));
    expect(b.models).toEqual(a.models);
  });
});
