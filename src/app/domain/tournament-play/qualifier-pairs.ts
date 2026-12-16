import type { FinalsPairing } from '../../core/models';
import { shuffledOrder } from './tie-draw';

/**
 * The pairs of a bracket, D1 onwards, from the qualifiers in seed order: the 8 of an open semifinal and final (4 pairs), the 12
 * of the 20-player finals (6 pairs) or the 16 of an open knockout (8 pairs). Crossed: 1+3, 2+4, 5+7, 6+8, and so on. Seeded draw: each of the best half is
 * the head of a pair (in seed order) and gets a partner drawn among the other half. The randomness is injected.
 */
export function pairQualifiers(
  seeding: readonly string[],
  pairing: FinalsPairing,
  randomInt: (maxExclusive: number) => number,
): [string, string][] {
  if (![8, 12, 16].includes(seeding.length)) throw new Error('A chave exige oito, doze ou dezesseis classificados.');
  const half = seeding.length / 2;
  if (pairing === 'crossed') {
    return Array.from({ length: half }, (_, pair): [string, string] => {
      const index = 4 * Math.floor(pair / 2) + (pair % 2);
      return [seeding[index], seeding[index + 2]];
    });
  }
  const partners = shuffledOrder(seeding.slice(half), randomInt);
  return seeding.slice(0, half).map((head, index): [string, string] => [head, partners[index]]);
}
