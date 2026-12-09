import type { TournamentState } from '../../src/app/core/models';
import { tournamentFixture } from './supabase-mock';

/** The scenes the TV display rotates through, in the order the baselines list them. */
export const TV_SCENES = ['waiting', 'live', 'ranking', 'break', 'finalLive', 'podium'] as const;
export type TvSceneName = (typeof TV_SCENES)[number];

/** The tournament that makes the TV display show `scene`. `now` stamps the start and the end, so it is the same on every run. */
export function tvSceneState(scene: TvSceneName, now: Date): TournamentState {
  const state = structuredClone(tournamentFixture()) as unknown as TournamentState;
  const playerIds = state.players.map((player) => player.id);

  if (scene === 'waiting') {
    delete state.startedAt;
  } else {
    state.startedAt = now.toISOString();
  }
  if (scene === 'break') {
    for (const match of state.rounds[0].matches) {
      match.scoreA = 4;
      match.scoreB = 2;
    }
  }
  if (scene === 'finalLive' || scene === 'podium') {
    const championship = {
      id: 'tv-final',
      court: 1,
      teamA: [playerIds[0], playerIds[1]] as [string, string],
      teamB: [playerIds[2], playerIds[3]] as [string, string],
      scoreA: scene === 'podium' ? 6 : 0,
      scoreB: scene === 'podium' ? 2 : 0,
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
      scoreA: 6,
      scoreB: 3,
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
