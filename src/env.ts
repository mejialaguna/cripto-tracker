import { z } from 'zod';

import { PREDICTOR_EFFORTS } from './lib/ai/predictor/efforts';

/** A model without a known price is refused at the first call (`budget.ts`). */
const claudeModel = z
  .string()
  .regex(/^claude-[a-z0-9-]+$/, 'Expected a model id such as claude-haiku-5-5');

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
  // CoinGecko Demo API key for the hourly price job, the live prices of the home page
  // and the backfill. Without it the hourly job still runs, the home page shows only
  // saved prices, and the backfill stops.
  COINGECKO_API_KEY: z.string().min(1).optional(),
  // Ceiling on AI spend per UTC day, in US dollars, for everything except the
  // hourly predictor, which has its own below. 0 turns AI off, and
  // so does a blank value: a half-filled setting must not allow spending.
  AI_DAILY_CAP_USD: z.coerce.number().finite().nonnegative().default(2),
  // AI questions one visitor may ask per UTC day.
  AI_VISITOR_DAILY_QUESTIONS: z.coerce.number().int().nonnegative().default(10),
  // Without a key the chat is switched off and the rest of the app works.
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  AI_CHAT_MODEL: claudeModel.default('claude-haiku-5-5'),
  AI_REPORT_MODEL: claudeModel.default('claude-opus-5-6'),
  // The hourly price guesses. A new model starts with a new score.
  AI_PREDICTOR_MODEL: claudeModel.default('claude-opus-5-6'),
  // How long it thinks before each guess. Another level starts with a new score too,
  // and costs more or less, so check the cap below.
  AI_PREDICTOR_EFFORT: z.enum(PREDICTOR_EFFORTS).default('medium'),
  // Their own ceiling per UTC day, apart from AI_DAILY_CAP_USD. 0 or blank is off.
  AI_PREDICTOR_DAILY_CAP_USD: z.coerce
    .number()
    .finite()
    .nonnegative()
    .default(2),
  // Turns stories and questions into embeddings. Without it there is no news.
  VOYAGE_API_KEY: z.string().min(1).optional(),
  // A key made in MongoDB Atlas needs https://ai.mongodb.com/v1/embeddings.
  VOYAGE_API_URL: z
    .enum([
      'https://api.voyageai.com/v1/embeddings',
      'https://ai.mongodb.com/v1/embeddings',
    ])
    .default('https://api.voyageai.com/v1/embeddings'),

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
