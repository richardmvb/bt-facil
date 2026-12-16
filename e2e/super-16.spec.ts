import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  completeFinalMatches,
  completeRoundMatches,
  expect,
  generateFinals,
  openFinals,
  openRanking,
  test,
} from './support/fixtures';
import { openTableRules } from './support/settings';

const roster = (gender: 'M' | 'F', names: string[]): string => names.map((name) => `${name}, ${gender}`).join('\n');

const MIXED_ROSTER = `${roster('M', ['Ana', 'Bruno', 'Caio', 'Diego', 'Edu', 'Fabio', 'Gil', 'Hugo'])}\n${roster('F', ['Iris', 'Julia', 'Kika', 'Lia', 'Mara', 'Nina', 'Olga', 'Paula'])}`;

/** Adds the 16 athletes in one batch (8 men and 8 women by default), goes through the review and draws the table. */
async function enrolAndDraw(page: Page, list = MIXED_ROSTER): Promise<void> {
  await page.getByRole('button', { name: /Adicionar jogadores/ }).click();
  await page.getByRole('button', { name: /Adicionar em lote/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Adicionar participantes em lote' });
  await dialog.getByRole('textbox', { name: 'Lista de participantes' }).fill(list);
  await dialog.getByRole('button', { name: 'Gerar prévia' }).click();
  await dialog.getByRole('button', { name: /Adicionar 16 participante/ }).click();
  await page.getByRole('button', { name: /Revisar torneio/ }).click();
  await page.getByRole('button', { name: /Gerar tabela/ }).click();
  await expect(page.getByRole('heading', { name: 'Partidas', exact: true })).toBeVisible();
}

async function playToThePodium(page: Page): Promise<void> {
  await completeRoundMatches(page);
  await page.getByRole('button', { name: 'Ir para as finais →' }).first().click();
  await openRanking(page);
  await expect(page.getByText('8 de 8 jogos').first()).toBeVisible();
  await expect(page.getByText(/^[0-7] de 8 jogos/)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Top 4 classificados' })).toHaveCount(2);
  await openFinals(page);
  await expect(page.getByText('Finais mistas disponíveis')).toBeVisible();
  await generateFinals(page);

  await completeFinalMatches(page);
  await expect(page.getByRole('button', { name: 'Finalizar torneio' })).toBeVisible();
  for (const place of ['1º', '2º', '3º', '4º']) {
    await expect(page.getByText(place, { exact: true }).first()).toBeVisible();
  }
}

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

    const summary = page.locator('#setupSummary');
    await expect(summary).toContainText('Super 16');
    await expect(summary.locator('b').nth(1)).toHaveText('16');
    await expect(summary.locator('b').nth(2)).toHaveText('2');
    // 16 rounds and the finals, at 20 to 30 minutes each.
    await expect(page.locator('#setupEstimate')).toContainText('Cerca de 5h40 a 8h30 no total');

    await enrolAndDraw(page);

    // 16 rounds of 2 matches (4 score fields): 8 athletes play in each one and 8 rest.
    await expect(page.locator('.round-tabs button')).toHaveCount(16);
    await expect(page.locator('input.inline-score')).toHaveCount(4);
    await playToThePodium(page);
  });

  test('on 3 courts it has 11 rounds, the last with 2 matches, and still ends with the 4 + 4 finals', async ({
    page,
  }) => {
    test.slow();
    await page.goto('/');
    await page.getByRole('radio', { name: /Duplas mistas/ }).click();
    await page.locator('#setupSize').fill('3');
    // The courts are a choice now: 2 is the default, 3 shortens the table.
    await expect(page.getByText(/^Escolha 3 quadras para jogar em 11 rodadas/)).toBeVisible();
    await page.locator('#setupCourts').fill('1');
    await expect(page.getByText(/^Super 16 misto em 3 quadras: 11 rodadas/)).toBeVisible();
    await expect(page.getByText(/^Escolha 3 quadras/)).toHaveCount(0);
    const summary = page.locator('#setupSummary');
    await expect(summary.locator('b').nth(1)).toHaveText('11');
    await expect(summary.locator('b').nth(2)).toHaveText('3');
    await expect(page.locator('#setupEstimate')).toContainText('Cerca de 4h a 6h no total');
    // The page with the 3 courts note has no accessibility violation (the baseline file has no such screen).
    const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(axe.violations.map((violation) => violation.id)).toEqual([]);

    await enrolAndDraw(page);
    const rounds = page.locator('.round-tabs button');
    await expect(rounds).toHaveCount(11);
    // 3 matches (6 score fields) in every round but the last, which has 2 (4 fields).
    await rounds.first().click();
    await expect(page.locator('input.inline-score')).toHaveCount(6);
    await rounds.last().click();
    await expect(page.locator('input.inline-score')).toHaveCount(4);

    await playToThePodium(page);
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
    await openTableRules(page);
    await expect(
      page.getByText(/^Super 16 misto: 16 rodadas em 2 quadras; a cada rodada 8 atletas jogam/),
    ).toBeVisible();
    await expect(page.getByText(/algumas parcerias podem se repetir/)).toHaveCount(0);
    await expect(
      page.getByText(
        'Depois das rodadas 2, 4, 6, 8, 10, 12, 14, 16 todos os atletas jogaram o mesmo número de partidas.',
      ),
    ).toBeVisible();
  });
});

/** The open Super 16: 16 athletes of one category, the same short table (8 matches, 8 different partners), top 8 finals. */
test.describe('Super 16 aberto', () => {
  test('is chosen, drawn on 3 courts, played and finished with the usual finals of the overall top 8', async ({
    page,
  }) => {
    test.slow();
    await page.goto('/');
    // Open doubles: 8, 10, 12, 16, 24.
    await page.locator('#setupSize').fill('3');
    await expect(page.getByText(/^Super 16: 16 rodadas em 2 quadras/)).toBeVisible();
    await page.locator('#setupCourts').fill('1');
    await expect(page.getByText(/^Super 16 em 3 quadras: 11 rodadas/)).toBeVisible();
    const summary = page.locator('#setupSummary');
    await expect(summary).toContainText('Super 16');
    await expect(summary.locator('b').nth(1)).toHaveText('11');
    await expect(page.locator('#setupEstimate')).toContainText('Cerca de 4h a 6h no total');

    const names = [
      'Ana',
      'Bia',
      'Cris',
      'Duda',
      'Eva',
      'Fê',
      'Gabi',
      'Helô',
      'Iris',
      'Ju',
      'Kika',
      'Lia',
      'Mara',
      'Nina',
      'Olga',
      'Paula',
    ];
    await enrolAndDraw(page, names.join('\n'));
    await expect(page.locator('.round-tabs button')).toHaveCount(11);

    await completeRoundMatches(page);
    await page.getByRole('button', { name: 'Ir para as finais →' }).first().click();
    await openRanking(page);
    await expect(page.getByText('8 de 8 jogos').first()).toBeVisible();
    await expect(page.getByText(/^[0-7] de 8 jogos/)).toHaveCount(0);
    await openFinals(page);
    await expect(page.getByText('Finais mistas disponíveis')).toHaveCount(0);
    await generateFinals(page);
    await completeFinalMatches(page);
    await expect(page.getByRole('button', { name: 'Finalizar torneio' })).toBeVisible();
  });
});
