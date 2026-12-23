/**
 * @jest-environment node
 */
import { fakeModel } from '@langchain/core/testing';
import { AIMessage } from 'langchain';

import { getAnalysisSnapshot } from '@/lib/analysis/snapshot';
import { DailyBudgetReachedError } from '@/lib/ai/budget';
import * as ledger from '@/lib/ai/ledger';
import { getScoreboard } from '@/lib/predictions/read';

import {
  answerQuestion,
  ChatRefusedError,
  MAX_MODEL_CALLS,
  maxInputTokens,
} from './agent';

jest.mock('@/lib/ai/ledger');
jest.mock('@/lib/analysis/snapshot');
jest.mock('@/lib/predictions/read');
jest.mock('@/env', () => ({
  env: {
    AI_DAILY_CAP_USD: 1,
    AI_CHAT_MODEL: 'claude-haiku-5-5',
    ANTHROPIC_API_KEY: 'test-key',
    // Automocking loads the real module once, which builds the client.
    DATABASE_URL: 'postgres://user:pass@localhost/test',
  },
}));

const mocked = jest.mocked(ledger);
const ask = { question: 'How is Bitcoin doing?', history: [] };

function modelReply(
  content: string,
  {
    calls = [],
    stopReason = calls.length > 0 ? 'tool_use' : 'end_turn',
  }: {
    calls?: { name: string; args: Record<string, unknown>; id: string }[];
    stopReason?: string;
  } = {},
): AIMessage {
  return new AIMessage({
    content,
    tool_calls: calls,
    usage_metadata: {
      input_tokens: 900,
      output_tokens: 100,
      total_tokens: 1_000,
    },
    response_metadata: { stop_reason: stopReason },
  });
}

const lookUpBitcoin = modelReply('', {
  calls: [{ name: 'get_coin_analysis', args: { symbol: 'BTC' }, id: 'call-1' }],
});

beforeEach(() => {
  jest.resetAllMocks();
  mocked.reserveSpend.mockResolvedValue(true);
  mocked.openUsage.mockResolvedValue(7);
  mocked.settleUsage.mockResolvedValue(undefined);
  mocked.markUsageFailed.mockResolvedValue(undefined);
  mocked.releaseSpend.mockResolvedValue(undefined);
  jest.mocked(getAnalysisSnapshot).mockResolvedValue(null);
  jest.mocked(getScoreboard).mockResolvedValue([]);
});

