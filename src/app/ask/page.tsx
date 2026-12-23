import type { ReactNode } from 'react';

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
    <main>
      <header className='rise max-w-3xl'>
        <h1 className='font-display text-3xl font-medium text-ink'>
          Ask the AI
        </h1>
        <p className='mt-3 text-muted'>
          An AI agent that looks up this site&apos;s own prices and prediction
          scores to answer you.{' '}
          {hasNews
            ? 'It can also search recent crypto headlines from other websites.'
            : 'It has no news.'}{' '}
          It does no math of its own.
        </p>
      </header>

      {isChatEnabled() ? (
        <div className='max-w-3xl'>
          <aside
            aria-label='About AI answers'
            className='rise mt-6 rounded-lg border border-line bg-surface p-4 text-sm text-muted'
          >
            <strong className='font-semibold text-ink'>
              AI can make mistakes.
            </strong>{' '}
            Check important facts yourself; the links under each answer show the
            data it used. The AI does not give financial advice, so please
            don&apos;t make money decisions based on its answers.
            {hasNews &&
              ' For a news search, the AI sends search words based on your question to an outside AI service.'}
          </aside>
          <ChatPanel hasNews={hasNews} />
        </div>
      ) : (
        <div className='rise mt-6 rounded-xl border border-dashed border-line bg-surface p-10 text-center'>
          <p className='font-display text-2xl font-medium text-ink'>
            The AI is switched off
          </p>
          <p className='mt-2 text-muted'>Prices and predictions still work.</p>
        </div>
      )}

      <footer className='mt-10 border-t border-line pt-4 text-sm text-muted'>
        Up to {env.AI_VISITOR_DAILY_QUESTIONS} questions per visitor per day,
        under one daily spending cap ·{' '}
        {hasNews &&
          `up to ${NEWS_SEARCHES_PER_MINUTE} news searches per minute for the whole site · `}
        AI answers can be wrong · not financial advice.
      </footer>
    </main>
  );
}
