import { z } from 'zod';

import type { Direction } from '@/lib/predictions/baselines';

/**
 * What the learning predictor sees of its own past: the guesses, what the price
 * did, and how each set of lessons worked. Pure. The app does all the counting;
 * the model only draws conclusions.
 */

const HOUR_MS = 60 * 60 * 1000;

/** Keeps the hourly request small; the totals cover the whole week. */
const RECENT_HOURS = 12;

/** The daily review looks for patterns, so it sees more of the single hours. */
const REVIEW_HOURS = 48;

/** Fewer hours than this say nothing, so no lessons are written from them. */
export const MIN_REVIEW_HOURS = 24;

/** A chance of 0 would make the log loss endless. */
const MIN_CHANCE = 0.01;

export type PastGuess = {
  symbol: string;
  /** The hour that was guessed; the guess was made one hour earlier. */
  targetHour: Date;
  /** `earlier` is the same model with another effort or prompt. */
  madeBy: 'learning' | 'plain' | 'earlier';
  predictedClass: Direction;
  probabilities: Record<Direction, number>;
  actualClass: Direction;
  movedPct: number;
};

export type LessonSet = {
  /** The last hour whose result the lessons are based on. */
  dataAsOf: Date;
  lessons: string[];
};

const hourKey = ({ symbol, targetHour }: PastGuess): string =>
  `${symbol} ${targetHour.toISOString()}`;

const RANK = { learning: 2, plain: 1, earlier: 0 } as const;

/**
 * One guess per coin and hour, oldest first. The learning predictor's own guess
 * counts; hours without one are filled with the plain one's or an earlier one's,
 * which are the same model without notes. So it doesn't have to start from nothing.
 */
export function buildDiary(past: readonly PastGuess[]): PastGuess[] {
  const byHour = new Map<string, PastGuess>();
  for (const guess of past) {
    const key = hourKey(guess);
    const known = byHour.get(key);
    if (known === undefined || RANK[guess.madeBy] > RANK[known.madeBy]) {
      byHour.set(key, guess);
    }
  }
  return [...byHour.values()].sort(
    (a, b) =>
      a.targetHour.getTime() - b.targetHour.getTime() ||
      a.symbol.localeCompare(b.symbol),
  );
}

export function countHours(guesses: readonly PastGuess[]): number {
  return new Set(guesses.map(({ targetHour }) => targetHour.getTime())).size;
}

const isRight = ({ predictedClass, actualClass }: PastGuess): boolean =>
  predictedClass === actualClass;

const average = (values: readonly number[]): number | null =>
  values.length === 0
    ? null
    : values.reduce((sum, value) => sum + value, 0) / values.length;

const rightPct = (guesses: readonly PastGuess[]): number | null =>
  average(guesses.map((guess) => (isRight(guess) ? 100 : 0)));

const logLoss = (guesses: readonly PastGuess[]): number | null =>
  average(
    guesses.map(
      ({ probabilities, actualClass }) =>
        -Math.log(Math.max(probabilities[actualClass], MIN_CHANCE)),
    ),
  );

const perDirection = <T>(
  value: (direction: Direction) => T,
): Record<Direction, T> => ({
  up: value('up'),
  flat: value('flat'),
  down: value('down'),
});

type Tally = {
  hours: number;
  rightPct: number | null;
  averageChancePct: number | null;
  guessed: Record<Direction, number>;
  happened: Record<Direction, number>;
  rightWhenGuessedPct: Record<Direction, number | null>;
};

function tally(guesses: readonly PastGuess[]): Tally {
  const guessedAs = (direction: Direction): PastGuess[] =>
    guesses.filter(({ predictedClass }) => predictedClass === direction);
  return {
    hours: countHours(guesses),
    rightPct: rightPct(guesses),
    averageChancePct: average(
      guesses.map(
        ({ probabilities, predictedClass }) =>
          probabilities[predictedClass] * 100,
      ),
    ),
    guessed: perDirection((direction) => guessedAs(direction).length),
    happened: perDirection(
      (direction) =>
        guesses.filter(({ actualClass }) => actualClass === direction).length,
    ),
    rightWhenGuessedPct: perDirection((direction) =>
      rightPct(guessedAs(direction)),
    ),
  };
}

