/**
 * @jest-environment node
 */
import { db } from '@/lib/db/client';

import { accuracyPct, getScoreboard, publicNames } from './read';

jest.mock('@/lib/db/client', () => ({ db: { select: jest.fn() } }));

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

describe('publicNames', () => {
  it('numbers the AI predictors without saying which AI they are', () => {
    const names = publicNames([
      'claude-opus-5-6-low-v1',
      'claude-new-9-low-v1',
    ]);
    expect([...names.values()]).toEqual(['ai-model', 'ai-model-2']);
    expect(names.get('claude-new-9-low-v1')).toBe('ai-model-2');
  });
});

describe('getScoreboard', () => {
  it('starts all its queries at once', () => {
    // A query that never answers, whatever is chained to it.
    const stuck: object = new Proxy(
      {},
      { get: (_, name) => (name === 'then' ? () => undefined : () => stuck) },
    );
    jest.mocked(db.select).mockReturnValue(stuck as never);

    void getScoreboard();
    expect(db.select).toHaveBeenCalledTimes(3);
  });
});
