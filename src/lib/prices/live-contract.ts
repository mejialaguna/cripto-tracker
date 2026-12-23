/** Shared with browser code, so it must not import anything server-only. */

export type LivePrice = {
  symbol: string;
  price: number;
  /** When the provider last changed this price, as an ISO timestamp. */
  updatedAt: string;
};

/** Empty when live prices are off; the page then keeps its saved prices. */
export type LivePricesResponse = { prices: LivePrice[] };

/** How long all visitors share one answer. */
export const LIVE_REFRESH_SECONDS = 60;
