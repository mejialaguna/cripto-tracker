import {
  classifyReturn,
  DEFAULT_DEAD_BAND,
  predictFlat,
  predictMajority,
  predictPersistence,
  returnFraction,
} from './baselines';

describe('returnFraction', () => {
  it('computes the fractional change between two prices', () => {
    expect(returnFraction(100, 110)).toBeCloseTo(0.1, 6);
    expect(returnFraction(100, 90)).toBeCloseTo(-0.1, 6);
    expect(returnFraction(100, 100)).toBe(0);
  });
});

describe('classifyReturn', () => {
  it('classifies moves beyond the dead-band', () => {
    expect(classifyReturn(0.01)).toBe('up');
    expect(classifyReturn(-0.01)).toBe('down');
  });

  it('treats moves within the dead-band as flat', () => {
    expect(classifyReturn(0)).toBe('flat');
    expect(classifyReturn(DEFAULT_DEAD_BAND / 2)).toBe('flat');
    expect(classifyReturn(-DEFAULT_DEAD_BAND / 2)).toBe('flat');
  });

  it('treats a move exactly at the dead-band edge as flat', () => {
    expect(classifyReturn(DEFAULT_DEAD_BAND)).toBe('flat');
    expect(classifyReturn(-DEFAULT_DEAD_BAND)).toBe('flat');
  });

  it('honors a custom dead-band', () => {
    expect(classifyReturn(0.01, 0.02)).toBe('flat');
    expect(classifyReturn(0.03, 0.02)).toBe('up');
  });
});

describe('predictFlat', () => {
  it('always predicts flat', () => {
    expect(predictFlat()).toBe('flat');
  });
});

describe('predictPersistence', () => {
  it('repeats the last move direction', () => {
    expect(predictPersistence(0.02)).toBe('up');
    expect(predictPersistence(-0.02)).toBe('down');
  });

  it('predicts flat when the last move was within the dead-band', () => {
    expect(predictPersistence(0)).toBe('flat');
  });
});

describe('predictMajority', () => {
  it('predicts the most common class in the window', () => {
    expect(predictMajority([0.01, 0.02, -0.01])).toBe('up');
    expect(predictMajority([-0.01, -0.02, 0.01])).toBe('down');
    expect(predictMajority([0, 0, 0.01])).toBe('flat');
  });

  it('breaks a three-way tie toward flat', () => {
    expect(predictMajority([0.01, -0.01, 0])).toBe('flat');
  });

  it('breaks an up/down tie toward up when flat is not tied', () => {
    expect(predictMajority([0.01, -0.01])).toBe('up');
  });

  it('yields flat for an empty window', () => {
    expect(predictMajority([])).toBe('flat');
  });

  it('honors a custom dead-band', () => {
    // With ε = 0.02 every move is flat, so flat is the majority.
    expect(predictMajority([0.01, -0.01, 0.015], 0.02)).toBe('flat');
  });
});
