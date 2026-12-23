import { config } from 'dotenv';

// Standalone job (run by tsx outside Next): load .env.local before importing
// modules whose transitive `@/env` import validates env at load time.
config({ path: '.env.local' });

const FEATURE = 'predictor-preview';
const MICRO_USD_PER_USD = 1_000_000;

/** Makes one real guess and prints it with its cost. Saves no guess. */
async function main(): Promise<void> {
  const { env } = await import('@/env');
  const { isPredictorEnabled } = await import('./settings');
  const { guessNextHour } = await import('./predictor');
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
    `One guess with ${env.AI_PREDICTOR_MODEL} from prices up to ${hour.toISOString()}. It costs real money, inside the predictor's own daily cap.\n`,
  );

  try {
    for (const guess of await guessNextHour(hour, undefined, FEATURE)) {
      const { up, flat, down } = guess.probabilities;
      const chances = [up, flat, down].map((chance) => chance.toFixed(2));
      console.log(
        `${guess.symbol}: ${guess.predictedClass} (up, flat, down: ${chances.join(', ')})`,
      );
    }
  } finally {
    const [spend] = await db
      .select({
        microUsd: sql<number>`coalesce(sum(coalesce(${aiUsage.actualMicroUsd}, ${aiUsage.reservedMicroUsd})), 0)::int`,
      })
      .from(aiUsage)
      .where(
        and(eq(aiUsage.feature, FEATURE), gt(aiUsage.id, before?.id ?? 0)),
      );
    console.log(
      `\nCost: $${((spend?.microUsd ?? 0) / MICRO_USD_PER_USD).toFixed(4)}`,
    );
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
