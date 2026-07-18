import './globals.css';

import type { ReactNode } from 'react';

import { Fraunces, IBM_Plex_Mono } from 'next/font/google';

import type { Metadata } from 'next';

const display = Fraunces({
  subsets: ['latin'],
  variable: '--font-fraunces',
  display: 'swap',
});

const mono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-plex',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Cripto Tracker — Market Ledger',
  description:
    'A personal crypto desk: current prices and recent history for a hand-picked set of coins.',
};

export default function RootLayout({
  children,
}: {
  children: ReactNode;
}): ReactNode {
  return (
    <html lang='en' className={`${display.variable} ${mono.variable}`}>
      <body className='min-h-screen antialiased'>{children}</body>
    </html>
  );
}
