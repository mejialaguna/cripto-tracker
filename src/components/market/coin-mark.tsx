import type { ReactNode } from 'react';

/** A coin's first letter, beside its name. */
export function CoinMark({ symbol }: { symbol: string }): ReactNode {
  return (
    <span
      aria-hidden='true'
      className='flex size-10 shrink-0 items-center justify-center rounded-[0.625rem] bg-surface-2 font-display text-xl text-ink'
    >
      {symbol.slice(0, 1)}
    </span>
  );
}
