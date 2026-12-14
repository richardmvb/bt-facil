import type { Match, Player, Round } from './models';
import { type RandomSource, shuffled } from './schedule-shuffle';

type Team = [string, string];

/**
 * The single rotation: every athlete plays once with each person of the other gender, so a cycle (everybody plays
 * once, with a new partner) has `size / 2` teams, and the draw only decides who faces whom inside each cycle.
 *
 * A search with a fixed budget keeps the best split it finds, so the draw takes the same short time on every device
 * and never fails: not every pair of athletes can meet (a Super 12 has 72 opponent slots for 66 pairs).
 */
const RESTARTS = 6;
const STEPS = 4000;

/** One opponent pair: not yet met is worth a lot, a second meeting a little, and every extra one more. */
function pairCost(count: number): number {
  return count === 0 ? 6 : count === 1 ? 0 : 3 * (count - 1) ** 2;
}

/** `cycles[c]` holds the teams of cycle c; each cycle is one round, split into matches by the search. */
export function singleRotationRounds(cycles: Team[][], players: Player[], random: RandomSource): Round[] {
  const playerCount = players.length;
  const indexOf = new Map(players.map((player, index) => [player.id, index]));
  const teamIndexes = cycles.map((teams) => teams.map(([a, b]) => [indexOf.get(a)!, indexOf.get(b)!]));
  const teamCount = cycles[0].length;

  let best: { cost: number; orders: number[][] } | null = null;
  for (let restart = 0; restart < RESTARTS; restart++) {
    // `orders[c]` lists the teams of cycle c; positions 2k and 2k + 1 face each other.
    const orders = cycles.map(() =>
      shuffled(
        Array.from({ length: teamCount }, (_, index) => index),
        random,
      ),
    );
    const counts = new Int32Array(playerCount * playerCount);
    let cost = 0;
    const adjust = (cycle: number, match: number, amount: 1 | -1, order: number[]): void => {
      const [a1, a2] = teamIndexes[cycle][order[match * 2]];
      const [b1, b2] = teamIndexes[cycle][order[match * 2 + 1]];
      for (const [x, y] of [
        [a1, b1],
        [a1, b2],
        [a2, b1],
        [a2, b2],
      ]) {
        const slot = Math.min(x, y) * playerCount + Math.max(x, y);
        cost -= pairCost(counts[slot]);
        counts[slot] += amount;
        cost += pairCost(counts[slot]);
      }
    };
    const matchCount = teamCount / 2;
    orders.forEach((order, cycle) => {
      for (let match = 0; match < matchCount; match++) adjust(cycle, match, 1, order);
    });

    for (let step = 0; step < STEPS; step++) {
      const cycle = Math.floor(random() * cycles.length);
      const order = orders[cycle];
      const first = Math.floor(random() * teamCount);
      const second = Math.floor(random() * teamCount);
      const firstMatch = Math.floor(first / 2);
      const secondMatch = Math.floor(second / 2);
      if (firstMatch === secondMatch) continue;

      const swap = (): void => {
        adjust(cycle, firstMatch, -1, order);
        adjust(cycle, secondMatch, -1, order);
        [order[first], order[second]] = [order[second], order[first]];
        adjust(cycle, firstMatch, 1, order);
        adjust(cycle, secondMatch, 1, order);
      };
      const before = cost;
      swap();
      const temperature = 3 * (1 - step / STEPS) + 0.05;
      if (cost > before && random() >= Math.exp((before - cost) / temperature)) swap();
    }
    if (!best || cost < best.cost) best = { cost, orders: orders.map((order) => [...order]) };
  }

  return best!.orders.map((order, cycle): Round => {
    const number = cycle + 1;
    const matches = Array.from({ length: teamCount / 2 }, (_, index): Match => ({
      id: `r${number}-m${index + 1}`,
      court: index + 1,
      teamA: cycles[cycle][order[index * 2]],
      teamB: cycles[cycle][order[index * 2 + 1]],
      scoreA: null,
      scoreB: null,
    }));
    const active = new Set(matches.flatMap((match) => [...match.teamA, ...match.teamB]));
    return { number, matches, restingPlayerIds: players.filter((player) => !active.has(player.id)).map((p) => p.id) };
  });
}
