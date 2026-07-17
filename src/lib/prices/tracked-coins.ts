export type TrackedCoin = {
  /** CoinGecko's stable id, used when fetching prices. */
  coingeckoId: string;
  symbol: string;
  name: string;
};

/**
 * The coins we collect. Single source of truth for seeding the `assets` table
 * and (later) for the collector. All ids verified against CoinGecko's
 * /coins/markets endpoint.
 */
export const TRACKED_COINS: readonly TrackedCoin[] = [
  { coingeckoId: 'bitcoin', symbol: 'BTC', name: 'Bitcoin' },
  { coingeckoId: 'ethereum', symbol: 'ETH', name: 'Ethereum' },
  { coingeckoId: 'solana', symbol: 'SOL', name: 'Solana' },
  { coingeckoId: 'tether', symbol: 'USDT', name: 'Tether' },
  { coingeckoId: 'binancecoin', symbol: 'BNB', name: 'BNB' },
  { coingeckoId: 'ripple', symbol: 'XRP', name: 'XRP' },
];
