import type { ReactNode } from 'react';

import Link from 'next/link';

import { SiteNav } from './site-nav';
import { ThemeToggle } from './theme-toggle';

/** The name, the menu and the light and dark switch, on top of every page. */
export function SiteHeader({ hasChat }: { hasChat: boolean }): ReactNode {
  return (
    <header className='border-b border-line bg-surface'>
      <div className='mx-auto flex max-w-6xl flex-col gap-2 px-5 pt-4'>
        <div className='flex items-center justify-between gap-4'>
          <Link
            href='/'
            className='font-display text-[1.75rem] leading-tight font-medium text-ink focus-visible:outline-2 focus-visible:outline-signal'
          >
            Cripto <span className='text-muted italic'>Tracker</span>
          </Link>
          <ThemeToggle />
        </div>
        <SiteNav hasChat={hasChat} />
      </div>
    </header>
  );
}
