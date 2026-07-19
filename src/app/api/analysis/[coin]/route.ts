import { getAnalysisSnapshot } from '@/lib/analysis/snapshot';

// The neon-http client requires Node, not edge; live data so never static.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ coin: string }> };

/**
 * Analysis snapshot for one coin, keyed by symbol or CoinGecko id
 * (e.g. `/api/analysis/BTC` or `/api/analysis/bitcoin`), for the
 * cripto-analysis workflow to consume. Public derived price data — no auth.
 */
export async function GET(
  _request: Request,
  { params }: RouteContext,
): Promise<Response> {
  const { coin } = await params;
  const snapshot = await getAnalysisSnapshot(coin);
  if (snapshot === null) {
    return Response.json({ error: 'unknown_coin' }, { status: 404 });
  }
  return Response.json(snapshot);
}
