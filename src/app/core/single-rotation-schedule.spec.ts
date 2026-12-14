import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { seededRandom } from '../testing/seeded-random';
import type { Player, Round } from './models';
import { ScheduleService } from './schedule.service';

/** Each draw runs a short annealing search (slower still under coverage), so keep the runs few and the timeout wide. */
const RUNS = 12;
vi.setConfig({ testTimeout: 30_000 });
const seed = fc.integer({ min: 0, max: 2 ** 31 });

const roster = (): Player[] =>
  Array.from({ length: 12 }, (_, index) => ({
    id: `p${index + 1}`,
    name: `Jogador ${index + 1}`,
    gender: index < 6 ? 'male' : 'female',
  }));

function draw(randomSeed: number, players = roster()): Round[] {
  const service = new ScheduleService();
  service.random = seededRandom(randomSeed);
  return service.generate(players, 12, 3, 6, true, 'single');
}

const key = (a: string, b: string): string => [a, b].sort().join('|');

function opponentCounts(rounds: Round[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const round of rounds)
    for (const match of round.matches)
      for (const a of match.teamA) for (const b of match.teamB) counts.set(key(a, b), (counts.get(key(a, b)) ?? 0) + 1);
  return counts;
}

describe('the Super 12 short table (single rotation on 3 courts)', () => {
  it('draws 6 rounds of 3 matches where nobody rests, for any seed', () => {
    fc.assert(
      fc.property(seed, (s) => {
        const rounds = draw(s);
        expect(rounds.map((round) => round.number)).toEqual([1, 2, 3, 4, 5, 6]);
        for (const round of rounds) {
          expect(round.matches.map((match) => match.court)).toEqual([1, 2, 3]);
          expect(round.matches.map((match) => match.id)).toEqual(
            [1, 2, 3].map((court) => `r${round.number}-m${court}`),
          );
          expect(round.restingPlayerIds).toEqual([]);
          const ids = round.matches.flatMap((match) => [...match.teamA, ...match.teamB]);
          expect(new Set(ids).size).toBe(12);
        }
      }),
      { numRuns: RUNS },
    );
  });

  it('pairs every man with every woman exactly once, and every pair is mixed', () => {
    fc.assert(
      fc.property(seed, (s) => {
        const players = roster();
        const male = new Set(players.filter((player) => player.gender === 'male').map((player) => player.id));
        const partners = new Map<string, number>();
        for (const round of draw(s, players))
          for (const match of round.matches)
            for (const team of [match.teamA, match.teamB]) {
              expect(male.has(team[0])).not.toBe(male.has(team[1]));
              partners.set(key(...team), (partners.get(key(...team)) ?? 0) + 1);
            }
        expect(partners.size).toBe(36);
        expect([...partners.values()].every((count) => count === 1)).toBe(true);
      }),
      { numRuns: RUNS },
    );
  });

  it('gives every athlete 6 matches, and ignores the order the roster was typed in', () => {
    fc.assert(
      fc.property(seed, fc.shuffledSubarray(roster(), { minLength: 12, maxLength: 12 }), (s, players) => {
        const played = new Map<string, number>();
        for (const round of draw(s, players))
          for (const match of round.matches)
            for (const id of [...match.teamA, ...match.teamB]) played.set(id, (played.get(id) ?? 0) + 1);
        expect([...played.values()]).toEqual(Array(12).fill(6));
      }),
      { numRuns: RUNS },
    );
  });

  // The search keeps the best split it finds, so the quality is a floor, checked over fixed seeds (not flaky).
  it('meets most of the 66 pairs of athletes as opponents, and never the same one more than 3 times', () => {
    for (let s = 1; s <= 15; s++) {
      const counts = opponentCounts(draw(s));
      expect(counts.size).toBeGreaterThanOrEqual(54);
      expect(Math.max(...counts.values())).toBeLessThanOrEqual(3);
    }
  });

  it('is the same draw for the same seed, and a different one for another', () => {
    expect(draw(7)).toEqual(draw(7));
    expect(draw(7)).not.toEqual(draw(8));
  });

  it('refuses a number of courts or rounds the table does not have', () => {
    const service = new ScheduleService();
    expect(() => service.generate(roster(), 12, 2, 6, true, 'single')).toThrow('permite 3 quadras');
    expect(() => service.generate(roster(), 12, 3, 11, true, 'single')).toThrow('exatamente 6 rodadas');
    expect(() => service.generate(roster().slice(0, 8), 12, 3, 6, true, 'single')).toThrow('exatamente 12 jogadores');
  });

  it('needs as many men as women', () => {
    const players = roster().map((player, index) => (index === 0 ? { ...player, gender: 'female' as const } : player));
    expect(() => draw(1, players)).toThrow('mesma quantidade');
  });
});

const roster16 = (): Player[] =>
  Array.from({ length: 16 }, (_, index) => ({
    id: `p${index + 1}`,
    name: `Jogador ${index + 1}`,
    gender: index < 8 ? 'male' : 'female',
  }));

function draw16(randomSeed: number, players = roster16()): Round[] {
  const service = new ScheduleService();
  service.random = seededRandom(randomSeed);
  return service.generate(players, 16, 2, 16, true, 'single');
}

