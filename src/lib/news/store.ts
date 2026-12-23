import { and, cosineDistance, desc, eq, gte, isNull, lt } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { newsStories } from '@/lib/db/schema';

import type { NewsStory } from './story';

/** Database side of the news. */

const ROWS_PER_INSERT = 500;

/**
 * Stories further than this from a question are about something else. In a test
 * with real stories (2026-12-23), matches were at 0.34 to 0.65 and an unrelated
 * question at 0.75 or more. It belongs to the embedding model: measure it again
 * after changing that.
 */
const MAX_DISTANCE = 0.7;

/** Save stories we don't have yet and return how many were new. */
export async function saveStories(
  stories: readonly NewsStory[],
): Promise<number> {
  let added = 0;
  for (let at = 0; at < stories.length; at += ROWS_PER_INSERT) {
    const rows = await db
      .insert(newsStories)
      .values(stories.slice(at, at + ROWS_PER_INSERT))
      .onConflictDoNothing({ target: newsStories.url })
      .returning({ id: newsStories.id });
    added += rows.length;
  }
  return added;
}

export type StoryToEmbed = Pick<NewsStory, 'title' | 'summary'> & {
  id: number;
};

/** Stories that can't be found yet, newest first. */
export function storiesWithoutEmbedding(
  limit: number,
): Promise<StoryToEmbed[]> {
  return db
    .select({
      id: newsStories.id,
      title: newsStories.title,
      summary: newsStories.summary,
    })
    .from(newsStories)
    .where(isNull(newsStories.embedding))
    .orderBy(desc(newsStories.publishedAt))
    .limit(limit);
}

export async function saveEmbeddings(
  rows: readonly { id: number; embedding: number[] }[],
): Promise<void> {
  const [first, ...rest] = rows.map(({ id, embedding }) =>
    db.update(newsStories).set({ embedding }).where(eq(newsStories.id, id)),
  );
  if (first !== undefined) {
    await db.batch([first, ...rest]);
  }
}

export async function deleteStoriesBefore(time: Date): Promise<void> {
  await db.delete(newsStories).where(lt(newsStories.publishedAt, time));
}

/**
 * The stories closest in meaning to an embedded question, best first. A story
 * without an embedding has no distance, so it is left out.
 */
export function closestStories(
  embedding: number[],
  since: Date,
  limit: number,
): Promise<NewsStory[]> {
  const distance = cosineDistance(newsStories.embedding, embedding);
  return db
    .select({
      url: newsStories.url,
      title: newsStories.title,
      outlet: newsStories.outlet,
      summary: newsStories.summary,
      publishedAt: newsStories.publishedAt,
    })
    .from(newsStories)
    .where(and(gte(newsStories.publishedAt, since), lt(distance, MAX_DISTANCE)))
    .orderBy(distance)
    .limit(limit);
}