/** `[hour, up, flat, down, movedPct]`: names on every row would cost the most. */
type HourRow = [string, number, number, number, number];

const hourRow = ({
  targetHour,
  probabilities: { up, flat, down },
  movedPct,
}: PastGuess): HourRow => [
  targetHour.toISOString().slice(5, 13),
  Math.round(up * 100),
  Math.round(flat * 100),
  Math.round(down * 100),
  movedPct,
];

export type GuessRecord = {
  allCoins: Tally;
  coins: (Tally & { symbol: string; recent: HourRow[] })[];
};

/** Null while no guess has been scored. */
export function buildRecord(
  diary: readonly PastGuess[],
  recentHours = RECENT_HOURS,
): GuessRecord | null {
  const latest = diary.at(-1);
  if (latest === undefined) {
    return null;
  }
  const since = latest.targetHour.getTime() - recentHours * HOUR_MS;
  const symbols = [...new Set(diary.map(({ symbol }) => symbol))].sort();
  return {
    allCoins: tally(diary),
    coins: symbols.map((symbol) => {
      const guesses = diary.filter((guess) => guess.symbol === symbol);
      return {
        symbol,
        ...tally(guesses),
        recent: guesses
          .filter(({ targetHour }) => targetHour.getTime() > since)
          .map(hourRow),
      };
    }),
  };
}

export type LessonResult = {
  lessons: string[];
  hours: number;
  rightPct: number | null;
  rightWithoutNotesPct: number | null;
  logLoss: number | null;
  logLossWithoutNotes: number | null;
};

/**
 * How each set of lessons did against the plain predictor, over the coins and
 * hours that both guessed. A set is written after the guess of its own hour, so
 * the first guess that used it was made one hour later.
 */
export function scoreLessons(
  sets: readonly LessonSet[],
  past: readonly PastGuess[],
): LessonResult[] {
  const plain = new Map(
    past
      .filter(({ madeBy }) => madeBy === 'plain')
      .map((guess) => [hourKey(guess), guess]),
  );
  const ordered = [...sets].sort(
    (a, b) => a.dataAsOf.getTime() - b.dataAsOf.getTime(),
  );
  return ordered.map(({ dataAsOf, lessons }, index) => {
    const replacedAt = ordered[index + 1]?.dataAsOf.getTime() ?? Infinity;
    const pairs = past.flatMap((guess) => {
      const madeAt = guess.targetHour.getTime() - HOUR_MS;
      const twin = plain.get(hourKey(guess));
      return guess.madeBy === 'learning' &&
        twin !== undefined &&
        madeAt > dataAsOf.getTime() &&
        madeAt <= replacedAt
        ? [{ guess, twin }]
        : [];
    });
    const withNotes = pairs.map(({ guess }) => guess);
    const withoutNotes = pairs.map(({ twin }) => twin);
    return {
      lessons,
      hours: countHours(withNotes),
      rightPct: rightPct(withNotes),
      rightWithoutNotesPct: rightPct(withoutNotes),
      logLoss: logLoss(withNotes),
      logLossWithoutNotes: logLoss(withoutNotes),
    };
  });
}

export type ReviewData = {
  record: GuessRecord;
  lessonHistory: LessonResult[];
};

/** Null while there are too few hours to learn from. */
export function buildReviewData(
  past: readonly PastGuess[],
  sets: readonly LessonSet[],
): ReviewData | null {
  const diary = buildDiary(past);
  const record = buildRecord(diary, REVIEW_HOURS);
  return record === null || countHours(diary) < MIN_REVIEW_HOURS
    ? null
    : { record, lessonHistory: scoreLessons(sets, past) };
}

export const MAX_LESSONS = 6;

/** The prompt asks for a bit less, because a model can't count exactly. */
export const MAX_LESSON_CHARS = 400;

export const LESSONS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['lessons'],
  properties: { lessons: { type: 'array', items: { type: 'string' } } },
};

const lessonsReply = z.object({
  lessons: z
    .array(z.string().trim().min(1).max(MAX_LESSON_CHARS))
    .max(MAX_LESSONS),
});

/** Throws on another shape or too much text: the old lessons then stay. */
export function parseLessons(text: string): string[] {
  return lessonsReply.parse(JSON.parse(text)).lessons;
}
