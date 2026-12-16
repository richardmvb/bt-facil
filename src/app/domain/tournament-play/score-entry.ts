import type { FinalSet, Match } from '../../core/models';
import { SUPER_TIE_BREAK_TARGET } from '../tournament-view/final-sets';
import type { FinalWinnerSide } from '../tournament-view/scoring';

/** What someone has typed for a match: both numbers, either may be missing (an empty field is `null`). */
export interface ScoreDraft {
  a: number | null;
  b: number | null;
}

/** A group-stage score counts when it is whole, in range, not a tie, and one side reached the games to win. */
export function isValidRoundScore(a: number | null, b: number | null, gamesToWin: number): boolean {
  return (
    a !== null &&
    b !== null &&
    Number.isInteger(a) &&
    Number.isInteger(b) &&
    a >= 0 &&
    b >= 0 &&
    a <= gamesToWin &&
    b <= gamesToWin &&
    a !== b &&
    Math.max(a, b) === gamesToWin
  );
}

/** What the line under a round's match says. The template maps each to its text. */
export type RoundScoreStatus = 'fillBoth' | 'invalid' | 'saved' | 'updating';

export function roundScoreStatus(draft: ScoreDraft, match: Match, gamesToWin: number): RoundScoreStatus {
  if (draft.a === null || draft.b === null) return 'fillBoth';
  if (!isValidRoundScore(draft.a, draft.b, gamesToWin)) return 'invalid';
  return match.scoreA === draft.a && match.scoreB === draft.b ? 'saved' : 'updating';
}

/** What the line under a final's match says. */
export type FinalScoreStatus =
  'resultSaved' | 'tieBreak' | 'enterGames' | 'inProgress' | 'invalidGames' | 'invalidTieBreak' | 'invalidSuper';

export function finalScoreStatus(match: Match, winnerSide: FinalWinnerSide): FinalScoreStatus {
  if (winnerSide(match)) return 'resultSaved';
  if (match.scoreA === 6 && match.scoreB === 6) return 'tieBreak';
  if (match.scoreA === null || match.scoreB === null) return 'enterGames';
  return 'inProgress';
}

/** The numbers of one set of a final as typed: the games and the tie-break points (a field may be empty). */
export interface FinalSetEdit {
  a: number | null;
  b: number | null;
  tieBreakA: number | null;
  tieBreakB: number | null;
}

/** Which numbers of a final's set cannot happen in a match. */
export type FinalSetProblem = 'games' | 'tieBreak';

/** Points a side needs to win the tie-break of a set (and by how many it must lead). */
const TIE_BREAK_TARGET = 7;
const TIE_BREAK_LEAD = 2;

const isCount = (value: number): boolean => Number.isInteger(value) && value >= 0;

/**
 * A final's set is impossible when a side has more than 7 games, 7 games against fewer than 5, or 7 to 7, and, at 6 to
 * 6, when a tie-break side is past 7 points without having stopped at a 2-point lead (12 to 5). A score that is only
 * incomplete (3 to 2, 5 to 5, one field empty) is not a problem: it is saved and shown as a set in progress.
 */
export function finalSetProblem(edit: FinalSetEdit): FinalSetProblem | null {
  const { a, b } = edit;
  if ([a, b].some((games) => games !== null && (!isCount(games) || games > 7))) return 'games';
  if (a !== null && b !== null && Math.max(a, b) === 7 && Math.min(a, b) < 5) return 'games';
  if (a === 7 && b === 7) return 'games';
  if (a === 6 && b === 6) {
    const { tieBreakA: x, tieBreakB: y } = edit;
    if ([x, y].some((points) => points !== null && !isCount(points))) return 'tieBreak';
    if (x !== null && y !== null && Math.max(x, y) > TIE_BREAK_TARGET && Math.abs(x - y) > TIE_BREAK_LEAD)
      return 'tieBreak';
  }
  return null;
}

/** Which numbers of a professional final's line cannot happen: the games or tie-break of a set, or the super points. */
export type ProSetProblem = FinalSetProblem | 'super';

/**
 * A set line (index 0 and 1) follows `finalSetProblem`. The third line is the super tie-break: points to 10, and past
 * 10 the lead must stop at 2 (12 to 10). 10 to 3 or one empty field is only a match that is not over.
 */
export function proSetProblem(set: FinalSet, index: number): ProSetProblem | null {
  if (index < 2)
    return finalSetProblem({ a: set.a, b: set.b, tieBreakA: set.tieBreakA ?? null, tieBreakB: set.tieBreakB ?? null });
  const { a, b } = set;
  if ([a, b].some((points) => points !== null && !isCount(points))) return 'super';
  if (a !== null && b !== null && Math.max(a, b) > SUPER_TIE_BREAK_TARGET && Math.abs(a - b) > TIE_BREAK_LEAD)
    return 'super';
  return null;
}
