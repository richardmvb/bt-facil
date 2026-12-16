import type { Match, Player, Round } from './models';
import { type RandomSource, shuffled } from './schedule-shuffle';

type Team = [string, string];

/**
 * The single rotation: every athlete plays once with each person of the other gender (the open Super 16 uses the same
 * shape with 8 of its 15 partner rounds, so nobody's partner repeats). A cycle (everybody plays once,
 * with a new partner) has `size / 2` teams. A block is the run of rounds that holds a whole number of cycles, so at
 * its end everybody has played the same number of matches (the equity milestone).
 *
 * `shape[b][r]` is how many matches round r of block b has. The Super 16 on 3 courts does not fit its 4-match cycles
 * in 3 courts, so its blocks hold 3, 3 and 2 cycles, in rounds of [3,3,3,3], [3,3,3,3] and [3,3,2]. The Super 12 on 2
 * courts has 3 blocks of 2 cycles (6 matches), in 3 rounds of 2 matches: everybody plays 2 of the 3 rounds of a block.
 */
export function singleRotationShape(size: number, courts: number): number[][] {
  if (size === 12)
    return courts === 2 ? Array.from({ length: 3 }, () => [2, 2, 2]) : Array.from({ length: 6 }, () => [3]);
  if (courts !== 3) return Array.from({ length: 8 }, () => [2, 2]);
  return [
    [3, 3, 3, 3],
    [3, 3, 3, 3],
    [3, 3, 2],
  ];
}

/**
 * The rounds after which everybody has played the same number of matches (the ends of the blocks of the shape, which
 * `validateSchedule` checks in every draw). Empty when nobody rests, because then every round is one.
 */
export function singleRotationMilestones(size: number, courts: number): number[] {
  let end = 0;
  const ends = singleRotationShape(size, courts).map((block) => (end += block.length));
  return ends.length < end ? ends : [];
}

/** Every athlete's matches in one block: the block's matches times 4 athletes, over the roster. */
export function playsPerBlock(block: number[], size: number): number {
  return (block.reduce((sum, matches) => sum + matches, 0) * 4) / size;
}

/**
 * One search lays out the rounds (which teams share a round, and the order of the rounds inside a block) and pairs
 * the teams of each round into matches. It has a fixed budget and keeps the best result, so the draw takes the same
 * short time on every device and does not insist on every pair meeting (a Super 12 has 72 opponent slots for 66
 * pairs). Only laying out a block can fail (after 200 tries), and then the draw reports an error.
 */
const RESTARTS = 4;
const STEPS = 6000;
/** Last, only the order of the rounds and blocks changes (the matches stay), so the opponents are not touched. */
const POLISH_STEPS = 3000;
/** Rounds in a row an athlete may play before it costs. */
const STREAK_LIMIT = 4;
const STREAK_COST = 100;
const BACK_TO_BACK_COST = 1;
const COLOUR_NODE_LIMIT = 4000;
const COLOUR_ATTEMPTS = 200;

/** One opponent pair: not yet met is worth a lot, a second meeting a little, and every extra one more. */
function pairCost(count: number): number {
  return count === 0 ? 6 : count === 1 ? 0 : 3 * (count - 1) ** 2;
}

/**
 * Splits a block's teams into rounds of the given sizes so that nobody is in two teams of one round, by a randomised
 * depth-first search (a few restarts bound the work), or null when none finds one. `teamMask[t]` holds the two
 * athletes of team t as bits.
 */
function colourBlock(teams: number[], teamMask: number[], sizes: number[], random: RandomSource): number[][] | null {
  for (let attempt = 0; attempt < COLOUR_ATTEMPTS; attempt++) {
    const rounds = sizes.map((): number[] => []);
    const masks = sizes.map(() => 0);
    let nodes = 0;
    const place = (order: number[], index: number): boolean => {
      if (index === order.length) return true;
      if (++nodes > COLOUR_NODE_LIMIT) return false;
      for (const round of shuffled([...sizes.keys()], random)) {
        const team = order[index];
        if (rounds[round].length === sizes[round] || masks[round] & teamMask[team]) continue;
        rounds[round].push(team);
        masks[round] |= teamMask[team];
        if (place(order, index + 1)) return true;
        rounds[round].pop();
        masks[round] &= ~teamMask[team];
      }
      return false;
    };
    if (place(shuffled(teams, random), 0)) return rounds;
  }
  return null;
}

