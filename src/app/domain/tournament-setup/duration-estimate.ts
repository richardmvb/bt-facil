import type { TournamentState } from '../../core/models';
import { usesSingleRotation } from '../tournament-view/format';
import { requiredRounds } from './setup-rules';

/** A match to one set of 6 games takes 20 to 30 minutes; the estimate is a range, measured in the field. */
export const MINUTES_PER_ROUND = { min: 20, max: 30 } as const;

export interface DurationEstimate {
  /** Minutes of the whole tournament, the round of the finals included. */
  minMinutes: number;
  maxMinutes: number;
}

/**
 * How long the tournament takes: the rounds of the table plus one round for the finals (title and third place are
 * played together), each lasting 20 to 30 minutes. Only the single rotations have it: their finals are always that one
 * round, while the other formats have knockout stages and group phases that this sum would get wrong. Nothing is
 * stored; it follows the courts and the size the person chooses.
 */
export function estimatedDuration(state: TournamentState): DurationEstimate | null {
  if (!usesSingleRotation(state)) return null;
  const rounds = requiredRounds(state) + 1;
  return { minMinutes: rounds * MINUTES_PER_ROUND.min, maxMinutes: rounds * MINUTES_PER_ROUND.max };
}

/** 140 is "2h20" and 180 is "3h". */
export function formatHours(minutes: number): string {
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)}h${rest ? String(rest).padStart(2, '0') : ''}`;
}
