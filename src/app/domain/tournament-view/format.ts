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

/** The open Super 16: 8 matches each, every one with a different partner (8 of the 15 possible), finals as any open Super. */
export function isOpenSuper16(state: TournamentState): boolean {
  return !isGroupTournament(state) && !isMixedDoubles(state) && state.size === 16;
}

/** The short tables, drawn by cycles of partners (`single-rotation-schedule.ts`): the single rotations and the open Super 16. */
export function usesShortTable(state: TournamentState): boolean {
  return usesSingleRotation(state) || isOpenSuper16(state);
}

/** The mixed Super 12: new ones get the short table, older ones may still carry the full one (no `mixedRotation`). */
export function isMixedSuper12(state: TournamentState): boolean {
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

/**
 * The organizer picks the finals when the rounds end: direct, or quarterfinals, semifinals and final. Only with 16
 * athletes or more (8 pairs), never for Grupos 20 (its own bracket) or fixed pairs, and for mixed only when the finals
 * pairs are a man and a woman (an older mixed tournament keeps the overall top 8).
 */
export function offersFinalsFormatChoice(state: TournamentState): boolean {
  return (
    state.size >= 16 &&
    !usesGroupQualification(state) &&
    !fixedPairsMode(state) &&
    (!isMixedDoubles(state) || usesMixedFinals(state))
  );
}

/**
 * Quarterfinals, semifinals and final: the organizer's choice where it exists, otherwise the Super 24 mixed early
 * finals, where a missing format means knockout (the rule from before the choice existed).
 */
export function usesKnockoutFinals(state: TournamentState): boolean {
  if (state.finalsFormat && offersFinalsFormatChoice(state)) return state.finalsFormat === 'knockout';
  return (
    isEarlyFinalsOptionAvailable(state) &&
    !!state.earlyFinalsEnabled &&
    (state.mixedFinalFormat ?? 'knockout') === 'knockout'
  );
}

/** Semifinals and final (4 pairs), the organizer's choice where it exists; the finalists stay 8, 4 per gender in mixed. */
export function usesSemifinalFinals(state: TournamentState): boolean {
  return offersFinalsFormatChoice(state) && state.finalsFormat === 'semis';
}

/** Semifinals and final of an open tournament: the best 8 become 4 pairs (`pairQualifiers`). */
export function usesOpenSemifinals(state: TournamentState): boolean {
  return usesSemifinalFinals(state) && !usesMixedFinals(state);
}

/** The 8 + 8 knockout: the best 8 men with the best 8 women. */
export function usesMixedFinalBracket(state: TournamentState): boolean {
  return usesMixedFinals(state) && usesKnockoutFinals(state);
}

/** The open knockout: the overall top 16 become 8 pairs (`pairQualifiers`). */
export function usesOpenKnockout(state: TournamentState): boolean {
  return !usesMixedFinals(state) && usesKnockoutFinals(state);
}

/** The places of the overall ranking that reach the finals (when they are not per gender or of pairs). */
export function finalistPlaces(state: TournamentState): number {
  return usesOpenKnockout(state) ? 16 : 8;
}

/** The 20-player groups and the open knockout let the organizer choose how the qualifiers become pairs. */
export function offersFinalsPairing(state: TournamentState): boolean {
  return usesGroupQualification(state) || (offersFinalsFormatChoice(state) && !isMixedDoubles(state));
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
