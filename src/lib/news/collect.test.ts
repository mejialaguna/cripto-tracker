/**
 * @jest-environment node
 */
import { setTimeout } from 'node:timers/promises';

import { DailyBudgetReachedError } from '@/lib/ai/budget';
import { embed, EmbeddingLimitError } from '@/lib/ai/embeddings';

import { collectNews } from './collect';
import { readStories } from './gdelt';
import * as store from './store';

import type { NewsStory } from './story';

jest.mock('@/lib/ai/embeddings', (): unknown => ({
  ...jest.requireActual<object>('@/lib/ai/embeddings'),
  embed: jest.fn(),
}));
jest.mock('./store');
jest.mock('./gdelt', (): unknown => ({
  ...jest.requireActual<object>('./gdelt'),
  readStories: jest.fn(),
}));

jest.mock('node:timers/promises', () => ({ setTimeout: jest.fn() }));

const mocked = jest.mocked(store);
const now = new Date('2026-12-22T12:20:00Z');
const waiting = (id: number) => ({ id, title: `Story ${id}`, summary: null });

beforeEach(() => {
  jest.resetAllMocks();
  jest
    .mocked(readStories)
    .mockResolvedValue({ stories: [], files: 8, failed: 1 });
  mocked.saveStories.mockResolvedValue(2);
  mocked.storiesWithoutEmbedding.mockResolvedValue([]);
});

describe('collectNews', () => {
  it('embeds what is waiting, and saves each embedding with its story', async () => {
    mocked.storiesWithoutEmbedding.mockResolvedValueOnce([
      waiting(4),
      waiting(9),
    ]);
    jest.mocked(embed).mockResolvedValue([[0.4], [0.9]]);

    await expect(collectNews(now, 3, 5)).resolves.toEqual({
      files: 8,
      failedFiles: 1,
      added: 2,
      embedded: 2,
      status: 'ok',
    });
    expect(mocked.saveEmbeddings).toHaveBeenCalledWith([
      { id: 4, embedding: [0.4] },
      { id: 9, embedding: [0.9] },
    ]);
    expect(mocked.deleteStoriesBefore).toHaveBeenCalledWith(
      new Date('2026-09-23T12:20:00Z'),
    );
  });

  it('reads the last hours and saves each title once', async () => {
    const story: NewsStory = {
      url: 'https://news.example/a',
      title: 'Bitcoin falls',
      outlet: 'Example Times',
      summary: null,
      publishedAt: now,
    };
    const copy = { ...story, url: 'https://other.example/a' };
    jest
      .mocked(readStories)
      .mockResolvedValue({ stories: [story, copy], files: 1, failed: 0 });

    await collectNews(now, 3, 1);
    const [times = []] = jest.mocked(readStories).mock.calls[0] ?? [];
    expect(times[0]).toEqual(new Date('2026-12-22T09:30:00Z'));
    expect(times.at(-1)).toEqual(new Date('2026-12-22T12:19:00Z'));
    expect(mocked.saveStories).toHaveBeenCalledWith([story]);
  });

  it('stops at the request limit, and pauses only between requests', async () => {
    mocked.storiesWithoutEmbedding.mockResolvedValue([waiting(1)]);
    jest.mocked(embed).mockResolvedValue([[1]]);

    await collectNews(now, 3, 2);
    expect(embed).toHaveBeenCalledTimes(2);
    expect(setTimeout).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['budget_reached', new DailyBudgetReachedError()],
    ['limit_reached', new EmbeddingLimitError()],
  ])('keeps the stories and answers %s', async (status, error) => {
    mocked.storiesWithoutEmbedding.mockResolvedValue([waiting(1)]);
    jest.mocked(embed).mockRejectedValue(error);

    await expect(collectNews(now, 3, 5)).resolves.toMatchObject({
      added: 2,
      embedded: 0,
      status,
    });
  });

  it('fails when there is no file at all, so the scheduler reports it', async () => {
    jest
      .mocked(readStories)
      .mockResolvedValue({ stories: [], files: 0, failed: 0 });

    await expect(collectNews(now, 3, 5)).rejects.toThrow('no readable files');
    expect(mocked.saveStories).not.toHaveBeenCalled();
  });
});
