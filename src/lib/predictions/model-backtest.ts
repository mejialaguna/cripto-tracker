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

/**
 * A calibrated probabilistic yardstick for the log-loss half of the §7 gate:
 * predict the *training* class frequencies for every test hour. The label-only
 * baselines have no probabilities, so this is the honest bar the logistic's
 * log-loss must beat. (Its balanced accuracy is degenerate — one class — so it
 * is a log-loss reference, not a balanced-accuracy competitor.)
 */
export const PRIOR_VERSION = 'baseline-prior';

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

export type Example = {
  /** Hour N, the one the prediction is made from. */
  hour: Date;
  features: number[];
  label: Direction;
  baseline: Record<string, Direction>;
};

/** One labeled example per scoreable, feature-eligible hour, in time order. */
export function buildExamples(
  series: readonly ObservedPrice[],
  windowHours: number = MAJORITY_WINDOW_HOURS,
  deadBand: number = DEFAULT_DEAD_BAND,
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
      hour: asOf.bucketTs,
      features,
      label: classifyReturn(returnFraction(asOf.price, next.price), deadBand),
      baseline,
    });
  }

  return examples;
}

/** Empirical class distribution of `labels`, as a probability per direction. */
function classFrequencies(
  labels: readonly Direction[],
): Record<Direction, number> {
  const counts: Record<Direction, number> = { up: 0, flat: 0, down: 0 };
  for (const label of labels) {
    counts[label] += 1;
  }
  const total = labels.length || 1;
  return {
    up: counts.up / total,
    flat: counts.flat / total,
    down: counts.down / total,
  };
}

