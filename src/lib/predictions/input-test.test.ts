import {
  bitcoinInput,
  clockInput,
  compareInputs,
  gainRange,
  helpsCoin,
  keepInput,
  randomInput,
  volumeInput,
} from './input-test';
import { buildExamples } from './model-backtest';

import type { ExtraInput, InputResult } from './input-test';
import type { ObservedPrice } from './predict';

const START = Date.UTC(2026, 0, 1);
const at = (hour: number): Date => new Date(START + hour * 60 * 60 * 1000);

/** Moves up or down by 1% in an order that past prices do not show. */
const jumpy = (count: number): ObservedPrice[] => {
  const coin = randomInput(9);
  let price = 100;
  return Array.from({ length: count }, (_, hour) => {
    price *= (coin.featuresAt(at(hour))?.[0] ?? 0) > 0.5 ? 1.01 : 0.99;
    return { bucketTs: at(hour), price };
  });
};

const result = (balanced: number, logLoss: number): InputResult => ({
  input: 'x',
  blocks: 5,
  blocksWonBalanced: balanced,
  blocksWonLogLoss: logLoss,
  balancedGain: 0,
  logLossGain: 0,
  hourlyGains: [],
});

describe('inputs', () => {
  const volumes = Array.from({ length: 200 }, (_, hour) => ({
    bucketTs: at(hour),
    volume24h: 100 + hour,
  }));

  it('never read an hour after the one they are for', () => {
    const later = volumes.map((point, hour) =>
      hour > 180 ? { ...point, volume24h: 1 } : point,
    );
    expect(volumeInput(later).featuresAt(at(180))).toEqual(
      volumeInput(volumes).featuresAt(at(180)),
    );
    const prices = jumpy(200);
    const changed = prices.map((point, hour) =>
      hour > 180 ? { ...point, price: 1 } : point,
    );
    expect(bitcoinInput(changed).featuresAt(at(180))).toEqual(
      bitcoinInput(prices).featuresAt(at(180)),
    );
  });

  it('are null when an hour is missing', () => {
    const gap = volumes.filter((_, hour) => hour !== 179);
    expect(volumeInput(gap).featuresAt(at(180))).toBeNull();
    expect(volumeInput(volumes).featuresAt(at(50))).toBeNull();
    const prices = jumpy(200).filter((_, hour) => hour !== 177);
    expect(bitcoinInput(prices).featuresAt(at(180))).toBeNull();
    expect(bitcoinInput(prices).featuresAt(at(181))).toHaveLength(2);
  });

  it('measure moves from the exact past hour', () => {
    const [hour, day, week, ...more] =
      volumeInput(volumes).featuresAt(at(180)) ?? [];
    expect(hour).toBeCloseTo(Math.log(280 / 279), 10);
    expect(day).toBeCloseTo(Math.log(280 / 256), 10);
    // The last 168 hours hold 113 to 280, so their average is 196.5.
    expect(week).toBeCloseTo(Math.log(280 / 196.5), 10);
    expect(more).toEqual([]);

    const prices = volumes.map(({ bucketTs, volume24h }) => ({
      bucketTs,
      price: volume24h,
    }));
    const [last, three, ...others] =
      bitcoinInput(prices).featuresAt(at(180)) ?? [];
    expect(last).toBeCloseTo(280 / 279 - 1, 10);
    expect(three).toBeCloseTo(280 / 277 - 1, 10);
    expect(others).toEqual([]);
  });

  it('put 23:00 next to 00:00', () => {
    const [a = 0, b = 0] = clockInput().featuresAt(at(23)) ?? [];
    const [c = 0, d = 0] = clockInput().featuresAt(at(24)) ?? [];
    expect(Math.hypot(a - c, b - d)).toBeLessThan(0.3);
  });
});

