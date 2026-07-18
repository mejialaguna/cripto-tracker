/**
 * @jest-environment node
 */
import { marketChartToRows } from './backfill';

const HOUR = 60 * 60 * 1000;
const base = Date.UTC(2026, 0, 1, 10, 0); // 2026-01-01T10:00:00Z

describe('marketChartToRows', () => {
  it('maps aligned series to hourly rows with stringified numerics', () => {
    const raw = {
      prices: [
        [base, 42000],
        [base + HOUR, 42500],
      ],
      market_caps: [
        [base, 800000000000],
        [base + HOUR, 805000000000],
      ],
      total_volumes: [
        [base, 15000000000],
        [base + HOUR, 16000000000],
      ],
    };

    const rows = marketChartToRows(raw, 1);

    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      assetId: 1,
      quoteCurrency: 'usd',
      bucketTs: new Date(base),
      providerTs: new Date(base),
      price: '42000',
      marketCap: '800000000000',
      volume24h: '15000000000',
    });
  });

  it('floors sub-hour points to the hour and keeps the last per bucket', () => {
    const raw = {
      prices: [
        [base + 5 * 60 * 1000, 42000],
        [base + 55 * 60 * 1000, 42999],
      ],
      market_caps: [
        [base + 5 * 60 * 1000, 1],
        [base + 55 * 60 * 1000, 2],
      ],
      total_volumes: [
        [base + 5 * 60 * 1000, 3],
        [base + 55 * 60 * 1000, 4],
      ],
    };

    const rows = marketChartToRows(raw, 2);

    expect(rows).toHaveLength(1);
    expect(rows[0]?.bucketTs).toEqual(new Date(base));
    expect(rows[0]?.providerTs).toEqual(new Date(base + 55 * 60 * 1000));
    expect(rows[0]?.price).toBe('42999');
    expect(rows[0]?.marketCap).toBe('2');
  });

  it('nulls missing market cap / volume entries', () => {
    const rows = marketChartToRows(
      { prices: [[base, 42000]], market_caps: [], total_volumes: [] },
      3,
    );

    expect(rows[0]?.marketCap).toBeNull();
    expect(rows[0]?.volume24h).toBeNull();
    expect(rows[0]?.price).toBe('42000');
  });

  it('throws on a structurally invalid response', () => {
    expect(() => marketChartToRows({ prices: 'nope' }, 1)).toThrow();
  });
});
