import { expect, test } from './support/fixtures';

const roster = (gender: 'M' | 'F', names: string[]): string => names.map((name) => `${name}, ${gender}`).join('\n');

/** The cards version of step 1 (docs/start-screen-ab-plan.md): the doubles type, the size and one card per table. */
test.describe('setup, cards version of step 1', () => {
  test.use({ setupCards: true });

  test('a new device gets the cards, picks the 12 mixed table on 2 courts, and draws 9 rounds', async ({ page }) => {
    test.slow();
    await page.goto('/');
    await expect(page.getByRole('radiogroup', { name: 'Escolha a tabela' })).toBeVisible();
    // No tutorial for this screen, and none of the classic controls.
    await expect(page.getByRole('button', { name: 'Ver tutorial' })).toHaveCount(0);
    await expect(page.locator('#setupSummary')).toHaveCount(0);

    await page.getByRole('radio', { name: /Duplas mistas/ }).click();
    await page.locator('#setupSize').fill('2');
    const three = page.getByRole('radio', { name: /Super 12 · 3 quadras/ });
    await expect(three).toHaveAttribute('aria-checked', 'true');
    await expect(three).toContainText('6 rodadas · 6 jogos cada · cerca de 2h20 a 3h30');
    const two = page.getByRole('radio', { name: /Super 12 · 2 quadras/ });
    await expect(two).toContainText('9 rodadas · 6 jogos cada · 4 descansam por rodada · cerca de 3h20 a 5h');
    await two.click();
    await expect(two).toHaveAttribute('aria-checked', 'true');
    // The estimate assumes games up to 6, so the cards set 6 games for the tables that have it.
    await page.getByText('Ajustes avançados').click();
    await expect(page.getByText('6 games para vencer')).toBeVisible();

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
    await expect(page.locator('.round-tabs button')).toHaveCount(9);
  });

  test('size 20 moves to the 20-player groups and keeps the courts as a choice', async ({ page }) => {
    await page.goto('/');
    // Open doubles: 8, 10, 12, 16, 20, 24.
    await page.locator('#setupSize').fill('4');
    await expect(page.getByRole('radio', { name: /5 grupos de 4/ })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('radio', { name: /4 grupos de 5/ })).toBeVisible();
    await expect(page.locator('#setupCourts')).toBeVisible();
  });

  test('switches to the classic screen and back without losing what was chosen', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('radio', { name: /Duplas mistas/ }).click();
    await page.locator('#setupSize').fill('2');
    await page.getByRole('button', { name: 'Usar a tela clássica' }).click();
    await expect(page.locator('#setupSummary')).toContainText('Super 12');
    await expect(page.getByRole('radio', { name: /Duplas mistas/ })).toHaveAttribute('aria-checked', 'true');
    // The choice of screen stays for the next visit (the size is kept in memory until the step is left, as before).
    await page.reload();
    await expect(page.locator('#setupSummary')).toBeVisible();
    await page.getByRole('button', { name: 'Experimentar a tela nova' }).click();
    await expect(page.getByRole('radiogroup', { name: 'Escolha a tabela' })).toBeVisible();
  });
});

test.describe('setup, deploy without the cards', () => {
  test('shows the classic screen with no link to the new one', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#setupSummary')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Experimentar a tela nova' })).toHaveCount(0);
  });
});
