import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import {
  completeFinalMatches,
  completeRoundMatches,
  expect,
  generateFinals,
  openRanking,
  test,
} from './support/fixtures';

const roster = (gender: 'M' | 'F', names: string[]): string => names.map((name) => `${name}, ${gender}`).join('\n');

interface Stored {
  mixedFinalPairs?: string;
  players: { id: string; gender: string }[];
  finals: { matches: { finalKind: string; teamA: string[]; teamB: string[] }[] };
}

const stored = (page: Page): Promise<Stored> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('setpoint.tournament.v1') ?? '{}') as Stored);

/** The mixed Super 8 (full table): 4 men and 4 women. Its finals pairs are one man and one woman, whoever wins. */
test.describe('Super 8 misto: final com duplas de um homem e uma mulher', () => {
  test('is drawn, played and finished, and every finals pair has one man and one woman', async ({ page }) => {
    test.slow();
    await page.goto('/');
    await page.getByRole('radio', { name: /Duplas mistas/ }).click();
    await page.getByRole('button', { name: /Adicionar jogadores/ }).click();
    await page.getByRole('button', { name: /Adicionar em lote/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Adicionar participantes em lote' });
    await dialog
      .getByRole('textbox', { name: 'Lista de participantes' })
      .fill(`${roster('M', ['Ana', 'Bruno', 'Caio', 'Diego'])}\n${roster('F', ['Iris', 'Julia', 'Kika', 'Lia'])}`);
    await dialog.getByRole('button', { name: 'Gerar prévia' }).click();
    await dialog.getByRole('button', { name: /Adicionar 8 participante/ }).click();
    await page.getByRole('button', { name: /Revisar torneio/ }).click();
    await page.getByRole('button', { name: /Gerar tabela/ }).click();
    await expect(page.getByRole('heading', { name: 'Partidas', exact: true })).toBeVisible();
    expect((await stored(page)).mixedFinalPairs).toBe('perGender');

    await completeRoundMatches(page);
    await page.getByRole('button', { name: 'Ir para as finais →' }).first().click();
    await openRanking(page);
    await expect(page.getByRole('heading', { name: 'Top 4 classificados' })).toHaveCount(2);
    await generateFinals(page);
    await expect(page.getByText('Finais diretas geradas com os quatro melhores de cada categoria.')).toBeVisible();

    const { players, finals } = await stored(page);
    const gender = new Map(players.map((player) => [player.id, player.gender]));
    const pairs = finals.matches.flatMap((match) => [match.teamA, match.teamB]);
    expect(finals.matches.map((match) => match.finalKind)).toEqual(['championship', 'third-place']);
    expect(pairs).toHaveLength(4);
    for (const pair of pairs) expect(pair.map((id) => gender.get(id)).sort()).toEqual(['female', 'male']);

    await completeFinalMatches(page);
    await expect(page.getByRole('button', { name: 'Finalizar torneio' })).toBeVisible();
  });

  test('a mixed Super 8 drawn by the previous release keeps its overall top 8 for its finals', async ({ page }) => {
    // Fixture v1 played to the end of the rounds, made mixed: it has no stamp, as every tournament drawn before has.
    const state = JSON.parse(
      readFileSync(join(__dirname, '..', 'tests', 'fixtures', 'persisted', 'tournament', 'v1.json'), 'utf8'),
    ) as Record<string, unknown> & { rounds: { matches: object[] }[]; players: object[] };
    state.players.forEach((player, at) => Object.assign(player, { gender: at < 4 ? 'male' : 'female' }));
    let index = 0;
    for (const round of state.rounds)
      for (const match of round.matches) Object.assign(match, { scoreA: 4, scoreB: index++ % 4 });
    await page.addInitScript(
      (value: string) => {
        if (!localStorage.getItem('setpoint.tournament.v1')) localStorage.setItem('setpoint.tournament.v1', value);
      },
      JSON.stringify({ ...state, doublesFormat: 'mixed' }),
    );
    await page.goto('/');
    await page
      .getByRole('button', { name: /Finais/ })
      .first()
      .click();
    await page.getByRole('button', { name: 'Gerar finais' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Finais', exact: true })).toBeVisible();
    await expect(page.getByText('Finais geradas com base nos oito primeiros do ranking.')).toBeVisible();
    expect((await stored(page)).mixedFinalPairs).toBeUndefined();
  });
});
