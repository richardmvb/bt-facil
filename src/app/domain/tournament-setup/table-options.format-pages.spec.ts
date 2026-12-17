import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { DoublesFormat } from '../../core/models';
import { tournamentState } from '../../testing/tournament-state';
import { withDoublesFormat } from './setup-rules';
import { type TableOption, tableOptions, withTableSize } from './table-options';

/**
 * The format pages (public/formatos/<slug>/index.html) are plain HTML written by hand, so their numbers are checked
 * here against the tables the setup offers. A list item or example table names its table with `data-doubles`,
 * `data-size` and `data-table` (the option id); every number in it carries `data-n` with the field it shows.
 */
// Specs run from the workspace root (ng test), so the repo root is the working directory.
const SLUGS = ['super-8', 'super-12', 'super-16', 'super-misto', 'grupos', 'duplas-fixas'];
const pages = SLUGS.map((slug): [string, Document] => [
  slug,
  new DOMParser().parseFromString(
    readFileSync(join(process.cwd(), 'public/formatos', slug, 'index.html'), 'utf8'),
    'text/html',
  ),
]);

function optionOf(element: Element): { option: TableOption; size: number; mixed: boolean } {
  const doubles = element.getAttribute('data-doubles') as DoublesFormat;
  const size = Number(element.getAttribute('data-size'));
  const id = element.getAttribute('data-table');
  const state = withTableSize(withDoublesFormat(tournamentState(), doubles), size);
  const option = state.size === size ? tableOptions(state).find((candidate) => candidate.id === id) : undefined;
  if (!option) throw new Error(`No ${doubles} table ${id} for ${size} athletes`);
  return { option, size, mixed: doubles === 'mixed' };
}

/** "3", or a run of court choices as "2 a 5". */
function courtsText(choices: number[]): string {
  const sorted = [...choices].sort((a, b) => a - b);
  return sorted.length === 1 ? `${sorted[0]}` : `${sorted[0]} a ${sorted[sorted.length - 1]}`;
}

function expectedNumbers(option: TableOption, size: number): Record<string, string> {
  const groupSize = option.groupSize ?? 4;
  return {
    athletes: `${size}`,
    courts: courtsText(option.courtChoices),
    rounds: `${option.rounds}`,
    matches: `${option.matchesPerAthlete}`,
    resting: `${option.resting}`,
    groups: `${size / groupSize}`,
    groupSize: `${groupSize}`,
    restingPerGroup: `${groupSize - 4}`,
    pairs: `${size / 2}`,
  };
}

describe.each(pages)('the format page %s', (_slug, page) => {
  it('shows the numbers of the tables the setup offers', () => {
    const tables = [...page.querySelectorAll('.numbers [data-table]')];
    expect(tables.length).toBeGreaterThan(0);
    for (const table of tables) {
      const { option, size } = optionOf(table);
      const expected = expectedNumbers(option, size);
      const shown = [...table.querySelectorAll('[data-n]')].map((element) => [
        element.getAttribute('data-n') ?? '',
        element.textContent?.trim(),
      ]);
      const fields = new Set(shown.map(([field]) => field));
      for (const field of ['athletes', 'courts', 'rounds', 'matches']) expect(fields, option.id).toContain(field);
      expect(fields.has('resting') || fields.has('restingPerGroup'), option.id).toBe(true);
      for (const [field, text] of shown) expect(text, `${option.id} ${field}`).toBe(expected[field]);
    }
    // Every number sits inside a table it can be checked against.
    expect(page.querySelectorAll('[data-n]').length).toBe(page.querySelectorAll('[data-table] [data-n]').length);
  });

  it('shows a valid round of that table as its example', () => {
    const example = page.querySelectorAll('table[data-example]');
    expect(example).toHaveLength(1);
    const { option, size, mixed } = optionOf(example[0]);
    const rows = [...example[0].querySelectorAll('tbody tr')];
    expect(rows).toHaveLength(option.courts);

    const athletes = [...example[0].querySelectorAll('[data-a]')].map((element) => element.textContent?.trim());
    expect(new Set(athletes).size).toBe(athletes.length);
    expect(athletes).toHaveLength(size);

    for (const row of rows) {
      const teams = [...row.querySelectorAll('td')].filter((cell) => cell.querySelector('[data-a]'));
      expect(teams).toHaveLength(2);
      for (const team of teams) {
        const genders = [...team.querySelectorAll('[data-a]')].map((element) => element.getAttribute('data-g'));
        expect(genders).toHaveLength(2);
        if (mixed) expect(genders.sort()).toEqual(['f', 'm']);
      }
    }

    const resting = example[0].querySelectorAll('tfoot [data-a]').length;
    const groups = rows.map((row) => row.getAttribute('data-group')).filter((group) => group !== null);
    if (groups.length) {
      // Groups: every group plays one match a round, and in groups of 5 one athlete of each rests.
      const groupSize = option.groupSize ?? 4;
      expect(groups).toHaveLength(rows.length);
      expect(new Set(groups).size).toBe(size / groupSize);
      expect(resting).toBe((size / groupSize) * (groupSize - 4));
    } else {
      expect(resting).toBe(option.resting);
    }
  });
});

describe('the fixed pairs page', () => {
  const page = pages.find(([slug]) => slug === 'duplas-fixas')?.[1];

  it('says every pair meets every other once and that mixed pairs have the same numbers', () => {
    for (const table of page?.querySelectorAll('.numbers [data-table]') ?? []) {
      const { option, size } = optionOf(table);
      expect(option.matchesPerAthlete).toBe(size / 2 - 1);
      const mixed = tableOptions(withTableSize(withDoublesFormat(tournamentState(), 'mixed'), size));
      expect(mixed.find((candidate) => candidate.id === option.id)).toEqual(option);
    }
  });
});
