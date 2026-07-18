import { config } from 'dotenv';

// Standalone job (run by tsx outside Next): load .env.local before importing
// backfill, whose transitive `@/env` import validates env at load time.
config({ path: '.env.local' });

async function main(): Promise<void> {
  const { backfillPrices } = await import('./backfill');
  const result = await backfillPrices();

  console.log(
    `Backfilled ${result.totalRows} hourly rows over ~${result.days} days:`,
  );
  for (const coin of result.perCoin) {
    console.log(`  ${coin.coingeckoId}: ${coin.rows} rows`);
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
