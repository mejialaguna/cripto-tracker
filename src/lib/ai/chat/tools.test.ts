/**
 * @jest-environment node
 */
import { getForecast, sourcesOf } from './tools';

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
