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
    <main className='mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center gap-4 text-center'>
      <h1 className='font-display text-4xl font-medium text-ink'>
        Couldn&apos;t load this page.
      </h1>
      <p className='max-w-md text-muted'>
        The data is temporarily unavailable. This usually clears on a retry.
      </p>
      <button
        type='button'
        onClick={reset}
        className='mt-2 min-h-11 cursor-pointer rounded-lg bg-signal px-5 font-semibold text-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal'
      >
        Try again
      </button>
    </main>
  );
}
