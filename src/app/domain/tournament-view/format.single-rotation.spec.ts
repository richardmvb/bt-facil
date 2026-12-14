import { describe, expect, it } from 'vitest';
import { newTournament } from '../tournament-setup/setup-rules';
import { usesSingleRotation } from './format';

const base = { ...newTournament('2026-01-01T00:00:00.000Z'), doublesFormat: 'mixed' as const };

describe('usesSingleRotation', () => {
  it('is on for the mixed Super 16, and for the mixed Super 12 only when the short table is chosen', () => {
    expect(usesSingleRotation({ ...base, size: 16 })).toBe(true);
    expect(usesSingleRotation({ ...base, size: 12, mixedRotation: 'single' })).toBe(true);
  });

  it('is off for every format that exists today', () => {
    for (const size of [8, 10, 12, 20, 24] as const) {
      expect(usesSingleRotation({ ...base, size })).toBe(false);
      expect(usesSingleRotation({ ...base, size, doublesFormat: 'open' })).toBe(false);
      expect(usesSingleRotation({ ...base, size, tournamentMode: 'groups' })).toBe(false);
    }
  });

  it('is off for open doubles, groups, and a rotation flag on a size that has no short table', () => {
    expect(usesSingleRotation({ ...base, size: 16, doublesFormat: 'open' })).toBe(false);
    expect(usesSingleRotation({ ...base, size: 16, tournamentMode: 'groups' })).toBe(false);
    expect(usesSingleRotation({ ...base, size: 24, mixedRotation: 'single' })).toBe(false);
    expect(usesSingleRotation({ ...base, size: 12, doublesFormat: 'open', mixedRotation: 'single' })).toBe(false);
  });
});
