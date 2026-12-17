import type { GroupFormat, GroupSize, TournamentMode, TournamentSize, TournamentState } from '../../core/models';
import { groupSizeOf, isGroupTournament, usesGroupQualification, usesShortTable } from '../tournament-view/format';
import { type DurationEstimate, estimatedDuration } from './duration-estimate';
import {
  availableCourts,
  availableSizes,
  hasSchedule,
  requiredRounds,
  withCourts,
  withGroupFormat,
  withGroupSize,
  withSize,
  withTournamentMode,
} from './setup-rules';

/**
 * One table the organizer can play for the tournament's doubles type and size, with the numbers an athlete feels. It is
 * a description, not a state: `withTableOption` turns it into the choices the classic screen makes one control at a time.
 */
export interface TableOption {
  /** Stable for the same table, so a screen can key on it. */
  id: string;
  mode: TournamentMode;
  groupFormat: GroupFormat;
  courts: number;
  /** Only the 20-athlete groups: 4 groups of 5 or 5 of 4. */
  groupSize?: GroupSize;
  /** The courts the person can still pick inside this option: more than one only for the 20-athlete groups. */
  courtChoices: number[];
  rounds: number;
  /** Per athlete, or per pair in fixed pairs. */
  matchesPerAthlete: number;
  /** Athletes without a match in a round (a Super with more athletes than the courts hold). */
  resting: number;
  /** The groups are followed by finals; a Super's finals are part of its own count. */
  withFinals: boolean;
  perPair: boolean;
  /** Only the tables whose finals are one round (see `estimatedDuration`). */
  estimate: DurationEstimate | null;
}

interface Spec {
  mode: TournamentMode;
  groupFormat: GroupFormat;
  courts?: number;
  groupSize?: GroupSize;
}

/** The state a table gives: the same rules, in the same order, as choosing mode, format, size and courts by hand. */
function build(state: TournamentState, spec: Spec): TournamentState | null {
  let next = withTournamentMode(state, spec.mode);
  if (spec.mode === 'groups') next = withGroupFormat(next, spec.groupFormat);
  next = withSize(next, state.size);
  if (next.size !== state.size) return null;
  if (spec.groupSize && usesGroupQualification(next) && (spec.groupSize === 5 || next.groupSize === 5)) {
    next = withGroupSize(next, spec.groupSize);
  }
  if (spec.courts !== undefined) {
    next = withCourts(next, spec.courts);
    if (next.courts !== spec.courts) return null;
  }
  return next;
}

function describe(built: TournamentState, spec: Spec): TableOption {
  const groups = isGroupTournament(built);
  const fixed = groups && built.groupFormat === 'fixed';
  const rounds = requiredRounds(built);
  const playing = Math.min(built.courts * 4, built.size);
  let matchesPerAthlete: number;
  if (usesShortTable(built)) matchesPerAthlete = built.size / 2;
  else if (fixed) matchesPerAthlete = rounds;
  else if (groups) matchesPerAthlete = (rounds * 4) / groupSizeOf(built);
  else matchesPerAthlete = (rounds * playing) / built.size;
  const groupSize = usesGroupQualification(built) ? groupSizeOf(built) : undefined;
  return {
    id: [spec.mode, spec.groupFormat, groupSize ?? '', groups ? '' : built.courts].join('-'),
    mode: spec.mode,
    groupFormat: spec.groupFormat,
    courts: built.courts,
    ...(groupSize ? { groupSize } : {}),
    courtChoices: groupSize ? [...availableCourts(built)] : [built.courts],
    rounds,
    matchesPerAthlete,
    resting: groups ? 0 : built.size - playing,
    withFinals: groups,
    perPair: fixed,
    estimate: estimatedDuration(built),
  };
}

const FORMATS: readonly Pick<Spec, 'mode' | 'groupFormat'>[] = [
  { mode: 'super', groupFormat: 'rotating' },
  { mode: 'groups', groupFormat: 'rotating' },
  { mode: 'groups', groupFormat: 'fixed' },
];

/**
 * The sizes the size chips show: every size some table has for the doubles type (16 only a Super, 20 only open
 * groups). With `mode`, only the sizes of that mode, for a screen that has already chosen Super or Grupos.
 */
