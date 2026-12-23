import { changeSince } from '@/lib/prices/change';
import { highLow } from '@/lib/prices/high-low';
import {
  getDailySeries,
  getLatestPrices,
  getPastPrices,
} from '@/lib/prices/read';
import type { Candle, LatestPrice, PricePoint } from '@/lib/prices/read';

import {
  dailyReturns,
  priceLevels,
  rangePosition,
  relativeStrengthIndex,
  sampleStandardDeviation,
  simpleMovingAverage,
} from './indicators';

import type { PriceLevel } from './indicators';

const HOUR_MS = 60 * 60 * 1000;
const DAY_HOURS = 24;
const DAY_MS = DAY_HOURS * HOUR_MS;
/** Days back that the price changes are measured from. */
const CHANGE_DAYS = [1, 7, 30];
// Enough daily history to fill a 200-day MA once the series is deep enough.
const LOOKBACK_DAYS = 400;

export type MarketRegime = 'bull' | 'bear' | 'insufficient_history';

export type AnalysisSnapshot = {
  coin: {
    assetId: number;
    coingeckoId: string;
    symbol: string;
    name: string;
  };
  asOf: Date;
  price: number;
  change24hPct: number | null;
  change7dPct: number | null;
  change30dPct: number | null;
  marketCap: number | null;
  volume24h: number | null;
  ma50: number | null;
  ma200: number | null;
  regime: MarketRegime;
  high30d: number | null;
  low30d: number | null;
  rangePos30dPct: number | null;
  high90d: number | null;
  low90d: number | null;
  rangePos90dPct: number | null;
  ath: number | null;
  drawdownFromAthPct: number | null;
  rsi14: number | null;
  volatility30dPct: number | null;
  volumeTrendPct: number | null;
  /** Daily candles available — a coverage signal; MAs stay null until it's deep enough. */
  dailyCandles: number;
  levels: PriceLevel[];
};

function mean(values: number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function classifyRegime(price: number, ma200: number | null): MarketRegime {
  if (ma200 === null) {
    return 'insufficient_history';
  }
  return price > ma200 ? 'bull' : 'bear';
}

/** Candles covering exactly the last 30 and 90 days, the coin page's windows. */
export type RangeWindows = {
  last30d: readonly Candle[];
  last90d: readonly Candle[];
};

/**
 * Assemble the analysis snapshot from a coin's latest price and its daily candle
 * series (oldest → newest). Pure — no I/O — so it unit-tests with synthetic
 * candles; `getAnalysisSnapshot` supplies the real data. The 30 and 90 day ranges
 * have their own windows, because whole UTC days sliced off the series would miss
 * hours the coin page counts. `pastPrices` has the prices 1, 7 and 30 days before
 * the latest one, where they were recorded. ATH is within stored history only
 * (labelled as such downstream).
 */
export function buildAnalysisSnapshot(
  coin: LatestPrice,
  candles: Candle[],
  { last30d, last90d }: RangeWindows,
  pastPrices: readonly Pick<PricePoint, 'bucketTs' | 'price'>[],
): AnalysisSnapshot {
  const closes = candles.map((candle) => candle.close);
  const ma200 = simpleMovingAverage(closes, 200);

  const window30 = highLow(last30d);
  const window90 = highLow(last90d);
  const ath = highLow(candles)?.high ?? null;

  const volumes = candles
    .map((candle) => candle.avgVolume)
    .filter((volume): volume is number => volume !== null);
  const recentVolume = mean(volumes.slice(-7));
  const baseVolume = mean(volumes.slice(-30));
  const volumeTrendPct =
    recentVolume !== null && baseVolume !== null && baseVolume > 0
      ? ((recentVolume - baseVolume) / baseVolume) * 100
      : null;

  const volatility = sampleStandardDeviation(dailyReturns(closes).slice(-30));

  return {
    coin: {
      assetId: coin.assetId,
      coingeckoId: coin.coingeckoId,
      symbol: coin.symbol,
      name: coin.name,
    },
    asOf: coin.bucketTs,
    price: coin.price,
    change24hPct: changeSince(coin, pastPrices, DAY_HOURS),
    change7dPct: changeSince(coin, pastPrices, 7 * DAY_HOURS),
    change30dPct: changeSince(coin, pastPrices, 30 * DAY_HOURS),
    marketCap: coin.marketCap,
    volume24h: coin.volume24h,
    ma50: simpleMovingAverage(closes, 50),
    ma200,
    regime: classifyRegime(coin.price, ma200),
    high30d: window30?.high ?? null,
    low30d: window30?.low ?? null,
    rangePos30dPct:
      window30 === null
        ? null
        : rangePosition(coin.price, window30.low, window30.high),
    high90d: window90?.high ?? null,
    low90d: window90?.low ?? null,
    rangePos90dPct:
      window90 === null
        ? null
        : rangePosition(coin.price, window90.low, window90.high),
    ath,
    drawdownFromAthPct:
      ath !== null && ath > 0 ? ((coin.price - ath) / ath) * 100 : null,
    rsi14: relativeStrengthIndex(closes, 14),
    volatility30dPct: volatility === null ? null : volatility * 100,
    volumeTrendPct,
    dailyCandles: candles.length,
    levels: priceLevels(closes.slice(-90)),
  };
}

/**
 * Resolve a coin by symbol or CoinGecko id (case-insensitive) and assemble its
 * analysis snapshot from the canonical hourly series' daily rollup. Returns null
 * when the identifier isn't a tracked coin with data.
 */
export async function getAnalysisSnapshot(
  coin: string,
): Promise<AnalysisSnapshot | null> {
  const query = coin.toLowerCase();
  const latest = await getLatestPrices();
  const match = latest.find(
    (candidate) =>
      candidate.symbol.toLowerCase() === query ||
      candidate.coingeckoId.toLowerCase() === query,
  );
  if (match === undefined) {
    return null;
  }

  const to = new Date();
  const lastDays = (days: number): Promise<Candle[]> =>
    getDailySeries(match.assetId, new Date(to.getTime() - days * DAY_MS), to);
  const [candles, last30d, last90d, pastPrices] = await Promise.all([
    lastDays(LOOKBACK_DAYS),
    lastDays(30),
    lastDays(90),
    getPastPrices(match, CHANGE_DAYS),
  ]);

  return buildAnalysisSnapshot(
    match,
    candles,
    { last30d, last90d },
    pastPrices,
  );
}
