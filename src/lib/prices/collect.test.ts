/**
 * @jest-environment node
 */
import { marketChartToRows } from './backfill';
import { hourBucket, toObservationRow } from './collect';

import type { PriceObservation } from './coingecko';

describe('hourBucket', () => {
  it('returns the start of the current hour mid-hour', () => {
    expect(hourBucket(new Date('2026-07-18T22:37:41.000Z')).toISOString()).toBe(
      '2026-07-18T22:00:00.000Z',
    );
  });

  it('keeps an exact hour boundary', () => {
    expect(hourBucket(new Date('2026-07-18T22:00:00.000Z')).toISOString()).toBe(
      '2026-07-18T22:00:00.000Z',
    );
  });

  it('files the same moment under the same hour as the backfill', () => {
    const observedAt = new Date('2026-07-18T22:01:04.000Z');
    const point = [[observedAt.getTime(), 100]];
    const [row] = marketChartToRows(
      { prices: point, market_caps: point, total_volumes: point },
      1,
    );

    expect(row?.bucketTs).toEqual(hourBucket(observedAt));
  });
});

describe('toObservationRow', () => {
  const bucketTs = new Date('2026-07-18T21:00:00.000Z');
  const observation: PriceObservation = {
    coingeckoId: 'bitcoin',
    price: 63895.5,
    marketCap: 1281658781909,
    volume24h: 42000000000,
    providerTs: new Date('2026-07-18T22:00:00.000Z'),
  };

  it('maps an observation to a row with numeric fields stringified', () => {
    expect(toObservationRow(observation, 1, bucketTs)).toEqual({
      assetId: 1,
      quoteCurrency: 'usd',
      bucketTs,
      providerTs: observation.providerTs,
      price: '63895.5',
      marketCap: '1281658781909',
      volume24h: '42000000000',
    });
  });

  it('preserves null market cap and volume as null, not strings', () => {
    const row = toObservationRow(
      { ...observation, marketCap: null, volume24h: null },
      7,
      bucketTs,
    );

    expect(row.marketCap).toBeNull();
    expect(row.volume24h).toBeNull();
    expect(row.price).toBe('63895.5');
  });
});
