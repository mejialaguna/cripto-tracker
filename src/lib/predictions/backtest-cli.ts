import { config } from 'dotenv';

// Standalone job (run by tsx outside Next): load .env.local before importing
// modules whose transitive `@/env` import validates env at load time.
config({ path: '.env.local' });

/** USDT is a stablecoin (~$1) — direction is degenerate, so exclude it (spec §1). */
const EXCLUDED_COINGECKO_IDS = new Set<string>(['tether']);

/** Enough scored hours before a per-coin edge is worth reading (spec §7/§11). */
const THIN_DATA_HOURS = 30;

function formatHour(value: Date | null): string {
  return value === null
    ? '—'
    : value.toISOString().slice(0, 16).replace('T', ' ');
}

function formatAccuracy(accuracyPct: number | null): string {
  return accuracyPct === null ? '—' : `${accuracyPct.toFixed(1)}%`;
}

async function main(): Promise<void> {
  const { db } = await import('@/lib/db/client');
  const { assets } = await import('@/lib/db/schema');
  const { getHourlyRange } = await import('@/lib/prices/read');
  const { backtestSeries } = await import('./backtest');

  const assetRows = await db
    .select({
      id: assets.id,
      coingeckoId: assets.coingeckoId,
      symbol: assets.symbol,
      name: assets.name,
    })
    .from(assets)
    .orderBy(assets.symbol);

  // The whole recorded series per coin — replayed offline, read-only.
  const from = new Date(0);
  const to = new Date();

  console.log(
    'Backtest — walk-forward baseline replay over collected history\n',
  );

  for (const asset of assetRows) {
    if (EXCLUDED_COINGECKO_IDS.has(asset.coingeckoId)) {
      continue;
    }

    const series = await getHourlyRange(asset.id, from, to);
    const result = backtestSeries(series);

    console.log(
      `${asset.symbol} (${asset.coingeckoId}) — ${result.observations} obs, ${formatHour(result.firstHour)} → ${formatHour(result.lastHour)}, ${result.scoreableHours} scoreable hours`,
    );

    if (result.models.length === 0) {
      console.log('  (no observations collected yet)\n');
      continue;
    }

    for (const modelResult of result.models) {
      console.log(
        `  ${modelResult.modelVersion.padEnd(22)} made ${String(modelResult.made).padStart(4)}  scored ${String(modelResult.scored).padStart(4)}  correct ${String(modelResult.correct).padStart(4)}  ${formatAccuracy(modelResult.accuracyPct).padStart(6)}`,
      );
    }

    if (result.scoreableHours < THIN_DATA_HOURS) {
      console.log(
        `  (thin data — an accuracy edge is noise until ~${THIN_DATA_HOURS}+ scored hours accumulate)`,
      );
    }
    console.log('');
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
