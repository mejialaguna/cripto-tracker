import type { ReactNode } from 'react';

import Link from 'next/link';

import { ChatPanel } from '@/components/chat/chat-panel';
import { env } from '@/env';
import { NEWS_SEARCHES_PER_MINUTE } from '@/lib/ai/chat/contract';
import { isChatEnabled } from '@/lib/ai/chat/enabled';
import { isNewsEnabled } from '@/lib/news/enabled';

import type { Metadata } from 'next';

// Whether the AI is on is a runtime setting, so don't freeze it at build time.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Ask — Cripto Tracker',
};

export default function AskPage(): ReactNode {
  const hasNews = isNewsEnabled();
  return (
    <main className='relative z-10 mx-auto min-h-screen max-w-3xl px-5 py-12 sm:px-8 sm:py-16'>
      <Link
        href='/'
        className='font-mono text-xs uppercase tracking-widest text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-signal'
      >
        ← Market
      </Link>

      <header className='rise mt-6 border-b border-line pb-5'>
        <p className='font-mono text-xs uppercase tracking-[0.3em] text-signal'>
          AI Assistant
        </p>
        <h1 className='mt-2 font-display text-4xl leading-none text-ink sm:text-5xl'>
          Ask the <span className='italic text-muted'>Ledger</span>
        </h1>
        <p className='mt-3 max-w-2xl font-mono text-xs leading-relaxed text-muted'>
          An AI agent that looks up this site&apos;s own prices and prediction
          scores to answer you.{' '}
          {hasNews
            ? 'It can also search recent crypto headlines from other websites.'
            : 'It has no news.'}{' '}
          It does no math of its own.
        </p>
      </header>

      {isChatEnabled() ? (
        <>
          <aside
            aria-label='About AI answers'
            className='rise mt-6 rounded-lg border border-signal/40 bg-surface p-4 font-mono text-xs leading-relaxed text-muted'
          >
            <strong className='font-semibold text-signal'>
              AI can make mistakes.
            </strong>{' '}
            Check important facts yourself; the links under each answer show the
            data it used. The AI does not give financial advice, so please
            don&apos;t make money decisions based on its answers.
            {hasNews &&
              ' For a news search, the AI sends search words based on your question to Voyage AI, an outside service.'}
          </aside>
          <ChatPanel hasNews={hasNews} />
        </>
      ) : (
        <div className='rise mt-8 rounded-xl border border-dashed border-line bg-surface/50 p-10 text-center'>
          <p className='font-display text-xl text-ink'>
            The AI is switched off
          </p>
          <p className='mt-2 font-mono text-sm text-muted'>
            Prices and predictions still work.
          </p>
        </div>
      )}

      <footer className='mt-12 border-t border-line pt-4 font-mono text-[11px] leading-relaxed text-faint'>
        Up to {env.AI_VISITOR_DAILY_QUESTIONS} questions per visitor per day,
        under one daily spending cap ·{' '}
        {hasNews &&
          `up to ${NEWS_SEARCHES_PER_MINUTE} news searches per minute for the whole site · `}
        AI answers can be wrong · not financial advice.
      </footer>
    </main>
  );
}
