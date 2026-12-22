import {
  getDailySeries,
  getGapReport,
  getHourlyRange,
  getLatestPrices,
} from '@/lib/prices/read';
import type { LatestPrice } from '@/lib/prices/read';

const DAY_MS = 24 * 60 * 60 * 1000;

export type CoinRange = '7d' | '30d' | '90d';

export const COIN_RANGES: readonly CoinRange[] = ['7d', '30d', '90d'];

const RANGE_DAYS: Record<CoinRange, number> = { '7d': 7, '30d': 30, '90d': 90 };

export type HistoryPoint = {
  ts: Date;
  price: number;
};

export type CoinDetail = {
  coin: LatestPrice;
  range: CoinRange;
  history: HistoryPoint[];
  /** Percent change across the window; null when there's no baseline point. */
  changePct: number | null;
  /** Missing hourly buckets in the window — honest coverage, not interpolated. */
  missingHours: number;
};

/** Coerce an untrusted `?range=` value to a known range; default 30d. */
export function parseRange(value: string | string[] | undefined): CoinRange {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === '7d' || raw === '30d' || raw === '90d' ? raw : '30d';
}

/** Hourly points for 7d, daily closes for the longer ranges. */
async function getHistory(
  assetId: number,
  range: CoinRange,
  from: Date,
  to: Date,
): Promise<HistoryPoint[]> {
  if (range === '7d') {
    const points = await getHourlyRange(assetId, from, to);
    return points.map((point) => ({ ts: point.bucketTs, price: point.price }));
  }
  const candles = await getDailySeries(assetId, from, to);
  return candles.map((candle) => ({ ts: candle.period, price: candle.close }));
}

/**
 * Assemble one coin's detail view: metadata + a price series for the window
 * (hourly for 7d, daily close for 30d/90d), the window change, and the hourly
 * gap count. Returns null when the symbol isn't a tracked coin with data.
 */
export async function getCoinDetail(
  symbol: string,
  range: CoinRange,
): Promise<CoinDetail | null> {
  const latest = await getLatestPrices();
  const coin = latest.find(
    (candidate) => candidate.symbol.toLowerCase() === symbol.toLowerCase(),
  );
  if (coin === undefined) {
    return null;
  }

  const to = new Date();
  const from = new Date(to.getTime() - RANGE_DAYS[range] * DAY_MS);

  const [history, gaps] = await Promise.all([
    getHistory(coin.assetId, range, from, to),
    getGapReport(coin.assetId, from, to),
  ]);

  const baseline = history[0];
  const changePct =
    baseline && baseline.price > 0
      ? ((coin.price - baseline.price) / baseline.price) * 100
      : null;

  return { coin, range, history, changePct, missingHours: gaps.length };
}
