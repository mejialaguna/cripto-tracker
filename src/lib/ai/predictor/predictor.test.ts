/**
 * @jest-environment node
 */
import { fakeModel } from '@langchain/core/testing';
import { AIMessage } from 'langchain';

import { DailyBudgetReachedError } from '@/lib/ai/budget';
import * as ledger from '@/lib/ai/ledger';
import { logError } from '@/lib/log';
import { isNewsEnabled } from '@/lib/news/enabled';
import { getTopStories } from '@/lib/news/top-stories';
import { getHourlyRange, getLatestPrices } from '@/lib/prices/read';
import type { LatestPrice, PricePoint } from '@/lib/prices/read';

import { guessNextHour, runPredictor } from './predictor';
import { isPredictorEnabled, predictorVersion } from './settings';

jest.mock('@/lib/ai/ledger');
jest.mock('@/lib/log');
jest.mock('@/lib/news/enabled', () => ({ isNewsEnabled: jest.fn() }));
jest.mock('@/lib/news/top-stories');
jest.mock('@/lib/prices/read');
jest.mock('@/env', () => ({
  env: {
    AI_DAILY_CAP_USD: 0,
    AI_PREDICTOR_DAILY_CAP_USD: 1,
    // Not the default, so a test fails when the setting is ignored.
    AI_PREDICTOR_MODEL: 'claude-sonnet-5-6',
    ANTHROPIC_API_KEY: 'test-key',
    // Automocking loads the real module once, which builds the client.
    DATABASE_URL: 'postgres://user:pass@localhost/test',
  },
}));

const mocked = jest.mocked(ledger);
const HOUR_MS = 60 * 60 * 1000;
const hour = new Date('2026-12-23T17:00:00Z');

const coin = (
  assetId: number,
  symbol: string,
  coingeckoId: string,
  bucketTs = hour,
): LatestPrice => ({
  assetId,
  coingeckoId,
  symbol,
  name: symbol,
  bucketTs,
  price: 101,
  marketCap: null,
  volume24h: 100,
});

const week: PricePoint[] = Array.from({ length: 48 }, (_, index) => ({
  bucketTs: new Date(hour.getTime() - (47 - index) * HOUR_MS),
  price: index % 2 === 0 ? 100 : 101,
  marketCap: null,
  volume24h: 100,
}));

function modelReply(coins: object[], stopReason = 'end_turn'): AIMessage {
  return new AIMessage({
    content: JSON.stringify({ coins }),
    usage_metadata: {
      input_tokens: 3_000,
      output_tokens: 140,
      total_tokens: 3_140,
    },
    response_metadata: { stop_reason: stopReason },
  });
}

const goodReply = modelReply([
  { symbol: 'BTC', up: 46, flat: 11, down: 43 },
  { symbol: 'ETH', up: 40, flat: 8, down: 52 },
]);

beforeEach(() => {
  jest.resetAllMocks();
  mocked.reserveSpend.mockResolvedValue(true);
  mocked.openUsage.mockResolvedValue(7);
  mocked.settleUsage.mockResolvedValue(undefined);
  mocked.markUsageFailed.mockResolvedValue(undefined);
  jest.mocked(isNewsEnabled).mockReturnValue(true);
  jest.mocked(getTopStories).mockResolvedValue([]);
  jest
    .mocked(getLatestPrices)
    .mockResolvedValue([coin(1, 'BTC', 'bitcoin'), coin(2, 'ETH', 'ethereum')]);
  jest.mocked(getHourlyRange).mockResolvedValue(week);
});

