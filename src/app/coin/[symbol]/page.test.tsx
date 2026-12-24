import { render, screen, within } from '@testing-library/react';

import { getCoinForecast } from '@/lib/predictions/read';
import { getCoinDetail } from '@/lib/prices/detail';
import type { CoinDetail } from '@/lib/prices/detail';

import CoinPage from './page';

jest.mock('@/lib/db/client', () => ({ db: {} }));
jest.mock('@/lib/predictions/read', () => ({ getCoinForecast: jest.fn() }));
jest.mock('@/lib/prices/detail', () => ({
  ...jest.requireActual<object>('@/lib/prices/detail'),
  getCoinDetail: jest.fn(),
}));
jest.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
}));

const bitcoin: CoinDetail = {
  coin: {
    assetId: 1,
    coingeckoId: 'bitcoin',
    symbol: 'BTC',
    name: 'Bitcoin',
    price: 48_719,
    marketCap: 980_446_376_159,
    volume24h: null,
    bucketTs: new Date('2026-12-23T19:00:00Z'),
  },
  range: '30d',
  history: [],
  extremes: { high: 63_697.28, low: 41_334.39 },
  changePct: -22.884,
  missingHours: 0,
};

async function open(
  detail: Partial<CoinDetail>,
  range?: string,
): Promise<HTMLElement> {
  jest.mocked(getCoinDetail).mockResolvedValue({ ...bitcoin, ...detail });
  const page = await CoinPage({
    params: Promise.resolve({ symbol: 'btc' }),
    searchParams: Promise.resolve({ range }),
  });
  return render(page).container;
}

/** The text beside a label in the list of numbers. */
function stat(label: string): string | null | undefined {
  return screen.getByText(label).nextElementSibling?.textContent;
}

beforeEach(() => {
  jest.mocked(getCoinDetail).mockReset();
  jest.mocked(getCoinForecast).mockReset().mockResolvedValue(null);
});

describe('CoinPage', () => {
  it('shows the price, its change and the numbers of the range', async () => {
    const page = await open({});

    expect(getCoinDetail).toHaveBeenCalledWith('btc', '30d');
    const header = within(screen.getAllByRole('banner')[0] ?? page);
    expect(header.getByRole('heading', { name: 'Bitcoin' })).toBeVisible();
    expect(header.getByText('$48,719.00')).toBeVisible();
    expect(page).toHaveTextContent('▼ −22.88% in 30 days');
    expect(stat('Highest')).toBe('$63,697.28');
    expect(stat('Lowest')).toBe('$41,334.39');
    expect(stat('Market cap')).toBe('$980.4B');
    expect(stat('Volume in 24 hours')).toBe('—');
    expect(page).toHaveTextContent(
      'Updated Dec 23, 19:00 UTC. No hour is missing in this window.',
    );
  });

  it('says so when data is missing', async () => {
    const page = await open(
      { range: '7d', extremes: null, changePct: null, missingHours: 1 },
      '7d',
    );

    expect(getCoinDetail).toHaveBeenCalledWith('btc', '7d');
    expect(page).toHaveTextContent('◆ — in 7 days');
    expect(page).toHaveTextContent('No price history recorded for this range');
    expect(stat('Highest')).toBe('—');
    expect(page).toHaveTextContent('1 hour is missing in this window.');
  });

  it('counts more than one missing hour', async () => {
    expect(await open({ missingHours: 12 })).toHaveTextContent(
      '12 hours are missing in this window.',
    );
  });

  it('shows the guess card for a coin with predictions', async () => {
    await open({});
    expect(getCoinForecast).toHaveBeenCalledWith(1);
    expect(screen.getByText('Guess for the next hour')).toBeVisible();
  });

  it('asks for no guess for the stablecoin', async () => {
    await open({
      coin: { ...bitcoin.coin, coingeckoId: 'tether', symbol: 'USDT' },
    });
    expect(getCoinForecast).not.toHaveBeenCalled();
    expect(screen.queryByText('Guess for the next hour')).toBeNull();
  });

  it('is not found for a coin that is not tracked', async () => {
    jest.mocked(getCoinDetail).mockResolvedValue(null);
    await expect(
      CoinPage({
        params: Promise.resolve({ symbol: 'doge' }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow('not found');
  });
});
