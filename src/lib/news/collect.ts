import { setTimeout } from 'node:timers/promises';

import { DailyBudgetReachedError } from '@/lib/ai/budget';
import { embed, EmbeddingLimitError } from '@/lib/ai/embeddings';

import { fileTimes, readStories } from './gdelt';
import {
  deleteStoriesBefore,
  saveEmbeddings,
  saveStories,
  storiesWithoutEmbedding,
} from './store';
import { NEWS_DAYS, textToEmbed, withoutRepeats } from './story';

const HOUR_MS = 60 * 60 * 1000;

/**
 * Voyage allows 3 requests and 10,000 tokens a minute without a payment method.
 * A story is about 50 tokens, so this many take half of a minute's tokens.
 */
const STORIES_PER_REQUEST = 100;
const PAUSE_MS = 40_000;

export type NewsResult = {
  files: number;
  failedFiles: number;
  added: number;
  embedded: number;
  /** Unless `ok`, the stories are saved and a later run embeds the rest. */
  status: 'ok' | 'budget_reached' | 'limit_reached';
};

/**
 * Collect the stories GDELT found in the last `hours`, then embed what has no
 * embedding yet, at most `maxRequests` requests with a pause between them. Reading a few hours again each
 * time makes up for a missed run; stories we already have are skipped.
 */
export async function collectNews(
  now: Date,
  hours: number,
  maxRequests: number,
): Promise<NewsResult> {
  const from = new Date(now.getTime() - hours * HOUR_MS);
  const { stories, files, failed } = await readStories(fileTimes(from, now));
  if (files === 0) {
    throw new Error(`GDELT had no readable files (${failed} failed)`);
  }

  const added = await saveStories(withoutRepeats(stories));
  await deleteStoriesBefore(new Date(now.getTime() - NEWS_DAYS * 24 * HOUR_MS));

  const result = { files, failedFiles: failed, added, embedded: 0 };
  try {
    for (let request = 0; request < maxRequests; request += 1) {
      const waiting = await storiesWithoutEmbedding(STORIES_PER_REQUEST);
      if (waiting.length === 0) {
        break;
      }
      if (request > 0) {
        await setTimeout(PAUSE_MS);
      }
      const embeddings = await embed(
        waiting.map(textToEmbed),
        'document',
        'news-collect',
      );
      await saveEmbeddings(
        embeddings.flatMap((embedding, index) => {
          const story = waiting[index];
          return story === undefined ? [] : [{ id: story.id, embedding }];
        }),
      );
      result.embedded += waiting.length;
    }
  } catch (error) {
    if (error instanceof DailyBudgetReachedError) {
      return { ...result, status: 'budget_reached' };
    }
    if (error instanceof EmbeddingLimitError) {
      return { ...result, status: 'limit_reached' };
    }
    throw error;
  }
  return { ...result, status: 'ok' };
}
