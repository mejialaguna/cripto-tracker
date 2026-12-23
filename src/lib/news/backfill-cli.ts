import { config } from 'dotenv';

// Standalone job (run by tsx outside Next): load .env.local before importing
// modules whose transitive `@/env` import validates env at load time.
config({ path: '.env.local' });

const DEFAULT_DAYS = 7;

async function main(): Promise<void> {
  const { isNewsEnabled } = await import('./enabled');
  const { collectNews } = await import('./collect');
  const { NEWS_DAYS } = await import('./story');

  const days = Number(process.argv[2] ?? DEFAULT_DAYS);
  if (!Number.isInteger(days) || days < 1 || days > NEWS_DAYS) {
    throw new Error(`Give a number of days from 1 to ${NEWS_DAYS}.`);
  }
  if (!isNewsEnabled()) {
    throw new Error('News is off: set VOYAGE_API_KEY and a daily cap.');
  }

  console.log(
    `Reading ${days} days of news. This downloads about 0.1 GB a day, and embedding takes about a minute a day.`,
  );
  const result = await collectNews(new Date(), days * 24, Infinity);
  console.log(
    `Read ${result.files} files (${result.failedFiles} failed), added ${result.added} stories, embedded ${result.embedded}.`,
  );
  if (result.status === 'budget_reached') {
    console.log(
      'Stopped early: the daily AI cap was reached. Run it again tomorrow.',
    );
  }
  if (result.status === 'limit_reached') {
    console.log(
      'Stopped early: Voyage is busy. Run it again in a few minutes.',
    );
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
