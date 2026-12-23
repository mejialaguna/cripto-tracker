import type { ReactNode } from 'react';

import Link from 'next/link';

/** Next's own page has fixed colours, which ignore the light and dark switch. */
export default function NotFound(): ReactNode {
  return (
    <main className='mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center gap-4 text-center'>
      <h1 className='font-display text-4xl font-medium text-ink'>
        This page doesn&apos;t exist.
      </h1>
      <p className='max-w-md text-muted'>
        The address may have a typing mistake.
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
