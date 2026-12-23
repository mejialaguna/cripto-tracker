import type { ReactNode } from 'react';

import { CoinMark } from '@/components/market/coin-mark';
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
          <CoinMark symbol={coin.symbol} />
          <div className='leading-snug'>
            <h2 className='text-[1.0625rem] font-semibold text-ink'>
              {coin.name}
            </h2>
            <p className='text-sm text-muted'>{coin.symbol}</p>
          </div>
        </div>
        <span className='rounded-full bg-surface-2 px-3 py-1 text-sm text-muted'>
          Shadow test
        </span>
      </header>

      <div className='flex flex-col gap-2'>
        {coin.models.map((model) => (
          <div
            key={model.modelVersion}
            className='flex items-center justify-between gap-3'
          >
            <span className='text-ink'>{modelLabel(model.modelVersion)}</span>
            <span className='flex items-center gap-3 tabular-nums'>
              <span className='text-sm text-muted'>
                {model.scored}/{model.made} scored
              </span>
              <span
                className={`w-11 text-right ${
                  model.accuracyPct === null
                    ? 'text-faint'
                    : 'font-semibold text-ink'
                }`}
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
        <p className='text-sm text-muted'>
          Each percent covers all hours of that model. They started at different
          times, so compare them over the same hours
          {sharedHours > 0 ? ' below' : ', once every model has some'}.
        </p>
      )}

      {!anyScored && (
        <p className='rounded-lg border border-dashed border-line p-3 text-sm text-muted'>
          No calls scored yet. Each prediction is graded one hour later, when
          its target hour arrives — accuracy fills in after the next
          collections.
        </p>
      )}

      {sharedHours > 0 && (
        <div className='border-t border-line pt-3'>
          <p className='mb-2 font-semibold text-ink'>
            Fair comparison · same {sharedHours}{' '}
            {sharedHours === 1 ? 'hour' : 'hours'}
          </p>
          <ul className='flex flex-col gap-1.5 text-sm'>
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
          <p className='mb-2 font-semibold text-ink'>Recent calls</p>
          <ul className='flex flex-col gap-1.5 text-sm'>
            {coin.recent.map((prediction) => (
              <li
                key={`${prediction.modelVersion}-${prediction.targetBucketTs.toISOString()}`}
                className='flex flex-wrap items-center justify-between gap-x-3'
              >
                <span className='tabular-nums text-muted'>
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
