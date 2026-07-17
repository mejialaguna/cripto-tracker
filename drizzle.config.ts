import { config } from 'dotenv';
import { defineConfig } from 'drizzle-kit';

// drizzle-kit runs this outside Next, so it doesn't load `.env.local` on its
// own and can't use the `@/` alias. Load the env here and read `process.env`
// directly — the exception noted for DB tooling; app code still uses src/env.ts.
config({ path: '.env.local' });

// `db:generate` needs no connection (schema → SQL); `db:migrate` reads the URL.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/lib/db/schema.ts',
  out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL ?? '' },
});
