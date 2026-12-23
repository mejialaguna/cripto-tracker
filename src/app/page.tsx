import type { ReactNode } from 'react';

import Link from 'next/link';

import { CoinCard } from '@/components/market/coin-card';
import { isChatEnabled } from '@/lib/ai/chat/enabled';
import { formatUpdated } from '@/lib/format';
import { getMarketOverview } from '@/lib/prices/overview';

// Live data — render per request rather than freezing at build time.
export const dynamic = 'force-dynamic';

export default async function Home(): Promise<ReactNode> {
  const coins = await getMarketOverview();
  const updatedAt = coins.reduce<Date | null>(
    (latest, coin) =>
      latest === null || coin.updatedAt > latest ? coin.updatedAt : latest,
    null,
  );

  return (
    <main className='relative z-10 mx-auto min-h-screen max-w-6xl px-5 py-12 sm:px-8 sm:py-16'>
      <header className='rise'>
        <div className='flex items-end justify-between gap-4 border-b border-line pb-5'>
          <div>
            <p className='font-mono text-xs uppercase tracking-[0.3em] text-signal'>
              Personal Crypto Desk
            </p>
            <h1 className='mt-2 font-display text-4xl leading-none text-ink sm:text-5xl lg:text-6xl'>
              Cripto <span className='italic text-muted'>Tracker</span>
            </h1>
          </div>
          <div className='hidden items-center gap-2 font-mono text-xs uppercase tracking-widest text-muted sm:flex'>
            <span className='pulse-dot inline-block size-2 rounded-full bg-up' />
            Live
          </div>
        </div>
        <div className='mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 font-mono text-[11px] uppercase tracking-widest text-faint'>
          <span>USD</span>
          <span aria-hidden='true'>·</span>
          <span>{coins.length} Assets</span>
          <span aria-hidden='true'>·</span>
          <span>Hourly</span>
          {updatedAt !== null && (
            <>
              <span aria-hidden='true'>·</span>
              <span>Upd {formatUpdated(updatedAt)}</span>
            </>
          )}
          <span aria-hidden='true'>·</span>
          <Link
            href='/predictions'
            className='text-signal transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-signal'
          >
            Predictions →
          </Link>
          <span aria-hidden='true'>·</span>
          <Link
            href='/report'
            className='text-signal transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-signal'
          >
            Daily report →
          </Link>
          {isChatEnabled() && (
            <>
              <span aria-hidden='true'>·</span>
              <Link
                href='/ask'
                className='text-signal transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-signal'
              >
                Ask the AI →
              </Link>
            </>
          )}
        </div>
      </header>

      {coins.length > 0 ? (
        <section className='mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3'>
          {coins.map((coin, index) => (
            <CoinCard key={coin.assetId} coin={coin} index={index} />
          ))}
        </section>
      ) : (
        <div className='rise mt-8 rounded-xl border border-dashed border-line bg-surface/50 p-10 text-center'>
          <p className='font-display text-xl text-ink'>No observations yet</p>
          <p className='mt-2 font-mono text-sm text-muted'>
            The collector hasn&apos;t recorded any prices yet. Once it runs, the
            tracked coins appear here.
          </p>
        </div>
      )}

      <footer className='mt-12 border-t border-line pt-4 font-mono text-[11px] leading-relaxed text-faint'>
        Prices via CoinGecko · one canonical hourly series, daily-derived ·
        prediction is a measured experiment, not a promise.
      </footer>
    </main>
  );
}
