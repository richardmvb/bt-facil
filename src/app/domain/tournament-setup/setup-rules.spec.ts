import { describe, expect, it } from 'vitest';
import { namedPlayers, tournamentState } from '../../testing/tournament-state';
import {
  isMixedSuper12,
  isOpenSuper16,
  usesCourtQueue,
  usesMixedFinals,
  usesShortTable,
  usesSingleRotation,
} from '../tournament-view/format';
import {
  availableCourts,
  availableGamesToWin,
  availableSizes,
  enrollment,
  newTournament,
  normalizeStoredTournament,
  requiredRounds,
  reviewKind,
  withCourts,
  withDoublesFormat,
  withEarlyFinals,
  withEarlyFinish,
  withEarlyFinishChoice,
  withFinalsPairing,
  withGroupFormat,
  withGroupSize,
  withHostingMode,
  withMixedFinalFormat,
  withSize,
  withTournamentMode,
  withTrimmedName,
} from './setup-rules';

describe('setup rules', () => {
  it('starts from a Super 8 on this device', () => {
    expect(newTournament('2026-11-16T10:00:00.000Z')).toMatchObject({
      size: 8,
      courts: 2,
      tournamentMode: 'super',
      hostingMode: 'local',
      players: [],
      rounds: [],
      createdAt: '2026-11-16T10:00:00.000Z',
    });
  });

  it('lists the sizes, courts, games and rounds each format allows', () => {
    const super8 = tournamentState();
    expect(availableSizes(super8)).toEqual([8, 10, 12, 16, 24]);
    expect(availableGamesToWin(super8)).toEqual([3, 4, 5, 6]);
    expect(availableCourts(super8)).toEqual([2]);
    expect(requiredRounds(super8)).toBe(7);
    expect(availableCourts(tournamentState({ size: 24, doublesFormat: 'mixed' }))).toEqual([6, 3]);
    expect(requiredRounds(tournamentState({ size: 24, courts: 3, doublesFormat: 'mixed' }))).toBe(24);
    expect(requiredRounds(tournamentState({ size: 24, courts: 6, doublesFormat: 'mixed' }))).toBe(12);
    expect(requiredRounds(tournamentState({ size: 24, courts: 3 }))).toBe(46);
    expect(requiredRounds(tournamentState({ size: 10 }))).toBe(10);
    expect(requiredRounds(tournamentState({ size: 12, courts: 2 }))).toBe(12);
    const groups = tournamentState({ tournamentMode: 'groups', size: 12, courts: 3 });
    expect(availableSizes(groups)).toEqual([8, 12, 20, 24]);
    expect(availableGamesToWin(groups)).toEqual([4, 5, 6]);
    expect(availableCourts(groups)).toEqual([3]);
    expect(requiredRounds(groups)).toBe(3);
    expect(requiredRounds({ ...groups, groupFormat: 'fixed' })).toBe(5);
  });

  it('changing the size re-derives courts, rounds and fixed pairs, and ignores an impossible size', () => {
    const next = withSize(tournamentState(), 12);
    expect(next).toMatchObject({ size: 12, courts: 2, roundCount: 12 });
    expect(withSize(tournamentState(), 9)).toEqual(tournamentState());
    const fixed = tournamentState({ tournamentMode: 'groups', groupFormat: 'fixed', players: namedPlayers(8) });
    expect(withSize(fixed, 12).fixedPairs).toEqual([]);
  });

  it('switching to groups keeps a valid size, resets an invalid one and normalizes the games', () => {
    const groups = withTournamentMode(tournamentState({ size: 10, gamesToWin: 3 }), 'groups');
    expect(groups).toMatchObject({ tournamentMode: 'groups', size: 8, courts: 2, gamesToWin: 4, roundCount: 3 });
    expect(withTournamentMode(tournamentState({ size: 12 }), 'groups').size).toBe(12);
  });

  it('courts outside the format are ignored, and leaving the early-finals format turns them off', () => {
    const early = tournamentState({ size: 24, doublesFormat: 'mixed', courts: 3, earlyFinalsEnabled: true });
    expect(withCourts(early, 5)).toBe(early);
    expect(withCourts(early, 6)).toMatchObject({ courts: 6, earlyFinalsEnabled: false, roundCount: 12 });
  });

  it('doubles format and group format re-derive courts and fixed pairs; a started tournament keeps its doubles', () => {
    const mixed = withDoublesFormat(tournamentState({ size: 24, courts: 6 }), 'mixed');
    expect(mixed).toMatchObject({ doublesFormat: 'mixed', courts: 6, roundCount: 12 });
    const started = tournamentState({
      rounds: [{ number: 1, matches: [], restingPlayerIds: [] }],
    });
    expect(withDoublesFormat(started, 'mixed')).toBe(started);
    const fixed = withGroupFormat(tournamentState({ tournamentMode: 'groups', players: namedPlayers(8) }), 'fixed');
    expect(fixed.fixedPairs).toEqual([
      ['p1', 'p2'],
      ['p3', 'p4'],
      ['p5', 'p6'],
      ['p7', 'p8'],
    ]);
    expect(fixed.roundCount).toBe(3);
  });

  it('hosting mode turns the athletes projection on for shared and off for local', () => {
    expect(withHostingMode(tournamentState(), 'shared')).toMatchObject({
      hostingMode: 'shared',
      qualificationStats: true,
    });
    expect(withHostingMode(tournamentState({ qualificationStats: false }), 'shared').qualificationStats).toBe(false);
    expect(withHostingMode(tournamentState({ qualificationStats: true }), 'local').qualificationStats).toBe(false);
  });

  it('early finals only exist for the Super 24 mixed on 3 courts', () => {
    const plain = tournamentState();
    expect(withEarlyFinals(plain, true)).toBe(plain);
    expect(withMixedFinalFormat(plain, 'direct')).toBe(plain);
    const early = tournamentState({ size: 24, courts: 3, doublesFormat: 'mixed' });
    expect(withEarlyFinals(early, true)).toMatchObject({ earlyFinalsEnabled: true, mixedFinalFormat: 'knockout' });
    expect(withMixedFinalFormat(early, 'direct').mixedFinalFormat).toBe('direct');
  });

  it('a blank name falls back to a default', () => {
    expect(withTrimmedName(tournamentState({ name: '   ' })).name).toBe('Meu torneio');
    expect(withTrimmedName(tournamentState({ name: ' Sábado ' })).name).toBe('Sábado');
  });

  it('describes the enrolment and the review for the screen', () => {
    expect(enrollment(tournamentState({ players: namedPlayers(3) }))).toEqual({ kind: 'open', missing: 5 });
    expect(enrollment(tournamentState({ hostingMode: 'shared' }))).toEqual({ kind: 'shared', missing: 8 });
    const mixed = tournamentState({
      doublesFormat: 'mixed',
      players: [...namedPlayers(2, 'male'), ...namedPlayers(1, 'female')],
    });
    expect(enrollment(mixed)).toEqual({ kind: 'mixed', missing: 5, men: 2, women: 1, half: 4 });
    expect(reviewKind(tournamentState())).toBe('super');
    expect(reviewKind(tournamentState({ tournamentMode: 'groups' }))).toBe('groups');
    expect(reviewKind(tournamentState({ tournamentMode: 'groups', groupFormat: 'fixed' }))).toBe('fixedPairs');
    expect(reviewKind(tournamentState({ tournamentMode: 'groups', size: 20 }))).toBe('groupsQualification');
  });
});

