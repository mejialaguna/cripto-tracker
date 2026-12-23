/**
 * @jest-environment node
 */
import { storiesWithNeighbours } from './store';
import { getTopStories, pickTopStories } from './top-stories';

import type { StoryWithNeighbours } from './top-stories';

jest.mock('./store');

/** Stories of one subject: each is a neighbour of all of them. */
function subject(
  title: string,
  firstId: number,
  outlets: string[],
  siteOf = (outlet: string): string => `${outlet}.example`,
): StoryWithNeighbours[] {
  const neighbours = outlets.map((outlet, index) => ({
    id: firstId + index,
    outlet,
    url: `https://www.${siteOf(outlet)}/${firstId + index}`,
  }));
  return neighbours.map(({ id, outlet, url }) => ({
    id,
    outlet,
    url,
    title: `${title} ${id}`,
    summary: null,
    publishedAt: new Date(Date.UTC(2026, 11, 22, 0, id)),
    neighbours,
  }));
}

describe('pickTopStories', () => {
  it('gives one story per subject, the most covered first even when older, with short ids', () => {
    const picked = pickTopStories([
      ...subject('Small', 20, ['A', 'B', 'C']),
      ...subject('Big', 10, ['A', 'B', 'C', 'D']),
    ]);
    expect(picked.map(({ id, title }) => [id, title])).toEqual([
      [1, 'Big 13'],
      [2, 'Small 22'],
    ]);
    expect(picked[0]).not.toHaveProperty('neighbours');
  });

  it('counts outlets, not stories, and gives nothing on a quiet day', () => {
    expect(pickTopStories(subject('Spam', 1, ['A', 'A', 'A', 'B']))).toEqual(
      [],
    );
    expect(pickTopStories([])).toEqual([]);
  });

  it('counts one site with three names once, and one name on three sites', () => {
    const oneSite = subject('A', 1, ['A', 'B', 'C'], () => 'same.example');
    expect(pickTopStories(oneSite)).toEqual([]);

    let site = 0;
    const oneName = subject(
      'A',
      1,
      ['A', 'A', 'A'],
      () => `${(site += 1)}.example`,
    );
    expect(pickTopStories(oneName)).toEqual([]);
  });

  it('gives a title once, even for two subjects', () => {
    const sameTitle = [10, 20]
      .flatMap((id) => subject('S', id, ['A', 'B', 'C']))
      .map((story) => ({ ...story, title: 'Bitcoin today' }));
    expect(pickTopStories(sameTitle)).toHaveLength(1);
  });

  it('gives at most five', () => {
    const many = [10, 20, 30, 40, 50, 60].flatMap((id) =>
      subject(`S${id}`, id, ['A', 'B', 'C']),
    );
    expect(pickTopStories(many)).toHaveLength(5);
  });
});

describe('getTopStories', () => {
  it('looks at the 24 hours before the report', async () => {
    jest.mocked(storiesWithNeighbours).mockResolvedValue([]);
    await getTopStories(new Date('2026-12-23T00:05:00Z'));
    expect(storiesWithNeighbours).toHaveBeenCalledWith(
      new Date('2026-12-22T00:05:00Z'),
      new Date('2026-12-23T00:05:00Z'),
    );
  });
});