/** Argmax direction of a probability record (up → flat → down on ties). */
function mostLikely(probabilities: Record<Direction, number>): Direction {
  let best: Direction = 'up';
  for (const direction of DIRECTIONS) {
    if (probabilities[direction] > probabilities[best]) {
      best = direction;
    }
  }
  return best;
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

export function evaluate(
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
 * Train the logistic on `train` and score it AND every baseline on `test` (the
 * same held-out hours → a fair comparison). Standardization stats and weights
 * come only from `train`, so `test` never informs the model.
 */
function evaluateSplit(
  train: readonly Example[],
  test: readonly Example[],
): ModelEval[] {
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

  const priorProbabilities = classFrequencies(
    train.map((example) => example.label),
  );
  const priorClass = mostLikely(priorProbabilities);

  const models: ModelEval[] = [
    evaluate(LOGISTIC_VERSION, modelPredictions, labels, modelProbabilities),
    evaluate(
      PRIOR_VERSION,
      test.map(() => priorClass),
      labels,
      test.map(() => priorProbabilities),
    ),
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

  return models;
}

/**
 * Train + evaluate the logistic against the baselines on a single chronological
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

  return {
    ...summary,
    models: evaluateSplit(
      examples.slice(0, trainCount),
      examples.slice(trainCount),
    ),
  };
}

export type WalkForwardFold = {
  trainCount: number;
  testCount: number;
  models: ModelEval[];
};

export type WalkForwardResult = {
  observations: number;
  examples: number;
  /** Empty when there isn't enough labeled history for the requested folds. */
  folds: WalkForwardFold[];
};

export type WalkForwardOptions = {
  windowHours?: number;
  deadBand?: number;
  /** Fraction reserved as the first fold's training set (grows each fold). */
  initialTrainFraction?: number;
  folds?: number;
  minTrain?: number;
  minFoldTest?: number;
};

/**
 * Expanding-window walk-forward (`docs/prediction-experiment.md` §6): after an
 * initial training slice, roll through `folds` contiguous test blocks, each time
 * retraining on ALL examples before the block and scoring on the block. This is
 * the only evaluation that mirrors real use (predicting hours that did not exist
 * at train time), and it exposes whether an edge is *sustained* across windows
 * rather than a single lucky hold-out.
 */
export function walkForwardModel(
  series: readonly ObservedPrice[],
  {
    windowHours = MAJORITY_WINDOW_HOURS,
    deadBand = DEFAULT_DEAD_BAND,
    initialTrainFraction = 0.5,
    folds = 5,
    minTrain = 100,
    minFoldTest = 30,
  }: WalkForwardOptions = {},
): WalkForwardResult {
  const examples = buildExamples(series, windowHours, deadBand);
  const summary = { observations: series.length, examples: examples.length };

  const initialTrain = Math.floor(examples.length * initialTrainFraction);
  const remaining = examples.length - initialTrain;
  const blockSize = Math.floor(remaining / folds);
  if (initialTrain < minTrain || blockSize < minFoldTest) {
    return { ...summary, folds: [] };
  }

  const results: WalkForwardFold[] = [];
  for (let fold = 0; fold < folds; fold += 1) {
    const testStart = initialTrain + fold * blockSize;
    // The last fold absorbs any remainder from the integer block size.
    const testEnd = fold === folds - 1 ? examples.length : testStart + blockSize;
    const train = examples.slice(0, testStart);
    const test = examples.slice(testStart, testEnd);
    results.push({
      trainCount: train.length,
      testCount: test.length,
      models: evaluateSplit(train, test),
    });
  }

  return { ...summary, folds: results };
}

export type WalkForwardEdge = {
  challenger: string;
  champion: string;
  foldCount: number;
  /** Folds where the challenger's balanced accuracy exceeds the champion's. */
  foldsWonBalanced: number;
  meanBalancedDelta: number | null;
  meanRawDelta: number | null;
};

/**
 * Summarize a challenger (e.g. the logistic) against a champion baseline across
 * the walk-forward folds — the "sustained?" signal the §7 gate cares about.
 * Balanced accuracy is the primary metric (raw accuracy is inflated by the class
 * mix); both deltas are averaged over folds.
 */
export function walkForwardEdge(
  result: WalkForwardResult,
  challenger: string,
  champion: string,
): WalkForwardEdge {
  const balancedDeltas: number[] = [];
  const rawDeltas: number[] = [];
  let foldsWonBalanced = 0;

  for (const fold of result.folds) {
    const challengerEval = fold.models.find((entry) => entry.model === challenger);
    const championEval = fold.models.find((entry) => entry.model === champion);
    const challengerBalanced = challengerEval?.balancedAccuracyPct ?? null;
    const championBalanced = championEval?.balancedAccuracyPct ?? null;
    const challengerRaw = challengerEval?.accuracyPct ?? null;
    const championRaw = championEval?.accuracyPct ?? null;

    if (challengerBalanced !== null && championBalanced !== null) {
      const delta = challengerBalanced - championBalanced;
      balancedDeltas.push(delta);
      if (delta > 0) {
        foldsWonBalanced += 1;
      }
    }
    if (challengerRaw !== null && championRaw !== null) {
      rawDeltas.push(challengerRaw - championRaw);
    }
  }

  const mean = (values: number[]): number | null =>
    values.length === 0
      ? null
      : values.reduce((sum, value) => sum + value, 0) / values.length;

  return {
    challenger,
    champion,
    foldCount: result.folds.length,
    foldsWonBalanced,
    meanBalancedDelta: mean(balancedDeltas),
    meanRawDelta: mean(rawDeltas),
  };
}

export type LivePrediction = {
  predictedClass: Direction;
  probabilities: Record<Direction, number>;
};

/**
 * Train the logistic on ALL labeled examples in `series` and predict the
 * next-hour direction + calibrated probabilities from the latest hour. The
 * latest hour has no successor yet, so it is never itself an example (no
 * leakage) — it is exactly the hour we predict from. Returns null when there
 * are too few examples to train or the trailing window is gappy, so the live
 * loop records an honest "no prediction" rather than a fabricated one. Pure —
 * `cycle.ts` owns the DB reads/writes.
 */
export function predictWithLogistic(
  series: readonly ObservedPrice[],
  {
    windowHours = MAJORITY_WINDOW_HOURS,
    deadBand = DEFAULT_DEAD_BAND,
    minTrain = 100,
  }: { windowHours?: number; deadBand?: number; minTrain?: number } = {},
): LivePrediction | null {
  const examples = buildExamples(series, windowHours, deadBand);
  if (examples.length < minTrain) {
    return null;
  }
  const model = trainLogistic(
    examples.map((example) => example.features),
    examples.map((example) => example.label),
  );
  const features = buildFeatures(series);
  if (features === null) {
    return null;
  }
  return {
    predictedClass: predictDirection(model, features),
    probabilities: predictProba(model, features),
  };
}
