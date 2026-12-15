import type { BracketMatch, BracketSlot } from '../../../domain/tournament-view/bracket';
import type { TvColumnHeading, TvRankingRow } from '../../../domain/tournament-view/tv-ranking';

/** What the TV draws for one athlete. */
export interface TvPlayerView {
  name: string;
  /** "Ana L.", for a crowded row. */
  short: string;
  initials: string;
}

export interface TvTeamView {
  players: TvPlayerView[];
  short: string;
  result: 'win' | 'lose' | '';
}

/** One line of the ranking: the data row plus what the table shows of it. */
export interface TvRankRowView extends TvRankingRow {
  avatars: TvPlayerView[];
  balanceText: string;
  /** Places gained (positive) or lost since the last time the ranking was up; 0 for a tie or no change. */
  move: number;
  moveMagnitude: number;
  /** The names in short form ("Ana L."), for a table too crowded for avatars. */
  short: string;
}

interface TvRankColumnView {
  heading: TvColumnHeading;
  rows: TvRankRowView[];
}

/** A pair of "Se acabasse agora": its names, or "a definir" while a tie that decides it is open. */
export interface TvPreviewPairView {
  names: string;
  pending: boolean;
}

interface TvPreviewView {
  final: [TvPreviewPairView, TvPreviewPairView];
  thirdPlace: [TvPreviewPairView, TvPreviewPairView];
}

export interface TvRankTableView {
  /** Side by side: a column per gender, or the places of a long list. One column without a heading otherwise. */
  columns: TvRankColumnView[];
  /** From 16 rows up, or in narrow columns: no avatars and short names. */
  dense: boolean;
  preview: TvPreviewView | null;
  /** How many places reach the finals, when the list has a cut line. */
  cut: number | null;
  pairs: boolean;
  /** Mixed finals: a column for the men and one for the women, each with its own cut. */
  byGender: boolean;
}

export interface TvSlotView {
  kind: BracketSlot['kind'];
  short: string;
  games: number | null;
  won: boolean;
  feedKey: 'winnerQf' | 'winnerSf' | 'loserSf' | null;
  number: number;
}

export interface TvBracketCell {
  id: string;
  kind: BracketMatch['kind'];
  state: BracketMatch['state'];
  slots: TvSlotView[];
}

export interface TvBracketColumn {
  stage: 'qf' | 'sf' | 'final';
  cells: TvBracketCell[];
}

export interface TvFinalBoard {
  a: TvTeamView;
  b: TvTeamView;
  gamesA: number;
  gamesB: number;
  pointsA: string;
  pointsB: string;
  lastPoints: ('A' | 'B')[];
  leading: 'a' | 'b' | '';
}

/** One chip of the highlights strip; the template words it. Names are already short. */
export type TvHighlightChip =
  | { kind: 'streak'; name: string; count: number }
  | { kind: 'score'; round: number; winners: string; losers: string; score: string }
  | { kind: 'climb'; name: string; places: number };
