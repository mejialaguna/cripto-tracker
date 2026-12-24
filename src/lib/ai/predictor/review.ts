import { utcDay } from '@/lib/ai/budget';
import { countPredictorReview } from '@/lib/ai/ledger';
import { toModelJson } from '@/lib/ai/numbers';
import { DEFAULT_DEAD_BAND } from '@/lib/predictions/baselines';

import { askPredictorModel } from './ask';
import {
  buildReviewData,
  LESSONS_SCHEMA,
  MAX_LESSON_CHARS,
  MAX_LESSONS,
  parseLessons,
} from './record';
import { saveLessons } from './store';

import type { CreateModel } from './ask';
import type { LessonSet, PastGuess } from './record';

/**
 * Once a day the learning predictor reads its own results and rewrites the
 * lessons that its next guesses get. It also sees how its earlier lessons did
 * against the plain predictor, so a lesson that made things worse can go. It gets
 * no news: text written by strangers must not end up in its own rules.
 */

const MAX_OUTPUT_TOKENS = 8_000;

/** After a guess of up to 90 seconds it has to fit in the route's `maxDuration`. */
const REQUEST_TIMEOUT_MS = 100_000;

/** A failed review is tried again the next hour, but not all day. */
const MAX_ATTEMPTS_PER_DAY = 2;

/** Asked for in the prompt; one lesson over the real limit costs the whole review. */
const ASKED_LESSON_CHARS = MAX_LESSON_CHARS - 100;

const BAND_PCT = DEFAULT_DEAD_BAND * 100;

const SYSTEM_PROMPT = `You guess every hour whether the price of each coin goes up, down or stays flat (moves by ${BAND_PCT}% or less) in the next hour. This is your daily review: read how your guesses turned out, and write the lessons that you will be given with every guess until the next review.

The data covers up to 7 days. Fields ending in \`Pct\` are percents, and \`null\` means there is nothing to count.
- \`record.allCoins\` and \`record.coins\`: \`rightPct\` is how often you were right and \`averageChancePct\` how sure you were on average. \`guessed\` and \`happened\` count your guesses and the real results, and \`rightWhenGuessedPct\` is how often each kind of guess was right.
- \`recent\`: the last hours, oldest first, as [month-day and UTC hour, your chance of up, of flat, of down, the real move in percent].
- \`lessonHistory\`: your earlier sets of lessons, oldest first; the last one is in use now. Each was compared with the same model without any notes, over the same hours: a higher \`rightPct\` and a lower \`logLoss\` than \`rightWithoutNotesPct\` and \`logLossWithoutNotes\` mean that it helped.

Rules for the lessons:
- Write at most ${MAX_LESSONS} lessons, each one or two short sentences of at most ${ASKED_LESSON_CHARS} characters in all, that tell you what to do differently and when. Give the counts behind each one.
- Hourly prices are mostly chance, and the coins move together, so five coins in one hour are closer to one result than to five. A market that rose for a day is not a rule. Only write a lesson that many separate hours support, and prefer small changes of the chances to big ones.
- Look first at how sure you are, at a direction that you guess too often or too rarely, and at what you do after big moves.
- Keep an earlier lesson that helped, change or drop one that did not, and don't judge a set by a few hours.
- An empty list is a good answer when nothing is clear.`;

/** The new lessons, without saving them. Null when there is too little data. */
export async function writeLessons(
  past: readonly PastGuess[],
  sets: readonly LessonSet[],
  createModel?: CreateModel,
  feature = 'predictor-review',
): Promise<string[] | null> {
  const data = buildReviewData(past, sets);
  if (data === null) {
    return null;
  }
  const reply = await askPredictorModel(
    {
      feature,
      system: SYSTEM_PROMPT,
      task: `<data>\n${toModelJson(data)}\n</data>`,
      schema: LESSONS_SCHEMA,
      effort: 'medium',
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      timeoutMs: REQUEST_TIMEOUT_MS,
    },
    createModel,
  );
  return parseLessons(reply);
}

/** Writes the UTC day's lessons, unless the day has them or its tries are used. */
export async function reviewOncePerDay(
  hour: Date,
  past: readonly PastGuess[],
  sets: readonly LessonSet[],
  createModel?: CreateModel,
): Promise<void> {
  const day = utcDay(hour);
  if (
    sets.some(({ dataAsOf }) => utcDay(dataAsOf) === day) ||
    buildReviewData(past, sets) === null ||
    !(await countPredictorReview(day, MAX_ATTEMPTS_PER_DAY))
  ) {
    return;
  }
  const lessons = await writeLessons(past, sets, createModel);
  if (lessons !== null) {
    await saveLessons({ dataAsOf: hour, lessons });
  }
}
