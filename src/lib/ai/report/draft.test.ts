import { draftProblems, parseDraft } from './draft';
import {
  GOOD_DRAFT,
  GOOD_NEWS_DRAFT,
  REPORT_FACTS,
  REPORT_STORIES,
} from './fixtures';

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

describe('draftProblems with news', () => {
  const problems = (draft: string): string[] =>
    draftProblems(draft, REPORT_FACTS, REPORT_STORIES);

  it('accepts a named story, and a report that leaves the news out', () => {
    expect(problems(GOOD_NEWS_DRAFT)).toEqual([]);
    expect(problems(`${GOOD_DRAFT}\n\nUsed stories: none`)).toEqual([]);
  });

  it('wants the line with the stories used', () => {
    expect(problems(GOOD_DRAFT).join(' ')).toContain('Used stories');
  });

  it('wants the outlet of each story it links', () => {
    expect(problems(GOOD_NEWS_DRAFT.replace(/1$/, '1, 2'))).toEqual([
      expect.stringContaining('does not name their outlets: 2.'),
    ]);
  });

  it('rejects a number that only a story has', () => {
    expect(
      problems(GOOD_NEWS_DRAFT.replace('investors', 'a net $902 million')),
    ).toEqual(['These numbers are not in the data: $902 million.']);
  });

  it.each(['902 million', '902bn', '902-million-dollar', '9-percent'])(
    'rejects an amount from a story written as %s',
    (amount) => {
      expect(
        problems(GOOD_NEWS_DRAFT.replace('investors', `a ${amount} group`)),
      ).toEqual([`These numbers are not in the data: ${amount}.`]);
    },
  );

  it('rejects an outlet whose story is not listed', () => {
    expect(problems(GOOD_NEWS_DRAFT.replace(/1$/, 'none'))).toEqual([
      expect.stringContaining('not in the "Used stories" line: 1.'),
    ]);
    expect(
      draftProblems(
        GOOD_NEWS_DRAFT.replace('Used stories: 1', ''),
        REPORT_FACTS,
        REPORT_STORIES,
        false,
      ),
    ).toEqual([expect.stringContaining('no news')]);
  });

  it.each(['News 104.5 WOKV', 'www.coinsite.example', '24/7 Wall St.', 'mint'])(
    'lets a draft name the outlet %s',
    (outlet) => {
      const stories = REPORT_STORIES.map((story) =>
        story.id === 1 ? { ...story, outlet } : story,
      );
      const check = (draft: string): string[] =>
        draftProblems(draft, REPORT_FACTS, stories);
      const draft = GOOD_NEWS_DRAFT.replace('Example Times', outlet);

      expect(check(draft)).toEqual([]);
      expect(check(draft.replace('funds.', 'funds, 41.7 in all.'))).toEqual([
        'These numbers are not in the data: 41.7.',
      ]);
    },
  );

  it('does not take an ordinary word for an outlet', () => {
    const stories = REPORT_STORIES.map((story) =>
      story.id === 2 ? { ...story, outlet: 'mint' } : story,
    );
    const check = (words: string): string[] =>
      draftProblems(
        GOOD_NEWS_DRAFT.replace('leaving', words),
        REPORT_FACTS,
        stories,
      );
    expect(check('minting coins and leaving')).toEqual([]);
    expect(check('at the U.S. Mint and leaving')).toEqual([]);
    expect(check('leaving, as mint reports,')).toHaveLength(1);
  });

  it.each(['Bitcoin', 'BTC'])(
    'accepts a report on the coin when an outlet is called %s',
    (outlet) => {
      const stories = REPORT_STORIES.map((story) =>
        story.id === 1 ? { ...story, outlet } : story,
      );
      const draft = GOOD_DRAFT.replace('Its 30-day', 'The BTC 30-day');
      expect(
        draftProblems(`${draft}\n\nUsed stories: none`, REPORT_FACTS, stories),
      ).toEqual([]);
      expect(draftProblems(draft, REPORT_FACTS, stories, false)).toEqual([]);
      expect(
        draftProblems(
          `${draft} ${outlet} reports a fall.`,
          REPORT_FACTS,
          stories,
          false,
        ),
      ).toHaveLength(1);
    },
  );

  it('rejects an ordinary word in the last draft only when it is the source', () => {
    const stories = REPORT_STORIES.map((story) =>
      story.id === 1 ? { ...story, outlet: 'Finance' } : story,
    );
    const check = (sentence: string): string[] =>
      draftProblems(`${GOOD_DRAFT} ${sentence}`, REPORT_FACTS, stories, false);
    expect(check('Finance can be hard.')).toEqual([]);
    expect(check('Funds are shrinking, according to Finance.')).toHaveLength(1);
  });

  it('does not mistake a longer outlet name for a shorter one', () => {
    const [first, second] = REPORT_STORIES;
    if (first === undefined || second === undefined) {
      throw new Error('Two stories are needed');
    }
    const stories = [
      { ...first, outlet: 'Example Times UK' },
      { ...second, outlet: 'Example Times' },
    ];
    const draft = GOOD_NEWS_DRAFT.replace('Example Times', 'Example Times UK');
    expect(draftProblems(draft, REPORT_FACTS, stories)).toEqual([]);
  });

  it('rejects a web address', () => {
    expect(
      problems(GOOD_NEWS_DRAFT.replace('funds.', 'funds: www.scam.example.')),
    ).toEqual(['It must not contain web addresses.']);
  });
});
