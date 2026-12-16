import { describe, expect, it } from 'vitest';
import type { FinalSet } from '../../core/models';
import { normalizeSets, setsText, setsWinner, setsWon, setWinner, visibleSetCount } from './final-sets';

const set = (
  a: number | null,
  b: number | null,
  tieBreakA: number | null = null,
  tieBreakB: number | null = null,
): FinalSet => ({
  a,
  b,
  tieBreakA,
  tieBreakB,
});

describe('setWinner', () => {
  it.each([
    [set(6, 4), 1],
    [set(6, 0), 1],
    [set(3, 6), 2],
    [set(7, 5), 1],
    [set(5, 7), 2],
    [set(6, 6, 7, 5), 1],
    [set(6, 6, 5, 7), 2],
    [set(7, 6, 7, 3), 1],
    [set(6, 6, 9, 7), 1],
    [set(6, 6, 7, 6), null],
    [set(6, 6), null],
    [set(6, 5), null],
    [set(5, 5), null],
    [set(null, null), null],
  ])('a set %j is won by %s', (value, winner) => {
    expect(setWinner(value, 0)).toBe(winner);
  });

  it('the third line is the super tie-break: to 10, by 2', () => {
    expect(setWinner(set(10, 8), 2)).toBe(1);
    expect(setWinner(set(8, 10), 2)).toBe(2);
    expect(setWinner(set(10, 9), 2)).toBeNull();
    expect(setWinner(set(11, 9), 2)).toBe(1);
    expect(setWinner(set(12, 10), 2)).toBe(1);
    expect(setWinner(set(9, 8), 2)).toBeNull();
  });
});

describe('the winner of a professional final', () => {
  it('is whoever wins 2 sets, or the super tie-break at one set all', () => {
    expect(setsWinner([set(6, 4), set(6, 3)])).toBe(1);
    expect(setsWinner([set(4, 6), set(3, 6)])).toBe(2);
    expect(setsWinner([set(6, 4), set(3, 6), set(10, 8)])).toBe(1);
    expect(setsWinner([set(6, 4), set(3, 6), set(8, 10)])).toBe(2);
    expect(setsWinner([set(6, 4), set(3, 6), set(10, 9)])).toBeNull();
  });

  it('has no winner while it is incomplete', () => {
    expect(setsWinner([])).toBeNull();
    expect(setsWinner([set(6, 4)])).toBeNull();
    expect(setsWinner([set(6, 4), set(3, 6)])).toBeNull();
    expect(setsWon([set(6, 4), set(3, 6)])).toEqual({ a: 1, b: 1 });
  });
});

describe('the open lines', () => {
  it('opens the second line once the first set is decided, and the third only at one set all', () => {
    expect(visibleSetCount([])).toBe(1);
    expect(visibleSetCount([set(3, 2)])).toBe(1);
    expect(visibleSetCount([set(6, 4)])).toBe(2);
    expect(visibleSetCount([set(6, 4), set(6, 2)])).toBe(2);
    expect(visibleSetCount([set(6, 4), set(2, 6)])).toBe(3);
    expect(visibleSetCount([set(6, 4), set(2, 3)])).toBe(2);
  });

  it('normalizes: drops lines that are not open, tie-breaks outside 6 to 6, and empty trailing lines', () => {
    expect(normalizeSets([set(6, 4, 3, 3), set(null, null), set(10, 3)])).toEqual([set(6, 4)]);
    expect(normalizeSets([set(6, 6, 7, 4)])).toEqual([set(6, 6, 7, 4)]);
    expect(normalizeSets([set(null, null)])).toEqual([]);
    expect(normalizeSets([set(6, 4), set(6, 2), set(10, 3)])).toEqual([set(6, 4), set(6, 2)]);
  });
});

describe('setsText', () => {
  it('writes the sets as one line, with the tie-break loser points and the super in brackets', () => {
    expect(setsText([set(6, 4), set(3, 6), set(10, 8)])).toBe('6-4 3-6 [10-8]');
    expect(setsText([set(6, 6, 7, 5), set(6, 2)])).toBe('7-6(5) 6-2');
    expect(setsText([set(6, 6, 4, 7)])).toBe('6-7(4)');
    expect(setsText([set(6, 4), set(null, null)])).toBe('6-4');
    expect(setsText([])).toBe('');
  });
});
