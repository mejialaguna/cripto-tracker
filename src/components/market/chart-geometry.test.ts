import { between, nearestIndex, positionsOf } from './chart-geometry';

const ticks = [
  { ts: 0, price: 10 },
  { ts: 10, price: 30 },
  { ts: 40, price: 20 },
];

describe('positionsOf', () => {
  it('places points by time and puts higher prices higher', () => {
    const positions = positionsOf(ticks);
    expect(positions.map(({ x }) => x)).toEqual([0, 25, 100]);
    expect(positions.map(({ y }) => y)).toEqual([92, 8, 50]);
  });

  it('draws an unchanged price in the middle, and nothing without data', () => {
    expect(positionsOf([{ ts: 5, price: 1 }])).toEqual([{ x: 0, y: 50 }]);
    expect(positionsOf([])).toEqual([]);
  });
});

describe('nearestIndex', () => {
  it('finds the closest point in time, also outside the chart', () => {
    expect(
      [-1, 0.1, 0.2, 0.6, 0.7, 2].map((at) => nearestIndex(ticks, at)),
    ).toEqual([0, 0, 1, 1, 2, 2]);
  });
});

describe('between', () => {
  it('starts at one point and ends exactly at the other', () => {
    const [from, to] = [
      { ts: 0, price: 10 },
      { ts: 60, price: 20 },
    ];
    expect(between(from, to, 0)).toEqual(from);
    expect(between(from, to, 1)).toEqual(to);
    expect(between(from, to, 0.5).price).toBeGreaterThan(15);
  });
});
