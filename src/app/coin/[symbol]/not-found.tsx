import type { ReactNode } from 'react';

import Link from 'next/link';

export default function CoinNotFound(): ReactNode {
  return (
    <main className='mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center gap-4 text-center'>
      <h1 className='font-display text-4xl font-medium text-ink'>
        That coin isn&apos;t on the desk.
      </h1>
      <p className='max-w-md text-muted'>
        Cripto Tracker follows a hand-picked set of coins. Head back to the
        market for the current list.
      </p>
      <Link
        href='/'
        className='mt-2 inline-flex min-h-11 items-center rounded-lg bg-signal px-5 font-semibold text-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal'
      >
        Back to market
      </Link>
    </main>
  );
}
