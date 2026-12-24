import { fork } from 'node:child_process';

import { config } from 'dotenv';

import type { InputComparison, InputResult } from './input-test';

// Standalone job (run by tsx outside Next): load .env.local before importing
// modules whose transitive `@/env` import validates env at load time.
config({ path: '.env.local', quiet: true });

const RANDOM_SEEDS = [1, 2, 3];

function signed(value: number, decimals: number): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(decimals)}`;
}

/** One coin, in a process of its own: it reads the saved hours and tries each input. */
async function compareCoin(symbol: string): Promise<InputComparison> {
  const { getHourlyRange, getLatestPrices } = await import('@/lib/prices/read');
  const { bitcoinInput, clockInput, compareInputs, randomInput, volumeInput } =
    await import('./input-test');

  const coins = await getLatestPrices();
  const [series, bitcoin] = await Promise.all(
    [symbol, 'BTC'].map(async (wanted) => {
      const coin = coins.find((candidate) => candidate.symbol === wanted);
      return coin === undefined
        ? []
        : getHourlyRange(coin.assetId, new Date(0), new Date());
    }),
  );
  return compareInputs(series ?? [], [
    volumeInput(series ?? []),
    ...(symbol === 'BTC' ? [] : [bitcoinInput(bitcoin ?? [])]),
    clockInput(),
    ...RANDOM_SEEDS.map(randomInput),
  ]);
}

/** Training takes most of the time, so the coins run side by side. */
function runCoin(symbol: string): Promise<InputComparison> {
  return new Promise((resolve, reject) => {
    // "advanced" keeps dates as dates.
    const child = fork(process.argv[1] ?? '', [symbol], {
      serialization: 'advanced',
    });
    child.once('message', (message) => resolve(message as InputComparison));
    child.once('error', reject);
    child.once('exit', (code) =>
      reject(new Error(`${symbol} stopped without a result (${code})`)),
    );
  });
}

async function main(): Promise<void> {
  const onlyCoin = process.argv[2];
  if (onlyCoin !== undefined && process.send !== undefined) {
    process.send(await compareCoin(onlyCoin));
    return;
  }

  const { TRACKED_COINS } = await import('@/lib/prices/tracked-coins');
  const { isPredictable } = await import('./predict');
  const { gainRange, helpsCoin, keepInput } = await import('./input-test');

  console.log(
    'Does one more input help the logistic? Each is tried alone, on past hours.',
  );
  console.log(
    'bal = balanced accuracy in points, loss = log-loss; + is better with the input.\n',
  );

  const coins = await Promise.all(
    TRACKED_COINS.filter(({ coingeckoId }) => isPredictable(coingeckoId)).map(
      async ({ symbol }) => ({ symbol, ...(await runCoin(symbol)) }),
    ),
  );
  const perInput = new Map<string, InputResult[]>();
  for (const { symbol, hours, results } of coins) {
    console.log(`${symbol}: ${hours} hours`);
    for (const result of results) {
      perInput.set(result.input, [
        ...(perInput.get(result.input) ?? []),
        result,
      ]);
      console.log(
        `  ${result.input.padEnd(9)} bal ${signed(result.balancedGain, 2).padStart(6)} (${result.blocksWonBalanced}/${result.blocks} blocks)` +
          `  loss ${signed(result.logLossGain, 4).padStart(8)} (${result.blocksWonLogLoss}/${result.blocks} blocks)  ${helpsCoin(result) ? 'helps' : '-'}`,
      );
    }
  }

  console.log('\nAll coins, with the 95% range of the log-loss gain:');
  for (const [input, results] of perInput) {
    const range = gainRange(results);
    const helped = results.filter(helpsCoin).length;
    console.log(
      `  ${input.padEnd(9)} helps ${helped} of ${results.length} coins` +
        `  loss ${range === null ? 'too few hours' : `${signed(range.mean, 4)} (${signed(range.low, 4)} to ${signed(range.high, 4)})`}` +
        `  ${keepInput(results) ? 'KEEP' : 'drop'}`,
    );
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