describe('normalizeStoredTournament', () => {
  it('keeps a stored mixed Super 16 on 2 courts and does not fall back to a size over four', () => {
    const stored = tournamentState({ size: 16, courts: 4, doublesFormat: 'mixed', mixedRotation: 'single' });
    expect(normalizeStoredTournament(stored).courts).toBe(availableCourts(stored)[0]);
    expect(normalizeStoredTournament(tournamentState({ size: 16, courts: 2 })).courts).toBe(2);
  });

  it('fills what an older version did not store, without changing the input', () => {
    const stored = tournamentState({ players: namedPlayers(8) });
    const before = JSON.stringify(stored);
    const state = normalizeStoredTournament(stored);
    expect(state).toMatchObject({
      tournamentMode: 'super',
      doublesFormat: 'open',
      hostingMode: 'local',
      groupFormat: 'rotating',
      groups: [],
      fixedPairs: [],
      finals: null,
      tieBreakDraws: [],
    });
    expect(state).not.toBe(stored);
    expect(JSON.stringify(stored)).toBe(before);
  });

  it('keeps what is stored', () => {
    const state = normalizeStoredTournament(
      tournamentState({ tournamentMode: 'groups', doublesFormat: 'mixed', hostingMode: 'shared', size: 12, courts: 3 }),
    );
    expect(state).toMatchObject({ tournamentMode: 'groups', doublesFormat: 'mixed', hostingMode: 'shared' });
  });

  it('fits courts and rounds to the size while there is no schedule', () => {
    const state = normalizeStoredTournament(tournamentState({ size: 12, courts: 5, roundCount: 1 }));
    expect(state.courts).toBe(3);
    expect(state.roundCount).toBe(requiredRounds(state));
  });

  it('leaves courts and rounds of a tournament that has a schedule', () => {
    const round = { id: 'r1', number: 1, matches: [], resting: [] };
    const stored = tournamentState({ courts: 5, roundCount: 1, rounds: [round as never] });
    const state = normalizeStoredTournament(stored);
    expect(state.courts).toBe(5);
    expect(state.roundCount).toBe(1);
  });
});

