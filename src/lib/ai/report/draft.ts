import { amountsIn, numbersIn, unbackedAmounts } from '@/lib/ai/numbers';
import { readUsedStories } from '@/lib/news/used-stories';
import type { FoundStory } from '@/lib/news/used-stories';

import type { ReportFacts } from './facts';

/** Reads and checks what the model wrote, before anyone else sees it. Pure. */

const MAX_HEADLINE_CHARS = 120;
const MIN_PARAGRAPHS = 2;
const MAX_PARAGRAPHS = 6;

const WEB_ADDRESS = /https?:\/\/|\bwww\./i;

const MARKDOWN = /\*\*|^#+ |^\s*(?:[-*•]|\d+[.)]) |^\s*\|.*\||```/m;

export type ReportText = { headline: string; paragraphs: string[] };

/** Paragraphs are separated by blank lines, in a draft and in the database. */
export function paragraphsOf(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== '');
}

/** The first paragraph is the headline. Take the line with story ids off first. */
export function parseDraft(draft: string): ReportText {
  const [headline = '', ...paragraphs] = paragraphsOf(draft);
  return { headline, paragraphs };
}

/** Percents are compared with percents and dollars with dollars. */
function unbackedClaims(draft: string, facts: ReportFacts): string[] {
  const fields = facts.coins.flatMap((coin) => Object.entries(coin));
  const percents = [
    ...fields.filter(([name]) => name.endsWith('Pct')),
    ...facts.experiment.perCoin.flatMap(({ models }) =>
      models.map(({ accuracyPct }) => accuracyPct),
    ),
  ];
  const dollars = fields.filter(
    ([name]) => !name.endsWith('Pct') && name !== 'rsi14',
  );
  const claims = amountsIn(draft);
  return [
    ...unbackedAmounts(
      claims.filter(({ unit }) => unit === '%'),
      numbersIn(percents),
    ),
    ...unbackedAmounts(
      claims.filter(({ unit }) => unit === '$'),
      numbersIn(dollars),
    ),
    // A whole number without a unit is usually a count, like "30 days", but
    // "902 million" is an amount.
    ...unbackedAmounts(
      claims.filter(
        ({ text, unit }) => unit === null && /\.|\p{L}/u.test(text),
      ),
      numbersIn(facts),
    ),
  ];
}

const outletsOf = (stories: readonly FoundStory[]): string[] => [
  ...new Set(stories.map(({ outlet }) => outlet)),
];

const idsOf = (stories: readonly FoundStory[]): string =>
  stories.map(({ id }) => id).join(', ');

/** Finds an outlet's name as whole words: "mint" is not in "minting". */
function nameOf(outlet: string, flags: string): RegExp {
  const literal = outlet.replaceAll(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  return new RegExp(`(?<![\\p{L}\\p{N}])${literal}(?![\\p{L}\\p{N}])`, flags);
}

/**
 * Whether a text uses an outlet as its source, such as "Finance reports" or
 * "according to Finance". The name alone can be an ordinary word.
 */
function isQuoted(outlet: string, text: string): boolean {
  const name = nameOf(outlet, 'u').source;
  return new RegExp(
    `${name}\\s+(?:also\\s+)?(?:reports?|reported|says?|said|writes?|wrote|notes?|noted)\\b|\\b(?:[Aa]ccording to|[Cc]iting|[Rr]eported by)\\s+(?:the\\s+)?${name}`,
    'u',
  ).test(text);
}

/**
 * What is wrong with a draft, worded so the model can fix it. Empty means it may
 * be published. Every dollar amount, percent and decimal must be one of the
 * facts, and of the same kind. That catches most numbers the model invented or
 * calculated. It can't tell whether a right number is used for the wrong coin, or
 * whether a wrong one happens to equal another fact of its kind. A number from a
 * news story is not a fact, so it is rejected too, unless it is a plain count.
 *
 * `withNews` is false when the model was asked to leave the news out. It needs no
 * line with story ids then, but still can't mention a story without one.
 */
export function draftProblems(
  draft: string,
  facts: ReportFacts,
  stories: readonly FoundStory[] = [],
  withNews = stories.length > 0,
): string[] {
  const { text, used } = readUsedStories(draft, stories);
  const { headline, paragraphs } = parseDraft(text);
  const problems: string[] = [];

  if (headline.includes('\n') || headline.length > MAX_HEADLINE_CHARS) {
    problems.push(
      `The first line must be a headline of at most ${MAX_HEADLINE_CHARS} characters, with a blank line after it.`,
    );
  }
  if (
    paragraphs.length < MIN_PARAGRAPHS ||
    paragraphs.length > MAX_PARAGRAPHS
  ) {
    problems.push(
      `After the headline there must be ${MIN_PARAGRAPHS} to ${MAX_PARAGRAPHS} paragraphs, separated by blank lines.`,
    );
  }
  if (MARKDOWN.test(text)) {
    problems.push('It must be plain text, without Markdown or lists.');
  }

  if (withNews && used === null) {
    problems.push(
      'The last line must list the ids of the stories used, such as "Used stories: 1, 3", or "Used stories: none".',
    );
  }
  const listed = outletsOf(used ?? []);
  // The model reads these messages. An outlet's name was written by a stranger, so
  // they give the story's id instead.
  const unnamed = (used ?? []).filter(
    ({ outlet }) => !nameOf(outlet, 'iu').test(text),
  );
  if (unnamed.length > 0) {
    problems.push(
      `The "Used stories" line has these stories, but the text does not name their outlets: ${idsOf(unnamed)}.`,
    );
  }

  // The text has to name these, and a name can hold a number or a web address.
  const rest = listed
    .toSorted((a, b) => b.length - a.length)
    .reduce(
      (left, outlet) => left.replaceAll(nameOf(outlet, 'giu'), ' '),
      text,
    );
  // Without its link and the credit to GDELT, a story must not be mentioned.
  // A name alone is enough while a rejection only costs the news. It must not cost
  // the last draft, and a report always names the coins.
  const coinNames = facts.coins.flatMap(({ name, symbol }) => [name, symbol]);
  const unlisted = stories.filter(
    ({ outlet }) =>
      !listed.includes(outlet) &&
      (withNews && !coinNames.includes(outlet)
        ? nameOf(outlet, 'u').test(rest)
        : isQuoted(outlet, rest)),
  );
  if (unlisted.length > 0) {
    problems.push(
      withNews
        ? `The text names the outlets of these stories, but they are not in the "Used stories" line: ${idsOf(unlisted)}.`
        : `The report must have no news, but it names the outlets of these stories: ${idsOf(unlisted)}.`,
    );
  }
  if (WEB_ADDRESS.test(rest)) {
    problems.push('It must not contain web addresses.');
  }

  const unbacked = unbackedClaims(rest, facts);
  if (unbacked.length > 0) {
    problems.push(`These numbers are not in the data: ${unbacked.join(', ')}.`);
  }
  return problems;
}
