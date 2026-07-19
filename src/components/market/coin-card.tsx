import type { ReactNode } from 'react';

import Link from 'next/link';

import { formatCompactUsd, formatPercent, formatPrice } from '@/lib/format';
import type { CoinOverview } from '@/lib/prices/overview';

import { Sparkline } from './sparkline';
import { trendStyle } from './trend';

type CoinCardProps = {
  coin: CoinOverview;
  /** Position in the grid — drives the staggered entrance delay. */
  index: number;
};

export function CoinCard({ coin, index }: CoinCardProps): ReactNode {
  const { color, textClass, arrow } = trendStyle(coin.changePct);

  return (
    <Link
      href={`/coin/${coin.symbol.toLowerCase()}`}
      aria-label={`${coin.name} (${coin.symbol}) details`}
      className='rise flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 transition duration-200 hover:-translate-y-0.5 hover:border-signal/40 focus-visible:outline-2 focus-visible:outline-signal'
      style={{ animationDelay: `${index * 70}ms` }}
    >
      <div className='flex items-start justify-between gap-3'>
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
        <span
          className={`inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2 py-0.5 font-mono text-xs tabular-nums ${textClass}`}
        >
          <span aria-hidden='true'>{arrow}</span>
          {formatPercent(coin.changePct)}
        </span>
      </div>

      <p className='font-mono text-3xl font-medium tabular-nums text-ink'>
        {formatPrice(coin.price)}
      </p>

      <Sparkline values={coin.spark} color={color} id={coin.symbol} />

      <div className='grid grid-cols-2 gap-3 border-t border-line pt-3'>
        <div>
          <p className='text-[10px] uppercase tracking-widest text-faint'>
            Mkt Cap
          </p>
          <p className='font-mono text-sm tabular-nums text-muted'>
            {formatCompactUsd(coin.marketCap)}
          </p>
        </div>
        <div className='text-right'>
          <p className='text-[10px] uppercase tracking-widest text-faint'>
            Vol 24h
          </p>
          <p className='font-mono text-sm tabular-nums text-muted'>
            {formatCompactUsd(coin.volume24h)}
          </p>
        </div>
      </div>
    </Link>
  );
}
