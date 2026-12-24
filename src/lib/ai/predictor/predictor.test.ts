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

import { guessNextHour, readHour, runPredictor } from './predictor';
import {
  isPredictorEnabled,
  predictorVersion,
  predictorVersionPrefixes,
} from './settings';
import * as store from './store';

import type { ModelRequest } from './ask';
import type { PastGuess } from './record';

jest.mock('@/lib/ai/ledger');
jest.mock('@/lib/log');
jest.mock('@/lib/news/enabled', () => ({ isNewsEnabled: jest.fn() }));
jest.mock('@/lib/news/top-stories');
jest.mock('@/lib/prices/read');
jest.mock('./store');
jest.mock('@/env', () => ({
  env: {
    AI_DAILY_CAP_USD: 0,
    AI_PREDICTOR_DAILY_CAP_USD: 1,
    // Not the default, so a test fails when the setting is ignored.
    AI_PREDICTOR_MODEL: 'claude-sonnet-5-6',
    AI_PREDICTOR_EFFORT: 'high',
    ANTHROPIC_API_KEY: 'test-key',
    // Automocking loads the real module once, which builds the client.
    DATABASE_URL: 'postgres://user:pass@localhost/test',
  },
}));

const mocked = jest.mocked(ledger);
const mockedStore = jest.mocked(store);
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

/** One guess of BTC an hour, up to `hour`; every second one was right. */
const past = (hours: number): PastGuess[] =>
  Array.from({ length: hours }, (_, index) => ({
    symbol: 'BTC',
    targetHour: new Date(hour.getTime() - (hours - 1 - index) * HOUR_MS),
    madeBy: 'plain',
    predictedClass: 'down',
    probabilities: { up: 0.4, flat: 0.1, down: 0.5 },
    actualClass: index % 2 === 0 ? 'down' : 'up',
    movedPct: index % 2 === 0 ? -0.3 : 0.3,
  }));

const lessonsReply = new AIMessage({
  content: JSON.stringify({ lessons: ['Say down less often.'] }),
  response_metadata: { stop_reason: 'end_turn' },
});

/** Answers each request by its feature and keeps the requests. */
function answering(requests: ModelRequest[]) {
  return (request: ModelRequest) => {
    requests.push(request);
    return fakeModel().respond(
      request.feature === 'predictor-review' ? lessonsReply : goodReply,
    );
  };
}

