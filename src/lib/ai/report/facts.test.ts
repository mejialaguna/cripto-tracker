/**
 * @jest-environment node
 */
import { getAnalysisSnapshot } from '@/lib/analysis/snapshot';
import type { AnalysisSnapshot } from '@/lib/analysis/snapshot';
import { getSharedHourScores } from '@/lib/predictions/read';
import type { SharedHourScore } from '@/lib/predictions/read';
import { getHourlyRange } from '@/lib/prices/read';
import type { PricePoint } from '@/lib/prices/read';

import { buildCoinFacts, getReportFacts, buildExperiment } from './facts';

jest.mock('@/lib/analysis/snapshot');
jest.mock('@/lib/prices/read');
jest.mock('@/lib/predictions/read', () => ({
  ...jest.requireActual<object>('@/lib/predictions/read'),
  getSharedHourScores: jest.fn(),
}));

const HOUR_MS = 60 * 60 * 1000;
const asOf = new Date('2026-12-23T00:00:00Z');

const snapshot: AnalysisSnapshot = {
  coin: { assetId: 1, coingeckoId: 'bitcoin', symbol: 'BTC', name: 'Bitcoin' },
  asOf,
  price: 110,
  change24hPct: null,
  change7dPct: null,
  change30dPct: null,
  marketCap: null,
  volume24h: null,
  ma50: null,
  ma200: null,
  regime: 'insufficient_history',
  high30d: 150,
  low30d: 90,
  rangePos30dPct: null,
  high90d: null,
  low90d: null,
  rangePos90dPct: null,
  ath: null,
  drawdownFromAthPct: null,
  rsi14: null,
  volatility30dPct: null,
  volumeTrendPct: null,
  dailyCandles: 30,
  levels: [],
};

function point(hoursAgo: number, price: number): PricePoint {
  return {
    bucketTs: new Date(asOf.getTime() - hoursAgo * HOUR_MS),
    price,
    marketCap: null,
    volume24h: null,
  };
}

describe('buildCoinFacts', () => {
  it('measures changes from the exact hour and the range over 24 hours', () => {
    const facts = buildCoinFacts(snapshot, [
      point(168, 220),
      point(25, 500),
      point(24, 100),
      point(3, 95),
      point(0, 110),
    ]);

    expect(facts.change24hPct).toBeCloseTo(10);
    expect(facts.change7dPct).toBeCloseTo(-50);
    expect(facts).toMatchObject({ high24h: 110, low24h: 95, high30d: 150 });
  });

  it('gives null instead of using a nearby hour', () => {
    expect(
      buildCoinFacts(snapshot, [point(167, 220), point(23, 100)]),
    ).toMatchObject({ change24hPct: null, change7dPct: null });
  });
});

describe('buildExperiment', () => {
  it('keeps coins apart and counts only clear wins', () => {
    const score = (
      symbol: string,
      modelVersion: string,
      correct: number,
    ): SharedHourScore => ({ symbol, modelVersion, scored: 4, correct });

    const experiment = buildExperiment([
      score('BTC', 'baseline-flat', 1),
      score('BTC', 'logistic-v1', 3),
      score('ETH', 'baseline-flat', 2),
      score('ETH', 'logistic-v1', 2),
    ]);

    expect(experiment).toMatchObject({ coinsCompared: 2, coinsAhead: 1 });
    expect(experiment.perCoin[0]).toEqual({
      symbol: 'BTC',
      scored: 4,
      models: [
        { modelVersion: 'baseline-flat', correct: 1, accuracyPct: 25 },
        { modelVersion: 'logistic-v1', correct: 3, accuracyPct: 75 },
      ],
    });
  });

  it('is empty before anything is scored', () => {
    expect(buildExperiment([])).toEqual({
      coinsCompared: 0,
      coinsAhead: 0,
      perCoin: [],
    });
  });
});

describe('getReportFacts', () => {
  beforeEach(() => {
    jest.mocked(getSharedHourScores).mockResolvedValue([]);
    jest.mocked(getHourlyRange).mockResolvedValue([]);
    jest
      .mocked(getAnalysisSnapshot)
      .mockImplementation((symbol) =>
        Promise.resolve(symbol === 'BTC' ? snapshot : null),
      );
  });

  it('leaves out coins without data', async () => {
    const facts = await getReportFacts(asOf);
    expect(facts.coins.map(({ symbol }) => symbol)).toEqual(['BTC']);
  });

  it('refuses to report on old or missing prices', async () => {
    const later = new Date(asOf.getTime() + 4 * HOUR_MS);
    await expect(getReportFacts(later)).rejects.toThrow('No recent prices');

    jest.mocked(getAnalysisSnapshot).mockResolvedValue(null);
    await expect(getReportFacts(asOf)).rejects.toThrow('No recent prices');
  });
});