describe('Grupos 20', () => {
  const groups = (extra = {}) => withTournamentMode(tournamentState({ size: 12, ...extra }), 'groups');

  it('offers 20 only for open rotating groups', () => {
    expect(availableSizes(groups())).toEqual([8, 12, 20, 24]);
    expect(availableSizes(withGroupFormat(groups(), 'fixed'))).toEqual([8, 12, 24]);
    expect(availableSizes(withDoublesFormat(groups(), 'mixed'))).toEqual([8, 12, 24]);
    expect(availableSizes(tournamentState())).toEqual([8, 10, 12, 16, 24]);
  });

  it('5 groups of 4 by default: 5 courts and 3 rounds; 4 groups of 5: 4 courts and 5 rounds', () => {
    const twenty = withSize(groups(), 20);
    expect(twenty).toMatchObject({ size: 20, courts: 5, roundCount: 3 });
    const five = withGroupSize(twenty, 5);
    expect(five).toMatchObject({ groupSize: 5, courts: 4, roundCount: 5 });
    expect(withGroupSize(five, 4)).toMatchObject({ groupSize: 4, courts: 5, roundCount: 3 });
  });

  it('the group size and the pairing only exist in this format, and are cleared when it is left', () => {
    expect(withGroupSize(groups(), 5)).toEqual(groups());
    expect(withFinalsPairing(groups(), 'seededDraw')).toEqual(groups());
    const chosen = withFinalsPairing(withGroupSize(withSize(groups(), 20), 5), 'seededDraw');
    expect(chosen).toMatchObject({ groupSize: 5, finalsPairing: 'seededDraw' });
    const smaller = withSize(chosen, 12);
    expect(smaller.groupSize).toBeUndefined();
    expect(smaller.finalsPairing).toBeUndefined();
    const fixed = withGroupFormat(chosen, 'fixed');
    expect(fixed).toMatchObject({ size: 24, courts: 6 });
    expect(fixed.groupSize).toBeUndefined();
    const mixed = withDoublesFormat(chosen, 'mixed');
    expect(mixed.size).toBe(24);
    expect(mixed.finalsPairing).toBeUndefined();
    expect(withTournamentMode(chosen, 'super').size).toBe(24);
  });

  it('the group size is fixed once a schedule exists, and the pairing once the finals exist', () => {
    const base = withGroupSize(withSize(groups(), 20), 5);
    const drawn = { ...base, rounds: [{ number: 1, matches: [], restingPlayerIds: [] }] };
    expect(withGroupSize(drawn, 4)).toBe(drawn);
    expect(withFinalsPairing(drawn, 'seededDraw').finalsPairing).toBe('seededDraw');
    const finished = { ...drawn, finals: { matches: [], complete: false, podiumPlayerIds: [] } };
    expect(withFinalsPairing(finished, 'seededDraw')).toBe(finished);
  });

  it('fits the courts of a stored 20-player tournament without a schedule', () => {
    const stored = normalizeStoredTournament(
      tournamentState({ size: 20, courts: 3, tournamentMode: 'groups', groupSize: 5, groupFormat: 'rotating' }),
    );
    expect(stored).toMatchObject({ courts: 3, roundCount: 5 });
    const tooMany = normalizeStoredTournament(
      tournamentState({ size: 20, courts: 5, tournamentMode: 'groups', groupSize: 5, groupFormat: 'rotating' }),
    );
    expect(tooMany).toMatchObject({ courts: 4, roundCount: 5 });
  });

  it('the 20-player format allows fewer courts than groups, and then the courts are a queue', () => {
    const five = withSize(groups(), 20);
    expect(availableCourts(five)).toEqual([5, 4, 3, 2]);
    expect(usesCourtQueue(five)).toBe(false);
    const three = withCourts(five, 3);
    expect(three).toMatchObject({ courts: 3, roundCount: 3 });
    expect(usesCourtQueue(three)).toBe(true);
    const four = withGroupSize(three, 5);
    expect(availableCourts(four)).toEqual([4, 3, 2]);
    expect(four.courts).toBe(4);
    expect(usesCourtQueue(withCourts(four, 2))).toBe(true);
    expect(usesCourtQueue(withSize(groups(), 12))).toBe(false);
  });
});

