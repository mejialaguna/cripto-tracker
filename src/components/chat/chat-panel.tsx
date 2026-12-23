'use client';

import type { FormEvent, ReactNode } from 'react';
import { useRef, useState } from 'react';

import Link from 'next/link';

import {
  MAX_HISTORY,
  MAX_HISTORY_ANSWER_CHARS,
  MAX_QUESTION_CHARS,
  NEWS_SEARCHES_PER_MINUTE,
  readChatResponse,
} from '@/lib/ai/chat/contract';
import type {
  ChatFailure,
  ChatRequest,
  ChatResponse,
  ChatSource,
} from '@/lib/ai/chat/contract';

import { SAVED_EXAMPLE } from './saved-example';

const SUGGESTIONS: readonly string[] = [
  'How is Bitcoin doing compared with its last 30 days?',
  'Which is more volatile right now, ETH or SOL?',
  'How accurate have the predictions been so far?',
];

const NEWS_SUGGESTION = 'What is the latest news about Ethereum?';

const FAILURE_TEXT: Record<ChatFailure, string> = {
  off: 'The AI is switched off right now.',
  bad_request: `Please ask a question of up to ${MAX_QUESTION_CHARS} characters.`,
  visitor_limit:
    'You have used all your questions for today. The limit resets at midnight UTC.',
  budget_reached:
    'The AI is done for today: this site has a daily spending cap, and it has been reached. It resets at midnight UTC. Prices and predictions still work.',
  refused: 'The AI can’t answer that one. Try a question about the coins here.',
  failed: 'Something went wrong while answering. Please try again.',
};

type Entry = {
  id: number;
  question: string;
  answer: string;
  sources: ChatSource[];
  newsLimitReached: boolean;
};