describe('guessNextHour', () => {
  it('asks once for all coins and pays from its own cap', async () => {
    const model = fakeModel().respond(goodReply);

    await expect(guessNextHour(hour, () => model)).resolves.toEqual([
      {
        assetId: 1,
        symbol: 'BTC',
        basePrice: 101,
        predictedClass: 'up',
        probabilities: { up: 0.46, flat: 0.11, down: 0.43 },
      },
      expect.objectContaining({ symbol: 'ETH', predictedClass: 'down' }),
    ]);
    expect(model.calls).toHaveLength(1);
    expect(mocked.reserveSpend).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Number),
      1_000_000,
      'predictor',
    );
    expect(mocked.openUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        feature: 'predictor',
        model: 'claude-sonnet-5-6',
      }),
    );
  });

  it('sends the coin data and the news, without the links', async () => {
    jest.mocked(getTopStories).mockResolvedValue([
      {
        id: 1,
        url: 'https://news.example/etf',
        title: 'Bitcoin fund sees record inflows',
        outlet: 'Example Times',
        summary: 'Investors added money.',
        publishedAt: new Date('2026-12-23T15:30:00Z'),
      },
    ]);
    const model = fakeModel().respond(goodReply);

    await guessNextHour(hour, () => model);
    const sent = model.calls[0]?.messages.at(-1)?.text;
    expect(sent).toContain('Data up to 2026-12-23T17:00Z');
    expect(sent).toContain('"symbol":"BTC","movePct":{"h1":1,');
    expect(sent).toContain('"symbol":"ETH"');
    expect(sent).toContain('"title":"Bitcoin fund sees record inflows"');
    expect(sent).not.toContain('news.example');
  });

  it('uses only data up to the hour', async () => {
    await guessNextHour(hour, () => fakeModel().respond(goodReply));

    expect(getHourlyRange).toHaveBeenCalledWith(1, expect.any(Date), hour);
    expect(getTopStories).toHaveBeenCalledWith(hour);
  });

  it('leaves out a stablecoin and a coin without a price at the hour', async () => {
    jest
      .mocked(getLatestPrices)
      .mockResolvedValue([
        coin(1, 'BTC', 'bitcoin'),
        coin(2, 'ETH', 'ethereum', new Date(hour.getTime() - HOUR_MS)),
        coin(3, 'USDT', 'tether'),
      ]);
    const createModel = jest.fn(() => fakeModel().respond(goodReply));

    const guesses = await guessNextHour(hour, createModel);
    expect(createModel).toHaveBeenCalledWith(['BTC']);
    expect(guesses.map(({ symbol }) => symbol)).toEqual(['BTC']);
  });

  it('asks nothing when no coin has data', async () => {
    jest.mocked(getLatestPrices).mockResolvedValue([]);

    await expect(guessNextHour(hour)).resolves.toEqual([]);
    expect(mocked.reserveSpend).not.toHaveBeenCalled();
  });

  it('still guesses when the news fails', async () => {
    jest.mocked(getTopStories).mockRejectedValue(new Error('db down'));

    await expect(
      guessNextHour(hour, () => fakeModel().respond(goodReply)),
    ).resolves.toHaveLength(2);
    expect(logError).toHaveBeenCalledTimes(1);
  });

  it('refuses an unfinished reply and a used-up cap', async () => {
    await expect(
      guessNextHour(hour, () =>
        fakeModel().respond(modelReply([], 'max_tokens')),
      ),
    ).rejects.toThrow('did not finish (max_tokens)');

    mocked.reserveSpend.mockResolvedValue(false);
    const model = fakeModel().respond(goodReply);
    await expect(guessNextHour(hour, () => model)).rejects.toThrow(
      DailyBudgetReachedError,
    );
    expect(model.calls).toHaveLength(0);
  });
});

describe('runPredictor', () => {
  it('does nothing when the hour was tried before', async () => {
    mocked.takePredictorHour.mockResolvedValue(false);

    await runPredictor(hour);
    expect(mocked.takePredictorHour).toHaveBeenCalledWith(hour);
    expect(getLatestPrices).not.toHaveBeenCalled();
  });

  it('logs a failure instead of throwing', async () => {
    mocked.takePredictorHour.mockResolvedValue(true);
    jest.mocked(getLatestPrices).mockRejectedValue(new Error('db down'));

    await expect(runPredictor(hour)).resolves.toBeUndefined();
    expect(logError).toHaveBeenCalledTimes(1);
  });
});

describe('settings', () => {
  it('names the version after the model, and stays on without the app cap', () => {
    expect(predictorVersion()).toBe('claude-sonnet-5-6-low-v1');
    expect(isPredictorEnabled()).toBe(true);
  });
});
