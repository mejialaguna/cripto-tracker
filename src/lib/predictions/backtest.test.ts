import { backtestSeries } from './backtest';

import type { BacktestModelResult, BacktestResult } from './backtest';
import type { ObservedPrice } from './predict';

const point = (hourIndex: number, price: number): ObservedPrice => ({
  bucketTs: new Date(Date.UTC(2026, 0, 1, hourIndex)),
  price,
});

const model = (
  result: BacktestResult,
  version: string,
): BacktestModelResult | undefined =>
  result.models.find((entry) => entry.modelVersion === version);

describe('backtestSeries', () => {
  it('tallies each baseline walk-forward over a contiguous series', () => {
    // hours 0..3: up, down, up. Only the last-hour prediction stays pending.
    const result = backtestSeries([
      point(0, 100),
      point(1, 101),
      point(2, 100),
      point(3, 101),
    ]);

    expect(result.observations).toBe(4);
    expect(result.firstHour).toEqual(point(0, 100).bucketTs);
    expect(result.lastHour).toEqual(point(3, 101).bucketTs);
    expect(result.scoreableHours).toBe(3);

    expect(model(result, 'baseline-flat')).toEqual({
      modelVersion: 'baseline-flat',
      made: 4,
      scored: 3,
      correct: 0,
      accuracyPct: 0,
    });
    expect(model(result, 'baseline-majority')).toEqual({
      modelVersion: 'baseline-majority',
      made: 3,
      scored: 2,
      correct: 1,
      accuracyPct: 50,
    });
    expect(model(result, 'baseline-persistence')).toEqual({
      modelVersion: 'baseline-persistence',
      made: 3,
      scored: 2,
      correct: 0,
      accuracyPct: 0,
    });
  });

  it('sorts models by version and matches flat.scored to scoreableHours', () => {
    const result = backtestSeries([
      point(0, 100),
      point(1, 101),
      point(2, 102),
    ]);

    expect(result.models.map((entry) => entry.modelVersion)).toEqual([
      'baseline-flat',
      'baseline-majority',
      'baseline-persistence',
    ]);
    expect(model(result, 'baseline-flat')?.scored).toBe(result.scoreableHours);
  });

  it('leaves predictions pending across a gap and skips non-adjacent persistence', () => {
    // Gap between hour 1 and hour 3: the hour-1 prediction never scores, and at
    // hour 3 persistence is skipped (last two observations are not adjacent).
    const result = backtestSeries([
      point(0, 100),
      point(1, 101),
      point(3, 102),
    ]);

    expect(result.scoreableHours).toBe(1);
    expect(model(result, 'baseline-flat')).toEqual({
      modelVersion: 'baseline-flat',
      made: 3,
      scored: 1,
      correct: 0,
      accuracyPct: 0,
    });
    // Made once (hour 1) but its target (hour 2) never arrived → null accuracy.
    expect(model(result, 'baseline-majority')).toEqual({
      modelVersion: 'baseline-majority',
      made: 2,
      scored: 0,
      correct: 0,
      accuracyPct: null,
    });
    expect(model(result, 'baseline-persistence')).toEqual({
      modelVersion: 'baseline-persistence',
      made: 1,
      scored: 0,
      correct: 0,
      accuracyPct: null,
    });
  });

  it('does not let a future observation change earlier scoring (no leakage)', () => {
    const base = [point(0, 100), point(1, 101), point(2, 102)];
    const short = backtestSeries(base);
    // A wild spike 8 hours later (a gap) adds its own prediction but must not
    // retroactively create or alter any already-decided score.
    const long = backtestSeries([...base, point(10, 999_999)]);

    expect(long.scoreableHours).toBe(short.scoreableHours);
    expect(model(long, 'baseline-flat')?.scored).toBe(
      model(short, 'baseline-flat')?.scored,
    );
    expect(model(long, 'baseline-flat')?.correct).toBe(
      model(short, 'baseline-flat')?.correct,
    );
    expect(model(long, 'baseline-majority')?.correct).toBe(
      model(short, 'baseline-majority')?.correct,
    );
    // The future hour only adds `made`, never `scored`.
    expect(model(long, 'baseline-flat')?.made).toBe(4);
    expect(model(long, 'baseline-flat')?.scored).toBe(2);
  });

  it('reports an empty series honestly', () => {
    expect(backtestSeries([])).toEqual({
      observations: 0,
      firstHour: null,
      lastHour: null,
      scoreableHours: 0,
      models: [],
    });
  });

  it('makes only a pending flat prediction for a single observation', () => {
    const result = backtestSeries([point(0, 100)]);

    expect(result.scoreableHours).toBe(0);
    expect(result.models).toEqual([
      {
        modelVersion: 'baseline-flat',
        made: 1,
        scored: 0,
        correct: 0,
        accuracyPct: null,
      },
    ]);
  });
});