beforeEach(() => {
  jest.resetAllMocks();
  mocked.takePredictorHour.mockResolvedValue(true);
  mocked.countPredictorReview.mockResolvedValue(true);
  mockedStore.getPastGuesses.mockResolvedValue([]);
  mockedStore.getLessonSets.mockResolvedValue([]);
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

    await expect(
      guessNextHour(await readHour(hour), null, () => model),
    ).resolves.toEqual([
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

    await guessNextHour(await readHour(hour), null, () => model);
    const sent = model.calls[0]?.messages.at(-1)?.text;
    expect(sent).toContain('Data up to 2026-12-23T17:00Z');
    expect(sent).toContain('"symbol":"BTC","movePct":{"h1":1,');
    expect(sent).toContain('"symbol":"ETH"');
    expect(sent).toContain('"title":"Bitcoin fund sees record inflows"');
    expect(sent).not.toContain('news.example');
  });

  it('uses only data up to the hour', async () => {
    await guessNextHour(await readHour(hour), null, () =>
      fakeModel().respond(goodReply),
    );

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
    const createModel = jest.fn((_: ModelRequest) =>
      fakeModel().respond(goodReply),
    );

    const guesses = await guessNextHour(
      await readHour(hour),
      null,
      createModel,
    );
    expect(createModel).toHaveBeenCalledWith(
      expect.objectContaining({ effort: 'high' }),
    );
    expect(guesses.map(({ symbol }) => symbol)).toEqual(['BTC']);
  });

  it('asks nothing when no coin has data', async () => {
    jest.mocked(getLatestPrices).mockResolvedValue([]);

    await expect(guessNextHour(await readHour(hour), null)).resolves.toEqual(
      [],
    );
    expect(mocked.reserveSpend).not.toHaveBeenCalled();
  });

  it('still guesses when the news fails', async () => {
    jest.mocked(getTopStories).mockRejectedValue(new Error('db down'));

    await expect(
      guessNextHour(await readHour(hour), null, () =>
        fakeModel().respond(goodReply),
      ),
    ).resolves.toHaveLength(2);
    expect(logError).toHaveBeenCalledTimes(1);
  });

  it('refuses an unfinished reply and a used-up cap', async () => {
    await expect(
      guessNextHour(await readHour(hour), null, () =>
        fakeModel().respond(modelReply([], 'max_tokens')),
      ),
    ).rejects.toThrow('did not finish (max_tokens)');

    mocked.reserveSpend.mockResolvedValue(false);
    const model = fakeModel().respond(goodReply);
    await expect(
      guessNextHour(await readHour(hour), null, () => model),
    ).rejects.toThrow(DailyBudgetReachedError);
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

  it('guesses plain and with notes from the same data', async () => {
    const lessons = ['Old rule.', 'Older rule.'];
    mockedStore.getPastGuesses.mockResolvedValue(past(3));
    mockedStore.getLessonSets.mockResolvedValue([
      { dataAsOf: new Date('2026-12-22T00:00:00Z'), lessons: ['Replaced.'] },
      { dataAsOf: new Date('2026-12-23T00:00:00Z'), lessons },
    ]);
    const requests: ModelRequest[] = [];

    await runPredictor(hour, answering(requests));
    const plain = requests.find(({ feature }) => feature === 'predictor');
    const learning = requests.find(
      ({ feature }) => feature === 'predictor-learning',
    );
    expect(requests).toHaveLength(2);
    expect(plain?.system).not.toContain('lessons');
    expect(plain?.task).not.toMatch(/lessons|record/);
    // The notes are the only difference, or the comparison would be unfair.
    expect(learning?.system.startsWith(plain?.system ?? '?')).toBe(true);
    expect(
      learning?.task.startsWith(plain?.task.split('}\n</data>')[0] ?? '?'),
    ).toBe(true);
    expect(learning?.task).toContain('"lessons":["Old rule.","Older rule."]');
    expect(learning?.task).toContain('["12-23T17",40,10,50,-0.3]');
    expect(learning?.effort).toBe(plain?.effort);
    expect(
      mockedStore.saveGuesses.mock.calls.map(([name]) => name).sort(),
    ).toEqual(['learning', 'plain']);
    expect(logError).not.toHaveBeenCalled();
  });

  it('writes lessons once a day, when there are enough hours', async () => {
    mockedStore.getPastGuesses.mockResolvedValue(past(30));
    const requests: ModelRequest[] = [];

    await runPredictor(hour, answering(requests));
    expect(requests.at(-1)).toMatchObject({
      feature: 'predictor-review',
      effort: 'medium',
    });
    expect(requests.at(-1)?.system).toContain('at most 300 characters');
    expect(mocked.countPredictorReview).toHaveBeenCalledWith('2026-12-23', 2);
    expect(mockedStore.saveLessons).toHaveBeenCalledWith({
      dataAsOf: hour,
      lessons: ['Say down less often.'],
    });

    mockedStore.getLessonSets.mockResolvedValue([
      { dataAsOf: new Date('2026-12-23T00:00:00Z'), lessons: [] },
    ]);
    await runPredictor(hour, answering(requests));
    expect(mockedStore.saveLessons).toHaveBeenCalledTimes(1);
  });

  it('stops reviewing when the tries of the day are used up', async () => {
    mockedStore.getPastGuesses.mockResolvedValue(past(30));
    mocked.countPredictorReview.mockResolvedValue(false);

    await runPredictor(hour, answering([]));
    expect(mockedStore.saveLessons).not.toHaveBeenCalled();
    expect(mockedStore.saveGuesses).toHaveBeenCalledTimes(2);
  });

  it('keeps the plain guess when the notes fail', async () => {
    mockedStore.getLessonSets.mockRejectedValue(new Error('no such table'));

    await runPredictor(hour, answering([]));
    expect(mockedStore.saveGuesses).toHaveBeenCalledTimes(1);
    expect(mockedStore.saveGuesses).toHaveBeenCalledWith(
      'plain',
      hour,
      expect.any(Array),
    );
    expect(logError).toHaveBeenCalledTimes(1);
  });

  it('logs a failure instead of throwing', async () => {
    mocked.takePredictorHour.mockResolvedValue(true);
    jest.mocked(getLatestPrices).mockRejectedValue(new Error('db down'));

    await expect(runPredictor(hour)).resolves.toBeUndefined();
    expect(logError).toHaveBeenCalledTimes(1);
  });
});

describe('settings', () => {
  it('names the versions after the model and the effort, and stays on without the app cap', () => {
    expect(predictorVersion('plain')).toBe('claude-sonnet-5-6-high-v1');
    expect(predictorVersion('learning')).toBe(
      'claude-sonnet-5-6-high-learning-v1',
    );
    expect(isPredictorEnabled()).toBe(true);
  });

  it('knows its own versions from those of a model with a longer name', () => {
    const isOwn = (version: string): boolean =>
      predictorVersionPrefixes().some((prefix) => version.startsWith(prefix));
    expect(isOwn(predictorVersion('plain'))).toBe(true);
    expect(isOwn(predictorVersion('learning'))).toBe(true);
    expect(isOwn('claude-sonnet-5-6-low-v1')).toBe(true);
    expect(isOwn('claude-sonnet-5-6-1-low-v1')).toBe(false);
  });
});
