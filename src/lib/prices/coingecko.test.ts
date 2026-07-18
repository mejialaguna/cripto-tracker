import { parseMarkets } from './coingecko';

// Shape mirrors a real /coins/markets response (extra fields are ignored).
const fixture = [
  {
    id: 'bitcoin',
    symbol: 'btc',
    current_price: 63895,
    market_cap: 1281658781909,
    total_volume: 42_000_000_000,
    last_updated: '2026-07-17T22:00:00.000Z',
  },
  {
    id: 'ethereum',
    symbol: 'eth',
    current_price: 1836.53,
    market_cap: 221671335509,
    total_volume: 18_000_000_000,
    last_updated: '2026-07-17T22:00:00.000Z',
  },
  {
    id: 'tether',
    symbol: 'usdt',
    current_price: 0,
    market_cap: 184077505187,
    total_volume: 55_000_000_000,
    last_updated: '2026-07-17T22:00:00.000Z',
  },
];

describe('parseMarkets', () => {
  it('maps valid entries to observations in requested order', () => {
    const { observations, missing } = parseMarkets(fixture, [
      'bitcoin',
      'ethereum',
    ]);

    expect(missing).toEqual([]);
    expect(observations.map((o) => o.coingeckoId)).toEqual([
      'bitcoin',
      'ethereum',
    ]);
    const btc = observations[0];
    expect(btc?.price).toBe(63895);
    expect(btc?.marketCap).toBe(1281658781909);
    expect(btc?.providerTs).toBeInstanceOf(Date);
  });

  it('reports requested ids absent from the response as missing', () => {
    const { observations, missing } = parseMarkets(fixture, [
      'bitcoin',
      'solana',
    ]);

    expect(observations.map((o) => o.coingeckoId)).toEqual(['bitcoin']);
    expect(missing).toEqual(['solana']);
  });

  it('routes non-positive prices to missing, not observations', () => {
    const { observations, missing } = parseMarkets(fixture, ['tether']);

    expect(observations).toEqual([]);
    expect(missing).toEqual(['tether']);
  });

  it('nulls an unparseable provider timestamp instead of throwing', () => {
    const { observations } = parseMarkets(
      [{ ...fixture[0], last_updated: 'not-a-date' }],
      ['bitcoin'],
    );

    expect(observations[0]?.providerTs).toBeNull();
  });

  it('throws on a structurally invalid response', () => {
    expect(() => parseMarkets({ not: 'an array' }, ['bitcoin'])).toThrow();
  });
});
