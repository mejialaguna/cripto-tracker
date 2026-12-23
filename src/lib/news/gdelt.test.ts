/**
 * @jest-environment node
 */
import { gzipSync } from 'node:zlib';

import { fileTimes, readStories } from './gdelt';

describe('fileTimes', () => {
  it('lists the first minutes of each quarter, within the limits', () => {
    const times = fileTimes(
      new Date('2026-12-22T11:47:30Z'),
      new Date('2026-12-22T12:01:10Z'),
    );
    expect(times.map((time) => time.toISOString().slice(11, 16))).toEqual([
      '11:48',
      '11:49',
      '12:00',
      '12:01',
    ]);
  });
});

describe('readStories', () => {
  const time = new Date('2026-12-22T12:01:00Z');
  const story = JSON.stringify({
    date: '2026-12-22T12:00:00Z',
    url: 'https://example.com/a',
    domain: 'example.com',
    title: 'Bitcoin falls',
    lang: 'en',
  });
  const fetchMock = jest.spyOn(globalThis, 'fetch');

  afterAll(() => {
    fetchMock.mockRestore();
  });

  it('reads files, skips minutes without one, and counts failures', async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(new Uint8Array(gzipSync(`${story}\n{broken\n`))),
      )
      .mockResolvedValueOnce(new Response('', { status: 404 }))
      .mockResolvedValueOnce(new Response('', { status: 500 }))
      .mockResolvedValueOnce(new Response('not a gzip file'))
      .mockRejectedValueOnce(new Error('network down'));

    const result = await readStories(Array(5).fill(time));
    expect(result).toMatchObject({ files: 1, failed: 3 });
    expect(result.stories.map(({ title }) => title)).toEqual(['Bitcoin falls']);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'https://data.gdeltproject.org/gdeltv3/gal/20261222120100.gal.json.gz',
    );
  });
});
