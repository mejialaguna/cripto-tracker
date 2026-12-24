import { z } from 'zod';

import { env } from '@/env';
import { countLivePriceRequest } from '@/lib/ai/ledger';
import { logError } from '@/lib/log';

import { TRACKED_COINS } from './tracked-coins';

import type { LivePrice } from './live-contract';
import type { TrackedCoin } from './tracked-coins';

/**
 * Prices for the home page between two hourly collections. They are only shown,
 * never stored: the saved series, the chat and the predictions stay hourly.
 */

const PRICE_URL = 'https://api.coingecko.com/api/v3/simple/price';
const REQUEST_TIMEOUT_MS = 8_000;

/**
 * The free key has 10,000 requests a month. The hourly collector takes up to 744 of
 * them, and this leaves some for a backfill.
 */
const MAX_REQUESTS_PER_DAY = 275;

const responseSchema = z.record(
  z.string(),
  z.object({
    usd: z.number().nullish(),
    last_updated_at: z.number().nullish(),
  }),
);

/** Pure. A coin without a usable price or time is left out. */
export function parseLivePrices(
  raw: unknown,
  coins: readonly TrackedCoin[],
): LivePrice[] {
  const entries = responseSchema.parse(raw);
  return coins.flatMap(({ coingeckoId, symbol }) => {
    const entry = entries[coingeckoId];
    const price = entry?.usd ?? 0;
    const seconds = entry?.last_updated_at ?? 0;
    return price > 0 && seconds > 0
      ? [{ symbol, price, updatedAt: new Date(seconds * 1000).toISOString() }]
      : [];
  });
}

/** Empty without a key, after the day's last request, and when a request fails. */
export async function fetchLivePrices(now: Date): Promise<LivePrice[]> {
  const apiKey = env.COINGECKO_API_KEY;
  if (apiKey === undefined) {
    return [];
  }
  try {
    const day = now.toISOString().slice(0, 10);
    if (!(await countLivePriceRequest(day, MAX_REQUESTS_PER_DAY))) {
      return [];
    }
    const params = new URLSearchParams({
      ids: TRACKED_COINS.map(({ coingeckoId }) => coingeckoId).join(','),
      vs_currencies: 'usd',
      include_last_updated_at: 'true',
      precision: 'full',
    });
    const response = await fetch(`${PRICE_URL}?${params.toString()}`, {
      headers: { 'x-cg-demo-api-key': apiKey },
      cache: 'no-store',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`CoinGecko /simple/price answered ${response.status}`);
    }
    return parseLivePrices(await response.json(), TRACKED_COINS);
  } catch (error) {
    logError('live prices failed', error);
    return [];
  }
}
