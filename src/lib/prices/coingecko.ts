import { z } from 'zod';

import type { TrackedCoin } from './tracked-coins';

const MARKETS_URL = 'https://api.coingecko.com/api/v3/coins/markets';

// Only the fields we consume. Unknown keys are ignored (zod strips them), so the
// full CoinGecko response passes through unchanged. `current_price` is nullable
// because the API can omit a price; such entries are routed to `missing`.
const marketEntrySchema = z.object({
  id: z.string(),
  current_price: z.number().nullable(),
  market_cap: z.number().nullable(),
  total_volume: z.number().nullable(),
  last_updated: z.string(),
});

const marketsResponseSchema = z.array(marketEntrySchema);

export type PriceObservation = {
  coingeckoId: string;
  price: number;
  marketCap: number | null;
  volume24h: number | null;
  providerTs: Date | null;
};

export type MarketsResult = {
  observations: PriceObservation[];
  /** Requested ids with no usable (present, finite, positive) price. */
  missing: string[];
};

/**
 * Validate a /coins/markets response and project it onto the requested ids.
 * Pure: no network, no env — unit-testable with a fixture. Throws only when the
 * response is structurally invalid; a coin that is absent or has a non-finite /
 * non-positive price is reported in `missing`, never dropped silently.
 */
export function parseMarkets(
  raw: unknown,
  requestedIds: readonly string[],
): MarketsResult {
  const entries = marketsResponseSchema.parse(raw);
  const byId = new Map(entries.map((entry) => [entry.id, entry] as const));
  const observations: PriceObservation[] = [];
  const missing: string[] = [];

  for (const id of requestedIds) {
    const entry = byId.get(id);
    if (
      entry === undefined ||
      entry.current_price === null ||
      !Number.isFinite(entry.current_price) ||
      entry.current_price <= 0
    ) {
      missing.push(id);
      continue;
    }

    const providerTs = new Date(entry.last_updated);
    observations.push({
      coingeckoId: id,
      price: entry.current_price,
      marketCap: entry.market_cap,
      volume24h: entry.total_volume,
      providerTs: Number.isNaN(providerTs.getTime()) ? null : providerTs,
    });
  }

  return { observations, missing };
}

/**
 * Fetch current USD prices for the given coins in one batched call. It works
 * without a key, but CoinGecko says that its keyless API is not for scheduled jobs.
 */
export async function fetchMarketPrices(
  coins: readonly TrackedCoin[],
  apiKey: string | undefined,
): Promise<MarketsResult> {
  const ids = coins.map((coin) => coin.coingeckoId);
  const params = new URLSearchParams({
    vs_currency: 'usd',
    ids: ids.join(','),
  });
  const response = await fetch(`${MARKETS_URL}?${params.toString()}`, {
    headers: apiKey === undefined ? {} : { 'x-cg-demo-api-key': apiKey },
  });

  if (!response.ok) {
    throw new Error(
      `CoinGecko /coins/markets request failed: ${response.status} ${response.statusText}`,
    );
  }

  const raw: unknown = await response.json();
  return parseMarkets(raw, ids);
}
