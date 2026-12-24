import { dataAge, withoutListMarks } from './answer-text';

describe('dataAge', () => {
  const asOf = new Date('2026-12-24T01:00:00Z');

  it('is null for data up to two hours old', () => {
    expect(dataAge(asOf, new Date('2026-12-24T01:34:00Z'))).toBeNull();
    expect(dataAge(asOf, new Date('2026-12-24T03:00:00Z'))).toBeNull();
  });

  it('counts full hours, then full days', () => {
    expect(dataAge(asOf, new Date('2026-12-24T03:01:00Z'))).toBe(
      'more than 2 hours old',
    );
    expect(dataAge(asOf, new Date('2026-12-26T00:59:00Z'))).toBe(
      'more than 47 hours old',
    );
    expect(dataAge(asOf, new Date('2026-12-26T01:00:00Z'))).toBe(
      'more than 2 days old',
    );
  });
});

describe('withoutListMarks', () => {
  it('turns list lines into plain lines', () => {
    expect(withoutListMarks('Three rules:\n- One.\n  * Two.\n• Three.')).toBe(
      'Three rules:\nOne.\nTwo.\nThree.',
    );
  });

  it('takes off numbers that count up from 1', () => {
    expect(withoutListMarks('Rules:\n1. One.\n2) Two.\n3. Three.')).toBe(
      'Rules:\nOne.\nTwo.\nThree.',
    );
    expect(withoutListMarks('1. A.\n2. B.\n\n1. C.\n2. D.')).toBe(
      'A.\nB.\n\nC.\nD.',
    );
  });

  it('keeps a number that is part of the answer', () => {
    for (const text of [
      '48. That is the RSI of Ethereum.',
      '1. That is the only one.',
      '2. That is how many.\n3. That is another number.',
    ]) {
      expect(withoutListMarks(text)).toBe(text);
    }
    expect(withoutListMarks('1. A.\n2. B.\n48. That is the RSI.')).toBe(
      'A.\nB.\n48. That is the RSI.',
    );
  });

  it('keeps numbers, minus signs and dashes inside a line', () => {
    const text = '-5% today.\n1.5 percent up.\nBitcoin - the coin - fell.\n30.';
    expect(withoutListMarks(text)).toBe(text);
  });
});
