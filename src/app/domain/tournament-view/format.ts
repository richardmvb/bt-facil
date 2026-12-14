import type { GroupSize, MixedRotation, TournamentState } from '../../core/models';

export function isGroupTournament(state: TournamentState): boolean {
  return state.tournamentMode === 'groups';
}

export function isMixedDoubles(state: TournamentState): boolean {
  return state.doublesFormat === 'mixed';
}

/** Groups with pairs fixed for the whole tournament (the other group format rotates partners). */
export function fixedPairsMode(state: TournamentState): boolean {
  return isGroupTournament(state) && state.groupFormat === 'fixed';
}

/**
 * The mixed Super 16, and the mixed Super 12 when the short table is chosen: every athlete plays once with each person
 * of the other gender, and the finals take the 4 best of each gender. False for every tournament made before this
 * format existed, so every rule that checks it leaves them as they were.
 */
export function usesSingleRotation(state: TournamentState): boolean {
  return (
    !isGroupTournament(state) &&
    isMixedDoubles(state) &&
    (state.size === 16 || (state.size === 12 && state.mixedRotation === 'single'))
  );
}

/** Only the mixed Super 12 lets the person pick between the full table and the short one (the Super 16 has one). */
export function offersMixedRotationChoice(state: TournamentState): boolean {
  return !isGroupTournament(state) && isMixedDoubles(state) && state.size === 12;
}

/** What analytics learns about the table of the mixed Super 12 and 16; nothing for every other format. */
export function mixedRotationProperties(state: TournamentState): { mixed_rotation?: MixedRotation } {
  return usesSingleRotation(state) ? { mixed_rotation: 'single' } : {};
}

/** What analytics learns about the finals pairs of a mixed Super or group tournament (an enum only); nothing for every other format. */
export function mixedFinalPairsProperties(state: TournamentState): { mixed_finals?: 'per_gender' } {
  return usesPerGenderFinalPairs(state) ? { mixed_finals: 'per_gender' } : {};
}

/** Early mixed finals exist only for the Super 24 mixed on 3 courts. */
export function isEarlyFinalsOptionAvailable(state: TournamentState): boolean {
  return !isGroupTournament(state) && state.size === 24 && isMixedDoubles(state) && state.courts === 3;
}

/** The mixed formats whose partners rotate: every mixed Super and the mixed rotating groups (fixed pairs stay out). */
export function offersMixedFinalPairs(state: TournamentState): boolean {
  return isMixedDoubles(state) && !fixedPairsMode(state);
}

/**
 * Finals pairs of one man and one woman: the mixed Super or mixed rotating groups drawn after this rule existed
 * (`mixedFinalPairs`). One drawn before keeps the overall top 8, whose pairs can be two men.
 */
export function usesPerGenderFinalPairs(state: TournamentState): boolean {
  return offersMixedFinalPairs(state) && state.mixedFinalPairs === 'perGender';
}

/**
 * Finals per gender: the Super 24 mixed with early finals on, every single rotation and every mixed tournament with
 * per-gender pairs (always the 4 + 4 final unless the 8 + 8 knockout of the Super 24 is on).
 */
export function usesMixedFinals(state: TournamentState): boolean {
  return (
    (isEarlyFinalsOptionAvailable(state) && !!state.earlyFinalsEnabled) ||
    usesSingleRotation(state) ||
    usesPerGenderFinalPairs(state)
  );
}

/** The 8 + 8 knockout exists only for the Super 24; a missing format means knockout there, so keep the rule apart. */
export function usesMixedFinalBracket(state: TournamentState): boolean {
  return (
    isEarlyFinalsOptionAvailable(state) &&
    !!state.earlyFinalsEnabled &&
    (state.mixedFinalFormat ?? 'knockout') === 'knockout'
  );
}

/** How many players of each gender reach the mixed finals. */
export function mixedFinalistCount(state: TournamentState): number {
  return usesMixedFinalBracket(state) ? 8 : 4;
}

/**
 * The pairs a fixed-pairs tournament starts with: in registration order, or man and woman by position in mixed
 * doubles. Empty until the roster is full (and, in mixed doubles, balanced).
 */
export function defaultFixedPairs(state: TournamentState): [string, string][] {
  if (!fixedPairsMode(state) || state.players.length !== state.size) return [];
  if (isMixedDoubles(state)) {
    const men = state.players.filter((player) => player.gender === 'male');
    const women = state.players.filter((player) => player.gender === 'female');
    if (men.length !== state.size / 2 || women.length !== state.size / 2) return [];
    return Array.from({ length: state.size / 2 }, (_, index) => [men[index]?.id ?? '', women[index]?.id ?? '']);
  }
  return Array.from({ length: state.size / 2 }, (_, index) => [
    state.players[index * 2].id,
    state.players[index * 2 + 1].id,
  ]);
}

/** The 20-player rotating open groups: group standings, best third places and a bracket with byes. */
export function usesGroupQualification(state: TournamentState): boolean {
  return isGroupTournament(state) && !fixedPairsMode(state) && !isMixedDoubles(state) && state.size === 20;
}

/**
 * The ranking board (the groups as cards and one list with a cut line) is how every group tournament is ranked: the
 * finals take the first places of one list of athletes, whatever the groups, so the list is what matters. In fixed
 * pairs the groups hold pairs, and the list is still of athletes (the finals take the best 8 athletes).
 */
export function usesRankingBoard(state: TournamentState): boolean {
  return isGroupTournament(state);
}

/** Players per group: 5 only in the 20-player format when chosen, 4 everywhere else. */
export function groupSizeOf(state: TournamentState): GroupSize {
  return usesGroupQualification(state) && state.groupSize === 5 ? 5 : 4;
}

/**
 * The 20-player format with fewer courts than group matches per round: the matches are all drawn, but a round does
 * not fit the courts, so people wait and the organizer plays them in any order. Court numbers mean nothing then.
 */
export function usesCourtQueue(state: TournamentState): boolean {
  return usesGroupQualification(state) && state.courts < 20 / groupSizeOf(state);
}

/** What analytics learns about the 20-player format (enums and counts only); nothing for the other formats. */
export function groupFormatProperties(state: TournamentState): { group_size?: number; finals_pairing?: string } {
  return usesGroupQualification(state)
    ? { group_size: groupSizeOf(state), finals_pairing: state.finalsPairing ?? 'crossed' }
    : {};
}
