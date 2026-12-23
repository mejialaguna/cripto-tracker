/**
 * @jest-environment node
 */
import { fetchLivePrices } from '@/lib/prices/live';

import { GET } from './route';

jest.mock('@/lib/prices/live');

afterEach(() => {
  jest.useRealTimers();
});

describe('GET /api/prices/live', () => {
  it('asks the provider once a minute, however many visitors ask', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-23T19:00:00Z') });
    const price = {
      symbol: 'BTC',
      price: 46_882,
      updatedAt: '2026-12-23T19:00:00.000Z',
    };
    jest.mocked(fetchLivePrices).mockResolvedValue([price]);

    const [first] = await Promise.all([GET(), GET()]);
    expect(await first?.json()).toEqual({ prices: [price] });
    expect(first?.headers.get('cache-control')).toContain('s-maxage=60');
    expect(fetchLivePrices).toHaveBeenCalledTimes(1);

    jest.setSystemTime(new Date('2026-12-23T19:01:00Z'));
    await GET();
    expect(fetchLivePrices).toHaveBeenCalledTimes(2);
  });
});
