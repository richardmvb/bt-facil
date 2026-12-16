import { describe, expect, it } from 'vitest';
import { estimatedDuration, formatHours } from './duration-estimate';
import { newTournament, requiredRounds } from './setup-rules';

const base = { ...newTournament('2026-01-01T00:00:00.000Z'), doublesFormat: 'mixed' as const };
const short12 = { ...base, size: 12 as const, mixedRotation: 'single' as const };

describe('estimatedDuration', () => {
  it('adds the round of the finals to the rounds of the table, at 20 to 30 minutes each', () => {
    expect(estimatedDuration({ ...short12, courts: 3 })).toEqual({ minMinutes: 140, maxMinutes: 210 });
    expect(estimatedDuration({ ...short12, courts: 2 })).toEqual({ minMinutes: 200, maxMinutes: 300 });
    expect(estimatedDuration({ ...base, size: 16, courts: 3 })).toEqual({ minMinutes: 240, maxMinutes: 360 });
    expect(estimatedDuration({ ...base, size: 16, courts: 2 })).toEqual({ minMinutes: 340, maxMinutes: 510 });
    // The open Super 16 has the same table shape, so the same time.
    expect(estimatedDuration({ ...base, doublesFormat: 'open', size: 16, courts: 3 })).toEqual({
      minMinutes: 240,
      maxMinutes: 360,
    });
  });

  it('reads the rounds from the setup rules, so the two cannot drift apart', () => {
    for (const state of [
      { ...short12, courts: 3 },
      { ...short12, courts: 2 },
      { ...base, size: 16 as const },
    ]) {
      expect(estimatedDuration(state)?.minMinutes).toBe((requiredRounds(state) + 1) * 20);
    }
  });

  it('is only for the short tables', () => {
    expect(estimatedDuration({ ...base, size: 12, courts: 3 })).toBeNull();
    for (const size of [8, 10, 12, 24] as const) expect(estimatedDuration({ ...base, size })).toBeNull();
    for (const size of [8, 12, 24] as const) {
      expect(estimatedDuration({ ...base, size, doublesFormat: 'open' })).toBeNull();
    }
    expect(estimatedDuration({ ...base, size: 16, tournamentMode: 'groups' })).toBeNull();
  });
});

describe('formatHours', () => {
  it('writes hours and minutes, dropping zero minutes', () => {
    expect(formatHours(140)).toBe('2h20');
    expect(formatHours(180)).toBe('3h');
    expect(formatHours(305)).toBe('5h05');
  });
});
