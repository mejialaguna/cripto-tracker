import { config } from 'dotenv';

// Standalone job (run by tsx outside Next): load .env.local before importing
// modules whose transitive `@/env` import validates env at load time.
config({ path: '.env.local' });

/** USDT is a stablecoin (~$1) — direction is degenerate, so exclude it (spec §1). */
const EXCLUDED_COINGECKO_IDS = new Set<string>(['tether']);

const STRONGEST_BASELINE = 'baseline-majority';

function formatPct(value: number | null): string {
  return value === null ? '—' : `${value.toFixed(1)}%`;
}

function formatLogLoss(value: number | null): string {
  return value === null ? '—' : value.toFixed(3);
}

function signed(value: number): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(1)}`;
}

async function main(): Promise<void> {
  const { db } = await import('@/lib/db/client');
  const { assets } = await import('@/lib/db/schema');
  const { getHourlyRange } = await import('@/lib/prices/read');
  const { backtestModel, LOGISTIC_VERSION } = await import('./model-backtest');

  const assetRows = await db
    .select({
      id: assets.id,
      coingeckoId: assets.coingeckoId,
      symbol: assets.symbol,
      name: assets.name,
    })
    .from(assets)
    .orderBy(assets.symbol);

  const from = new Date(0);
  const to = new Date();

  console.log(
    'Model backtest — logistic vs baselines on a chronological hold-out (last 30%)',
  );
  console.log(
    'acc = raw accuracy · bal = balanced accuracy (mean per-class recall; ~33% = 3-class chance) · lower logloss better\n',
  );

  for (const asset of assetRows) {
    if (EXCLUDED_COINGECKO_IDS.has(asset.coingeckoId)) {
      continue;
    }

    const series = await getHourlyRange(asset.id, from, to);
    const result = backtestModel(series);

    console.log(
      `${asset.symbol} (${asset.coingeckoId}) — ${result.observations} obs, ${result.examples} examples (train ${result.trainCount} / test ${result.testCount})`,
    );

    if (result.models.length === 0) {
      console.log('  (not enough labeled history for a train/test split yet)\n');
      continue;
    }

    for (const entry of result.models) {
      console.log(
        `  ${entry.model.padEnd(22)} acc ${formatPct(entry.accuracyPct).padStart(6)}  bal ${formatPct(entry.balancedAccuracyPct).padStart(6)}  logloss ${formatLogLoss(entry.logLoss).padStart(6)}`,
      );
    }

    // The honest gate (spec §7) is BALANCED accuracy — raw accuracy is inflated
    // by matching the class mix. ~33% balanced is chance for three classes, and
    // one hold-out is not the sustained, multi-window evidence promotion needs.
    const logistic = result.models.find((e) => e.model === LOGISTIC_VERSION);
    const baseline = result.models.find((e) => e.model === STRONGEST_BASELINE);
    const logisticBalanced = logistic?.balancedAccuracyPct ?? null;
    const baselineBalanced = baseline?.balancedAccuracyPct ?? null;
    if (logisticBalanced !== null && baselineBalanced !== null) {
      const balancedDelta = logisticBalanced - baselineBalanced;
      const rawDelta = (logistic?.accuracyPct ?? 0) - (baseline?.accuracyPct ?? 0);
      console.log(
        `  → vs ${STRONGEST_BASELINE}: balanced ${signed(balancedDelta)} pts, raw ${signed(rawDelta)} pts — balanced is near chance; one window, not sustained`,
      );
    }
    console.log('');
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
