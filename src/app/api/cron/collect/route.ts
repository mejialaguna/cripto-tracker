import { env } from '@/env';
import { runPredictionCycle } from '@/lib/predictions/cycle';
import { collectPrices } from '@/lib/prices/collect';

import { isAuthorized } from './auth';

// node:crypto (constant-time compare) + the neon-http client require Node, not edge.
export const runtime = 'nodejs';

/**
 * Hourly collection endpoint hit by the external scheduler with a `CRON_SECRET`
 * bearer token. Rejects unauthenticated callers, otherwise runs one collection.
 * A thrown collection is already recorded as a `failed` ingestion run, so the
 * 500 body stays minimal rather than leaking internals.
 */
export async function GET(request: Request): Promise<Response> {
  if (!isAuthorized(request.headers.get('authorization'), env.CRON_SECRET)) {
    return new Response('Unauthorized', { status: 401 });
  }

  try {
    const result = await collectPrices();
    // Predictions are secondary to collection: a failure here must not fail the
    // collection or its ingestion run, so it is isolated to a status flag.
    const predictionsStatus = await runPredictionCycle(result.bucketTs).then(
      () => 'ok' as const,
      () => 'failed' as const,
    );
    return Response.json({ ...result, predictions: predictionsStatus });
  } catch {
    return Response.json({ error: 'collection_failed' }, { status: 500 });
  }
}
