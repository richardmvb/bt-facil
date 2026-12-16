import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { seededRandom } from '../testing/seeded-random';
import type { Player, Round } from './models';
import { ScheduleService } from './schedule.service';
import { singleRotationMilestones } from './single-rotation-schedule';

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
    expect(() => service.generate(roster(), 12, 4, 6, true, 'single')).toThrow('permite 2 ou 3 quadras');
    expect(() => service.generate(roster(), 12, 2, 6, true, 'single')).toThrow('exatamente 9 rodadas');
    expect(() => service.generate(roster(), 12, 3, 9, true, 'single')).toThrow('exatamente 6 rodadas');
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
    expect(() => service.generate(roster16(), 16, 4, 16, true, 'single')).toThrow('permite 2 ou 3 quadras');
    expect(() => service.generate(roster16(), 16, 2, 11, true, 'single')).toThrow('exatamente 16 rodadas');
    expect(() => service.generate(roster16(), 16, 3, 16, true, 'single')).toThrow('exatamente 11 rodadas');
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

function draw16on3(randomSeed: number, players = roster16()): Round[] {
  const service = new ScheduleService();
  service.random = seededRandom(randomSeed);
  return service.generate(players, 16, 3, 11, true, 'single');
}

/** The round numbers after which every athlete has played the same number of matches, read from the schedule. */
function milestones(rounds: Round[], players = roster16()): number[] {
  const played = new Map(players.map((player) => [player.id, 0]));
  return rounds.flatMap((round) => {
    for (const id of playersOf(round)) played.set(id, played.get(id)! + 1);
    return new Set(played.values()).size === 1 ? [round.number] : [];
  });
}

function longestStreak(rounds: Round[]): number {
  let longest = 0;
  for (const { id } of roster16()) {
    let run = 0;
    for (const round of rounds) {
      run = playersOf(round).includes(id) ? run + 1 : 0;
      longest = Math.max(longest, run);
    }
  }
  return longest;
}

