import { env } from '@/env';

/**
 * Whether the chat can answer at all. Kept apart from the agent so pages can ask
 * without loading LangChain.
 */
export function isChatEnabled(): boolean {
  return env.ANTHROPIC_API_KEY !== undefined && env.AI_DAILY_CAP_USD > 0;
}
