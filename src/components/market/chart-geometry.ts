/** Where the points of the live chart go. Pure. Positions are percents. */

export type Tick = { ts: number; price: number };

export type Position = { x: number; y: number };

/** Room above and below the line, so its ends and the dot are not cut off. */
const PAD_Y = 8;

/**
 * Points are placed by time, so a missing hour is a longer straight line and
 * not a shorter day.
 */
export function positionsOf(ticks: readonly Tick[]): Position[] {
  const first = ticks[0];
  const last = ticks.at(-1);
  if (first === undefined || last === undefined) {
    return [];
  }
  const prices = ticks.map(({ price }) => price);
  const min = Math.min(...prices);
  const span = Math.max(...prices) - min;
  const time = last.ts - first.ts || 1;
  return ticks.map(({ ts, price }) => ({
    x: ((ts - first.ts) / time) * 100,
    y:
      span === 0
        ? 50
        : 100 - PAD_Y - ((price - min) / span) * (100 - 2 * PAD_Y),
  }));
}

/** The point closest to a place between 0 (left) and 1 (right). */
export function nearestIndex(ticks: readonly Tick[], fraction: number): number {
  const target = fraction * 100;
  return positionsOf(ticks).reduce(
    (best, { x }, index, all) =>
      Math.abs(x - target) < Math.abs((all[best]?.x ?? Infinity) - target)
        ? index
        : best,
    0,
  );
}

/** The point `progress` (0 to 1) of the way from one to another, easing out. */
export function between(from: Tick, to: Tick, progress: number): Tick {
  const eased = 1 - (1 - progress) ** 3;
  return {
    ts: from.ts + (to.ts - from.ts) * eased,
    price: from.price + (to.price - from.price) * eased,
  };
}
