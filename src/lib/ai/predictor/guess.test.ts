import { toModelJson } from '@/lib/ai/numbers';
import type { PricePoint } from '@/lib/prices/read';

import { buildCoinData, parseGuesses } from './guess';

const point = (
  hour: number,
  price: number,
  volume24h: number | null = 100,
): PricePoint => ({
  bucketTs: new Date(Date.UTC(2026, 0, 1, hour)),
  price,
  marketCap: null,
  volume24h,
});

/** Up 1% and back, hour after hour, ending on the higher price. */
const zigzag = Array.from({ length: 48 }, (_, hour) =>
  point(hour, hour % 2 === 0 ? 100 : 101),
);

describe('buildCoinData', () => {
  it('turns the prices into percents', () => {
    const data = buildCoinData('BTC', zigzag);

    expect(data?.movePct.h1).toBeCloseTo(1);
    expect(data?.movePct.h6).toBeCloseTo(0);
    expect(data?.last24HourlyMovesPct).toHaveLength(24);
    expect(data?.last24HourlyMovesPct.at(-1)).toBeCloseTo(1);
    expect(data?.positionIn24hRange).toBeCloseTo(100);
    expect(data?.rsi14).toBeGreaterThan(40);
    expect(data?.rsi14).toBeLessThan(60);
    expect(data?.last7DaysSharePct.up).toBeCloseTo((24 / 47) * 100);
    expect(data?.last7DaysSharePct.flat).toBe(0);
    expect(data?.last7DaysSharePct.down).toBeCloseTo((23 / 47) * 100);
  });

  it('compares the latest volume with the average, or says nothing', () => {
    const louder = [...zigzag.slice(0, -1), point(47, 101, 148)];
    expect(buildCoinData('BTC', louder)?.volumeVs7dAveragePct).toBeCloseTo(
      (148 / 101 - 1) * 100,
    );

    const unknown = [...zigzag.slice(0, -1), point(47, 101, null)];
    expect(buildCoinData('BTC', unknown)?.volumeVs7dAveragePct).toBeNull();
  });

  it('has no data for a coin with a gap in its last day', () => {
    expect(
      buildCoinData(
        'BTC',
        zigzag.filter((_, hour) => hour !== 40),
      ),
    ).toBeNull();
  });

  it('gives the model short numbers', () => {
    expect(toModelJson(buildCoinData('BTC', zigzag))).not.toMatch(/\.\d{5}/);
  });
});

describe('parseGuesses', () => {
  const text = (...coins: object[]): string => JSON.stringify({ coins });

  it('reads the chances and takes the highest one', () => {
    const guesses = parseGuesses(
      text(
        { symbol: 'BTC', up: 46, flat: 11, down: 43 },
        { symbol: 'ETH', up: 40, flat: 8, down: 52 },
        { symbol: 'SOL', up: 20, flat: 60, down: 20 },
      ),
    );
    expect(guesses.get('BTC')).toEqual({
      predictedClass: 'up',
      probabilities: { up: 0.46, flat: 0.11, down: 0.43 },
    });
    expect(guesses.get('ETH')?.predictedClass).toBe('down');
    expect(guesses.get('SOL')?.predictedClass).toBe('flat');
  });

  it('forgives rounding, so that the chances still add up to 1', () => {
    const guess = parseGuesses(
      text({ symbol: 'BTC', up: 46, flat: 11, down: 42 }),
    ).get('BTC');
    const { up, flat, down } = guess?.probabilities ?? {
      up: 0,
      flat: 0,
      down: 0,
    };
    expect(up + flat + down).toBeCloseTo(1);
  });

  it('leaves out only the coin whose chances make no sense', () => {
    const guesses = parseGuesses(
      text(
        { symbol: 'BTC', up: 80, flat: 40, down: 30 },
        { symbol: 'ETH', up: 40, flat: 8, down: 52 },
      ),
    );
    expect([...guesses.keys()]).toEqual(['ETH']);
  });

  it('throws on another shape', () => {
    expect(() => parseGuesses('I think up')).toThrow();
    expect(() => parseGuesses(text({ symbol: 'BTC', up: 100 }))).toThrow();
  });
});
