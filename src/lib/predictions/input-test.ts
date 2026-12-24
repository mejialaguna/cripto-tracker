import { trainLogistic, predictDirection, predictProba } from './logistic';
import { buildExamples, evaluate } from './model-backtest';

import type { Direction } from './baselines';
import type { Example } from './model-backtest';
import type { ObservedPrice } from './predict';

/**
 * Does one more input make the logistic guess better? Pure; `input-test-cli.ts`
 * feeds it the saved hours. The live `logistic-v1` does not use any of this.
 *
 * Each input is tried alone, beside the inputs the model has today, with the
 * walk-forward blocks of `docs/prediction-experiment.md` §6. All models of a coin
 * train and score on the same hours.
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_HOURS = 24;
const WEEK_HOURS = 7 * DAY_HOURS;

/** Fewer hours than this in the last 7 days is too thin for an average. */
const MIN_WEEK_HOURS = 120;

export type ExtraInput = {
  name: string;
  /** Uses only data at or before `hour`; null when an hour it needs is missing. */
  featuresAt: (hour: Date) => number[] | null;
};

type HourValue = { bucketTs: Date; value: number | null };

function lookup(points: readonly HourValue[]): (ms: number) => number | null {
  const byHour = new Map(
    points.map(({ bucketTs, value }) => [bucketTs.getTime(), value]),
  );
  return (ms) => {
    const value = byHour.get(ms) ?? null;
    return value !== null && value > 0 ? value : null;
  };
}

/** Trading volume against one hour ago, a day ago and its 7-day average. */
export function volumeInput(
  series: readonly { bucketTs: Date; volume24h: number | null }[],
): ExtraInput {
  const volumeAt = lookup(
    series.map(({ bucketTs, volume24h }) => ({ bucketTs, value: volume24h })),
  );
  return {
    name: 'volume',
    featuresAt: (hour) => {
      const ms = hour.getTime();
      const now = volumeAt(ms);
      const hourAgo = volumeAt(ms - HOUR_MS);
      const dayAgo = volumeAt(ms - DAY_HOURS * HOUR_MS);
      const week = Array.from({ length: WEEK_HOURS }, (_, back) =>
        volumeAt(ms - back * HOUR_MS),
      ).filter((value) => value !== null);
      if (
        now === null ||
        hourAgo === null ||
        dayAgo === null ||
        week.length < MIN_WEEK_HOURS
      ) {
        return null;
      }
      const average = week.reduce((sum, value) => sum + value, 0) / week.length;
      return [
        Math.log(now / hourAgo),
        Math.log(now / dayAgo),
        Math.log(now / average),
      ];
    },
  };
}

/** Bitcoin's move over the last hour and the last 3 hours, for the other coins. */
export function bitcoinInput(bitcoin: readonly ObservedPrice[]): ExtraInput {
  const priceAt = lookup(
    bitcoin.map(({ bucketTs, price }) => ({ bucketTs, value: price })),
  );
  return {
    name: 'bitcoin',
    featuresAt: (hour) => {
      const ms = hour.getTime();
      const now = priceAt(ms);
      const hourAgo = priceAt(ms - HOUR_MS);
      const threeAgo = priceAt(ms - 3 * HOUR_MS);
      return now === null || hourAgo === null || threeAgo === null
        ? null
        : [now / hourAgo - 1, now / threeAgo - 1];
    },
  };
}

/** Hour of the day and day of the week, as points on a circle (23:00 is near 00:00). */
export function clockInput(): ExtraInput {
  const onCircle = (share: number): number[] => [
    Math.sin(2 * Math.PI * share),
    Math.cos(2 * Math.PI * share),
  ];
  return {
    name: 'time',
    featuresAt: (hour) => [
      ...onCircle(hour.getUTCHours() / DAY_HOURS),
      ...onCircle(hour.getUTCDay() / 7),
    ],
  };
}

/** Small seeded generator (mulberry32), so that every run gives the same result. */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

/**
 * Three random numbers that know nothing. An input that does no better than this
 * one did not help.
 */
export function randomInput(seed: number): ExtraInput {
  return {
    name: `random-${seed}`,
    featuresAt: (hour) => {
      const random = seededRandom(seed * 1_000_003 + hour.getTime() / HOUR_MS);
      return [random(), random(), random()];
    },
  };
}

export type InputResult = {
  input: string;
  blocks: number;
  blocksWonBalanced: number;
  blocksWonLogLoss: number;
  /** Mean over the blocks, in points. Above 0 is better with the input. */
  balancedGain: number;
  /** Mean over the blocks. Above 0 is better with the input. */
  logLossGain: number;
  /** Log-loss without the input minus with it, for every tested hour. */
  hourlyGains: { hour: Date; gain: number }[];
};

export type InputComparison = {
  hours: number;
  /** Empty when there is not enough history. */
  results: InputResult[];
};

type Scores = {
  balanced: number;
  logLoss: number;
  losses: number[];
};

