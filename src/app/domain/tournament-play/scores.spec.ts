import { describe, expect, it } from 'vitest';
import type { FinalStage, Match, TournamentState } from '../../core/models';
import { match, namedPlayers, round, tournamentState } from '../../testing/tournament-state';
import {
  type LiveScoreRule,
  type PodiumRule,
  canChangeFinalFormat,
  withFinalBestOf,
  withFinalLiveMode,
  withFinalLivePoints,
  withFinalScore,
  withFinalSets,
  withoutScore,
  withRoundScore,
} from './scores';

const podium: PodiumRule = (stage) => ({ ...stage, complete: stage.matches.every((m) => m.scoreA !== null) });
/** One point is one game, so the rule is easy to read in the expectations. */
const live: LiveScoreRule = (points, pro) => ({
  scoreA: points.filter((p) => p === 'A').length,
  scoreB: points.filter((p) => p === 'B').length,
  tieBreakA: null,
  tieBreakB: null,
  ...(pro ? { sets: [] } : {}),
});

function build(extra: Partial<TournamentState> = {}): TournamentState {
  const finals: FinalStage = {
    matches: [
      match('final-championship', ['p1', 'p3'], ['p2', 'p4'], null, null, {
        phase: 'final',
        finalKind: 'championship',
      }),
      match('final-third-place', ['p5', 'p7'], ['p6', 'p8'], null, null, { phase: 'final', finalKind: 'third-place' }),
    ],
    complete: false,
    podiumPlayerIds: [],
  };
  return tournamentState({
    players: namedPlayers(8),
    rounds: [
      round(1, [match('r1-m1', ['p1', 'p2'], ['p3', 'p4']), match('r1-m2', ['p5', 'p6'], ['p7', 'p8'], 4, 1)]),
      round(2, [match('r2-m1', ['p1', 'p3'], ['p2', 'p4'])]),
    ],
    finals,
    ...extra,
  });
}

const roundMatch = (state: TournamentState, id: string): Match =>
  state.rounds.flatMap((r) => r.matches).find((m) => m.id === id)!;
const finalMatch = (state: TournamentState, id: string): Match => state.finals!.matches.find((m) => m.id === id)!;

describe('withRoundScore', () => {
  it('returns a new tournament with the score on that match only', () => {
    const state = build();
    const next = withRoundScore(state, 'r1-m1', 4, 2);
    expect(next).not.toBe(state);
    expect(roundMatch(next, 'r1-m1')).toMatchObject({ scoreA: 4, scoreB: 2 });
    expect(roundMatch(next, 'r1-m2')).toMatchObject({ scoreA: 4, scoreB: 1 });
  });

  it('never edits its input and shares what did not change', () => {
    const state = build();
    const next = withRoundScore(state, 'r1-m1', 4, 2);
    expect(roundMatch(state, 'r1-m1').scoreA).toBeNull();
    expect(next.rounds[1]).toBe(state.rounds[1]);
    expect(next.players).toBe(state.players);
    expect(next.finals).toBe(state.finals);
  });

  it('returns the same object for a match that is not in the schedule', () => {
    const state = build();
    expect(withRoundScore(state, 'nope', 4, 2)).toBe(state);
  });
});

describe('withoutScore', () => {
  it('clears the score and tie-break of a group-stage match', () => {
    const next = withoutScore(build(), 'r1-m2', podium);
    expect(roundMatch(next, 'r1-m2')).toMatchObject({ scoreA: null, scoreB: null, tieBreakA: null, tieBreakB: null });
  });

  it('clears a final and recomputes the podium', () => {
    const scored = withFinalScore(
      build(),
      'final-championship',
      { a: 6, b: 2, tieBreakA: null, tieBreakB: null },
      podium,
    );
    const next = withoutScore(scored, 'final-championship', (stage) => ({ ...stage, podiumPlayerIds: ['recomputed'] }));
    expect(finalMatch(next, 'final-championship').scoreA).toBeNull();
    expect(next.finals?.podiumPlayerIds).toEqual(['recomputed']);
  });
});

describe('withFinalScore', () => {
  it('writes the games and runs the podium rule', () => {
    const next = withFinalScore(
      build(),
      'final-championship',
      { a: 6, b: 3, tieBreakA: null, tieBreakB: null },
      podium,
    );
    expect(finalMatch(next, 'final-championship')).toMatchObject({ scoreA: 6, scoreB: 3 });
    expect(next.finals?.complete).toBe(false);
  });

  it('keeps the tie-break only at 6 to 6', () => {
    const tied = withFinalScore(build(), 'final-championship', { a: 6, b: 6, tieBreakA: 7, tieBreakB: 5 }, podium);
    expect(finalMatch(tied, 'final-championship')).toMatchObject({ tieBreakA: 7, tieBreakB: 5 });
    const moved = withFinalScore(tied, 'final-championship', { a: 6, b: 4, tieBreakA: 7, tieBreakB: 5 }, podium);
    expect(finalMatch(moved, 'final-championship')).toMatchObject({ tieBreakA: null, tieBreakB: null });
  });

  it('returns the same object when there are no finals', () => {
    const state = build({ finals: null });
    expect(withFinalScore(state, 'final-championship', { a: 6, b: 1, tieBreakA: null, tieBreakB: null }, podium)).toBe(
      state,
    );
  });
});