describe('the Super 16 table on 3 courts (single rotation, 11 rounds)', () => {
  it('draws rounds of [3,3,3,3], [3,3,3,3] and [3,3,2] matches, and lists who rests', () => {
    fc.assert(
      fc.property(seed, (s) => {
        const everyone = roster16().map((player) => player.id);
        const rounds = draw16on3(s);
        expect(rounds.map((round) => round.number)).toEqual(Array.from({ length: 11 }, (_, index) => index + 1));
        expect(rounds.map((round) => round.matches.length)).toEqual([3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2]);
        for (const round of rounds) {
          const courts = round.matches.map((match) => match.court);
          expect(courts).toEqual([1, 2, 3].slice(0, round.matches.length));
          expect(round.matches.map((match) => match.id)).toEqual(courts.map((court) => `r${round.number}-m${court}`));
          const playing = playersOf(round);
          expect(new Set(playing).size).toBe(playing.length);
          expect(round.restingPlayerIds).toHaveLength(16 - playing.length);
          expect([...playing, ...round.restingPlayerIds].sort()).toEqual([...everyone].sort());
        }
        expect(rounds[10].restingPlayerIds).toHaveLength(8);
      }),
      { numRuns: 40 },
    );
  });

  it('pairs every man with every woman exactly once, and gives every athlete 8 matches whatever the roster order', () => {
    fc.assert(
      fc.property(seed, fc.shuffledSubarray(roster16(), { minLength: 16, maxLength: 16 }), (s, players) => {
        const male = new Set(players.filter((player) => player.gender === 'male').map((player) => player.id));
        const partners = new Map<string, number>();
        const played = new Map<string, number>();
        for (const round of draw16on3(s, players))
          for (const match of round.matches) {
            for (const team of [match.teamA, match.teamB]) {
              expect(male.has(team[0])).not.toBe(male.has(team[1]));
              partners.set(key(...team), (partners.get(key(...team)) ?? 0) + 1);
            }
            for (const id of [...match.teamA, ...match.teamB]) played.set(id, (played.get(id) ?? 0) + 1);
          }
        expect(partners.size).toBe(64);
        expect([...partners.values()].every((count) => count === 1)).toBe(true);
        expect([...played.values()]).toEqual(Array(16).fill(8));
      }),
      { numRuns: 40 },
    );
  });

  // Everybody has the same number of matches only after a whole number of cycles (4 matches each): the blocks of 3, 3
  // and 2 cycles end after 12, 24 and 32 matches, which this layout reaches at rounds 4, 8 and 11.
  it('has everybody at the same number of matches at the end of every block, and at no other round', () => {
    fc.assert(
      fc.property(seed, (s) => {
        const rounds = draw16on3(s);
        const marks = milestones(rounds);
        expect(marks).toEqual([4, 8, 11]);
        const perRound = rounds.map((round) => round.matches.length);
        expect(marks.map((mark) => perRound.slice(0, mark).reduce((sum, count) => sum + count, 0))).toEqual([
          12, 24, 32,
        ]);
      }),
      { numRuns: 40 },
    );
  });

  // The search keeps the best layout it finds, so the quality is a floor, checked over fixed seeds (not flaky).
  // The spec asked for 79 to 91 pairs, at most 5 repeats and a longest streak of 4; this meets more.
  it('keeps the longest streak at 4 rounds, meets most opponent pairs and repeats none more than 3 times', () => {
    for (let s = 1; s <= 30; s++) {
      const rounds = draw16on3(s);
      expect(longestStreak(rounds)).toBeLessThanOrEqual(4);
      const counts = opponentCounts(rounds);
      expect(counts.size).toBeGreaterThanOrEqual(95);
      expect(Math.max(...counts.values())).toBeLessThanOrEqual(3);
    }
  });

  it('spreads every athlete over the 3 courts', () => {
    for (let s = 1; s <= 10; s++) {
      const courtsOf = new Map<string, number[]>();
      for (const round of draw16on3(s))
        for (const match of round.matches)
          for (const id of [...match.teamA, ...match.teamB]) {
            const counts = courtsOf.get(id) ?? [0, 0, 0];
            counts[match.court - 1]++;
            courtsOf.set(id, counts);
          }
      // 8 matches over 3 courts: nobody is pinned to one court (the same spread the existing 3-court formats give).
      for (const counts of courtsOf.values()) {
        expect(Math.min(...counts)).toBeGreaterThanOrEqual(1);
        expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(3);
      }
    }
  });

  it('is the same draw for the same seed, and a different one for another', () => {
    expect(draw16on3(7)).toEqual(draw16on3(7));
    expect(draw16on3(7)).not.toEqual(draw16on3(8));
  });

  it('still draws the Super 16 on 2 courts the way it did, with a stored 2-court tournament in mind', () => {
    const rounds = draw16(5);
    expect(rounds.map((round) => round.matches.length)).toEqual(Array(16).fill(2));
    expect(milestones(rounds)).toEqual([2, 4, 6, 8, 10, 12, 14, 16]);
  });

  it('rejects a schedule whose block ends are not even, or whose short round is not the last', () => {
    const service = new ScheduleService();
    const validate = (rounds: Round[]): void =>
      (service as unknown as { validateSchedule: (...args: unknown[]) => void }).validateSchedule(
        roster16(),
        16,
        3,
        rounds,
        true,
        'single',
      );
    const rounds = draw16on3(3);
    expect(() => validate(rounds)).not.toThrow();
    // A match moved from round 4 to round 5: round 4 now has 2 matches, so the block does not end evenly.
    const moved = structuredClone(rounds);
    moved[4].matches.push(moved[3].matches.pop()!);
    expect(() => validate(moved)).toThrow('Rodada incompleta');
    // The short round first: the shape of every round after it is wrong.
    expect(() => validate([rounds[10], ...rounds.slice(0, 10)])).toThrow('Rodada incompleta');
  });
});

function draw12on2(randomSeed: number, players = roster()): Round[] {
  const service = new ScheduleService();
  service.random = seededRandom(randomSeed);
  return service.generate(players, 12, 2, 9, true, 'single');
}

