import type { TournamentState } from '../../src/app/core/models';
import { tournamentFixture } from './supabase-mock';

/** The scenes the TV display shows, in the order the baselines list them; `panel` is the single screen mode and `menu` the round with the TV menu open over it. */
export const TV_SCENES = [
  'waiting',
  'live',
  'roundResults',
  'break',
  'ranking',
  'bracket',
  'finalLive',
  'podium',
  'panel',
  'menu',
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
  bracket: { run: 0, shows: 'bracket' },
  finalLive: { run: 0, shows: 'finalLive' },
  podium: { run: 0, shows: 'podium' },
  panel: { run: 0, shows: 'panel' },
  menu: { run: 0, shows: 'live' },
};

/** The scene on screen right after the page loads, before the clock runs. */
export function initialTvScene(scene: TvSceneName): string {
  return scene === 'break' ? 'roundResults' : scene === 'ranking' || scene === 'menu' ? 'live' : scene;
}

/** The tournament that makes the TV display show `scene`. `now` stamps the start and the end, so it is the same on every run. */
export function tvSceneState(scene: TvSceneName, now: Date): TournamentState {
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
  if (scene === 'bracket' || scene === 'finalLive' || scene === 'podium') {
    const championship = {
      id: 'tv-final',
      court: 1,
      teamA: [playerIds[0], playerIds[1]] as [string, string],
      teamB: [playerIds[2], playerIds[3]] as [string, string],
      scoreA: scene === 'podium' ? 6 : scene === 'finalLive' ? 0 : null,
      scoreB: scene === 'podium' ? 2 : scene === 'finalLive' ? 0 : null,
      phase: 'final' as const,
      finalKind: 'championship' as const,
      livePoints: scene === 'finalLive' ? (['A', 'B', 'A', 'A', 'A'] as const).slice() : undefined,
    };
    const thirdPlace = {
      ...championship,
      id: 'tv-third-place',
      court: 2,
      teamA: [playerIds[4], playerIds[5]] as [string, string],
      teamB: [playerIds[6], playerIds[7]] as [string, string],
      scoreA: scene === 'bracket' ? null : 6,
      scoreB: scene === 'bracket' ? null : 3,
      finalKind: 'third-place' as const,
      livePoints: undefined,
    };
    state.finals = {
      matches: [championship, thirdPlace],
      complete: scene === 'podium',
      podiumPlayerIds: scene === 'podium' ? playerIds : [],
    };
  }
  if (scene === 'podium') state.finishedAt = now.toISOString();

  return state;
}
