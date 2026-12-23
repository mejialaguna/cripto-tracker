import { ChatAnthropic } from '@langchain/anthropic';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';

import { env } from '@/env';
import { withDailyBudget } from '@/lib/ai/budget';
import { PROVIDER_OVERHEAD_TOKENS, usageOf } from '@/lib/ai/model-usage';
import { toModelJson } from '@/lib/ai/numbers';
import type { ChatModel, TokenUsage } from '@/lib/ai/pricing';

import { draftProblems, parseDraft } from './draft';
import { getReportFacts, latestHour } from './facts';

import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import type { ReportText } from './draft';
import type { ReportFacts } from './facts';

/**
 * The daily report as a graph with fixed steps: get the data, write, check. A
 * draft that fails the check is written once more; the model never chooses what
 * happens next.
 */

export const REPORT_MODEL: ChatModel = 'claude-opus-5-6';

export const MAX_DRAFTS = 2;

/** Thinking counts toward this too, so leave room for it beside the report. */
const MAX_OUTPUT_TOKENS = 8_000;

/** Two drafts have to fit in the route's `maxDuration`. */
const REQUEST_TIMEOUT_MS = 120_000;

const SYSTEM_PROMPT = `You write the daily market report for Cripto Tracker, a portfolio site that records hourly prices for a few coins and runs a measured prediction experiment. One report is saved per day, and every visitor reads that copy. Most readers are not traders.

Format:
- The first line is a headline of at most 80 characters, with no period at the end. A blank line follows.
- Then 3 to 5 short paragraphs, separated by blank lines, about 200 words in total.
- Plain text only: no Markdown, no lists, no section titles.

Content:
- Lead with what stands out over the last 24 hours, and put it in the context of the last 7 and 30 days. Say what the coins have in common before you go into single ones. Leave out what is not interesting; you don't have to use every number or every coin.
- End with one paragraph on the prediction experiment. Say that it is an experiment, for how many of the compared coins its model is ahead of every simple rule, and how many predictions were scored per coin. Give accuracy only for a named coin, never for all coins together. With fewer than 100 scored predictions per coin, say that this is too few to tell the models apart. Keep the experiment out of the headline.
- Copy numbers as given. They are already rounded. Never calculate a new one: no differences, sums, averages or ratios.
- You have no news, so don't give or guess at a reason for a price move.
- Don't predict prices, and don't tell anyone to buy, sell or hold.
- The report is read all day, so tie prices to their hour, such as "at 00:00 UTC", and never write "now" or "currently".
- Explain a technical term in a few words when you use it.

The data is JSON. Prices are in US dollars, and fields ending in \`Pct\` are percents.
- \`asOf\` is the UTC hour of a coin's price. If one coin's hour is older than the others', say so when you mention it.
- \`null\` means there is not enough history. Leave it out.
- \`ma50\` is the average daily price over 50 days. \`rsi14\` is the 14-day relative strength index, from 0 to 100.
- \`volatility30dPct\` is the standard deviation of daily price moves over 30 days.
- \`volumeTrendPct\` compares the average trading volume of the last 7 days with that of the last 30 days. It is not a 24-hour change.
- USDT is a stablecoin meant to stay at 1 dollar. Mention it only if it did not.
- \`experiment\` compares hour-ahead predictions of up, flat or down. \`coinsAhead\` of \`coinsCompared\` coins is where the experimental model beats every simple rule. In \`perCoin\`, \`scored\` counts the predictions whose hour has passed, over the same hours for every model. \`logistic-v1\` is the experimental model. The others are simple rules to beat: \`baseline-flat\` always guesses that the price barely moves, \`baseline-persistence\` guesses that the last hour's direction repeats, and \`baseline-majority\` guesses the most common recent direction. Describe them in words instead of using these names.`;

/** Every draft failed the check, so there is nothing safe to publish. */
export class ReportRejectedError extends Error {
  constructor(problems: readonly string[]) {
    super(`The report failed its check: ${problems.join(' ')}`);
    this.name = 'ReportRejectedError';
  }
}

