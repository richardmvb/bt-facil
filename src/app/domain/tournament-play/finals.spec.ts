import { describe, expect, it } from 'vitest';
import { match, namedPlayers, round, tournamentState } from '../../testing/tournament-state';
import type { FinalStage, Match, PlayerStanding } from '../../core/models';
import {
  canDiscardFinals,
  canGenerateFinals,
  earlyFinalsReady,
  withFinalsFormat,
  withFinishedAt,
  withoutFinals,
} from './finals';

const row = (matchesPlayed: number): PlayerStanding => ({
  playerId: 'x',
  name: 'x',
  setsWon: 0,
  gamesFor: 0,
  gamesAgainst: 0,
  gameBalance: 0,
  rests: 0,
  matchesPlayed,
});

const complete = tournamentState({
  players: namedPlayers(8),
  rounds: [round(1, [match('m1', ['p1', 'p2'], ['p3', 'p4'], 4, 1), match('m2', ['p5', 'p6'], ['p7', 'p8'], 4, 2)])],
});

describe('canGenerateFinals', () => {
  it('needs a complete schedule, eight players, no finals and permission to edit', () => {
    expect(canGenerateFinals(complete, [], true)).toBe(true);
    expect(canGenerateFinals(complete, [], false)).toBe(false);
    expect(
      canGenerateFinals({ ...complete, finals: { matches: [], complete: false, podiumPlayerIds: [] } }, [], true),
    ).toBe(false);
    expect(canGenerateFinals({ ...complete, players: namedPlayers(6) }, [], true)).toBe(false);
  });

  it('waits while a match is unplayed', () => {
    const open = { ...complete, rounds: [round(1, [match('m1', ['p1', 'p2'], ['p3', 'p4'])])] };
    expect(canGenerateFinals(open, [], true)).toBe(false);
  });

  it('is false without a schedule', () => {
    expect(canGenerateFinals({ ...complete, rounds: [] }, [], true)).toBe(false);
  });
});

describe('earlyFinalsReady', () => {
  const super24 = tournamentState({
    size: 24,
    courts: 3,
    doublesFormat: 'mixed',
    earlyFinalsEnabled: true,
    players: namedPlayers(12),
  });

  it('holds when every player has played the same number of matches', () => {
    expect(earlyFinalsReady(super24, [row(5), row(5)])).toBe(true);
    expect(earlyFinalsReady(super24, [row(5), row(4)])).toBe(false);
    expect(earlyFinalsReady(super24, [row(0), row(0)])).toBe(false);
    expect(earlyFinalsReady(super24, [])).toBe(false);
  });

  it('needs the option to be on and available', () => {
    expect(earlyFinalsReady({ ...super24, earlyFinalsEnabled: false }, [row(5)])).toBe(false);
    expect(earlyFinalsReady({ ...super24, courts: 6 }, [row(5)])).toBe(false);
  });
});

describe('withFinishedAt', () => {
  it('returns a new tournament with the end time', () => {
    const next = withFinishedAt(complete, '2026-11-17T12:00:00.000Z');
    expect(next.finishedAt).toBe('2026-11-17T12:00:00.000Z');
    expect(complete.finishedAt).toBeUndefined();
  });
});

describe('the finals format and the change of mind', () => {
  const open24 = tournamentState({ size: 24, courts: 6, players: namedPlayers(24) });
  const final = (kind: 'championship' | 'third-place', court: number, ids: string[]): Match => ({
    id: `final-${kind}`,
    court,
    teamA: [ids[0], ids[1]],
    teamB: [ids[2], ids[3]],
    scoreA: null,
    scoreB: null,
    phase: 'final',
    finalKind: kind,
    tieBreakA: null,
    tieBreakB: null,
  });
  const stage: FinalStage = {
    matches: [final('championship', 1, ['p1', 'p3', 'p2', 'p4']), final('third-place', 2, ['p5', 'p7', 'p6', 'p8'])],
    complete: false,
    podiumPlayerIds: [],
  };

  it('is set only where it is offered and while there are no finals', () => {
    expect(withFinalsFormat(open24, 'knockout').finalsFormat).toBe('knockout');
    const twelve = tournamentState({ size: 12, courts: 3, players: namedPlayers(12) });
    expect(withFinalsFormat(twelve, 'knockout')).toBe(twelve);
    const withFinals = { ...open24, finals: stage };
    expect(withFinalsFormat(withFinals, 'knockout')).toBe(withFinals);
  });

  it('throws the finals away only while none has a score and the tournament is not finished', () => {
    const fresh = { ...open24, finals: stage };
    expect(canDiscardFinals(fresh)).toBe(true);
    expect(withoutFinals(fresh).finals).toBeNull();
    const scored = { ...fresh, finals: { ...stage, matches: [{ ...stage.matches[0], scoreA: 6 }, stage.matches[1]] } };
    expect(canDiscardFinals(scored)).toBe(false);
    expect(withoutFinals(scored)).toBe(scored);
    const live = {
      ...fresh,
      finals: { ...stage, matches: [{ ...stage.matches[0], livePoints: ['A' as const] }, stage.matches[1]] },
    };
    expect(canDiscardFinals(live)).toBe(false);
    const liveNoPoint = {
      ...fresh,
      finals: { ...stage, matches: [{ ...stage.matches[0], livePoints: [] }, stage.matches[1]] },
    };
    expect(canDiscardFinals(liveNoPoint)).toBe(true);
    expect(canDiscardFinals({ ...fresh, finishedAt: '2026-12-16T20:00:00.000Z' })).toBe(false);
    expect(canDiscardFinals(open24)).toBe(false);
  });

  it('is never offered where the format has no choice', () => {
    const eight = tournamentState({ players: namedPlayers(8), finals: stage });
    expect(canDiscardFinals(eight)).toBe(false);
  });
});