describe('point-by-point finals', () => {
  it('turns on with an empty list and the engine score of nothing played', () => {
    const next = withFinalLiveMode(build(), 'final-championship', true, live, podium);
    expect(finalMatch(next, 'final-championship')).toMatchObject({ livePoints: [], scoreA: 0, scoreB: 0 });
  });

  it('follows the points', () => {
    const on = withFinalLiveMode(build(), 'final-championship', true, live, podium);
    const next = withFinalLivePoints(on, 'final-championship', ['A', 'A', 'B'], live, podium);
    expect(finalMatch(next, 'final-championship')).toMatchObject({ livePoints: ['A', 'A', 'B'], scoreA: 2, scoreB: 1 });
    expect(finalMatch(on, 'final-championship').livePoints).toEqual([]);
  });

  it('turns off by dropping the key and clearing the result', () => {
    const on = withFinalLiveMode(build(), 'final-championship', true, live, podium);
    const scored = withFinalLivePoints(on, 'final-championship', ['A'], live, podium);
    const off = withFinalLiveMode(scored, 'final-championship', false, live, podium);
    expect('livePoints' in finalMatch(off, 'final-championship')).toBe(false);
    expect(finalMatch(off, 'final-championship')).toMatchObject({ scoreA: null, scoreB: null });
  });
});

describe('the professional format of the final and the 3rd place', () => {
  const finals = (): TournamentState => ({
    ...tournamentState({ players: namedPlayers(8) }),
    finals: {
      matches: [
        match('final-championship', ['p1', 'p2'], ['p3', 'p4'], null, null, { finalKind: 'championship' }),
        match('final-third-place', ['p5', 'p6'], ['p7', 'p8'], null, null, { finalKind: 'third-place' }),
        match('final-sf-1', ['p1', 'p2'], ['p3', 'p4'], null, null, { finalKind: 'semifinal' }),
      ],
      complete: false,
      podiumPlayerIds: [],
    },
  });
  const pro = (): TournamentState => withFinalBestOf(finals(), 3, live);
  const of = (state: TournamentState, id: string) => state.finals!.matches.find((m) => m.id === id)!;
  const line = (a: number | null, b: number | null) => ({ a, b, tieBreakA: null, tieBreakB: null });

  it('is set on the final and the 3rd place only, and can go back to one set', () => {
    const state = pro();
    expect(of(state, 'final-championship')).toMatchObject({ bestOf: 3, sets: [] });
    expect(of(state, 'final-third-place')).toMatchObject({ bestOf: 3, sets: [] });
    expect(of(state, 'final-sf-1').bestOf).toBeUndefined();
    const back = withFinalBestOf(state, 1, live);
    expect(of(back, 'final-championship').bestOf).toBeUndefined();
    expect(of(back, 'final-championship').sets).toBeUndefined();
  });

  it('can change while point-by-point scoring is on with no point yet, and keeps it on', () => {
    const on = withFinalLiveMode(finals(), 'final-championship', true, live, podium);
    expect(canChangeFinalFormat(on)).toBe(true);
    const proLive = withFinalBestOf(on, 3, live);
    expect(of(proLive, 'final-championship')).toMatchObject({
      livePoints: [],
      bestOf: 3,
      sets: [],
      scoreA: 0,
      scoreB: 0,
    });
    const back = withFinalBestOf(proLive, 1, live);
    expect(of(back, 'final-championship')).toMatchObject({ livePoints: [], scoreA: 0, scoreB: 0 });
    expect(of(back, 'final-championship').sets).toBeUndefined();
  });

  it('cannot change once a point is played, and the live mode off clears the sets', () => {
    const on = withFinalLivePoints(
      withFinalBestOf(withFinalLiveMode(finals(), 'final-championship', true, live, podium), 3, live),
      'final-championship',
      ['A'],
      live,
      podium,
    );
    expect(canChangeFinalFormat(on)).toBe(false);
    expect(withFinalBestOf(on, 1, live)).toBe(on);
    const off = withFinalLiveMode(on, 'final-championship', false, live, podium);
    expect(of(off, 'final-championship')).toMatchObject({ scoreA: null, scoreB: null, sets: [] });
    expect(canChangeFinalFormat(off)).toBe(true);
  });

  it('can change until either match has a score, and not once the tournament is finished', () => {
    const state = pro();
    expect(canChangeFinalFormat(state)).toBe(true);
    const scored = withFinalSets(state, 'final-third-place', [line(6, 4)], podium);
    expect(canChangeFinalFormat(scored)).toBe(false);
    expect(withFinalBestOf(scored, 1, live)).toBe(scored);
    expect(canChangeFinalFormat({ ...state, finishedAt: '2026-12-16T10:00:00.000Z' })).toBe(false);
    expect(canChangeFinalFormat(tournamentState())).toBe(false);
  });

  it('keeps the sets that count, and the sets won as the score', () => {
    const state = withFinalSets(pro(), 'final-championship', [line(6, 4), line(3, 6), line(10, 8), line(1, 1)], podium);
    expect(of(state, 'final-championship')).toMatchObject({
      scoreA: 2,
      scoreB: 1,
      sets: [line(6, 4), line(3, 6), line(10, 8)],
    });
  });

  it('is cleared when nothing is typed, and ignored by a one-set match', () => {
    const state = withFinalSets(pro(), 'final-championship', [line(null, null)], podium);
    expect(of(state, 'final-championship')).toMatchObject({ scoreA: null, scoreB: null, sets: [] });
    const plain = withFinalSets(finals(), 'final-championship', [line(6, 4)], podium);
    expect(of(plain, 'final-championship').sets).toBeUndefined();
  });
});
