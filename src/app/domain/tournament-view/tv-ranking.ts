import type { PlayerGender, PlayerStanding } from '../../core/models';
import type { BoardEntry, RankingBoard } from './ranking-board';

/** One line of the TV ranking. Data only: the caller formats and translates. */
export interface TvRankingRow {
  /** The athlete, or in fixed pairs the first partner standing for the pair. */
  id: string;
  /** In fixed pairs both names. */
  name: string;
  /** Who the row stands for: one athlete, or the two partners of a fixed pair. */
  playerIds: string[];
  wins: number;
  /** Games won minus games lost. */
  balance: number;
  /** Mixed finals pairs: the list the row is in (the men, then the women); null in a single list. */
  gender: PlayerGender | null;
  /** 1-based place in the list (inside the gender's list when the rows have a gender). */
  place: number;
  /** The group's short name, only when the tournament has more than one group. */
  group: string | null;
  /** Tied across the cut line and nobody has drawn it yet. */
  tied: boolean;
  /** The cut line is drawn under this row. */
  cutAfter: boolean;
}

/**
 * The list the TV ranking scene shows. A group tournament has a board whose list is the race to the finals (the
 * deciding list, in pairs a list of pairs), so the TV shows the same order as every other screen. Every other
 * format is ranked by the plain standings. With mixed finals pairs the board has one list per gender and the rows are
 * the men and then the women, each block with its own places and its own cut.
 */
export function tvRankingRows(board: RankingBoard | null, standings: readonly PlayerStanding[]): TvRankingRow[] {
  if (board) {
    const withGroup = board.groups.length > 1;
    const rowsOf = (entries: BoardEntry[], slots: number, gender: PlayerGender | null): TvRankingRow[] =>
      entries.map((entry, index) => ({
        id: entry.playerId,
        name: entry.name,
        playerIds: entry.playerIds,
        wins: entry.setsWon,
        balance: entry.gameBalance,
        gender,
        place: index + 1,
        group: withGroup ? entry.group : null,
        tied: entry.tied,
        cutAfter: slots < entries.length && index === slots - 1,
      }));
    return board.genders
      ? board.genders.flatMap((one) => rowsOf(one.entries, one.slots, one.gender))
      : rowsOf(board.list, board.slots, null);
  }
  return standings.map((row, index) => ({
    id: row.playerId,
    name: row.name,
    playerIds: [row.playerId],
    wins: row.setsWon,
    balance: row.gameBalance,
    gender: null,
    place: index + 1,
    group: null,
    tied: false,
    cutAfter: false,
  }));
}
