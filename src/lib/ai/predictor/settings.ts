import { env } from '@/env';

/**
 * Kept apart from the predictor so pages can ask without loading LangChain.
 */

/** Low for every model, so a comparison is between models and not settings. */
export const PREDICTOR_EFFORT = 'low';

/** Raise it after changing the prompt or its data: that is a new predictor. */
const PROMPT_VERSION = 'v1';

/** The `model_version` of the guesses; each one has its own score. */
export function predictorVersion(): string {
  return `${env.AI_PREDICTOR_MODEL}-${PREDICTOR_EFFORT}-${PROMPT_VERSION}`;
}

export function isPredictorEnabled(): boolean {
  return (
    env.ANTHROPIC_API_KEY !== undefined && env.AI_PREDICTOR_DAILY_CAP_USD > 0
  );
}
