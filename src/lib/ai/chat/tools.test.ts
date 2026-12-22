/**
 * @jest-environment node
 */
import { getForecast, sourcesOf, toToolResult } from './tools';

describe('toToolResult', () => {
  it('rounds for reading but keeps nulls, dates and whole numbers', () => {
    expect(
      toToolResult({
        high30d: 63697.28485170184,
        ethPrice: 1564.3712,
        usdtPrice: 0.99914567,
        changePct: -22.04567,
        ma200: null,
        scored: 5,
        asOf: new Date('2026-12-22T21:00:00Z'),
      }),
    ).toBe(
      '{"high30d":63697,"ethPrice":1564.37,"usdtPrice":0.9991,"changePct":-22.05,"ma200":null,"scored":5,"asOf":"2026-12-22T21:00:00.000Z"}',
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
