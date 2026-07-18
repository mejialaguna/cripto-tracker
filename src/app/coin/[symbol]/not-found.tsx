import type { ReactNode } from 'react';

import Link from 'next/link';

export default function CoinNotFound(): ReactNode {
  return (
    <main className='relative z-10 mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center gap-4 px-5 text-center'>
      <p className='font-mono text-xs uppercase tracking-[0.3em] text-signal'>
        404 — Not tracked
      </p>
      <h1 className='font-display text-4xl text-ink sm:text-5xl'>
        That coin isn&apos;t on the desk.
      </h1>
      <p className='max-w-md font-mono text-sm leading-relaxed text-muted'>
        Cripto Tracker follows a hand-picked set of coins. Head back to the
        market for the current list.
      </p>
      <Link
        href='/'
        className='mt-2 rounded-lg border border-line bg-surface px-4 py-2 font-mono text-xs uppercase tracking-widest text-ink transition-colors hover:border-signal/40 focus-visible:outline-2 focus-visible:outline-signal'
      >
        ← Back to market
      </Link>
    </main>
  );
}
