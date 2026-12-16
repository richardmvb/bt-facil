import type { MixedFinalFormat, PlayerStanding, TournamentState } from '../../core/models';
import { isEarlyFinalsOptionAvailable, offersFinalsFormatChoice } from '../tournament-view/format';
import { isScored } from '../tournament-view/scoring';

/** Early finals: everybody has played the same number of matches, so the rounds that are left can be skipped. */
export function earlyFinalsReady(state: TournamentState, standings: readonly PlayerStanding[]): boolean {
  if (!state.earlyFinalsEnabled || !isEarlyFinalsOptionAvailable(state)) return false;
  const matchCounts = standings.map((row) => row.matchesPlayed);
  return matchCounts.length > 0 && matchCounts[0] > 0 && matchCounts.every((count) => count === matchCounts[0]);
}

/** The finals can be generated: the person may edit, the schedule is over (or the early rule holds) and none exist. */
export function canGenerateFinals(
  state: TournamentState,
  standings: readonly PlayerStanding[],
  canEdit: boolean,
): boolean {
  const scheduleComplete = state.rounds.every((round) => round.matches.every((match) => isScored(match)));
  return (
    canEdit &&
    state.rounds.length > 0 &&
    !state.finals &&
    state.players.length >= 8 &&
    (scheduleComplete || earlyFinalsReady(state, standings))
  );
}

/** The organizer's finals, picked when the rounds end; refused once the finals exist or where there is no choice. */
export function withFinalsFormat(state: TournamentState, format: MixedFinalFormat): TournamentState {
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
