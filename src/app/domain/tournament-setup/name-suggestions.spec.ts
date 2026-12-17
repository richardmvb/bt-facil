import { describe, expect, it } from 'vitest';
import { nameSuggestions } from './name-suggestions';

describe('nameSuggestions', () => {
  it('gives the weekday and the date of the day, month counted from 1', () => {
    // 17 Dec 2026 is a Thursday.
    expect(nameSuggestions('super', new Date(2026, 11, 17))).toEqual([
      { kind: 'weekday', mode: 'super', weekday: 4 },
      { kind: 'date', mode: 'super', day: 17, month: 12 },
    ]);
  });

  it('follows the mode and the turn of the month and the year', () => {
    // 1 Jan 2027 is a Friday.
    expect(nameSuggestions('groups', new Date(2027, 0, 1))).toEqual([
      { kind: 'weekday', mode: 'groups', weekday: 5 },
      { kind: 'date', mode: 'groups', day: 1, month: 1 },
    ]);
  });
});
