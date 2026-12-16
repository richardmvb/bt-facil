import type { FinalsPairing } from '../../core/models';
import { pairQualifiers } from './qualifier-pairs';

/** A pair of the example; the second id is null when the partner comes from the seeded draw. */
export type PreviewPair = readonly [string, string | null];
type PreviewMatch = readonly [PreviewPair, PreviewPair];

/** Both finals formats with this tournament's ranking now, for "Ver exemplo". */
export interface FinalsPreview {
  direct: { final: PreviewMatch; third: PreviewMatch };
  /** Semifinal and final: D1 x D4 and D2 x D3 of 4 pairs. */
  semifinals: readonly PreviewMatch[];
  /** In bracket order: D1 x D8, D4 x D5 (one semifinal), then D2 x D7, D3 x D6 (the other). */
  quarterfinals: readonly PreviewMatch[];
}

export interface FinalsPreviewInput {
  /** Men with women by place; otherwise the overall ranking makes the pairs. */
  mixed: boolean;
  /** Player ids in ranking order. */
  overall: readonly string[];
  male: readonly string[];
  female: readonly string[];
  pairing: FinalsPairing;
}

/**
 * The finals each format would make from the ranking as it is: the same pairs `FinalsService` makes (`create`,
 * `createMixedDirect`, `createKnockout`), except that the seeded draw leaves the partners open. Null without 16 athletes
 * (8 per gender in mixed), because then there is no choice to explain.
 */
export function finalsPreview(input: FinalsPreviewInput): FinalsPreview | null {
  const { mixed, overall, male, female } = input;
  if (mixed ? male.length < 8 || female.length < 8 : overall.length < 16) return null;
  const pairs: PreviewPair[] = mixed
    ? Array.from({ length: 8 }, (_, index): PreviewPair => [male[index], female[index]])
    : input.pairing === 'seededDraw'
      ? overall.slice(0, 8).map((head): PreviewPair => [head, null])
      : pairQualifiers(overall.slice(0, 16), 'crossed', () => 0);
  const four: PreviewPair[] = mixed
    ? pairs.slice(0, 4)
    : input.pairing === 'seededDraw'
      ? overall.slice(0, 4).map((head): PreviewPair => [head, null])
      : pairQualifiers(overall.slice(0, 8), 'crossed', () => 0);
  const direct = mixed
    ? { final: [pairs[0], pairs[1]] as const, third: [pairs[2], pairs[3]] as const }
    : {
        final: [
          [overall[0], overall[2]],
          [overall[1], overall[3]],
        ] as const,
        third: [
          [overall[4], overall[6]],
          [overall[5], overall[7]],
        ] as const,
      };
  return {
    direct,
    semifinals: [
      [four[0], four[3]],
      [four[1], four[2]],
    ],
    quarterfinals: [
      [pairs[0], pairs[7]],
      [pairs[3], pairs[4]],
      [pairs[1], pairs[6]],
      [pairs[2], pairs[5]],
    ],
  };
}
