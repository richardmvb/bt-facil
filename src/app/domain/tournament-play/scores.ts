import type { FinalSet, FinalStage, Match, Round, TournamentState } from '../../core/models';
import { normalizeSets, setsWon } from '../tournament-view/final-sets';

/** Recomputes who reaches the next stage and the podium after a final changed (`FinalsService.updatePodium`). */
export type PodiumRule = (stage: FinalStage) => FinalStage;

/** The games and tie-break a point-by-point final amounts to (the padel score engine, a vendor, so it is passed in). */
export type LiveScoreRule = (
  points: readonly ('A' | 'B')[],
  pro: boolean,
) => {
  scoreA: number;
  scoreB: number;
  tieBreakA: number | null;
  tieBreakB: number | null;
  /** Only the professional format: the sets so far (`scoreA` and `scoreB` are then the sets won). */
  sets?: FinalSet[];
};

/** The edits a final accepts: games and the tie-break points, each `null` when the field is empty. */
export interface FinalScoreEdit {
  a: number | null;
  b: number | null;
  tieBreakA: number | null;
  tieBreakB: number | null;
}

/**
 * Every function here returns a new tournament that shares what did not change, and never edits its input: a view
 * that reads the tournament as a signal only refreshes when the object is a new one.
 */

function mapRounds(rounds: Round[], matchId: string, change: (match: Match) => Match): Round[] {
  let touched = false;
  const next = rounds.map((round) => {
    if (!round.matches.some((match) => match.id === matchId)) return round;
    touched = true;
    return { ...round, matches: round.matches.map((match) => (match.id === matchId ? change(match) : match)) };
  });
  return touched ? next : rounds;
}

function mapFinal(
  state: TournamentState,
  matchId: string,
  change: (match: Match) => Match,
  podium: PodiumRule,
): TournamentState {
  const finals = state.finals;
  if (!finals?.matches.some((match) => match.id === matchId)) return state;
  const matches = finals.matches.map((match) => (match.id === matchId ? change(match) : match));
  return { ...state, finals: podium({ ...finals, matches }) };
}

function withoutLivePoints(match: Match): Match {
  const copy = { ...match };
  delete copy.livePoints;
  return copy;
}

/** A group-stage match gets its (already valid) score. */
export function withRoundScore(state: TournamentState, matchId: string, a: number, b: number): TournamentState {
  const rounds = mapRounds(state.rounds, matchId, (match) => ({ ...match, scoreA: a, scoreB: b }));
  return rounds === state.rounds ? state : { ...state, rounds };
}

/** The score of a match is removed (a group-stage match, or a final, whose podium is recomputed). */
export function withoutScore(state: TournamentState, matchId: string, podium: PodiumRule): TournamentState {
  const clear = (match: Match): Match => ({ ...match, scoreA: null, scoreB: null, tieBreakA: null, tieBreakB: null });
  const rounds = mapRounds(state.rounds, matchId, clear);
  const cleared = rounds === state.rounds ? state : { ...state, rounds };
  return mapFinal(cleared, matchId, clear, podium);
}

/**
 * A final's games or tie-break were typed. The tie-break only exists at 6 to 6, so it is dropped otherwise, and the
 * next stage and the podium are recomputed.
 */
export function withFinalScore(
  state: TournamentState,
  matchId: string,
  edit: FinalScoreEdit,
  podium: PodiumRule,
): TournamentState {
  const tieBreak = edit.a === 6 && edit.b === 6;
  return mapFinal(
    state,
    matchId,
    (match) => ({
      ...match,
      scoreA: edit.a,
      scoreB: edit.b,
      tieBreakA: tieBreak ? edit.tieBreakA : null,
      tieBreakB: tieBreak ? edit.tieBreakB : null,
    }),
    podium,
  );
}

/** A professional final's sets were typed: the sets that count are kept, and `scoreA` and `scoreB` hold the sets won. */
export function withFinalSets(
  state: TournamentState,
  matchId: string,
  sets: readonly FinalSet[],
  podium: PodiumRule,
): TournamentState {
  return mapFinal(
    state,
    matchId,
    (match) => {
      if (match.bestOf !== 3) return match;
      const kept = normalizeSets(sets);
      const won = setsWon(kept);
      return {
        ...match,
        sets: kept,
        scoreA: kept.length ? won.a : null,
        scoreB: kept.length ? won.b : null,
        tieBreakA: null,
        tieBreakB: null,
      };
    },
    podium,
  );
}

const isProMatch = (match: Match): boolean => match.finalKind === 'championship' || match.finalKind === 'third-place';
const untouched = (match: Match): boolean =>
  match.livePoints !== undefined
    ? !match.livePoints.length
    : match.scoreA === null && match.scoreB === null && !match.sets?.length;

/** The format of the final and the 3rd place can change until either has a score. */
export function canChangeFinalFormat(state: TournamentState): boolean {
  const decisive = (state.finals?.matches ?? []).filter(isProMatch);
  return decisive.length === 2 && !state.finishedAt && decisive.every(untouched);
}

/** One set (the default) or the professional format, for the final and the 3rd place together. */
export function withFinalBestOf(state: TournamentState, bestOf: 1 | 3, live: LiveScoreRule): TournamentState {
  const finals = state.finals;
  if (!finals || !canChangeFinalFormat(state)) return state;
  const matches = finals.matches.map((match): Match => {
    if (!isProMatch(match)) return match;
    const copy = { ...match };
    delete copy.sets;
    delete copy.bestOf;
    const pro: Match = bestOf === 3 ? { ...copy, bestOf: 3, sets: [] } : copy;
    // A final scored point by point (no points yet) stays so: its empty score follows the new format.
    return pro.livePoints === undefined ? pro : { ...pro, ...live([], bestOf === 3) };
  });
  return { ...state, finals: { ...finals, matches } };
}

/** The championship switches between typing the games and scoring point by point; either way the result is cleared. */
export function withFinalLiveMode(
  state: TournamentState,
  matchId: string,
  on: boolean,
  live: LiveScoreRule,
  podium: PodiumRule,
): TournamentState {
  return mapFinal(
    state,
    matchId,
    (match) => {
      const plain = withoutLivePoints(match);
      return on
        ? { ...plain, livePoints: [], ...live([], match.bestOf === 3) }
        : {
            ...plain,
            scoreA: null,
            scoreB: null,
            tieBreakA: null,
            tieBreakB: null,
            ...(match.bestOf === 3 ? { sets: [] } : {}),
          };
    },
    podium,
  );
}

/** A point-by-point final has a new list of points: its games and tie-break follow. */
export function withFinalLivePoints(
  state: TournamentState,
  matchId: string,
  points: ('A' | 'B')[],
  live: LiveScoreRule,
  podium: PodiumRule,
): TournamentState {
  return mapFinal(
    state,
    matchId,
    (match) => ({ ...match, livePoints: points, ...live(points, match.bestOf === 3) }),
    podium,
  );
}
