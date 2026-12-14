import AxeBuilder from '@axe-core/playwright';
import { completeFinalMatches, completeRoundMatches, expect, generateFinals, test } from './support/fixtures';

const roster = (gender: 'M' | 'F', names: string[]): string => names.map((name) => `${name}, ${gender}`).join('\n');

/** The mixed Super 12 with the short table: 6 men and 6 women, each athlete plays once with each of the other gender. */
test.describe('Super 12 misto, tabela curta', () => {
  test('is chosen, drawn, played and finished with the 4 best men and the 4 best women in the finals', async ({
    page,
  }) => {
    test.slow();
    await page.goto('/');
    await page.getByRole('radio', { name: /Duplas mistas/ }).click();
    await expect(page.getByRole('radiogroup', { name: 'Tabela do Super 12 misto' })).toHaveCount(0);
    await page.locator('#setupSize').fill('2');
    const choice = page.getByRole('radiogroup', { name: 'Tabela do Super 12 misto' });
    await expect(choice.getByRole('radio', { name: /Tabela completa/ })).toHaveAttribute('aria-checked', 'true');
    // Only the short table has the time estimate: the full table keeps its summary as it was.
    await expect(page.locator('#setupEstimate')).toHaveCount(0);
    await choice.getByRole('radio', { name: /Tabela curta/ }).click();
    // 6 rounds and the finals, at 20 to 30 minutes each.
    await expect(page.locator('#setupEstimate')).toContainText('Cerca de 2h20 a 3h30');
    await expect(page.locator('#setupEstimate')).toContainText('jogos de 20 a 30 minutos');

    const summary = page.locator('#setupSummary');
    await expect(summary).toContainText('Super 12');
    await expect(summary.getByText('rodadas')).toBeVisible();
    await expect(summary.locator('b').nth(1)).toHaveText('6');
    await expect(summary.locator('b').nth(2)).toHaveText('3');

    await page.getByRole('button', { name: /Adicionar jogadores/ }).click();
    await page.getByRole('button', { name: /Adicionar em lote/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Adicionar participantes em lote' });
    await dialog
      .getByRole('textbox', { name: 'Lista de participantes' })
      .fill(
        `${roster('M', ['Ana', 'Bruno', 'Caio', 'Diego', 'Edu', 'Fabio'])}\n${roster('F', ['Gabi', 'Hana', 'Iris', 'Julia', 'Kika', 'Lia'])}`,
      );
    await dialog.getByRole('button', { name: 'Gerar prévia' }).click();
    await dialog.getByRole('button', { name: /Adicionar 12 participante/ }).click();
    await page.getByRole('button', { name: /Revisar torneio/ }).click();
    await page.getByRole('button', { name: /Gerar tabela/ }).click();
    await expect(page.getByRole('heading', { name: 'Partidas', exact: true })).toBeVisible();

    // 6 rounds of 3 matches (6 score fields): all 12 athletes play in each one, nobody rests.
    await expect(page.locator('.round-tabs button')).toHaveCount(6);
    await expect(page.locator('input.inline-score')).toHaveCount(6);
    await completeRoundMatches(page);

    await page.getByRole('button', { name: 'Ranking e finais →' }).first().click();
    await expect(page.getByText('6 de 6 jogos').first()).toBeVisible();
    await expect(page.getByText(/^[0-5] de 6 jogos/)).toHaveCount(0);
    // Per gender, 4 places each, like the Super 24 with the direct final.
    await expect(page.getByRole('heading', { name: 'Top 4 classificados' })).toHaveCount(2);
    await expect(page.getByText('Finais mistas disponíveis')).toBeVisible();
    await generateFinals(page);

    await completeFinalMatches(page);
    await expect(page.getByRole('button', { name: 'Finalizar torneio' })).toBeVisible();
    for (const place of ['1º', '2º', '3º', '4º']) {
      await expect(page.getByText(place, { exact: true }).first()).toBeVisible();
    }
  });

  test('on 2 courts it has 9 rounds of 2 matches, and still ends with the 4 + 4 finals', async ({ page }) => {
    test.slow();
    await page.goto('/');
    await page.getByRole('radio', { name: /Duplas mistas/ }).click();
    await page.locator('#setupSize').fill('2');
    await page
      .getByRole('radiogroup', { name: 'Tabela do Super 12 misto' })
      .getByRole('radio', { name: /Tabela curta/ })
      .click();
    // 3 courts stay the default; 2 is a choice that shortens the evening's courts and lengthens the table.
    await expect(page.getByText(/^Escolha 2 quadras para jogar em 9 rodadas/)).toBeVisible();
    await page.locator('#setupCourts').fill('0');
    await expect(page.getByText(/^Tabela curta em 2 quadras: 9 rodadas/)).toBeVisible();
    await expect(page.getByText(/^Escolha 2 quadras/)).toHaveCount(0);
    const summary = page.locator('#setupSummary');
    await expect(summary.locator('b').nth(1)).toHaveText('9');
    await expect(summary.locator('b').nth(2)).toHaveText('2');
    // 9 rounds and the finals: the estimate follows the courts.
    await expect(page.locator('#setupEstimate')).toContainText('Cerca de 3h20 a 5h no total');
    // The page with the 2 courts note has no accessibility violation (the baseline file has no such screen).
    const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(axe.violations.map((violation) => violation.id)).toEqual([]);

    await page.getByRole('button', { name: /Adicionar jogadores/ }).click();
    await page.getByRole('button', { name: /Adicionar em lote/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Adicionar participantes em lote' });
    await dialog
      .getByRole('textbox', { name: 'Lista de participantes' })
      .fill(
        `${roster('M', ['Ana', 'Bruno', 'Caio', 'Diego', 'Edu', 'Fabio'])}\n${roster('F', ['Gabi', 'Hana', 'Iris', 'Julia', 'Kika', 'Lia'])}`,
      );
    await dialog.getByRole('button', { name: 'Gerar prévia' }).click();
    await dialog.getByRole('button', { name: /Adicionar 12 participante/ }).click();
    await page.getByRole('button', { name: /Revisar torneio/ }).click();
    await page.getByRole('button', { name: /Gerar tabela/ }).click();
    await expect(page.getByRole('heading', { name: 'Partidas', exact: true })).toBeVisible();

    // 9 rounds of 2 matches (4 score fields): 8 athletes play in each one and 4 rest.
    await expect(page.locator('.round-tabs button')).toHaveCount(9);
    await expect(page.locator('input.inline-score')).toHaveCount(4);
    await completeRoundMatches(page);

    await page.getByRole('button', { name: 'Ranking e finais →' }).first().click();
    await expect(page.getByText('6 de 6 jogos').first()).toBeVisible();
    await expect(page.getByText(/^[0-5] de 6 jogos/)).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Top 4 classificados' })).toHaveCount(2);
    await expect(page.getByText('Finais mistas disponíveis')).toBeVisible();
    await generateFinals(page);

    await completeFinalMatches(page);
    await expect(page.getByRole('button', { name: 'Finalizar torneio' })).toBeVisible();
    for (const place of ['1º', '2º', '3º', '4º']) {
      await expect(page.getByText(place, { exact: true }).first()).toBeVisible();
    }

    await page
      .getByRole('button', { name: /Ajustes/ })
      .first()
      .click();
    await expect(page.getByText(/^Tabela curta do Super 12 misto em 2 quadras: 9 rodadas/)).toBeVisible();
    await expect(page.getByText(/^Com 2 quadras a tabela curta/)).toHaveCount(0);
    // The milestones are read from the schedule: 3 blocks of 3 rounds on 2 courts.
    await expect(
      page.getByText('Depois das rodadas 3, 6, 9 todos os atletas jogaram o mesmo número de partidas.'),
    ).toBeVisible();
  });

  test('the table is locked once drawn, and Ajustes shows which one it is', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('radio', { name: /Duplas mistas/ }).click();
    await page.locator('#setupSize').fill('2');
    await page
      .getByRole('radiogroup', { name: 'Tabela do Super 12 misto' })
      .getByRole('radio', { name: /Tabela curta/ })
      .click();
    await page.getByRole('button', { name: /Adicionar jogadores/ }).click();
    await page.getByRole('button', { name: /Adicionar em lote/ }).click();
    await page
      .locator('textarea[name=batchPlayers]')
      .fill(
        `${roster('M', ['Ana', 'Bruno', 'Caio', 'Diego', 'Edu', 'Fabio'])}\n${roster('F', ['Gabi', 'Hana', 'Iris', 'Julia', 'Kika', 'Lia'])}`,
      );
    await page.getByRole('button', { name: 'Gerar prévia' }).click();
    await page.getByRole('button', { name: /Adicionar 12 participante/ }).click();
    await page.getByRole('button', { name: /Revisar torneio/ }).click();
    await page.getByRole('button', { name: /Gerar tabela/ }).click();
    await expect(page.getByRole('heading', { name: 'Partidas', exact: true })).toBeVisible();

    await page
      .getByRole('button', { name: /Ajustes/ })
      .first()
      .click();
    const table = page.getByLabel('Tabela do Super 12 misto');
    await expect(table).toBeDisabled();
    await expect(table).toHaveValue(/single/);
    await expect(page.getByText(/Tabela curta do Super 12 misto: 6 rodadas/)).toBeVisible();
    await expect(page.getByText(/algumas parcerias podem se repetir/)).toHaveCount(0);
  });
});
