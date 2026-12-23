'use client';

import { useEffect, useRef, useState } from 'react';

import { between } from './chart-geometry';

import type { Tick } from './chart-geometry';

const GLIDE_MS = 1200;

/** Moves smoothly to a new point, or at once for visitors who want less motion. */
export function useGlide({ ts, price }: Tick): Tick {
  const [shown, setShown] = useState<Tick>({ ts, price });
  const from = useRef<Tick>(shown);

  useEffect(() => {
    const start = from.current;
    const target = { ts, price };
    if (start.ts === ts && start.price === price) {
      return undefined;
    }
    const duration = window.matchMedia('(prefers-reduced-motion: reduce)')
      .matches
      ? 0
      : GLIDE_MS;
    const startedAt = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const progress =
        duration === 0
          ? 1
          : Math.min(1, Math.max(0, now - startedAt) / duration);
      from.current = progress === 1 ? target : between(start, target, progress);
      setShown(from.current);
      if (progress < 1) {
        frame = requestAnimationFrame(step);
      }
    });
    return (): void => cancelAnimationFrame(frame);
  }, [ts, price]);

  return shown;
}
