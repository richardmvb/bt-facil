import type { FinalsFormat, PlayerStanding, TournamentState } from '../../core/models';
import { isEarlyFinalsOptionAvailable, offersFinalsFormatChoice } from '../tournament-view/format';
import { isScored } from '../tournament-view/scoring';

/** Early finals: everybody has played the same number of matches, so the rounds that are left can be skipped. */
export function earlyFinalsReady(state: TournamentState, standings: readonly PlayerStanding[]): boolean {
  if (!state.earlyFinalsEnabled || !isEarlyFinalsOptionAvailable(state)) return false;
  const matchCounts = standings.map((row) => row.matchesPlayed);
  return matchCounts.length > 0 && matchCounts[0] > 0 && matchCounts.every((count) => count === matchCounts[0]);
}

/**
 * Early finish (Supers drawn with more than 10 rounds): matches are still unplayed, everybody has played the same
 * number of them, and that number is at least half of what each athlete was planned to play.
 */
export function earlyFinishReady(state: TournamentState, standings: readonly PlayerStanding[]): boolean {
  if (!state.earlyFinish || !state.players.length || standings.length !== state.players.length) return false;
  if (state.rounds.every((round) => round.matches.every((match) => isScored(match)))) return false;
  const planned = (state.rounds.reduce((sum, round) => sum + round.matches.length, 0) * 4) / state.players.length;
  const played = standings[0].matchesPlayed;
  return played > 0 && played * 2 >= planned && standings.every((row) => row.matchesPlayed === played);
}

/** Matches are left unplayed and the finals can be generated all the same: the rounds that remain are not played. */
export function leavesRoundsUnplayed(state: TournamentState): boolean {
  return state.rounds.some((round) => round.matches.some((match) => !isScored(match)));
}

/** The schedule is over (or the early rule holds), there are players and no finals yet: whoever looks. */
function finalsReachable(state: TournamentState, early: () => boolean): boolean {
  const scheduleComplete = state.rounds.every((round) => round.matches.every((match) => isScored(match)));
  return state.rounds.length > 0 && !state.finals && state.players.length >= 8 && (scheduleComplete || early());
}

/** The finals can be generated: the person may edit, the schedule is over (or the early rule holds) and none exist. */
export function canGenerateFinals(
  state: TournamentState,
  standings: readonly PlayerStanding[],
  canEdit: boolean,
): boolean {
  return (
    canEdit && finalsReachable(state, () => earlyFinalsReady(state, standings) || earlyFinishReady(state, standings))
  );
}

/**
 * What the Finais menu item shows: `locked` until the finals could be generated, `ready` while they could and none
 * exist, `open` once they exist. It does not ask who may edit, so a viewer can still open finals that exist. The
 * standings come as a function because only the early rule needs them.
 */
export type FinalsPageStatus = 'locked' | 'ready' | 'open';

export function finalsPageStatus(state: TournamentState, standings: () => readonly PlayerStanding[]): FinalsPageStatus {
  if (state.finals) return 'open';
  return finalsReachable(state, () => {
    const rows = standings();
    return earlyFinalsReady(state, rows) || earlyFinishReady(state, rows);
  })
    ? 'ready'
    : 'locked';
}

/** The organizer's finals, picked when the rounds end; refused once the finals exist or where there is no choice. */
export function withFinalsFormat(state: TournamentState, format: FinalsFormat): TournamentState {
  return state.finals || !offersFinalsFormatChoice(state) ? state : { ...state, finalsFormat: format };
}

/** The finals can be thrown away to choose another format: they exist, no final has a score yet, nothing is finished. */
export function canDiscardFinals(state: TournamentState): boolean {
  return (
    offersFinalsFormatChoice(state) &&
    !!state.finals &&
    !state.finishedAt &&
    state.finals.matches.every((match) => match.scoreA === null && match.scoreB === null && !match.livePoints?.length)
  );
}

/** The finals removed, back to the choice of format; unchanged when `canDiscardFinals` does not hold. */
export function withoutFinals(state: TournamentState): TournamentState {
  return canDiscardFinals(state) ? { ...state, finals: null } : state;
}

/** The tournament is over; nothing can be edited from now on. */
export function withFinishedAt(state: TournamentState, finishedAt: string): TournamentState {
  return { ...state, finishedAt };
}