const playersOf = (round: Round): string[] => round.matches.flatMap((match) => [...match.teamA, ...match.teamB]);

describe('the Super 16 table (single rotation on 2 courts)', () => {
  it('draws 16 rounds of 2 matches, and the 8 who wait are listed as resting', () => {
    fc.assert(
      fc.property(seed, (s) => {
        const everyone = roster16().map((player) => player.id);
        const rounds = draw16(s);
        expect(rounds.map((round) => round.number)).toEqual(Array.from({ length: 16 }, (_, index) => index + 1));
        for (const round of rounds) {
          expect(round.matches.map((match) => match.court)).toEqual([1, 2]);
          expect(round.matches.map((match) => match.id)).toEqual([1, 2].map((court) => `r${round.number}-m${court}`));
          const playing = playersOf(round);
          expect(new Set(playing).size).toBe(8);
          expect(round.restingPlayerIds).toHaveLength(8);
          expect([...playing, ...round.restingPlayerIds].sort()).toEqual([...everyone].sort());
        }
      }),
      { numRuns: RUNS },
    );
  });

  it('pairs every man with every woman exactly once, and every pair is mixed', () => {
    fc.assert(
      fc.property(seed, (s) => {
        const players = roster16();
        const male = new Set(players.filter((player) => player.gender === 'male').map((player) => player.id));
        const partners = new Map<string, number>();
        for (const round of draw16(s, players))
          for (const match of round.matches)
            for (const team of [match.teamA, match.teamB]) {
              expect(male.has(team[0])).not.toBe(male.has(team[1]));
              partners.set(key(...team), (partners.get(key(...team)) ?? 0) + 1);
            }
        expect(partners.size).toBe(64);
        expect([...partners.values()].every((count) => count === 1)).toBe(true);
      }),
      { numRuns: RUNS },
    );
  });

  it('gives every athlete 8 matches, and ignores the order the roster was typed in', () => {
    fc.assert(
      fc.property(seed, fc.shuffledSubarray(roster16(), { minLength: 16, maxLength: 16 }), (s, players) => {
        const played = new Map<string, number>();
        for (const round of draw16(s, players))
          for (const id of playersOf(round)) played.set(id, (played.get(id) ?? 0) + 1);
        expect([...played.values()]).toEqual(Array(16).fill(8));
      }),
      { numRuns: RUNS },
    );
  });

  // The milestones come from the schedule itself (a shuffle moves blocks around), never from fixed round numbers.
  it('has everybody at the same number of matches after every 2 rounds, and never 3 rounds in a row', () => {
    fc.assert(
      fc.property(seed, (s) => {
        const rounds = draw16(s);
        const played = new Map<string, number>();
        const streak = new Map<string, number>();
        rounds.forEach((round, index) => {
          const playing = new Set(playersOf(round));
          for (const id of roster16().map((player) => player.id)) {
            if (playing.has(id)) played.set(id, (played.get(id) ?? 0) + 1);
            streak.set(id, playing.has(id) ? (streak.get(id) ?? 0) + 1 : 0);
            expect(streak.get(id)).toBeLessThanOrEqual(2);
          }
          if (index % 2 === 1) expect(new Set(played.values())).toEqual(new Set([(index + 1) / 2]));
        });
      }),
      { numRuns: RUNS },
    );
  });

  // The search keeps the best split it finds, so the quality is a floor, checked over fixed seeds (not flaky).
  it('meets most of the 120 pairs of athletes as opponents, and never the same one more than 3 times', () => {
    for (let s = 1; s <= 15; s++) {
      const counts = opponentCounts(draw16(s));
      expect(counts.size).toBeGreaterThanOrEqual(104);
      expect(Math.max(...counts.values())).toBeLessThanOrEqual(3);
    }
  });

  it('keeps the athletes who play two rounds in a row below what an unplanned draw gives', () => {
    for (let s = 1; s <= 15; s++) {
      const rounds = draw16(s);
      let backToBack = 0;
      for (let index = 1; index < rounds.length; index++) {
        const before = new Set(playersOf(rounds[index - 1]));
        backToBack += playersOf(rounds[index]).filter((id) => before.has(id)).length;
      }
      // 7 joints between cycles; an unplanned draw has about 4 athletes in each (28), the best layout about 16.
      expect(backToBack).toBeLessThanOrEqual(20);
    }
  });

  it('is the same draw for the same seed, and a different one for another', () => {
    expect(draw16(7)).toEqual(draw16(7));
    expect(draw16(7)).not.toEqual(draw16(8));
  });

  it('refuses a number of courts or rounds the table does not have', () => {
    const service = new ScheduleService();
    expect(() => service.generate(roster16(), 16, 3, 16, true, 'single')).toThrow('permite 2 quadras');
    expect(() => service.generate(roster16(), 16, 2, 11, true, 'single')).toThrow('exatamente 16 rodadas');
    expect(() => service.generate(roster16().slice(0, 12), 16, 2, 16, true, 'single')).toThrow(
      'exatamente 16 jogadores',
    );
  });

  it('needs as many men as women', () => {
    const players = roster16().map((player, index) =>
      index === 0 ? { ...player, gender: 'female' as const } : player,
    );
    expect(() => draw16(1, players)).toThrow('mesma quantidade');
  });
});
