import type { PlayerGender, PlayerStanding, TournamentState } from '../../core/models';
import {
  fixedPairsMode,
  isGroupTournament,
  mixedFinalistCount,
  usesGroupQualification,
  usesMixedFinalBracket,
  usesMixedFinals,
} from './format';
import { openTies } from './open-ties';
import type { BoardEntry, RankingBoard } from './ranking-board';
import type { StandingsView } from './standings';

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

/** A Super lists at most this many rows in one column; from `ONE_SCREEN_FROM` rows it never pages. */
const COLUMN_ROWS = 8;
const ONE_SCREEN_FROM = 12;
/** The finals places of each gender that a direct mixed final fills: 1st with 1st against 2nd with 2nd, 3rd against 4th. */
const PREVIEW_PLACES = 4;

/** What a column of the ranking is called: a gender, or the places it lists ("1 a 8"). Null for a single list. */
export type TvColumnHeading = 'men' | 'women' | { from: number; to: number } | null;

export interface TvRankingColumn {
  heading: TvColumnHeading;
  rows: TvRankingRow[];
}

/** A pair of the finals as they stand; `pending` while one of its players is in a tie nobody has drawn. */
export interface TvPreviewPair {
  playerIds: [string, string];
  pending: boolean;
}

/** "Se acabasse agora": the direct mixed finals if the group stage ended now. The same pairs `createMixedDirect` makes. */
interface FinalsPreview {
  final: [TvPreviewPair, TvPreviewPair];
  thirdPlace: [TvPreviewPair, TvPreviewPair];
}

export interface TvRankingLayout {
  columns: TvRankingColumn[];
  /** True when the rows of the first column go over several screens (8 rows each); false when one screen holds all. */
  paged: boolean;
  /** How many places of each list reach the finals, when a list has a cut line. */
  cut: number | null;
  preview: FinalsPreview | null;
}

const NO_LAYOUT: TvRankingLayout = { columns: [], paged: false, cut: null, preview: null };

/**
 * What the TV ranking scene shows, as columns. A tournament whose finals take the best men and the best women (a
 * mixed Super with per-gender finals, or the mixed group tournaments with the per-gender stamp) has a column for each
 * gender with its own cut, and never pages, with "Se acabasse agora" under them when the finals are direct. An open
 * Super of 12 or more athletes has no board: its columns are filled in place order and it never pages either. Every
 * other tournament keeps one list that pages 8 rows at a time. The gender lists of a Super are the ones the organizer's
 * `createMixedDirect` takes (`StandingsView.male` and `female`), so the TV never shows another final.
 */
export function tvRankingLayout(
  state: TournamentState,
  board: RankingBoard | null,
  standings: StandingsView,
): TvRankingLayout {
  const preview = finalsPreview(state, standings);
  if (board?.genders) {
    const rows = tvRankingRows(board, standings.all);
    return {
      columns: board.genders.map((one) => ({
        heading: one.gender === 'male' ? 'men' : 'women',
        rows: rows.filter((row) => row.gender === one.gender),
      })),
      paged: false,
      cut: board.genders.some((one) => one.slots < one.entries.length) ? board.genders[0].slots : null,
      preview,
    };
  }
  if (board) {
    const rows = tvRankingRows(board, standings.all);
    return {
      columns: [{ heading: null, rows }],
      paged: true,
      cut: board.slots < rows.length ? board.slots : null,
      preview,
    };
  }
  if (isSuperWithGenderLists(state)) {
    const cut = mixedFinalistCount(state);
    const tied = new Set(openTies(state).flatMap((tie) => tie.players.map((row) => row.playerId)));
    const column = (gender: PlayerGender, list: readonly PlayerStanding[]): TvRankingColumn => ({
      heading: gender === 'male' ? 'men' : 'women',
      rows: list.map((row, index) => ({
        id: row.playerId,
        name: row.name,
        playerIds: [row.playerId],
        wins: row.setsWon,
        balance: row.gameBalance,
        gender,
        place: index + 1,
        group: null,
        tied: tied.has(row.playerId),
        cutAfter: list.length > cut && index === cut - 1,
      })),
    });
    return {
      columns: [column('male', standings.male), column('female', standings.female)],
      paged: false,
      cut: Math.max(standings.male.length, standings.female.length) > cut ? cut : null,
      preview,
    };
  }
  const rows = tvRankingRows(null, standings.all);
  if (!isGroupTournament(state) && rows.length >= ONE_SCREEN_FROM) {
    const count = Math.ceil(rows.length / COLUMN_ROWS);
    const size = Math.ceil(rows.length / count);
    return {
      columns: Array.from({ length: count }, (_, index) => ({
        heading: { from: index * size + 1, to: Math.min(rows.length, (index + 1) * size) },
        rows: rows.slice(index * size, (index + 1) * size),
      })),
      paged: false,
      cut: null,
      preview: null,
    };
  }
  return rows.length ? { columns: [{ heading: null, rows }], paged: true, cut: null, preview: null } : NO_LAYOUT;
}

/** A Super (no ranking board) whose finals take the best men with the best women: one list per gender. */
function isSuperWithGenderLists(state: TournamentState): boolean {
  return (
    !isGroupTournament(state) && !fixedPairsMode(state) && !usesGroupQualification(state) && usesMixedFinals(state)
  );
}

function finalsPreview(state: TournamentState, standings: StandingsView): FinalsPreview | null {
  if (!usesMixedFinals(state) || usesMixedFinalBracket(state)) return null;
  const { male, female } = standings;
  if (male.length < PREVIEW_PLACES || female.length < PREVIEW_PLACES) return null;
  // Nothing is played yet: every pair would read "a definir".
  if (standings.all.every((row) => row.matchesPlayed === 0)) return null;
  const tied = new Set(openTies(state).flatMap((tie) => tie.players.map((row) => row.playerId)));
  const pair = (index: number): TvPreviewPair => {
    const playerIds: [string, string] = [male[index].playerId, female[index].playerId];
    return { playerIds, pending: playerIds.some((id) => tied.has(id)) };
  };
  return { final: [pair(0), pair(1)], thirdPlace: [pair(2), pair(3)] };
}
