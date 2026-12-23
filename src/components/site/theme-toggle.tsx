'use client';

import type { ReactNode } from 'react';

import { THEME_KEY } from './theme';

import type { Theme } from './theme';

/** The mode on the screen now: the visitor's choice, or else the device's. */
function currentTheme(): Theme {
  const chosen = document.documentElement.dataset.theme;
  if (chosen === 'light' || chosen === 'dark') {
    return chosen;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function switchTheme(): void {
  const next: Theme = currentTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // Storage is blocked: the choice lasts until the page is loaded again.
  }
}

/** CSS picks the icon, because the server can't know the visitor's mode. */
export function ThemeToggle(): ReactNode {
  return (
    <button
      type='button'
      onClick={switchTheme}
      aria-label='Switch between light and dark mode'
      className='flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-line bg-bg text-ink transition-colors hover:border-signal focus-visible:outline-2 focus-visible:outline-signal'
    >
      <svg
        viewBox='0 0 24 24'
        fill='none'
        stroke='currentColor'
        strokeWidth='2'
        strokeLinecap='round'
        strokeLinejoin='round'
        aria-hidden
        className='size-5'
      >
        <path
          className='dark:hidden'
          d='M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z'
        />
        <g className='hidden dark:inline'>
          <circle cx='12' cy='12' r='4' />
          <path d='M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4' />
        </g>
      </svg>
    </button>
  );
}
