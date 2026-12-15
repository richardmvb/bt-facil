import { describe, expect, it } from 'vitest';
import type { FinalStage, Match, TournamentState } from '../../core/models';
import { match, round, tournamentState } from '../../testing/tournament-state';
import type { FinalWinnerSide } from './scoring';
import {
  DEFAULT_TV_CONFIG,
  TV_FINISHED_HOLD_MS,
  finalsComplete,
  phaseHasResultsHold,
  tvPhase,
  tvLeaveAt,
  tvPhaseKey,
  tvPlan,
  tvRounds,
  type TvPhase,
} from './tv-scene';

/** Six games to win: the same rule the TV tests used before the scenes became phases. */
const winnerSide: FinalWinnerSide = (m: Match) => {
  if (m.scoreA === 6 && m.scoreB !== null && m.scoreB <= 4) return 1;
  if (m.scoreB === 6 && m.scoreA !== null && m.scoreA <= 4) return 2;
  return null;
};

const STARTED = '2026-01-01T10:00:00Z';

const phaseOf = (state: TournamentState) => tvPhase(state, winnerSide);

const played = (id: string) => match(id, ['p1', 'p2'], ['p3', 'p4'], 4, 2);
const pending = (id: string) => match(id, ['p5', 'p6'], ['p7', 'p8']);

const finalMatch = (kind: NonNullable<Match['finalKind']>, extra: Partial<Match> = {}): Match =>
  match(`final-${kind}`, ['p1', 'p2'], ['p3', 'p4'], null, null, { finalKind: kind, ...extra });

const finals = (matches: Match[], complete = false): FinalStage => ({ matches, complete, podiumPlayerIds: [] });

describe('tvPhase', () => {
  it('waits for a tournament that has not started', () => {
    expect(phaseOf(tournamentState({ startedAt: undefined }))).toEqual({ kind: 'waiting' });
  });

  it('is a live round while any match of the first round is pending', () => {
    const state = tournamentState({ startedAt: STARTED, rounds: [round(1, [played('a'), pending('b')])] });
    expect(phaseOf(state)).toEqual({ kind: 'live', round: 1 });
  });

  it('stays a live round with no rounds at all', () => {
    expect(phaseOf(tournamentState({ startedAt: STARTED }))).toEqual({ kind: 'live', round: 1 });
  });

  it('is a break when a round just closed and the next one has no score', () => {
    const state = tournamentState({
      startedAt: STARTED,
      rounds: [round(1, [played('a')]), round(2, [pending('b')])],
    });
    expect(phaseOf(state)).toEqual({ kind: 'break', round: 2 });
  });

  it('is a live round again once the next round has its first score', () => {
    const state = tournamentState({
      startedAt: STARTED,
      rounds: [round(1, [played('a')]), round(2, [played('b'), pending('c')])],
    });
    expect(phaseOf(state)).toEqual({ kind: 'live', round: 2 });
  });

  it('is not a break while the round before still has a pending match', () => {
    const state = tournamentState({
      startedAt: STARTED,
      rounds: [round(1, [played('a'), pending('b')]), round(2, [pending('c')])],
    });
    expect(phaseOf(state)).toEqual({ kind: 'live', round: 1 });
  });

  it('says every round is played when none is pending and the finals do not exist', () => {
    const state = tournamentState({
      startedAt: STARTED,
      rounds: [round(1, [played('a')]), round(2, [played('b')])],
    });
    expect(phaseOf(state)).toEqual({ kind: 'groupsDone' });
  });

  it('shows the finals as soon as they exist, before any is scored', () => {
    const state = tournamentState({
      startedAt: STARTED,
      rounds: [round(1, [played('a')])],
      finals: finals([finalMatch('semifinal'), finalMatch('championship'), finalMatch('third-place')]),
    });
    expect(phaseOf(state)).toEqual({ kind: 'finals' });
  });

  it('puts the finals before the rounds even when a round still has unplayed matches (early finals)', () => {
    const state = tournamentState({
      startedAt: STARTED,
      rounds: [round(1, [played('a'), pending('b')])],
      finals: finals([finalMatch('championship')]),
    });
    expect(phaseOf(state)).toEqual({ kind: 'finals' });
  });

  it('follows the championship point by point while it has live points and no winner', () => {
    const state = tournamentState({
      startedAt: STARTED,
      finals: finals([finalMatch('championship', { livePoints: ['A', 'B', 'A'] }), finalMatch('third-place')]),
    });
    expect(phaseOf(state)).toEqual({ kind: 'finalLive' });
  });

  it('leaves the point by point once the championship has a winner and the third place is still open', () => {
    const state = tournamentState({
      startedAt: STARTED,
      finals: finals([
        finalMatch('championship', { scoreA: 6, scoreB: 2, livePoints: ['A', 'A', 'A', 'A'] }),
        finalMatch('third-place'),
      ]),
    });
    expect(phaseOf(state)).toEqual({ kind: 'finals' });
  });

  it('shows the podium when the tournament is finished, even with finals still open', () => {
    const state = tournamentState({ startedAt: STARTED, finishedAt: '2026-01-01T14:00:00Z' });
    expect(phaseOf(state)).toEqual({ kind: 'podium' });
  });

  it('shows the podium when every final is scored, without waiting for the organizer to finish', () => {
    const state = tournamentState({
      startedAt: STARTED,
      finals: finals([
        finalMatch('championship', { scoreA: 6, scoreB: 3 }),
        finalMatch('third-place', { scoreA: 2, scoreB: 6 }),
      ]),
    });
    expect(phaseOf(state)).toEqual({ kind: 'podium' });
  });

  it('shows the podium when the finals say they are complete', () => {
    const state = tournamentState({ startedAt: STARTED, finals: finals([finalMatch('championship')], true) });
    expect(phaseOf(state)).toEqual({ kind: 'podium' });
  });

  it('hides the rounds that early finals never played, as the live link does', () => {
    const state = tournamentState({
      startedAt: STARTED,
      finishedAt: undefined,
      earlyFinalsEnabled: true,
      rounds: [round(1, [played('a')])],
    });
    expect(phaseOf(state)).toEqual({ kind: 'groupsDone' });
  });
});

