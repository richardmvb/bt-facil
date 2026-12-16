import { describe, expect, it } from 'vitest';
import { finalsPreview } from './finals-preview';

const ids = (prefix: string, count: number) => Array.from({ length: count }, (_, index) => `${prefix}${index + 1}`);

describe('finalsPreview', () => {
  it('open, crossed: the direct finals of the top 8 and the quarterfinals of the 8 crossed pairs', () => {
    const preview = finalsPreview({ mixed: false, overall: ids('o', 16), male: [], female: [], pairing: 'crossed' })!;
    expect(preview.direct).toEqual({
      final: [
        ['o1', 'o3'],
        ['o2', 'o4'],
      ],
      third: [
        ['o5', 'o7'],
        ['o6', 'o8'],
      ],
    });
    // D1 = 1+3, D8 = 14+16; D4 = 6+8, D5 = 9+11.
    expect(preview.quarterfinals[0]).toEqual([
      ['o1', 'o3'],
      ['o14', 'o16'],
    ]);
    expect(preview.quarterfinals[1]).toEqual([
      ['o6', 'o8'],
      ['o9', 'o11'],
    ]);
  });

  it('open, seeded draw: the 8 best head the pairs and the partners are left to the draw', () => {
    const preview = finalsPreview({
      mixed: false,
      overall: ids('o', 24),
      male: [],
      female: [],
      pairing: 'seededDraw',
    })!;
    expect(preview.quarterfinals.map(([a, b]) => [a[0], b[0]])).toEqual([
      ['o1', 'o8'],
      ['o4', 'o5'],
      ['o2', 'o7'],
      ['o3', 'o6'],
    ]);
    expect(preview.quarterfinals.flat().every((pair) => pair[1] === null)).toBe(true);
  });

  it('mixed: men with women by place, in both formats', () => {
    const preview = finalsPreview({
      mixed: true,
      overall: [],
      male: ids('m', 8),
      female: ids('w', 8),
      pairing: 'crossed',
    })!;
    expect(preview.direct.final).toEqual([
      ['m1', 'w1'],
      ['m2', 'w2'],
    ]);
    expect(preview.quarterfinals[0]).toEqual([
      ['m1', 'w1'],
      ['m8', 'w8'],
    ]);
  });

  it('is null when the knockout cannot be made', () => {
    expect(finalsPreview({ mixed: false, overall: ids('o', 12), male: [], female: [], pairing: 'crossed' })).toBeNull();
    expect(
      finalsPreview({ mixed: true, overall: [], male: ids('m', 6), female: ids('w', 6), pairing: 'crossed' }),
    ).toBeNull();
  });

  it('semifinals: D1 x D4 and D2 x D3 of 4 pairs, crossed, seeded draw or per gender', () => {
    const crossed = finalsPreview({ mixed: false, overall: ids('o', 16), male: [], female: [], pairing: 'crossed' })!;
    // D1 = 1+3, D4 = 6+8, D2 = 2+4, D3 = 5+7.
    expect(crossed.semifinals).toEqual([
      [
        ['o1', 'o3'],
        ['o6', 'o8'],
      ],
      [
        ['o2', 'o4'],
        ['o5', 'o7'],
      ],
    ]);
    const drawn = finalsPreview({ mixed: false, overall: ids('o', 16), male: [], female: [], pairing: 'seededDraw' })!;
    expect(drawn.semifinals[0]).toEqual([
      ['o1', null],
      ['o4', null],
    ]);
    const perGender = finalsPreview({
      mixed: true,
      overall: [],
      male: ids('m', 8),
      female: ids('w', 8),
      pairing: 'crossed',
    })!;
    expect(perGender.semifinals[1]).toEqual([
      ['m2', 'w2'],
      ['m3', 'w3'],
    ]);
  });
});
