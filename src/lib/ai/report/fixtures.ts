import type { FoundStory } from '@/lib/news/used-stories';

import type { ReportFacts } from './facts';

/** Test data: one coin, two models. */
export const REPORT_FACTS: ReportFacts = {
  coins: [
    {
      symbol: 'BTC',
      name: 'Bitcoin',
      asOf: new Date('2026-12-23T00:00:00Z'),
      price: 48_719.4,
      marketCap: 980_446_376_159,
      change24hPct: -2.3456,
      change7dPct: null,
      high24h: 50_100,
      low24h: 48_500,
      high30d: 63_697.28,
      low30d: 41_334.39,
      ma50: 58_389.92,
      rsi14: 38.514,
      volatility30dPct: 3.2,
      volumeTrendPct: -27.76,
    },
  ],
  experiment: {
    coinsCompared: 1,
    coinsAhead: 1,
    perCoin: [
      {
        symbol: 'BTC',
        scored: 125,
        models: [
          { modelVersion: 'baseline-flat', correct: 40, accuracyPct: 32 },
          { modelVersion: 'logistic-v1', correct: 45, accuracyPct: 36 },
        ],
      },
    ],
  },
};

export const GOOD_DRAFT = `Bitcoin slips to $48,719 as trading cools

Bitcoin stood at $48,719 at 00:00 UTC, down 2.35% over 24 hours. Its 30-day high is $63,697.

The experimental model was right in 36% of 125 scored predictions for Bitcoin.`;

export const REPORT_STORIES: FoundStory[] = [
  {
    id: 1,
    url: 'https://news.example/etf',
    title: 'Bitcoin funds lose $902 million',
    outlet: 'Example Times',
    summary: 'Investors keep leaving.',
    publishedAt: new Date('2026-12-22T18:00:00Z'),
  },
  {
    id: 2,
    url: 'https://news.example/theft',
    title: 'Hackers steal coins',
    outlet: 'Harbor Daily',
    summary: null,
    publishedAt: new Date('2026-12-22T12:00:00Z'),
  },
];

export const GOOD_NEWS_DRAFT = `${GOOD_DRAFT}

Example Times reports that investors are leaving Bitcoin funds.

Used stories: 1`;
