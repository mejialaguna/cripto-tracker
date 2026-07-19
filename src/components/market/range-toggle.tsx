import type { ReactNode } from 'react';

import Link from 'next/link';

import { COIN_RANGES } from '@/lib/prices/detail';
import type { CoinRange } from '@/lib/prices/detail';

type RangeToggleProps = {
  symbol: string;
  active: CoinRange;
};

/** Segmented range switcher — plain links on `?range=`, no client state. */
export function RangeToggle({ symbol, active }: RangeToggleProps): ReactNode {
  const slug = symbol.toLowerCase();

  return (
    <div className='inline-flex gap-1 rounded-lg border border-line bg-surface p-1 font-mono text-xs'>
      {COIN_RANGES.map((range) => {
        const isActive = range === active;
        return (
          <Link
            key={range}
            href={`/coin/${slug}?range=${range}`}
            aria-current={isActive ? 'page' : undefined}
            className={`rounded-md px-3 py-1 uppercase tracking-wide transition-colors focus-visible:outline-2 focus-visible:outline-signal ${
              isActive
                ? 'bg-surface-2 text-ink'
                : 'text-muted hover:text-ink'
            }`}
          >
            {range}
          </Link>
        );
      })}
    </div>
  );
}
