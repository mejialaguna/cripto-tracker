import { gunzipSync } from 'node:zlib';

import { parseStory } from './story';

import type { NewsStory } from './story';

/**
 * The GDELT Project's article lists: free files with every news page it found,
 * a few per quarter of an hour. Its terms allow any use with a citation and a
 * link (https://www.gdeltproject.org/about.html#termsofuse).
 */

const FILES_URL = 'https://data.gdeltproject.org/gdeltv3/gal';

const MINUTE_MS = 60 * 1000;
const QUARTER_MS = 15 * MINUTE_MS;

/** Files appear in the first minutes of each quarter; most minutes have none. */
const MINUTES_WITH_FILES = [0, 1, 2, 3, 4];

const PARALLEL_FILES = 6;
const REQUEST_TIMEOUT_MS = 10_000;

/** A real file unpacks to a few megabytes. */
const MAX_FILE_BYTES = 100_000_000;

/** The minutes that can have a file, from `from` up to and including `to`. */
export function fileTimes(from: Date, to: Date): Date[] {
  const times: Date[] = [];
  const firstQuarter = Math.floor(from.getTime() / QUARTER_MS) * QUARTER_MS;
  for (let at = firstQuarter; at <= to.getTime(); at += QUARTER_MS) {
    for (const minute of MINUTES_WITH_FILES) {
      const time = at + minute * MINUTE_MS;
      if (time >= from.getTime() && time <= to.getTime()) {
        times.push(new Date(time));
      }
    }
  }
  return times;
}

function fileUrl(time: Date): string {
  const stamp = time.toISOString().slice(0, 16).replaceAll(/\D/g, '');
  return `${FILES_URL}/${stamp}00.gal.json.gz`;
}

/** The crypto stories in one file, or null when there is no such file. */
async function readFile(time: Date): Promise<NewsStory[] | null> {
  const response = await fetch(fileUrl(time), {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`GDELT file request failed: ${response.status}`);
  }
  const text = gunzipSync(Buffer.from(await response.arrayBuffer()), {
    maxOutputLength: MAX_FILE_BYTES,
  }).toString('utf8');
  return text
    .split('\n')
    .map((line) => parseStory(line, time))
    .filter((story) => story !== null);
}

export type StoryFiles = {
  stories: NewsStory[];
  /** Files read. Zero over a few hours means the source is down or has moved. */
  files: number;
  /** Files that exist but could not be read. A later run reads them again. */
  failed: number;
};

/** Read the files of these minutes, a few at a time. */
export async function readStories(times: readonly Date[]): Promise<StoryFiles> {
  const result: StoryFiles = { stories: [], files: 0, failed: 0 };
  for (let at = 0; at < times.length; at += PARALLEL_FILES) {
    const outcomes = await Promise.allSettled(
      times.slice(at, at + PARALLEL_FILES).map(readFile),
    );
    for (const outcome of outcomes) {
      if (outcome.status === 'rejected') {
        result.failed += 1;
      } else if (outcome.value !== null) {
        result.files += 1;
        result.stories.push(...outcome.value);
      }
    }
  }
  return result;
}
