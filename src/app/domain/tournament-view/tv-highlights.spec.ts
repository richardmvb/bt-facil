import { describe, expect, it } from 'vitest';
import type { Match, Round } from '../../core/models';
import { fixedPairsState, mixedGroups24State, strongerPairWins } from '../../testing/groups20';
import { match, namedPlayers, round, tournamentState } from '../../testing/tournament-state';
import { tvHighlights } from './tv-highlights';

type Pair = [string, string];
type Played = [Pair, Pair, number | null, number | null];

/** A round of the 8-player Super from `[teamA, teamB, scoreA, scoreB]` rows; courts count from 1. */
const roundOf = (number: number, rows: Played[], resting: string[] = []): Round =>
  round(
    number,
    rows.map(([a, b, scoreA, scoreB], index): Match =>
      match(`r${number}m${index + 1}`, a, b, scoreA, scoreB, { court: index + 1 }),
    ),
    resting,
  );

const tournament = (...rounds: Round[]) => tournamentState({ players: namedPlayers(8), rounds });

const NOTHING = { streak: null, biggestScore: null, climb: null };

describe('tvHighlights', () => {
  it('has nothing to say before the first round closes', () => {
    expect(tvHighlights(tournament())).toEqual(NOTHING);
    expect(
      tvHighlights(
        tournament(
          roundOf(1, [
            [['p1', 'p2'], ['p3', 'p4'], 6, 0],
            [['p5', 'p6'], ['p7', 'p8'], null, null],
          ]),
        ),
      ),
    ).toEqual(NOTHING);
  });

  describe('biggestScore', () => {
    it('is the match of the last closed round with the widest margin of games', () => {
      const state = tournament(
        roundOf(1, [
          [['p1', 'p2'], ['p3', 'p4'], 6, 0],
          [['p5', 'p6'], ['p7', 'p8'], 6, 5],
        ]),
        roundOf(2, [
          [['p1', 'p5'], ['p2', 'p6'], 6, 3],
          [['p3', 'p7'], ['p4', 'p8'], 1, 6],
        ]),
        roundOf(3, [[['p1', 'p3'], ['p2', 'p4'], null, null]]),
      );

      expect(tvHighlights(state).biggestScore).toEqual({
        round: 2,
        matchId: 'r2m2',
        court: 2,
        teamA: ['p3', 'p7'],
        teamB: ['p4', 'p8'],
        scoreA: 1,
        scoreB: 6,
        margin: 5,
      });
    });

    it('goes to the lower court on a tie of margins, and ignores a draw', () => {
      const state = tournament(
        roundOf(1, [
          [['p1', 'p2'], ['p3', 'p4'], 4, 4],
          [['p5', 'p6'], ['p7', 'p8'], 6, 4],
          [['p1', 'p3'], ['p2', 'p4'], 2, 4],
        ]),
      );

      expect(tvHighlights(state).biggestScore).toMatchObject({ matchId: 'r1m2', court: 2, margin: 2 });
    });

    it('is absent when every match of the round was a draw', () => {
      const state = tournament(roundOf(1, [[['p1', 'p2'], ['p3', 'p4'], 4, 4]]));

      expect(tvHighlights(state).biggestScore).toBeNull();
    });
  });

  describe('streak', () => {
    const twoRoundsOfWins = () =>
      tournament(
        roundOf(1, [
          [['p1', 'p2'], ['p3', 'p4'], 6, 2],
          [['p5', 'p6'], ['p7', 'p8'], 6, 4],
        ]),
        roundOf(2, [
          [['p1', 'p3'], ['p5', 'p7'], 6, 3],
          [['p2', 'p4'], ['p6', 'p8'], 3, 6],
        ]),
      );

    it('is the athlete with the longest current run of wins, at least two', () => {
      expect(tvHighlights(twoRoundsOfWins()).streak).toEqual({ id: 'p1', playerIds: ['p1'], count: 2 });
    });

    it('breaks the tie between equal runs with the better place', () => {
      // p1 and p3 both won twice, p1 is the one the ranking puts higher.
      const streak = tvHighlights(twoRoundsOfWins()).streak;

      expect(streak?.id).toBe('p1');
    });

    it('is absent when nobody has two wins in a row', () => {
      const state = tournament(
        roundOf(1, [
          [['p1', 'p2'], ['p3', 'p4'], 6, 2],
          [['p5', 'p6'], ['p7', 'p8'], 6, 4],
        ]),
        roundOf(2, [
          [['p1', 'p5'], ['p3', 'p7'], 2, 6],
          [['p2', 'p6'], ['p4', 'p8'], 3, 6],
        ]),
      );

      expect(tvHighlights(state).streak).toBeNull();
    });

    it('is not broken by a round of rest, and is broken by a loss or a draw', () => {
      const rest = tournament(
        roundOf(1, [[['p1', 'p2'], ['p3', 'p4'], 6, 2]]),
        roundOf(2, [[['p5', 'p6'], ['p7', 'p8'], 6, 2]], ['p1', 'p2', 'p3', 'p4']),
        roundOf(3, [[['p1', 'p2'], ['p5', 'p6'], 6, 3]]),
      );
      const draw = tournament(
        roundOf(1, [[['p1', 'p2'], ['p3', 'p4'], 6, 2]]),
        roundOf(2, [[['p1', 'p2'], ['p5', 'p6'], 4, 4]]),
        roundOf(3, [[['p1', 'p2'], ['p7', 'p8'], 6, 3]]),
      );

      expect(tvHighlights(rest).streak).toMatchObject({ id: 'p1', count: 2 });
      expect(tvHighlights(draw).streak).toBeNull();
    });

    it('does not count a match that has no score yet', () => {
      const state = tournament(
        roundOf(1, [[['p1', 'p2'], ['p3', 'p4'], 6, 2]]),
        roundOf(2, [[['p1', 'p2'], ['p5', 'p6'], 6, 3]]),
        roundOf(3, [[['p1', 'p2'], ['p7', 'p8'], null, null]]),
      );

      expect(tvHighlights(state).streak).toMatchObject({ id: 'p1', count: 2 });
    });
  });

  describe('climb', () => {
    const afterTwoRounds = () =>
      tournament(
        roundOf(1, [
          [['p1', 'p2'], ['p3', 'p4'], 6, 4],
          [['p5', 'p6'], ['p7', 'p8'], 6, 0],
        ]),
        roundOf(2, [
          [['p7', 'p8'], ['p5', 'p6'], 6, 0],
          [['p1', 'p2'], ['p3', 'p4'], 3, 6],
        ]),
      );

    it('is whoever gained the most places with the last closed round, at least two', () => {
      const climb = tvHighlights(afterTwoRounds()).climb;

      expect(climb).toMatchObject({ places: 4, from: 5, to: 1 });
      expect(['p3', 'p4', 'p7', 'p8']).toContain(climb?.id);
    });

    it('breaks the tie between equal climbs with the better place now', () => {
      // p3, p4, p7 and p8 all climbed four places; p3 and p4 end up on top.
      expect(tvHighlights(afterTwoRounds()).climb?.to).toBe(1);
    });

    it('is absent when nobody moved two places', () => {
      const state = tournament(
        roundOf(1, [
          [['p1', 'p2'], ['p3', 'p4'], 6, 4],
          [['p5', 'p6'], ['p7', 'p8'], 6, 0],
        ]),
        roundOf(2, [
          [['p5', 'p6'], ['p3', 'p4'], 6, 0],
          [['p1', 'p2'], ['p7', 'p8'], 6, 0],
        ]),
      );

      expect(tvHighlights(state).climb).toBeNull();
    });

    it('is absent after the first round: there is no ranking before it to climb from', () => {
      const state = tournament(
        roundOf(1, [
          [['p1', 'p2'], ['p3', 'p4'], 6, 4],
          [['p5', 'p6'], ['p7', 'p8'], 6, 0],
        ]),
      );

      expect(tvHighlights(state).climb).toBeNull();
    });
  });

  it('stands for a pair in fixed pairs: one competitor, named by its first partner', () => {
    const { state } = fixedPairsState(8, 1, strongerPairWins);
    const highlights = tvHighlights(state);

    expect(highlights.streak).not.toBeNull();
    expect(highlights.streak?.playerIds).toHaveLength(2);
    expect(highlights.streak?.id).toBe(highlights.streak?.playerIds[0]);
    expect(highlights.biggestScore).not.toBeNull();
  });

  it('keeps places inside the gender list when the finals pairs are per gender', () => {
    const state = { ...mixedGroups24State(1, strongerPairWins), mixedFinalPairs: 'perGender' as const };
    const { climb, streak } = tvHighlights(state);

    expect(streak).not.toBeNull();
    if (climb) {
      expect(climb.from).toBeLessThanOrEqual(12);
      expect(climb.to).toBeLessThanOrEqual(12);
    }
  });
});
