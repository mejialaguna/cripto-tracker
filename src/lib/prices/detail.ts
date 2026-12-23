import { changeSince } from '@/lib/prices/change';
import { highLow } from '@/lib/prices/high-low';
import type { HighLow } from '@/lib/prices/high-low';
import {
  getDailySeries,
  getGapReport,
  getHourlyRange,
  getLatestPrices,
  getPastPrices,
} from '@/lib/prices/read';
import type { Candle, LatestPrice } from '@/lib/prices/read';

const HOUR_MS = 60 * 60 * 1000;
const DAY_HOURS = 24;
const DAY_MS = DAY_HOURS * HOUR_MS;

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
  /** Hourly high and low in the window; null when it has no data. */
  extremes: HighLow | null;
  /** Percent change across the window; null when its first hour is missing. */
  changePct: number | null;
  /** Missing hourly buckets in the window — honest coverage, not interpolated. */
  missingHours: number;
};

/** Coerce an untrusted `?range=` value to a known range; default 30d. */
export function parseRange(value: string | string[] | undefined): CoinRange {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === '7d' || raw === '30d' || raw === '90d' ? raw : '30d';
}

type History = Pick<CoinDetail, 'history' | 'extremes'>;

/**
 * Chart points are daily closes. The high and low come from every hour, so they
 * can lie outside the drawn line.
 */
export function historyFromCandles(candles: readonly Candle[]): History {
  return {
    history: candles.map(({ period, close }) => ({ ts: period, price: close })),
    extremes: highLow(candles),
  };
}

/** Hourly points for 7d, daily closes for the longer ranges. */
async function getHistory(
  assetId: number,
  range: CoinRange,
  from: Date,
  to: Date,
): Promise<History> {
  if (range === '7d') {
    const points = await getHourlyRange(assetId, from, to);
    return {
      history: points.map(({ bucketTs, price }) => ({ ts: bucketTs, price })),
      extremes: highLow(
        points.map(({ price }) => ({ high: price, low: price })),
      ),
    };
  }
  return historyFromCandles(await getDailySeries(assetId, from, to));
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
  const days = RANGE_DAYS[range];
  const from = new Date(to.getTime() - days * DAY_MS);

  const [{ history, extremes }, gaps, pastPrices] = await Promise.all([
    getHistory(coin.assetId, range, from, to),
    getGapReport(coin.assetId, from, to),
    getPastPrices(coin, [days]),
  ]);

  return {
    coin,
    range,
    history,
    extremes,
    changePct: changeSince(coin, pastPrices, days * DAY_HOURS),
    missingHours: gaps.length,
  };
}
