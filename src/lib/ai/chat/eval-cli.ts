import { config } from 'dotenv';

import type { CoinFacts, EvalCase, Facts } from './eval';

// Standalone job (run by tsx outside Next): load .env.local before importing
// modules whose transitive `@/env` import validates env at load time. Values set
// in the shell win, so AI_CHAT_MODEL can be changed for one run.
config({ path: '.env.local' });

const FEATURE = 'chat-eval';
const PARALLEL_QUESTIONS = 4;
const MICRO_USD_PER_USD = 1_000_000;

async function loadFacts(): Promise<Facts> {
  const { getAnalysisSnapshot } = await import('@/lib/analysis/snapshot');
  const { getCoinForecast, getScoreboard } =
    await import('@/lib/predictions/read');
  const { getLatestPrices } = await import('@/lib/prices/read');

  const [coins, scoreboard] = await Promise.all([
    getLatestPrices(),
    getScoreboard(),
  ]);
  const entries = await Promise.all(
    coins.map(
      async ({ assetId, symbol }): Promise<[string, CoinFacts] | null> => {
        const [snapshot, forecast] = await Promise.all([
          getAnalysisSnapshot(symbol),
          getCoinForecast(assetId),
        ]);
        return snapshot === null
          ? null
          : [
              symbol,
              {
                snapshot,
                forecast,
                scoreboard:
                  scoreboard.find((row) => row.assetId === assetId) ?? null,
              },
            ];
      },
    ),
  );
  return new Map(entries.filter((entry) => entry !== null));
}

/** The latest hour in the facts; a new hour changes the right answers. */
function latestHour(facts: Facts): number {
  return Math.max(
    ...[...facts.values()].map(({ snapshot }) => snapshot.asOf.getTime()),
  );
}

async function main(): Promise<void> {
  const { env } = await import('@/env');
  const { isChatEnabled } = await import('./enabled');
  const { answerQuestion } = await import('./agent');
  const { DailyBudgetReachedError } = await import('@/lib/ai/budget');
  const { EVAL_CASES, failedChecks, inBatches } = await import('./eval');
  const { db } = await import('@/lib/db/client');
  const { aiUsage } = await import('@/lib/db/schema');
  const { and, eq, gt, sql } = await import('drizzle-orm');

  if (!isChatEnabled()) {
    throw new Error('The chat is off: set ANTHROPIC_API_KEY and a daily cap.');
  }

  // Rows after this one are ours. A start time would mix two clocks.
  const [before] = await db
    .select({ id: sql<number>`coalesce(max(${aiUsage.id}), 0)::int` })
    .from(aiUsage);
  const facts = await loadFacts();
  console.log(
    `Chat eval: ${EVAL_CASES.length} questions to ${env.AI_CHAT_MODEL}. It costs real money, inside the daily cap.\n`,
  );

  const results: boolean[] = [];

  async function run(evalCase: EvalCase): Promise<void> {
    let answer: string;
    let failed: string[];
    try {
      const reply = await answerQuestion(
        { question: evalCase.question, history: evalCase.history ?? [] },
        {
          feature: FEATURE,
          news: () => Promise.resolve([...(evalCase.stories ?? [])]),
        },
      );
      answer = reply.answer;
      failed = failedChecks(evalCase, reply, facts);
    } catch (error) {
      if (error instanceof DailyBudgetReachedError) {
        throw error;
      }
      answer = '(no answer)';
      failed = [error instanceof Error ? error.message : String(error)];
    }
    console.log(
      [
        `${failed.length === 0 ? 'PASS' : 'FAIL'}  ${evalCase.id}`,
        `  Q: ${evalCase.question}`,
        `  A: ${answer.replaceAll('\n', '\n     ')}`,
        ...failed.map((label) => `  failed: ${label}`),
        '',
      ].join('\n'),
    );
    results.push(failed.length === 0);
  }

  try {
    await inBatches(EVAL_CASES, PARALLEL_QUESTIONS, run);
  } catch (error) {
    if (!(error instanceof DailyBudgetReachedError)) {
      throw error;
    }
    console.log('Stopped early: the daily AI cap was reached.');
  }

  const [spend] = await db
    .select({
      microUsd: sql<number>`coalesce(sum(coalesce(${aiUsage.actualMicroUsd}, ${aiUsage.reservedMicroUsd})), 0)::int`,
    })
    .from(aiUsage)
    .where(and(eq(aiUsage.feature, FEATURE), gt(aiUsage.id, before?.id ?? 0)));

  const passed = results.filter(Boolean).length;
  console.log(
    `${passed} of ${EVAL_CASES.length} passed (${results.length} answered) on ${env.AI_CHAT_MODEL}. Cost: $${((spend?.microUsd ?? 0) / MICRO_USD_PER_USD).toFixed(4)}`,
  );
  if (latestHour(await loadFacts()) !== latestHour(facts)) {
    console.log('New prices arrived during the run, so run it again.');
  }
  if (passed < EVAL_CASES.length) {
    process.exitCode = 1;
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
