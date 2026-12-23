/**
 * @jest-environment node
 */
import { env } from '@/env';
import { DailyBudgetReachedError, takeVisitorQuestion } from '@/lib/ai/budget';
import { answerQuestion, ChatRefusedError } from '@/lib/ai/chat/agent';
import { logError } from '@/lib/log';

import { POST } from './route';

jest.mock('@/lib/log');
jest.mock('@/lib/ai/budget', () => ({
  DailyBudgetReachedError: class extends Error {},
  takeVisitorQuestion: jest.fn(),
}));
jest.mock('@/lib/ai/chat/agent', () => ({
  ChatRefusedError: class extends Error {},
  answerQuestion: jest.fn(),
}));
jest.mock('@/env', () => ({
  env: {
    ANTHROPIC_API_KEY: 'test-key',
    AI_DAILY_CAP_USD: 1,
    CRON_SECRET: 'secret',
  },
}));

const takeQuestion = jest.mocked(takeVisitorQuestion);
const answer = jest.mocked(answerQuestion);
const valid = { question: 'How is BTC?', history: [] };

async function post(
  body: unknown,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: unknown }> {
  const response = await POST(
    new Request('https://app.example/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    }),
  );
  return { status: response.status, body: await response.json() };
}

beforeEach(() => {
  jest.resetAllMocks();
  env.AI_DAILY_CAP_USD = 1;
  takeQuestion.mockResolvedValue(true);
  answer.mockResolvedValue({
    answer: 'Flat.',
    sources: [],
    newsLimitReached: false,
  });
});

describe('POST /api/chat', () => {
  it('answers a question from this site', async () => {
    await expect(
      post(valid, { 'sec-fetch-site': 'same-origin' }),
    ).resolves.toEqual({
      status: 200,
      body: { ok: true, answer: 'Flat.', sources: [], newsLimitReached: false },
    });
    expect(answer).toHaveBeenCalledWith(valid);
  });

  it.each([
    ['a plain-text body', { 'content-type': 'text/plain' }],
    ['another site', { 'sec-fetch-site': 'cross-site' }],
  ])('rejects %s before counting a question', async (_name, headers) => {
    await expect(post(valid, headers)).resolves.toEqual({
      status: 400,
      body: { ok: false, reason: 'bad_request' },
    });
    expect(takeQuestion).not.toHaveBeenCalled();
  });

  it.each([
    ['an empty question', { question: ' ', history: [] }],
    ['a long question', { question: 'x'.repeat(501), history: [] }],
    [
      'too much history',
      {
        question: 'Hi',
        history: Array(4).fill({ question: 'a', answer: 'b' }),
      },
    ],
  ])('rejects %s before counting it', async (_name, body) => {
    await expect(post(body)).resolves.toMatchObject({ status: 400 });
    expect(takeQuestion).not.toHaveBeenCalled();
  });

  it('never reaches the AI once the visitor is out of questions', async () => {
    takeQuestion.mockResolvedValue(false);

    await expect(post(valid)).resolves.toEqual({
      status: 429,
      body: { ok: false, reason: 'visitor_limit' },
    });
    expect(answer).not.toHaveBeenCalled();
  });

  it('is off when the daily cap is 0', async () => {
    env.AI_DAILY_CAP_USD = 0;

    await expect(post(valid)).resolves.toEqual({
      status: 503,
      body: { ok: false, reason: 'off' },
    });
    expect(takeQuestion).not.toHaveBeenCalled();
  });

  it.each([
    [new DailyBudgetReachedError(), 503, 'budget_reached', 0],
    [new ChatRefusedError(), 422, 'refused', 0],
    [new Error('secret detail'), 502, 'failed', 1],
  ])('maps %p to its own reply', async (error, status, reason, logged) => {
    answer.mockRejectedValue(error);

    await expect(post(valid)).resolves.toEqual({
      status,
      body: { ok: false, reason },
    });
    expect(logError).toHaveBeenCalledTimes(logged);
  });
});