describe('the Super 12 short table', () => {
  const mixed12 = withSize(withDoublesFormat(newTournament('2026-12-14T10:00:00.000Z'), 'mixed'), 12);
  const short = mixed12;
  /** A mixed Super 12 saved before the short table existed: no `mixedRotation`, the full table. */
  const full = (() => {
    const { mixedRotation: _, ...rest } = mixed12;
    return { ...rest, courts: 2, roundCount: 12 } as typeof mixed12;
  })();

  it('is the table of every new mixed Super 12', () => {
    expect(mixed12).toMatchObject({ size: 12, mixedRotation: 'single', courts: 3, roundCount: 6 });
    expect(availableCourts(mixed12)).toEqual([3, 2]);
    // Out of the format and back: the short table again, with the courts the person had.
    const back = withDoublesFormat(withSize(withDoublesFormat(mixed12, 'open'), 12), 'mixed');
    expect(back).toMatchObject({ mixedRotation: 'single' });
    expect(back.roundCount).toBe(requiredRounds(back));
  });

  it('is 6 rounds on 3 courts by default, or 9 rounds on 2', () => {
    expect(requiredRounds(short)).toBe(6);
    const twoCourts = withCourts(short, 2);
    expect(twoCourts).toMatchObject({ mixedRotation: 'single', courts: 2, roundCount: 9 });
    expect(requiredRounds(twoCourts)).toBe(9);
    expect(withCourts(twoCourts, 3)).toEqual(short);
    expect(withCourts(short, 4)).toBe(short);
  });

  it('goes back to 3 courts when another size is chosen and back', () => {
    const two = withCourts(short, 2);
    expect(withSize(two, 12)).toMatchObject({ mixedRotation: 'single', courts: 3, roundCount: 6 });
    expect(withSize(withSize(two, 16), 12)).toMatchObject({ mixedRotation: 'single', courts: 3, roundCount: 6 });
  });

  it('leaves a full table saved before as it is, until its size or format is changed', () => {
    expect(full.mixedRotation).toBeUndefined();
    expect(availableCourts(full)).toEqual([2, 3]);
    expect(normalizeStoredTournament(full)).toMatchObject({ courts: 2, roundCount: 12 });
    expect(withCourts(full, 3)).toMatchObject({ courts: 3, roundCount: 11 });
    expect(full.mixedRotation).toBeUndefined();
    const drawn = { ...full, rounds: [{ number: 1, matches: [], restingPlayerIds: [] }] };
    expect(withDoublesFormat(drawn, 'mixed')).toBe(drawn);
  });

  it('is forgotten when the format no longer has it', () => {
    for (const next of [
      withSize(short, 24),
      withSize(short, 8),
      withDoublesFormat(short, 'open'),
      withTournamentMode(short, 'groups'),
    ]) {
      expect('mixedRotation' in next).toBe(false);
    }
    expect(withSize(short, 24)).toMatchObject({ courts: 6, roundCount: 12 });
    expect(withDoublesFormat(short, 'open')).toMatchObject({ courts: 3, roundCount: 11 });
  });

  it('reads back from a device with the courts and rounds it needs', () => {
    const stored = { ...short, courts: 4, roundCount: 12 };
    expect(normalizeStoredTournament(stored)).toMatchObject({ mixedRotation: 'single', courts: 3, roundCount: 6 });
    // A stored short table on 3 courts (the only choice before) and one on 2 both stay as they are.
    expect(normalizeStoredTournament(short)).toMatchObject({ courts: 3, roundCount: 6 });
    expect(normalizeStoredTournament({ ...short, courts: 2, roundCount: 12 })).toMatchObject({
      mixedRotation: 'single',
      courts: 2,
      roundCount: 9,
    });
  });
});

