import { z } from 'zod';

import { classifyReturn } from '@/lib/predictions/baselines';
import type { Direction } from '@/lib/predictions/baselines';
import { buildFeatures, FEATURE_NAMES } from '@/lib/predictions/features';
import { hourlyReturns } from '@/lib/predictions/predict';
import type { PricePoint } from '@/lib/prices/read';

/**
 * What the Claude predictor gets for a coin, and how its reply is read. Pure. The
 * app computes every number; the model only gives three chances.
 */

const DAY_HOURS = 24;

export type CoinData = {
  symbol: string;
  movePct: Record<'h1' | 'h3' | 'h6' | 'h12', number | null>;
  last24HourlyMovesPct: number[];
  rsi14: number | null;
  vsAverage12hPct: number | null;
  hourlyVolatilityPct: number | null;
  positionIn24hRange: number | null;
  volumeVs7dAveragePct: number | null;
  last7DaysSharePct: Record<Direction, number>;
};

function volumeVsAverage(week: readonly PricePoint[]): number | null {
  const latest = week.at(-1)?.volume24h ?? null;
  const volumes = week
    .map(({ volume24h }) => volume24h)
    .filter((volume) => volume !== null);
  const average =
    volumes.reduce((sum, volume) => sum + volume, 0) / volumes.length;
  return latest === null || average <= 0 ? null : (latest / average - 1) * 100;
}

/**
 * `week` holds the coin's hourly prices for the 7 days up to hour N, oldest
 * first. Null when the last day has a gap, as for the logistic model.
 */
export function buildCoinData(
  symbol: string,
  week: readonly PricePoint[],
): CoinData | null {
  const features = buildFeatures(week);
  if (features === null) {
    return null;
  }
  const percent = (
    name: (typeof FEATURE_NAMES)[number],
    offset = 0,
  ): number | null => {
    const value = features[FEATURE_NAMES.indexOf(name)];
    return value === undefined ? null : (value + offset) * 100;
  };
  const moves = hourlyReturns(week);
  const share = (direction: Direction): number =>
    (moves.filter((move) => classifyReturn(move) === direction).length /
      moves.length) *
    100;

  return {
    symbol,
    movePct: {
      h1: percent('ret1'),
      h3: percent('ret3'),
      h6: percent('ret6'),
      h12: percent('ret12'),
    },
    last24HourlyMovesPct: moves.slice(-DAY_HOURS).map((move) => move * 100),
    // These two are stored centered on 0 for the logistic model.
    rsi14: percent('rsi14', 0.5),
    positionIn24hRange: percent('rangePos24', 0.5),
    vsAverage12hPct: percent('smaRatio12'),
    hourlyVolatilityPct: percent('vol12'),
    volumeVs7dAveragePct: volumeVsAverage(week),
    last7DaysSharePct: {
      up: share('up'),
      flat: share('flat'),
      down: share('down'),
    },
  };
}

/** The JSON schema that the provider holds the reply to. */
export function replySchema(symbols: readonly string[]): {
  [key: string]: unknown;
} {
  const chance = { type: 'integer' };
  return {
    type: 'object',
    additionalProperties: false,
    required: ['coins'],
    properties: {
      coins: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['symbol', 'up', 'flat', 'down'],
          properties: {
            symbol: { type: 'string', enum: [...symbols] },
            up: chance,
            flat: chance,
            down: chance,
          },
        },
      },
    },
  };
}

const chance = z.number().min(0).max(100);
const reply = z.object({
  coins: z.array(
    z.object({ symbol: z.string(), up: chance, flat: chance, down: chance }),
  ),
});

/** The provider's schema can't ask for a sum, so rounding is forgiven here. */
const SUM_TOLERANCE = 2;

export type Guess = {
  predictedClass: Direction;
  /** From 0 to 1, adding up to 1. */
  probabilities: Record<Direction, number>;
};

export type CoinGuess = Guess & {
  assetId: number;
  symbol: string;
  basePrice: number;
};

/**
 * The guesses by coin. A coin whose chances don't add up to 100 is left out,
 * and a reply in another shape throws: a guess is never made up or repaired.
 */
export function parseGuesses(text: string): Map<string, Guess> {
  const guesses = new Map<string, Guess>();
  for (const { symbol, up, flat, down } of reply.parse(JSON.parse(text))
    .coins) {
    const sum = up + flat + down;
    if (Math.abs(sum - 100) > SUM_TOLERANCE) {
      continue;
    }
    const highest = Math.max(up, flat, down);
    guesses.set(symbol, {
      // The prompt asks for one highest chance; the order settles a tie.
      predictedClass:
        up === highest ? 'up' : down === highest ? 'down' : 'flat',
      probabilities: { up: up / sum, flat: flat / sum, down: down / sum },
    });
  }
  return guesses;
}
