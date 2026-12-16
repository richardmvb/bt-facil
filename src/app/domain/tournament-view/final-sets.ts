import type { FinalSet } from '../../core/models';

/** Points that win the super tie-break of a professional final (win by 2). */
export const SUPER_TIE_BREAK_TARGET = 10;

const TIE_BREAK_TARGET = 7;
const LEAD = 2;

type Side = 1 | 2;

const lead = (x: number, y: number, target: number): Side | null =>
  x >= target && x - y >= LEAD ? 1 : y >= target && y - x >= LEAD ? 2 : null;

/**
 * Who won one set of a professional final. A set (index 0 and 1) is 6 games with a lead of 2 (6 to 4 or better), 7 to
 * 5, or 6 to 6 decided by a tie-break to 7 (win by 2); 7 to 6 also counts, so a set stored the way the live score
 * stores it reads the same. The third entry is the super tie-break: points, to 10 (win by 2).
 */
export function setWinner(set: FinalSet, index: number): Side | null {
  const { a, b } = set;
  if (a === null || b === null) return null;
  if (index >= 2) return lead(a, b, SUPER_TIE_BREAK_TARGET);
  if (a === 6 && b <= 4) return 1;
  if (b === 6 && a <= 4) return 2;
  if (a === 7 && b === 5) return 1;
  if (b === 7 && a === 5) return 2;
  const x = set.tieBreakA ?? null;
  const y = set.tieBreakB ?? null;
  if (x === null || y === null) return null;
  if ((a === 6 && b === 6) || (a === 7 && b === 6) || (a === 6 && b === 7)) return lead(x, y, TIE_BREAK_TARGET);
  return null;
}

/** How many sets each side has won. */
export function setsWon(sets: readonly FinalSet[]): { a: number; b: number } {
  const winners = sets.map((set, index) => setWinner(set, index));
  return { a: winners.filter((side) => side === 1).length, b: winners.filter((side) => side === 2).length };
}

/** The winner of a best-of-3 final: two sets, or one set each and the super tie-break. */
export function setsWinner(sets: readonly FinalSet[]): Side | null {
  const won = setsWon(sets);
  if (won.a >= 2) return 1;
  if (won.b >= 2) return 2;
  return null;
}

/** How many set lines are open: the first, the second once the first is decided, the third only at one set all. */
export function visibleSetCount(sets: readonly FinalSet[]): 1 | 2 | 3 {
  if (!sets[0] || setWinner(sets[0], 0) === null) return 1;
  const second = sets[1] ? setWinner(sets[1], 1) : null;
  if (second === null) return 2;
  const won = setsWon(sets.slice(0, 2));
  return won.a === 1 && won.b === 1 ? 3 : 2;
}

const empty = (set: FinalSet | undefined): boolean =>
  !set || (set.a === null && set.b === null && !set.tieBreakA && !set.tieBreakB);

/** A set as the tournament keeps it: the tie-break points only where a tie-break is played, none in the super. */
function tidySet(set: FinalSet, index: number): FinalSet {
  const tieBreak =
    index < 2 && set.a !== null && set.b !== null && Math.min(set.a, set.b) === 6 && Math.max(set.a, set.b) >= 6;
  return {
    a: set.a,
    b: set.b,
    tieBreakA: tieBreak ? (set.tieBreakA ?? null) : null,
    tieBreakB: tieBreak ? (set.tieBreakB ?? null) : null,
  };
}

/** The sets that count: the open lines only, tidied, with nothing past a decided match. Empty when nothing is typed. */
export function normalizeSets(sets: readonly FinalSet[]): FinalSet[] {
  const tidy = sets.slice(0, 3).map((set, index) => tidySet(set, index));
  const kept = tidy.slice(0, visibleSetCount(tidy));
  while (kept.length && empty(kept[kept.length - 1])) kept.pop();
  return kept;
}

/** The sets as one line: "6-4 3-6 [10-8]", with the loser's tie-break points of a set in brackets: "7-6(5)". */
export function setsText(sets: readonly FinalSet[]): string {
  return sets
    .map((set, index) => {
      if (set.a === null || set.b === null) return null;
      if (index >= 2) return `[${set.a}-${set.b}]`;
      const x = set.tieBreakA ?? null;
      const y = set.tieBreakB ?? null;
      if (
        setWinner(set, index) !== null &&
        x !== null &&
        y !== null &&
        Math.min(set.a, set.b) === 6 &&
        Math.max(set.a, set.b) >= 6
      ) {
        const winner = lead(x, y, TIE_BREAK_TARGET);
        return `${winner === 1 ? 7 : 6}-${winner === 2 ? 7 : 6}(${Math.min(x, y)})`;
      }
      return `${set.a}-${set.b}`;
    })
    .filter((text): text is string => text !== null)
    .join(' ');
}
