import { ChatAnthropic } from '@langchain/anthropic';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';

import { env } from '@/env';
import { withDailyBudget } from '@/lib/ai/budget';
import { PROVIDER_OVERHEAD_TOKENS, usageOf } from '@/lib/ai/model-usage';
import type { TokenUsage } from '@/lib/ai/pricing';

import type { PredictorEffort } from './efforts';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';

/** One request to the predictor's model, paid from the predictor's own cap. */

export type ModelRequest = {
  /** Names the spending in `ai_usage`. */
  feature: string;
  system: string;
  task: string;
  /** The JSON schema that the provider holds the reply to. */
  schema: { [key: string]: unknown };
  effort: PredictorEffort;
  /** Thinking counts toward this too. */
  maxOutputTokens: number;
  timeoutMs: number;
};

export type CreateModel = (request: ModelRequest) => BaseChatModel;

const createPredictorModel: CreateModel = ({
  schema,
  effort,
  maxOutputTokens,
  timeoutMs,
}) =>
  new ChatAnthropic({
    model: env.AI_PREDICTOR_MODEL,
    apiKey: env.ANTHROPIC_API_KEY,
    maxTokens: maxOutputTokens,
    thinking: { type: 'adaptive' },
    outputConfig: { effort, format: { type: 'json_schema', schema } },
    // A retry can be billed, and the budget reserves for one request.
    maxRetries: 0,
    clientOptions: { timeout: timeoutMs },
  });

/** The reply's text. `createModel` is replaceable for tests. */
export async function askPredictorModel(
  request: ModelRequest,
  createModel: CreateModel = createPredictorModel,
): Promise<string> {
  const { feature, system, task, schema, maxOutputTokens } = request;
  // A token covers at least one byte, so this is the most it can be billed for.
  const worstCase: TokenUsage = {
    inputTokens:
      PROVIDER_OVERHEAD_TOKENS +
      Buffer.byteLength(system) +
      Buffer.byteLength(task) +
      Buffer.byteLength(JSON.stringify(schema)),
    outputTokens: maxOutputTokens,
  };

  const model = createModel(request);
  const reply = await withDailyBudget(
    {
      feature,
      model: env.AI_PREDICTOR_MODEL,
      maxInputTokens: worstCase.inputTokens,
      maxOutputTokens: worstCase.outputTokens,
      budget: 'predictor',
    },
    async () => {
      const result = await model.invoke([
        new SystemMessage(system),
        new HumanMessage(task),
      ]);
      return { result, usage: usageOf(result, worstCase) };
    },
  );

  const stopReason: unknown = reply.response_metadata.stop_reason;
  if (stopReason !== 'end_turn') {
    throw new Error(`The model did not finish (${String(stopReason)})`);
  }
  return reply.text;
}
