import {
  buildDiary,
  buildRecord,
  buildReviewData,
  MIN_REVIEW_HOURS,
  parseLessons,
  scoreLessons,
} from './record';

import type { PastGuess } from './record';

const at = (hour: number): Date => new Date(Date.UTC(2026, 11, 20, hour));

const guess = (
  hour: number,
  actualClass: PastGuess['actualClass'],
  more: Partial<PastGuess> = {},
): PastGuess => ({
  symbol: 'BTC',
  targetHour: at(hour),
  madeBy: 'learning',
  predictedClass: 'down',
  probabilities: { up: 0.3, flat: 0.1, down: 0.6 },
  actualClass,
  movedPct: actualClass === 'up' ? 0.4 : -0.4,
  ...more,
});

describe('buildDiary', () => {
  it('takes its own guess first, then the plain one, then an earlier one', () => {
    const diary = buildDiary([
      guess(3, 'up', { madeBy: 'earlier' }),
      guess(3, 'up', { madeBy: 'learning' }),
      guess(3, 'up', { madeBy: 'plain' }),
      guess(2, 'up', { madeBy: 'plain' }),
      guess(2, 'up', { madeBy: 'earlier' }),
      guess(1, 'up', { madeBy: 'earlier' }),
    ]);
    expect(
      diary.map(({ targetHour, madeBy }) => [targetHour.getUTCHours(), madeBy]),
    ).toEqual([
      [1, 'earlier'],
      [2, 'plain'],
      [3, 'learning'],
    ]);
  });
});

describe('buildRecord', () => {
  it('counts the guesses and the results', () => {
    const record = buildRecord([
      guess(1, 'down'),
      guess(1, 'up', { symbol: 'ETH' }),
      guess(2, 'up', {
        predictedClass: 'up',
        probabilities: { up: 0.5, flat: 0.1, down: 0.4 },
      }),
      guess(3, 'up'),
    ]);
    expect(record?.allCoins).toMatchObject({
      hours: 3,
      rightPct: 50,
      guessed: { up: 1, flat: 0, down: 3 },
      happened: { up: 3, flat: 0, down: 1 },
    });
    expect(record?.allCoins.averageChancePct).toBeCloseTo(57.5);
    expect(record?.allCoins.rightWhenGuessedPct.up).toBe(100);
    expect(record?.allCoins.rightWhenGuessedPct.down).toBeCloseTo(100 / 3);
    // Never guessed is not the same as never right.
    expect(record?.allCoins.rightWhenGuessedPct.flat).toBeNull();
    expect(record?.coins.map(({ symbol }) => symbol)).toEqual(['BTC', 'ETH']);
    expect(record?.coins[0]?.recent.at(-1)).toEqual([
      '12-20T03',
      30,
      10,
      60,
      0.4,
    ]);
  });

  it('lists only the last hours, and is null without results', () => {
    const day = Array.from({ length: 20 }, (_, hour) => guess(hour, 'up'));
    expect(buildRecord(day, 5)?.coins[0]?.recent.map(([hour]) => hour)).toEqual(
      ['12-20T15', '12-20T16', '12-20T17', '12-20T18', '12-20T19'],
    );
    expect(buildRecord([])).toBeNull();
  });
});

describe('scoreLessons', () => {
  const both = (
    hour: number,
    actual: PastGuess['actualClass'],
  ): PastGuess[] => [
    guess(hour, actual),
    guess(hour, actual, {
      madeBy: 'plain',
      predictedClass: 'up',
      probabilities: { up: 0.6, flat: 0.1, down: 0.3 },
    }),
  ];

  it('compares each set with the plain guesses of the hours it was used', () => {
    // Written at 1:00, so the guess made at 2:00 for 3:00 was the first with it.
    const [first, second] = scoreLessons(
      [
        { dataAsOf: at(4), lessons: ['second'] },
        { dataAsOf: at(1), lessons: ['first'] },
      ],
      [
        ...both(2, 'up'),
        ...both(3, 'down'),
        ...both(5, 'down'),
        ...both(6, 'up'),
        guess(7, 'down'),
        guess(8, 'down', { madeBy: 'earlier' }),
      ],
    );
    expect(first).toMatchObject({
      lessons: ['first'],
      hours: 2,
      rightPct: 100,
      rightWithoutNotesPct: 0,
    });
    expect(first?.logLoss).toBeCloseTo(-Math.log(0.6));
    expect(first?.logLossWithoutNotes).toBeCloseTo(-Math.log(0.3));
    expect(second).toMatchObject({
      lessons: ['second'],
      hours: 1,
      rightPct: 0,
      rightWithoutNotesPct: 100,
    });
  });

  it('says nothing about a set that was not used yet', () => {
    expect(
      scoreLessons([{ dataAsOf: at(9), lessons: [] }], both(9, 'up'))[0],
    ).toMatchObject({ hours: 0, rightPct: null, logLoss: null });
  });
});

describe('buildReviewData', () => {
  it('waits for enough separate hours, however many coins there are', () => {
    const hours = (count: number): PastGuess[] =>
      Array.from({ length: count }, (_, hour) => [
        guess(hour, 'up'),
        guess(hour, 'up', { symbol: 'ETH' }),
      ]).flat();
    expect(buildReviewData(hours(MIN_REVIEW_HOURS - 1), [])).toBeNull();
    expect(buildReviewData(hours(MIN_REVIEW_HOURS), [])).toMatchObject({
      record: { allCoins: { hours: MIN_REVIEW_HOURS } },
      lessonHistory: [],
    });
  });
});

describe('parseLessons', () => {
  const reply = (lessons: unknown): string => JSON.stringify({ lessons });

  it('reads the lessons, and accepts none', () => {
    expect(parseLessons(reply([' Be less sure. ']))).toEqual(['Be less sure.']);
    expect(parseLessons(reply([]))).toEqual([]);
  });

  it('refuses too many, too long and another shape', () => {
    expect(() => parseLessons(reply(Array(7).fill('x')))).toThrow();
    expect(() => parseLessons(reply(['x'.repeat(401)]))).toThrow();
    expect(() => parseLessons(reply('x'))).toThrow();
    expect(() => parseLessons('Be less sure.')).toThrow();
  });
});
