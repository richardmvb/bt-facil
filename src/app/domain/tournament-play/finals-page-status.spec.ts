import { describe, expect, it } from 'vitest';
import type { TournamentState } from '../../core/models';
import { storedTournament } from '../../testing/tournament-state';
import { createStandingsMemo } from '../tournament-view/standings';
import { finalsPageStatus } from './finals';

const standings = (state: TournamentState) => () => createStandingsMemo()(state).all;

function scored(): TournamentState {
  const state = storedTournament();
  return {
    ...state,
    rounds: state.rounds.map((round) => ({
      ...round,
      matches: round.matches.map((match) => ({ ...match, scoreA: 4, scoreB: 2 })),
    })),
  };
}

describe('finalsPageStatus', () => {
  it('is locked while a match has no score', () => {
    expect(finalsPageStatus(storedTournament(), standings(storedTournament()))).toBe('locked');
  });

  it('is locked with no schedule', () => {
    const state = { ...storedTournament(), rounds: [] };
    expect(finalsPageStatus(state, standings(state))).toBe('locked');
  });

  it('is ready once every match has a score and no finals exist', () => {
    const state = scored();
    expect(finalsPageStatus(state, standings(state))).toBe('ready');
  });

  it('is open once the finals exist, whoever is looking', () => {
    const state = scored();
    const withFinals = { ...state, finals: { matches: [], complete: false, podiumPlayerIds: [] } };
    expect(finalsPageStatus(withFinals, standings(withFinals))).toBe('open');
  });

  it('does not read the standings when the schedule is over', () => {
    const state = scored();
    expect(
      finalsPageStatus(state, () => {
        throw new Error('standings read');
      }),
    ).toBe('ready');
  });
});
