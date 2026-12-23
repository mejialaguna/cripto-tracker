import { env } from '@/env';
import { logError } from '@/lib/log';

import { savePrices } from './ledger';
import {
  comparePrices,
  LITELLM_URL,
  OPENROUTER_URL,
  parseLitellm,
  parseOpenRouter,
} from './price-lists';

const REQUEST_TIMEOUT_MS = 10_000;

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Price list ${url} answered ${response.status}`);
  }
  return response.json();
}

/**
 * Save the prices that both lists agree on and return those models. A model that
 * they disagree on, or that is gone from a list, keeps its last saved price. The
 * log says so, but for a missing model only when we use it: the lists don't have
 * the same old models.
 */
export async function updatePrices(): Promise<string[]> {
  const [litellm, openRouter] = await Promise.all([
    getJson(LITELLM_URL),
    getJson(OPENROUTER_URL),
  ]);
  const { agreed, different } = comparePrices(
    parseLitellm(litellm),
    parseOpenRouter(openRouter),
  );
  if (different.length > 0) {
    logError(
      'the AI price lists disagree, so the last prices stay',
      different.join(', '),
    );
  }
  const missing = [
    env.AI_CHAT_MODEL,
    env.AI_REPORT_MODEL,
    env.AI_PREDICTOR_MODEL,
  ].filter((model) => !agreed.has(model) && !different.includes(model));
  if (missing.length > 0) {
    logError(
      'an AI price list has no usable price for a model in use, so its last price stays',
      [...new Set(missing)].join(', '),
    );
  }
  if (agreed.size === 0) {
    throw new Error('The AI price lists have no Claude price in common');
  }
  await savePrices(agreed);
  return [...agreed.keys()];
}
