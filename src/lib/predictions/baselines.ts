/**
 * Naive baselines for the measured prediction experiment
 * (`docs/prediction-experiment.md` §5). These are the yardstick the richer
 * models must beat — "beat naive, out-of-sample, per coin" is the bar.
 *
 * Each predicts the next-hour direction (up / flat / down) from information
 * observable at or before hour N — never the future (no label leakage). They
 * are pure: the hourly loop (step 3) derives the return inputs from
 * `price_observations` and owns persistence and scoring.
 */

export type Direction = 'up' | 'flat' | 'down';

/**
 * Default dead-band ε: a move with |return| ≤ ε counts as 'flat'. It stops a
 * model from being graded on microscopic noise and makes 'flat' an honest,
 * common outcome (spec §2). The final value is still an open decision
 * (spec §12.2), so callers may pass their own.
 */
export const DEFAULT_DEAD_BAND = 0.0005;

/** Fractional return from `from` to `to` (e.g. 100 → 110 is 0.1). */
export function returnFraction(from: number, to: number): number {
  return to / from - 1;
}

/**
 * Bucket a fractional return (e.g. 0.012 = +1.2%) into a direction with a
 * symmetric dead-band: |return| ≤ deadBand → 'flat'. `deadBand` is expected
 * non-negative.
 */
export function classifyReturn(
  returnValue: number,
  deadBand: number = DEFAULT_DEAD_BAND,
): Direction {
  if (returnValue > deadBand) {
    return 'up';
  }
  if (returnValue < -deadBand) {
    return 'down';
  }
  return 'flat';
}

/** `baseline-flat` — always predict 'flat' (spec §5). */
export function predictFlat(): Direction {
  return 'flat';
}

/**
 * `baseline-persistence` — predict the next hour repeats the last hour's move
 * (momentum-of-1). `lastReturn` is the realized N-1 → N fractional return.
 */
export function predictPersistence(
  lastReturn: number,
  deadBand: number = DEFAULT_DEAD_BAND,
): Direction {
  return classifyReturn(lastReturn, deadBand);
}

/**
 * `baseline-majority` — predict the most common class over the training window.
 * `trainingReturns` are the realized fractional returns observable as-of N.
 * Among the classes tied for the highest count, precedence is 'flat' → 'up' →
 * 'down' (flat is the conservative default); an empty window yields 'flat'.
 */
export function predictMajority(
  trainingReturns: readonly number[],
  deadBand: number = DEFAULT_DEAD_BAND,
): Direction {
  const counts: Record<Direction, number> = { up: 0, flat: 0, down: 0 };
  for (const value of trainingReturns) {
    counts[classifyReturn(value, deadBand)] += 1;
  }

  // Iterating in precedence order and replacing only on a strict increase makes
  // the first-listed class win any tie for the maximum count.
  const precedence: readonly Direction[] = ['flat', 'up', 'down'];
  let best: Direction = 'flat';
  for (const candidate of precedence) {
    if (counts[candidate] > counts[best]) {
      best = candidate;
    }
  }
  return best;
}
