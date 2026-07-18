/**
 * @jest-environment node
 */
import { findMissingHours } from './read';

const hour = (h: number): Date => new Date(Date.UTC(2026, 0, 1, h, 0));

describe('findMissingHours', () => {
  it('returns the hours in range with no observation', () => {
    const present = [hour(0), hour(1), hour(3)];
    expect(findMissingHours(present, hour(0), hour(3))).toEqual([hour(2)]);
  });

  it('returns empty when every hour is present', () => {
    const present = [hour(0), hour(1), hour(2)];
    expect(findMissingHours(present, hour(0), hour(2))).toEqual([]);
  });

  it('lists every hour when none are present', () => {
    expect(findMissingHours([], hour(0), hour(2))).toEqual([
      hour(0),
      hour(1),
      hour(2),
    ]);
  });

  it('snaps a sub-hour range to whole hour buckets', () => {
    const from = new Date(Date.UTC(2026, 0, 1, 0, 30));
    const to = new Date(Date.UTC(2026, 0, 1, 2, 30));
    expect(findMissingHours([], from, to)).toEqual([hour(1), hour(2)]);
  });
});
