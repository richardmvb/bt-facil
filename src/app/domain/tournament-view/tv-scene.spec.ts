import { describe, expect, it } from 'vitest';
import type { Match, TournamentState } from '../../core/models';
import { rankingPageIndex, selectTvScene as selectTvSceneWithWinnerRule, type TvSceneInput } from './tv-scene';
import { tournamentState } from '../../testing/tournament-state';

function selectTvScene(input: Omit<TvSceneInput, 'winnerSide'>) {
  return selectTvSceneWithWinnerRule({
    ...input,
    winnerSide: (match: Match) => {
      if (match.scoreA === 6 && match.scoreB !== null && match.scoreB <= 4) return 1;
      if (match.scoreB === 6 && match.scoreA !== null && match.scoreA <= 4) return 2;
      return null;
    },
  });
}

describe('selectTvScene', () => {
  describe('waiting scene', () => {
    it('shows waiting when tournament has not started', () => {
      const state = tournamentState({ startedAt: undefined });
      expect(selectTvScene({ state, rotationTick: 0 })).toBe('waiting');
      expect(selectTvScene({ state, rotationTick: 100 })).toBe('waiting');
    });
  });

  describe('podium scene', () => {
    it('shows podium when tournament is finished', () => {
      const state = tournamentState({
        startedAt: '2026-01-01T10:00:00Z',
        finishedAt: '2026-01-01T14:00:00Z',
      });
      expect(selectTvScene({ state, rotationTick: 0 })).toBe('podium');
      expect(selectTvScene({ state, rotationTick: 100 })).toBe('podium');
    });

    it('shows podium even if there are finals', () => {
      const state = tournamentState({
        startedAt: '2026-01-01T10:00:00Z',
        finishedAt: '2026-01-01T14:00:00Z',
        finals: {
          complete: true,
          matches: [
            {
              id: 'final-championship',
              court: 1,
              teamA: ['p1', 'p2'],
              teamB: ['p3', 'p4'],
              scoreA: 2,
              scoreB: 0,
              finalKind: 'championship',
            },
          ],
          podiumPlayerIds: ['p1', 'p2', 'p3'],
        },
      });
      expect(selectTvScene({ state, rotationTick: 0 })).toBe('podium');
    });
  });

  describe('finalLive scene', () => {
    it('shows finalLive when championship has live points and no winner', () => {
      const state = tournamentState({
        startedAt: '2026-01-01T10:00:00Z',
        finals: {
          complete: false,
          matches: [
            {
              id: 'final-championship',
              court: 1,
              teamA: ['p1', 'p2'],
              teamB: ['p3', 'p4'],
              scoreA: null,
              scoreB: null,
              finalKind: 'championship',
              livePoints: ['A', 'B', 'A'],
            },
          ],
          podiumPlayerIds: [],
        },
      });
      expect(selectTvScene({ state, rotationTick: 0 })).toBe('finalLive');
      expect(selectTvScene({ state, rotationTick: 100 })).toBe('finalLive');
    });

    it('does not show finalLive when championship has a winner', () => {
      const state = tournamentState({
        startedAt: '2026-01-01T10:00:00Z',
        finishedAt: undefined, // Still running
        finals: {
          complete: true,
          matches: [
            {
              id: 'final-championship',
              court: 1,
              teamA: ['p1', 'p2'],
              teamB: ['p3', 'p4'],
              scoreA: 6,
              scoreB: 0,
              finalKind: 'championship',
              livePoints: ['A', 'B', 'A', 'A', 'A'],
            },
          ],
          podiumPlayerIds: ['p1', 'p2'],
        },
      });
      // Should show podium (since finishedAt), or rotation (if still active)
      expect(selectTvScene({ state, rotationTick: 0 })).not.toBe('finalLive');
    });

    it('does not show finalLive when championship has no live points', () => {
      const state = tournamentState({
        startedAt: '2026-01-01T10:00:00Z',
        finals: {
          complete: false,
          matches: [
            {
              id: 'final-championship',
              court: 1,
              teamA: ['p1', 'p2'],
              teamB: ['p3', 'p4'],
              scoreA: null,
              scoreB: null,
              finalKind: 'championship',
              livePoints: undefined,
            },
          ],
          podiumPlayerIds: [],
        },
      });
      expect(selectTvScene({ state, rotationTick: 0 })).not.toBe('finalLive');
    });

    it('does not show finalLive when there are no finals', () => {
      const state = tournamentState({
        startedAt: '2026-01-01T10:00:00Z',
        finals: undefined,
      });
      expect(selectTvScene({ state, rotationTick: 0 })).not.toBe('finalLive');
    });
  });

  describe('break scene', () => {
    it('shows break when current round is complete and next round not started', () => {
      const state: TournamentState = {
        version: 1,
        name: 'Test',
        size: 8,
        courts: 2,
        gamesToWin: 4,
        roundCount: 2,
        players: [
          { id: 'p1', name: 'Ana' },
          { id: 'p2', name: 'Bia' },
          { id: 'p3', name: 'Caio' },
          { id: 'p4', name: 'Duda' },
          { id: 'p5', name: 'Edu' },
          { id: 'p6', name: 'Fabi' },
          { id: 'p7', name: 'Gui' },
          { id: 'p8', name: 'Hana' },
        ],
        rounds: [
          {
            number: 1,
            phase: 'groups',
            matches: [
              { id: 'm1', court: 1, teamA: ['p1', 'p2'], teamB: ['p3', 'p4'], scoreA: 2, scoreB: 0 },
              { id: 'm2', court: 2, teamA: ['p5', 'p6'], teamB: ['p7', 'p8'], scoreA: 2, scoreB: 1 },
            ],
            restingPlayerIds: [],
          },
          {
            number: 2,
            phase: 'groups',
            matches: [
              { id: 'm3', court: 1, teamA: ['p1', 'p2'], teamB: ['p5', 'p6'], scoreA: null, scoreB: null },
              { id: 'm4', court: 2, teamA: ['p3', 'p4'], teamB: ['p7', 'p8'], scoreA: null, scoreB: null },
            ],
            restingPlayerIds: [],
          },
        ],
        createdAt: '2026-01-01T10:00:00Z',
        startedAt: '2026-01-01T10:00:00Z',
      };
      expect(selectTvScene({ state, rotationTick: 0 })).toBe('break');
    });

    it('does not show break when current round has incomplete matches', () => {
      const state = tournamentState({
        startedAt: '2026-01-01T10:00:00Z',
        rounds: [
          {
            number: 1,
            phase: 'groups',
            matches: [
              { id: 'm1', court: 1, teamA: ['p1', 'p2'], teamB: ['p3', 'p4'], scoreA: 2, scoreB: 0 },
              { id: 'm2', court: 2, teamA: ['p5', 'p6'], teamB: ['p7', 'p8'], scoreA: null, scoreB: null },
            ],
            restingPlayerIds: [],
          },
        ],
      });
      // Should be in rotation (live or ranking)
      const scene = selectTvScene({ state, rotationTick: 0 });
      expect(scene).not.toBe('break');
      expect(['live', 'ranking']).toContain(scene);
    });
  });

  describe('rotation between live and ranking', () => {
    it('shows live for first 20 seconds (default config)', () => {
      const state = tournamentState({ startedAt: '2026-01-01T10:00:00Z' });
      for (let tick = 0; tick < 20; tick++) {
        expect(selectTvScene({ state, rotationTick: tick })).toBe('live');
      }
    });

    it('shows ranking for next 10 seconds (default config)', () => {
      const state = tournamentState({ startedAt: '2026-01-01T10:00:00Z' });
      for (let tick = 20; tick < 30; tick++) {
        expect(selectTvScene({ state, rotationTick: tick })).toBe('ranking');
      }
    });

    it('repeats the cycle after 30 seconds (default config)', () => {
      const state = tournamentState({ startedAt: '2026-01-01T10:00:00Z' });
      expect(selectTvScene({ state, rotationTick: 30 })).toBe('live');
      expect(selectTvScene({ state, rotationTick: 50 })).toBe('ranking');
      expect(selectTvScene({ state, rotationTick: 60 })).toBe('live');
    });

    it('respects custom config', () => {
      const state = tournamentState({ startedAt: '2026-01-01T10:00:00Z' });
      const config = { liveSceneDurationSec: 10, rankingSceneDurationSec: 5, rankingPageDurationSec: 5 };
      expect(selectTvScene({ state, rotationTick: 0, config })).toBe('live');
      expect(selectTvScene({ state, rotationTick: 9, config })).toBe('live');
      expect(selectTvScene({ state, rotationTick: 10, config })).toBe('ranking');
      expect(selectTvScene({ state, rotationTick: 14, config })).toBe('ranking');
      expect(selectTvScene({ state, rotationTick: 15, config })).toBe('live');
    });

    it('keeps ranking visible long enough to show every page', () => {
      const state = tournamentState({
        startedAt: '2026-01-01T10:00:00Z',
        players: Array.from({ length: 16 }, (_, index) => ({ id: `p${index}`, name: `Player ${index}` })),
      });
      expect(selectTvScene({ state, rotationTick: 20 })).toBe('ranking');
      expect(rankingPageIndex(20, undefined, state.players.length)).toBe(0);
      expect(rankingPageIndex(28, undefined, state.players.length)).toBe(1);
      expect(selectTvScene({ state, rotationTick: 35 })).toBe('ranking');
      expect(selectTvScene({ state, rotationTick: 36 })).toBe('live');
    });
  });

  describe('ranking rows', () => {
    it('sizes the ranking scene by the rows listed, not the players (a pair is one row)', () => {
      const state = tournamentState({
        startedAt: '2026-01-01T10:00:00Z',
        players: Array.from({ length: 24 }, (_, index) => ({ id: `p${index}`, name: `Player ${index}` })),
      });
      // 12 pairs: 2 pages of 8 = 16 s of ranking, so the cycle is 20 + 16, not 20 + 24 for 24 players.
      expect(selectTvScene({ state, rotationTick: 35, rankingCount: 12 })).toBe('ranking');
      expect(selectTvScene({ state, rotationTick: 36, rankingCount: 12 })).toBe('live');
      expect(selectTvScene({ state, rotationTick: 36 })).toBe('ranking');
      expect(rankingPageIndex(28, undefined, 12)).toBe(1);
      expect(rankingPageIndex(36, undefined, 12)).toBe(0);
    });
  });

  describe('priority of scenes', () => {
    it('finalLive has priority over break', () => {
      const state = tournamentState({
        startedAt: '2026-01-01T10:00:00Z',
        rounds: [
          {
            number: 1,
            phase: 'groups',
            matches: [{ id: 'm1', court: 1, teamA: ['p1', 'p2'], teamB: ['p3', 'p4'], scoreA: 2, scoreB: 0 }],
            restingPlayerIds: [],
          },
          {
            number: 2,
            phase: 'groups',
            matches: [{ id: 'm3', court: 1, teamA: ['p1', 'p2'], teamB: ['p5', 'p6'], scoreA: null, scoreB: null }],
            restingPlayerIds: [],
          },
        ],
        finals: {
          complete: false,
          matches: [
            {
              id: 'final-championship',
              court: 1,
              teamA: ['p1', 'p2'],
              teamB: ['p3', 'p4'],
              scoreA: null,
              scoreB: null,
              finalKind: 'championship',
              livePoints: ['A', 'B'],
            },
          ],
          podiumPlayerIds: [],
        },
      });
      expect(selectTvScene({ state, rotationTick: 0 })).toBe('finalLive');
    });

    it('podium has priority over finalLive', () => {
      const state = tournamentState({
        startedAt: '2026-01-01T10:00:00Z',
        finishedAt: '2026-01-01T14:00:00Z',
        finals: {
          complete: true,
          matches: [
            {
              id: 'final-championship',
              court: 1,
              teamA: ['p1', 'p2'],
              teamB: ['p3', 'p4'],
              scoreA: 2,
              scoreB: 1,
              finalKind: 'championship',
              livePoints: ['A', 'B', 'A', 'A', 'B', 'A'],
            },
          ],
          podiumPlayerIds: ['p1', 'p2'],
        },
      });
      expect(selectTvScene({ state, rotationTick: 0 })).toBe('podium');
    });
  });
});

