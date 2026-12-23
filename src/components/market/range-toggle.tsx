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
    <div className='inline-flex gap-1 rounded-xl bg-surface-2 p-1'>
      {COIN_RANGES.map((range) => {
        const isActive = range === active;
        return (
          <Link
            key={range}
            href={`/coin/${slug}?range=${range}`}
            aria-current={isActive ? 'page' : undefined}
            className={`rounded-lg px-2 py-2.5 whitespace-nowrap sm:px-4 leading-6 transition-colors focus-visible:outline-2 focus-visible:outline-signal ${
              isActive
                ? 'bg-surface font-semibold text-ink'
                : 'text-muted hover:text-ink'
            }`}
          >
            {range.replace('d', ' days')}
          </Link>
        );
      })}
    </div>
  );
}