describe('finalsComplete', () => {
  it('needs finals', () => {
    expect(finalsComplete(tournamentState({ startedAt: STARTED }), winnerSide)).toBe(false);
  });

  it('is complete with a champion and no third place', () => {
    const state = tournamentState({ finals: finals([finalMatch('championship', { scoreA: 6, scoreB: 1 })]) });
    expect(finalsComplete(state, winnerSide)).toBe(true);
  });

  it('is not complete while the championship has no winner', () => {
    const state = tournamentState({ finals: finals([finalMatch('championship'), finalMatch('third-place')]) });
    expect(finalsComplete(state, winnerSide)).toBe(false);
  });
});

describe('tvPhaseKey', () => {
  it('changes with the round, not with the scores', () => {
    expect(tvPhaseKey({ kind: 'live', round: 3 })).toBe('live:3');
    expect(tvPhaseKey({ kind: 'break', round: 4 })).toBe('break:4');
    expect(tvPhaseKey({ kind: 'finals' })).toBe('finals');
  });

  it('keeps its key through a score and changes it when the last match of a round is scored', () => {
    const before = tournamentState({ startedAt: STARTED, rounds: [round(1, [played('a'), pending('b')])] });
    const after = tournamentState({
      startedAt: STARTED,
      rounds: [round(1, [played('a'), match('b', ['p5', 'p6'], ['p7', 'p8'], 6, 1)])],
    });
    const scoredOnce = tournamentState({
      startedAt: STARTED,
      rounds: [round(1, [match('a', ['p1', 'p2'], ['p3', 'p4'], 3, 1), pending('b')])],
    });
    expect(tvPhaseKey(phaseOf(before))).toBe('live:1');
    expect(tvPhaseKey(phaseOf(scoredOnce))).toBe('live:1');
    expect(tvPhaseKey(phaseOf(after))).toBe('groupsDone');
  });
});

describe('phaseHasResultsHold', () => {
  it('holds only for a break and for the end of the group stage', () => {
    const kinds: TvPhase[] = [
      { kind: 'waiting' },
      { kind: 'live', round: 1 },
      { kind: 'break', round: 2 },
      { kind: 'groupsDone' },
      { kind: 'finals' },
      { kind: 'finalLive' },
      { kind: 'podium' },
    ];
    expect(kinds.filter(phaseHasResultsHold).map((phase) => phase.kind)).toEqual(['break', 'groupsDone']);
  });
});

