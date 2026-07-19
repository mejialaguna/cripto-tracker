import { classifyReturn, DEFAULT_DEAD_BAND, returnFraction } from './baselines';
import { buildFeatures } from './features';
import { predictDirection, predictProba, trainLogistic } from './logistic';
import { buildBaselinePredictions, MAJORITY_WINDOW_HOURS } from './predict';

import type { Direction } from './baselines';
import type { ObservedPrice } from './predict';

/**
 * Wires the learned model (`logistic.ts`) into the backtest as a *fair*,
 * leakage-free comparison against the baselines (`docs/prediction-experiment.md`
 * §7/§10.3). Pure — the CLI feeds it a coin's collected series.
 *
 * One chronological hold-out: build a labeled example per scoreable hour
 * (features as-of N + the actual N→N+1 direction), split by time (never random),
 * train the logistic on the earlier slice, and score the logistic AND every
 * baseline on the SAME later slice. Standardization stats and weights come only
 * from the training slice, so the test hours never inform the model.
 */

const HOUR_MS = 60 * 60 * 1000;

export const LOGISTIC_VERSION = 'logistic-v1';

const DIRECTIONS: readonly Direction[] = ['up', 'flat', 'down'];

export type ModelEval = {
  model: string;
  scored: number;
  correct: number;
  accuracyPct: number | null;
  /** Mean per-class recall — guards against just predicting the common class. */
  balancedAccuracyPct: number | null;
  /** Mean cross-entropy; only the probabilistic model has one (baselines: null). */
  logLoss: number | null;
};

export type ModelBacktestResult = {
  observations: number;
  examples: number;
  trainCount: number;
  testCount: number;
  /** Empty when there isn't enough labeled history to train + hold out. */
  models: ModelEval[];
};

export type ModelBacktestOptions = {
  windowHours?: number;
  deadBand?: number;
  trainFraction?: number;
  minTrain?: number;
  minTest?: number;
};

type Example = {
  features: number[];
  label: Direction;
  baseline: Record<string, Direction>;
};

/** One labeled example per scoreable, feature-eligible hour, in time order. */
function buildExamples(
  series: readonly ObservedPrice[],
  windowHours: number,
  deadBand: number,
): Example[] {
  const examples: Example[] = [];
  let windowStartIndex = 0;

  for (let i = 0; i < series.length; i += 1) {
    const asOf = series[i];
    if (asOf === undefined) {
      continue;
    }
    const windowStartMs = asOf.bucketTs.getTime() - windowHours * HOUR_MS;
    while (windowStartIndex < i) {
      const oldest = series[windowStartIndex];
      if (oldest === undefined || oldest.bucketTs.getTime() >= windowStartMs) {
        break;
      }
      windowStartIndex += 1;
    }

    const next = series[i + 1];
    if (
      next === undefined ||
      next.bucketTs.getTime() - asOf.bucketTs.getTime() !== HOUR_MS
    ) {
      continue; // only scoreable hours can be labeled
    }

    const window = series.slice(windowStartIndex, i + 1);
    const features = buildFeatures(window);
    if (features === null) {
      continue; // thin/gappy history → no example
    }

    const baseline: Record<string, Direction> = {};
    for (const prediction of buildBaselinePredictions(window, deadBand)) {
      baseline[prediction.modelVersion] = prediction.predictedClass;
    }

    examples.push({
      features,
      label: classifyReturn(returnFraction(asOf.price, next.price), deadBand),
      baseline,
    });
  }

  return examples;
}

function balancedAccuracyPct(
  predictions: readonly Direction[],
  labels: readonly Direction[],
): number | null {
  const recalls: number[] = [];
  for (const direction of DIRECTIONS) {
    let hits = 0;
    let total = 0;
    labels.forEach((label, index) => {
      if (label === direction) {
        total += 1;
        if (predictions[index] === direction) {
          hits += 1;
        }
      }
    });
    if (total > 0) {
      recalls.push(hits / total);
    }
  }
  if (recalls.length === 0) {
    return null;
  }
  return (recalls.reduce((sum, value) => sum + value, 0) / recalls.length) * 100;
}

function evaluate(
  model: string,
  predictions: readonly Direction[],
  labels: readonly Direction[],
  probabilities: ReadonlyArray<Record<Direction, number>> | null,
): ModelEval {
  const scored = labels.length;
  let correct = 0;
  labels.forEach((label, index) => {
    if (predictions[index] === label) {
      correct += 1;
    }
  });

  let logLoss: number | null = null;
  if (probabilities !== null) {
    const epsilon = 1e-15;
    let sum = 0;
    labels.forEach((label, index) => {
      const probability = probabilities[index]?.[label] ?? epsilon;
      sum += -Math.log(Math.min(1, Math.max(epsilon, probability)));
    });
    logLoss = scored === 0 ? null : sum / scored;
  }

  return {
    model,
    scored,
    correct,
    accuracyPct: scored === 0 ? null : (correct / scored) * 100,
    balancedAccuracyPct: balancedAccuracyPct(predictions, labels),
    logLoss,
  };
}

/**
 * Train + evaluate the logistic against the baselines on a chronological
 * hold-out. Returns `models: []` (with the counts) when there isn't enough
 * labeled history — an honest "not yet" rather than a fabricated score.
 */
export function backtestModel(
  series: readonly ObservedPrice[],
  {
    windowHours = MAJORITY_WINDOW_HOURS,
    deadBand = DEFAULT_DEAD_BAND,
    trainFraction = 0.7,
    minTrain = 100,
    minTest = 50,
  }: ModelBacktestOptions = {},
): ModelBacktestResult {
  const examples = buildExamples(series, windowHours, deadBand);
  const trainCount = Math.floor(examples.length * trainFraction);
  const testCount = examples.length - trainCount;
  const summary = {
    observations: series.length,
    examples: examples.length,
    trainCount,
    testCount,
  };

  if (trainCount < minTrain || testCount < minTest) {
    return { ...summary, models: [] };
  }

  const train = examples.slice(0, trainCount);
  const test = examples.slice(trainCount);
  const labels = test.map((example) => example.label);

  const model = trainLogistic(
    train.map((example) => example.features),
    train.map((example) => example.label),
  );
  const modelPredictions = test.map((example) =>
    predictDirection(model, example.features),
  );
  const modelProbabilities = test.map((example) =>
    predictProba(model, example.features),
  );

  const models: ModelEval[] = [
    evaluate(LOGISTIC_VERSION, modelPredictions, labels, modelProbabilities),
  ];

  const baselineVersions = new Set<string>();
  for (const example of test) {
    for (const version of Object.keys(example.baseline)) {
      baselineVersions.add(version);
    }
  }
  for (const version of [...baselineVersions].sort()) {
    const predictions = test.map((example) => example.baseline[version] ?? 'flat');
    models.push(evaluate(version, predictions, labels, null));
  }

  return { ...summary, models };
}
