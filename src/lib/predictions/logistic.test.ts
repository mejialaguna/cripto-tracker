import { predictDirection, predictProba, trainLogistic } from './logistic';

import type { Direction } from './baselines';

// Three well-separated clusters in 2-D — linearly separable, so a correct
// softmax classifier must learn to place each cluster in its own class.
const CLUSTERS: ReadonlyArray<[number, number, Direction]> = [
  [2, 0, 'up'],
  [2.1, 0.1, 'up'],
  [1.9, -0.1, 'up'],
  [0, 2, 'flat'],
  [0.1, 2.1, 'flat'],
  [-0.1, 1.9, 'flat'],
  [-2, -2, 'down'],
  [-2.1, -1.9, 'down'],
  [-1.9, -2.1, 'down'],
];

const features = CLUSTERS.map(([x, y]) => [x, y]);
const labels = CLUSTERS.map(([, , label]) => label);

describe('trainLogistic', () => {
  it('learns to classify linearly separable clusters', () => {
    const model = trainLogistic(features, labels);
    const predictions = features.map((row) => predictDirection(model, row));
    expect(predictions).toEqual(labels);
  });

  it('is deterministic — same inputs yield the same weights', () => {
    const a = trainLogistic(features, labels);
    const b = trainLogistic(features, labels);
    expect(b.weights).toEqual(a.weights);
    expect(b.bias).toEqual(a.bias);
  });
});

describe('predictProba', () => {
  it('returns a valid probability distribution', () => {
    const model = trainLogistic(features, labels);
    const proba = predictProba(model, [2, 0]);
    const total = proba.up + proba.flat + proba.down;
    expect(total).toBeCloseTo(1, 10);
    for (const value of [proba.up, proba.flat, proba.down]) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
    // The 'up' cluster centre should be most probably 'up'.
    expect(proba.up).toBeGreaterThan(proba.flat);
    expect(proba.up).toBeGreaterThan(proba.down);
  });
});
