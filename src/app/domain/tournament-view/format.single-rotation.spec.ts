import { describe, expect, it } from 'vitest';
import { newTournament } from '../tournament-setup/setup-rules';
import {
  mixedFinalistCount,
  mixedRotationProperties,
  offersMixedRotationChoice,
  usesMixedFinalBracket,
  usesMixedFinals,
  usesSingleRotation,
} from './format';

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

describe('finals of the single rotation', () => {
  const short = { ...base, size: 12 as const, courts: 3, mixedRotation: 'single' as const };

  it('are per gender with 4 places and always the direct final, never the knockout', () => {
    expect(usesMixedFinals(short)).toBe(true);
    expect(usesMixedFinalBracket(short)).toBe(false);
    expect(mixedFinalistCount(short)).toBe(4);
    // Even a Super 24 setting left in the state cannot turn the knockout on for it.
    expect(usesMixedFinalBracket({ ...short, earlyFinalsEnabled: true, mixedFinalFormat: 'knockout' })).toBe(false);
  });

  it('stay as they were for the full table, whatever it is called in the state', () => {
    expect(usesMixedFinals({ ...base, size: 12, courts: 3 })).toBe(false);
    expect(usesMixedFinals({ ...short, mixedRotation: undefined })).toBe(false);
  });
});

describe('the choice of table', () => {
  it('is offered for the mixed Super 12 only', () => {
    expect(offersMixedRotationChoice({ ...base, size: 12 })).toBe(true);
    expect(offersMixedRotationChoice({ ...base, size: 12, doublesFormat: 'open' })).toBe(false);
    expect(offersMixedRotationChoice({ ...base, size: 12, tournamentMode: 'groups' })).toBe(false);
    for (const size of [8, 10, 16, 24] as const) expect(offersMixedRotationChoice({ ...base, size })).toBe(false);
  });

  it('tells analytics about the short table and about nothing else', () => {
    expect(mixedRotationProperties({ ...base, size: 12, mixedRotation: 'single' })).toEqual({
      mixed_rotation: 'single',
    });
    expect(mixedRotationProperties({ ...base, size: 12 })).toEqual({});
    expect(mixedRotationProperties({ ...base, size: 24 })).toEqual({});
  });
});
