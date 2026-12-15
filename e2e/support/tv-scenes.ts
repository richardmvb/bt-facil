import type { TournamentState } from '../../src/app/core/models';
import { tournamentFixture } from './supabase-mock';

/** The scenes the TV display shows, in the order the baselines list them; `panel` is the single screen mode and `menu` the round with the TV menu open over it. `live-highlights` is round 4 with three closed rounds, so the strip shows a streak, the biggest score and a climb (the second one with 6 courts). */
export const TV_SCENES = [
  'waiting',
  'live',
  'roundResults',
  'break',
  'ranking',
  'bracket',
  'finalIntro',
  'finalLive',
  'finalLive-match-point',
  'champions',
  'podium',
  'panel',
  'menu',
  'live-highlights',
  'live-highlights-6-courts',
  'ranking-super-mixed-12',
  'ranking-super-open-12',
  'ranking-super-24',
  'ranking-super-mixed-24',
] as const;
export type TvSceneName = (typeof TV_SCENES)[number];

/**
 * Seconds of the TV clock to run after the start button, and the scene that is on then. The fixture's first round
 * has a pending match, so the cycle is the round for 20 s and the ranking for 10 s; the closed round of
 * `roundResults` is held for 30 s before the break and the ranking take turns.
 */
export const TV_CLOCK: Record<TvSceneName, { run: number; shows: string }> = {
  waiting: { run: 0, shows: 'waiting' },
  live: { run: 0, shows: 'live' },
  roundResults: { run: 0, shows: 'roundResults' },
  break: { run: 31, shows: 'break' },
  ranking: { run: 21, shows: 'ranking' },
  // The final is known and unscored, so the finals open with the introduction and the bracket follows it.
  bracket: { run: 20, shows: 'bracket' },
  finalIntro: { run: 0, shows: 'finalIntro' },
  finalLive: { run: 0, shows: 'finalLive' },
  'finalLive-match-point': { run: 0, shows: 'finalLive' },
  // The page sees the final end on a poll (`tvSceneEnds`), so the champions come before the podium.
  champions: { run: 8, shows: 'champions' },
  podium: { run: 0, shows: 'podium' },
  panel: { run: 0, shows: 'panel' },
  menu: { run: 0, shows: 'live' },
  'live-highlights': { run: 0, shows: 'live' },
  'live-highlights-6-courts': { run: 0, shows: 'live' },
  'ranking-super-mixed-12': { run: 25, shows: 'ranking' },
  'ranking-super-open-12': { run: 25, shows: 'ranking' },
  'ranking-super-24': { run: 25, shows: 'ranking' },
  'ranking-super-mixed-24': { run: 25, shows: 'ranking' },
};

/** The scene on screen right after the page loads, before the clock runs. */
export function initialTvScene(scene: TvSceneName): string {
  return scene === 'break'
    ? 'roundResults'
    : scene === 'bracket'
      ? 'finalIntro'
      : scene === 'champions' || scene === 'finalLive-match-point'
        ? 'finalLive'
        : scene === 'ranking' || scene === 'menu' || scene.startsWith('live-') || scene.startsWith('ranking-super')
          ? 'live'
          : scene;
}

