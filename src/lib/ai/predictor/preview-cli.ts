import { config } from 'dotenv';

// Standalone job (run by tsx outside Next): load .env.local before importing
// modules whose transitive `@/env` import validates env at load time.
config({ path: '.env.local' });

const FEATURE = 'predictor-preview';
const MICRO_USD_PER_USD = 1_000_000;

/**
 * Makes one real guess as each predictor, writes lessons, and prints all with the
 * cost. Saves neither guesses nor lessons.
 */
async function main(): Promise<void> {
  const { env } = await import('@/env');
  const { isPredictorEnabled } = await import('./settings');
  const { guessNextHour, readHour } = await import('./predictor');
  const { buildDiary, buildRecord } = await import('./record');
  const { writeLessons } = await import('./review');
  const { getLessonSets, getPastGuesses } = await import('./store');
  const { getLatestPrices } = await import('@/lib/prices/read');
  const { db } = await import('@/lib/db/client');
  const { aiUsage } = await import('@/lib/db/schema');
  const { and, eq, gt, sql } = await import('drizzle-orm');

  if (!isPredictorEnabled()) {
    throw new Error(
      'The predictor is off: set ANTHROPIC_API_KEY and AI_PREDICTOR_DAILY_CAP_USD.',
    );
  }
  const hours = (await getLatestPrices()).map(({ bucketTs }) =>
    bucketTs.getTime(),
  );
  if (hours.length === 0) {
    throw new Error('There are no stored prices.');
  }
  const hour = new Date(Math.max(...hours));

  // Rows after this one are ours. A start time would mix two clocks.
  const [before] = await db
    .select({ id: sql<number>`coalesce(max(${aiUsage.id}), 0)::int` })
    .from(aiUsage);
  console.log(
    `Two guesses and a review with ${env.AI_PREDICTOR_MODEL} at ${env.AI_PREDICTOR_EFFORT} effort, from prices up to ${hour.toISOString()}. It costs real money, inside the predictor's own daily cap.\n`,
  );

  try {
    const [input, past, lessonSets] = await Promise.all([
      readHour(hour),
      getPastGuesses(hour),
      getLessonSets(hour),
    ]);
    const notes = {
      record: buildRecord(buildDiary(past)),
      lessons: lessonSets.at(-1)?.lessons ?? [],
    };
    for (const [name, given] of [
      ['Plain', null],
      ['Learning', notes],
    ] as const) {
      console.log(`${name}:`);
      for (const guess of await guessNextHour(
        input,
        given,
        undefined,
        FEATURE,
      )) {
        const { up, flat, down } = guess.probabilities;
        const chances = [up, flat, down].map((chance) => chance.toFixed(2));
        console.log(
          `  ${guess.symbol}: ${guess.predictedClass} (up, flat, down: ${chances.join(', ')})`,
        );
      }
    }
    const lessons = await writeLessons(past, lessonSets, undefined, FEATURE);
    console.log(
      `Lessons:\n${lessons === null ? '  too few scored hours yet' : lessons.map((lesson) => `  - ${lesson}`).join('\n')}`,
    );
  } finally {
    const [spend] = await db
      .select({
        microUsd: sql<number>`coalesce(sum(coalesce(${aiUsage.actualMicroUsd}, ${aiUsage.reservedMicroUsd})), 0)::int`,
        costs: sql<string>`string_agg(coalesce(${aiUsage.actualMicroUsd}, ${aiUsage.reservedMicroUsd}) || ' (' || coalesce(${aiUsage.outputTokens}, 0) || ' output tokens)', ', ' order by ${aiUsage.id})`,
      })
      .from(aiUsage)
      .where(
        and(eq(aiUsage.feature, FEATURE), gt(aiUsage.id, before?.id ?? 0)),
      );
    console.log(
      `\nCost: $${((spend?.microUsd ?? 0) / MICRO_USD_PER_USD).toFixed(4)}. In millionths of a dollar: ${spend?.costs ?? 'none'}`,
    );
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
