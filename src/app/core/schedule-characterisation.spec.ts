import { describe, expect, it } from 'vitest';
import { seededRandom } from '../testing/seeded-random';
import { textHash as hash } from '../testing/text-hash';
import { FinalsService } from './finals.service';
import { GroupScheduleService } from './group-schedule.service';
import type { FinalStage, GroupFormat, Player, PlayerStanding, Round } from './models';
import { ScheduleService } from './schedule.service';
import { GOLDEN } from './schedule-characterisation.golden';

/**
 * Characterisation of every format that exists today: for fixed seeds, the schedule each one draws (round order,
 * courts, teams, rests) and the finals it creates are hashed and compared with what the release before the Super
 * misto 12 and 16 work produced. A change here means an existing format would play differently for the same seed,
 * which the new formats must never cause. The golden values are only rewritten on purpose, with the change reviewed.
 */

const SEEDS = [11, 22, 33];
const SCHEDULE_TEST_TIMEOUT_MS = 60_000;

function describeRounds(rounds: Round[]): string {
  return rounds
    .map((round) =>
      [
        round.number,
        round.matches.map((m) => `${m.id}@${m.court}:${m.teamA.join('+')}x${m.teamB.join('+')}~${m.groupId ?? ''}`),
        [...round.restingPlayerIds],
      ].join('|'),
    )
    .join('\n');
}

const expectGolden = (actual: Record<string, string>): void =>
  expect(actual).toEqual(Object.fromEntries(Object.keys(actual).map((key) => [key, GOLDEN[key]])));

const roster = (size: number, mixed: boolean): Player[] =>
  Array.from({ length: size }, (_, index) => ({
    id: `p${index + 1}`,
    name: `Jogador ${index + 1}`,
    gender: mixed ? (index < size / 2 ? 'male' : 'female') : undefined,
  }));

const superFormats: [number, number, boolean][] = [
  [8, 2, false],
  [8, 2, true],
  [10, 2, false],
  [10, 2, true],
  [12, 2, false],
  [12, 2, true],
  [12, 3, false],
  [12, 3, true],
  [24, 6, false],
  [24, 3, false],
  [24, 3, true],
  [24, 6, true],
];

const roundsFor = (size: number, courts: number, mixed: boolean): number =>
  size === 24 && mixed
    ? courts === 3
      ? 24
      : 12
    : size === 24 && courts === 3
      ? 46
      : size === 10
        ? 10
        : size === 12 && courts === 2
          ? 12
          : size - 1;

const groupFormats: [string, number, GroupFormat, boolean, 4 | 5][] = [
  ['rotating 8 open', 8, 'rotating', false, 4],
  ['rotating 12 open', 12, 'rotating', false, 4],
  ['rotating 24 open', 24, 'rotating', false, 4],
  ['rotating 8 mixed', 8, 'rotating', true, 4],
  ['rotating 12 mixed', 12, 'rotating', true, 4],
  ['rotating 24 mixed', 24, 'rotating', true, 4],
  ['rotating 20 of four', 20, 'rotating', false, 4],
  ['rotating 20 of five', 20, 'rotating', false, 5],
  ['fixed 8 open', 8, 'fixed', false, 4],
  ['fixed 12 open', 12, 'fixed', false, 4],
  ['fixed 24 mixed', 24, 'fixed', true, 4],
];

describe('schedules of the existing formats are unchanged', () => {
  for (const [size, courts, mixed] of superFormats) {
    const key = `super ${size} ${courts}c ${mixed ? 'mixed' : 'open'}`;
    it(
      key,
      () => {
        const actual: Record<string, string> = {};
        for (const seed of SEEDS) {
          const service = new ScheduleService();
          service.random = seededRandom(seed);
          const rounds = service.generate(
            roster(size, mixed),
            size as 8,
            courts,
            roundsFor(size, courts, mixed),
            mixed,
          );
          actual[`${key} seed ${seed}`] = hash(describeRounds(rounds));
        }
        expectGolden(actual);
      },
      SCHEDULE_TEST_TIMEOUT_MS,
    );
  }

  for (const [name, size, format, mixed, groupSize] of groupFormats) {
    const key = `groups ${name}`;
    it(
      key,
      () => {
        const players = roster(size, mixed);
        const fixedPairs: [string, string][] = mixed
          ? Array.from({ length: size / 2 }, (_, index) => [players[index].id, players[size / 2 + index].id])
          : Array.from({ length: size / 2 }, (_, index) => [players[index * 2].id, players[index * 2 + 1].id]);
        const actual: Record<string, string> = {};
        for (const seed of SEEDS) {
          const service = new GroupScheduleService();
          service.random = seededRandom(seed);
          const schedule = service.generate(players, format, fixedPairs, mixed, groupSize);
          const groups = schedule.groups.map((group) => `${group.id}:${group.playerIds.join(',')}`).join(';');
          actual[`${key} seed ${seed}`] = hash(`${groups}\n${describeRounds(schedule.rounds)}`);
        }
        expectGolden(actual);
      },
      SCHEDULE_TEST_TIMEOUT_MS,
    );
  }
});

describe('finals of the existing formats are unchanged', () => {
  const finals = new FinalsService();
  const standing = (id: string): PlayerStanding => ({
    playerId: id,
    name: id,
    setsWon: 0,
    gamesFor: 0,
    gamesAgainst: 0,
    gameBalance: 0,
    rests: 0,
    matchesPlayed: 0,
  });
  const describeStage = (stage: FinalStage): string =>
    stage.matches.map((m) => `${m.id}@${m.court}:${m.finalKind}:${m.teamA.join('+')}x${m.teamB.join('+')}`).join('\n');
  const ids = (prefix: string, count: number): string[] => Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`);
  const pairsOf = (count: number): [string, string][] =>
    Array.from({ length: count }, (_, i) => [`a${i + 1}`, `b${i + 1}`]);

  const stages: Record<string, FinalStage> = {
    open: finals.create(ids('p', 8).map(standing)),
    fixedPairs: finals.createFixedPairs(pairsOf(4)),
    mixedBracket: finals.createMixedBracket(ids('m', 8).map(standing), ids('w', 8).map(standing)),
    mixedDirect: finals.createMixedDirect(ids('m', 4).map(standing), ids('w', 4).map(standing)),
    byeBracket: finals.createByeBracket(pairsOf(6)),
  };

  for (const [name, stage] of Object.entries(stages)) {
    it(name, () => {
      expect(hash(describeStage(stage))).toBe(GOLDEN[`finals ${name}`]);
    });
  }
});
