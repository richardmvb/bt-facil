import type { TournamentState } from '../../core/models';
import { spotlightRound } from './rounds';
import { isScored, type FinalWinnerSide } from './scoring';

export type TvScene = 'waiting' | 'live' | 'ranking' | 'break' | 'finalLive' | 'podium';

/** Configuration for TV mode scene rotation. */
export interface TvSceneConfig {
  /** Duration in seconds to show the live scene. Default: 20. */
  liveSceneDurationSec: number;
  /** Duration in seconds to show the ranking scene. Default: 10. */
  rankingSceneDurationSec: number;
  /** Duration in seconds to show each ranking page (when paginating). Default: 8. */
  rankingPageDurationSec: number;
  /** Number of athletes per ranking page. Default: 8. */
  athletesPerRankingPage: number;
}

export const DEFAULT_TV_CONFIG: TvSceneConfig = {
  liveSceneDurationSec: 20,
  rankingSceneDurationSec: 10,
  rankingPageDurationSec: 8,
  athletesPerRankingPage: 8,
};

export interface TvSceneInput {
  state: TournamentState;
  winnerSide: FinalWinnerSide;
  /** Incrementing counter (tick) driven by an interval. Used to rotate between scenes. */
  rotationTick: number;
  /** How many rows the ranking scene lists (pairs are one row each); the players when omitted. */
  rankingCount?: number;
  config?: Partial<TvSceneConfig>;
}

/**
 * Selects the current TV scene based on tournament state and rotation tick.
 *
 * Rules (in order):
 * 1. No `startedAt` → `waiting`
 * 2. `finishedAt` present → `podium`
 * 3. Finals with live points (and no winner yet) → `finalLive` (has priority over rotation)
 * 4. All matches of current round completed and next round not started → `break`
 * 5. Otherwise, alternate between `live` and `ranking` based on rotation tick. Ranking remains up long enough to show
 * every page for `rankingPageDurationSec`.
 *
 * @example
 * selectTvScene({ state: tournament, rotationTick: 0 }) // 'live' or 'waiting'
 * selectTvScene({ state: tournament, rotationTick: 50 }) // may rotate to 'ranking'
 */
export function selectTvScene(input: TvSceneInput): TvScene {
  const config = { ...DEFAULT_TV_CONFIG, ...input.config };
  const { state, rotationTick } = input;

  // 1. Tournament not started
  if (!state.startedAt) {
    return 'waiting';
  }

  // 2. Tournament finished
  if (state.finishedAt) {
    return 'podium';
  }

  // 3. Finals with live points (and no winner) → highest priority
  if (shouldShowFinalLive(state, input.winnerSide)) {
    return 'finalLive';
  }

  // 4. Break (all matches done, next not started)
  if (shouldShowBreak(state)) {
    return 'break';
  }

  // 5. Rotation between live and ranking
  const rankingDuration = rankingDurationSeconds(input.rankingCount ?? state.players.length, config);
  const cycleLength = config.liveSceneDurationSec + rankingDuration;
  const posInCycle = rotationTick % cycleLength;
  if (posInCycle < config.liveSceneDurationSec) {
    return 'live';
  } else {
    return 'ranking';
  }
}

/**
 * Returns the current page index for the ranking scene when paginating.
 * Each page shows `athletesPerRankingPage` athletes and lasts `rankingPageDurationSec` seconds.
 */
export function rankingPageIndex(rotationTick: number, config?: Partial<TvSceneConfig>, rowCount = 0): number {
  const merged = { ...DEFAULT_TV_CONFIG, ...config };
  const rankingDuration = rankingDurationSeconds(rowCount, merged);
  const cycleLength = merged.liveSceneDurationSec + rankingDuration;
  const posInCycle = rotationTick % cycleLength;
  if (posInCycle < merged.liveSceneDurationSec) {
    return 0; // Not in ranking scene yet
  }
  const posInRanking = posInCycle - merged.liveSceneDurationSec;
  return Math.floor(posInRanking / merged.rankingPageDurationSec);
}

function rankingDurationSeconds(rowCount: number, config: TvSceneConfig): number {
  const pageCount = Math.max(1, Math.ceil(rowCount / config.athletesPerRankingPage));
  return Math.max(config.rankingSceneDurationSec, pageCount * config.rankingPageDurationSec);
}

function shouldShowFinalLive(state: TournamentState, winnerSide: FinalWinnerSide): boolean {
  if (!state.finals || !state.finals.matches.length) {
    return false;
  }

  const championship = state.finals.matches.find((m) => m.finalKind === 'championship');
  if (!championship) {
    return false;
  }

  // The domain delegates final scoring because live points use the padel score engine.
  const hasLivePoints = championship.livePoints && championship.livePoints.length > 0;
  const hasWinner = winnerSide(championship) !== null;

  return !!hasLivePoints && !hasWinner;
}

function shouldShowBreak(state: TournamentState): boolean {
  if (!state.startedAt || state.finishedAt) {
    return false;
  }

  if (state.rounds.length < 2) {
    return false;
  }

  // Find the current (spotlight) round - first round with pending matches
  const current = spotlightRound(state.rounds);
  if (!current) {
    // No pending round means tournament is finished
    return false;
  }

  const currentIndex = current.number - 1; // round.number is 1-indexed, array is 0-indexed
  if (currentIndex === 0) {
    // We're in the first round, can't be a break
    return false;
  }

  // All matches of the current (spotlight) round are pending?
  const allCurrentPending = current.matches.every((m) => !isScored(m));
  if (!allCurrentPending) {
    // Current round has some matches scored, not a break yet
    return false;
  }

  // All matches of the previous round are complete?
  const prevRound = state.rounds[currentIndex - 1];
  if (!prevRound) {
    return false;
  }

  const allPrevComplete = prevRound.matches.every((m) => isScored(m));
  return allPrevComplete;
}
