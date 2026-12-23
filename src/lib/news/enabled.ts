import { env } from '@/env';

/** Whether news can be collected and searched: both need embeddings. */
export function isNewsEnabled(): boolean {
  return env.VOYAGE_API_KEY !== undefined && env.AI_DAILY_CAP_USD > 0;
}
