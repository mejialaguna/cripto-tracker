import type { ReactNode } from 'react';

import { Skeleton } from '@/components/skeleton';

const STAT_KEYS = ['a', 'b', 'c', 'd'];

export default function CoinLoading(): ReactNode {
  return (
    <main aria-busy='true'>
      <div className='flex flex-wrap items-end justify-between gap-x-6 gap-y-2'>
        <div>
          <Skeleton className='h-6 w-12' />
          <Skeleton className='h-[2.625rem] w-44' />
        </div>
        {/* The price and its change take two lines on a phone. */}
        <Skeleton className='h-[4.375rem] w-64 sm:h-[2.625rem]' />
      </div>

      <div className='mt-6 flex flex-col gap-4 rounded-xl border border-line bg-surface p-5'>
        <Skeleton className='h-13 w-72 max-w-full' />
        <Skeleton className='h-56 w-full sm:h-72' />
        <div className='grid grid-cols-2 gap-4 border-t border-line pt-4 md:grid-cols-4'>
          {STAT_KEYS.map((key) => (
            <Skeleton key={key} className='h-12' />
          ))}
        </div>
      </div>

      <span className='sr-only'>Loading coin details…</span>
    </main>
  );
}
