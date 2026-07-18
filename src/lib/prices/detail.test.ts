/**
 * @jest-environment node
 */
import { parseRange } from '@/lib/prices/detail';

describe('parseRange', () => {
  it('accepts known ranges', () => {
    expect(parseRange('7d')).toBe('7d');
    expect(parseRange('30d')).toBe('30d');
    expect(parseRange('90d')).toBe('90d');
  });

  it('falls back to 30d for unknown or missing values', () => {
    expect(parseRange(undefined)).toBe('30d');
    expect(parseRange('1y')).toBe('30d');
  });

  it('reads the first entry when the param repeats', () => {
    expect(parseRange(['7d', '90d'])).toBe('7d');
  });
});
