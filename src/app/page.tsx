import type { ReactNode } from 'react';

import { LiveMarket } from '@/components/market/live-market';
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
    <main>
      {coins.length > 0 ? (
        <LiveMarket coins={coins} />
      ) : (
        <div className='rise rounded-xl border border-dashed border-line bg-surface p-10 text-center'>
          <h1 className='font-display text-2xl font-medium text-ink'>
            No observations yet
          </h1>
          <p className='mt-2 text-muted'>
            The collector hasn&apos;t recorded any prices yet. Once it runs, the
            tracked coins appear here.
          </p>
        </div>
      )}

      <footer className='mt-8 border-t border-line pt-4 text-sm text-muted'>
        <a
          href='https://www.coingecko.com'
          target='_blank'
          rel='noopener noreferrer'
          className='text-signal underline underline-offset-2 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-signal'
        >
          Data provided by CoinGecko
          <span className='sr-only'> (opens in a new tab)</span>
        </a>
        , in US dollars. Live here, saved once an hour for the other pages
        {updatedAt !== null && ` (last: ${formatUpdated(updatedAt)})`}.
        Predictions are a measured experiment, not a promise.
      </footer>
    </main>
  );
}
