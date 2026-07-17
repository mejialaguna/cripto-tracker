import { config } from 'dotenv';
import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';

import { assets } from './schema';
import { TRACKED_COINS } from '../prices/tracked-coins';

// Standalone CLI script (run by tsx outside Next): load `.env.local` and read
// `process.env` directly, with its own client rather than app code's `@/`-aliased one.
config({ path: '.env.local' });

async function seed(): Promise<void> {
  const url = process.env.DATABASE_URL;

  if (!url) {
    throw new Error('DATABASE_URL is not set — add it to .env.local.');
  }

  const db = drizzle(neon(url), { schema: { assets } });

  await db
    .insert(assets)
    .values(TRACKED_COINS.map((coin) => ({ ...coin })))
    .onConflictDoNothing({ target: assets.coingeckoId });

  console.log(`Seeded ${TRACKED_COINS.length} tracked coins into "assets".`);
}

void seed().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
