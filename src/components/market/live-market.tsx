'use client';

import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';

import { useRouter } from 'next/navigation';

import type { CoinOverview } from '@/lib/prices/overview';

import { CoinCard } from './coin-card';
import { useLivePrices } from './use-live-prices';

/** The provider can pause a little; after this a price is no longer "live". */
const LIVE_FOR_MS = 5 * 60 * 1000;
const CLOCK_MS = 5_000;

/** The next hour is saved about a minute after it starts. */
const SAVED_HOUR_IS_OLD_MS = 62 * 60 * 1000;
/** When no newer hour was saved, wait this long before asking again. */
const REFRESH_AGAIN_MS = 10 * 60 * 1000;
const HINT_ID = 'look-back-hint';

/** Null until the page runs in the browser, whose clock differs from the server's. */
function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = (): void => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, CLOCK_MS);
    return (): void => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);
  return now;
}

/** Loads the newly saved hours in a page that stays open. */
function useFreshHours(savedAt: number, now: number | null): void {
  const router = useRouter();
  const refreshedAt = useRef(0);
  useEffect(() => {
    if (
      now !== null &&
      !document.hidden &&
      now - savedAt > SAVED_HOUR_IS_OLD_MS &&
      now - refreshedAt.current > REFRESH_AGAIN_MS
    ) {
      refreshedAt.current = now;
      router.refresh();
    }
  }, [now, router, savedAt]);
}

function ageOf(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return seconds < 60
    ? `${seconds} seconds ago`
    : `${Math.floor(seconds / 60)} min ago`;
}

/** The dashboard's coins: saved prices at once, live ones as they arrive. */
export function LiveMarket({
  coins,
}: {
  coins: readonly CoinOverview[];
}): ReactNode {
  const ticks = useLivePrices();
  const now = useNow();
  useFreshHours(
    Math.max(0, ...coins.map(({ updatedAt }) => updatedAt.getTime())),
    now,
  );
  const newest = Math.max(
    0,
    ...Object.values(ticks).map((list) => list.at(-1)?.ts ?? 0),
  );
  const isFresh = (ts: number): boolean =>
    now !== null && now - ts < LIVE_FOR_MS;
  const isLive = isFresh(newest);

  return (
    <>
      {/* Lines break by screen size only, so the cards never jump. */}
      <div className='flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between'>
        <h1 className='font-display text-3xl font-medium text-ink'>
          Last 24 hours
        </h1>
        <div className='text-muted lg:text-right'>
          <p className='flex items-center gap-2 lg:justify-end'>
            <span
              aria-hidden
              className={`inline-block size-2 rounded-full ${isLive ? 'pulse-dot bg-up' : 'bg-faint'}`}
            />
            {isLive
              ? `Live · price from ${ageOf((now ?? newest) - newest)}`
              : 'Hourly prices'}
          </p>
          <p id={HINT_ID} className='text-sm'>
            Drag across a graph or use the arrow keys to look back
          </p>
        </div>
      </div>
      <section className='mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3'>
        {coins.map((coin, index) => (
          <CoinCard
            key={coin.assetId}
            coin={coin}
            live={(ticks[coin.symbol] ?? []).filter(
              ({ ts }) => ts > coin.updatedAt.getTime(),
            )}
            isLive={isFresh(ticks[coin.symbol]?.at(-1)?.ts ?? 0)}
            hintId={HINT_ID}
            index={index}
          />
        ))}
      </section>
    </>
  );
}
