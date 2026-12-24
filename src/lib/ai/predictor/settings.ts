import { env } from '@/env';

import { PREDICTOR_EFFORTS } from './efforts';

/**
 * Kept apart from the predictor so pages can ask without loading LangChain.
 */

/**
 * Raise one after changing its prompt or its data: that is a new predictor. The
 * learning one gets everything the plain one gets, plus its own past guesses and
 * lessons, so the difference between their scores is what the learning is worth.
 */
const PROMPT_VERSIONS = { plain: 'v1', learning: 'learning-v1' } as const;

export type Predictor = keyof typeof PROMPT_VERSIONS;

/**
 * The `model_version` of the guesses. The model and the effort are part of it, so a
 * change of either starts a new score.
 */
export function predictorVersion(predictor: Predictor): string {
  return `${env.AI_PREDICTOR_MODEL}-${env.AI_PREDICTOR_EFFORT}-${PROMPT_VERSIONS[predictor]}`;
}

/**
 * How every version of the current model starts. The effort is part of it, because
 * the name of one model can be the start of another's.
 */
export function predictorVersionPrefixes(): string[] {
  return PREDICTOR_EFFORTS.map(
    (effort) => `${env.AI_PREDICTOR_MODEL}-${effort}-`,
  );
}

export function isPredictorEnabled(): boolean {
  return (
    env.ANTHROPIC_API_KEY !== undefined && env.AI_PREDICTOR_DAILY_CAP_USD > 0
  );
}