describe('the Super 12 short table on 2 courts (single rotation, 9 rounds)', () => {
  it('draws 9 rounds of 2 matches, and lists the 4 who rest in each', () => {
    fc.assert(
      fc.property(seed, (s) => {
        const everyone = roster().map((player) => player.id);
        const rounds = draw12on2(s);
        expect(rounds.map((round) => round.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
        for (const round of rounds) {
          expect(round.matches.map((match) => match.court)).toEqual([1, 2]);
          expect(round.matches.map((match) => match.id)).toEqual([1, 2].map((court) => `r${round.number}-m${court}`));
          const playing = playersOf(round);
          expect(new Set(playing).size).toBe(8);
          expect(round.restingPlayerIds).toHaveLength(4);
          expect([...playing, ...round.restingPlayerIds].sort()).toEqual([...everyone].sort());
        }
      }),
      { numRuns: RUNS },
    );
  });

  it('pairs every man with every woman exactly once, and gives every athlete 6 matches whatever the roster order', () => {
    fc.assert(
      fc.property(seed, fc.shuffledSubarray(roster(), { minLength: 12, maxLength: 12 }), (s, players) => {
        const male = new Set(players.filter((player) => player.gender === 'male').map((player) => player.id));
        const partners = new Map<string, number>();
        const played = new Map<string, number>();
        for (const round of draw12on2(s, players))
          for (const match of round.matches) {
            for (const team of [match.teamA, match.teamB]) {
              expect(male.has(team[0])).not.toBe(male.has(team[1]));
              partners.set(key(...team), (partners.get(key(...team)) ?? 0) + 1);
            }
            for (const id of [...match.teamA, ...match.teamB]) played.set(id, (played.get(id) ?? 0) + 1);
          }
        expect(partners.size).toBe(36);
        expect([...partners.values()].every((count) => count === 1)).toBe(true);
        expect([...played.values()]).toEqual(Array(12).fill(6));
      }),
      { numRuns: RUNS },
    );
  });

  // 2 cycles (6 matches each, 4 athletes per match) fill 3 rounds of 2 matches, so everybody has played 2 rounds of
  // every 3: the milestones are the block ends, and the schedule shows no other round where all counts are equal.
  it('has everybody at the same number of matches at the end of every block of 3 rounds, and at no other round', () => {
    fc.assert(
      fc.property(seed, (s) => {
        const rounds = draw12on2(s);
        expect(milestones(rounds, roster())).toEqual([3, 6, 9]);
        for (const block of [0, 3, 6]) {
          const inBlock = rounds.slice(block, block + 3).flatMap(playersOf);
          expect(Array.from(new Set(inBlock)).every((id) => inBlock.filter((other) => other === id).length === 2)).toBe(
            true,
          );
          expect(new Set(inBlock).size).toBe(12);
        }
      }),
      { numRuns: RUNS },
    );
  });

  // The search keeps the best layout it finds; over 300 seeds it met 58 to 66 of the 66 pairs, repeated at most 3 and
  // never made an athlete play more than 4 rounds in a row. The floors are looser, and the seeds are fixed (not flaky).
  it('meets most of the 66 pairs of athletes as opponents, repeats none more than 3 times and keeps the streaks short', () => {
    for (let s = 1; s <= 30; s++) {
      const rounds = draw12on2(s);
      const counts = opponentCounts(rounds);
      expect(counts.size).toBeGreaterThanOrEqual(56);
      expect(Math.max(...counts.values())).toBeLessThanOrEqual(3);
      let backToBack = 0;
      for (const { id } of roster()) {
        let run = 0;
        for (const round of rounds) {
          run = playersOf(round).includes(id) ? run + 1 : 0;
          expect(run).toBeLessThanOrEqual(4);
          if (run > 1) backToBack++;
        }
      }
      expect(backToBack).toBeLessThanOrEqual(40);
    }
  });

  it('is the same draw for the same seed, and a different one for another', () => {
    expect(draw12on2(7)).toEqual(draw12on2(7));
    expect(draw12on2(7)).not.toEqual(draw12on2(8));
  });

  it('needs as many men as women', () => {
    const players = roster().map((player, index) => (index === 0 ? { ...player, gender: 'female' as const } : player));
    expect(() => draw12on2(1, players)).toThrow('mesma quantidade');
  });

  it('keeps the Super 12 on 3 courts as it was', () => {
    const rounds = draw(5);
    expect(rounds.map((round) => round.matches.length)).toEqual(Array(6).fill(3));
    expect(milestones(rounds, roster())).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('rejects a schedule whose block ends are not even', () => {
    const service = new ScheduleService();
    const validate = (rounds: Round[]): void =>
      (service as unknown as { validateSchedule: (...args: unknown[]) => void }).validateSchedule(
        roster(),
        12,
        2,
        rounds,
        true,
        'single',
      );
    const rounds = draw12on2(3);
    expect(() => validate(rounds)).not.toThrow();
    // A match of block 1 traded with one of block 2: a block no longer ends even (or an athlete is twice in a round).
    const swapped = structuredClone(rounds);
    [swapped[0].matches[0], swapped[3].matches[0]] = [swapped[3].matches[0], swapped[0].matches[0]];
    expect(() => validate(swapped)).toThrow();
    // A short round: the shape of the table is 2 matches in every round.
    const short = structuredClone(rounds);
    short[2].matches.pop();
    expect(() => validate(short)).toThrow('Rodada incompleta');
  });
});

describe('the equity milestones of the single rotations', () => {
  /** The rounds of a real draw after which everybody has played the same number of matches. */
  function equalAfter(size: 12 | 16, courts: number, rounds: number): number[] {
    const players: Player[] = Array.from({ length: size }, (_, index) => ({
      id: `p${index + 1}`,
      name: `Jogador ${index + 1}`,
      gender: index < size / 2 ? 'male' : 'female',
    }));
    const service = new ScheduleService();
    service.random = seededRandom(7);
    const played = new Map<string, number>();
    return service.generate(players, size, courts, rounds, true, 'single').flatMap((round) => {
      for (const match of round.matches)
        for (const id of [...match.teamA, ...match.teamB]) played.set(id, (played.get(id) ?? 0) + 1);
      return played.size === size && new Set(played.values()).size === 1 ? [round.number] : [];
    });
  }

  it('are the ends of the blocks, as the draw has them', () => {
    expect(singleRotationMilestones(12, 2)).toEqual([3, 6, 9]);
    expect(singleRotationMilestones(16, 2)).toEqual([2, 4, 6, 8, 10, 12, 14, 16]);
    expect(singleRotationMilestones(16, 3)).toEqual([4, 8, 11]);
    expect(equalAfter(12, 2, 9)).toEqual([3, 6, 9]);
    expect(equalAfter(16, 2, 16)).toEqual([2, 4, 6, 8, 10, 12, 14, 16]);
    expect(equalAfter(16, 3, 11)).toEqual([4, 8, 11]);
  });

  it('are none when nobody rests, because every round is one', () => {
    expect(singleRotationMilestones(12, 3)).toEqual([]);
    expect(equalAfter(12, 3, 6)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('the open Super 16 (8 of the 15 partner rounds, the short table shape)', () => {
  const open16 = (): Player[] => roster16().map((player) => ({ ...player, gender: 'male' as const }));
  const drawOpen = (randomSeed: number, courts: 2 | 3, players = open16()): Round[] => {
    const service = new ScheduleService();
    service.random = seededRandom(randomSeed);
    return service.generate(players, 16, courts, courts === 2 ? 16 : 11, false, 'single');
  };

  it('gives every athlete 8 matches with 8 different partners, on 2 and on 3 courts', () => {
    fc.assert(
      fc.property(seed, fc.constantFrom(2 as const, 3 as const), (s, courts) => {
        const rounds = drawOpen(s, courts);
        expect(rounds).toHaveLength(courts === 2 ? 16 : 11);
        const partners = new Map<string, number>();
        const played = new Map<string, number>();
        for (const round of rounds)
          for (const match of round.matches)
            for (const team of [match.teamA, match.teamB]) {
              partners.set(key(...team), (partners.get(key(...team)) ?? 0) + 1);
              for (const id of team) played.set(id, (played.get(id) ?? 0) + 1);
            }
        expect(partners.size).toBe(64);
        expect([...partners.values()].every((count) => count === 1)).toBe(true);
        expect([...played.values()]).toEqual(Array(16).fill(8));
      }),
      { numRuns: RUNS },
    );
  });

  it('has everybody at the same number of matches at the end of every block', () => {
    expect(milestones(drawOpen(3, 2), open16())).toEqual([2, 4, 6, 8, 10, 12, 14, 16]);
    expect(milestones(drawOpen(3, 3), open16())).toEqual(singleRotationMilestones(16, 3));
  });

  // Measured over 100 seeds: 102 to 107 of the 120 pairs met, the same opponent at most 3 times, on 2 and 3 courts.
  it('meets most of the 120 pairs of athletes as opponents, and never the same one more than 3 times', () => {
    for (let s = 1; s <= 10; s++) {
      for (const courts of [2, 3] as const) {
        const counts = opponentCounts(drawOpen(s, courts));
        expect(counts.size).toBeGreaterThanOrEqual(100);
        expect(Math.max(...counts.values())).toBeLessThanOrEqual(3);
      }
    }
  });

  it('is the same draw for the same seed', () => {
    expect(drawOpen(7, 2)).toEqual(drawOpen(7, 2));
  });
});
