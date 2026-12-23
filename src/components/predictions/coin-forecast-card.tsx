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
 * The hour-ahead prediction on a coin's page: the chance of each direction (so a
 * near coin-flip reads as one) and a modeled price range. Honest by construction:
 * it says that it is an experiment, and from which hour the guess is.
 */
export function CoinForecastCard({
  forecast,
}: CoinForecastCardProps): ReactNode {
  return (
    <section className='rise mt-6 flex flex-col gap-5 rounded-xl border border-line bg-surface p-5'>
      <header className='flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1'>
        <h2 className='text-lg font-semibold text-ink'>
          Guess for the next hour
        </h2>
        <Link
          href='/predictions'
          className='text-signal underline underline-offset-2 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-signal'
        >
          See how often it is right
        </Link>
      </header>

      {forecast === null ? (
        <p className='text-muted'>
          Not enough recent hourly data to predict yet. Forecasts resume once
          the collector runs continuously.
        </p>
      ) : (
        <div className='grid gap-x-12 gap-y-6 md:grid-cols-2'>
          <ul className='flex flex-col gap-3'>
            {ORDER.map((direction) => {
              const percent = `${(forecast.probabilities[direction] * 100).toFixed(0)}%`;
              return (
                <li key={direction} className='flex items-center gap-3.5'>
                  <span className='w-12 text-ink'>
                    {DIRECTION_LABEL[direction]}
                  </span>
                  <span className='h-3 flex-1 overflow-hidden rounded-full bg-surface-2'>
                    <span
                      className={`block h-full rounded-full bg-current ${DIRECTION_STYLE[direction].textClass}`}
                      style={{ width: percent }}
                    />
                  </span>
                  <span className='w-11 text-right font-semibold tabular-nums text-ink'>
                    {percent}
                  </span>
                </li>
              );
            })}
          </ul>

          <div>
            <p className='text-sm text-muted'>Guessed price in one hour</p>
            <p className='text-3xl font-medium tabular-nums text-ink'>
              {formatPrice(forecast.targetPrice)}
            </p>
            <p className='tabular-nums text-muted'>
              Between {formatPrice(forecast.targetLow)} and{' '}
              {formatPrice(forecast.targetHigh)}
            </p>
          </div>
        </div>
      )}

      <p className='border-t border-line pt-3.5 text-sm text-muted'>
        An experiment: the next hour is close to a coin flip. Not financial
        advice.
        {forecast !== null &&
          ` Made from the price of ${formatUpdated(forecast.asOf)}, ${formatPrice(forecast.basePrice)}.`}
      </p>
    </section>
  );
}
