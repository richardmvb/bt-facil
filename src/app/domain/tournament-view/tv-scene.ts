import type { Match, Round, TournamentState } from '../../core/models';
import { spotlightRound, viewerRounds } from './rounds';
import { isScored, type FinalWinnerSide } from './scoring';

export type TvScene =
  | 'waiting'
  | 'live'
  | 'roundResults'
  | 'break'
  | 'ranking'
  | 'bracket'
  | 'finalIntro'
  | 'finalLive'
  | 'champions'
  | 'podium';

/**
 * What the tournament is doing, as far as the TV cares. A phase decides which scenes rotate; the scene on screen then
 * depends only on how long the phase has lasted (`tvPlan`).
 */
export type TvPhase =
  | { kind: 'waiting' }
  | { kind: 'live'; round: number }
  /** A round just closed and the next one has no score yet. */
  | { kind: 'break'; round: number }
  /** Every round is played and the finals are not drawn yet. */
  | { kind: 'groupsDone' }
  | { kind: 'finals' }
  | { kind: 'finalLive' }
  | { kind: 'podium' };

type TvPhaseKind = TvPhase['kind'];

/** Configuration for TV mode scene rotation. */
export interface TvSceneConfig {
  /** Seconds each main scene (round, break, bracket) stays on before the ranking. Default: 20. */
  sceneDurationSec: number;
  /** Seconds the ranking scene stays on at least. Default: 10. */
  rankingSceneDurationSec: number;
  /** Seconds each ranking page stays on when the list has more than one page. Default: 8. */
  rankingPageDurationSec: number;
  /** Number of athletes per ranking page. Default: 8. */
  athletesPerRankingPage: number;
  /** Seconds the results of a round that just closed stay on screen, alone. Default: 30. */
  resultsHoldSec: number;
  /** Seconds the champions stay on screen when the final ends, before the podium. Default: 60. */
  championsHoldSec: number;
}

export const DEFAULT_TV_CONFIG: TvSceneConfig = {
  sceneDurationSec: 20,
  rankingSceneDurationSec: 10,
  rankingPageDurationSec: 8,
  athletesPerRankingPage: 8,
  resultsHoldSec: 30,
  championsHoldSec: 60,
};

/** How long the podium stays after the tournament ends, before the TV goes back to the code screen. */
export const TV_FINISHED_HOLD_MS = 2 * 60 * 60 * 1000;

/**
 * When a TV that shows the podium goes back to the code screen: `TV_FINISHED_HOLD_MS` after the tournament ended
 * (`finishedAt`), or, when the finals are all scored but nobody tapped finish, after this page first showed the podium
 * (`podiumSeenAt`, milliseconds). Null while there is no podium on screen to count from.
 */
export function tvLeaveAt(finishedAt: string | undefined, podiumSeenAt: number | null): number | null {
  const finished = finishedAt ? Date.parse(finishedAt) : Number.NaN;
  const from = Number.isNaN(finished) ? podiumSeenAt : finished;
  return from === null ? null : from + TV_FINISHED_HOLD_MS;
}

/** The rounds the TV draws: the one on court, the one that just closed, and the ones before it. */
export interface TvRounds {
  /** The round on court; null once every round is played. */
  spotlight: Round | null;
  /** Every round before the one on court (or every round, when all are played), newest first. */
  previous: Round[];
}

export function tvRounds(state: TournamentState): TvRounds {
  const rounds = viewerRounds(state);
  const spotlight = spotlightRound(rounds);
  const before = spotlight ? rounds.slice(0, rounds.indexOf(spotlight)) : rounds;
  return { spotlight, previous: [...before].reverse() };
}

/** Every final that exists has a winner. The third place is optional: some formats have none. */
export function finalsComplete(state: TournamentState, winnerSide: FinalWinnerSide): boolean {
  const finals = state.finals;
  if (!finals) return false;
  if (finals.complete) return true;
  const championship = finals.matches.find((match) => match.finalKind === 'championship');
  if (!championship || winnerSide(championship) === null) return false;
  const third = finals.matches.find((match) => match.finalKind === 'third-place');
  return !third || winnerSide(third) !== null;
}

/**
 * Where the tournament stands, first match wins:
 * 1. no `startedAt` → waiting
 * 2. finished, or every final scored → podium
 * 3. finals drawn: the championship with live points and no winner → finalLive, otherwise finals
 * 4. every round played (finals not drawn) → groupsDone
 * 5. the next round has no score and the one before it is closed → break
 * 6. otherwise a round is being played → live
 *
 * Finals come before rounds on purpose: with early finals the group rounds may keep unplayed matches.
 */
export function tvPhase(state: TournamentState, winnerSide: FinalWinnerSide): TvPhase {
  if (!state.startedAt) return { kind: 'waiting' };
  if (state.finishedAt || finalsComplete(state, winnerSide)) return { kind: 'podium' };
  if (state.finals) return { kind: hasFinalLive(state, winnerSide) ? 'finalLive' : 'finals' };

  const rounds = viewerRounds(state);
  const spotlight = spotlightRound(rounds);
  if (!spotlight) return rounds.length ? { kind: 'groupsDone' } : { kind: 'live', round: 1 };
  const before = rounds[rounds.indexOf(spotlight) - 1];
  if (
    before &&
    spotlight.matches.every((match) => !isScored(match)) &&
    before.matches.every((match) => isScored(match))
  ) {
    return { kind: 'break', round: spotlight.number };
  }
  return { kind: 'live', round: spotlight.number };
}

