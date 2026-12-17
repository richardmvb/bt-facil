import type { TournamentMode } from '../../core/models';

/** A suggested name as data, not text: the screen translates it ("Super de quinta", "Super 17/12"). */
export type NameSuggestion =
  | { kind: 'weekday'; mode: TournamentMode; weekday: number }
  | { kind: 'date'; mode: TournamentMode; day: number; month: number };

/** The two names the name screen offers for a tournament of `mode` played on `date` (weekday 0 is Sunday, month 1 is January). The date one is also the default when the name is skipped. */
export function nameSuggestions(mode: TournamentMode, date: Date): [NameSuggestion, NameSuggestion] {
  return [
    { kind: 'weekday', mode, weekday: date.getDay() },
    { kind: 'date', mode, day: date.getDate(), month: date.getMonth() + 1 },
  ];
}
