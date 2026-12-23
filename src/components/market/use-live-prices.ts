'use client';

import { useEffect, useState } from 'react';

import { LIVE_REFRESH_SECONDS } from '@/lib/prices/live-contract';
import type { LivePricesResponse } from '@/lib/prices/live-contract';

import type { Tick } from './chart-geometry';

/**
 * A little more than the answer is shared. At the same pace, a page would ask just
 * before the shared answer ends and get the old one again.
 */
const ASK_EVERY_MS = (LIVE_REFRESH_SECONDS + 5) * 1000;

/** Live prices seen since the page opened, oldest first, by ticker. */
export type LiveTicks = Readonly<Record<string, readonly Tick[]>>;

/** Adds only prices newer than the last one, so a repeated answer changes nothing. */
export function addPrices(
  ticks: LiveTicks,
  { prices }: LivePricesResponse,
): LiveTicks {
  const fresh = prices
    .map(({ symbol, price, updatedAt }) => ({
      symbol,
      tick: { ts: Date.parse(updatedAt), price },
    }))
    .filter(({ symbol, tick }) => tick.ts > (ticks[symbol]?.at(-1)?.ts ?? 0));
  return fresh.length === 0
    ? ticks
    : {
        ...ticks,
        ...Object.fromEntries(
          fresh.map(({ symbol, tick }) => [
            symbol,
            [...(ticks[symbol] ?? []), tick],
          ]),
        ),
      };
}

/** Asks about once a minute, and only while the page is visible. */
export function useLivePrices(): LiveTicks {
  const [ticks, setTicks] = useState<LiveTicks>({});

  useEffect(() => {
    const stop = new AbortController();
    let askedAt = 0;

    async function ask(): Promise<void> {
      const now = Date.now();
      // A second less, because timers can fire a little early.
      if (document.hidden || now - askedAt < ASK_EVERY_MS - 1000) {
        return;
      }
      askedAt = now;
      try {
        const response = await fetch('/api/prices/live', {
          signal: stop.signal,
        });
        if (response.ok) {
          const body = (await response.json()) as LivePricesResponse;
          setTicks((current) => addPrices(current, body));
        }
      } catch {
        // Offline or leaving the page: the last prices stay, and their age shows.
      }
    }

    const askNow = (): void => void ask();
    askNow();
    const timer = setInterval(askNow, ASK_EVERY_MS);
    document.addEventListener('visibilitychange', askNow);
    return (): void => {
      stop.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', askNow);
    };
  }, []);

  return ticks;
}
