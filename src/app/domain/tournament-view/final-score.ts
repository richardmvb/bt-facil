import type { Match } from '../../core/models';
import { setsText } from './final-sets';

/** The games and tie-break of a match as people read them. */
export interface ShownScore {
  a: number | null;
  b: number | null;
  tieBreakA: number | null;
  tieBreakB: number | null;
  /** The sets of a professional final as one line ("6-4 3-6 [10-8]"); absent for a one-set match. */
  sets?: string;
}

type Scored = Pick<Match, 'scoreA' | 'scoreB' | 'tieBreakA' | 'tieBreakB'> & Partial<Pick<Match, 'bestOf' | 'sets'>>;

/**
 * A set won in the tie-break is 7 to 6 in tennis. A final scored point by point is stored that way (7 to 6 with the
 * tie-break points), but one typed by hand is stored as 6 to 6 plus the tie-break, which reads like a draw. This
 * returns the 7 to 6 form for both, and the tie-break points only where a tie-break was played (6 to 6, 7 to 6 or
 * 6 to 7). It only changes what is shown: the stored score is not touched.
 */
export function shownScore(match: Scored): ShownScore {
  const { scoreA: a, scoreB: b } = match;
  // A professional final shows the sets won (2 to 1) and, apart, the line of its sets.
  if (match.bestOf === 3) {
    const text = setsText(match.sets ?? []);
    return { a, b, tieBreakA: null, tieBreakB: null, ...(text ? { sets: text } : {}) };
  }
  const tieBreakA = match.tieBreakA ?? null;
  const tieBreakB = match.tieBreakB ?? null;
  if (a === null || b === null) return { a, b, tieBreakA: null, tieBreakB: null };
  const played = Math.min(a, b) === 6 && Math.max(a, b) >= 6 && Math.max(a, b) <= 7;
  if (!played || tieBreakA === null || tieBreakB === null) return { a, b, tieBreakA: null, tieBreakB: null };
  const wonA = tieBreakA >= 7 && tieBreakA - tieBreakB >= 2;
  const wonB = tieBreakB >= 7 && tieBreakB - tieBreakA >= 2;
  if (a === 6 && b === 6 && (wonA || wonB)) return { a: wonA ? 7 : 6, b: wonB ? 7 : 6, tieBreakA, tieBreakB };
  return { a, b, tieBreakA, tieBreakB };
}
