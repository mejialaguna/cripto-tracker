/**
 * @jest-environment node
 */
import { getForecast, sourcesOf, toToolResult } from './tools';

describe('toToolResult', () => {
  it('trims float noise but keeps nulls, dates and whole numbers', () => {
    expect(
      toToolResult({
        price: 46888.123456789,
        ma200: null,
        scored: 5,
        asOf: new Date('2026-12-22T21:00:00Z'),
      }),
    ).toBe(
      '{"price":46888.123,"ma200":null,"scored":5,"asOf":"2026-12-22T21:00:00.000Z"}',
    );
  });
});

describe('sourcesOf', () => {
  it('links each page once', () => {
    expect(
      sourcesOf([
        { name: 'get_coin_analysis', args: { symbol: 'BTC' } },
        { name: 'get_forecast', args: { symbol: 'BTC' } },
        { name: 'get_prediction_scoreboard', args: {} },
        { name: 'get_coin_analysis', args: { symbol: 'ETH' } },
      ]),
    ).toEqual([
      { label: 'BTC data', href: '/coin/BTC' },
      { label: 'Prediction scoreboard', href: '/predictions' },
      { label: 'ETH data', href: '/coin/ETH' },
    ]);
  });

  it('ignores a coin the model made up', () => {
    expect(
      sourcesOf([{ name: 'get_coin_analysis', args: { symbol: '../DOGE' } }]),
    ).toEqual([]);
  });
});

describe('getForecast', () => {
  it('accepts coins with predictions but not the stablecoin', () => {
    expect(getForecast.schema.safeParse({ symbol: 'BTC' }).success).toBe(true);
    expect(getForecast.schema.safeParse({ symbol: 'USDT' }).success).toBe(
      false,
    );
  });
});
