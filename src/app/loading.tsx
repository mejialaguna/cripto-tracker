import type { ReactNode } from 'react';

import { Skeleton } from '@/components/skeleton';

const CARD_KEYS = ['a', 'b', 'c', 'd', 'e', 'f'];

export default function DashboardLoading(): ReactNode {
  return (
    <main aria-busy='true'>
      {/* As high as the title, the status and the hint of `LiveMarket`. */}
      <div className='flex h-27 flex-col gap-2 sm:h-22 lg:h-11 lg:flex-row lg:justify-between'>
        <Skeleton className='h-9 w-52' />
        <Skeleton className='h-6 w-64' />
      </div>

      <div className='mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3'>
        {CARD_KEYS.map((key) => (
          <div
            key={key}
            className='flex flex-col gap-3.5 rounded-xl border border-line bg-surface p-5'
          >
            <div className='flex items-center gap-3'>
              <Skeleton className='size-10' />
              <div className='flex-1'>
                <Skeleton className='h-4 w-20' />
                <Skeleton className='mt-2 h-3 w-12' />
              </div>
            </div>
            <Skeleton className='mb-5 h-8 w-32' />
            <Skeleton className='h-20 w-full' />
            <Skeleton className='h-8 w-full' />
          </div>
        ))}
      </div>

      <span className='sr-only'>Loading market data…</span>
    </main>
  );
}
