import { amountsIn, numbersIn, unbackedAmounts } from '@/lib/ai/numbers';

import type { ReportFacts } from './facts';

/** Reads and checks what the model wrote, before anyone else sees it. Pure. */

const MAX_HEADLINE_CHARS = 120;
const MIN_PARAGRAPHS = 2;
const MAX_PARAGRAPHS = 6;

const MARKDOWN = /\*\*|^#+ |^\s*(?:[-*•]|\d+[.)]) |^\s*\|.*\||```/m;

export type ReportText = { headline: string; paragraphs: string[] };

/** Paragraphs are separated by blank lines, in a draft and in the database. */
export function paragraphsOf(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== '');
}

/** The first paragraph is the headline. */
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
    // A whole number without a unit is usually a count, like "30 days".
    ...unbackedAmounts(
      claims.filter(({ text, unit }) => unit === null && text.includes('.')),
      numbersIn(facts),
    ),
  ];
}

/**
 * What is wrong with a draft, worded so the model can fix it. Empty means it may
 * be published. Every dollar amount, percent and decimal must be one of the
 * facts, and of the same kind. That catches most numbers the model invented or
 * calculated. It can't tell whether a right number is used for the wrong coin, or
 * whether a wrong one happens to equal another fact of its kind.
 */
export function draftProblems(draft: string, facts: ReportFacts): string[] {
  const { headline, paragraphs } = parseDraft(draft);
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
  if (MARKDOWN.test(draft)) {
    problems.push('It must be plain text, without Markdown or lists.');
  }

  const unbacked = unbackedClaims(draft, facts);
  if (unbacked.length > 0) {
    problems.push(`These numbers are not in the data: ${unbacked.join(', ')}.`);
  }
  return problems;
}