function score(train: readonly Example[], test: readonly Example[]): Scores {
  const model = trainLogistic(
    train.map(({ features }) => features),
    train.map(({ label }) => label),
  );
  const labels = test.map(({ label }) => label);
  const probabilities: Record<Direction, number>[] = test.map(({ features }) =>
    predictProba(model, features),
  );
  const { balancedAccuracyPct, logLoss } = evaluate(
    'logistic',
    test.map(({ features }) => predictDirection(model, features)),
    labels,
    probabilities,
  );
  return {
    balanced: balancedAccuracyPct ?? 0,
    logLoss: logLoss ?? 0,
    losses: test.map(
      ({ label }, index) => -Math.log(probabilities[index]?.[label] ?? 1e-15),
    ),
  };
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/**
 * Compare the logistic with and without each input. Hours for which any input is
 * missing are left out for all of them.
 */
export function compareInputs(
  series: readonly ObservedPrice[],
  inputs: readonly ExtraInput[],
  { folds = 5, minTrain = 500, minTest = 100 } = {},
): InputComparison {
  const rows = buildExamples(series).flatMap((example) => {
    const extras = inputs.map(({ featuresAt }) => featuresAt(example.hour));
    return extras.every((extra) => extra !== null) ? [{ example, extras }] : [];
  });
  // As in `walkForwardModel`: the first half trains, the rest is cut in blocks.
  const start = Math.floor(rows.length / 2);
  const size = Math.floor((rows.length - start) / folds);
  if (start < minTrain || size < minTest) {
    return { hours: rows.length, results: [] };
  }

  const blocks = Array.from({ length: folds }, (_, fold) => ({
    from: start + fold * size,
    to: fold === folds - 1 ? rows.length : start + (fold + 1) * size,
  }));
  const scoresFor = (examples: readonly Example[]): Scores[] =>
    blocks.map(({ from, to }) =>
      score(examples.slice(0, from), examples.slice(from, to)),
    );

  const without = scoresFor(rows.map(({ example }) => example));
  const results = inputs.map(({ name }, position): InputResult => {
    const withInput = scoresFor(
      rows.map(({ example, extras }) => ({
        ...example,
        features: [...example.features, ...(extras[position] ?? [])],
      })),
    );
    const gains = withInput.map((scores, fold) => ({
      balanced: scores.balanced - (without[fold]?.balanced ?? 0),
      logLoss: (without[fold]?.logLoss ?? 0) - scores.logLoss,
    }));
    const lossesBefore = without.flatMap(({ losses }) => losses);
    return {
      input: name,
      blocks: folds,
      blocksWonBalanced: gains.filter(({ balanced }) => balanced > 0).length,
      blocksWonLogLoss: gains.filter(({ logLoss }) => logLoss > 0).length,
      balancedGain: mean(gains.map(({ balanced }) => balanced)),
      logLossGain: mean(gains.map(({ logLoss }) => logLoss)),
      hourlyGains: withInput
        .flatMap(({ losses }) => losses)
        .map((loss, index) => ({
          hour: rows[start + index]?.example.hour ?? new Date(0),
          gain: (lossesBefore[index] ?? 0) - loss,
        })),
    };
  });
  return { hours: rows.length, results };
}

/** For one coin: better in most time blocks, on both scores. */
export function helpsCoin(result: InputResult): boolean {
  const most = result.blocks / 2;
  return result.blocksWonBalanced > most && result.blocksWonLogLoss > most;
}

/** The rule set before the first run: it must help more than half of the coins. */
export function keepInput(perCoin: readonly InputResult[]): boolean {
  return perCoin.filter(helpsCoin).length > perCoin.length / 2;
}

/**
 * The 95% range of the mean log-loss gain over all coins. Coins move together and
 * hours follow each other, so it averages the coins of an hour first and then
 * draws whole days, not single hours. A range that holds 0 may be luck.
 */
export function gainRange(
  perCoin: readonly InputResult[],
  { draws = 2_000, blockHours = DAY_HOURS, seed = 1 } = {},
): { mean: number; low: number; high: number } | null {
  const byHour = new Map<number, number[]>();
  for (const { hourlyGains } of perCoin) {
    for (const { hour, gain } of hourlyGains) {
      const gains = byHour.get(hour.getTime()) ?? [];
      gains.push(gain);
      byHour.set(hour.getTime(), gains);
    }
  }
  const hourly = [...byHour.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, gains]) => mean(gains));
  if (hourly.length < blockHours * 2) {
    return null;
  }

  const random = seededRandom(seed);
  const perDraw = Math.ceil(hourly.length / blockHours);
  const means = Array.from({ length: draws }, () => {
    const drawn: number[] = [];
    for (let block = 0; block < perDraw; block += 1) {
      const from = Math.floor(random() * (hourly.length - blockHours + 1));
      drawn.push(...hourly.slice(from, from + blockHours));
    }
    return mean(drawn);
  }).sort((a, b) => a - b);
  return {
    mean: mean(hourly),
    low: means[Math.floor(draws * 0.025)] ?? 0,
    high: means[Math.ceil(draws * 0.975) - 1] ?? 0,
  };
}
