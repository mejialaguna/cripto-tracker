/**
 * @jest-environment node
 */
import { fakeModel } from '@langchain/core/testing';
import { AIMessage } from 'langchain';

import { DailyBudgetReachedError } from '@/lib/ai/budget';
import * as ledger from '@/lib/ai/ledger';

import { getReportFacts } from './facts';
import { GOOD_DRAFT, REPORT_FACTS } from './fixtures';
import { MAX_DRAFTS, ReportRejectedError, writeReport } from './writer';

jest.mock('@/lib/ai/ledger');
jest.mock('./facts', () => ({
  ...jest.requireActual<object>('./facts'),
  getReportFacts: jest.fn(),
}));
jest.mock('@/env', () => ({
  env: {
    AI_DAILY_CAP_USD: 2,
    ANTHROPIC_API_KEY: 'test-key',
    // Automocking loads the real module once, which builds the client.
    DATABASE_URL: 'postgres://user:pass@localhost/test',
  },
}));

const mocked = jest.mocked(ledger);
const now = new Date('2026-12-23T00:05:00Z');
const badDraft = GOOD_DRAFT.replace('2.35%', '9.99%');

function modelReply(content: string, stopReason = 'end_turn'): AIMessage {
  return new AIMessage({
    content,
    usage_metadata: {
      input_tokens: 2_000,
      output_tokens: 900,
      total_tokens: 2_900,
    },
    response_metadata: { stop_reason: stopReason },
  });
}

beforeEach(() => {
  jest.resetAllMocks();
  mocked.reserveSpend.mockResolvedValue(true);
  mocked.openUsage.mockResolvedValue(7);
  mocked.settleUsage.mockResolvedValue(undefined);
  mocked.markUsageFailed.mockResolvedValue(undefined);
  jest.mocked(getReportFacts).mockResolvedValue(REPORT_FACTS);
});

describe('writeReport', () => {
  it('writes from rounded data and pays through the daily budget', async () => {
    const model = fakeModel().respond(modelReply(GOOD_DRAFT));

    await expect(writeReport(now, model)).resolves.toMatchObject({
      headline: 'Bitcoin slips to $48,719 as trading cools',
      dataAsOf: new Date('2026-12-23T00:00:00Z'),
    });
    expect(model.calls[0]?.messages.at(-1)?.text).toContain('"price":48719,');
    expect(mocked.openUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        feature: 'daily-report',
        model: 'claude-opus-5-6',
      }),
    );
    expect(mocked.settleUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        usage: { inputTokens: 2_000, outputTokens: 900 },
      }),
    );
  });

  it('sends a rejected draft back once, with the reason', async () => {
    const model = fakeModel()
      .respond(modelReply(badDraft))
      .respond(modelReply(GOOD_DRAFT));

    await expect(writeReport(now, model)).resolves.toMatchObject({
      paragraphs: [expect.stringContaining('2.35%'), expect.anything()],
    });
    const retry = model.calls[1]?.messages.at(-1)?.text;
    expect(retry).toContain('These numbers are not in the data: 9.99%.');
    expect(retry).toContain(badDraft);
    expect(mocked.reserveSpend).toHaveBeenCalledTimes(2);
  });

  it('gives up when no draft passes the check', async () => {
    const model = fakeModel();
    for (let draft = 0; draft < MAX_DRAFTS; draft += 1) {
      model.respond(modelReply(badDraft));
    }

    await expect(writeReport(now, model)).rejects.toBeInstanceOf(
      ReportRejectedError,
    );
    expect(model.callCount).toBe(MAX_DRAFTS);
  });

  it.each(['refusal', 'max_tokens'])('never returns a %s', async (reason) => {
    const model = fakeModel().respond(modelReply(GOOD_DRAFT, reason));

    await expect(writeReport(now, model)).rejects.toThrow(reason);
    expect(model.callCount).toBe(1);
  });

  it('asks nothing once the daily budget is used up', async () => {
    mocked.reserveSpend.mockResolvedValue(false);
    const model = fakeModel();

    await expect(writeReport(now, model)).rejects.toBeInstanceOf(
      DailyBudgetReachedError,
    );
    expect(model.callCount).toBe(0);
  });

  it('spends nothing without data', async () => {
    jest.mocked(getReportFacts).mockRejectedValue(new Error('No prices'));

    await expect(writeReport(now, fakeModel())).rejects.toThrow('No prices');
    expect(mocked.reserveSpend).not.toHaveBeenCalled();
  });

  it('sends one request, with the reserved output limit, when the API fails', async () => {
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() =>
        Promise.resolve(Response.json({ error: {} }, { status: 500 })),
      );

    await expect(writeReport(now)).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body: unknown = JSON.parse(
      String(fetchMock.mock.calls[0]?.[1]?.body),
    );
    expect(body).toMatchObject({
      model: 'claude-opus-5-6',
      max_tokens: 8_000,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium' },
    });
    fetchMock.mockRestore();
  });
});
