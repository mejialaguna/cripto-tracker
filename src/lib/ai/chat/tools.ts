import { tool } from 'langchain';
import { z } from 'zod';

import { getAnalysisSnapshot } from '@/lib/analysis/snapshot';
import { isPredictable } from '@/lib/predictions/predict';
import { getCoinForecast, getScoreboard } from '@/lib/predictions/read';
import { getLatestPrices } from '@/lib/prices/read';
import { TRACKED_COINS } from '@/lib/prices/tracked-coins';

import type { ChatSource } from './contract';

/**
 * The chat agent's tools. All of them only read, and all numbers are computed by
 * the app: the model picks a tool and explains the result, it does no math.
 */

/**
 * Rounded to what a visitor should read, so the model copies instead of rounding
 * (it once turned 63697.285 into 63,698). Values below 1 are USDT and XRP prices
 * and probabilities; they keep 4 decimals, like prices on the pages.
 */
function roundForReading(value: number): number {
  const size = Math.abs(value);
  const decimals = size >= 10_000 ? 0 : size >= 1 ? 2 : 4;
  return Number(value.toFixed(decimals));
}

const coinInput = z.object({
  symbol: z
    .enum(TRACKED_COINS.map((coin) => coin.symbol))
    .describe('Ticker of a tracked coin.'),
});

/** USDT is a stablecoin, so the experiment makes no predictions for it. */
const forecastInput = z.object({
  symbol: z
    .enum(
      TRACKED_COINS.filter((coin) => isPredictable(coin.coingeckoId)).map(
        (coin) => coin.symbol,
      ),
    )
    .describe('Ticker of a coin with predictions.'),
});

/** Compact JSON for the model, with every number already rounded. */
export function toToolResult(value: unknown): string {
  return JSON.stringify(value, (_key, field: unknown) =>
    typeof field === 'number' ? roundForReading(field) : field,
  );
}

const getCoinAnalysis = tool(
  async ({ symbol }) => {
    const snapshot = await getAnalysisSnapshot(symbol);
    return toToolResult(snapshot ?? { error: 'No stored data for this coin.' });
  },
  {
    name: 'get_coin_analysis',
    description:
      'Current price (US dollars) and daily indicators for one coin: moving averages, 30 and 90 day high and low, RSI, volatility, volume trend, and most-touched price levels. `asOf` is the UTC hour of the price. Fields ending in `Pct` are percents. `volumeTrendPct` compares the average trading volume of the last 7 days with that of the last 30 days; it is not a 24-hour change. `volatility30dPct` is the standard deviation of daily price moves over 30 days. `ath` is the highest price in our stored history, not the real all-time high. `null` means there is not enough history.',
    schema: coinInput,
  },
);

export const getForecast = tool(
  async ({ symbol }) => {
    const latest = await getLatestPrices();
    const coin = latest.find((candidate) => candidate.symbol === symbol);
    const forecast =
      coin === undefined ? null : await getCoinForecast(coin.assetId);
    return toToolResult(forecast ?? { error: 'No current forecast.' });
  },
  {
    name: 'get_forecast',
    description:
      'The experimental model’s guess for one coin’s direction over the next hour, with its probabilities (0 to 1) and a typical price range. It is close to a coin-flip and has not been promoted. There is no forecast for USDT, which is a stablecoin.',
    schema: forecastInput,
  },
);

const getPredictionScoreboard = tool(
  async () => {
    const scoreboard = await getScoreboard();
    return toToolResult(
      scoreboard.map(({ symbol, models }) => ({ symbol, models })),
    );
  },
  {
    name: 'get_prediction_scoreboard',
    description:
      'How often each prediction model has been right so far, per coin. `made` counts predictions, `scored` counts those whose hour has passed, and `accuracyPct` is `null` until one is scored. `logistic-v1` is the experimental model. The others are simple rules to beat: `baseline-flat` always guesses that the price barely moves, `baseline-persistence` guesses that the last hour’s direction repeats, and `baseline-majority` guesses the most common recent direction.',
    schema: z.object({}),
  },
);

export const CHAT_TOOLS = [
  getCoinAnalysis,
  getForecast,
  getPredictionScoreboard,
];

export type ToolCall = { name: string; args: Record<string, unknown> };

/** The pages behind the tools an answer used, without repeats. */
export function sourcesOf(calls: readonly ToolCall[]): ChatSource[] {
  const sources = new Map<string, ChatSource>();
  for (const { name, args } of calls) {
    if (name === getPredictionScoreboard.name) {
      sources.set(name, {
        label: 'Prediction scoreboard',
        href: '/predictions',
      });
      continue;
    }
    // The model writes the arguments, so only a known coin becomes a link.
    const coin = coinInput.safeParse(args);
    if (coin.success) {
      const { symbol } = coin.data;
      sources.set(symbol, { label: `${symbol} data`, href: `/coin/${symbol}` });
    }
  }
  return [...sources.values()];
}
