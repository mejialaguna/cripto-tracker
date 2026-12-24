import { after } from 'next/server';

import { env } from '@/env';
import { isPredictorEnabled } from '@/lib/ai/predictor/settings';
import { logError } from '@/lib/log';
import { runPredictionCycle } from '@/lib/predictions/cycle';
import { collectPrices } from '@/lib/prices/collect';

import { isAuthorized } from './auth';

// node:crypto (constant-time compare) + the neon-http client require Node, not edge.
export const runtime = 'nodejs';

// The prices and the prediction cycle, whose training grows with the history, then
// two AI requests at the same time (90 seconds at most) and once a day a third (100).
export const maxDuration = 300;

/** Loaded only here, so that LangChain can never slow or break a collection. */
async function runPredictorLater(hour: Date): Promise<void> {
  try {
    const { runPredictor } = await import('@/lib/ai/predictor/predictor');
    await runPredictor(hour);
  } catch (error) {
    logError('the Claude predictor did not load', error);
  }
}

/**
 * Hourly collection endpoint hit by the external scheduler with a `CRON_SECRET`
 * bearer token. Rejects unauthenticated callers, otherwise runs one collection.
 * A thrown collection is already recorded as a `failed` ingestion run, so the
 * 500 body stays minimal rather than leaking internals. The Claude predictor runs
 * after the answer, because the scheduler does not wait long.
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
    if (isPredictorEnabled()) {
      after(() => runPredictorLater(result.bucketTs));
    }
    return Response.json({ ...result, predictions: predictionsStatus });
  } catch {
    return Response.json({ error: 'collection_failed' }, { status: 500 });
  }
}
