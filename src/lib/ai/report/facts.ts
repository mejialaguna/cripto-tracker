import { getAnalysisSnapshot } from '@/lib/analysis/snapshot';
import type { AnalysisSnapshot } from '@/lib/analysis/snapshot';
import { LOGISTIC_VERSION } from '@/lib/predictions/model-backtest';
import { accuracyPct, getSharedHourScores } from '@/lib/predictions/read';
import type { ModelScore, SharedHourScore } from '@/lib/predictions/read';
import { highLow } from '@/lib/prices/high-low';
import { getHourlyRange } from '@/lib/prices/read';
import type { PricePoint } from '@/lib/prices/read';
import { TRACKED_COINS } from '@/lib/prices/tracked-coins';

/**
 * Everything the daily report may say. The app computes every number here; the
 * model only puts them into words.
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_HOURS = 24;
const WEEK_HOURS = 7 * DAY_HOURS;

/** Older prices mean collection is broken, which is not a market report. */
const MAX_AGE_HOURS = 3;

export type CoinFacts = Pick<
  AnalysisSnapshot,
  | 'asOf'
  | 'price'
  | 'marketCap'
  | 'high30d'
  | 'low30d'
  | 'ma50'
  | 'rsi14'
  | 'volatility30dPct'
  | 'volumeTrendPct'
> & {
  symbol: string;
  name: string;
  change24hPct: number | null;
  change7dPct: number | null;
  high24h: number | null;
  low24h: number | null;
};

export type CoinScores = {
  symbol: string;
  /** Hours counted, the same ones for every model. */
  scored: number;
  models: Pick<ModelScore, 'modelVersion' | 'correct' | 'accuracyPct'>[];
};

export type ReportFacts = {
  coins: CoinFacts[];
  /** Per coin, never one total: a total hides that the coins differ (spec §7). */
  experiment: {
    coinsCompared: number;
    /** Coins where the experimental model beats every simple rule. */
    coinsAhead: number;
    perCoin: CoinScores[];
  };
};

/** Change since exactly `hours` ago; null when that hour was not recorded. */
function changeSince(
  { asOf, price }: Pick<AnalysisSnapshot, 'asOf' | 'price'>,
  points: readonly PricePoint[],
  hours: number,
): number | null {
  const start = asOf.getTime() - hours * HOUR_MS;
  const base = points.find(({ bucketTs }) => bucketTs.getTime() === start);
  return base === undefined || base.price <= 0
    ? null
    : ((price - base.price) / base.price) * 100;
}

/** `points` are the coin's hourly prices for the 7 days up to `asOf`. */
export function buildCoinFacts(
  snapshot: AnalysisSnapshot,
  points: readonly PricePoint[],
): CoinFacts {
  const dayStart = snapshot.asOf.getTime() - DAY_HOURS * HOUR_MS;
  const day = highLow(
    points
      .filter(({ bucketTs }) => bucketTs.getTime() >= dayStart)
      .map(({ price }) => ({ high: price, low: price })),
  );
  return {
    symbol: snapshot.coin.symbol,
    name: snapshot.coin.name,
    asOf: snapshot.asOf,
    price: snapshot.price,
    marketCap: snapshot.marketCap,
    change24hPct: changeSince(snapshot, points, DAY_HOURS),
    change7dPct: changeSince(snapshot, points, WEEK_HOURS),
    high24h: day?.high ?? null,
    low24h: day?.low ?? null,
    high30d: snapshot.high30d,
    low30d: snapshot.low30d,
    ma50: snapshot.ma50,
    rsi14: snapshot.rsi14,
    volatility30dPct: snapshot.volatility30dPct,
    volumeTrendPct: snapshot.volumeTrendPct,
  };
}

/** Groups the scores by coin and counts where the experiment is ahead. */
export function buildExperiment(
  scores: readonly SharedHourScore[],
): ReportFacts['experiment'] {
  const coins = new Map<string, CoinScores>();
  for (const { symbol, modelVersion, scored, correct } of scores) {
    const coin = coins.get(symbol) ?? { symbol, scored, models: [] };
    coin.models.push({
      modelVersion,
      correct,
      accuracyPct: accuracyPct(correct, scored),
    });
    coins.set(symbol, coin);
  }

  const perCoin = [...coins.values()];
  return {
    coinsCompared: perCoin.length,
    // Every model of a coin has the same scored hours, so counts compare fairly.
    coinsAhead: perCoin.filter(({ models }) => {
      const own = models.find(
        (model) => model.modelVersion === LOGISTIC_VERSION,
      );
      return (
        own !== undefined &&
        models.every((model) => model === own || own.correct > model.correct)
      );
    }).length,
    perCoin,
  };
}

/** The latest price hour in the facts; null when there are no coins. */
export function latestHour({ coins }: ReportFacts): Date | null {
  return coins.reduce<Date | null>(
    (latest, { asOf }) => (latest === null || asOf > latest ? asOf : latest),
    null,
  );
}

/** Throws when the prices are missing or too old to report on. */
export async function getReportFacts(now: Date): Promise<ReportFacts> {
  const [coins, scores] = await Promise.all([
    Promise.all(
      TRACKED_COINS.map(async ({ symbol }) => {
        const snapshot = await getAnalysisSnapshot(symbol);
        if (snapshot === null) {
          return null;
        }
        const { asOf, coin } = snapshot;
        const weekAgo = new Date(asOf.getTime() - WEEK_HOURS * HOUR_MS);
        return buildCoinFacts(
          snapshot,
          await getHourlyRange(coin.assetId, weekAgo, asOf),
        );
      }),
    ),
    getSharedHourScores(),
  ]);

  const facts: ReportFacts = {
    coins: coins.filter((coin) => coin !== null),
    experiment: buildExperiment(scores),
  };
  const latest = latestHour(facts);
  if (
    latest === null ||
    now.getTime() - latest.getTime() > MAX_AGE_HOURS * HOUR_MS
  ) {
    throw new Error('No recent prices to report on');
  }
  return facts;
}
