/**
 * @jest-environment node
 */
import { accuracyPct } from './read';

describe('accuracyPct', () => {
  it('is null when nothing has been scored', () => {
    expect(accuracyPct(0, 0)).toBeNull();
  });

  it('is the correct/scored percentage', () => {
    expect(accuracyPct(3, 4)).toBe(75);
    expect(accuracyPct(0, 5)).toBe(0);
    expect(accuracyPct(2, 3)).toBeCloseTo(66.6667, 3);
  });
});
