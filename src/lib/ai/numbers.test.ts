import { amountsIn, toModelJson } from './numbers';

describe('toModelJson', () => {
  it('rounds for reading but keeps nulls, dates and whole numbers', () => {
    expect(
      toModelJson({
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

describe('amountsIn', () => {
  it('reads dollars, percents, scales and plain numbers', () => {
    expect(
      amountsIn('$48,719, down 5.25% to $980.4 billion over 30 days').map(
        ({ value, unit }) => [value, unit],
      ),
    ).toEqual([
      [48_719, '$'],
      [5.25, '%'],
      [980_400_000_000, '$'],
      [30, null],
    ]);
  });

  it('does not read a scale out of the next word', () => {
    expect(amountsIn('$48,719 to $50 before')[0]?.value).toBe(48_719);
    expect(amountsIn('$48,719 to $50 before')[1]?.value).toBe(50);
  });
});