describe('rankingPageIndex', () => {
  it('returns 0 when in live scene', () => {
    const config = { liveSceneDurationSec: 20, rankingSceneDurationSec: 10, rankingPageDurationSec: 8 };
    expect(rankingPageIndex(0, config)).toBe(0);
    expect(rankingPageIndex(10, config)).toBe(0);
    expect(rankingPageIndex(19, config)).toBe(0);
  });

  it('calculates page index during ranking scene', () => {
    const config = { liveSceneDurationSec: 20, rankingSceneDurationSec: 16, rankingPageDurationSec: 8 };
    expect(rankingPageIndex(20, config)).toBe(0); // First 8 s of ranking
    expect(rankingPageIndex(27, config)).toBe(0);
    expect(rankingPageIndex(28, config)).toBe(1); // Next 8 s
    expect(rankingPageIndex(35, config)).toBe(1);
  });

  it('wraps to next cycle', () => {
    const config = { liveSceneDurationSec: 20, rankingSceneDurationSec: 10, rankingPageDurationSec: 5 };
    const cycleLen = 30;
    // After full cycle, should be back in live
    expect(rankingPageIndex(cycleLen, config)).toBe(0);
    expect(rankingPageIndex(cycleLen + 20, config)).toBe(0); // In live again
    expect(rankingPageIndex(cycleLen + 25, config)).toBe(1); // In ranking, page 1
  });
});
