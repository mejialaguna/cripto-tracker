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

function signed(value: number | null): string {
  return value === null ? '—' : `${value >= 0 ? '+' : ''}${value.toFixed(1)}`;
}

function formatLoss(value: number | null): string {
  return value === null ? '—' : value.toFixed(3);
}

function signedLoss(value: number | null): string {
  return value === null ? '—' : `${value >= 0 ? '+' : ''}${value.toFixed(3)}`;
}

async function main(): Promise<void> {
  const { db } = await import('@/lib/db/client');
  const { assets } = await import('@/lib/db/schema');
  const { getHourlyRange } = await import('@/lib/prices/read');
  const { walkForwardModel, walkForwardEdge, LOGISTIC_VERSION, PRIOR_VERSION } =
    await import('./model-backtest');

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
    'Walk-forward model backtest — expanding-window, logistic vs baselines',
  );
  console.log(
    'bal = balanced accuracy (mean per-class recall; ~33% = 3-class chance), Δ vs baseline-majority',
  );
  console.log(
    'logloss = mean cross-entropy (lower better), Δ vs baseline-prior (training class frequencies) — the §7 gate wants BOTH\n',
  );

  for (const asset of assetRows) {
    if (EXCLUDED_COINGECKO_IDS.has(asset.coingeckoId)) {
      continue;
    }

    const series = await getHourlyRange(asset.id, from, to);
    const result = walkForwardModel(series);

    console.log(
      `${asset.symbol} (${asset.coingeckoId}) — ${result.observations} obs, ${result.examples} examples · ${result.folds.length} folds`,
    );

    if (result.folds.length === 0) {
      console.log('  (not enough labeled history for walk-forward folds yet)\n');
      continue;
    }

    let logLossWins = 0;
    result.folds.forEach((fold, index) => {
      const logistic = fold.models.find((m) => m.model === LOGISTIC_VERSION);
      const majority = fold.models.find((m) => m.model === STRONGEST_BASELINE);
      const prior = fold.models.find((m) => m.model === PRIOR_VERSION);
      const logisticBalanced = logistic?.balancedAccuracyPct ?? null;
      const majorityBalanced = majority?.balancedAccuracyPct ?? null;
      const balancedDelta =
        logisticBalanced !== null && majorityBalanced !== null
          ? logisticBalanced - majorityBalanced
          : null;
      const logisticLoss = logistic?.logLoss ?? null;
      const priorLoss = prior?.logLoss ?? null;
      const lossDelta =
        logisticLoss !== null && priorLoss !== null
          ? logisticLoss - priorLoss
          : null;
      if (lossDelta !== null && lossDelta < 0) {
        logLossWins += 1;
      }
      console.log(
        `  fold ${index + 1}  test ${String(fold.testCount).padStart(4)}` +
          `  bal ${formatPct(logisticBalanced).padStart(6)} vs maj ${formatPct(majorityBalanced).padStart(6)} Δ${signed(balancedDelta).padStart(5)}` +
          `  logloss ${formatLoss(logisticLoss).padStart(5)} vs prior ${formatLoss(priorLoss).padStart(5)} Δ${signedLoss(lossDelta).padStart(6)}`,
      );
    });

    const edge = walkForwardEdge(result, LOGISTIC_VERSION, STRONGEST_BASELINE);
    console.log(
      `  → balanced: won ${edge.foldsWonBalanced}/${edge.foldCount} folds · mean Δbal ${signed(edge.meanBalancedDelta)} pts · mean Δraw ${signed(edge.meanRawDelta)} pts` +
        `  ·  log-loss: beat prior in ${logLossWins}/${result.folds.length} folds\n`,
    );
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
