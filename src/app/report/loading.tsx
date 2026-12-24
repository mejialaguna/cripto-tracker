import type { ReactNode } from 'react';

import { Skeleton } from '@/components/skeleton';

const PARAGRAPH_KEYS = ['a', 'b', 'c', 'd', 'e'];

export default function ReportLoading(): ReactNode {
  return (
    <main aria-busy='true'>
      <div className='max-w-3xl'>
        <Skeleton className='h-9 w-48' />
        <Skeleton className='mt-3 h-42 w-full sm:h-18' />

        <div className='mt-6 rounded-xl border border-line bg-surface p-5 sm:p-8'>
          <Skeleton className='h-10 w-80 max-w-full sm:h-5' />
          <Skeleton className='mt-2 h-22.5 w-full sm:h-19' />
          <div className='mt-5 space-y-4'>
            {PARAGRAPH_KEYS.map((key) => (
              <Skeleton key={key} className='h-62 w-full sm:h-28' />
            ))}
          </div>
          <Skeleton className='mt-8 h-29 w-full sm:h-18.5' />
        </div>
      </div>

      <span className='sr-only'>Loading the daily report…</span>
    </main>
  );
}
