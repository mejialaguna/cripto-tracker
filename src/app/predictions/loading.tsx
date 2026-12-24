import type { ReactNode } from 'react';

import { Skeleton } from '@/components/skeleton';
import { isPredictable } from '@/lib/predictions/predict';
import { TRACKED_COINS } from '@/lib/prices/tracked-coins';

const COINS = TRACKED_COINS.filter((coin) => isPredictable(coin.coingeckoId));

export default function PredictionsLoading(): ReactNode {
  return (
    <main aria-busy='true'>
      <div className='max-w-3xl'>
        <Skeleton className='h-18 w-96 max-w-full sm:h-9' />
        <Skeleton className='mt-3 h-30 w-full sm:h-18' />
      </div>

      <div className='mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2'>
        {COINS.map((coin) => (
          <div
            key={coin.symbol}
            className='flex flex-col gap-4 rounded-xl border border-line bg-surface p-5'
          >
            <div className='flex items-center gap-3 border-b border-line pb-3'>
              <Skeleton className='size-10' />
              <div>
                <Skeleton className='h-5 w-24' />
                <Skeleton className='mt-2 h-3.75 w-12' />
              </div>
            </div>
            <Skeleton className='h-38 w-full' />
            <Skeleton className='h-15 w-full sm:h-10' />
            <Skeleton className='h-42 w-full' />
            <Skeleton className='h-120 w-full sm:h-75' />
          </div>
        ))}
      </div>

      <span className='sr-only'>Loading prediction scores…</span>
    </main>
  );
}
