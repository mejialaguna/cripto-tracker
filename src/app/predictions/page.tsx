import type { ReactNode } from 'react';

import { modelLabel } from '@/components/predictions/direction';
import { ScoreboardCard } from '@/components/predictions/scoreboard-card';
import {
  isPredictorEnabled,
  predictorVersion,
} from '@/lib/ai/predictor/settings';
import {
  getPublicName,
  getScoreboard,
  getSharedHourScores,
} from '@/lib/predictions/read';

import type { Metadata } from 'next';

// Live data — render per request rather than freezing at build time.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Predictions — Cripto Tracker',
};

export default async function PredictionsPage(): Promise<ReactNode> {
  const hasAiModel = isPredictorEnabled();
  const [scoreboard, sharedScores, learnerName] = await Promise.all([
    getScoreboard(),
    getSharedHourScores(
      hasAiModel
        ? [predictorVersion('plain'), predictorVersion('learning')]
        : [],
    ),
    hasAiModel ? getPublicName(predictorVersion('learning')) : undefined,
  ]);

  return (
    <main>
      <header className='rise max-w-3xl'>
        <h1 className='font-display text-3xl font-medium text-ink'>
          How often the guesses are right
        </h1>
        <p className='mt-3 text-muted'>
          Each model guesses the next hour&apos;s direction, and is scored when
          that hour has passed.{' '}
          {hasAiModel
            ? 'A logistic model and two AI models run'
            : 'A logistic model runs'}{' '}
          in shadow beside the naive baselines. A model is promoted{' '}
          <span className='font-semibold text-ink'>only</span> if it beats them
          per coin.
          {learnerName !== undefined &&
            ` ${modelLabel(learnerName)} also learns: it sees how its past guesses turned out, and writes itself new lessons every day.`}
        </p>
      </header>

      {scoreboard.length > 0 ? (
        <section className='mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2'>
          {scoreboard.map((coin, index) => (
            <ScoreboardCard
              key={coin.assetId}
              coin={coin}
              shared={sharedScores.filter(
                ({ symbol }) => symbol === coin.symbol,
              )}
              index={index}
            />
          ))}
        </section>
      ) : (
        <div className='rise mt-6 rounded-xl border border-dashed border-line bg-surface p-10 text-center'>
          <p className='font-display text-2xl font-medium text-ink'>
            No predictions yet
          </p>
          <p className='mt-2 text-muted'>
            The loop logs a prediction each hour when the collector runs. Once
            it has, every coin&apos;s baselines appear here.
          </p>
        </div>
      )}

      <footer className='mt-10 border-t border-line pt-4 text-sm text-muted'>
        Baselines: flat · persistence · majority. USDT (stablecoin) is excluded.
        Prediction is a measured experiment, not a promise — not financial
        advice.
      </footer>
    </main>
  );
}
