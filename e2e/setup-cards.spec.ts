import { expect, test } from './support/fixtures';
import { skipToVariation } from './support/setup-onboarding';

const roster = (gender: 'M' | 'F', names: string[]): string => names.map((name) => `${name}, ${gender}`).join('\n');

/** The onboarding of step 1 (docs/onboarding-plan.md): format, name, variation, behind `setupCardsEnabled`. */
test.describe('setup, the onboarding', () => {
  test.use({ setupCards: true });

  test('SUPER, skip the name, the 12 mixed table on 2 courts: 9 rounds, named after the format and the date', async ({
    page,
  }) => {
    test.slow();
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Que torneio vai ser?' })).toBeVisible();
    // Two big cards and nothing of the classic screen: no Continuar, no tutorial, no summary.
    await expect(page.getByRole('button', { name: /Adicionar jogadores/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Ver tutorial' })).toHaveCount(0);
    await expect(page.locator('#setupSummary')).toHaveCount(0);

    await skipToVariation(page, 'SUPER');
    await expect(page.getByRole('radiogroup', { name: 'Escolha a tabela' })).toBeVisible();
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
    const today = await page.evaluate(() => `${new Date().getDate()}/${new Date().getMonth() + 1}`);
    await expect(page.locator('.callout b')).toHaveText(`Super ${today}`);
    await page.getByRole('button', { name: /Gerar tabela/ }).click();
    await expect(page.getByRole('heading', { name: 'Partidas', exact: true })).toBeVisible();
    await expect(page.locator('.round-tabs button')).toHaveCount(9);
  });

  test('GRUPOS with a typed name: open 20 shows only group sizes, the group size choice and the courts', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /GRUPOS/ }).click();
    await expect(page.getByRole('heading', { name: 'Como se chama?' })).toBeVisible();
    await page.getByRole('textbox', { name: 'Nome do torneio' }).fill('Arena Sol');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByRole('heading', { name: 'Quem joga?' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Voltar para Arena Sol' })).toBeVisible();

    // Open groups: 8, 12, 20 and 24, never the Super sizes 10 and 16.
    await expect(page.locator('.number-range:has(#setupSize) .number-range-ticks span')).toHaveText([
      '8',
      '12',
      '20',
      '24',
    ]);
    await page.locator('#setupSize').fill('2');
    await expect(page.getByRole('radio', { name: /5 grupos de 4/ })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('radio', { name: /4 grupos de 5/ })).toBeVisible();
    await expect(page.locator('#setupCourts')).toBeVisible();
    await expect(page.getByRole('radio', { name: /Super/ })).toHaveCount(0);
  });

  test('the help sheet opens from GRUPOS, Escape closes it with nothing chosen, "Escolher Grupos" chooses', async ({
    page,
  }) => {
    await page.goto('/');
    const help = page.getByRole('button', { name: 'Como funciona ›' });
    await help.nth(1).click();
    const sheet = page.getByRole('dialog', { name: 'Como funciona Grupos' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('listitem')).toHaveCount(3);
    await expect(sheet.getByText('Parceiro muda a cada jogo, ou duplas fixas.')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Que torneio vai ser?' })).toBeVisible();
    await expect(help.nth(1)).toBeFocused();

    await help.nth(1).click();
    await page.getByRole('button', { name: 'Escolher Grupos' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Como se chama?' })).toBeVisible();
    await page.getByRole('button', { name: /^Pular/ }).click();
    await expect(page.getByRole('radiogroup', { name: 'Parceiros' })).toBeVisible();
  });

  test('"Já usei antes" opens the classic screen, and its link brings the onboarding back', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Já usei antes: tela completa' }).click();
    await expect(page.locator('#setupSummary')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ver tutorial' })).toBeVisible();
    // The choice of screen stays for the next visit.
    await page.reload();
    await expect(page.locator('#setupSummary')).toBeVisible();
    await page.getByRole('button', { name: 'Experimentar a tela nova' }).click();
    await expect(page.getByRole('heading', { name: 'Que torneio vai ser?' })).toBeVisible();
  });

  test('back from the players shows the variation screen with the choices kept', async ({ page }) => {
    await page.goto('/');
    await skipToVariation(page, 'SUPER');
    await page.getByRole('radio', { name: /Duplas mistas/ }).click();
    await page.locator('#setupSize').fill('2');
    await page.getByRole('button', { name: /Adicionar jogadores/ }).click();
    await expect(page.getByRole('heading', { name: 'Inscreva os participantes' })).toBeVisible();
    await page.getByRole('button', { name: /Voltar/ }).click();
    await expect(page.getByRole('heading', { name: 'Quem joga?' })).toBeVisible();
    await expect(page.getByRole('radio', { name: /Duplas mistas/ })).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('#setupSize')).toHaveAttribute('aria-valuetext', /^12/);
  });

  test('back goes one screen at a time and keeps the format and the name', async ({ page }) => {
    await page.goto('/');
    await skipToVariation(page, 'GRUPOS');
    await page.getByRole('button', { name: /^Voltar para Grupos \d+\/\d+$/ }).click();
    await expect(page.getByRole('heading', { name: 'Como se chama?' })).toBeVisible();
    await page.getByRole('button', { name: 'Voltar para Grupos' }).click();
    await expect(page.getByRole('heading', { name: 'Que torneio vai ser?' })).toBeVisible();
  });
});

test.describe('setup, deploy without the cards', () => {
  test('shows the classic screen with no link to the new one', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#setupSummary')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Experimentar a tela nova' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Que torneio vai ser?' })).toHaveCount(0);
  });
});
