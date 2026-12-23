import type { ReactNode } from 'react';

import { getLatestReport } from '@/lib/ai/report/store';
import { formatLongDate, formatUpdated } from '@/lib/format';
import { isNewsEnabled } from '@/lib/news/enabled';

import type { Metadata } from 'next';

// A new report appears once a day, so don't freeze the page at build time.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Daily Report — Cripto Tracker',
};

const LINK =
  'text-signal transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-signal';

export default async function ReportPage(): Promise<ReactNode> {
  const report = await getLatestReport();
  // A saved report keeps its news after the news is turned off.
  const hasNews =
    isNewsEnabled() || (report !== null && report.sources.length > 0);

  return (
    <main>
      <header className='rise max-w-3xl'>
        <h1 className='font-display text-3xl font-medium text-ink'>
          Daily report
        </h1>
        <p className='mt-3 text-muted'>
          Once a day an AI describes this site&apos;s own prices and prediction
          scores.{' '}
          {hasNews
            ? 'It can also mention news that several outlets wrote about, but nobody checks what those stories say.'
            : 'It has no news.'}{' '}
          The app does the math, and checks the prices and percents in the text
          before it saves the report.
        </p>
      </header>

      {report !== null ? (
        <article className='rise mt-6 max-w-3xl rounded-xl border border-line bg-surface p-5 sm:p-8'>
          <p className='text-sm text-muted'>
            Written by AI ·{' '}
            <time dateTime={report.day}>
              {formatLongDate(new Date(report.day))}
            </time>{' '}
            · Prices as of {formatUpdated(report.dataAsOf)}
          </p>
          <h2 className='mt-2 font-display text-2xl leading-tight font-medium text-ink sm:text-3xl'>
            {report.headline}
          </h2>
          <div className='mt-5 space-y-4 text-[1.0625rem] leading-relaxed text-ink'>
            {report.paragraphs.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
          {report.sources.length > 0 && (
            <div className='mt-6 border-t border-line pt-4 text-sm text-muted'>
              <p>
                News stories, found with{' '}
                <a
                  href='https://www.gdeltproject.org/'
                  className={`${LINK} underline underline-offset-2`}
                >
                  The GDELT Project
                </a>
                :
              </p>
              <ul className='mt-2 flex flex-col gap-2'>
                {report.sources.map(({ label, href }) => (
                  <li key={href} className='wrap-anywhere'>
                    <a href={href} className={LINK}>
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <aside
            aria-label='About this report'
            className='mt-8 rounded-lg border border-line bg-surface-2 p-4 text-sm text-muted'
          >
            <strong className='font-semibold text-ink'>
              AI can make mistakes.
            </strong>{' '}
            Check important facts yourself. This report is not financial advice,
            so please don&apos;t make money decisions based on it.
          </aside>
        </article>
      ) : (
        <div className='rise mt-6 rounded-xl border border-dashed border-line bg-surface p-10 text-center'>
          <p className='font-display text-2xl font-medium text-ink'>
            No report yet
          </p>
          <p className='mt-2 text-muted'>
            The first one appears here after the daily job has run.
          </p>
        </div>
      )}

      <footer className='mt-10 border-t border-line pt-4 text-sm text-muted'>
        One report per UTC day, under the same daily spending cap as the chat ·
        not financial advice.
      </footer>
    </main>
  );
}
