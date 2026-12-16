import { describe, expect, it } from 'vitest';
import { match, round, tournamentState } from '../../testing/tournament-state';
import { historyRounds, isCancelledMatch, roundsCutShort, spotlightRound, viewerRounds } from './rounds';

const played = round(1, [match('a', ['p1', 'p2'], ['p3', 'p4'], 4, 1)]);
const half = round(2, [match('b', ['p1', 'p3'], ['p2', 'p4'], 4, 2), match('c', ['p1', 'p4'], ['p2', 'p3'])]);
const pending = round(3, [match('d', ['p2', 'p4'], ['p1', 'p3'])]);

describe('viewer rounds', () => {
  it('shows every round while the tournament runs', () => {
    const state = tournamentState({ rounds: [played, half, pending], earlyFinalsEnabled: true });
    expect(viewerRounds(state)).toBe(state.rounds);
  });

  it('hides unplayed matches and empty rounds after early finals ended the group stage', () => {
    const state = tournamentState({
      rounds: [played, half, pending],
      earlyFinalsEnabled: true,
      finishedAt: '2026-11-13T12:00:00.000Z',
    });
    expect(viewerRounds(state).map((r) => [r.number, r.matches.map((m) => m.id)])).toEqual([
      [1, ['a']],
      [2, ['b']],
    ]);
  });

  it('keeps every round of a finished tournament without early finals', () => {
    const state = tournamentState({ rounds: [played, half, pending], finishedAt: '2026-11-13T12:00:00.000Z' });
    expect(viewerRounds(state)).toHaveLength(3);
  });

  it('puts the first round with a pending match on court, and the others in the history', () => {
    const rounds = [played, half, pending];
    const spotlight = spotlightRound(rounds);
    expect(spotlight?.number).toBe(2);
    expect(historyRounds(rounds, spotlight).map((r) => r.number)).toEqual([1, 3]);
  });

  it('has nothing on court once every round is played', () => {
    expect(spotlightRound([played])).toBeNull();
    expect(historyRounds([played], null)).toEqual([played]);
  });
});

describe('rounds cut short by an early finish', () => {
  const finals = { matches: [], complete: false, podiumPlayerIds: [] };

  it('keeps every round visible, and calls a match without a score cancelled once the finals exist', () => {
    const state = tournamentState({ rounds: [played, half, pending], earlyFinish: true, finals });
    expect(roundsCutShort(state)).toBe(true);
    expect(viewerRounds(state)).toBe(state.rounds);
    expect(isCancelledMatch(state, half.matches[0])).toBe(false);
    expect(isCancelledMatch(state, half.matches[1])).toBe(true);
    expect(isCancelledMatch(state, pending.matches[0])).toBe(true);
  });

  it('cancels nothing before the finals, without the stamp, or with the switch off', () => {
    const rounds = [played, half, pending];
    expect(roundsCutShort(tournamentState({ rounds, earlyFinish: true }))).toBe(false);
    expect(roundsCutShort(tournamentState({ rounds, finals }))).toBe(false);
    expect(roundsCutShort(tournamentState({ rounds, earlyFinish: false, finals }))).toBe(false);
    expect(isCancelledMatch(tournamentState({ rounds, finals }), pending.matches[0])).toBe(false);
  });
});
