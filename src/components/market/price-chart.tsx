import type { ReactNode } from 'react';

import { formatShortDate } from '@/lib/format';
import type { HistoryPoint } from '@/lib/prices/detail';

type PriceChartProps = {
  points: HistoryPoint[];
  /** Stroke/fill colour (a CSS var) for the trend line. */
  color: string;
  /** Human label for the accessible chart summary, e.g. `30d`. */
  rangeLabel: string;
};

const WIDTH = 820;
const HEIGHT = 280;
const PAD_TOP = 18;
const PAD_BOTTOM = 30;
const PAD_X = 8;

/**
 * A fuller price line for the detail page: area fill, min/max guide lines, and
 * date endpoints. Points are evenly spaced by index; the honest gap count is
 * surfaced separately on the page rather than drawn as breaks.
 */
export function PriceChart({
  points,
  color,
  rangeLabel,
}: PriceChartProps): ReactNode {
  const first = points[0];
  const last = points[points.length - 1];
  if (points.length < 2 || first === undefined || last === undefined) {
    return (
      <div className='flex h-48 items-center justify-center rounded-lg border border-line bg-surface text-sm text-muted'>
        Not enough data to chart this range.
      </div>
    );
  }

  const prices = points.map((point) => point.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = max - min || 1;

  const plotWidth = WIDTH - PAD_X * 2;
  const plotHeight = HEIGHT - PAD_TOP - PAD_BOTTOM;
  const step = plotWidth / (points.length - 1);

  const coords = points.map((point, index) => {
    const x = PAD_X + index * step;
    const y = PAD_TOP + (1 - (point.price - min) / span) * plotHeight;
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });

  const line = `M${coords.join(' L')}`;
  const baseY = PAD_TOP + plotHeight;
  const area = `${line} L${(PAD_X + plotWidth).toFixed(2)},${baseY} L${PAD_X},${baseY} Z`;

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className='h-auto w-full'
      role='img'
      aria-label={`Price history over the ${rangeLabel} window`}
    >
      <defs>
        <linearGradient id='chart-fill' x1='0' y1='0' x2='0' y2='1'>
          <stop offset='0%' stopColor={color} stopOpacity='0.2' />
          <stop offset='100%' stopColor={color} stopOpacity='0' />
        </linearGradient>
      </defs>

      <line
        x1={PAD_X}
        y1={PAD_TOP}
        x2={WIDTH - PAD_X}
        y2={PAD_TOP}
        className='stroke-line'
        strokeDasharray='3 5'
      />
      <line
        x1={PAD_X}
        y1={baseY}
        x2={WIDTH - PAD_X}
        y2={baseY}
        className='stroke-line'
        strokeDasharray='3 5'
      />

      <path d={area} fill='url(#chart-fill)' />
      <path
        d={line}
        fill='none'
        stroke={color}
        strokeWidth='2'
        strokeLinejoin='round'
        strokeLinecap='round'
        vectorEffect='non-scaling-stroke'
      />

      <text x={PAD_X} y={HEIGHT - 10} className='fill-faint font-mono text-[11px]'>
        {formatShortDate(first.ts)}
      </text>
      <text
        x={WIDTH - PAD_X}
        y={HEIGHT - 10}
        textAnchor='end'
        className='fill-faint font-mono text-[11px]'
      >
        {formatShortDate(last.ts)}
      </text>
    </svg>
  );
}
