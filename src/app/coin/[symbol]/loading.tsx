import type { ReactNode } from 'react';

import { Skeleton } from '@/components/skeleton';

const STAT_KEYS = ['a', 'b', 'c', 'd'];

export default function CoinLoading(): ReactNode {
  return (
    <main
      aria-busy='true'
      className='relative z-10 mx-auto min-h-screen max-w-4xl px-5 py-12 sm:px-8 sm:py-16'
    >
      <Skeleton className='h-3 w-20' />

      <div className='mt-6 flex items-end justify-between gap-4 border-b border-line pb-6'>
        <div className='flex items-center gap-4'>
          <Skeleton className='size-12 rounded-lg' />
          <div>
            <Skeleton className='h-3 w-10' />
            <Skeleton className='mt-2 h-8 w-40' />
          </div>
        </div>
        <div className='flex flex-col items-end gap-2'>
          <Skeleton className='h-7 w-32' />
          <Skeleton className='h-3 w-20' />
        </div>
      </div>

      <div className='mt-6 flex items-center justify-between gap-4'>
        <Skeleton className='h-3 w-24' />
        <Skeleton className='h-8 w-40' />
      </div>

      <Skeleton className='mt-4 h-64 w-full rounded-lg' />

      <div className='mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4'>
        {STAT_KEYS.map((key) => (
          <Skeleton key={key} className='h-20 rounded-lg' />
        ))}
      </div>

      <span className='sr-only'>Loading coin details…</span>
    </main>
  );
}
