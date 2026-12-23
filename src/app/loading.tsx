import type { ReactNode } from 'react';

import { Skeleton } from '@/components/skeleton';

const CARD_KEYS = ['a', 'b', 'c', 'd', 'e', 'f'];

export default function DashboardLoading(): ReactNode {
  return (
    <main
      aria-busy='true'
      className='relative z-10 mx-auto min-h-screen max-w-6xl px-5 py-12 sm:px-8 sm:py-16'
    >
      <div className='border-b border-line pb-5'>
        <Skeleton className='h-3 w-40' />
        <Skeleton className='mt-3 h-12 w-64 sm:w-80' />
      </div>

      {/* As high as the status and the hint, which wrap on small screens. */}
      <div className='mt-8 h-13 sm:h-9 lg:h-4'>
        <Skeleton className='h-4 w-56' />
      </div>

      <div className='mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3'>
        {CARD_KEYS.map((key) => (
          <div
            key={key}
            className='flex flex-col gap-4 rounded-xl border border-line bg-surface p-5'
          >
            <div className='flex items-center gap-3'>
              <Skeleton className='size-9' />
              <div className='flex-1'>
                <Skeleton className='h-3 w-12' />
                <Skeleton className='mt-2 h-3 w-20' />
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
