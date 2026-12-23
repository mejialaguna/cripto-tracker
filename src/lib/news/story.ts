import { z } from 'zod';

/** What counts as a news story, and how it is cleaned before storing. Pure. */

export type NewsStory = {
  url: string;
  title: string;
  outlet: string;
  /** The publisher's one-line description, if the page has one. */
  summary: string | null;
  publishedAt: Date;
};

/** How long stories are kept, and the furthest back the chat can search. */
export const NEWS_DAYS = 90;

const MAX_TITLE_CHARS = 200;
const MAX_SUMMARY_CHARS = 300;
const MAX_URL_CHARS = 1_000;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Pages can be found long after they were written; those are not news. */
const MAX_AGE_MS = 7 * DAY_MS;

/**
 * Publishers whose terms forbid storing their text or using it with AI, even
 * when another service hands it out (read on 2026-12-22).
 */
const EXCLUDED_SITES = ['coindesk.com', 'cointelegraph.com'];

/** Names that are also everyday words must have a capital letter. */
const ABOUT_CRYPTO = [
  /\b(?:bitcoins?|btc|ethereum|solana|xrp|usdt|stablecoins?|cryptos?|cryptocurrenc(?:y|ies))\b/i,
  /\b(?:Ether|ETH(?! Z[uü]rich)|BNB|Binance|Tether|TETHER)\b/,
];

const SPAM =
  /\b(?:casinos?|sportsbooks?|gambling|sports betting|(?:promo|bonus|referral|cashback)(?: \w+)? codes?)\b/i;

/** Lists of stories, and adverts with a sign-up code such as "BTC9149". */
const NOT_A_STORY = /\b(?:archives|rss)\b|\bcode [A-Z]+\d+\b/i;

/** The fields we use of one line in a GDELT article list. */
const lineSchema = z.object({
  url: z.string(),
  title: z.string(),
  lang: z.literal('en'),
  date: z.string(),
  domain: z.string(),
  outletName: z.string().nullish(),
  desc: z.string().nullish(),
});

/** Half an emoji (`Cs`) goes too: the database refuses a whole insert over one. */
function clean(text: string, maxChars: number): string {
  const plain = text
    .replaceAll(/<[^>]*>/g, ' ')
    .replaceAll(/[\p{Cc}\p{Cf}\p{Cs}\s]+/gu, ' ')
    .trim();
  // By character, so that the cut can't go through an emoji.
  const chars = Array.from(plain);
  return chars.length <= maxChars
    ? plain
    : `${chars
        .slice(0, maxChars - 1)
        .join('')
        .trimEnd()}…`;
}

function lettersOf(text: string): string {
  return text.toLowerCase().replaceAll(/[^\p{L}\p{N}]/gu, '');
}

/** "Bitcoin falls | EconoTimes" is "Bitcoin falls": the outlet is stored apart. */
function withoutOutlet(title: string, outlet: string, domain: string): string {
  const match = /^(.+)\s[|–—-]\s([^|–—]+)$/u.exec(title);
  const [, headline, ending] = match ?? [];
  if (headline === undefined || ending === undefined) {
    return title;
  }
  const name = lettersOf(ending);
  return name !== '' &&
    (name === lettersOf(outlet) || lettersOf(domain).startsWith(name))
    ? headline.trim()
    : title;
}

/** Only web links are kept, because they end up in a page. */
function webPage(text: string): URL | null {
  try {
    const url = new URL(text);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
  } catch {
    return null;
  }
}

function isExcluded(host: string): boolean {
  return EXCLUDED_SITES.some(
    (site) => host === site || host.endsWith(`.${site}`),
  );
}

/**
 * Read one line of a GDELT article list. Returns null for anything that is not
 * recent English news about crypto from a site we may use. `seenAt` is the time
 * of the file, used when the page gives no believable time of its own.
 */
export function parseStory(line: string, seenAt: Date): NewsStory | null {
  let raw: unknown;
  try {
    raw = JSON.parse(line);
  } catch {
    return null;
  }
  const parsed = lineSchema.safeParse(raw);
  if (!parsed.success) {
    return null;
  }
  const { url, domain, outletName, desc, date } = parsed.data;

  const title = clean(parsed.data.title, MAX_TITLE_CHARS);
  if (
    !title.includes(' ') || // "#Crypto" is a topic page, not a story
    !ABOUT_CRYPTO.some((pattern) => pattern.test(title)) ||
    SPAM.test(title) ||
    NOT_A_STORY.test(title)
  ) {
    return null;
  }

  const page = webPage(url);
  // Measured as stored: `href` spells out each non-ASCII character, and an address
  // too long for the unique index would fail the whole insert.
  if (
    page === null ||
    page.href.length > MAX_URL_CHARS ||
    isExcluded(page.hostname)
  ) {
    return null;
  }

  const stated = new Date(date);
  const isBelievable = stated.getTime() <= seenAt.getTime(); // false for NaN
  const publishedAt = isBelievable ? stated : seenAt;
  if (seenAt.getTime() - publishedAt.getTime() > MAX_AGE_MS) {
    return null;
  }

  // Some sites add a slogan: "Daily Herald - Your local newspaper".
  const [name = ''] = clean(outletName ?? '', MAX_TITLE_CHARS).split(
    /\s[|–—-]\s/u,
  );
  const outlet = name || domain;
  return {
    url: page.href,
    title: withoutOutlet(title, outlet, domain),
    outlet,
    summary: clean(desc ?? '', MAX_SUMMARY_CHARS) || null,
    publishedAt,
  };
}

/**
 * Many sites carry the same story: keep the first of each title. When one outlet
 * has it twice, the later version takes that place, because it may be corrected.
 */
export function withoutRepeats<
  T extends Pick<NewsStory, 'title' | 'outlet' | 'publishedAt'>,
>(stories: readonly T[]): T[] {
  const kept = new Map<string, T>();
  for (const story of stories) {
    const key = lettersOf(story.title);
    const other = kept.get(key);
    if (
      other === undefined ||
      (other.outlet === story.outlet && story.publishedAt > other.publishedAt)
    ) {
      kept.set(key, story);
    }
  }
  return [...kept.values()];
}

/** The text that stands for a story in a search. */
export function textToEmbed(
  story: Pick<NewsStory, 'title' | 'summary'>,
): string {
  return story.summary === null
    ? story.title
    : `${story.title}\n${story.summary}`;
}
