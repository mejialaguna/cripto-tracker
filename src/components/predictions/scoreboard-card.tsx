import type { ReactNode } from 'react';

import { formatUpdated } from '@/lib/format';
import type { CoinScoreboard, SharedHourScore } from '@/lib/predictions/read';

import { DirectionBadge, modelLabel } from './direction';

type ScoreboardCardProps = {
  coin: CoinScoreboard;
  /** This coin's scores over the hours that every model has; may be empty. */
  shared: readonly SharedHourScore[];
  /** Grid position — drives the staggered entrance. */
  index: number;
};

export function ScoreboardCard({
  coin,
  shared,
  index,
}: ScoreboardCardProps): ReactNode {
  const sharedHours = shared[0]?.scored ?? 0;
  const anyScored = coin.models.some((model) => model.scored > 0);

  return (
    <section
      className='rise flex flex-col gap-4 rounded-xl border border-line bg-surface p-5'
      style={{ animationDelay: `${index * 70}ms` }}
    >
      <header className='flex items-center justify-between gap-3 border-b border-line pb-3'>
        <div className='flex items-center gap-3'>
          <span className='flex size-9 items-center justify-center rounded-md border border-line bg-surface-2 font-display text-lg text-ink'>
            {coin.symbol.slice(0, 1)}
          </span>
          <div>
            <p className='font-mono text-sm font-medium tracking-wide text-ink'>
              {coin.symbol}
            </p>
            <p className='font-display text-sm text-muted'>{coin.name}</p>
          </div>
        </div>
        <span className='rounded-full border border-line bg-surface-2 px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-faint'>
          Shadow test
        </span>
      </header>

      <div className='flex flex-col gap-2'>
        {coin.models.map((model) => (
          <div
            key={model.modelVersion}
            className='flex items-center justify-between gap-3 font-mono text-sm'
          >
            <span className='text-ink'>{modelLabel(model.modelVersion)}</span>
            <span className='flex items-center gap-3 tabular-nums'>
              <span className='text-faint'>
                {model.scored}/{model.made} scored
              </span>
              <span
                className={
                  model.accuracyPct === null ? 'text-faint' : 'text-signal'
                }
              >
                {model.accuracyPct === null
                  ? '—'
                  : `${model.accuracyPct.toFixed(0)}%`}
              </span>
            </span>
          </div>
        ))}
      </div>

      {anyScored && (
        <p className='font-mono text-[11px] leading-relaxed text-faint'>
          Each percent covers all hours of that model. They started at different
          times, so compare them over the same hours
          {sharedHours > 0 ? ' below' : ', once every model has some'}.
        </p>
      )}

      {!anyScored && (
        <p className='rounded-lg border border-dashed border-line bg-surface-2/50 p-3 font-mono text-xs leading-relaxed text-muted'>
          No calls scored yet. Each prediction is graded one hour later, when
          its target hour arrives — accuracy fills in after the next
          collections.
        </p>
      )}

      {sharedHours > 0 && (
        <div className='border-t border-line pt-3'>
          <p className='mb-2 text-[10px] uppercase tracking-widest text-faint'>
            Fair comparison · same {sharedHours}{' '}
            {sharedHours === 1 ? 'hour' : 'hours'}
          </p>
          <ul className='flex flex-col gap-1.5 font-mono text-xs'>
            {shared.map(({ modelVersion, correct, scored }) => (
              <li
                key={modelVersion}
                className='flex items-center justify-between gap-3'
              >
                <span className='text-muted'>{modelLabel(modelVersion)}</span>
                <span className='tabular-nums text-ink'>
                  {correct}/{scored} right
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {coin.recent.length > 0 && (
        <div className='border-t border-line pt-3'>
          <p className='mb-2 text-[10px] uppercase tracking-widest text-faint'>
            Recent calls
          </p>
          <ul className='flex flex-col gap-1.5 font-mono text-xs'>
            {coin.recent.map((prediction) => (
              <li
                key={`${prediction.modelVersion}-${prediction.targetBucketTs.toISOString()}`}
                className='flex items-center justify-between gap-2'
              >
                <span className='text-faint'>
                  {formatUpdated(prediction.targetBucketTs)}
                </span>
                <span className='flex items-center gap-2'>
                  <span className='text-muted'>
                    {modelLabel(prediction.modelVersion)}
                  </span>
                  <DirectionBadge direction={prediction.predictedClass} />
                  <span aria-hidden='true' className='text-faint'>
                    →
                  </span>
                  {prediction.actualClass === null ? (
                    <span className='text-faint'>pending</span>
                  ) : (
                    <DirectionBadge direction={prediction.actualClass} />
                  )}
                  {prediction.correct !== null && (
                    <span
                      className={prediction.correct ? 'text-up' : 'text-down'}
                    >
                      {prediction.correct ? 'hit' : 'miss'}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
