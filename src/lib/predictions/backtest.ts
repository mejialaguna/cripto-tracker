import { DEFAULT_DEAD_BAND } from './baselines';
import {
  buildBaselinePredictions,
  MAJORITY_WINDOW_HOURS,
  scorePrediction,
} from './predict';

import type { ObservedPrice } from './predict';

/**
 * Offline backtest for the measured experiment (`docs/prediction-experiment.md`
 * §10.2): replay a coin's full collected hourly series through the *same* pure
 * predict/score logic the live loop uses, to produce the walk-forward baseline
 * numbers a richer model must beat. Pure — no DB; `backtest-cli.ts` feeds it the
 * series read from `price_observations` and prints the report.
 *
 * Walk-forward by construction, no leakage: at each hour N it predicts N+1 from
 * the trailing `[N - windowHours, N]` slice only, and validates on N+1 (a
 * chronologically-later hour), never a random fold. The result mirrors what the
 * live scoreboard would show had the loop run over all of this history.
 */

const HOUR_MS = 60 * 60 * 1000;

export type BacktestModelResult = {
  modelVersion: string;
  made: number;
  scored: number;
  correct: number;
  /** Correct / scored as a percent; `null` until at least one is scored. */
  accuracyPct: number | null;
};

export type BacktestResult = {
  observations: number;
  firstHour: Date | null;
  lastHour: Date | null;
  /** Hours whose next observation is exactly 1h later — the max scoreable count. */
  scoreableHours: number;
  models: BacktestModelResult[];
};

export type BacktestOptions = {
  windowHours?: number;
  deadBand?: number;
};

type Tally = { made: number; scored: number; correct: number };

/**
 * Replay `series` (one coin, oldest→newest hourly observations) and tally each
 * baseline's out-of-sample record. `made` counts every hour the model produced a
 * prediction; `scored`/`correct` count only those whose N+1 target actually
 * arrived — a gap leaves the prediction pending, exactly as the live loop does.
 */
export function backtestSeries(
  series: readonly ObservedPrice[],
  {
    windowHours = MAJORITY_WINDOW_HOURS,
    deadBand = DEFAULT_DEAD_BAND,
  }: BacktestOptions = {},
): BacktestResult {
  const tallies = new Map<string, Tally>();
  const tally = (modelVersion: string): Tally => {
    let entry = tallies.get(modelVersion);
    if (entry === undefined) {
      entry = { made: 0, scored: 0, correct: 0 };
      tallies.set(modelVersion, entry);
    }
    return entry;
  };

  let windowStartIndex = 0;
  let scoreableHours = 0;

  for (let i = 0; i < series.length; i += 1) {
    const asOf = series[i];
    if (asOf === undefined) {
      continue;
    }

    // Drop observations older than the trailing window, but never past N itself,
    // so the window always ends at N (as-of-N inputs, matching the live loop).
    const windowStartMs = asOf.bucketTs.getTime() - windowHours * HOUR_MS;
    while (windowStartIndex < i) {
      const oldest = series[windowStartIndex];
      if (oldest === undefined || oldest.bucketTs.getTime() >= windowStartMs) {
        break;
      }
      windowStartIndex += 1;
    }

    const predictions = buildBaselinePredictions(
      series.slice(windowStartIndex, i + 1),
      deadBand,
    );

    // Scoreable only when the next observation is exactly one hour later; a gap
    // (or the end of history) leaves the N+1 prediction pending, never guessed.
    const next = series[i + 1];
    const scoreable =
      next !== undefined &&
      next.bucketTs.getTime() - asOf.bucketTs.getTime() === HOUR_MS;
    if (scoreable) {
      scoreableHours += 1;
    }

    for (const prediction of predictions) {
      const entry = tally(prediction.modelVersion);
      entry.made += 1;
      if (scoreable && next !== undefined) {
        const { correct } = scorePrediction(
          asOf.price,
          next.price,
          prediction.predictedClass,
          deadBand,
        );
        entry.scored += 1;
        if (correct) {
          entry.correct += 1;
        }
      }
    }
  }

  const models: BacktestModelResult[] = [...tallies.entries()]
    .map(([modelVersion, { made, scored, correct }]) => ({
      modelVersion,
      made,
      scored,
      correct,
      accuracyPct: scored === 0 ? null : (correct / scored) * 100,
    }))
    .sort((a, b) => a.modelVersion.localeCompare(b.modelVersion));

  const first = series[0];
  const last = series[series.length - 1];
  return {
    observations: series.length,
    firstHour: first?.bucketTs ?? null,
    lastHour: last?.bucketTs ?? null,
    scoreableHours,
    models,
  };
}
