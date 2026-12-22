import { z } from 'zod';

import { env } from '@/env';
import { DailyBudgetReachedError, takeVisitorQuestion } from '@/lib/ai/budget';
import { answerQuestion, ChatRefusedError } from '@/lib/ai/chat/agent';
import {
  MAX_HISTORY,
  MAX_HISTORY_ANSWER_CHARS,
  MAX_QUESTION_CHARS,
} from '@/lib/ai/chat/contract';
import { isChatEnabled } from '@/lib/ai/chat/enabled';
import { visitorId } from '@/lib/ai/visitor';
import { logError } from '@/lib/log';
import type { ChatFailure, ChatResponse } from '@/lib/ai/chat/contract';

// node:crypto and the neon-http client require Node, not edge.
export const runtime = 'nodejs';

// Four model requests plus tool reads; each request has its own timeout.
export const maxDuration = 120;

const question = z.string().trim().min(1).max(MAX_QUESTION_CHARS);

const requestSchema = z.object({
  question,
  history: z
    .array(
      z.object({
        question,
        answer: z.string().trim().min(1).max(MAX_HISTORY_ANSWER_CHARS),
      }),
    )
    .max(MAX_HISTORY),
});

const FAILURE_STATUS: Record<ChatFailure, number> = {
  off: 503,
  bad_request: 400,
  visitor_limit: 429,
  budget_reached: 503,
  refused: 422,
  failed: 502,
};

function reply(body: ChatResponse): Response {
  return Response.json(body, {
    status: body.ok ? 200 : FAILURE_STATUS[body.reason],
  });
}

/**
 * Another website must not be able to spend a visitor's questions. Browsers
 * send JSON across sites only after a permission check this route never grants,
 * and they label where each request came from.
 */
function isFromThisSite(headers: Headers): boolean {
  const type = headers.get('content-type')?.split(';')[0]?.trim();
  const site = headers.get('sec-fetch-site');
  return (
    type?.toLowerCase() === 'application/json' &&
    (site === null || site === 'same-origin')
  );
}

/**
 * Answer one visitor question. Checks run cheapest first, and nothing reaches
 * the AI provider until the visitor's own limit has been counted.
 */
export async function POST(request: Request): Promise<Response> {
  if (!isChatEnabled()) {
    return reply({ ok: false, reason: 'off' });
  }

  if (!isFromThisSite(request.headers)) {
    return reply({ ok: false, reason: 'bad_request' });
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return reply({ ok: false, reason: 'bad_request' });
  }

  try {
    const visitor = visitorId(request.headers, env.CRON_SECRET, new Date());
    if (!(await takeVisitorQuestion(visitor))) {
      return reply({ ok: false, reason: 'visitor_limit' });
    }
    return reply({ ok: true, ...(await answerQuestion(parsed.data)) });
  } catch (error) {
    if (error instanceof DailyBudgetReachedError) {
      return reply({ ok: false, reason: 'budget_reached' });
    }
    if (error instanceof ChatRefusedError) {
      return reply({ ok: false, reason: 'refused' });
    }
    logError('chat question failed', error);
    return reply({ ok: false, reason: 'failed' });
  }
}
