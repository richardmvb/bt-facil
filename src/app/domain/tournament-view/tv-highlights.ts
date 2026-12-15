import type { Round, TournamentState } from '../../core/models';
import { rankingBoard } from './ranking-board';
import { isScored } from './scoring';
import { rankedStandingGroups } from './standings';
import { tvRankingRows, type TvRankingRow } from './tv-ranking';
import { tvRounds } from './tv-scene';

/** A streak needs this many wins in a row to be worth a chip. */
const MIN_STREAK = 2;
/** A climb needs this many places gained in the last closed round to be worth a chip. */
const MIN_CLIMB = 2;

/** Who a highlight is about: the athlete, or in fixed pairs the pair (`id` is the ranking row's id, the first partner). */
interface Competitor {
  id: string;
  playerIds: string[];
}

/** The longest run of wins that is still going. */
interface TvStreak extends Competitor {
  count: number;
}

/** The match of the last closed round that was won by the widest margin of games. */
interface TvBiggestScore {
  round: number;
  matchId: string;
  court: number;
  teamA: [string, string];
  teamB: [string, string];
  scoreA: number;
  scoreB: number;
  margin: number;
}

/** Who gained the most places in the ranking with the last closed round. */
interface TvClimb extends Competitor {
  places: number;
  from: number;
  to: number;
}

/** What the TV points out between the games. Data only: ids and numbers, the caller names them and translates. */
export interface TvHighlights {
  streak: TvStreak | null;
  biggestScore: TvBiggestScore | null;
  climb: TvClimb | null;
}

/**
 * The highlights the TV shows in place of the old line of past scores. A highlight with nothing to say is null, and
 * all of them are null before the first round closes.
 * 1. `streak`: the longest current run of wins over the scored group matches in round order, at least `MIN_STREAK`.
 *    A rest or an unscored match neither extends nor breaks it; a draw does break it. Tie: the better place.
 * 2. `biggestScore`: the match of the last closed round with the widest game margin. Tie: the lower court.
 * 3. `climb`: the most places gained in the TV ranking by the last closed round, at least `MIN_CLIMB`, comparing the
 *    ranking now with the one without that round's scores. Not before a second round has closed (the ranking before
 *    the first has no results to climb from). Tie: the better place now.
 */
export function tvHighlights(state: TournamentState): TvHighlights {
  const { previous } = tvRounds(state);
  const closed = previous[0];
  if (!closed) return { streak: null, biggestScore: null, climb: null };
  const rows = ranking(state);
  return {
    streak: streakOf(state, rows),
    biggestScore: biggestScoreOf(closed),
    climb: previous.length > 1 ? climbOf(state, closed, rows) : null,
  };
}

/** The ranking the TV shows, so a highlight never contradicts the ranking scene. */
function ranking(state: TournamentState): TvRankingRow[] {
  return tvRankingRows(rankingBoard(state), rankedStandingGroups(state).flat());
}

function competitor(row: TvRankingRow): Competitor {
  return { id: row.id, playerIds: row.playerIds };
}

function streakOf(state: TournamentState, rows: TvRankingRow[]): TvStreak | null {
  const played = state.rounds.flatMap((round) => round.matches).filter(isScored);
  let best: { row: TvRankingRow; index: number; count: number } | null = null;
  for (const [index, row] of rows.entries()) {
    let count = 0;
    for (const match of played) {
      const side = match.teamA.includes(row.id) ? 'A' : match.teamB.includes(row.id) ? 'B' : null;
      if (!side || match.scoreA === match.scoreB) {
        // Not in this match: the run waits. A draw breaks it.
        if (side) count = 0;
        continue;
      }
      count = match.scoreA! > match.scoreB! === (side === 'A') ? count + 1 : 0;
    }
    if (count < MIN_STREAK) continue;
    if (!best || count > best.count || (count === best.count && isBetter(row, index, best.row, best.index))) {
      best = { row, index, count };
    }
  }
  return best ? { ...competitor(best.row), count: best.count } : null;
}

/** Better place first; in two lists (men, women) the same place goes to whoever is listed first. */
function isBetter(row: TvRankingRow, index: number, other: TvRankingRow, otherIndex: number): boolean {
  return row.place < other.place || (row.place === other.place && index < otherIndex);
}

function biggestScoreOf(round: Round): TvBiggestScore | null {
  let best: TvBiggestScore | null = null;
  for (const match of round.matches) {
    if (!isScored(match)) continue;
    const margin = Math.abs(match.scoreA! - match.scoreB!);
    if (margin === 0 || (best && (margin < best.margin || (margin === best.margin && match.court >= best.court)))) {
      continue;
    }
    best = {
      round: round.number,
      matchId: match.id,
      court: match.court,
      teamA: match.teamA,
      teamB: match.teamB,
      scoreA: match.scoreA!,
      scoreB: match.scoreB!,
      margin,
    };
  }
  return best;
}

function climbOf(state: TournamentState, closed: Round, now: TvRankingRow[]): TvClimb | null {
  const before = new Map(ranking(withoutScoresOf(state, closed)).map((row) => [row.id, row.place]));
  let best: (TvClimb & { index: number }) | null = null;
  for (const [index, row] of now.entries()) {
    const from = before.get(row.id);
    if (from === undefined || from - row.place < MIN_CLIMB) continue;
    const places = from - row.place;
    if (
      !best ||
      places > best.places ||
      (places === best.places && isBetter(row, index, now[best.index], best.index))
    ) {
      best = { ...competitor(row), places, from, to: row.place, index };
    }
  }
  return best ? { id: best.id, playerIds: best.playerIds, places: best.places, from: best.from, to: best.to } : null;
}

/** The tournament as it stood before `round` was played: the same players and draws, that round unscored. */
function withoutScoresOf(state: TournamentState, round: Round): TournamentState {
  return {
    ...state,
    rounds: state.rounds.map((one) =>
      one.number === round.number
        ? { ...one, matches: one.matches.map((match) => ({ ...match, scoreA: null, scoreB: null })) }
        : one,
    ),
  };
}
