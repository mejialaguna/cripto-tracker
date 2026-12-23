'use client';

import type { MouseEvent, PointerEvent, ReactNode } from 'react';

import { nearestIndex, positionsOf } from './chart-geometry';

import type { Tick } from './chart-geometry';

type LiveChartProps = {
  ticks: readonly Tick[];
  /** Stroke/fill colour (a CSS colour or var), so the card owns trend semantics. */
  color: string;
  /** Unique suffix for the gradient id — SVG defs ids are document-global. */
  id: string;
  isLive: boolean;
  /** The point the visitor looks at; null when none. */
  selected: number | null;
  onSelect: (index: number | null) => void;
};

/**
 * A price line to move a finger or the mouse over. A vertical swipe still scrolls.
 * It sits inside the card's link, and the card decides if a click opens the coin.
 */
export function LiveChart({
  ticks,
  color,
  id,
  isLive,
  selected,
  onSelect,
}: LiveChartProps): ReactNode {
  function select(event: PointerEvent<HTMLDivElement>): void {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    if (width > 0) {
      onSelect(nearestIndex(ticks, (event.clientX - left) / width));
    }
  }

  function release(event: PointerEvent): void {
    if (event.pointerType !== 'mouse') {
      onSelect(null);
    }
  }

  /** On Android a long touch would open the link's menu over the graph. */
  function keepMenuClosed(event: MouseEvent): void {
    const { nativeEvent } = event;
    if ('pointerType' in nativeEvent && nativeEvent.pointerType === 'touch') {
      event.preventDefault();
    }
  }

  const positions = positionsOf(ticks);
  const end = positions.at(-1);
  const cursor = selected === null ? undefined : positions[selected];
  const dot = cursor ?? end;
  const line = `M${positions.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' L')}`;
  const gradientId = `live-${id}`;

  return (
    <div
      data-testid={`chart-${id}`}
      className='relative h-20 w-full cursor-crosshair touch-pan-y select-none [-webkit-touch-callout:none]'
      onPointerDown={select}
      onPointerMove={select}
      onPointerUp={release}
      onPointerLeave={() => onSelect(null)}
      onPointerCancel={() => onSelect(null)}
      onContextMenu={keepMenuClosed}
    >
      {positions.length > 1 && (
        <svg
          viewBox='0 0 100 100'
          preserveAspectRatio='none'
          className='absolute inset-0 size-full'
          aria-hidden
        >
          <defs>
            <linearGradient id={gradientId} x1='0' y1='0' x2='0' y2='1'>
              <stop offset='0%' stopColor={color} stopOpacity='0.22' />
              <stop offset='100%' stopColor={color} stopOpacity='0' />
            </linearGradient>
          </defs>
          <path d={`${line} L100,100 L0,100 Z`} fill={`url(#${gradientId})`} />
          <path
            d={line}
            fill='none'
            stroke={color}
            strokeWidth='1.75'
            strokeLinejoin='round'
            strokeLinecap='round'
            vectorEffect='non-scaling-stroke'
          />
        </svg>
      )}
      {cursor !== undefined && (
        <span
          aria-hidden
          className='absolute inset-y-0 w-px bg-muted/60'
          style={{ left: `${cursor.x}%` }}
        />
      )}
      {dot !== undefined && (
        <span
          aria-hidden
          className='absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full'
          style={{ left: `${dot.x}%`, top: `${dot.y}%`, background: color }}
        >
          {isLive && cursor === undefined && (
            <span
              className='live-ring absolute inset-0 rounded-full'
              style={{ background: color }}
            />
          )}
        </span>
      )}
    </div>
  );
}
