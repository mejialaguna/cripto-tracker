import { fetchLivePrices } from '@/lib/prices/live';
import { LIVE_REFRESH_SECONDS } from '@/lib/prices/live-contract';
import type { LivePrice, LivePricesResponse } from '@/lib/prices/live-contract';

// The neon-http client requires Node, not edge.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// The CDN answers most visitors. This covers what gets past it, such as an
// address with a made-up query, so that nobody can use up the day's requests fast.
let latest: { at: number; prices: Promise<LivePrice[]> } | null = null;

export async function GET(): Promise<Response> {
  const now = Date.now();
  if (latest === null || now - latest.at >= LIVE_REFRESH_SECONDS * 1000) {
    latest = { at: now, prices: fetchLivePrices(new Date(now)) };
  }
  const body: LivePricesResponse = { prices: await latest.prices };
  return Response.json(body, {
    headers: {
      'Cache-Control': `public, max-age=0, s-maxage=${LIVE_REFRESH_SECONDS}`,
    },
  });
}
