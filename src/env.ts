import { z } from 'zod';

/**
 * Typed, validated environment variables.
 *
 * Add new variables to the schema below, then import `env` instead of reading
 * `process.env` directly. Anything client-side MUST be prefixed NEXT_PUBLIC_
 * (Next.js only inlines those into the browser bundle).
 *
 * Validation runs when this module is first imported (see next.config.ts),
 * so a missing/invalid var fails the build rather than blowing up at runtime.
 */
const schema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),

  // --- Server-only ---
  DATABASE_URL: z.string().url(),
  // Shared secret the external hourly scheduler presents to the collect route.
  CRON_SECRET: z.string().min(1),
  // Optional: only the backfill job needs it; the hourly collector is keyless.
  COINGECKO_API_KEY: z.string().min(1).optional(),

  // --- Public / client-safe (must start with NEXT_PUBLIC_) ---
  NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
    .join('\n');
  throw new Error(`❌ Invalid environment variables:\n${issues}`);
}

export const env = parsed.data;
export type Env = z.infer<typeof schema>;