describe('answerQuestion', () => {
  it('records the spending under the feature it is for', async () => {
    const reply = modelReply('Hello.');
    await answerQuestion(ask, fakeModel().respond(reply));
    await answerQuestion(ask, fakeModel().respond(reply), 'chat-eval');

    expect(mocked.openUsage.mock.calls.map(([{ feature }]) => feature)).toEqual(
      ['chat', 'chat-eval'],
    );
  });

  it('uses a tool, answers, and pays for each model request', async () => {
    const model = fakeModel()
      .respond(lookUpBitcoin)
      .respond(modelReply('No data yet.'));

    await expect(answerQuestion(ask, model)).resolves.toEqual({
      answer: 'No data yet.',
      sources: [{ label: 'BTC data', href: '/coin/BTC' }],
    });
    expect(getAnalysisSnapshot).toHaveBeenCalledWith('BTC');
    expect(mocked.reserveSpend).toHaveBeenCalledTimes(2);
    expect(mocked.settleUsage).toHaveBeenCalledTimes(2);
    expect(mocked.settleUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        usage: { inputTokens: 900, outputTokens: 100 },
      }),
    );
  });

  it('sends earlier questions and answers with a follow-up', async () => {
    const model = fakeModel().respond(modelReply('Same for ETH.'));

    await answerQuestion(
      {
        question: 'And ETH?',
        history: [{ question: 'How is BTC?', answer: 'Flat.' }],
      },
      model,
    );
    expect(model.calls[0]?.messages.slice(1).map(({ text }) => text)).toEqual([
      'How is BTC?',
      'Flat.',
      'And ETH?',
    ]);
  });

  it('makes the last allowed request answer instead of calling a tool', async () => {
    const model = fakeModel();
    const bindTools = jest.spyOn(model, 'bindTools');
    for (let call = 1; call < MAX_MODEL_CALLS; call += 1) {
      model.respond(
        modelReply('', {
          calls: [
            {
              name: 'get_prediction_scoreboard',
              args: {},
              id: `call-${call}`,
            },
          ],
        }),
      );
    }
    model.respond(modelReply('Done.'));

    await expect(answerQuestion(ask, model)).resolves.toMatchObject({
      answer: 'Done.',
    });
    expect(bindTools.mock.calls).toEqual([
      [expect.anything(), { tool_choice: undefined }],
      [expect.anything(), { tool_choice: undefined }],
      [expect.anything(), { tool_choice: undefined }],
      [expect.anything(), { tool_choice: 'none' }],
    ]);
  });

  it('hides server details when the model sends a bad tool input', async () => {
    const model = fakeModel()
      .respond(
        modelReply('', {
          calls: [
            { name: 'get_coin_analysis', args: { symbol: 'DOGE' }, id: 'bad' },
          ],
        }),
      )
      .respond(modelReply('I do not track that coin.'));

    await expect(answerQuestion(ask, model)).resolves.toEqual({
      answer: 'I do not track that coin.',
      sources: [],
    });
    expect(model.calls[1]?.messages.at(-1)?.text).toBe(
      'Invalid input. Use only the values this tool allows.',
    );
  });

  it('fails, and stops paying, when a tool cannot read the database', async () => {
    jest.mocked(getAnalysisSnapshot).mockRejectedValue(new Error('db down'));
    const model = fakeModel().respond(lookUpBitcoin);

    await expect(answerQuestion(ask, model)).rejects.toThrow('db down');
    expect(model.callCount).toBe(1);
  });

  it('reports the budget error when money runs out part-way', async () => {
    mocked.reserveSpend
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    const model = fakeModel().respond(lookUpBitcoin);

    await expect(answerQuestion(ask, model)).rejects.toBeInstanceOf(
      DailyBudgetReachedError,
    );
    expect(model.callCount).toBe(1);
  });

  it('does not repeat a failed request', async () => {
    const model = fakeModel().alwaysThrow(new Error('provider down'));

    await expect(answerQuestion(ask, model)).rejects.toThrow('provider down');
    expect(model.callCount).toBe(1);
    expect(mocked.markUsageFailed).toHaveBeenCalledWith(7);
  });

  it('sends one request, with the reserved output limit, when the API fails', async () => {
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() =>
        Promise.resolve(Response.json({ error: {} }, { status: 500 })),
      );

    await expect(answerQuestion(ask)).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body: unknown = JSON.parse(
      String(fetchMock.mock.calls[0]?.[1]?.body),
    );
    expect(body).toMatchObject({
      model: 'claude-haiku-5-5',
      max_tokens: 4_096,
    });
    fetchMock.mockRestore();
  });

  it('tells a refusal and an empty reply apart from an answer', async () => {
    await expect(
      answerQuestion(
        ask,
        fakeModel().respond(modelReply('', { stopReason: 'refusal' })),
      ),
    ).rejects.toBeInstanceOf(ChatRefusedError);
    await expect(
      answerQuestion(
        ask,
        fakeModel().respond(modelReply('', { stopReason: 'max_tokens' })),
      ),
    ).rejects.toThrow('no text');
  });

  it('charges the worst case when the provider reports no usage', async () => {
    await answerQuestion(ask, fakeModel().respond(new AIMessage('Hi.')));

    const [, reserved] = mocked.reserveSpend.mock.calls[0] ?? [];
    expect(mocked.settleUsage).toHaveBeenCalledWith(
      expect.objectContaining({ actualMicroUsd: reserved }),
    );
  });
});

describe('maxInputTokens', () => {
  it('counts bytes, tool calls and earlier output', () => {
    const base = maxInputTokens('', []);

    // JSON adds two quotes; the euro sign is three bytes.
    expect(maxInputTokens('', [new AIMessage('€')]) - base).toBe(5 + 2);
    expect(maxInputTokens('abc', [])).toBe(base + 3);
    expect(maxInputTokens('', [lookUpBitcoin]) - base).toBeGreaterThan(100);
  });
});
