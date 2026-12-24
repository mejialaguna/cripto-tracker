/**
 * @jest-environment node
 */
import { env } from '@/env';
import { countLivePriceRequest } from '@/lib/ai/ledger';
import { logError } from '@/lib/log';
import { fetchLivePrices, parseLivePrices } from '@/lib/prices/live';

jest.mock('@/env', () => ({
  env: {
    COINGECKO_API_KEY: 'test-key',
    DATABASE_URL: 'postgres://user:pass@localhost/test',
  },
}));
jest.mock('@/lib/ai/ledger');
jest.mock('@/lib/log');

const coins = [
  { coingeckoId: 'bitcoin', symbol: 'BTC', name: 'Bitcoin' },
  { coingeckoId: 'ethereum', symbol: 'ETH', name: 'Ethereum' },
  { coingeckoId: 'solana', symbol: 'SOL', name: 'Solana' },
];

describe('parseLivePrices', () => {
  it('leaves out a coin that is absent or has no usable price', () => {
    expect(
      parseLivePrices(
        {
          bitcoin: { usd: 46_882.1234, last_updated_at: 1_798_052_400 },
          ethereum: { usd: null, last_updated_at: 1_798_052_400 },
        },
        coins,
      ),
    ).toEqual([
      {
        symbol: 'BTC',
        price: 46_882.1234,
        updatedAt: '2026-12-23T19:00:00.000Z',
      },
    ]);
  });

  it('rejects an answer in another shape', () => {
    expect(() => parseLivePrices({ status: 'busy' }, coins)).toThrow();
  });
});

describe('fetchLivePrices', () => {
  const now = new Date('2026-12-23T23:59:00Z');
  const fetchMock = jest.spyOn(globalThis, 'fetch');

  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(countLivePriceRequest).mockResolvedValue(true);
    fetchMock.mockResolvedValue(
      Response.json({ bitcoin: { usd: 2, last_updated_at: 1_798_052_400 } }),
    );
  });

  afterAll(() => {
    fetchMock.mockRestore();
  });

  it('counts the request on its UTC day and returns the prices', async () => {
    await expect(fetchLivePrices(now)).resolves.toMatchObject([
      { symbol: 'BTC', price: 2 },
    ]);
    expect(countLivePriceRequest).toHaveBeenCalledWith('2026-12-23', 275);
  });

  it('asks nobody without a key or after the last request of the day', async () => {
    jest.mocked(countLivePriceRequest).mockResolvedValue(false);
    await expect(fetchLivePrices(now)).resolves.toEqual([]);
    const key = jest.replaceProperty(env, 'COINGECKO_API_KEY', undefined);
    await expect(fetchLivePrices(now)).resolves.toEqual([]);
    key.restore();
    expect(countLivePriceRequest).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('logs a refused request and gives no prices', async () => {
    fetchMock.mockResolvedValue(new Response('busy', { status: 429 }));
    await expect(fetchLivePrices(now)).resolves.toEqual([]);
    expect(logError).toHaveBeenCalledTimes(1);
  });
});