describe('tvRounds', () => {
  it('splits the rounds into the one on court and the ones before it, newest first', () => {
    const state = tournamentState({
      startedAt: STARTED,
      rounds: [round(1, [played('a')]), round(2, [played('b')]), round(3, [pending('c')])],
    });
    const rounds = tvRounds(state);
    expect(rounds.spotlight?.number).toBe(3);
    expect(rounds.previous.map((r) => r.number)).toEqual([2, 1]);
  });

  it('lists every round as previous when all are played', () => {
    const state = tournamentState({
      startedAt: STARTED,
      rounds: [round(1, [played('a')]), round(2, [played('b')])],
    });
    const rounds = tvRounds(state);
    expect(rounds.spotlight).toBeNull();
    expect(rounds.previous.map((r) => r.number)).toEqual([2, 1]);
  });
});

describe('tvPlan', () => {
  const sceneAt = (phase: TvPhase, elapsed: number, rankingPages = 1, skipHold = false) =>
    tvPlan({ phase, elapsed, rankingPages, skipHold });

  describe('phases with one scene', () => {
    it.each([
      [{ kind: 'waiting' }, 'waiting'],
      [{ kind: 'finalLive' }, 'finalLive'],
      [{ kind: 'podium' }, 'podium'],
    ] as const)('%j stays on %s with no timer and no next screen', (phase, scene) => {
      for (const elapsed of [0, 50, 5000]) {
        expect(sceneAt(phase, elapsed)).toMatchObject({ scene, length: null, next: null, steps: [scene] });
      }
    });
  });

  describe('a round in play', () => {
    const live: TvPhase = { kind: 'live', round: 2 };

    it('shows the round for 20 seconds, then the ranking for 10', () => {
      expect(sceneAt(live, 0)).toMatchObject({ scene: 'live', length: 20, elapsed: 0, next: 'ranking' });
      expect(sceneAt(live, 19)).toMatchObject({ scene: 'live', elapsed: 19 });
      expect(sceneAt(live, 20)).toMatchObject({ scene: 'ranking', length: 10, elapsed: 0, next: 'live' });
      expect(sceneAt(live, 29)).toMatchObject({ scene: 'ranking', elapsed: 9 });
      expect(sceneAt(live, 30)).toMatchObject({ scene: 'live', elapsed: 0 });
    });

    it('lists the scenes of the cycle for the dots', () => {
      expect(sceneAt(live, 0).steps).toEqual(['live', 'ranking']);
    });

    it('has no results hold', () => {
      expect(sceneAt(live, 0).scene).toBe('live');
    });
  });

  describe('a break', () => {
    const phase: TvPhase = { kind: 'break', round: 4 };

    it('opens with the closed round alone for 30 seconds, and points at the break', () => {
      expect(sceneAt(phase, 0)).toMatchObject({
        scene: 'roundResults',
        length: DEFAULT_TV_CONFIG.resultsHoldSec,
        elapsed: 0,
        next: 'break',
        steps: ['roundResults', 'break', 'ranking'],
      });
      expect(sceneAt(phase, 29)).toMatchObject({ scene: 'roundResults', elapsed: 29 });
    });

    it('then alternates the break and the ranking, counting from the end of the hold', () => {
      expect(sceneAt(phase, 30)).toMatchObject({ scene: 'break', elapsed: 0, length: 20, next: 'ranking' });
      expect(sceneAt(phase, 50)).toMatchObject({ scene: 'ranking', elapsed: 0, next: 'break' });
      expect(sceneAt(phase, 60)).toMatchObject({ scene: 'break', elapsed: 0 });
      expect(sceneAt(phase, 30).steps).toEqual(['break', 'ranking']);
    });

    it('skips the hold when it already ran in this phase', () => {
      expect(sceneAt(phase, 0, 1, true)).toMatchObject({ scene: 'break', elapsed: 0 });
    });
  });

  describe('the end of the group stage', () => {
    const phase: TvPhase = { kind: 'groupsDone' };

    it('holds the last round, then shows the ranking and the last round in turn', () => {
      expect(sceneAt(phase, 0)).toMatchObject({ scene: 'roundResults', length: 30, next: 'ranking' });
      expect(sceneAt(phase, 30)).toMatchObject({ scene: 'ranking', elapsed: 0, next: 'roundResults' });
      expect(sceneAt(phase, 40)).toMatchObject({ scene: 'roundResults', length: 20, elapsed: 0, next: 'ranking' });
    });
  });

  describe('the finals', () => {
    it('alternates the bracket and the ranking', () => {
      const phase: TvPhase = { kind: 'finals' };
      expect(sceneAt(phase, 0)).toMatchObject({ scene: 'bracket', length: 20, next: 'ranking' });
      expect(sceneAt(phase, 20)).toMatchObject({ scene: 'ranking', next: 'bracket' });
    });
  });

  describe('the ranking pages', () => {
    const live: TvPhase = { kind: 'live', round: 1 };

    it('stays up long enough to show every page for 8 seconds each', () => {
      // 20 athletes are 3 pages of 8: 24 seconds of ranking.
      const at = (elapsed: number) => sceneAt(live, elapsed, 3);
      expect(at(20)).toMatchObject({ scene: 'ranking', length: 24, rankingPage: 0 });
      expect(at(27)).toMatchObject({ rankingPage: 0 });
      expect(at(28)).toMatchObject({ rankingPage: 1 });
      expect(at(36)).toMatchObject({ rankingPage: 2 });
      expect(at(43)).toMatchObject({ scene: 'ranking', elapsed: 23, rankingPage: 2 });
      expect(at(44)).toMatchObject({ scene: 'live' });
    });

    it('is page 0 outside the ranking, and for a short list', () => {
      expect(sceneAt(live, 5, 3).rankingPage).toBe(0);
      expect(sceneAt(live, 25, 1).rankingPage).toBe(0);
    });

    it('lasts the minimum for a ranking that fits one screen, however many rows it has', () => {
      expect(sceneAt(live, 20, 1).length).toBe(10);
    });
  });

  describe('the finals', () => {
    const finals: TvPhase = { kind: 'finals' };

    it('alternates the bracket with the ranking while a pair of the final is still unknown', () => {
      expect(tvPlan({ phase: finals, elapsed: 0, rankingPages: 1 })).toMatchObject({
        scene: 'bracket',
        steps: ['bracket', 'ranking'],
      });
    });

    it('alternates the introduction with the bracket once both pairs are known', () => {
      const at = (elapsed: number) => tvPlan({ phase: finals, elapsed, rankingPages: 1, finalIntro: true });
      expect(at(0)).toMatchObject({
        scene: 'finalIntro',
        length: 20,
        next: 'bracket',
        steps: ['finalIntro', 'bracket'],
      });
      expect(at(20)).toMatchObject({ scene: 'bracket', next: 'finalIntro' });
      expect(at(40).scene).toBe('finalIntro');
    });

    it('holds the champions for a minute when this page saw the final end, then stays on the podium', () => {
      const at = (elapsed: number) =>
        tvPlan({ phase: { kind: 'podium' }, elapsed, rankingPages: 1, championsHold: true });
      expect(at(0)).toMatchObject({ scene: 'champions', length: 60, next: 'podium', steps: ['champions', 'podium'] });
      expect(at(59).scene).toBe('champions');
      expect(at(60)).toMatchObject({ scene: 'podium', length: null, next: null });
    });

    it('goes straight to the podium when the final did not end in front of this page', () => {
      expect(tvPlan({ phase: { kind: 'podium' }, elapsed: 0, rankingPages: 1 }).scene).toBe('podium');
    });
  });

  it('accepts a different configuration', () => {
    const plan = tvPlan({
      phase: { kind: 'live', round: 1 },
      elapsed: 5,
      rankingPages: 1,
      config: { sceneDurationSec: 5, rankingSceneDurationSec: 12 },
    });
    expect(plan).toMatchObject({ scene: 'ranking', length: 12, elapsed: 0 });
  });
});

describe('tvLeaveAt', () => {
  const ended = '2026-12-15T16:40:00.000Z';

  it('counts two hours from the end time of the tournament', () => {
    expect(tvLeaveAt(ended, null)).toBe(Date.parse(ended) + TV_FINISHED_HOLD_MS);
    expect(tvLeaveAt(ended, 5)).toBe(Date.parse(ended) + TV_FINISHED_HOLD_MS);
  });

  it('counts from when the podium was first shown when there is no end time', () => {
    expect(tvLeaveAt(undefined, 1_000)).toBe(1_000 + TV_FINISHED_HOLD_MS);
    expect(tvLeaveAt('not a date', 1_000)).toBe(1_000 + TV_FINISHED_HOLD_MS);
  });

  it('is null when there is nothing to count from (no podium on screen)', () => {
    expect(tvLeaveAt(undefined, null)).toBeNull();
  });
});
