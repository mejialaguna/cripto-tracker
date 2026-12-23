import { linksTo, readUsedStories } from './used-stories';

import type { FoundStory } from './used-stories';

const story = (id: number, title: string): FoundStory => ({
  id,
  url: `https://news.example/${title}`,
  title,
  outlet: 'Example Times',
  summary: null,
  publishedAt: new Date('2026-12-22T10:00:00Z'),
});
const found = [story(1, 'a'), story(2, 'b')];

describe('readUsedStories', () => {
  it('finds only the story used, even with two from one outlet', () => {
    const { text, used } = readUsedStories(
      'Example Times reports a fall.\n\nUsed stories: 2',
      found,
    );
    expect(text).toBe('Example Times reports a fall.');
    expect(linksTo(used ?? [])).toEqual([
      { label: 'Example Times: b', href: 'https://news.example/b' },
    ]);
  });

  it('finds nothing for "none" or an unknown id', () => {
    for (const ending of ['\nUsed stories: none', '\nUsed stories: 7']) {
      expect(readUsedStories(`I found no news.${ending}`, found)).toEqual({
        text: 'I found no news.',
        used: [],
      });
    }
  });

  it('tells a missing line from an empty one', () => {
    expect(readUsedStories('I found no news.', found).used).toBeNull();
  });

  it('takes the line off however it is written, and finds a story once', () => {
    const { text, used } = readUsedStories(
      'It fell.\n**Used stories: 1, 2 and 1**',
      [...found, ...found],
    );
    expect(text).toBe('It fell.');
    expect(used).toHaveLength(2);
  });
});
