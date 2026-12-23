import { AIMessage } from '@langchain/core/messages';

import type { TokenUsage } from './pricing';

/** What a LangChain model request is reserved for and billed at. */

/** Room for the text the provider adds around messages and tools. */
export const PROVIDER_OVERHEAD_TOKENS = 2_000;

/** With no usage reported, charge the worst case rather than nothing. */
export function usageOf(message: unknown, worstCase: TokenUsage): TokenUsage {
  const usage = AIMessage.isInstance(message)
    ? message.usage_metadata
    : undefined;
  return usage === undefined
    ? worstCase
    : { inputTokens: usage.input_tokens, outputTokens: usage.output_tokens };
}
