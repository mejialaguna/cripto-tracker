/**
 * @jest-environment node
 */
import type { NewsStory } from '@/lib/news/story';

import { createSearchNews, getForecast, sourcesOf } from './tools';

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
