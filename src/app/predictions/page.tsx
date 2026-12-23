import type { ReactNode } from 'react';

import Link from 'next/link';

import { ScoreboardCard } from '@/components/predictions/scoreboard-card';
import {
  isPredictorEnabled,
  predictorVersion,
} from '@/lib/ai/predictor/settings';
import { getScoreboard, getSharedHourScores } from '@/lib/predictions/read';

import type { Metadata } from 'next';

// Live data — render per request rather than freezing at build time.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Predictions — Cripto Tracker',
};

export default async function PredictionsPage(): Promise<ReactNode> {
  const hasAiModel = isPredictorEnabled();
  const [scoreboard, sharedScores] = await Promise.all([
    getScoreboard(),
    getSharedHourScores(hasAiModel ? [predictorVersion()] : []),
  ]);

  return (
    <main className='relative z-10 mx-auto min-h-screen max-w-6xl px-5 py-12 sm:px-8 sm:py-16'>
      <Link
        href='/'
        className='font-mono text-xs uppercase tracking-widest text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-signal'
      >
        ← Market
      </Link>

      <header className='rise mt-6 border-b border-line pb-5'>
        <p className='font-mono text-xs uppercase tracking-[0.3em] text-signal'>
          Measured Experiment
        </p>
        <h1 className='mt-2 font-display text-4xl leading-none text-ink sm:text-5xl'>
          Prediction <span className='italic text-muted'>Scoreboard</span>
        </h1>
        <p className='mt-3 max-w-2xl font-mono text-xs leading-relaxed text-muted'>
          Hour-ahead direction, scored out-of-sample.{' '}
          {hasAiModel
            ? 'A logistic model and an AI model run'
            : 'A logistic model runs'}{' '}
          in shadow beside the naive baselines. A model is promoted{' '}
          <span className='text-ink'>only</span> if it beats them per coin.
        </p>
      </header>

      {scoreboard.length > 0 ? (
        <section className='mt-8 grid grid-cols-1 gap-4 lg:grid-cols-2'>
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
        <div className='rise mt-8 rounded-xl border border-dashed border-line bg-surface/50 p-10 text-center'>
          <p className='font-display text-xl text-ink'>No predictions yet</p>
          <p className='mt-2 font-mono text-sm text-muted'>
            The loop logs a prediction each hour when the collector runs. Once
            it has, every coin&apos;s baselines appear here.
          </p>
        </div>
      )}

      <footer className='mt-12 border-t border-line pt-4 font-mono text-[11px] leading-relaxed text-faint'>
        Baselines: flat · persistence · majority. USDT (stablecoin) is excluded.
        Prediction is a measured experiment, not a promise — not financial
        advice.
      </footer>
    </main>
  );
}