describe('compareInputs', () => {
  const series = jumpy(500);
  const small = { minTrain: 100, minTest: 20 };
  const priceAt = new Map(
    series.map(({ bucketTs, price }) => [bucketTs.getTime(), price]),
  );
  /** Cheats: it knows the next hour. The test must be able to see real help. */
  const oracle: ExtraInput = {
    name: 'oracle',
    featuresAt: (hour) => {
      const now = priceAt.get(hour.getTime()) ?? 1;
      const next = priceAt.get(hour.getTime() + 60 * 60 * 1000) ?? now;
      return [next / now - 1];
    },
  };

  it('sees an input that helps, and not one that is random', () => {
    const { results } = compareInputs(series, [oracle, randomInput(1)], small);
    const [good, random] = results;
    if (good === undefined || random === undefined) {
      throw new Error('Expected two results');
    }
    expect(helpsCoin(good)).toBe(true);
    expect(gainRange([good])?.low).toBeGreaterThan(0.1);
    expect(helpsCoin(random)).toBe(false);
    expect(gainRange([random])?.low).toBeLessThan(0);
  });

  it('leaves out an hour for every input when one of them lacks it', () => {
    const isMissing = (hour: Date): boolean => hour.getUTCHours() === 7;
    const patchy: ExtraInput = {
      name: 'patchy',
      featuresAt: (hour) => (isMissing(hour) ? null : [1]),
    };
    const eligible = buildExamples(series);
    const missing = eligible.filter(({ hour }) => isMissing(hour)).length;
    const { hours, results } = compareInputs(
      series,
      [randomInput(1), patchy],
      small,
    );
    expect(missing).toBeGreaterThan(0);
    expect(hours).toBe(eligible.length - missing);
    expect(results).toHaveLength(2);
    for (const { hourlyGains } of results) {
      expect(hourlyGains.some(({ hour }) => isMissing(hour))).toBe(false);
    }
  });

  it('trains only on the hours before a block', () => {
    const firstBlock = (prices: ObservedPrice[]): unknown =>
      compareInputs(prices, [randomInput(1)], small)
        .results[0]?.hourlyGains // Of 475 hours, 237 train first and 47 make a block.
        .slice(0, 47);
    const laterChanged = series.map((point, hour) =>
      hour > 320 ? { ...point, price: 50 + (hour % 3) } : point,
    );
    expect(firstBlock(laterChanged)).toEqual(firstBlock(series));
  });

  it('gives no result for a short history', () => {
    expect(compareInputs(series, [oracle]).results).toEqual([]);
  });
});

describe('gainRange', () => {
  const withGains = (gains: readonly number[]): InputResult => ({
    ...result(0, 0),
    hourlyGains: gains.map((gain, hour) => ({ hour: at(hour), gain })),
  });
  /** Good and bad days take turns. */
  const days = withGains(
    Array.from({ length: 480 }, (_, hour) =>
      Math.floor(hour / 24) % 2 === 0 ? 1 : -1,
    ),
  );

  it('counts a copy of a coin as nothing new', () => {
    expect(gainRange([days, days])).toEqual(gainRange([days]));
  });

  it('draws whole days, because the hours of a day are alike', () => {
    const byDay = gainRange([days]);
    const byHour = gainRange([days], { blockHours: 1 });
    if (byDay === null || byHour === null) {
      throw new Error('Expected two ranges');
    }
    expect(byDay.high - byDay.low).toBeGreaterThan(
      2 * (byHour.high - byHour.low),
    );
  });

  it('is null under two days', () => {
    expect(gainRange([withGains(Array<number>(47).fill(1))])).toBeNull();
  });
});

describe('keepInput', () => {
  it('wants both scores in most blocks for most coins', () => {
    expect(helpsCoin(result(3, 3))).toBe(true);
    expect(helpsCoin(result(5, 2))).toBe(false);
    expect(helpsCoin(result(2, 5))).toBe(false);
    const yes = result(3, 3);
    const no = result(0, 0);
    expect(keepInput([yes, yes, yes, no, no])).toBe(true);
    expect(keepInput([yes, yes, no, no])).toBe(false);
  });
});
