import {
  backtestModel,
  LOGISTIC_VERSION,
  predictWithLogistic,
  PRIOR_VERSION,
  walkForwardEdge,
  walkForwardModel,
} from './model-backtest';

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

    // The class-prior baseline is the probabilistic yardstick for the gate's
    // log-loss half, so it carries a numeric log-loss (unlike label baselines).
    const prior = result.models.find((e) => e.model === PRIOR_VERSION);
    expect(typeof prior?.logLoss).toBe('number');
  });

  it('is deterministic across runs', () => {
    const a = backtestModel(wave(400));
    const b = backtestModel(wave(400));
    expect(b.models).toEqual(a.models);
  });
});

describe('walkForwardModel', () => {
  it('returns no folds when there is not enough labeled history', () => {
    expect(walkForwardModel(wave(40)).folds).toEqual([]);
  });

  it('rolls through the requested folds with a growing train set', () => {
    const result = walkForwardModel(wave(600), { folds: 5 });

    expect(result.folds).toHaveLength(5);
    // Expanding window: each fold trains on strictly more than the previous.
    for (let i = 1; i < result.folds.length; i += 1) {
      const prev = result.folds[i - 1];
      const curr = result.folds[i];
      expect(curr?.trainCount ?? 0).toBeGreaterThan(prev?.trainCount ?? 0);
    }
    // Every fold scores the logistic and the baselines on its own test block.
    for (const fold of result.folds) {
      expect(fold.testCount).toBeGreaterThan(0);
      const versions = fold.models.map((entry) => entry.model);
      expect(versions).toContain(LOGISTIC_VERSION);
      expect(versions).toContain('baseline-majority');
      for (const entry of fold.models) {
        expect(entry.scored).toBe(fold.testCount);
      }
    }
  });

  it('summarizes the challenger edge across folds', () => {
    const result = walkForwardModel(wave(600), { folds: 5 });
    const edge = walkForwardEdge(result, LOGISTIC_VERSION, 'baseline-majority');

    expect(edge.foldCount).toBe(5);
    expect(edge.foldsWonBalanced).toBeGreaterThanOrEqual(0);
    expect(edge.foldsWonBalanced).toBeLessThanOrEqual(5);
    expect(typeof edge.meanBalancedDelta).toBe('number');
    expect(typeof edge.meanRawDelta).toBe('number');
  });
});

describe('predictWithLogistic', () => {
  it('returns null when history is too thin to train', () => {
    expect(predictWithLogistic(wave(40))).toBeNull();
  });

  it('predicts a next-hour direction with a valid probability distribution', () => {
    const prediction = predictWithLogistic(wave(600));

    expect(prediction).not.toBeNull();
    if (prediction === null) {
      return;
    }
    expect(['up', 'flat', 'down']).toContain(prediction.predictedClass);

    const { up, flat, down } = prediction.probabilities;
    expect(up + flat + down).toBeCloseTo(1, 10);
    // The reported class is the argmax of the distribution.
    expect(prediction.probabilities[prediction.predictedClass]).toBe(
      Math.max(up, flat, down),
    );
  });
});