/** Any reply that isn't our own JSON (a proxy error page, say) is a failure. */
async function ask(request: ChatRequest): Promise<ChatResponse> {
  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
    });
    return readChatResponse(await response.json());
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export function ChatPanel({ hasNews }: { hasNews: boolean }): ReactNode {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [failure, setFailure] = useState<ChatFailure | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function submit(text: string): Promise<void> {
    const question = text.trim();
    if (question === '' || pending !== null) {
      return;
    }
    setPending(question);
    setFailure(null);
    setDraft('');
    // The button that was pressed is about to be removed or disabled.
    inputRef.current?.focus();

    const reply = await ask({
      question,
      history: entries.slice(-MAX_HISTORY).map((entry) => ({
        question: entry.question,
        answer: entry.answer.slice(0, MAX_HISTORY_ANSWER_CHARS),
      })),
    });
    setPending(null);
    if (reply.ok) {
      const { answer, sources, newsLimitReached } = reply;
      setEntries((current) => [
        ...current,
        { id: current.length, question, answer, sources, newsLimitReached },
      ]);
    } else {
      setFailure(reply.reason);
      // Give the question back, unless the visitor is already typing another.
      setDraft((current) => (current === '' ? question : current));
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void submit(draft);
  }

  return (
    <section className='rise mt-8 flex flex-col gap-6'>
      <div aria-live='polite' className='flex flex-col gap-6'>
        {entries.map((entry) => (
          <article key={entry.id} className='flex flex-col gap-3'>
            <Question text={entry.question} />
            <Answer text={entry.answer} sources={entry.sources} />
            {entry.newsLimitReached && (
              <p className='rounded-lg border border-line bg-surface p-4 font-mono text-xs leading-relaxed text-signal'>
                News search is busy: this site can search the news up to{' '}
                {NEWS_SEARCHES_PER_MINUTE} times per minute, for all visitors
                together. Ask again in a minute to include news.
              </p>
            )}
          </article>
        ))}

        {pending !== null && (
          <div className='flex flex-col gap-3'>
            <Question text={pending} />
            <p className='flex items-center gap-2 font-mono text-xs text-muted'>
              <span className='pulse-dot inline-block size-2 rounded-full bg-up' />
              Reading the data…
            </p>
          </div>
        )}

        {failure !== null && (
          <p className='rounded-lg border border-line bg-surface p-4 font-mono text-xs leading-relaxed text-down'>
            {FAILURE_TEXT[failure]}
          </p>
        )}

        {failure === 'budget_reached' && entries.length === 0 && (
          <article className='flex flex-col gap-3 rounded-xl border border-dashed border-line p-5'>
            <p className='font-mono text-xs leading-relaxed text-muted'>
              <strong className='font-semibold text-signal'>
                Saved example from {SAVED_EXAMPLE.date}.
              </strong>{' '}
              A real answer from this AI. The numbers are from that day.
            </p>
            <Question
              text={SAVED_EXAMPLE.question}
              label='Example question: '
            />
            <Answer
              text={SAVED_EXAMPLE.answer}
              sources={SAVED_EXAMPLE.sources}
            />
          </article>
        )}
      </div>

      {entries.length === 0 && pending === null && (
        <ul className='flex flex-col items-start gap-2'>
          {[...SUGGESTIONS, ...(hasNews ? [NEWS_SUGGESTION] : [])].map(
            (suggestion) => (
              <li key={suggestion}>
                <button
                  type='button'
                  onClick={() => void submit(suggestion)}
                  className='cursor-pointer rounded-lg border border-line bg-surface px-4 py-2 text-left font-mono text-xs text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-signal'
                >
                  {suggestion}
                </button>
              </li>
            ),
          )}
        </ul>
      )}

      <form onSubmit={handleSubmit} className='flex gap-3'>
        <label htmlFor='question' className='sr-only'>
          Your question
        </label>
        <input
          ref={inputRef}
          id='question'
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={MAX_QUESTION_CHARS}
          autoComplete='off'
          placeholder='Ask about a coin or the predictions'
          className='min-w-0 flex-1 rounded-lg border border-faint bg-surface px-4 py-3 font-mono text-sm text-ink placeholder:text-faint focus-visible:outline-2 focus-visible:outline-signal'
        />
        <button
          type='submit'
          disabled={pending !== null || draft.trim() === ''}
          className='cursor-pointer rounded-lg border border-line bg-surface-2 px-5 py-3 font-mono text-xs uppercase tracking-widest text-signal transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-signal disabled:cursor-not-allowed disabled:text-faint'
        >
          Ask
        </button>
      </form>
    </section>
  );
}

function Question({
  text,
  label = 'You asked: ',
}: {
  text: string;
  label?: string;
}): ReactNode {
  return (
    <p className='wrap-anywhere font-display text-lg text-ink'>
      <span className='sr-only'>{label}</span>
      {text}
    </p>
  );
}

function Answer({
  text,
  sources,
}: {
  text: string;
  sources: readonly ChatSource[];
}): ReactNode {
  // Our own pages start with a slash; news stories are on other websites.
  const pages = sources.filter(({ href }) => href.startsWith('/'));
  const stories = sources.filter(({ href }) => !href.startsWith('/'));
  return (
    <div className='rounded-xl border border-line bg-surface p-5'>
      <p className='whitespace-pre-wrap wrap-anywhere font-mono text-sm leading-relaxed text-ink'>
        {text}
      </p>
      {pages.length > 0 && (
        <p className='mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3 font-mono text-[11px] text-faint'>
          <span>Data used:</span>
          {pages.map((source) => (
            <SourceLink key={source.href} source={source} />
          ))}
        </p>
      )}
      {stories.length > 0 && (
        <div className='mt-4 border-t border-line pt-3 font-mono text-[11px] leading-relaxed text-faint'>
          <p>
            News stories, found with{' '}
            <SourceLink
              source={{
                label: 'The GDELT Project',
                href: 'https://www.gdeltproject.org/',
              }}
              inSentence
            />
            :
          </p>
          <ul className='mt-2 flex flex-col gap-2'>
            {stories.map((source) => (
              <li key={source.href} className='wrap-anywhere'>
                <SourceLink source={source} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function SourceLink({
  source,
  inSentence = false,
}: {
  source: ChatSource;
  /** Between words, colour alone does not show that it is a link. */
  inSentence?: boolean;
}): ReactNode {
  return (
    <Link
      href={source.href}
      // Leaving this page would lose the conversation.
      target='_blank'
      rel='noopener noreferrer'
      className={`text-signal transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-signal ${inSentence ? 'underline underline-offset-2' : ''}`}
    >
      {source.label}
      <span className='sr-only'> (opens in a new tab)</span>
    </Link>
  );
}
