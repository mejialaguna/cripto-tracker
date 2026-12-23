/**
 * @jest-environment node
 */
import { embed, EmbeddingLimitError } from '@/lib/ai/embeddings';
import { countNewsSearch } from '@/lib/ai/ledger';

import { findStories } from './search';
import { closestStories } from './store';

import type { NewsStory } from './story';

jest.mock('@/lib/ai/ledger');
jest.mock('./store');
jest.mock('@/lib/ai/embeddings', (): unknown => ({
  ...jest.requireActual<object>('@/lib/ai/embeddings'),
  embed: jest.fn(),
}));

const story = (title: string, hour: number): NewsStory => ({
  url: `https://news.example/${title}`,
  title,
  outlet: 'Example Times',
  summary: null,
  publishedAt: new Date(Date.UTC(2026, 11, 22, hour)),
});

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(countNewsSearch).mockResolvedValue(true);
  jest.mocked(embed).mockResolvedValue([[1]]);
});

describe('findStories', () => {
  it('keeps the six best different stories, newest first', async () => {
    const best = [3, 9, 1, 5, 7, 2, 8].map((hour) => story(`S${hour}`, hour));
    jest.mocked(closestStories).mockResolvedValue([story('S3', 4), ...best]);

    jest.useFakeTimers({ now: new Date('2026-12-23T12:00:00Z') });
    const found = await findStories('Bitcoin', 7);
    jest.useRealTimers();
    expect(closestStories).toHaveBeenCalledWith(
      [1],
      new Date('2026-12-16T12:00:00Z'),
      18,
    );
    expect(found.map(({ title }) => title)).toEqual([
      'S9',
      'S7',
      'S5',
      'S3',
      'S2',
      'S1',
    ]);
  });

  it('sends nothing to Voyage once the minute is used up', async () => {
    jest.mocked(countNewsSearch).mockResolvedValue(false);

    await expect(findStories('Bitcoin', 7)).rejects.toBeInstanceOf(
      EmbeddingLimitError,
    );
    expect(countNewsSearch).toHaveBeenCalledWith(expect.any(Date), 3);
    expect(embed).not.toHaveBeenCalled();
  });
});
