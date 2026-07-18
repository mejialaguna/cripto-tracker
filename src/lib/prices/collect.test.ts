/**
 * @jest-environment node
 */
import { latestClosedHour, toObservationRow } from './collect';

import type { PriceObservation } from './coingecko';

describe('latestClosedHour', () => {
  it('returns the start of the previous hour mid-hour', () => {
    expect(
      latestClosedHour(new Date('2026-07-18T22:37:41.000Z')).toISOString(),
    ).toBe('2026-07-18T21:00:00.000Z');
  });

  it('treats an exact hour boundary as that hour just closed', () => {
    expect(
      latestClosedHour(new Date('2026-07-18T22:00:00.000Z')).toISOString(),
    ).toBe('2026-07-18T21:00:00.000Z');
  });

  it('crosses the day boundary correctly', () => {
    expect(
      latestClosedHour(new Date('2026-07-18T00:12:00.000Z')).toISOString(),
    ).toBe('2026-07-17T23:00:00.000Z');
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
