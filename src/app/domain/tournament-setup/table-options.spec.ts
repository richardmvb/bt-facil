import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { DoublesFormat, TournamentMode, TournamentSize, TournamentState } from '../../core/models';
import { tournamentState } from '../../testing/tournament-state';
import { requiredRounds, withDoublesFormat, withGroupFormat, withSize, withTournamentMode } from './setup-rules';
import {
  selectedTableOption,
  tableOptions,
  tableSizes,
  withTableGames,
  withTableOption,
  withTableSize,
} from './table-options';

const base = (doublesFormat: DoublesFormat, size: TournamentSize): TournamentState =>
  withTableSize(withDoublesFormat(tournamentState(), doublesFormat), size);

const summary = (doublesFormat: DoublesFormat, size: TournamentSize) =>
  tableOptions(base(doublesFormat, size)).map((o) => [o.id, o.rounds, o.matchesPerAthlete, o.resting]);

describe('tableOptions', () => {
  it('12 mixed: the short table on 3 courts (the default) and on 2, then groups and fixed pairs', () => {
    expect(summary('mixed', 12)).toEqual([
      ['super-rotating--3', 6, 6, 0],
      ['super-rotating--2', 9, 6, 4],
      ['groups-rotating--', 2, 2, 0],
      ['groups-fixed--', 5, 5, 0],
    ]);
  });

  it('16 mixed: the Super 16 only, 2 courts first (today default), each athlete plays 8', () => {
    expect(summary('mixed', 16)).toEqual([
      ['super-rotating--2', 16, 8, 8],
      ['super-rotating--3', 11, 8, 4],
    ]);
  });

  it('12 open: both Super tables, groups and fixed pairs, with the numbers of the wireframe', () => {
    expect(summary('open', 12)).toEqual([
      ['super-rotating--2', 12, 8, 4],
      ['super-rotating--3', 11, 11, 0],
      ['groups-rotating--', 3, 3, 0],
      ['groups-fixed--', 5, 5, 0],
    ]);
  });

  it('20 open: 5 groups of 4 and 4 groups of 5, the courts stay a choice inside the option', () => {
    const options = tableOptions(base('open', 20));
    expect(options.map((o) => [o.groupSize, o.rounds, o.matchesPerAthlete])).toEqual([
      [4, 3, 3],
      [5, 5, 4],
    ]);
    expect(options[0].courtChoices).toEqual([5, 4, 3, 2]);
    expect(options[1].courtChoices).toEqual([4, 3, 2]);
  });

  it('16 open: the Super 16 only, the same short table as the mixed one', () => {
    expect(summary('open', 16)).toEqual([
      ['super-rotating--2', 16, 8, 8],
      ['super-rotating--3', 11, 8, 4],
    ]);
  });

  it('offers 16 to both and 20 only open, and refuses a size no table has', () => {
    expect(tableSizes(base('open', 8))).toEqual([8, 10, 12, 16, 20, 24]);
    expect(tableSizes(base('mixed', 8))).toEqual([8, 10, 12, 16, 24]);
    expect(base('open', 16).size).toBe(16);
    expect(base('mixed', 20).size).toBe(8);
    expect(tableOptions({ ...base('mixed', 8), size: 20 })).toEqual([]);
  });

  it('shows time only where estimatedDuration computes it', () => {
    expect(tableOptions(base('mixed', 12)).map((o) => o.estimate?.minMinutes ?? null)).toEqual([140, 200, null, null]);
    expect(tableOptions(base('mixed', 16)).map((o) => o.estimate?.minMinutes ?? null)).toEqual([340, 240]);
    expect(tableOptions(base('open', 12)).every((o) => o.estimate === null)).toBe(true);
  });

  it('is empty once the rounds are drawn', () => {
    const drawn = { ...base('open', 8), rounds: [{ number: 1, matches: [], restingPlayerIds: [] }] } as TournamentState;
    expect(tableOptions(drawn)).toEqual([]);
    expect(withTableOption(drawn, { ...tableOptions(base('open', 8))[0], courts: 2 })).toBe(drawn);
  });
});

describe('withTableSize', () => {
  it('moves to groups for 20 and back to the Super for 16, and keeps groups when the size exists there', () => {
    const super12 = base('open', 12);
    expect(withTableSize(super12, 20)).toMatchObject({ size: 20, tournamentMode: 'groups', groupFormat: 'rotating' });
    const groups12 = withTableOption(super12, tableOptions(super12)[3]);
    expect(groups12).toMatchObject({ tournamentMode: 'groups', groupFormat: 'fixed' });
    expect(withTableSize(groups12, 24)).toMatchObject({ size: 24, tournamentMode: 'groups', groupFormat: 'fixed' });
    expect(withTableSize(groups12, 20)).toMatchObject({ size: 20, groupFormat: 'rotating' });
    const mixedGroups = withTableOption(base('mixed', 12), tableOptions(base('mixed', 12))[2]);
    expect(withTableSize(mixedGroups, 16)).toMatchObject({ size: 16, tournamentMode: 'super', courts: 2 });
  });

  it('is the same as the classic size control when the mode already has the size', () => {
    const start = base('open', 12);
    expect(withTableSize(start, 24)).toEqual(withSize(withTournamentMode(start, 'super'), 24));
  });
});

