import { parseStory, textToEmbed, withoutRepeats } from './story';

const seenAt = new Date('2026-12-22T12:31:00Z');

function line(changes: Record<string, unknown> = {}): string {
  return JSON.stringify({
    date: '2026-12-22T11:50:18.000Z',
    url: 'https://www.example.com/story',
    domain: 'example.com',
    outletName: 'Example Times',
    title: 'Bitcoin nears its worst quarter since 2022',
    desc: 'It is on track for a fall.',
    lang: 'en',
    ...changes,
  });
}

describe('parseStory', () => {
  it('reads a story', () => {
    expect(parseStory(line(), seenAt)).toEqual({
      url: 'https://www.example.com/story',
      title: 'Bitcoin nears its worst quarter since 2022',
      outlet: 'Example Times',
      summary: 'It is on track for a fall.',
      publishedAt: new Date('2026-12-22T11:50:18Z'),
    });
  });

  it.each([
    'Ether ETFs attract $119M',
    'ETH slides below $1,500',
    'Tether mints 1 billion USDT',
    'Why is XRP’s price still falling?',
    'Fake crypto platforms and how to spot them',
    'Circle Is Betting $300 Million That You’ll Trade Stocks Like Crypto',
  ])('keeps "%s"', (title) => {
    expect(parseStory(line({ title }), seenAt)).not.toBeNull();
  });

  it.each([
    'New chip passes post-quantum cryptography test',
    'Holiday CryptoProcessing for private jets',
    'The ripple effect of higher rates',
    'At the end of our tether',
    'Best Bitcoin casinos of 2026',
    '#Crypto',
    'ETH Zurich opens a new lab',
    'Something about eth in lower case',
    'Cryptocurrency Market News Archives',
    'Investinglive RSS Breaking cryptocurrency Feed',
    'Binance P2P Guide | Binance Code BTC9149, Up to 40% Off Spot Fees',
    'Every live crypto promo code checked',
  ])('drops "%s"', (title) => {
    expect(parseStory(line({ title }), seenAt)).toBeNull();
  });

  it('drops sites that forbid this use, however the link is written', () => {
    for (const url of [
      'https://cointelegraph.com/news/a',
      'https://WWW.CoinDesk.com/markets/a',
    ]) {
      expect(parseStory(line({ url }), seenAt)).toBeNull();
    }
    expect(
      parseStory(line({ url: 'https://notcoindesk.com/a' }), seenAt),
    ).not.toBeNull();
  });

  it('drops links that are not web pages, other languages and broken lines', () => {
    expect(
      parseStory(line({ url: 'javascript:alert(1)//bitcoin' }), seenAt),
    ).toBeNull();
    expect(parseStory(line({ url: 'not a link' }), seenAt)).toBeNull();
    expect(parseStory(line({ lang: 'de' }), seenAt)).toBeNull();
    expect(parseStory('{"title":', seenAt)).toBeNull();
    expect(parseStory('', seenAt)).toBeNull();
  });

  it('drops an address that is too long once it is written out', () => {
    const url = `https://example.com/${'é'.repeat(200)}`;
    expect(url.length).toBeLessThan(1_000);
    expect(parseStory(line({ url }), seenAt)).toBeNull();
  });

  it('uses the file time when the page gives no believable time', () => {
    for (const date of ['2027-01-01T00:00:00Z', 'unknown']) {
      expect(parseStory(line({ date }), seenAt)?.publishedAt).toEqual(seenAt);
    }
  });

  it('drops a story older than a week', () => {
    expect(
      parseStory(line({ date: '2026-12-15T12:30:00Z' }), seenAt),
    ).toBeNull();
    expect(
      parseStory(line({ date: '2026-12-15T12:32:00Z' }), seenAt),
    ).not.toBeNull();
  });

  it.each([
    ['Bitcoin falls | Example Times', 'Bitcoin falls'],
    ['Bitcoin falls - Example', 'Bitcoin falls'],
    ['Bitcoin falls | Stock Market News', 'Bitcoin falls | Stock Market News'],
    ['Bitcoin - a history', 'Bitcoin - a history'],
  ])('turns "%s" into "%s"', (title, expected) => {
    expect(parseStory(line({ title }), seenAt)?.title).toBe(expected);
  });

  it('leaves a slogan out of the outlet', () => {
    const outletName = 'Daily Herald - Your local newspaper';
    expect(parseStory(line({ outletName }), seenAt)?.outlet).toBe(
      'Daily Herald',
    );
  });

  it('never stores half an emoji, which the database would refuse', () => {
    const story = parseStory(
      line({
        title: `Bitcoin ${'a'.repeat(190)} 🚀 and more text`,
        desc: `${'a'.repeat(298)}🚀 and more text`,
        outletName: 'Example \ud83d Times',
      }),
      seenAt,
    );
    const loneHalf = /\p{Cs}/u;
    expect(story?.title).not.toMatch(loneHalf);
    expect(story?.summary).not.toMatch(loneHalf);
    expect(story?.summary?.endsWith('🚀…')).toBe(true);
    expect(story?.outlet).toBe('Example Times');
  });

  it('cleans and shortens the text', () => {
    const story = parseStory(
      line({
        outletName: null,
        title: ' Bitcoin\n<b>falls</b>\u200b ',
        desc: 'x'.repeat(1_000),
      }),
      seenAt,
    );
    expect(story?.title).toBe('Bitcoin falls');
    expect(story?.outlet).toBe('example.com');
    expect(story?.summary).toHaveLength(300);
    expect(parseStory(line({ desc: ' ' }), seenAt)?.summary).toBeNull();
  });
});

describe('withoutRepeats', () => {
  const copy = (id: number, title: string, outlet: string, hour: number) => ({
    id,
    title,
    outlet,
    publishedAt: new Date(Date.UTC(2026, 11, 22, hour)),
  });

  it('keeps the first story of each title, whoever copies it later', () => {
    const stories = [
      copy(1, 'Bitcoin falls', 'Example Times', 9),
      copy(2, 'Bitcoin Falls!', 'Copy Daily', 11),
      copy(3, 'Ether falls', 'Example Times', 10),
    ];
    expect(withoutRepeats(stories).map(({ id }) => id)).toEqual([1, 3]);
  });

  it('keeps the later version when one outlet has it twice', () => {
    const early = copy(1, 'Bitcoin falls', 'Example Times', 9);
    const late = copy(2, 'Bitcoin falls', 'Example Times', 12);
    const other = copy(3, 'Ether falls', 'Example Times', 10);

    expect(withoutRepeats([early, other, late])).toEqual([late, other]);
    expect(withoutRepeats([late, other, early])).toEqual([late, other]);
  });
});

describe('textToEmbed', () => {
  it('leaves out a missing summary', () => {
    expect(textToEmbed({ title: 'A', summary: 'b' })).toBe('A\nb');
    expect(textToEmbed({ title: 'A', summary: null })).toBe('A');
  });
});
