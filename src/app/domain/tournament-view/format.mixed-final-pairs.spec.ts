import { describe, expect, it } from 'vitest';
import {
  newTournament,
  withDoublesFormat,
  withGroupFormat,
  withMixedFinalPairs,
  withTournamentMode,
} from '../tournament-setup/setup-rules';
import {
  mixedFinalistCount,
  mixedFinalPairsProperties,
  usesMixedFinalBracket,
  usesMixedFinals,
  usesPerGenderFinalPairs,
} from './format';

const mixed = { ...newTournament('2026-01-01T00:00:00.000Z'), doublesFormat: 'mixed' as const };

describe('finals pairs of one man and one woman', () => {
  it('are on for a stamped mixed Super of 8, 10, 12 and 24 (both court counts), with 4 places per gender', () => {
    for (const [size, courts] of [
      [8, 2],
      [10, 2],
      [12, 2],
      [12, 3],
      [24, 6],
      [24, 3],
    ] as const) {
      const state = withMixedFinalPairs({ ...mixed, size, courts });
      expect(usesPerGenderFinalPairs(state)).toBe(true);
      expect(usesMixedFinals(state)).toBe(true);
      expect(usesMixedFinalBracket(state)).toBe(false);
      expect(mixedFinalistCount(state)).toBe(4);
      expect(mixedFinalPairsProperties(state)).toEqual({ mixed_finals: 'per_gender' });
    }
  });

  it('stay off for every tournament drawn before: no stamp means the overall top 8', () => {
    for (const size of [8, 10, 12, 24] as const) {
      const state = { ...mixed, size };
      expect(usesPerGenderFinalPairs(state)).toBe(false);
      expect(usesMixedFinals(state)).toBe(false);
      expect(mixedFinalPairsProperties(state)).toEqual({});
    }
  });

  it('are on for a stamped mixed rotating group tournament of 8, 12 and 24', () => {
    for (const size of [8, 12, 24] as const) {
      const state = withMixedFinalPairs({ ...mixed, tournamentMode: 'groups', groupFormat: 'rotating', size });
      expect(state.mixedFinalPairs).toBe('perGender');
      expect(usesPerGenderFinalPairs(state)).toBe(true);
      expect(usesMixedFinals(state)).toBe(true);
      expect(mixedFinalPairsProperties(state)).toEqual({ mixed_finals: 'per_gender' });
    }
  });

  it('are never stamped on open doubles or mixed fixed pairs, and a stray stamp there does nothing', () => {
    for (const other of [
      { ...mixed, doublesFormat: 'open' as const },
      { ...mixed, tournamentMode: 'groups' as const, groupFormat: 'fixed' as const, size: 8 as const },
      { ...mixed, tournamentMode: 'groups' as const, groupFormat: 'rotating' as const, doublesFormat: 'open' as const },
    ]) {
      expect(withMixedFinalPairs(other)).toBe(other);
      expect(usesPerGenderFinalPairs({ ...other, mixedFinalPairs: 'perGender' })).toBe(false);
      expect(usesMixedFinals({ ...other, mixedFinalPairs: 'perGender' })).toBe(false);
    }
  });

  it('are never stamped on a tournament that already has rounds', () => {
    const drawn = { ...mixed, tournamentMode: 'groups' as const, groupFormat: 'rotating' as const, size: 8 as const };
    const withRounds = { ...drawn, rounds: [{ id: 'r1', number: 1, matches: [] }] } as unknown as typeof drawn;
    expect(withMixedFinalPairs(withRounds)).toBe(withRounds);
  });

  it('stay off for an unstamped mixed group tournament: it keeps the overall top 8', () => {
    const state = { ...mixed, tournamentMode: 'groups' as const, groupFormat: 'rotating' as const, size: 12 as const };
    expect(usesMixedFinals(state)).toBe(false);
  });

  it('do not change the Super 24 knockout: 8 per gender when the early knockout is on', () => {
    const state = withMixedFinalPairs({ ...mixed, size: 24, courts: 3, earlyFinalsEnabled: true });
    expect(usesMixedFinalBracket(state)).toBe(true);
    expect(mixedFinalistCount(state)).toBe(8);
  });

  it('are dropped when the format stops being mixed, before the draw', () => {
    const stamped = withMixedFinalPairs({ ...mixed, size: 8, courts: 2 });
    expect(withDoublesFormat(stamped, 'open').mixedFinalPairs).toBeUndefined();
  });

  it('are dropped when a rotating mixed group tournament becomes fixed pairs or a Super is not mixed', () => {
    const groups = withMixedFinalPairs({ ...mixed, tournamentMode: 'groups', groupFormat: 'rotating', size: 8 });
    expect(withGroupFormat(groups, 'fixed').mixedFinalPairs).toBeUndefined();
    expect(withTournamentMode(groups, 'super').mixedFinalPairs).toBe('perGender');
    expect(withGroupFormat(groups, 'rotating').mixedFinalPairs).toBe('perGender');
  });
});
