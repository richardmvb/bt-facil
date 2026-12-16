import type { Match, Round, TournamentState } from '../../core/models';
import { isScored } from './scoring';

/**
 * The rounds were cut short: the finals of an early finish exist, so the rest of the rounds is locked. A match with no
 * score is then cancelled, not "to be played" (`isCancelledMatch`).
 */
export function roundsCutShort(state: TournamentState): boolean {
  return !!state.earlyFinish && !!state.finals;
}

/** A match of the rounds that will not be played because the rounds were cut short. */
export function isCancelledMatch(state: TournamentState, match: Match): boolean {
  return roundsCutShort(state) && !isScored(match);
}

/**
 * The rounds a viewer sees. When early mixed finals ended the group stage, the matches that were never played are
 * hidden, along with rounds left empty.
 */
export function viewerRounds(state: TournamentState): Round[] {
  if (!state.finishedAt || !state.earlyFinalsEnabled) return state.rounds;
  return state.rounds
    .map((round) => ({ ...round, matches: round.matches.filter((match) => isScored(match)) }))
    .filter((round) => round.matches.length > 0);
}

/** The round on court: the first one with a pending match. Null once every round is played. */
export function spotlightRound(rounds: Round[]): Round | null {
  return rounds.find((round) => round.matches.some((match) => !isScored(match))) ?? null;
}

/** Every round except the one on court. */
export function historyRounds(rounds: Round[], spotlight: Round | null): Round[] {
  return rounds.filter((round) => round !== spotlight);
}