/** Changes only when the phase does (a new round, the finals), never on a score. */
export function tvPhaseKey(phase: TvPhase): string {
  return 'round' in phase ? `${phase.kind}:${phase.round}` : phase.kind;
}

/** A phase that opens with the closed round's results, alone, for `resultsHoldSec`. */
export function phaseHasResultsHold(phase: TvPhase): boolean {
  return phase.kind === 'break' || phase.kind === 'groupsDone';
}

export interface TvPlanInput {
  phase: TvPhase;
  /** Seconds since the phase began. */
  elapsed: number;
  /** How many screens the ranking takes: 1 when one screen holds the whole list. */
  rankingPages: number;
  /** The results hold already played in this phase once (a score was corrected and the phase came back). */
  skipHold?: boolean;
  /** Both pairs of the final are known and it has no winner: the finals show the introduction between the bracket. */
  finalIntro?: boolean;
  /** This page saw the final end: the champions come before the podium, once. */
  championsHold?: boolean;
  config?: Partial<TvSceneConfig>;
}

export interface TvPlan {
  phase: TvPhaseKind;
  scene: TvScene;
  /** Seconds the scene lasts; null when it stays until something happens. */
  length: number | null;
  /** Seconds the scene has been on. */
  elapsed: number;
  /** The scene that follows; null when there is no rotation. */
  next: TvScene | null;
  /** The scenes of the cycle, for the dots. */
  steps: TvScene[];
  /** The ranking page on screen (0 when the scene is not the ranking). */
  rankingPage: number;
}

interface Slot {
  scene: TvScene;
  seconds: number;
}

const FIXED_SCENE: Partial<Record<TvPhaseKind, TvScene>> = {
  waiting: 'waiting',
  podium: 'podium',
  finalLive: 'finalLive',
};

/**
 * Which scene is on, how long it lasts and what follows.
 * Rotating phases alternate their main scene (round, break, bracket) with the ranking. A phase that opens with a
 * closed round starts with `roundResults` for `resultsHoldSec`.
 */
export function tvPlan(input: TvPlanInput): TvPlan {
  const config = { ...DEFAULT_TV_CONFIG, ...input.config };
  const { phase, elapsed } = input;
  if (phase.kind === 'podium' && input.championsHold && elapsed < config.championsHoldSec) {
    return {
      phase: 'podium',
      scene: 'champions',
      length: config.championsHoldSec,
      elapsed,
      next: 'podium',
      steps: ['champions', 'podium'],
      rankingPage: 0,
    };
  }
  const fixed = FIXED_SCENE[phase.kind];
  if (fixed) {
    return { phase: phase.kind, scene: fixed, length: null, elapsed, next: null, steps: [fixed], rankingPage: 0 };
  }

  const pages = Math.max(1, input.rankingPages);
  const rankingSeconds = Math.max(config.rankingSceneDurationSec, pages * config.rankingPageDurationSec);
  const main: TvScene =
    phase.kind === 'live'
      ? 'live'
      : phase.kind === 'break'
        ? 'break'
        : phase.kind === 'finals'
          ? 'bracket'
          : 'roundResults';
  const cycle: Slot[] =
    phase.kind === 'finals' && input.finalIntro
      ? [
          { scene: 'finalIntro', seconds: config.sceneDurationSec },
          { scene: 'bracket', seconds: config.sceneDurationSec },
        ]
      : phase.kind === 'groupsDone'
        ? [
            { scene: 'ranking', seconds: rankingSeconds },
            { scene: main, seconds: config.sceneDurationSec },
          ]
        : [
            { scene: main, seconds: config.sceneDurationSec },
            { scene: 'ranking', seconds: rankingSeconds },
          ];
  const holding = phaseHasResultsHold(phase) && !input.skipHold;
  const hold = holding ? config.resultsHoldSec : 0;

  if (holding && elapsed < hold) {
    return {
      phase: phase.kind,
      scene: 'roundResults',
      length: hold,
      elapsed,
      next: cycle[0].scene,
      steps: ['roundResults', ...cycle.map((slot) => slot.scene)],
      rankingPage: 0,
    };
  }

  const total = cycle.reduce((sum, slot) => sum + slot.seconds, 0);
  let position = (elapsed - hold) % total;
  let index = 0;
  while (index < cycle.length - 1 && position >= cycle[index].seconds) {
    position -= cycle[index].seconds;
    index += 1;
  }
  const slot = cycle[index];
  return {
    phase: phase.kind,
    scene: slot.scene,
    length: slot.seconds,
    elapsed: position,
    next: cycle[(index + 1) % cycle.length].scene,
    steps: cycle.map((entry) => entry.scene),
    rankingPage:
      slot.scene === 'ranking' ? Math.min(pages - 1, Math.floor(position / config.rankingPageDurationSec)) : 0,
  };
}

function hasFinalLive(state: TournamentState, winnerSide: FinalWinnerSide): boolean {
  const championship = state.finals?.matches.find((match: Match) => match.finalKind === 'championship');
  if (!championship) return false;
  return !!championship.livePoints?.length && winnerSide(championship) === null;
}
