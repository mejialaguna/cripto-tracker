/**
 * What the chat page and `POST /api/chat` agree on. Imported by browser code, so
 * it must not import anything server-only.
 */

export const MAX_QUESTION_CHARS = 500;

/** Earlier question/answer pairs sent back so follow-up questions work. */
export const MAX_HISTORY = 3;
export const MAX_HISTORY_ANSWER_CHARS = 4_000;

/**
 * News searches the whole site can make in a minute, enforced in
 * `src/lib/news/search.ts`. Voyage has the same limit for accounts without a
 * payment method; ours stays if one is added.
 */
export const NEWS_SEARCHES_PER_MINUTE = 3;

export type ChatExchange = { question: string; answer: string };

export type ChatRequest = { question: string; history: ChatExchange[] };

/**
 * A page behind an answer: one of ours (the link starts with a slash) or a news
 * story on another website.
 */
export type ChatSource = { label: string; href: string };

const CHAT_FAILURES = [
  /** No API key, or the daily cap is set to 0. */
  'off',
  'bad_request',
  'visitor_limit',
  'budget_reached',
  'refused',
  'failed',
] as const;

export type ChatFailure = (typeof CHAT_FAILURES)[number];

export type ChatResponse =
  | {
      ok: true;
      answer: string;
      sources: ChatSource[];
      /** The news search was over its limit, so the answer has no news. */
      newsLimitReached: boolean;
    }
  | { ok: false; reason: ChatFailure };

/**
 * Check a reply before the page uses it. The host can answer for the route (a
 * timeout, a blocked request) with JSON of its own, which counts as a failure.
 */
export function readChatResponse(body: unknown): ChatResponse {
  if (typeof body === 'object' && body !== null) {
    if (
      'answer' in body &&
      typeof body.answer === 'string' &&
      'sources' in body &&
      Array.isArray(body.sources)
    ) {
      return {
        ok: true,
        answer: body.answer,
        sources: body.sources as ChatSource[],
        newsLimitReached:
          'newsLimitReached' in body && body.newsLimitReached === true,
      };
    }
    if ('reason' in body) {
      const reason = CHAT_FAILURES.find((known) => known === body.reason);
      return { ok: false, reason: reason ?? 'failed' };
    }
  }
  return { ok: false, reason: 'failed' };
}
