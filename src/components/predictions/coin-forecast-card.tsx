import type { ReactNode } from 'react';

import Link from 'next/link';

import { formatPrice, formatUpdated } from '@/lib/format';
import type { Direction } from '@/lib/predictions/baselines';
import type { CoinForecast } from '@/lib/predictions/forecast';

import { DIRECTION_STYLE } from './direction';

const DIRECTION_LABEL: Record<Direction, string> = {
  up: 'Up',
  flat: 'Flat',
  down: 'Down',
};

const ORDER: readonly Direction[] = ['up', 'flat', 'down'];

type CoinForecastCardProps = {
  forecast: CoinForecast | null;
};

/**
 * The plain-language hour-ahead prediction on a coin's detail page: the model's
 * direction + confidence, the full probability split (so a near coin-flip reads
 * as one), and a modeled 1-hour price range. Honest by construction — labeled
 * experimental, with the `asOf` hour shown when the live tail is stale.
 */
export function CoinForecastCard({
  forecast,
}: CoinForecastCardProps): ReactNode {
  return (
    <section className='rise mt-8 flex flex-col gap-4 rounded-xl border border-line bg-surface p-5'>
      <header className='flex items-end justify-between gap-3 border-b border-line pb-3'>
        <div>
          <p className='font-mono text-[10px] uppercase tracking-[0.3em] text-signal'>
            Measured Experiment
          </p>
          <h2 className='mt-1 font-display text-lg text-ink'>
            Hour-ahead prediction
          </h2>
        </div>
        <Link
          href='/predictions'
          className='font-mono text-[11px] uppercase tracking-widest text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-signal'
        >
          Scoreboard →
        </Link>
      </header>

      {forecast === null ? (
        <p className='font-mono text-xs leading-relaxed text-muted'>
          Not enough recent hourly data to predict yet. Forecasts resume once the
          collector runs continuously.
        </p>
      ) : (
        <>
          <div className='flex items-baseline gap-3'>
            <span
              className={`font-display text-4xl ${DIRECTION_STYLE[forecast.direction].textClass}`}
            >
              <span aria-hidden='true'>
                {DIRECTION_STYLE[forecast.direction].arrow}
              </span>{' '}
              {DIRECTION_LABEL[forecast.direction]}
            </span>
            <span className='font-mono text-sm text-muted'>
              {forecast.confidencePct.toFixed(0)}% confidence
            </span>
          </div>

          <div className='flex flex-col gap-1.5'>
            {ORDER.map((direction) => (
              <div
                key={direction}
                className='flex items-center gap-2 font-mono text-xs'
              >
                <span
                  className={`w-9 ${DIRECTION_STYLE[direction].textClass}`}
                >
                  {DIRECTION_LABEL[direction]}
                </span>
                <span className='h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2'>
                  <span
                    className={`block h-full rounded-full bg-current ${DIRECTION_STYLE[direction].textClass}`}
                    style={{
                      width: `${(forecast.probabilities[direction] * 100).toFixed(0)}%`,
                    }}
                  />
                </span>
                <span className='w-9 text-right tabular-nums text-faint'>
                  {(forecast.probabilities[direction] * 100).toFixed(0)}%
                </span>
              </div>
            ))}
          </div>

          <div className='border-t border-line pt-3'>
            <p className='mb-1 text-[10px] uppercase tracking-widest text-faint'>
              1-hour price target
            </p>
            <p className='font-mono text-2xl tabular-nums text-ink'>
              {formatPrice(forecast.targetPrice)}
            </p>
            <p className='font-mono text-xs text-muted'>
              range {formatPrice(forecast.targetLow)} –{' '}
              {formatPrice(forecast.targetHigh)} · from{' '}
              {formatPrice(forecast.basePrice)}
            </p>
          </div>

          <p className='font-mono text-[11px] leading-relaxed text-faint'>
            Model read as of {formatUpdated(forecast.asOf)} · live updates resume
            when the collector runs continuously.
          </p>
        </>
      )}

      <p className='border-t border-line pt-3 font-mono text-[11px] leading-relaxed text-faint'>
        Experimental shadow model — hourly crypto direction is near a coin-flip.
        Not financial advice.
      </p>
    </section>
  );
}
