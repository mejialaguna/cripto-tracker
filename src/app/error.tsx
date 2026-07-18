'use client';

import type { ReactNode } from 'react';

type RouteErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

// Error boundaries must be Client Components (Next.js). Catches render/data
// failures — e.g. the price database being briefly unreachable.
export default function RouteError({ reset }: RouteErrorProps): ReactNode {
  return (
    <main className='relative z-10 mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center gap-4 px-5 text-center'>
      <p className='font-mono text-xs uppercase tracking-[0.3em] text-down'>
        Something broke
      </p>
      <h1 className='font-display text-4xl text-ink sm:text-5xl'>
        Couldn&apos;t load the market.
      </h1>
      <p className='max-w-md font-mono text-sm leading-relaxed text-muted'>
        The price data is temporarily unavailable. This usually clears on a
        retry.
      </p>
      <button
        type='button'
        onClick={reset}
        className='mt-2 rounded-lg border border-line bg-surface px-4 py-2 font-mono text-xs uppercase tracking-widest text-ink transition-colors hover:border-signal/40 focus-visible:outline-2 focus-visible:outline-signal'
      >
        Try again
      </button>
    </main>
  );
}