describe('the Super 16', () => {
  const mixed = withDoublesFormat(newTournament('2026-12-14T10:00:00.000Z'), 'mixed');
  const sixteen = withSize(mixed, 16);

  it('is offered to every Super, mixed or open, and never to groups', () => {
    expect(availableSizes(mixed)).toEqual([8, 10, 12, 16, 24]);
    expect(availableSizes(withDoublesFormat(mixed, 'open'))).toEqual([8, 10, 12, 16, 24]);
    expect(availableSizes(withTournamentMode(mixed, 'groups'))).toEqual([8, 12, 24]);
    expect(availableSizes(withTournamentMode(withDoublesFormat(mixed, 'open'), 'groups'))).toEqual([8, 12, 20, 24]);
  });

  it('open: the same short table, 16 rounds on 2 courts or 11 on 3, and no per-gender finals', () => {
    const open = withSize(withDoublesFormat(mixed, 'open'), 16);
    expect(open).toMatchObject({ size: 16, courts: 2, roundCount: 16 });
    expect(isOpenSuper16(open)).toBe(true);
    expect(usesShortTable(open)).toBe(true);
    expect(usesSingleRotation(open)).toBe(false);
    expect(usesMixedFinals(open)).toBe(false);
    expect(availableCourts(open)).toEqual([2, 3]);
    expect(withCourts(open, 3)).toMatchObject({ courts: 3, roundCount: 11 });
    expect(isOpenSuper16(withTournamentMode(open, 'groups'))).toBe(false);
  });

  it('is 16 rounds on 2 courts by default, or 11 rounds on 3', () => {
    expect(sixteen).toMatchObject({ size: 16, courts: 2, roundCount: 16 });
    expect(sixteen.mixedRotation).toBeUndefined();
    expect(availableCourts(sixteen)).toEqual([2, 3]);
    expect(requiredRounds(sixteen)).toBe(16);
    const threeCourts = withCourts(sixteen, 3);
    expect(threeCourts).toMatchObject({ size: 16, courts: 3, roundCount: 11 });
    expect(requiredRounds(threeCourts)).toBe(11);
    expect(withCourts(threeCourts, 2)).toEqual(sixteen);
    expect(withCourts(sixteen, 6)).toBe(sixteen);
  });

  it('goes back to 2 courts when another size is chosen and back, and a stored one keeps its courts', () => {
    expect(withSize(withSize(withCourts(sixteen, 3), 12), 16)).toMatchObject({ courts: 2, roundCount: 16 });
    const stored = withCourts(sixteen, 3);
    expect(normalizeStoredTournament(stored)).toMatchObject({ courts: 3, roundCount: 11 });
    expect(normalizeStoredTournament({ ...stored, courts: 4 })).toMatchObject({ courts: 2, roundCount: 16 });
  });

  it('is not a Super 12, and leaves no table flag behind when the size changes to 16', () => {
    expect(isMixedSuper12(sixteen)).toBe(false);
    expect(withSize(withSize(mixed, 12), 16)).toEqual(sixteen);
  });

  it('gives way to another size, or to the open format, with that format own courts and rounds', () => {
    expect(withSize(sixteen, 12)).toMatchObject({ size: 12, courts: 3, roundCount: 6 });
    expect(withSize(sixteen, 24)).toMatchObject({ size: 24, courts: 6, roundCount: 12 });
    expect(withDoublesFormat(sixteen, 'open')).toMatchObject({ size: 16, courts: 2, roundCount: 16 });
    expect(withTournamentMode(sixteen, 'groups')).toMatchObject({ size: 8 });
  });
});

describe('early finish', () => {
  const super16 = (patch = {}) => tournamentState({ size: 16, courts: 2, players: namedPlayers(16), ...patch });

  it('is stamped at the draw of a Super with more than 10 rounds, and of no other format', () => {
    expect(requiredRounds(super16())).toBeGreaterThan(10);
    expect(withEarlyFinish(super16()).earlyFinish).toBe(true);
    expect(withEarlyFinish(tournamentState({ size: 24, courts: 3 })).earlyFinish).toBe(true);
    expect(withEarlyFinish(tournamentState({ size: 12, courts: 2 })).earlyFinish).toBe(true);
    expect(withEarlyFinish(tournamentState({ size: 8 })).earlyFinish).toBeUndefined();
    expect(withEarlyFinish(tournamentState({ size: 24, tournamentMode: 'groups' })).earlyFinish).toBeUndefined();
  });

  it('is never stamped on a tournament that already has rounds', () => {
    const drawn = super16({ rounds: [{ number: 1, matches: [], restingPlayerIds: [] }] });
    expect(withEarlyFinish(drawn).earlyFinish).toBeUndefined();
  });

  it('can be switched only where it was stamped, and not once the finals exist', () => {
    const stamped = withEarlyFinish(super16());
    expect(withEarlyFinishChoice(stamped, false).earlyFinish).toBe(false);
    expect(withEarlyFinishChoice(withEarlyFinishChoice(stamped, false), true).earlyFinish).toBe(true);
    expect(withEarlyFinishChoice(super16(), true).earlyFinish).toBeUndefined();
    const finals = { matches: [], complete: false, podiumPlayerIds: [] };
    expect(withEarlyFinishChoice({ ...stamped, finals }, false).earlyFinish).toBe(true);
  });
});
