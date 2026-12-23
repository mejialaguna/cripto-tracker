import { storiesWithNeighbours } from './store';
import { withoutRepeats } from './story';

import type { NewsStory } from './story';
import type { FoundStory } from './used-stories';

/**
 * The news of a day for the daily report: what the most outlets wrote about. It
 * compares embeddings that are already stored, so it costs nothing.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

const MAX_STORIES = 5;

/**
 * One outlet can publish many small stories; news is what several write about.
 * A site can use several names, and an outlet several sites, so both must differ.
 */
const MIN_OUTLETS = 3;

export type StoryWithNeighbours = NewsStory & {
  id: number;
  /** Stories about the same thing, itself included. */
  neighbours: { id: number; outlet: string; url: string }[];
};

function outletCount({ neighbours }: StoryWithNeighbours): number {
  const names = new Set(neighbours.map(({ outlet }) => outlet));
  const sites = new Set(
    neighbours.map(({ url }) => new URL(url).hostname.replace(/^www\./, '')),
  );
  return Math.min(names.size, sites.size);
}

/**
 * The story with the most outlets around it stands for its subject, and its
 * neighbours are left out. Then the same again with the rest.
 */
export function pickTopStories(
  stories: readonly StoryWithNeighbours[],
): FoundStory[] {
  const ranked = stories
    .map((story) => ({
      story,
      outlets: outletCount(story),
    }))
    .filter(({ outlets }) => outlets >= MIN_OUTLETS)
    .sort(
      (a, b) =>
        b.outlets - a.outlets ||
        b.story.publishedAt.getTime() - a.story.publishedAt.getTime(),
    );

  const covered = new Set<number>();
  const picked: NewsStory[] = [];
  for (const { story } of ranked) {
    const { id, neighbours, ...rest } = story;
    if (covered.has(id)) {
      continue;
    }
    neighbours.forEach((neighbour) => covered.add(neighbour.id));
    picked.push(rest);
  }
  // Short ids, as in the chat: a database id means nothing to the model.
  return withoutRepeats(picked)
    .slice(0, MAX_STORIES)
    .map((story, index) => ({ ...story, id: index + 1 }));
}

/** The biggest stories of the 24 hours before `now`; none on a quiet day. */
export async function getTopStories(now: Date): Promise<FoundStory[]> {
  const since = new Date(now.getTime() - DAY_MS);
  return pickTopStories(await storiesWithNeighbours(since, now));
}
