'use client';

import type { ReactNode } from 'react';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** The menu. A coin's page belongs to the market. */
export function SiteNav({ hasChat }: { hasChat: boolean }): ReactNode {
  const pathname = usePathname();
  const pages = [
    { href: '/', label: 'Market' },
    { href: '/predictions', label: 'Predictions' },
    { href: '/report', label: 'Report' },
    ...(hasChat ? [{ href: '/ask', label: 'Ask' }] : []),
  ];

  return (
    <nav aria-label='Pages' className='flex gap-6 sm:gap-8'>
      {pages.map(({ href, label }) => {
        const isPage = pathname === href;
        const isActive =
          isPage || (href === '/' && pathname.startsWith('/coin/'));
        return (
          <Link
            key={href}
            href={href}
            aria-current={isPage ? 'page' : isActive ? 'true' : undefined}
            className={`border-b-3 py-2.5 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-signal ${
              isActive
                ? 'border-signal font-semibold text-ink'
                : 'border-transparent text-muted'
            }`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
