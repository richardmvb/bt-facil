import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The stored shape the organizer pages read: only the fields these helpers touch. */
export type Stored = {
  rounds: { matches: Record<string, unknown>[] }[];
  players: { id: string }[];
  finals?: unknown;
  finishedAt?: string;
};

/** tests/fixtures/persisted/tournament/v1.json: a Super 8 with 7 rounds and one match played. */
export const fixture = (): Stored =>
  JSON.parse(
    readFileSync(join(__dirname, '..', '..', 'tests', 'fixtures', 'persisted', 'tournament', 'v1.json'), 'utf8'),
  ) as Stored;

/** Every match of the schedule played: the winner has 4 games, the loser 0 to 3. */
export function played(): Stored {
  const state = fixture();
  let index = 0;
  for (const round of state.rounds)
    for (const match of round.matches) Object.assign(match, { scoreA: 4, scoreB: index++ % 4 });
  return state;
}

function finalMatch(kind: string, court: number, a: string[], b: string[], extra: object = {}) {
  return {
    id: `final-${kind}`,
    court,
    teamA: a,
    teamB: b,
    scoreA: null,
    scoreB: null,
    phase: 'final',
    finalKind: kind,
    tieBreakA: null,
    tieBreakB: null,
    ...extra,
  };
}

/** The group stage played and the finals generated; `scores` fills the championship and the third-place match. */
export function withFinals(scores?: { champion: [number, number]; third: [number, number] }): Stored {
  const state = played();
  const p = state.players.map((player) => player.id);
  const champion = finalMatch('championship', 1, [p[0], p[2]], [p[1], p[3]]);
  const third = finalMatch('third-place', 2, [p[4], p[6]], [p[5], p[7]]);
  if (scores) {
    Object.assign(champion, { scoreA: scores.champion[0], scoreB: scores.champion[1] });
    Object.assign(third, { scoreA: scores.third[0], scoreB: scores.third[1] });
  }
  state.finals = {
    matches: [champion, third],
    complete: !!scores,
    podiumPlayerIds: scores ? [p[0], p[2], p[1], p[3], p[4], p[6], p[5], p[7]] : [],
  };
  return state;
}
