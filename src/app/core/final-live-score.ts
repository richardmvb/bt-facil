import { createMatch, scorePoint, type MatchState, type Team } from '@zhuravlev-biz/padel-score-engine';
import type { FinalSet } from './models';

export type FinalLivePoint = Team;
export const MAX_FINAL_LIVE_POINTS = 4096;

export interface FinalLiveScore {
  gamesA: number;
  gamesB: number;
  pointsA: string;
  pointsB: string;
  tieBreak: boolean;
  tieBreakA: number | null;
  tieBreakB: number | null;
  winner: 1 | 2 | null;
  /** Professional format only: the sets won and the sets so far (the one in play last), as `Match.sets` keeps them. */
  setsA: number;
  setsB: number;
  sets: FinalSet[] | null;
}

export function finalLiveMatchScore(score: FinalLiveScore): {
  scoreA: number;
  scoreB: number;
  tieBreakA: number | null;
  tieBreakB: number | null;
  sets?: FinalSet[];
} {
  if (score.sets)
    return { scoreA: score.setsA, scoreB: score.setsB, tieBreakA: null, tieBreakB: null, sets: score.sets };
  return {
    scoreA: score.gamesA,
    scoreB: score.gamesB,
    tieBreakA: score.tieBreakA,
    tieBreakB: score.tieBreakB,
  };
}

/**
 * The score of a point-by-point final. One set by default; `pro` is the professional (ITF) format: two sets to 6
 * with a tie-break to 7, and a super tie-break to 10 at one set all (golden point throughout).
 */
export function calculateFinalLiveScore(points: readonly FinalLivePoint[], pro = false): FinalLiveScore {
  const setsToWin = pro ? 2 : 1;
  let state: MatchState = createMatch({ sets: 3, scoringMode: 'goldenPoint', superTieBreak: pro });
  let finalTieBreak: { A: number; B: number } | null = null;
  const done: FinalSet[] = [];
  for (const point of points) {
    if ((point !== 'A' && point !== 'B') || state.score.A.sets >= setsToWin || state.score.B.sets >= setsToWin) {
      throw new Error('Pontuação da final inválida.');
    }
    const previousTieBreak = state.tieBreak;
    const played = state.score.A.sets + state.score.B.sets;
    const next = scorePoint(state, point);
    if (next.score.A.sets + next.score.B.sets > played) {
      const breakPoints = previousTieBreak && {
        A: previousTieBreak.A + (point === 'A' ? 1 : 0),
        B: previousTieBreak.B + (point === 'B' ? 1 : 0),
      };
      finalTieBreak = breakPoints;
      // The super tie-break (third set) is kept in points; a set decided by a tie-break keeps the tie-break points.
      done.push(
        played >= 2 && breakPoints
          ? { a: breakPoints.A, b: breakPoints.B }
          : {
              a: next.score.A.setGames[played],
              b: next.score.B.setGames[played],
              tieBreakA: breakPoints?.A ?? null,
              tieBreakB: breakPoints?.B ?? null,
            },
      );
    }
    state = { ...next, history: [] };
  }

  const winner = state.score.A.sets >= setsToWin ? 1 : state.score.B.sets >= setsToWin ? 2 : null;
  const tieBreakScore = state.tieBreak ?? (winner ? finalTieBreak : null);
  const inPlay: FinalSet | null =
    winner || (!state.tieBreak && !state.score.A.games && !state.score.B.games)
      ? null
      : state.tieBreak && done.length >= 2
        ? { a: state.tieBreak.A, b: state.tieBreak.B }
        : {
            a: state.score.A.games,
            b: state.score.B.games,
            tieBreakA: state.tieBreak?.A ?? null,
            tieBreakB: state.tieBreak?.B ?? null,
          };
  const sets = pro ? [...done, ...(inPlay ? [inPlay] : [])] : null;
  const last = done.at(-1);
  return {
    gamesA: winner ? (pro ? (last?.a ?? 0) : state.score.A.setGames[0]) : state.score.A.games,
    gamesB: winner ? (pro ? (last?.b ?? 0) : state.score.B.setGames[0]) : state.score.B.games,
    pointsA: state.tieBreak ? String(state.tieBreak.A) : state.score.A.points,
    pointsB: state.tieBreak ? String(state.tieBreak.B) : state.score.B.points,
    tieBreak: !!tieBreakScore,
    tieBreakA: tieBreakScore?.A ?? null,
    tieBreakB: tieBreakScore?.B ?? null,
    winner,
    setsA: state.score.A.sets,
    setsB: state.score.B.sets,
    sets,
  };
}

export interface FinalLiveMoment {
  /** The point on court, found by trying one more point for each side. Null when nothing is at stake. */
  banner: 'matchPoint' | 'decidingPoint' | 'gamePoint' | 'tieBreak' | null;
  /** The side the banner is about; null when it is about both (the deciding point) or there is no banner. */
  side: 'A' | 'B' | null;
  /** The trailing points won by the same side. */
  run: { side: 'A' | 'B' | null; count: number };
}

/** What the next point means. Uses `calculateFinalLiveScore`, so the rules (golden point, tie-break) stay in one place. */
export function finalLiveMoment(points: readonly FinalLivePoint[], pro = false): FinalLiveMoment {
  const last = points.at(-1) ?? null;
  let count = 0;
  while (last && points.at(-1 - count) === last) count += 1;
  const run = { side: last, count };

  const now = calculateFinalLiveScore(points, pro);
  if (now.winner) return { banner: null, side: null, run };

  const sides = ['A', 'B'] as const;
  const after = sides.map((side) => calculateFinalLiveScore([...points, side], pro));
  const winsMatch = after.map((score) => score.winner !== null);
  const winsGame = after.map((score, index) => {
    const own = index === 0 ? score.gamesA - now.gamesA : score.gamesB - now.gamesB;
    const setWon = index === 0 ? score.setsA - now.setsA : score.setsB - now.setsB;
    return score.winner !== null || own > 0 || setWon > 0;
  });
  const pick = (flags: boolean[]) => (flags[0] && flags[1] ? null : flags[0] ? 'A' : 'B');

  if (winsMatch.some(Boolean)) return { banner: 'matchPoint', side: pick(winsMatch), run };
  if (now.tieBreak) return { banner: 'tieBreak', side: null, run };
  if (winsGame[0] && winsGame[1]) return { banner: 'decidingPoint', side: null, run };
  if (winsGame.some(Boolean)) return { banner: 'gamePoint', side: pick(winsGame), run };
  return { banner: null, side: null, run };
}
