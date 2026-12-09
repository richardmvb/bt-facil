import type { PlayerStanding } from '../../core/models';
import type { RankingBoard } from './ranking-board';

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
  /** 1-based place in the list. */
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
 * format is ranked by the plain standings.
 */
export function tvRankingRows(board: RankingBoard | null, standings: readonly PlayerStanding[]): TvRankingRow[] {
  if (board) {
    const withGroup = board.groups.length > 1;
    const cutAt = board.slots < board.list.length ? board.slots : null;
    return board.list.map((entry, index) => ({
      id: entry.playerId,
      name: entry.name,
      playerIds: entry.playerIds,
      wins: entry.setsWon,
      balance: entry.gameBalance,
      place: index + 1,
      group: withGroup ? entry.group : null,
      tied: entry.tied,
      cutAfter: cutAt !== null && index === cutAt - 1,
    }));
  }
  return standings.map((row, index) => ({
    id: row.playerId,
    name: row.name,
    playerIds: [row.playerId],
    wins: row.setsWon,
    balance: row.gameBalance,
    place: index + 1,
    group: null,
    tied: false,
    cutAfter: false,
  }));
}
