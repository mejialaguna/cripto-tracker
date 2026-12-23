import {
  formatCompactUsd,
  formatLongDate,
  formatPercent,
  formatPrice,
} from '@/lib/format';

describe('formatPrice', () => {
  it('shows cents for prices at or above a dollar', () => {
    expect(formatPrice(64230.5)).toBe('$64,230.50');
  });

  it('keeps extra precision for sub-dollar coins', () => {
    expect(formatPrice(0.5123)).toBe('$0.5123');
  });
});

describe('formatCompactUsd', () => {
  it('compacts large figures', () => {
    expect(formatCompactUsd(1_250_000_000_000)).toBe('$1.3T');
  });

  it('renders an em dash for missing values', () => {
    expect(formatCompactUsd(null)).toBe('—');
  });
});

describe('formatPercent', () => {
  it('prefixes a plus for gains', () => {
    expect(formatPercent(3.4)).toBe('+3.40%');
  });

  it('uses a minus sign for losses', () => {
    expect(formatPercent(-1.2)).toBe('−1.20%');
  });

  it('renders an em dash for missing values', () => {
    expect(formatPercent(null)).toBe('—');
  });
});

describe('formatLongDate', () => {
  it('stays on the UTC day', () => {
    expect(formatLongDate(new Date('2026-12-23'))).toBe('December 23, 2026');
  });
});
