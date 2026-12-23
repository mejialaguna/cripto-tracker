import { NEWS_SEARCHES_PER_MINUTE } from '@/lib/ai/chat/contract';
import { embed, EmbeddingLimitError } from '@/lib/ai/embeddings';
import { countNewsSearch } from '@/lib/ai/ledger';

import { closestStories } from './store';
import { withoutRepeats } from './story';

import type { NewsStory } from './story';

const DAY_MS = 24 * 60 * 60 * 1000;

const MAX_STORIES = 6;

/** Room for the same story on several sites. */
const CANDIDATES = MAX_STORIES * 3;

/** Finds stories about something, from the last `days` days. */
export type FindStories = (query: string, days: number) => Promise<NewsStory[]>;

/**
 * The best matches, newest first. Throws `EmbeddingLimitError` when the site has
 * used up its searches for this minute, before anything is sent or paid.
 */
export const findStories: FindStories = async (query, days) => {
  if (!(await countNewsSearch(new Date(), NEWS_SEARCHES_PER_MINUTE))) {
    throw new EmbeddingLimitError();
  }
  const [embedding] = await embed([query], 'query', 'news-search');
  if (embedding === undefined) {
    return [];
  }
  const since = new Date(Date.now() - days * DAY_MS);
  const found = await closestStories(embedding, since, CANDIDATES);
  return withoutRepeats(found)
    .slice(0, MAX_STORIES)
    .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());
};
