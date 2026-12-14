import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { completeFinalMatches, completeRoundMatches, expect, generateFinals, test } from './support/fixtures';

const roster = (gender: 'M' | 'F', names: string[]): string => names.map((name) => `${name}, ${gender}`).join('\n');

/** The mixed Super 16: 8 men and 8 women, 16 rounds on 2 courts, each athlete plays once with each of the other gender. */
test.describe('Super 16 misto', () => {
  test('is chosen, drawn, played and finished with the 4 best men and the 4 best women in the finals', async ({
    page,
  }) => {
    test.slow();
    await page.goto('/');
    await page.getByRole('radio', { name: /Duplas mistas/ }).click();
    await expect(page.getByText(/^Super 16 misto: 16 rodadas/)).toHaveCount(0);
    await page.locator('#setupSize').fill('3');
    await expect(page.getByText(/^Super 16 misto: 16 rodadas em 2 quadras/)).toBeVisible();
    // The Super 16 has one table: no choice between a full and a short one.
    await expect(page.getByRole('radiogroup', { name: 'Tabela do Super 12 misto' })).toHaveCount(0);

    const summary = page.locator('#setupSummary');
    await expect(summary).toContainText('Super 16');
    await expect(summary.locator('b').nth(1)).toHaveText('16');
    await expect(summary.locator('b').nth(2)).toHaveText('2');

    await page.getByRole('button', { name: /Adicionar jogadores/ }).click();
    await page.getByRole('button', { name: /Adicionar em lote/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Adicionar participantes em lote' });
    await dialog
      .getByRole('textbox', { name: 'Lista de participantes' })
      .fill(
        `${roster('M', ['Ana', 'Bruno', 'Caio', 'Diego', 'Edu', 'Fabio', 'Gil', 'Hugo'])}\n${roster('F', ['Iris', 'Julia', 'Kika', 'Lia', 'Mara', 'Nina', 'Olga', 'Paula'])}`,
      );
    await dialog.getByRole('button', { name: 'Gerar prévia' }).click();
    await dialog.getByRole('button', { name: /Adicionar 16 participante/ }).click();
    await page.getByRole('button', { name: /Revisar torneio/ }).click();
    await page.getByRole('button', { name: /Gerar tabela/ }).click();
    await expect(page.getByRole('heading', { name: 'Partidas', exact: true })).toBeVisible();

    // 16 rounds of 2 matches (4 score fields): 8 athletes play in each one and 8 rest.
    await expect(page.locator('.round-tabs button')).toHaveCount(16);
    await expect(page.locator('input.inline-score')).toHaveCount(4);
    await completeRoundMatches(page);

    await page.getByRole('button', { name: 'Ranking e finais →' }).first().click();
    await expect(page.getByText('8 de 8 jogos').first()).toBeVisible();
    await expect(page.getByText(/^[0-7] de 8 jogos/)).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Top 4 classificados' })).toHaveCount(2);
    await expect(page.getByText('Finais mistas disponíveis')).toBeVisible();
    await generateFinals(page);

    await completeFinalMatches(page);
    await expect(page.getByRole('button', { name: 'Finalizar torneio' })).toBeVisible();
    for (const place of ['1º', '2º', '3º', '4º']) {
      await expect(page.getByText(place, { exact: true }).first()).toBeVisible();
    }
  });

  test('a Super 16 stored by the previous release (fixture v3) is read, drawn, and Ajustes says what it is', async ({
    page,
  }) => {
    const raw = readFileSync(join(__dirname, '..', 'tests', 'fixtures', 'persisted', 'tournament', 'v3.json'), 'utf8');
    await page.addInitScript((state: string) => {
      if (!localStorage.getItem('setpoint.tournament.v1')) localStorage.setItem('setpoint.tournament.v1', state);
    }, raw);

    await page.goto('/');
    await expect(page.locator('#setupSummary')).toContainText('Super 16');
    await expect(page.getByText(/^Super 16 misto: 16 rodadas em 2 quadras/)).toBeVisible();
    // The page that says what a Super 16 is has no accessibility violation (it is not a screen of the baseline file).
    const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(axe.violations.map((violation) => violation.id)).toEqual([]);
    // The 16 athletes stored with it are all there: the roster is complete, so it can go on to the review.
    await page.getByRole('button', { name: /Adicionar jogadores/ }).click();
    await page.getByRole('button', { name: /Revisar torneio/ }).click();
    await page.getByRole('button', { name: /Gerar tabela/ }).click();
    await expect(page.getByRole('heading', { name: 'Partidas', exact: true })).toBeVisible();
    await expect(page.locator('.round-tabs button')).toHaveCount(16);

    await page
      .getByRole('button', { name: /Ajustes/ })
      .first()
      .click();
    await expect(
      page.getByText(/^Super 16 misto: 16 rodadas em 2 quadras; a cada rodada 8 atletas jogam/),
    ).toBeVisible();
    await expect(page.getByText(/algumas parcerias podem se repetir/)).toHaveCount(0);
  });
});
