import type { ReactNode } from 'react';

import { Skeleton } from '@/components/skeleton';

// The first three questions take two lines on a phone.
const SUGGESTIONS = [
  'h-16.5 w-104 sm:h-11',
  'h-16.5 w-88 sm:h-11',
  'h-16.5 w-96 sm:h-11',
  'h-11 w-84',
];

export default function AskLoading(): ReactNode {
  return (
    <main aria-busy='true'>
      <div className='max-w-3xl'>
        <Skeleton className='h-9 w-44' />
        <Skeleton className='mt-3 h-24 w-full sm:h-12' />
        <Skeleton className='mt-6 h-43.5 w-full sm:h-23.5' />

        <div className='mt-12 flex flex-col gap-2'>
          {SUGGESTIONS.map((size) => (
            <Skeleton key={size} className={`max-w-full ${size}`} />
          ))}
        </div>
        <div className='mt-6 flex gap-3'>
          <Skeleton className='h-12.5 flex-1' />
          <Skeleton className='h-12.5 w-20' />
        </div>
      </div>

      <span className='sr-only'>Loading the chat…</span>
    </main>
  );
}
