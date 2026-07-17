import type { ReactNode } from 'react';

import { Greeting } from '@/components/greeting';

export default function Home(): ReactNode {
  return (
    <main className='flex min-h-screen flex-col items-center justify-center gap-4 p-8'>
      <Greeting name='world' />
      <p className='text-sm text-gray-500'>
        Edit <code className='font-mono'>src/app/page.tsx</code> to get started.
      </p>
    </main>
  );
}
