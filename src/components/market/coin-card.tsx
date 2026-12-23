'use client';

import type { KeyboardEvent, MouseEvent, PointerEvent, ReactNode } from 'react';
import { useRef, useState } from 'react';

import Link from 'next/link';

import {
  formatCompactUsd,
  formatPercent,
  formatPrice,
  formatUpdated,
} from '@/lib/format';
import { changeSince } from '@/lib/prices/change';
import type { CoinOverview } from '@/lib/prices/overview';

import { LiveChart } from './live-chart';
import { trendStyle } from './trend';
import { useGlide } from './use-glide';

import type { Tick } from './chart-geometry';

type CoinCardProps = {
  coin: CoinOverview;
  /** Live prices newer than the saved one, oldest first. */
  live: readonly Tick[];
  isLive: boolean;
  /** Id of the text that says how to look back. */
  hintId: string;
  /** Position in the grid — drives the staggered entrance delay. */
  index: number;
};

const DAY_HOURS = 24;
const HOUR_MS = 60 * 60 * 1000;

/** A shorter move is a tap or a click, which opens the coin. */
const DRAG_PX = 6;
/** A longer touch is a look at the graph. */
const HOLD_MS = 500;

/** A short colour behind a live price that differs from the one before it. */
function flashOf(before: number | undefined, now: number | undefined): string {
  if (before === undefined || now === undefined || before === now) {
    return '';
  }
  return now > before ? 'flash-up' : 'flash-down';
}

export function CoinCard({
  coin,
  live,
  isLive,
  hintId,
  index,
}: CoinCardProps): ReactNode {
  /** The time of the point a visitor looks at: its place changes as prices arrive. */
  const [lookedAt, setLookedAt] = useState<number | null>(null);
  const pressed = useRef<{
    x: number;
    y: number;
    at: number;
    isTouch: boolean;
    dragged: boolean;
  } | null>(null);
  const saved = coin.history.map(({ bucketTs, price }) => ({
    ts: bucketTs.getTime(),
    price,
  }));
  const all = [...saved, ...live];
  const latest = all.at(-1) ?? {
    ts: coin.updatedAt.getTime(),
    price: coin.price,
  };
  // From the latest price and not the saved hour, which gets old in an open tab.
  const hour = Math.floor(latest.ts / HOUR_MS) * HOUR_MS;
  const known = all.filter(({ ts }) => ts >= hour - DAY_HOURS * HOUR_MS);
  const end = useGlide(latest);
  // Several saved hours can come at once; the moving end must not be before them.
  const ticks = [
    ...known.slice(0, -1),
    { ...end, ts: Math.max(end.ts, known.at(-2)?.ts ?? 0) },
  ];

  const place = known.findIndex(({ ts }) => ts === lookedAt);
  const selected = place === -1 ? null : place;
  const looked = selected === null ? undefined : ticks[selected];
  const changePct = changeSince(
    { bucketTs: new Date(hour), price: latest.price },
    coin.history,
    DAY_HOURS,
  );
  const { color, textClass, arrow } = trendStyle(changePct);

  function look(at: number | null): void {
    setLookedAt(at === null ? null : (known[at]?.ts ?? null));
  }

  function press(event: PointerEvent): void {
    pressed.current = {
      x: event.clientX,
      y: event.clientY,
      at: event.timeStamp,
      isTouch: event.pointerType !== 'mouse',
      dragged: false,
    };
  }

  function move(event: PointerEvent): void {
    const start = pressed.current;
    if (
      start !== null &&
      Math.hypot(event.clientX - start.x, event.clientY - start.y) > DRAG_PX
    ) {
      start.dragged = true;
    }
  }

  /** The click after a drag or a long touch must not open the coin. */
  function click(event: MouseEvent): void {
    const start = pressed.current;
    pressed.current = null;
    if (
      start !== null &&
      (start.dragged || (start.isTouch && event.timeStamp - start.at > HOLD_MS))
    ) {
      event.preventDefault();
    }
  }

  function lookWithKeys(event: KeyboardEvent): void {
    // Enter opens the coin, whatever the pointer did before.
    pressed.current = null;
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return; // Browser shortcuts, such as Alt+Left to go back.
    }
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (step !== undefined) {
      event.preventDefault();
      const from = selected ?? ticks.length - 1;
      look(Math.min(ticks.length - 1, Math.max(0, from + step)));
    } else if (event.key === 'Escape') {
      look(null);
    }
  }

  return (
    <Link
      href={`/coin/${coin.symbol.toLowerCase()}`}
      aria-label={`${coin.name} (${coin.symbol}) details`}
      aria-describedby={hintId}
      draggable={false}
      onPointerDown={press}
      onPointerMove={move}
      onClick={click}
      onKeyDown={lookWithKeys}
      onBlur={() => look(null)}
      className='rise flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 transition duration-200 hover:border-signal/40 focus-visible:outline-2 focus-visible:outline-signal'
      style={{ animationDelay: `${index * 70}ms` }}
    >
      <div className='flex items-start justify-between gap-3'>
        <div className='flex items-center gap-3'>
          <span className='flex size-9 items-center justify-center rounded-md border border-line bg-surface-2 font-display text-lg text-ink'>
            {coin.symbol.slice(0, 1)}
          </span>
          <div>
            <p className='font-mono text-sm font-medium tracking-wide text-ink'>
              {coin.symbol}
            </p>
            <p className='font-display text-sm text-muted'>{coin.name}</p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2 py-0.5 font-mono text-xs tabular-nums ${textClass}`}
        >
          <span aria-hidden='true'>{arrow}</span>
          {formatPercent(changePct)}
          <span className='text-faint'>24h</span>
        </span>
      </div>

      <div>
        <p className='font-mono text-3xl font-medium tabular-nums text-ink'>
          <span
            key={latest.ts}
            className={`-mx-1 rounded px-1 ${flashOf(known.at(-2)?.price, live.at(-1)?.price)}`}
          >
            {formatPrice((looked ?? end).price)}
          </span>
        </p>
        {/* Always there, so the card does not jump when a visitor looks back. */}
        <p
          aria-live='polite'
          className='mt-1 h-4 font-mono text-[11px] text-faint'
        >
          {looked !== undefined && (
            <>
              <span className='sr-only'>{formatPrice(looked.price)}, </span>
              {formatUpdated(new Date(looked.ts))}
            </>
          )}
        </p>
      </div>

      <LiveChart
        ticks={ticks}
        color={color}
        id={coin.symbol}
        isLive={isLive}
        selected={selected}
        onSelect={look}
      />

      <div className='grid grid-cols-2 gap-3 border-t border-line pt-3'>
        <div>
          <p className='text-[10px] uppercase tracking-widest text-faint'>
            Mkt Cap
          </p>
          <p className='font-mono text-sm tabular-nums text-muted'>
            {formatCompactUsd(coin.marketCap)}
          </p>
        </div>
        <div className='text-right'>
          <p className='text-[10px] uppercase tracking-widest text-faint'>
            Vol 24h
          </p>
          <p className='font-mono text-sm tabular-nums text-muted'>
            {formatCompactUsd(coin.volume24h)}
          </p>
        </div>
      </div>
    </Link>
  );
}