export function tableSizes(state: TournamentState, mode?: TournamentMode): TournamentSize[] {
  const all = FORMATS.filter((format) => !mode || format.mode === mode).flatMap((format) =>
    availableSizes({ ...state, tournamentMode: format.mode, groupFormat: format.groupFormat }),
  );
  return [...new Set(all)].sort((a, b) => a - b);
}

/**
 * Chooses the size from the chips. The classic rule refuses a size the current mode does not have (20 only exists in
 * groups, 16 only in a Super), so this keeps the current mode when it has the size and otherwise moves to the first
 * one that does, through the same rules as the mode and format controls. Unchanged when no table has the size.
 * With `mode` it never leaves that mode: a size the mode does not have is refused.
 */
export function withTableSize(state: TournamentState, size: number, mode?: TournamentMode): TournamentState {
  if (hasSchedule(state) || !(tableSizes(state, mode) as number[]).includes(size)) return state;
  const current = { mode: mode ?? state.tournamentMode ?? 'super', groupFormat: state.groupFormat ?? 'rotating' };
  for (const format of [current, ...FORMATS.filter((candidate) => !mode || candidate.mode === mode)]) {
    let next = withTournamentMode(state, format.mode);
    if (format.mode === 'groups') next = withGroupFormat(next, format.groupFormat);
    next = withSize(next, size);
    if (next.size === size) return next;
  }
  return state;
}

/**
 * Every table that exists for the tournament's doubles type and size, in the order the screen lists them: each Super
 * (the default courts first), then the groups, then the fixed pairs. Built through the setup rules and dropping what they
 * refuse, so every option is valid by construction. Empty once the rounds are drawn.
 */
export function tableOptions(state: TournamentState): TableOption[] {
  if (hasSchedule(state)) return [];
  const specs: Spec[] = [];
  const superBase = build(state, { mode: 'super', groupFormat: 'rotating' });
  if (superBase) {
    for (const courts of availableCourts(superBase)) specs.push({ mode: 'super', groupFormat: 'rotating', courts });
  }
  for (const groupFormat of ['rotating', 'fixed'] as const) {
    const base = build(state, { mode: 'groups', groupFormat });
    if (!base) continue;
    if (usesGroupQualification(base))
      for (const groupSize of [4, 5] as const) specs.push({ mode: 'groups', groupFormat, groupSize });
    else specs.push({ mode: 'groups', groupFormat });
  }
  return specs.flatMap((spec) => {
    const built = build(state, spec);
    return built ? [describe(built, spec)] : [];
  });
}

/** Chooses a table: the tournament the classic controls would give. A tournament with rounds, or a table that does not exist for it, is returned as it was. */
export function withTableOption(state: TournamentState, option: TableOption): TournamentState {
  if (hasSchedule(state)) return state;
  const spec: Spec = { mode: option.mode, groupFormat: option.groupFormat, groupSize: option.groupSize };
  return build(state, { ...spec, courts: option.groupSize ? undefined : option.courts }) ?? state;
}

/** The table the tournament is on now, so the screen can mark it; undefined when none of the options matches. */
export function selectedTableOption(state: TournamentState, options: TableOption[]): TableOption | undefined {
  const mode = state.tournamentMode ?? 'super';
  const groupFormat = state.groupFormat ?? 'rotating';
  return options.find((option) => {
    if (option.mode !== mode) return false;
    if (mode === 'super') return option.courts === state.courts;
    if (option.groupFormat !== groupFormat) return false;
    return option.groupSize ? option.groupSize === groupSizeOf(state) : true;
  });
}

/**
 * The time estimate holds for games up to 6, and the app's default is 4. On the cards screen, arriving at a table that has
 * an estimate sets 6 games, and leaving it puts the default back when it is still 6. Shortcut: a person who chose 6 on
 * purpose there is put back to 4 as well; keep a flag on the tournament if that turns out to bother people.
 */
export function withTableGames(previous: TournamentState, next: TournamentState): TournamentState {
  const was = usesShortTable(previous);
  const is = usesShortTable(next);
  if (is && !was) return { ...next, gamesToWin: 6 };
  if (!is && was && next.gamesToWin === 6) return { ...next, gamesToWin: 4 };
  return next;
}