export type WrittenReport = ReportText & { dataAsOf: Date };

const ReportState = Annotation.Root({
  now: Annotation<Date>(),
  facts: Annotation<ReportFacts>(),
  draft: Annotation<string>(),
  drafts: Annotation<number>(),
  problems: Annotation<string[]>(),
});

type State = typeof ReportState.State;

function writingTask({ now, facts, draft, problems }: State): string {
  const data = `Report for ${now.toISOString().slice(0, 10)} (UTC).\n\n<data>\n${toModelJson(facts)}\n</data>`;
  return problems.length === 0
    ? data
    : `${data}\n\nAn automatic check rejected this draft:\n\n<draft>\n${draft}\n</draft>\n\n${problems.join('\n')}\n\nWrite the whole report again without these problems. Reply with the report only.`;
}

/** The most one draft can be billed for: a token covers at least one byte. */
function worstCaseUsage(task: string): TokenUsage {
  return {
    inputTokens:
      PROVIDER_OVERHEAD_TOKENS +
      Buffer.byteLength(SYSTEM_PROMPT) +
      Buffer.byteLength(task),
    outputTokens: MAX_OUTPUT_TOKENS,
  };
}

async function writeDraft(
  model: BaseChatModel,
  feature: string,
  task: string,
): Promise<string> {
  const worstCase = worstCaseUsage(task);
  const reply = await withDailyBudget(
    {
      feature,
      model: REPORT_MODEL,
      maxInputTokens: worstCase.inputTokens,
      maxOutputTokens: worstCase.outputTokens,
    },
    async () => {
      const result = await model.invoke([
        new SystemMessage(SYSTEM_PROMPT),
        new HumanMessage(task),
      ]);
      return { result, usage: usageOf(result, worstCase) };
    },
  );

  // A refusal or a report cut off part-way must not be published.
  const stopReason: unknown = reply.response_metadata.stop_reason;
  if (stopReason !== 'end_turn') {
    throw new Error(`The model did not finish (${String(stopReason)})`);
  }
  return reply.text.trim();
}

function createReportModel(): ChatAnthropic {
  return new ChatAnthropic({
    model: REPORT_MODEL,
    apiKey: env.ANTHROPIC_API_KEY,
    maxTokens: MAX_OUTPUT_TOKENS,
    thinking: { type: 'adaptive' },
    outputConfig: { effort: 'medium' },
    // A retry can be billed, and the budget reserves for one request.
    maxRetries: 0,
    clientOptions: { timeout: REQUEST_TIMEOUT_MS },
  });
}

/**
 * Write one report and return it, without saving. Throws `DailyBudgetReachedError`
 * when the day's money is used up and `ReportRejectedError` when no draft passed
 * the check. `model` is replaceable for tests; `feature` names the spending in
 * `ai_usage`.
 */
export async function writeReport(
  now: Date,
  model: BaseChatModel = createReportModel(),
  feature = 'daily-report',
): Promise<WrittenReport> {
  const graph = new StateGraph(ReportState)
    .addNode('gather', async (state) => ({
      facts: await getReportFacts(state.now),
    }))
    .addNode('write', async (state) => ({
      draft: await writeDraft(model, feature, writingTask(state)),
      drafts: state.drafts + 1,
    }))
    .addNode('check', ({ draft, facts }) => ({
      problems: draftProblems(draft, facts),
    }))
    .addEdge(START, 'gather')
    .addEdge('gather', 'write')
    .addEdge('write', 'check')
    .addConditionalEdges('check', ({ problems, drafts }) =>
      problems.length > 0 && drafts < MAX_DRAFTS ? 'write' : END,
    )
    .compile();

  const { facts, draft, problems } = await graph.invoke({
    now,
    drafts: 0,
    problems: [],
  });
  if (problems.length > 0) {
    throw new ReportRejectedError(problems);
  }
  return { ...parseDraft(draft), dataAsOf: latestHour(facts) ?? now };
}
