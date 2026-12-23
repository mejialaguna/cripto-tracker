import type { LatestPrice, PricePoint } from '@/lib/prices/read';

const HOUR_MS = 60 * 60 * 1000;

/**
 * Percent change to `latest` since exactly `hours` before it; null when that hour
 * was not recorded. The pages, the chat and the daily report all use this, so they
 * show the same figures.
 */
export function changeSince(
  latest: Pick<LatestPrice, 'bucketTs' | 'price'>,
  points: readonly Pick<PricePoint, 'bucketTs' | 'price'>[],
  hours: number,
): number | null {
  const start = latest.bucketTs.getTime() - hours * HOUR_MS;
  const base = points.find(({ bucketTs }) => bucketTs.getTime() === start);
  return base === undefined || base.price <= 0
    ? null
    : ((latest.price - base.price) / base.price) * 100;
}
