import { buildCoinForecast, forecastAsOf } from './forecast';

import type { StoredForecast } from './forecast';
import type { ObservedPrice } from './predict';

const HOUR_MS = 60 * 60 * 1000;
const asOf = new Date('2026-12-22T20:00:00Z');
const targetHour = new Date('2026-12-22T21:00:00Z');

const stored: StoredForecast = {
  targetHour,
  basePrice: 100,
  direction: 'up',
  probabilities: { up: 0.5, flat: 0.2, down: 0.3 },
};

/** Hourly prices ending at `asOf`, oldest first. */
function series(prices: number[]): ObservedPrice[] {
  return prices.map((price, index) => ({
    bucketTs: new Date(asOf.getTime() - (prices.length - 1 - index) * HOUR_MS),
    price,
  }));
}

function hoursAfterAsOf(hours: number): Date {
  return new Date(asOf.getTime() + hours * HOUR_MS);
}

describe('forecastAsOf', () => {
  it('is the hour before the target', () => {
    expect(forecastAsOf(targetHour)).toEqual(asOf);
  });
});

describe('buildCoinForecast', () => {
  it('derives confidence, target and range from the stored prediction', () => {
    // Returns are +10% then -10%: sample standard deviation sqrt(0.02).
    const sigma = Math.sqrt(0.02);
    const forecast = buildCoinForecast(
      stored,
      series([100, 110, 99]),
      hoursAfterAsOf(0.5),
    );

    expect(forecast).toMatchObject({
      asOf,
      targetHour,
      basePrice: 100,
      direction: 'up',
      confidencePct: 50,
    });
    expect(forecast?.targetPrice).toBeCloseTo(100 * (1 + 0.2 * sigma), 8);
    expect(forecast?.targetLow).toBeCloseTo(100 * (1 - sigma), 8);
    expect(forecast?.targetHigh).toBeCloseTo(100 * (1 + sigma), 8);
  });

  it('ignores a move that spans a gap', () => {
    const recent = series([100, 110, 99]);
    const beforeGap: ObservedPrice = {
      bucketTs: new Date(asOf.getTime() - 40 * HOUR_MS),
      price: 5,
    };
    const now = hoursAfterAsOf(0.5);

    expect(buildCoinForecast(stored, [beforeGap, ...recent], now)).toEqual(
      buildCoinForecast(stored, recent, now),
    );
  });

  it('keeps the last forecast for a day, then hides it', () => {
    const recent = series([100, 110, 99]);

    expect(
      buildCoinForecast(stored, recent, hoursAfterAsOf(24)),
    ).not.toBeNull();
    expect(buildCoinForecast(stored, recent, hoursAfterAsOf(24.1))).toBeNull();
  });

  it('is null without enough adjacent hours to measure a typical move', () => {
    const now = hoursAfterAsOf(0.5);

    expect(buildCoinForecast(stored, [], now)).toBeNull();
    expect(buildCoinForecast(stored, series([100, 110]), now)).toBeNull();
  });
});
