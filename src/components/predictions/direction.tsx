import type { ReactNode } from 'react';

import type { Direction } from '@/lib/predictions/baselines';

export const DIRECTION_STYLE: Record<
  Direction,
  { textClass: string; arrow: string }
> = {
  up: { textClass: 'text-up', arrow: '▲' },
  down: { textClass: 'text-down', arrow: '▼' },
  flat: { textClass: 'text-faint', arrow: '◆' },
};

/** Drop the `baseline-` prefix for display, and write `ai-model-2` in words. */
export function modelLabel(modelVersion: string): string {
  return modelVersion
    .replace(/^baseline-/, '')
    .replace(/^ai-model-?/, 'AI model ')
    .trim();
}

export function DirectionBadge({
  direction,
}: {
  direction: Direction;
}): ReactNode {
  const { textClass, arrow } = DIRECTION_STYLE[direction];
  return (
    <span className={`font-mono ${textClass}`}>
      <span aria-hidden='true'>{arrow}</span> {direction}
    </span>
  );
}
