import { createMatch, scorePoint, type MatchState, type Team } from '@zhuravlev-biz/padel-score-engine';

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
}

export function finalLiveMatchScore(score: FinalLiveScore): {
  scoreA: number;
  scoreB: number;
  tieBreakA: number | null;
  tieBreakB: number | null;
} {
  return {
    scoreA: score.gamesA,
    scoreB: score.gamesB,
    tieBreakA: score.tieBreakA,
    tieBreakB: score.tieBreakB,
  };
}

export function calculateFinalLiveScore(points: readonly FinalLivePoint[]): FinalLiveScore {
  let state: MatchState = createMatch({ sets: 3, scoringMode: 'goldenPoint', superTieBreak: false });
  let finalTieBreak: { A: number; B: number } | null = null;
  for (const point of points) {
    if ((point !== 'A' && point !== 'B') || state.score.A.sets || state.score.B.sets) {
      throw new Error('Pontuação da final inválida.');
    }
    const previousTieBreak = state.tieBreak;
    const next = scorePoint(state, point);
    if (previousTieBreak && (next.score.A.sets || next.score.B.sets)) {
      finalTieBreak = {
        A: previousTieBreak.A + (point === 'A' ? 1 : 0),
        B: previousTieBreak.B + (point === 'B' ? 1 : 0),
      };
    }
    state = { ...next, history: [] };
  }

  const winner = state.score.A.sets ? 1 : state.score.B.sets ? 2 : null;
  const tieBreak = !!state.tieBreak || !!finalTieBreak;
  const tieBreakScore = state.tieBreak ?? finalTieBreak;
  return {
    gamesA: winner ? state.score.A.setGames[0] : state.score.A.games,
    gamesB: winner ? state.score.B.setGames[0] : state.score.B.games,
    pointsA: state.tieBreak ? String(state.tieBreak.A) : state.score.A.points,
    pointsB: state.tieBreak ? String(state.tieBreak.B) : state.score.B.points,
    tieBreak,
    tieBreakA: tieBreakScore?.A ?? null,
    tieBreakB: tieBreakScore?.B ?? null,
    winner,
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
export function finalLiveMoment(points: readonly FinalLivePoint[]): FinalLiveMoment {
  const last = points.at(-1) ?? null;
  let count = 0;
  while (last && points.at(-1 - count) === last) count += 1;
  const run = { side: last, count };

  const now = calculateFinalLiveScore(points);
  if (now.winner) return { banner: null, side: null, run };

  const sides = ['A', 'B'] as const;
  const after = sides.map((side) => calculateFinalLiveScore([...points, side]));
  const winsMatch = after.map((score) => score.winner !== null);
  const winsGame = after.map((score, index) => {
    const own = index === 0 ? score.gamesA - now.gamesA : score.gamesB - now.gamesB;
    return score.winner !== null || own > 0;
  });
  const pick = (flags: boolean[]) => (flags[0] && flags[1] ? null : flags[0] ? 'A' : 'B');

  if (winsMatch.some(Boolean)) return { banner: 'matchPoint', side: pick(winsMatch), run };
  if (now.tieBreak) return { banner: 'tieBreak', side: null, run };
  if (winsGame[0] && winsGame[1]) return { banner: 'decidingPoint', side: null, run };
  if (winsGame.some(Boolean)) return { banner: 'gamePoint', side: pick(winsGame), run };
  return { banner: null, side: null, run };
}
