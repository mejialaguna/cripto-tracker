import type { ReactNode } from 'react';

type SparklineProps = {
  values: number[];
  /** Stroke/fill colour (a CSS colour or var), so the card owns trend semantics. */
  color: string;
  /** Unique suffix for the gradient id — SVG defs ids are document-global. */
  id: string;
};

const WIDTH = 100;
const HEIGHT = 34;

/** Decorative trend line; the numeric change beside it carries the real meaning. */
export function Sparkline({ values, color, id }: SparklineProps): ReactNode {
  const svgProps = {
    viewBox: `0 0 ${WIDTH} ${HEIGHT}`,
    preserveAspectRatio: 'none',
    className: 'h-9 w-full',
    'aria-hidden': true,
  } as const;

  if (values.length < 2) {
    return (
      <svg {...svgProps}>
        <line
          x1='0'
          y1={HEIGHT / 2}
          x2={WIDTH}
          y2={HEIGHT / 2}
          stroke={color}
          strokeOpacity='0.4'
          strokeWidth='1.5'
          vectorEffect='non-scaling-stroke'
        />
      </svg>
    );
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = WIDTH / (values.length - 1);

  const points = values.map((value, index) => {
    const x = index * step;
    const y = HEIGHT - ((value - min) / span) * (HEIGHT - 4) - 2;
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });

  const line = `M${points.join(' L')}`;
  const area = `${line} L${WIDTH},${HEIGHT} L0,${HEIGHT} Z`;
  const gradientId = `spark-${id}`;

  return (
    <svg {...svgProps}>
      <defs>
        <linearGradient id={gradientId} x1='0' y1='0' x2='0' y2='1'>
          <stop offset='0%' stopColor={color} stopOpacity='0.22' />
          <stop offset='100%' stopColor={color} stopOpacity='0' />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gradientId})`} />
      <path
        d={line}
        fill='none'
        stroke={color}
        strokeWidth='1.5'
        strokeLinejoin='round'
        strokeLinecap='round'
        vectorEffect='non-scaling-stroke'
      />
    </svg>
  );
}
