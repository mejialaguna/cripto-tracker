import {
  and,
  cosineDistance,
  desc,
  eq,
  gte,
  isNull,
  lt,
  lte,
  sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { db } from '@/lib/db/client';
import { newsStories } from '@/lib/db/schema';

import type { NewsStory } from './story';
import type { StoryWithNeighbours } from './top-stories';
import type { SQL } from 'drizzle-orm';

/** Database side of the news. */

const ROWS_PER_INSERT = 500;

/**
 * Stories further than this from a question are about something else. In a test
 * with real stories (2026-12-23), matches were at 0.34 to 0.65 and an unrelated
 * question at 0.75 or more. It belongs to the embedding model: measure it again
 * after changing that.
 */
const MAX_DISTANCE = 0.7;

/**
 * Added to the distance of a story as old as the search goes back; a newer one
 * gets its share. Matches for one coin are often only 0.1 apart, so without this
 * "the latest news" got day-old stories. In a test with 11 searches over real
 * stories (2026-12-23), 0.1 still missed the last hours, and the same penalty per
 * day for every search pushed good older matches out of a 7-day one.
 */
const AGE_PENALTY = 0.2;

/**
 * Two stories closer than this are about the same thing. In a test with 4 real
 * days (2026-12-23), 0.2 split one event over two subjects and 0.3 put different
 * events together. Like the limits above, it belongs to the embedding model.
 */
const SAME_SUBJECT_DISTANCE = 0.25;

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
 * The stories closest in meaning to an embedded question, best first, where a
 * newer story wins from a slightly closer one. A story without an embedding has
 * no distance, so it is left out.
 */
export function closestStories(
  embedding: number[],
  since: Date,
  limit: number,
): Promise<NewsStory[]> {
  const distance = cosineDistance(newsStories.embedding, embedding);
  const age = sql`extract(epoch from now() - ${newsStories.publishedAt})`;
  const oldest = sql`extract(epoch from now() - ${since.toISOString()}::timestamptz)`;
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
    .orderBy(sql`(${distance}) + ${AGE_PENALTY} * ${age} / ${oldest}`)
    .limit(limit);
}

/**
 * The stories published from `since` until `until`, each with the ones about the
 * same thing. It compares every pair, which is fine for a day of stories.
 */
export function storiesWithNeighbours(
  since: Date,
  until: Date,
): Promise<StoryWithNeighbours[]> {
  const other = alias(newsStories, 'other');
  const inPeriod = (
    table: typeof newsStories | typeof other,
  ): SQL | undefined =>
    and(gte(table.publishedAt, since), lte(table.publishedAt, until));
  return db
    .select({
      id: newsStories.id,
      url: newsStories.url,
      title: newsStories.title,
      outlet: newsStories.outlet,
      summary: newsStories.summary,
      publishedAt: newsStories.publishedAt,
      neighbours: sql<
        StoryWithNeighbours['neighbours']
      >`json_agg(json_build_object('id', ${other.id}, 'outlet', ${other.outlet}, 'url', ${other.url}))`,
    })
    .from(newsStories)
    .innerJoin(
      other,
      and(
        inPeriod(other),
        sql`(${newsStories.embedding} <=> ${other.embedding}) < ${SAME_SUBJECT_DISTANCE}`,
      ),
    )
    .where(inPeriod(newsStories))
    .groupBy(newsStories.id);
}
