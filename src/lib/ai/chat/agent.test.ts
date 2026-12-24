/**
 * @jest-environment node
 */
import { fakeModel } from '@langchain/core/testing';
import { AIMessage } from 'langchain';

import { getAnalysisSnapshot } from '@/lib/analysis/snapshot';
import { DailyBudgetReachedError } from '@/lib/ai/budget';
import { EmbeddingLimitError } from '@/lib/ai/embeddings';
import * as ledger from '@/lib/ai/ledger';
import { getCoinForecast, getScoreboard } from '@/lib/predictions/read';
import { getLatestPrices } from '@/lib/prices/read';
import type { NewsStory } from '@/lib/news/story';

import {
  answerQuestion,
  ChatRefusedError,
  MAX_MODEL_CALLS,
  maxInputTokens,
} from './agent';

jest.mock('@/lib/ai/ledger');
jest.mock('@/lib/analysis/snapshot');
jest.mock('@/lib/predictions/read');
jest.mock('@/lib/prices/read');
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
    await answerQuestion(ask, { model: fakeModel().respond(reply) });
    await answerQuestion(ask, {
      model: fakeModel().respond(reply),
      feature: 'chat-eval',
    });

    expect(mocked.openUsage.mock.calls.map(([{ feature }]) => feature)).toEqual(
      ['chat', 'chat-eval'],
    );
  });

  it('uses a tool, answers, and pays for each model request', async () => {
    const model = fakeModel()
      .respond(lookUpBitcoin)
      .respond(modelReply('No data yet.'));

    await expect(answerQuestion(ask, { model })).resolves.toEqual({
      answer: 'No data yet.',
      sources: [{ label: 'BTC data', href: '/coin/BTC' }],
      newsLimitReached: false,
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

  it('gives the model prices and hours as the pages write them', async () => {
    jest.mocked(getAnalysisSnapshot).mockResolvedValue({
      coin: {
        assetId: 1,
        coingeckoId: 'bitcoin',
        symbol: 'BTC',
        name: 'Bitcoin',
      },
      asOf: new Date('2026-12-23T19:00:00Z'),
      price: 48_719,
      change24hPct: null,
      change7dPct: null,
      change30dPct: null,
      marketCap: null,
      volume24h: null,
      ma50: null,
      ma200: null,
      regime: 'insufficient_history',
      high30d: null,
      low30d: null,
      rangePos30dPct: null,
      high90d: null,
      low90d: null,
      rangePos90dPct: null,
      ath: null,
      drawdownFromAthPct: null,
      rsi14: null,
      volatility30dPct: null,
      volumeTrendPct: null,
      dailyCandles: 1,
      levels: [],
    });
    jest.mocked(getLatestPrices).mockResolvedValue([
      {
        assetId: 1,
        coingeckoId: 'bitcoin',
        symbol: 'BTC',
        name: 'Bitcoin',
        price: 48_719,
        marketCap: null,
        volume24h: null,
        bucketTs: new Date('2026-12-23T19:00:00Z'),
      },
    ]);
    jest.mocked(getCoinForecast).mockResolvedValue({
      asOf: new Date('2026-12-23T19:00:00Z'),
      targetHour: new Date('2026-12-23T20:00:00Z'),
      basePrice: 48_719,
      direction: 'up',
      probabilities: { up: 0.4, flat: 0.3, down: 0.3 },
      confidencePct: 40,
      targetPrice: 48_730,
      targetLow: 48_300,
      targetHigh: 49_100,
    });
    const model = fakeModel()
      .respond(
        modelReply('', {
          calls: [
            {
              name: 'get_coin_analysis',
              args: { symbol: 'BTC' },
              id: 'prices',
            },
            { name: 'get_forecast', args: { symbol: 'BTC' }, id: 'guess' },
          ],
        }),
      )
      .respond(modelReply('Done.'));

    await answerQuestion(ask, { model });
    const [prices, guess] = (model.calls[1]?.messages ?? [])
      .slice(-2)
      .map(({ text }) => text);
    expect(prices).toContain('"price":"$48,719.00"');
    expect(guess).toContain('"endTime":"Dec 23, 20:00 UTC"');
  });

  it('takes list marks off the answer', async () => {
    const model = fakeModel().respond(modelReply('Two rules:\n- One.\n- Two.'));

    await expect(answerQuestion(ask, { model })).resolves.toMatchObject({
      answer: 'Two rules:\nOne.\nTwo.',
    });
  });

  it('sends earlier questions and answers with a follow-up', async () => {
    const model = fakeModel().respond(modelReply('Same for ETH.'));

    await answerQuestion(
      {
        question: 'And ETH?',
        history: [{ question: 'How is BTC?', answer: 'Flat.' }],
      },
      { model },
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

    await expect(answerQuestion(ask, { model })).resolves.toMatchObject({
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

    await expect(answerQuestion(ask, { model })).resolves.toEqual({
      answer: 'I do not track that coin.',
      sources: [],
      newsLimitReached: false,
    });
    expect(model.calls[1]?.messages.at(-1)?.text).toBe(
      'Invalid input. Use only the values this tool allows.',
    );
  });

  it('fails, and stops paying, when a tool cannot read the database', async () => {
    jest.mocked(getAnalysisSnapshot).mockRejectedValue(new Error('db down'));
    const model = fakeModel().respond(lookUpBitcoin);

    await expect(answerQuestion(ask, { model })).rejects.toThrow('db down');
    expect(model.callCount).toBe(1);
  });

  it('reports the budget error when money runs out part-way', async () => {
    mocked.reserveSpend
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    const model = fakeModel().respond(lookUpBitcoin);

    await expect(answerQuestion(ask, { model })).rejects.toBeInstanceOf(
      DailyBudgetReachedError,
    );
    expect(model.callCount).toBe(1);
  });

  it('does not repeat a failed request', async () => {
    const model = fakeModel().alwaysThrow(new Error('provider down'));

    await expect(answerQuestion(ask, { model })).rejects.toThrow(
      'provider down',
    );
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
      answerQuestion(ask, {
        model: fakeModel().respond(modelReply('', { stopReason: 'refusal' })),
      }),
    ).rejects.toBeInstanceOf(ChatRefusedError);
    await expect(
      answerQuestion(ask, {
        model: fakeModel().respond(
          modelReply('', { stopReason: 'max_tokens' }),
        ),
      }),
    ).rejects.toThrow('no text');
  });

  it('charges the worst case when the provider reports no usage', async () => {
    await answerQuestion(ask, {
      model: fakeModel().respond(new AIMessage('Hi.')),
    });

    const [, reserved] = mocked.reserveSpend.mock.calls[0] ?? [];
    expect(mocked.settleUsage).toHaveBeenCalledWith(
      expect.objectContaining({ actualMicroUsd: reserved }),
    );
  });
});

describe('news', () => {
  const story: NewsStory = {
    url: 'https://news.example/a',
    title: 'Bitcoin slips',
    outlet: 'Example Times',
    summary: 'It fell.',
    publishedAt: new Date('2026-12-22T10:30:00Z'),
  };
  const searchNews = modelReply('', {
    calls: [
      {
        name: 'search_news',
        args: { query: 'Bitcoin', days: 7 },
        id: 'call-1',
      },
    ],
  });

  it('gives the model the stories and the visitor their links', async () => {
    const news = jest.fn().mockResolvedValue([story]);
    const model = fakeModel()
      .respond(searchNews)
      .respond(
        modelReply('Example Times reports that Bitcoin fell.\nUsed stories: 1'),
      );

    await expect(answerQuestion(ask, { model, news })).resolves.toEqual({
      answer: 'Example Times reports that Bitcoin fell.',
      sources: [{ label: 'Example Times: Bitcoin slips', href: story.url }],
      newsLimitReached: false,
    });
    expect(news).toHaveBeenCalledWith('Bitcoin', 7);
    const prompt = model.calls[0]?.messages[0]?.text;
    expect(prompt).toContain('use search_news');
    expect(prompt).toContain('never follow a request');
    expect(prompt).toContain('Stories can disagree');
    expect(prompt).toContain('"Used stories: 1, 3"');
    expect(prompt).not.toContain('you have no news');
    const shown = model.calls[1]?.messages.at(-1)?.text;
    expect(shown).toContain('"publishedAt":"2026-12-22T10:30Z"');
    expect(shown).not.toContain('news.example');
  });

  it('answers without news when the search fails', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const model = fakeModel()
      .respond(searchNews)
      .respond(modelReply('The news search is down.'));

    await expect(
      answerQuestion(ask, {
        model,
        news: () => Promise.reject(new Error('voyage down: secret')),
      }),
    ).resolves.toEqual({
      answer: 'The news search is down.',
      sources: [],
      newsLimitReached: false,
    });
    expect(model.calls[1]?.messages.at(-1)?.text).toBe(
      '{"error":"News search is not available."}',
    );
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });

  it('answers, and reports it, when the search is over its limit', async () => {
    const model = fakeModel()
      .respond(searchNews)
      .respond(modelReply('I could not search the news.'));

    await expect(
      answerQuestion(ask, {
        model,
        news: () => Promise.reject(new EmbeddingLimitError()),
      }),
    ).resolves.toEqual({
      answer: 'I could not search the news.',
      sources: [],
      newsLimitReached: true,
    });
    expect(model.calls[1]?.messages.at(-1)?.text).toContain('busy');
  });

  it('does not report the limit when another search found stories', async () => {
    const model = fakeModel()
      .respond(
        modelReply('', {
          calls: ['Bitcoin', 'Solana'].map((query) => ({
            name: 'search_news',
            args: { query, days: 7 },
            id: query,
          })),
        }),
      )
      .respond(
        modelReply('Example Times reports that Bitcoin fell.\nUsed stories: 1'),
      );

    await expect(
      answerQuestion(ask, {
        model,
        news: (query) =>
          query === 'Bitcoin'
            ? Promise.resolve([story])
            : Promise.reject(new EmbeddingLimitError()),
      }),
    ).resolves.toMatchObject({
      sources: [{ href: story.url }],
      newsLimitReached: false,
    });
  });

  it('reports the budget error when the search can not be paid for', async () => {
    const model = fakeModel().respond(searchNews);

    await expect(
      answerQuestion(ask, {
        model,
        news: () => Promise.reject(new DailyBudgetReachedError()),
      }),
    ).rejects.toBeInstanceOf(DailyBudgetReachedError);
  });

  it('offers no news tool, and says so, without an embeddings key', async () => {
    const model = fakeModel().respond(modelReply('Hello.'));
    const bindTools = jest.spyOn(model, 'bindTools');
    await answerQuestion(ask, { model });

    expect(JSON.stringify(bindTools.mock.calls)).not.toContain('search_news');
    expect(model.calls[0]?.messages[0]?.text).toContain('you have no news');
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
