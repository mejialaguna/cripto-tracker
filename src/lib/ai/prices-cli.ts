import { config } from 'dotenv';

// Standalone job (run by tsx outside Next): load .env.local before importing
// modules whose transitive `@/env` import validates env at load time.
config({ path: '.env.local' });

/** Updates the saved AI prices and shows those of the models in use. Free. */
async function main(): Promise<void> {
  const { env } = await import('@/env');
  const { priceOf } = await import('./budget');
  const { updatePrices } = await import('./update-prices');

  const models = await updatePrices();
  console.log(`Saved the prices of ${models.length} Claude models.\n`);

  for (const [name, model] of [
    ['AI_CHAT_MODEL', env.AI_CHAT_MODEL],
    ['AI_REPORT_MODEL', env.AI_REPORT_MODEL],
    ['AI_PREDICTOR_MODEL', env.AI_PREDICTOR_MODEL],
  ] as const) {
    const { input, output } = await priceOf(model);
    console.log(
      `${name}: ${model}, $${input} in and $${output} out per million tokens${models.includes(model) ? '' : ' (not confirmed today)'}`,
    );
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
