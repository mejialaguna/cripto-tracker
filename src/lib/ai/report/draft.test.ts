import { draftProblems, parseDraft } from './draft';
import { GOOD_DRAFT, REPORT_FACTS } from './fixtures';

function problemsWith(change: (draft: string) => string): string {
  return draftProblems(change(GOOD_DRAFT), REPORT_FACTS).join(' ');
}

describe('parseDraft', () => {
  it('splits the headline from the paragraphs', () => {
    const { headline, paragraphs } = parseDraft(`\n${GOOD_DRAFT}\n\n\n`);
    expect(headline).toBe('Bitcoin slips to $48,719 as trading cools');
    expect(paragraphs).toHaveLength(2);
  });
});

describe('draftProblems', () => {
  it('accepts a draft that only copies the data', () => {
    expect(draftProblems(GOOD_DRAFT, REPORT_FACTS)).toEqual([]);
  });

  it('names dollars, percents and decimals that are not in the data', () => {
    const draft = `${GOOD_DRAFT} It is $14,978 or 23.5% below that high, with an RSI of 41.7 over 14 days.`;
    expect(draftProblems(draft, REPORT_FACTS)).toEqual([
      'These numbers are not in the data: 23.5%, $14,978, 41.7.',
    ]);
  });

  it.each([
    // Near the RSI of 38.514, the 45 correct predictions, and 36% minus 28%.
    ['It is 39% below that high.', '39%'],
    ['The model was right 45% of the time.', '45%'],
    ['It fell $39.', '$39'],
    ['It leads by 8 percentage points.', '8 percentage points'],
  ])('compares numbers only with their own kind: %s', (sentence, claim) => {
    expect(draftProblems(`${GOOD_DRAFT} ${sentence}`, REPORT_FACTS)).toEqual([
      `These numbers are not in the data: ${claim}.`,
    ]);
  });

  it('rejects a headline that is missing or too long', () => {
    expect(problemsWith((draft) => draft.replace('\n\n', '\n'))).toContain(
      'headline',
    );
    expect(problemsWith((draft) => 'x'.repeat(90) + draft)).toContain(
      'headline',
    );
  });

  it('rejects too few or too many paragraphs', () => {
    expect(problemsWith((draft) => draft.split('\n')[0] ?? '')).toContain(
      'paragraphs',
    );
    expect(problemsWith((draft) => draft + '\n\nMore.'.repeat(5))).toContain(
      'paragraphs',
    );
  });

  it.each(['# Title', '**bold**', '- item', '1. item', '| a | b |', '```'])(
    'rejects Markdown: %s',
    (markdown) => {
      expect(problemsWith((draft) => `${draft}\n${markdown}`)).toContain(
        'Markdown',
      );
    },
  );
});
