import type { Direction } from './baselines';

/**
 * A small, dependency-free multinomial (3-class) logistic regression — the first
 * "richer than a baseline" model for the measured experiment
 * (`docs/prediction-experiment.md` §5/§8, Option A). Pure: features come from
 * `features.ts`, evaluation from `model-backtest.ts`. Deterministic — weights
 * start at zero and training is full-batch gradient descent, so the same inputs
 * always give the same model (reproducible backtests, no RNG).
 */

/** Fixed class order for softmax outputs and label encoding. */
const CLASSES: readonly Direction[] = ['up', 'flat', 'down'];

export type LogisticModel = {
  /** `weights[class][feature]` on standardized features. */
  weights: number[][];
  bias: number[];
  /** Per-feature standardization stats from the training set. */
  mean: number[];
  std: number[];
};

export type LogisticOptions = {
  learningRate?: number;
  epochs?: number;
  /** L2 penalty strength (weights only; the bias is never regularized). */
  l2?: number;
};

const DEFAULT_LEARNING_RATE = 0.3;
const DEFAULT_EPOCHS = 500;
const DEFAULT_L2 = 0.01;

function dot(a: readonly number[], b: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    sum += (a[i] ?? 0) * (b[i] ?? 0);
  }
  return sum;
}

function softmax(logits: readonly number[]): number[] {
  const max = Math.max(...logits);
  const exps = logits.map((z) => Math.exp(z - max));
  const total = exps.reduce((sum, value) => sum + value, 0) || 1;
  return exps.map((value) => value / total);
}

function standardizationStats(
  features: readonly number[][],
  dimension: number,
): { mean: number[]; std: number[] } {
  const mean = new Array<number>(dimension).fill(0);
  const std = new Array<number>(dimension).fill(1);
  const count = features.length;
  if (count === 0) {
    return { mean, std };
  }
  for (let j = 0; j < dimension; j += 1) {
    let sum = 0;
    for (const row of features) {
      sum += row[j] ?? 0;
    }
    const columnMean = sum / count;
    let squared = 0;
    for (const row of features) {
      const centered = (row[j] ?? 0) - columnMean;
      squared += centered * centered;
    }
    const variance = squared / count;
    mean[j] = columnMean;
    std[j] = variance > 1e-12 ? Math.sqrt(variance) : 1;
  }
  return { mean, std };
}

function standardize(
  features: readonly number[],
  mean: readonly number[],
  std: readonly number[],
): number[] {
  return features.map((value, j) => (value - (mean[j] ?? 0)) / (std[j] ?? 1));
}

/**
 * Fit an L2-regularized softmax classifier. `features` and `labels` are aligned;
 * features are z-scored using training stats stored on the returned model so
 * `predictProba` applies the identical transform. Chronological train/test
 * splitting (no leakage) is the caller's responsibility.
 */
export function trainLogistic(
  features: readonly number[][],
  labels: readonly Direction[],
  options: LogisticOptions = {},
): LogisticModel {
  const learningRate = options.learningRate ?? DEFAULT_LEARNING_RATE;
  const epochs = options.epochs ?? DEFAULT_EPOCHS;
  const l2 = options.l2 ?? DEFAULT_L2;

  const count = features.length;
  const dimension = features[0]?.length ?? 0;
  const { mean, std } = standardizationStats(features, dimension);

  const standardized = features.map((row) => standardize(row, mean, std));
  const targets = labels.map((label) => CLASSES.indexOf(label));

  const weights = CLASSES.map(() => new Array<number>(dimension).fill(0));
  const bias = new Array<number>(CLASSES.length).fill(0);
  if (count === 0) {
    return { weights, bias, mean, std };
  }

  for (let epoch = 0; epoch < epochs; epoch += 1) {
    const gradWeights = CLASSES.map(() => new Array<number>(dimension).fill(0));
    const gradBias = new Array<number>(CLASSES.length).fill(0);

    for (let i = 0; i < count; i += 1) {
      const row = standardized[i];
      if (row === undefined) {
        continue;
      }
      const logits = CLASSES.map((_, k) => (bias[k] ?? 0) + dot(weights[k] ?? [], row));
      const probabilities = softmax(logits);
      for (let k = 0; k < CLASSES.length; k += 1) {
        const error = (probabilities[k] ?? 0) - (targets[i] === k ? 1 : 0);
        gradBias[k] = (gradBias[k] ?? 0) + error;
        const gradRow = gradWeights[k];
        if (gradRow === undefined) {
          continue;
        }
        for (let j = 0; j < dimension; j += 1) {
          gradRow[j] = (gradRow[j] ?? 0) + error * (row[j] ?? 0);
        }
      }
    }

    for (let k = 0; k < CLASSES.length; k += 1) {
      bias[k] = (bias[k] ?? 0) - learningRate * ((gradBias[k] ?? 0) / count);
      const weightRow = weights[k];
      const gradRow = gradWeights[k];
      if (weightRow === undefined || gradRow === undefined) {
        continue;
      }
      for (let j = 0; j < dimension; j += 1) {
        const gradient = (gradRow[j] ?? 0) / count + l2 * (weightRow[j] ?? 0);
        weightRow[j] = (weightRow[j] ?? 0) - learningRate * gradient;
      }
    }
  }

  return { weights, bias, mean, std };
}

/** Class probabilities for one feature vector, keyed by direction. */
export function predictProba(
  model: LogisticModel,
  features: readonly number[],
): Record<Direction, number> {
  const row = standardize(features, model.mean, model.std);
  const logits = CLASSES.map((_, k) => (model.bias[k] ?? 0) + dot(model.weights[k] ?? [], row));
  const probabilities = softmax(logits);
  return {
    up: probabilities[0] ?? 0,
    flat: probabilities[1] ?? 0,
    down: probabilities[2] ?? 0,
  };
}

/** The most probable direction (argmax over the softmax outputs). */
export function predictDirection(
  model: LogisticModel,
  features: readonly number[],
): Direction {
  const probabilities = predictProba(model, features);
  let best: Direction = 'up';
  for (const direction of CLASSES) {
    if (probabilities[direction] > probabilities[best]) {
      best = direction;
    }
  }
  return best;
}