/** The tournament that makes the TV display show `scene`. `now` stamps the start and the end, so it is the same on every run. */
export function tvSceneState(scene: TvSceneName, now: Date): TournamentState {
  if (scene === 'live-highlights' || scene === 'live-highlights-6-courts') {
    return highlightsState(scene === 'live-highlights' ? 2 : 6, now);
  }
  if (scene.startsWith('ranking-super')) return superState(scene, now);
  const state = structuredClone(tournamentFixture()) as unknown as TournamentState;
  const playerIds = state.players.map((player) => player.id);

  if (scene === 'waiting') {
    delete state.startedAt;
  } else {
    state.startedAt = now.toISOString();
  }
  if (scene === 'roundResults' || scene === 'break') {
    for (const match of state.rounds[0].matches) {
      match.scoreA = 4;
      match.scoreB = 2;
    }
  }
  const stage =
    scene === 'bracket' || scene === 'finalIntro'
      ? 'intro'
      : scene === 'finalLive' || scene === 'champions'
        ? 'live'
        : scene === 'finalLive-match-point'
          ? 'matchPoint'
          : scene === 'podium'
            ? 'ended'
            : null;
  if (stage) {
    const ended = stage === 'ended';
    const championship = {
      id: 'tv-final',
      court: 1,
      teamA: [playerIds[0], playerIds[1]] as [string, string],
      teamB: [playerIds[2], playerIds[3]] as [string, string],
      scoreA: ended ? 6 : stage === 'intro' ? null : 0,
      scoreB: ended ? 2 : stage === 'intro' ? null : 0,
      phase: 'final' as const,
      finalKind: 'championship' as const,
      livePoints:
        stage === 'live'
          ? (['A', 'B', 'A', 'A', 'A'] as ('A' | 'B')[])
          : stage === 'matchPoint'
            ? MATCH_POINT
            : undefined,
    };
    const thirdPlace = {
      ...championship,
      id: 'tv-third-place',
      court: 2,
      teamA: [playerIds[4], playerIds[5]] as [string, string],
      teamB: [playerIds[6], playerIds[7]] as [string, string],
      scoreA: stage === 'intro' ? null : 6,
      scoreB: stage === 'intro' ? null : 3,
      finalKind: 'third-place' as const,
      livePoints: undefined,
    };
    state.finals = { matches: [championship, thirdPlace], complete: ended, podiumPlayerIds: ended ? playerIds : [] };
    if (ended) state.finishedAt = now.toISOString();
  }

  return state;
}

/** The first pair leads 5-3 and is at 40-30: one more point wins the final. The last three points are theirs. */
const MATCH_POINT = [...'AAAABBBBAAAABBBBAAAABBBBAAAAAAAA'.split(''), ...'BBAAA'.split('')] as ('A' | 'B')[];

/**
 * The state a scene moves to after it starts, when the scene is about a change the page must see happen: the champions
 * only play when the TV watches the final end. Null for every other scene.
 */
export function tvSceneEnds(scene: TvSceneName, now: Date): TournamentState | null {
  if (scene !== 'champions') return null;
  const ended = tvSceneState('podium', now);
  delete ended.finishedAt;
  return ended;
}

const HIGHLIGHT_NAMES = [
  'Ana',
  'Bruno',
  'Carla',
  'Diego',
  'Elisa',
  'Fabio',
  'Gabi',
  'Hugo',
  'Iris',
  'João',
  'Karen',
  'Leo',
  'Marta',
  'Nuno',
  'Olga',
  'Paulo',
  'Quita',
  'Rui',
  'Sara',
  'Tiago',
  'Ursula',
  'Vitor',
  'Wanda',
  'Xavier',
];

/**
 * A Super with `courts` courts in round 4: rounds 1 to 3 are played, round 4 has one score. Players are listed from the
 * strongest to the weakest and the stronger pair wins, except on the odd courts of round 3, where the weaker pair wins
 * 4-0: that gives a streak, a widest score and a climb of at least two places.
 */
