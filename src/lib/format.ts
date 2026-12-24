const priceFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const smallPriceFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

const compactFormatter = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

const updatedFormatter = new Intl.DateTimeFormat('en-US', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  // `hour12: false` writes midnight as 24:00 on Node 20.
  hourCycle: 'h23',
  timeZone: 'UTC',
});

const shortDateFormatter = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

const longDateFormatter = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Sub-dollar coins need extra precision; larger prices stay at cents. */
export function formatPrice(value: number): string {
  return value < 1
    ? smallPriceFormatter.format(value)
    : priceFormatter.format(value);
}

/** Compact USD for large figures (market cap, volume): `$1.2T`, `$45.3B`. */
export function formatCompactUsd(value: number | null): string {
  return value === null ? '—' : `$${compactFormatter.format(value)}`;
}

/** Signed percent — the sign carries direction so colour is never the only cue. */
export function formatPercent(value: number | null): string {
  if (value === null) {
    return '—';
  }
  const sign = value >= 0 ? '+' : '−';
  return `${sign}${Math.abs(value).toFixed(2)}%`;
}

/** Observation timestamp rendered in UTC, e.g. `Jul 18, 14:00 UTC`. */
export function formatUpdated(date: Date): string {
  return `${updatedFormatter.format(date)} UTC`;
}

/** Date-only label for chart axes, e.g. `Jul 11`. */
export function formatShortDate(date: Date): string {
  return shortDateFormatter.format(date);
}

/** Full date, e.g. `December 23, 2026`. */
export function formatLongDate(date: Date): string {
  return longDateFormatter.format(date);
}
