import { buildFeatures, FEATURE_NAMES } from './features';

import type { ObservedPrice } from './predict';

const point = (hourIndex: number, price: number): ObservedPrice => ({
  bucketTs: new Date(Date.UTC(2026, 0, 1, hourIndex)),
  price,
});

/** A strictly-contiguous rising ramp of `count` hourly points from `startHour`. */
const ramp = (count: number, startHour = 0): ObservedPrice[] =>
  Array.from({ length: count }, (_, i) => point(startHour + i, 100 + i));

describe('buildFeatures', () => {
  it('returns null when there is not enough history', () => {
    expect(buildFeatures(ramp(10))).toBeNull();
  });

  it('returns null when the trailing window has a gap', () => {
    // 24 contiguous hours then a 2h jump — the last two are not adjacent.
    const gapped = [...ramp(24), point(25, 130)];
    expect(buildFeatures(gapped)).toBeNull();
  });

  it('produces a fixed-length vector for a contiguous window', () => {
    const features = buildFeatures(ramp(30));
    expect(features).not.toBeNull();
    expect(features).toHaveLength(FEATURE_NAMES.length);
    expect(features?.every((value) => Number.isFinite(value))).toBe(true);
  });

  it('encodes a pure up-trend as max RSI and top-of-range', () => {
    // A monotonic rise has no losses (RSI 100 → 0.5 centered) and ends at the
    // window high (range position 100% → 0.5 centered).
    const features = buildFeatures(ramp(30));
    expect(features?.[4]).toBe(0.5); // rsi14, centered
    expect(features?.[7]).toBe(0.5); // rangePos24, centered
    expect(features?.[0]).toBeCloseTo(129 / 128 - 1, 10); // ret1
  });
});