function highlightsState(courts: number, now: Date): TournamentState {
  const state = structuredClone(tournamentFixture()) as unknown as TournamentState;
  const size = courts * 4;
  const ids = Array.from({ length: size }, (_, index) => `p${index + 1}`);
  const strength = (id: string): number => size - ids.indexOf(id);
  const steps = [1, 5, 7, 11];
  const rounds = steps.map((step, roundIndex) => {
    const order = ids.map((_, index) => ids[(index * step + roundIndex) % size]);
    const matches = Array.from({ length: courts }, (_, court) => {
      const teamA: [string, string] = [order[court * 4], order[court * 4 + 1]];
      const teamB: [string, string] = [order[court * 4 + 2], order[court * 4 + 3]];
      const total = (team: [string, string]) => strength(team[0]) + strength(team[1]);
      const upset = roundIndex === 2 && court % 2 === 1;
      const aWins = total(teamA) >= total(teamB) !== upset;
      const closed = roundIndex < 3 || (roundIndex === 3 && court === 0);
      const loser = upset ? 0 : Math.max(0, 3 - Math.floor((Math.abs(total(teamA) - total(teamB)) / size) * 2));
      return {
        id: `r${roundIndex + 1}-m${court + 1}`,
        court: court + 1,
        teamA,
        teamB,
        scoreA: closed ? (aWins ? 4 : loser) : null,
        scoreB: closed ? (aWins ? loser : 4) : null,
      };
    });
    return { number: roundIndex + 1, matches, restingPlayerIds: [] };
  });
  return {
    ...state,
    size,
    courts,
    startedAt: now.toISOString(),
    players: ids.map((id, index) => ({ id, name: HIGHLIGHT_NAMES[index] })),
    rounds,
  } as unknown as TournamentState;
}

/**
 * A Super in its fourth round, for the ranking scene: three rounds played (the stronger pair wins) and the fourth open.
 * `mixed` seats the men and the women as pairs of one of each; the 12 and 16 mixed use the short table, the 24 the
 * per-gender finals, so the ranking has a column for each gender.
 */
function superState(scene: TvSceneName, now: Date): TournamentState {
  const state = structuredClone(tournamentFixture()) as unknown as TournamentState;
  const size = scene.endsWith('24') ? 24 : 12;
  const mixed = scene.includes('mixed');
  const ids = Array.from({ length: size }, (_, index) => `p${index + 1}`);
  const half = size / 2;
  const strength = (id: string): number => size - ids.indexOf(id);
  const pairsOf = (roundIndex: number): [string, string][] => {
    if (mixed) {
      return Array.from({ length: half }, (_, index): [string, string] => [
        ids[index],
        ids[half + ((index + roundIndex * 2 + (index % 2)) % half)],
      ]);
    }
    const order = ids.map((_, index) => ids[(index * [1, 5, 7, 11][roundIndex] + roundIndex) % size]);
    return Array.from({ length: half }, (_, index): [string, string] => [order[index * 2], order[index * 2 + 1]]);
  };
  const rounds = [0, 1, 2, 3].map((roundIndex) => {
    const pairs = pairsOf(roundIndex);
    const matches = Array.from({ length: pairs.length / 2 }, (_, court) => {
      const [teamA, teamB] = [pairs[court * 2], pairs[court * 2 + 1]];
      const total = (team: [string, string]) => strength(team[0]) + strength(team[1]);
      const closed = roundIndex < 3 || court === 0;
      const aWins = total(teamA) >= total(teamB);
      const loser = Math.max(0, 4 - 1 - Math.floor((Math.abs(total(teamA) - total(teamB)) / size) * 3));
      return {
        id: `r${roundIndex + 1}-m${court + 1}`,
        court: court + 1,
        teamA,
        teamB,
        scoreA: closed ? (aWins ? 4 : loser) : null,
        scoreB: closed ? (aWins ? loser : 4) : null,
      };
    });
    return { number: roundIndex + 1, matches, restingPlayerIds: [] };
  });
  return {
    ...state,
    size,
    courts: size / 4,
    startedAt: now.toISOString(),
    players: ids.map((id, index) => ({
      id,
      name: HIGHLIGHT_NAMES[index],
      ...(mixed ? { gender: index < half ? 'male' : 'female' } : {}),
    })),
    rounds,
    ...(mixed
      ? { doublesFormat: 'mixed', ...(size === 12 ? { mixedRotation: 'single' } : { mixedFinalPairs: 'perGender' }) }
      : {}),
  } as unknown as TournamentState;
}