export function singleRotationRounds(
  cycles: Team[][],
  players: Player[],
  shape: number[][],
  random: RandomSource,
): Round[] | null {
  const playerCount = players.length;
  const indexOf = new Map(players.map((player, index) => [player.id, index]));

  // Teams of each block: whole cycles, in a random order (nothing else tells the cycles apart).
  const teamNames: Team[] = [];
  const teamMask: number[] = [];
  const blockTeams: number[][] = [];
  let nextCycle = 0;
  const cycleOrder = shuffled(cycles, random);
  for (const block of shape) {
    const ids: number[] = [];
    for (const cycle of cycleOrder.slice(nextCycle, (nextCycle += playsPerBlock(block, playerCount)))) {
      for (const team of cycle) {
        ids.push(teamNames.length);
        teamNames.push(team);
        teamMask.push((1 << indexOf.get(team[0])!) | (1 << indexOf.get(team[1])!));
      }
    }
    blockTeams.push(ids);
  }
  const roundCount = shape.reduce((sum, block) => sum + block.length, 0);
  const sizes: number[] = [];
  const blockRounds: number[][] = shape.map((block) =>
    block.map((matches) => {
      sizes.push(matches * 2);
      return sizes.length - 1;
    }),
  );
  const maskOf = (teams: number[]): number => teams.reduce((mask, team) => mask | teamMask[team], 0);
  const playerBits = teamMask.map((mask) =>
    Array.from({ length: playerCount }, (_, bit) => bit).filter((bit) => mask & (1 << bit)),
  );

  let best: { cost: number; rounds: number[][] } | null = null;
  for (let restart = 0; restart < RESTARTS; restart++) {
    // `rounds[r]` lists the teams of round r; positions 2k and 2k + 1 face each other.
    const rounds: number[][] = [];
    for (const [block, indexes] of blockRounds.entries()) {
      const coloured = colourBlock(
        blockTeams[block],
        teamMask,
        indexes.map((round) => sizes[round]),
        random,
      );
      if (!coloured) return null;
      coloured.forEach((teams, position) => (rounds[indexes[position]] = teams));
    }
    const masks = rounds.map(maskOf);

    const counts = new Int32Array(playerCount * playerCount);
    let opponentCost = 0;
    const adjustMatch = (first: number, second: number, amount: 1 | -1): void => {
      for (const a of playerBits[first])
        for (const b of playerBits[second]) {
          const slot = Math.min(a, b) * playerCount + Math.max(a, b);
          opponentCost -= pairCost(counts[slot]);
          counts[slot] += amount;
          opponentCost += pairCost(counts[slot]);
        }
    };
    const adjustRound = (round: number, amount: 1 | -1): void => {
      for (let index = 0; index < rounds[round].length; index += 2)
        adjustMatch(rounds[round][index], rounds[round][index + 1], amount);
    };
    const setRound = (round: number, teams: number[]): void => {
      adjustRound(round, -1);
      rounds[round] = teams;
      masks[round] = maskOf(teams);
      adjustRound(round, 1);
    };
    /** Rounds in a row above the limit, then matches played right after another (the back-to-back ones). */
    const restCost = (): number => {
      let total = 0;
      for (let player = 0; player < playerCount; player++) {
        let run = 0;
        for (let round = 0; round < roundCount; round++) {
          if (!((masks[round] >> player) & 1)) run = 0;
          else {
            if (run) total += BACK_TO_BACK_COST + (run >= STREAK_LIMIT ? STREAK_COST : 0);
            run++;
          }
        }
      }
      return total;
    };
    for (let round = 0; round < roundCount; round++) adjustRound(round, 1);
    let restNow = restCost();

    const movable = blockRounds.filter((indexes) => indexes.length > 1);
    /**
     * Moves that keep every match as it is (so the opponents are not touched) and only change who plays when: two
     * rounds of a block trade places, two blocks of the same shape trade places, or two matches of a block trade rounds.
     */
    const reorder = (kind: 'rounds' | 'blocks' | 'matches', keep: (before: number) => boolean): void => {
      const first = movable[Math.floor(random() * movable.length)];
      const second = kind === 'blocks' ? movable[Math.floor(random() * movable.length)] : first;
      const pick = (indexes: number[]): number => indexes[Math.floor(random() * indexes.length)];
      const before = opponentCost + restNow;
      const previousRest = restNow;
      let undo: () => void;
      if (kind === 'matches') {
        const [a, b] = [pick(first), pick(first)];
        const [x, y] = [
          2 * Math.floor((random() * rounds[a].length) / 2),
          2 * Math.floor((random() * rounds[b].length) / 2),
        ];
        const moving = [maskOf(rounds[a].slice(x, x + 2)), maskOf(rounds[b].slice(y, y + 2))];
        if (a === b || masks[a] & ~moving[0] & moving[1] || masks[b] & ~moving[1] & moving[0]) return;
        const swap = (): void => {
          for (const offset of [0, 1])
            [rounds[a][x + offset], rounds[b][y + offset]] = [rounds[b][y + offset], rounds[a][x + offset]];
          masks[a] = maskOf(rounds[a]);
          masks[b] = maskOf(rounds[b]);
        };
        swap();
        undo = swap;
      } else {
        const pairs: [number, number][] =
          kind === 'blocks' ? first.map((round, position) => [round, second[position]]) : [[pick(first), pick(first)]];
        if (pairs.some(([a, b]) => a === b || sizes[a] !== sizes[b])) return;
        const trade = (): void => {
          for (const [a, b] of pairs) {
            [rounds[a], rounds[b]] = [rounds[b], rounds[a]];
            [masks[a], masks[b]] = [masks[b], masks[a]];
          }
        };
        trade();
        undo = trade;
      }
      restNow = restCost();
      if (!keep(before)) {
        undo();
        restNow = previousRest;
      }
    };
    const kinds = ['rounds', 'blocks', 'matches'] as const;
    for (let step = 0; step < STEPS; step++) {
      const temperature = 3 * (1 - step / STEPS) + 0.05;
      const accept = (before: number): boolean => {
        const after = opponentCost + restNow;
        return after <= before || random() < Math.exp((before - after) / temperature);
      };
      const move = random();

      if (!movable.length || move < 0.4) {
        // Another pairing inside one round.
        const round = Math.floor(random() * roundCount);
        const teams = rounds[round];
        const first = Math.floor(random() * teams.length);
        const second = Math.floor(random() * teams.length);
        if (first >> 1 === second >> 1) continue;
        const before = opponentCost + restNow;
        const swap = (): void => {
          adjustMatch(teams[first & ~1], teams[first | 1], -1);
          adjustMatch(teams[second & ~1], teams[second | 1], -1);
          [teams[first], teams[second]] = [teams[second], teams[first]];
          adjustMatch(teams[first & ~1], teams[first | 1], 1);
          adjustMatch(teams[second & ~1], teams[second | 1], 1);
        };
        swap();
        if (!accept(before)) swap();
        continue;
      }

      if (move < 0.6) {
        reorder(kinds[Math.floor(random() * 3)], accept);
        continue;
      }
      const before = opponentCost + restNow;
      const previousRest = restNow;

      const indexes = movable[Math.floor(random() * movable.length)];
      const firstRound = indexes[Math.floor(random() * indexes.length)];
      const secondRound = indexes[Math.floor(random() * indexes.length)];
      if (firstRound === secondRound) continue;
      const previousFirst = rounds[firstRound];
      const previousSecond = rounds[secondRound];

      // Teams that share athletes across the two rounds move together (a Kempe chain), so both rounds stay valid;
      // the sizes of the two rounds only stay as they are when the chains moved each way are of the same length.
      const parent = Array.from({ length: playerCount }, (_, player) => player);
      const root = (player: number): number =>
        parent[player] === player ? player : (parent[player] = root(parent[player]));
      for (const team of [...rounds[firstRound], ...rounds[secondRound]])
        parent[root(playerBits[team][0])] = root(playerBits[team][1]);
      // Teams of a round never share athletes, so every chain alternates between the two rounds.
      const balance = new Map<number, number>();
      const count = (team: number, amount: number): void => {
        const chain = root(playerBits[team][0]);
        balance.set(chain, (balance.get(chain) ?? 0) + amount);
      };
      rounds[firstRound].forEach((team) => count(team, -1));
      rounds[secondRound].forEach((team) => count(team, 1));
      const chains = shuffled([...balance.keys()], random);
      const moved = new Set([chains[0]]);
      const diff = balance.get(chains[0])!;
      if (diff !== 0) {
        const partner = chains.find((chain) => chain !== chains[0] && balance.get(chain) === -diff);
        if (partner === undefined) continue;
        moved.add(partner);
      }
      const leaving = (round: number[]): number[] =>
        round.map((_, position) => position).filter((position) => moved.has(root(playerBits[round[position]][0])));
      const outOfFirst = leaving(rounds[firstRound]);
      const outOfSecond = leaving(rounds[secondRound]);
      const nextFirst = [...rounds[firstRound]];
      const nextSecond = [...rounds[secondRound]];
      outOfFirst.forEach((position, index) => (nextFirst[position] = previousSecond[outOfSecond[index]]));
      outOfSecond.forEach((position, index) => (nextSecond[position] = previousFirst[outOfFirst[index]]));
      setRound(firstRound, nextFirst);
      setRound(secondRound, nextSecond);
      restNow = restCost();
      if (!accept(before)) {
        setRound(firstRound, previousFirst);
        setRound(secondRound, previousSecond);
        restNow = previousRest;
      }
    }
    for (let step = 0; movable.length && step < POLISH_STEPS; step++)
      reorder(kinds[Math.floor(random() * 3)], (before) => opponentCost + restNow <= before);
    const cost = opponentCost + restNow;
    if (!best || cost < best.cost) best = { cost, rounds: rounds.map((teams) => [...teams]) };
  }

  return best!.rounds.map((teams, index): Round => {
    const number = index + 1;
    const matches = Array.from({ length: teams.length / 2 }, (_, court): Match => ({
      id: `r${number}-m${court + 1}`,
      court: court + 1,
      teamA: teamNames[teams[court * 2]],
      teamB: teamNames[teams[court * 2 + 1]],
      scoreA: null,
      scoreB: null,
    }));
    const active = new Set(matches.flatMap((match) => [...match.teamA, ...match.teamB]));
    return { number, matches, restingPlayerIds: players.filter((p) => !active.has(p.id)).map((p) => p.id) };
  });
}
