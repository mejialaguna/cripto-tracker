import { env } from '@/env';
import { logError } from '@/lib/log';
import { collectNews } from '@/lib/news/collect';
import { isNewsEnabled } from '@/lib/news/enabled';

import { isAuthorized } from '../collect/auth';

// node:crypto, node:zlib and the neon-http client require Node, not edge.
export const runtime = 'nodejs';

export const maxDuration = 60;

/** Two runs in a row can be missed without losing a story. */
const HOURS = 3;

/** One request holds far more stories than an hour brings. */
const MAX_EMBEDDING_REQUESTS = 1;

/**
 * Hourly news collection, called by the external scheduler. It is separate from
 * the price job so that news can never delay or fail a price.
 */
export async function GET(request: Request): Promise<Response> {
  if (!isAuthorized(request.headers.get('authorization'), env.CRON_SECRET)) {
    return new Response('Unauthorized', { status: 401 });
  }
  if (!isNewsEnabled()) {
    return Response.json({ status: 'off' }, { status: 503 });
  }

  try {
    return Response.json(
      await collectNews(new Date(), HOURS, MAX_EMBEDDING_REQUESTS),
    );
  } catch (error) {
    logError('news collection failed', error);
    return Response.json({ status: 'failed' }, { status: 500 });
  }
}
