import type { ReactNode } from 'react';

import { formatCompactUsd, formatPercent, formatPrice } from '@/lib/format';
import type { CoinOverview } from '@/lib/prices/overview';

import { Sparkline } from './sparkline';

type CoinCardProps = {
  coin: CoinOverview;
  /** Position in the grid — drives the staggered entrance delay. */
  index: number;
};

export function CoinCard({ coin, index }: CoinCardProps): ReactNode {
  const trend =
    coin.changePct === null ? 'flat' : coin.changePct >= 0 ? 'up' : 'down';
  const trendColor =
    trend === 'up'
      ? 'var(--color-up)'
      : trend === 'down'
        ? 'var(--color-down)'
        : 'var(--color-faint)';
  const trendText =
    trend === 'up' ? 'text-up' : trend === 'down' ? 'text-down' : 'text-faint';
  const arrow = trend === 'up' ? '▲' : trend === 'down' ? '▼' : '◆';

  return (
    <article
      className='rise flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 transition duration-200 hover:-translate-y-0.5 hover:border-signal/40'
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
          className={`inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2 py-0.5 font-mono text-xs tabular-nums ${trendText}`}
        >
          <span aria-hidden='true'>{arrow}</span>
          {formatPercent(coin.changePct)}
        </span>
      </div>

      <p className='font-mono text-3xl font-medium tabular-nums text-ink'>
        {formatPrice(coin.price)}
      </p>

      <Sparkline values={coin.spark} color={trendColor} id={coin.symbol} />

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
    </article>
  );
}
