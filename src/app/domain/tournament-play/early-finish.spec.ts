import { describe, expect, it } from 'vitest';
import type { TournamentState } from '../../core/models';
import { match, namedPlayers, round, tournamentState } from '../../testing/tournament-state';
import { createStandingsMemo } from '../tournament-view/standings';
import { canGenerateFinals, earlyFinishReady, finalsPageStatus, leavesRoundsUnplayed } from './finals';

/** A Super 12 on 3 courts with 11 rounds where all 12 athletes play every round: 11 matches planned for each. */
function super12(scoredRounds: number, extra: Partial<TournamentState> = {}): TournamentState {
  const rounds = Array.from({ length: 11 }, (_, index) =>
    round(
      index + 1,
      [
        match(`r${index}a`, ['p1', 'p2'], ['p3', 'p4']),
        match(`r${index}b`, ['p5', 'p6'], ['p7', 'p8']),
        match(`r${index}c`, ['p9', 'p10'], ['p11', 'p12']),
      ].map((m) => (index < scoredRounds ? { ...m, scoreA: 4, scoreB: 2 } : m)),
    ),
  );
  return tournamentState({ size: 12, courts: 3, players: namedPlayers(12), rounds, earlyFinish: true, ...extra });
}

const standings = (state: TournamentState) => createStandingsMemo()(state).all;

describe('earlyFinishReady', () => {
  it('is not ready under half of each athlete’s matches', () => {
    const state = super12(5);
    expect(earlyFinishReady(state, standings(state))).toBe(false);
    expect(finalsPageStatus(state, () => standings(state))).toBe('locked');
  });

  it('is ready when everybody has played the same number, from half of them', () => {
    const state = super12(6);
    expect(earlyFinishReady(state, standings(state))).toBe(true);
    expect(finalsPageStatus(state, () => standings(state))).toBe('ready');
    expect(canGenerateFinals(state, standings(state), true)).toBe(true);
    expect(canGenerateFinals(state, standings(state), false)).toBe(false);
    expect(leavesRoundsUnplayed(state)).toBe(true);
  });

  it('waits while the numbers of matches differ', () => {
    const state = super12(6);
    state.rounds[6].matches[0] = { ...state.rounds[6].matches[0], scoreA: 4, scoreB: 1 };
    expect(earlyFinishReady(state, standings(state))).toBe(false);
  });

  it('is off without the stamp, so a tournament drawn before keeps every round', () => {
    const state = super12(6, { earlyFinish: undefined });
    expect(earlyFinishReady(state, standings(state))).toBe(false);
    expect(finalsPageStatus(state, () => standings(state))).toBe('locked');
  });

  it('is off when the switch is turned off', () => {
    const state = super12(8, { earlyFinish: false });
    expect(earlyFinishReady(state, standings(state))).toBe(false);
  });

  it('is not an early finish when every match has a score', () => {
    const state = super12(11);
    expect(earlyFinishReady(state, standings(state))).toBe(false);
    expect(leavesRoundsUnplayed(state)).toBe(false);
    expect(finalsPageStatus(state, () => standings(state))).toBe('ready');
  });
});
