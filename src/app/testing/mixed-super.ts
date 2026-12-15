import type { Match, Player, TournamentState } from '../core/models';
import { match, round, tournamentState } from './tournament-state';

const times = <T>(count: number, value: T): T[] => Array.from({ length: count }, () => value);

/** A mixed Super 12 with the short table (6 men m1..m6, 6 women f1..f6); `scores` is the first round's three scores. */
export function mixedSuper12(
  scores: [number, number][],
  draws: TournamentState['tieBreakDraws'] = [],
): TournamentState {
  const players: Player[] = [
    ...times(6, 0).map((_, index) => ({ id: `m${index + 1}`, name: `Homem ${index + 1}`, gender: 'male' as const })),
    ...times(6, 0).map((_, index) => ({ id: `f${index + 1}`, name: `Mulher ${index + 1}`, gender: 'female' as const })),
  ];
  const teams: [[string, string], [string, string]][] = [
    [
      ['m1', 'f1'],
      ['m2', 'f2'],
    ],
    [
      ['m3', 'f3'],
      ['m4', 'f4'],
    ],
    [
      ['m5', 'f5'],
      ['m6', 'f6'],
    ],
  ];
  const matches: Match[] = teams.map(([a, b], index) =>
    match(`r1m${index + 1}`, a, b, scores[index]?.[0] ?? null, scores[index]?.[1] ?? null, { court: index + 1 }),
  );
  return tournamentState({
    size: 12,
    courts: 3,
    doublesFormat: 'mixed',
    mixedRotation: 'single',
    players,
    rounds: [round(1, matches)],
    tieBreakDraws: draws,
  });
}
