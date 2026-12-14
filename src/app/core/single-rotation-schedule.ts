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

/** Which 2 of a cycle's 4 matches share a round (the first two of each list); the rest play in the round after. */
const GROUPINGS = [
  [0, 1, 2, 3],
  [0, 2, 1, 3],
  [0, 3, 1, 2],
];

/**
 * Fewest athletes who would play two rounds in a row, if the cycles were laid out in their best order (each one
 * either way round). Back-to-back only happens between two cycles, so it depends on which matches share a round.
 * `halves[c]` holds the players of the two rounds of cycle c as bit masks. Held-Karp over 8 cycles: small and exact.
 */
function fewestBackToBack(halves: [number, number][]): number {
  const count = halves.length;
  const nodes = count * 2;
  const cost = (from: number, to: number): number => {
    let shared = halves[from >> 1][1 - (from & 1)] & halves[to >> 1][to & 1];
    let total = 0;
    for (; shared; shared &= shared - 1) total++;
    return total;
  };
  const best = new Int32Array((1 << count) * nodes).fill(-1);
  const solve = (visited: number, last: number): number => {
    if (visited === (1 << count) - 1) return 0;
    const slot = visited * nodes + last;
    if (best[slot] >= 0) return best[slot];
    let result = Number.POSITIVE_INFINITY;
    for (let next = 0; next < nodes; next++) {
      if (visited & (1 << (next >> 1))) continue;
      result = Math.min(result, cost(last, next) + solve(visited | (1 << (next >> 1)), next));
    }
    return (best[slot] = result);
  };
  return Math.min(...Array.from({ length: nodes }, (_, first) => solve(1 << (first >> 1), first)));
}

/**
 * Super 16 on 2 courts: each cycle has 4 matches played as 2 rounds of 2. Picks, cycle by cycle, which 2 go first
 * (a few sweeps, keeping a change only when it lowers the back-to-back count) and reorders `orders` to match.
 * shortcut: only the 4-match cycle, the Super 16 on 3 courts brings its own packing.
 */
function groupMatches(orders: number[][], teamIndexes: number[][][]): void {
  const maskOf = (cycle: number, position: number): number =>
    [...teamIndexes[cycle][orders[cycle][position * 2]], ...teamIndexes[cycle][orders[cycle][position * 2 + 1]]].reduce(
      (mask, player) => mask | (1 << player),
      0,
    );
  const choice = orders.map(() => 0);
  const halvesOf = (cycle: number, grouping: number[]): [number, number] => [
    maskOf(cycle, grouping[0]) | maskOf(cycle, grouping[1]),
    maskOf(cycle, grouping[2]) | maskOf(cycle, grouping[3]),
  ];
  const halves = orders.map((_, cycle) => halvesOf(cycle, GROUPINGS[0]));
  let cost = fewestBackToBack(halves);
  for (let sweep = 0; sweep < 3; sweep++) {
    for (let cycle = 0; cycle < orders.length; cycle++) {
      for (let option = 0; option < GROUPINGS.length; option++) {
        const previous = halves[cycle];
        halves[cycle] = halvesOf(cycle, GROUPINGS[option]);
        const candidate = fewestBackToBack(halves);
        if (candidate < cost) {
          cost = candidate;
          choice[cycle] = option;
        } else halves[cycle] = previous;
      }
    }
  }
  orders.forEach((order, cycle) => {
    const arranged = GROUPINGS[choice[cycle]].flatMap((match) => [order[match * 2], order[match * 2 + 1]]);
    order.splice(0, order.length, ...arranged);
  });
}

/**
 * `cycles[c]` holds the teams of cycle c; the search splits it into matches, and the matches fill rounds of `courts`
 * (one round per cycle on the Super 12's 3 courts, two rounds of 2 matches on the Super 16's 2 courts).
 */
export function singleRotationRounds(
  cycles: Team[][],
  players: Player[],
  courts: number,
  random: RandomSource,
): Round[] {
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

  const roundsPerCycle = teamCount / 2 / courts;
  if (roundsPerCycle === 2 && courts === 2) groupMatches(best!.orders, teamIndexes);
  return best!.orders.flatMap((order, cycle): Round[] =>
    Array.from({ length: roundsPerCycle }, (_, part): Round => {
      const number = cycle * roundsPerCycle + part + 1;
      const matches = Array.from({ length: courts }, (_, court): Match => {
        const position = (part * courts + court) * 2;
        return {
          id: `r${number}-m${court + 1}`,
          court: court + 1,
          teamA: cycles[cycle][order[position]],
          teamB: cycles[cycle][order[position + 1]],
          scoreA: null,
          scoreB: null,
        };
      });
      const active = new Set(matches.flatMap((match) => [...match.teamA, ...match.teamB]));
      return { number, matches, restingPlayerIds: players.filter((p) => !active.has(p.id)).map((p) => p.id) };
    }),
  );
}
