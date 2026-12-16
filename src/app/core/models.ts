export type TournamentSize = 8 | 10 | 12 | 16 | 20 | 24;
export type TournamentMode = 'super' | 'groups';
export type GroupFormat = 'fixed' | 'rotating';
export type DoublesFormat = 'open' | 'mixed';
export type PlayerGender = 'male' | 'female';
export type MixedFinalFormat = 'knockout' | 'direct';
/** The finals the organizer picks when the rounds end (16 athletes or more): direct, semifinal and final, or knockout. */
export type FinalsFormat = MixedFinalFormat | 'semis';
/** How the mixed Super 12 and 16 partner: each athlete plays once with each person of the other gender. */
export type MixedRotation = 'single';
/** Mixed finals made of the best men and the best women (a pair is always one of each); absent means the overall top 8. */
type MixedFinalPairs = 'perGender';
export type GroupSize = 4 | 5;
export type FinalsPairing = 'crossed' | 'seededDraw';
type MatchPhase = 'super' | 'groups' | 'final';
export type FinalMatchKind = 'quarterfinal' | 'semifinal' | 'championship' | 'third-place';
type SharedTournamentStatus = 'registration' | 'ready' | 'active' | 'completed' | 'archived';
export type TournamentHostingMode = 'local' | 'shared';
export type ThemeMode = 'light' | 'dark';
export type Page =
  | 'setup'
  | 'overview'
  | 'players'
  | 'rounds'
  | 'ranking'
  | 'finals'
  | 'projection'
  | 'settings'
  | 'shared'
  | 'dashboard';

export interface Player {
  id: string;
  name: string;
  gender?: PlayerGender;
  photoDataUrl?: string;
  manual?: boolean;
}

export interface Match {
  id: string;
  court: number;
  teamA: [string, string];
  teamB: [string, string];
  scoreA: number | null;
  scoreB: number | null;
  phase?: MatchPhase;
  groupId?: string;
  finalKind?: FinalMatchKind;
  tieBreakA?: number | null;
  tieBreakB?: number | null;
  livePoints?: ('A' | 'B')[];
}

export interface Round {
  number: number;
  matches: Match[];
  restingPlayerIds: string[];
  phase?: MatchPhase;
}

export interface TournamentGroup {
  id: string;
  name: string;
  playerIds: string[];
  fixedPairs?: [string, string][];
}

export interface FinalStage {
  matches: Match[];
  complete: boolean;
  podiumPlayerIds: string[];
}

export interface TieBreakDraw {
  playerIds: string[];
  order: string[];
  createdAt: string;
}

export interface TournamentState {
  version: 1;
  name: string;
  size: TournamentSize;
  courts: number;
  gamesToWin: number;
  roundCount: number;
  players: Player[];
  rounds: Round[];
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  analyticsId?: string;
  tournamentMode?: TournamentMode;
  doublesFormat?: DoublesFormat;
  hostingMode?: TournamentHostingMode;
  qualificationStats?: boolean;
  earlyFinalsEnabled?: boolean;
  /**
   * The rounds can end early once everybody has played the same number of matches (from half of them): stamped at the
   * draw of a Super with more than 10 rounds, and switched in Ajustes until the finals exist. Absent means every round.
   */
  earlyFinish?: boolean;
  mixedFinalFormat?: MixedFinalFormat;
  /** Chosen when the rounds end, where `offersFinalsFormatChoice` holds; absent means each format's own finals. */
  finalsFormat?: FinalsFormat;
  /** Mixed Super 12 and 16 only: absent means the full table (partners may repeat in the Super 12). */
  mixedRotation?: MixedRotation;
  /** Stamped when a mixed Super is drawn; absent on every tournament drawn before, which keeps the overall top 8. */
  mixedFinalPairs?: MixedFinalPairs;
  /** Players per group in the 20-player format; absent means 4. */
  groupSize?: GroupSize;
  /** How the qualifiers become pairs: the 12 of the 20-player format, or the 16 of an open knockout; absent means crossed. */
  finalsPairing?: FinalsPairing;
  sharedTournamentId?: string;
  sharedStatus?: SharedTournamentStatus;
  groupFormat?: GroupFormat;
  groups?: TournamentGroup[];
  fixedPairs?: [string, string][];
  finals?: FinalStage | null;
  tieBreakDraws?: TieBreakDraw[];
}

export interface SharedTournamentSnapshot {
  id: string;
  status: SharedTournamentStatus;
  capacity: TournamentSize;
  state: TournamentState;
  inviteToken?: string;
  inviteExpiresAt: string;
  expiresAt: string | null;
  canJoin?: boolean;
}

export interface LocalLiveTournamentSnapshot {
  id: string;
  status: 'active' | 'completed' | 'archived';
  state: TournamentState;
}

export interface PlayerStanding {
  playerId: string;
  name: string;
  setsWon: number;
  gamesFor: number;
  gamesAgainst: number;
  gameBalance: number;
  rests: number;
  matchesPlayed: number;
}
