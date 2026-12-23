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

const WIDTH = 100;
const HEIGHT = 100;
/** Room above and below the line, so its ends are not cut off. */
const PAD_Y = 4;

/**
 * A fuller price line for the detail page, with date endpoints. Points are evenly
 * spaced by index; the honest gap count is surfaced separately on the page rather
 * than drawn as breaks.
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
      <div className='flex h-48 items-center justify-center text-muted'>
        Not enough data to chart this range.
      </div>
    );
  }

  const prices = points.map((point) => point.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = max - min || 1;

  const step = WIDTH / (points.length - 1);
  const coords = points.map((point, index) => {
    const y = PAD_Y + (1 - (point.price - min) / span) * (HEIGHT - 2 * PAD_Y);
    return `${(index * step).toFixed(2)},${y.toFixed(2)}`;
  });
  const line = `M${coords.join(' L')}`;

  return (
    <div>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio='none'
        className='h-56 w-full sm:h-72'
        role='img'
        aria-label={`Price history over the ${rangeLabel} window`}
      >
        <path
          d={`${line} L${WIDTH},${HEIGHT} L0,${HEIGHT} Z`}
          fill={color}
          fillOpacity='0.1'
        />
        <path
          d={line}
          fill='none'
          stroke={color}
          strokeWidth='2.5'
          strokeLinejoin='round'
          strokeLinecap='round'
          vectorEffect='non-scaling-stroke'
        />
      </svg>
      <p className='mt-2 flex justify-between text-sm text-muted'>
        <span>{formatShortDate(first.ts)}</span>
        <span>{formatShortDate(last.ts)}</span>
      </p>
    </div>
  );
}