describe('the size chips of one mode', () => {
  it('a Super offers no 20, groups offer no 10 or 16', () => {
    expect(tableSizes(base('open', 8), 'super')).toEqual([8, 10, 12, 16, 24]);
    expect(tableSizes(base('open', 8), 'groups')).toEqual([8, 12, 20, 24]);
    expect(tableSizes(base('mixed', 8), 'groups')).toEqual([8, 12, 24]);
  });

  it('refuses a size the mode does not have and never changes the mode', () => {
    const super12 = base('open', 12);
    expect(withTableSize(super12, 20, 'super')).toBe(super12);
    const groups12 = withTableOption(super12, tableOptions(super12)[2]);
    expect(withTableSize(groups12, 16, 'groups')).toBe(groups12);
    expect(withTableSize(groups12, 24, 'groups')).toMatchObject({ size: 24, tournamentMode: 'groups' });
    expect(withTableSize(super12, 24, 'super')).toMatchObject({ size: 24, tournamentMode: 'super' });
  });

  it('keeps the fixed-pairs format of groups when the size exists there', () => {
    const super12 = base('open', 12);
    const fixed = withTableOption(super12, tableOptions(super12)[3]);
    expect(withTableSize(fixed, 24, 'groups')).toMatchObject({ groupFormat: 'fixed' });
  });
});

describe('withTableOption', () => {
  it('gives the tournament the classic controls give', () => {
    const start = base('open', 12);
    for (const option of tableOptions(start)) {
      const byHand =
        option.mode === 'super'
          ? withTournamentMode(start, 'super')
          : withGroupFormat(withTournamentMode(start, 'groups'), option.groupFormat);
      const chosen = withTableOption(start, option);
      expect(chosen.tournamentMode).toBe(option.mode);
      expect(chosen.size).toBe(12);
      expect(chosen.courts).toBe(option.mode === 'super' ? option.courts : byHand.courts);
      expect(chosen.roundCount).toBe(option.rounds);
    }
  });

  it('marks the option the tournament is on, and follows the choice', () => {
    const start = base('mixed', 12);
    const options = tableOptions(start);
    expect(selectedTableOption(start, options)?.id).toBe('super-rotating--3');
    for (const option of options) {
      expect(selectedTableOption(withTableOption(start, option), options)?.id).toBe(option.id);
    }
  });

  it('keeps what the person typed (name, hosting, players)', () => {
    const start = { ...base('open', 12), name: 'Meu', hostingMode: 'shared' as const };
    const chosen = withTableOption(start, tableOptions(start)[2]);
    expect(chosen).toMatchObject({ name: 'Meu', hostingMode: 'shared', tournamentMode: 'groups' });
  });
});

describe('withTableGames', () => {
  it('sets 6 games on arriving at a table with an estimate and puts 4 back on leaving it', () => {
    const open = base('open', 8);
    const mixed16 = base('mixed', 16);
    const arrived = withTableGames(open, mixed16);
    expect(arrived.gamesToWin).toBe(6);
    expect(withTableGames(arrived, { ...open })).toMatchObject({ gamesToWin: 4 });
    expect(withTableGames(arrived, withSize(arrived, 12)).gamesToWin).toBe(6);
  });

  it('leaves 5 games alone when leaving, and changes nothing between two tables without an estimate', () => {
    const was = { ...base('mixed', 12), gamesToWin: 6 };
    expect(withTableGames(was, { ...base('open', 12), gamesToWin: 5 }).gamesToWin).toBe(5);
    expect(withTableGames(base('open', 8), base('open', 12)).gamesToWin).toBe(4);
  });
});

describe('tableOptions property', () => {
  const doubles = fc.constantFrom<DoublesFormat>('open', 'mixed');
  const sizes = fc.constantFrom<TournamentSize>(8, 10, 12, 16, 20, 24);

  it('a size chosen inside a mode never changes the mode', () => {
    fc.assert(
      fc.property(doubles, fc.constantFrom<TournamentMode>('super', 'groups'), sizes, (format, mode, size) => {
        const start = withDoublesFormat(tournamentState(), format);
        const chosen = withTableSize(withTournamentMode(start, mode), size, mode);
        expect(chosen.tournamentMode).toBe(mode);
      }),
    );
  });

  it('every option is valid: same size, courts the format allows, rounds the format needs, one id each', () => {
    fc.assert(
      fc.property(doubles, sizes, (format, size) => {
        const start = withTableSize(withDoublesFormat(tournamentState(), format), size);
        if (start.size !== size) return;
        const options = tableOptions(start);
        expect(new Set(options.map((o) => o.id)).size).toBe(options.length);
        for (const option of options) {
          const chosen = withTableOption(start, option);
          expect(chosen.size).toBe(size);
          expect(chosen.roundCount).toBe(requiredRounds(chosen));
          expect(option.courtChoices).toContain(chosen.courts);
          expect(Number.isInteger(option.matchesPerAthlete)).toBe(true);
          expect(option.rounds).toBeGreaterThan(0);
        }
      }),
    );
  });
});
