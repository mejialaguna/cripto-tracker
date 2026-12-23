import { config } from 'dotenv';

// Standalone job (run by tsx outside Next): load .env.local before importing
// modules whose transitive `@/env` import validates env at load time.
config({ path: '.env.local' });

const FEATURE = 'report-preview';
const MICRO_USD_PER_USD = 1_000_000;

/** Writes one real report and prints it with its cost. Saves no report. */
async function main(): Promise<void> {
  const { isChatEnabled } = await import('@/lib/ai/chat/enabled');
  const { env } = await import('@/env');
  const { writeReport } = await import('./writer');
  const { db } = await import('@/lib/db/client');
  const { aiUsage } = await import('@/lib/db/schema');
  const { and, eq, gt, sql } = await import('drizzle-orm');

  if (!isChatEnabled()) {
    throw new Error('AI is off: set ANTHROPIC_API_KEY and a daily cap.');
  }

  // Rows after this one are ours. A start time would mix two clocks.
  const [before] = await db
    .select({ id: sql<number>`coalesce(max(${aiUsage.id}), 0)::int` })
    .from(aiUsage);
  console.log(
    `Writing one report with ${env.AI_REPORT_MODEL}. It costs real money, inside the daily cap.\n`,
  );

  const startedAt = Date.now();
  try {
    const { headline, paragraphs, dataAsOf, sources } = await writeReport(
      new Date(),
      undefined,
      FEATURE,
    );
    console.log([headline, ...paragraphs].join('\n\n'));
    console.log(
      [
        '\nNews stories used:',
        ...sources.map(({ label, href }) => `${label}\n  ${href}`),
      ].join('\n'),
    );
    console.log(`\nPrices as of ${dataAsOf.toISOString()}.`);
  } finally {
    const [spend] = await db
      .select({
        drafts: sql<number>`count(*)::int`,
        microUsd: sql<number>`coalesce(sum(coalesce(${aiUsage.actualMicroUsd}, ${aiUsage.reservedMicroUsd})), 0)::int`,
      })
      .from(aiUsage)
      .where(
        and(eq(aiUsage.feature, FEATURE), gt(aiUsage.id, before?.id ?? 0)),
      );
    console.log(
      `Drafts: ${spend?.drafts ?? 0}. Cost: $${((spend?.microUsd ?? 0) / MICRO_USD_PER_USD).toFixed(4)}. Time: ${((Date.now() - startedAt) / 1000).toFixed(0)} s.`,
    );
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
