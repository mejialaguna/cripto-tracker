import './globals.css';

import type { ReactNode } from 'react';

import { Fraunces, IBM_Plex_Sans } from 'next/font/google';

import { SiteHeader } from '@/components/site/site-header';
import { THEME_SCRIPT } from '@/components/site/theme';
import { isChatEnabled } from '@/lib/ai/chat/enabled';

import type { Metadata } from 'next';

const display = Fraunces({
  subsets: ['latin'],
  variable: '--font-fraunces',
  display: 'swap',
});

const sans = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-plex',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Cripto Tracker — Market Ledger',
  description:
    'Hourly crypto prices, a daily report by AI, and guesses that are scored in public.',
  // For link previews. Next adds the title and description of the shared page, and
  // `opengraph-image.png`. On Vercel it knows the site's address by itself.
  openGraph: { siteName: 'Cripto Tracker', type: 'website' },
};

export default function RootLayout({
  children,
}: {
  children: ReactNode;
}): ReactNode {
  return (
    // The script below can set `data-theme` before React starts.
    <html
      lang='en'
      className={`${display.variable} ${sans.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className='min-h-screen antialiased'>
        <SiteHeader hasChat={isChatEnabled()} />
        <div className='mx-auto max-w-6xl px-5 pt-8 pb-10'>{children}</div>
      </body>
    </html>
  );
}
