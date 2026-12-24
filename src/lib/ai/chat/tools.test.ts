/**
 * @jest-environment node
 */
import type { NewsStory } from '@/lib/news/story';

import {
  createSearchNews,
  forecastForModel,
  getForecast,
  snapshotForModel,
  sourcesOf,
} from './tools';

import type { NewsArtifact } from './tools';

describe('sourcesOf', () => {
  it('links each page once', () => {
    expect(
      sourcesOf([
        { name: 'get_coin_analysis', args: { symbol: 'BTC' } },
        { name: 'get_forecast', args: { symbol: 'BTC' } },
        { name: 'get_prediction_scoreboard', args: {} },
        { name: 'get_coin_analysis', args: { symbol: 'ETH' } },
      ]),
    ).toEqual([
      { label: 'BTC data', href: '/coin/BTC' },
      { label: 'Prediction scoreboard', href: '/predictions' },
      { label: 'ETH data', href: '/coin/ETH' },
    ]);
  });

  it('ignores a coin the model made up', () => {
    expect(
      sourcesOf([{ name: 'get_coin_analysis', args: { symbol: '../DOGE' } }]),
    ).toEqual([]);
  });
});

describe('news stories', () => {
  const story = (title: string): NewsStory => ({
    url: `https://news.example/${title}`,
    title,
    outlet: 'Example Times',
    summary: null,
    publishedAt: new Date('2026-12-22T10:00:00Z'),
  });

  it('keeps the id of a story over several searches', async () => {
    const results: Record<string, NewsStory[]> = {
      one: [story('a'), story('b')],
      two: [story('c'), story('a')],
    };
    const search = createSearchNews((query) =>
      Promise.resolve(results[query] ?? []),
    );
    const idsFor = async (query: string): Promise<number[]> => {
      const message: unknown = await search.invoke({
        type: 'tool_call',
        id: query,
        name: search.name,
        args: { query, days: 7 },
      });
      const { artifact } = message as { artifact: NewsArtifact };
      return artifact.stories.map(({ id }) => id);
    };
    await expect(idsFor('one')).resolves.toEqual([1, 2]);
    await expect(idsFor('two')).resolves.toEqual([3, 1]);
  });
});

describe('getForecast', () => {
  it('accepts coins with predictions but not the stablecoin', () => {
    expect(getForecast.schema.safeParse({ symbol: 'BTC' }).success).toBe(true);
    expect(getForecast.schema.safeParse({ symbol: 'USDT' }).success).toBe(
      false,
    );
  });
});

describe('what the model reads', () => {
  it('names both ends of the guessed hour, over midnight too', () => {
    const data = forecastForModel(
      {
        asOf: new Date('2026-12-23T23:00:00Z'),
        targetHour: new Date('2026-12-24T00:00:00Z'),
        basePrice: 1545.64,
        direction: 'up',
        probabilities: { up: 0.4, flat: 0.3, down: 0.3 },
        confidencePct: 40,
        targetPrice: 1546.2,
        targetLow: 1540,
        targetHigh: 1551.28,
      },
      new Date('2026-12-23T23:40:00Z'),
    );
    expect(data).toMatchObject({
      startTime: 'Dec 23, 23:00 UTC',
      startPrice: '$1,545.64',
      endTime: 'Dec 24, 00:00 UTC',
      guessedEndPrice: '$1,546.20',
    });
    expect(data).not.toHaveProperty('targetHour');
    expect(data).not.toHaveProperty('dataAge');
  });

  it('gives the age of an old forecast', () => {
    expect(
      forecastForModel(
        {
          asOf: new Date('2026-12-23T23:00:00Z'),
          targetHour: new Date('2026-12-24T00:00:00Z'),
          basePrice: 1545.64,
          direction: 'up',
          probabilities: { up: 0.4, flat: 0.3, down: 0.3 },
          confidencePct: 40,
          targetPrice: 1546.2,
          targetLow: 1540,
          targetHigh: 1551.28,
        },
        new Date('2026-12-24T04:30:00Z'),
      ),
    ).toMatchObject({ dataAge: 'more than 5 hours old' });
  });

  it('writes dollars like the pages and keeps missing values null', () => {
    expect(
      snapshotForModel(
        {
          coin: {
            assetId: 2,
            coingeckoId: 'ethereum',
            symbol: 'ETH',
            name: 'Ethereum',
          },
          asOf: new Date('2026-12-24T00:00:00Z'),
          price: 1523.88,
          change24hPct: -1.4,
          change7dPct: null,
          change30dPct: null,
          marketCap: 186_415_663_015,
          volume24h: null,
          ma50: 1674.635,
          ma200: null,
          regime: 'insufficient_history',
          high30d: 1739.5386,
          low30d: 0.70823,
          rangePos30dPct: 53,
          high90d: null,
          low90d: null,
          rangePos90dPct: null,
          ath: null,
          drawdownFromAthPct: null,
          rsi14: 48,
          volatility30dPct: null,
          volumeTrendPct: null,
          dailyCandles: 184,
          levels: [{ price: 2680.353, touches: 6 }],
        },
        new Date('2026-12-24T05:30:00Z'),
      ),
    ).toMatchObject({
      dataAge: 'more than 5 hours old',
      price: '$1,523.88',
      change24hPct: -1.4,
      marketCap: '$186.4B',
      volume24h: null,
      ma200: null,
      high30d: '$1,739.54',
      low30d: '$0.7082',
      ath: null,
      levels: [{ price: '$2,680.35', touches: 6 }],
    });
  });
});
