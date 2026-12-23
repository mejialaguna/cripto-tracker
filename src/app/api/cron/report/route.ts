import { after } from 'next/server';

import { env } from '@/env';
import { utcDay } from '@/lib/ai/budget';
import { isChatEnabled } from '@/lib/ai/chat/enabled';
import { countReportAttempt } from '@/lib/ai/ledger';
import { hasReport, saveReport } from '@/lib/ai/report/store';
import { writeReport } from '@/lib/ai/report/writer';
import { updatePrices } from '@/lib/ai/update-prices';
import { logError } from '@/lib/log';

import { isAuthorized } from '../collect/auth';

// node:crypto and the neon-http client require Node, not edge.
export const runtime = 'nodejs';

// Two drafts of at most two minutes each, plus the reads.
export const maxDuration = 300;

/** Bounds a day's spending when reports keep failing or the job runs too often. */
const MAX_ATTEMPTS = 2;

async function writeAndSave(now: Date): Promise<void> {
  try {
    await updatePrices();
  } catch (error) {
    // The last saved prices still work, and the report matters more.
    logError('updating the AI prices failed', error);
  }

  try {
    const report = await writeReport(now);
    await saveReport({
      ...report,
      day: utcDay(now),
      model: env.AI_REPORT_MODEL,
    });
  } catch (error) {
    logError('daily report failed', error);
  }
}

/**
 * Updates the AI prices and writes the day's report, once per UTC day. Writing can take longer than the
 * scheduler waits for a reply, so the work runs after a 202. The scheduler calls
 * a few times: a later call answers 200 when the report is there, tries again
 * when it is not, and answers 500 (which sends the scheduler's failure email)
 * once the attempts are used up.
 */
export async function GET(request: Request): Promise<Response> {
  if (!isAuthorized(request.headers.get('authorization'), env.CRON_SECRET)) {
    return new Response('Unauthorized', { status: 401 });
  }
  if (!isChatEnabled()) {
    return Response.json({ status: 'off' }, { status: 503 });
  }

  const now = new Date();
  const day = utcDay(now);
  if (await hasReport(day)) {
    return Response.json({ day, status: 'exists' });
  }
  if (!(await countReportAttempt(day, MAX_ATTEMPTS))) {
    return Response.json({ day, status: 'failed' }, { status: 500 });
  }

  after(() => writeAndSave(now));
  return Response.json({ day, status: 'started' }, { status: 202 });
}
