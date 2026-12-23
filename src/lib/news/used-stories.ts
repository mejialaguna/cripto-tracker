import type { ChatSource } from '@/lib/ai/chat/contract';

import type { NewsStory } from './story';

/** How the chat and the daily report learn which stories a text is based on. Pure. */

/** `id` is how the model says which stories it used. */
export type FoundStory = NewsStory & { id: number };

const USED_STORIES_LINE = /^\W*used stories:(.*)$/gim;

/**
 * Take the "Used stories: 1, 3" line off a text and find those stories. The ids
 * come from the model, so only ids of stories it was given count. Without the
 * line `used` is null: guessing from the text linked stories that it did not use,
 * or that the model had left out on purpose.
 */
export function readUsedStories(
  text: string,
  stories: readonly FoundStory[],
): { text: string; used: FoundStory[] | null } {
  const lines = [...text.matchAll(USED_STORIES_LINE)];
  const ids = new Set(
    lines.flatMap(([, list = '']) => (list.match(/\d+/g) ?? []).map(Number)),
  );
  const byUrl = new Map(
    stories.filter(({ id }) => ids.has(id)).map((story) => [story.url, story]),
  );
  return {
    text: text.replaceAll(USED_STORIES_LINE, '').trim(),
    used: lines.length === 0 ? null : [...byUrl.values()],
  };
}

/** The links a visitor sees. They come from the database, never from the model. */
export function linksTo(stories: readonly FoundStory[]): ChatSource[] {
  return stories.map(({ url, title, outlet }) => ({
    label: `${outlet}: ${title}`,
    href: url,
  }));
}
