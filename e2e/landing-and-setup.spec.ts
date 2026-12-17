import { expect, PLAYER_NAMES, test } from './support/fixtures';
import { seedTwoTournaments } from './support/library';

test.describe('landing page', () => {
  test.use({ onboarding: { skipLanding: false, disableTour: true, skipProfilePrompt: true } });

  test('a first visit shows the landing page and its call to action opens the setup wizard', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Seu torneio de beach tennis. Mais fácil.' })).toBeVisible();

    await page
      .getByRole('button', { name: /Criar meu torneio/ })
      .first()
      .click();

    await expect(page.getByRole('heading', { name: 'Configure a competição' })).toBeVisible();
  });

  test('leaving the landing is remembered: the next visit opens the app', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Criar torneio' }).click();
    await expect(page.getByRole('heading', { name: 'Configure a competição' })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Configure a competição' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Seu torneio de beach tennis. Mais fácil.' })).toHaveCount(0);
  });

  test('with saved tournaments, "Retomar um torneio" opens Meus torneios', async ({ page }) => {
    await seedTwoTournaments(page);
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Meus torneios 2' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Conhecer o BT Fácil' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Retomar um torneio' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Meus torneios' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('listitem')).toHaveCount(2);
  });

  test('on a phone the top bar hides "Meus torneios", and the hero still offers to resume', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedTwoTournaments(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Seu torneio de beach tennis. Mais fácil.' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Meus torneios 2' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Retomar um torneio' }).first()).toBeVisible();
  });

  test('the section links scroll to their section', async ({ page }) => {
    await page.goto('/');
    const questions = page.getByRole('heading', { name: 'Antes do primeiro torneio' });
    await expect(questions).not.toBeInViewport();
    await page.getByRole('navigation', { name: 'Seções' }).getByRole('button', { name: 'Perguntas' }).click();
    await expect(questions).toBeInViewport();
    // The header sticks above phone width, so its call to action stays in reach down the page.
    await expect(page.getByRole('button', { name: 'Criar torneio' })).toBeInViewport();
  });

  test('on a phone a bottom bar offers to create once the hero has scrolled away, and not at the final call', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const bar = page.locator('.landing-sticky').getByRole('button', { name: 'Criar meu torneio' });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(bar).toBeHidden();

    await page.locator('#landing-offline').scrollIntoViewIfNeeded();
    await expect(bar).toBeVisible();

    await page.getByRole('heading', { name: 'Nos vemos na areia?' }).scrollIntoViewIfNeeded();
    await expect(bar).toBeHidden();

    await page.locator('#landing-share').scrollIntoViewIfNeeded();
    await bar.click();
    await expect(page.getByRole('heading', { name: 'Configure a competição' })).toBeVisible();
  });

  test('a drawing below the fold stays paused until it scrolls into view', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const playState = () =>
      page.locator('#landing-offline .s-synced').evaluate((el) => getComputedStyle(el).animationPlayState);
    expect(await playState()).toBe('paused');
    await page.locator('#landing-offline').scrollIntoViewIfNeeded();
    await expect.poll(playState).toBe('running');
  });

  test('the product drawings show, play when seen, and the main action fits on the first desktop screen', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Criar meu torneio' }).first()).toBeInViewport();
    await expect(page.locator('main img')).toHaveCount(0);
    for (const section of [
      'landing-ranking',
      'landing-share',
      'landing-offline',
      'landing-finals',
      'landing-projection',
    ]) {
      const mock = page.locator(`#${section} app-landing-mock`);
      await mock.scrollIntoViewIfNeeded();
      await expect(mock).toBeVisible();
      await expect(mock).toHaveClass(/is-playing/);
    }
    // The TV section needs the TV mode flag, off in the e2e build, so the page does not promise a screen it lacks.
    await expect(page.locator('#landing-tv')).toHaveCount(0);
  });

  test('a format card links to its page, and the questions open without script', async ({ page }) => {
    await page.goto('/');
    const question = page.getByText('Os atletas precisam criar conta?');
    const answer = page.getByText(/Ninguém precisa de cadastro/);
    await question.scrollIntoViewIfNeeded();
    await expect(answer).toBeHidden();
    await question.click();
    await expect(answer).toBeVisible();

    // The dev server does not serve the format pages as folders; e2e/production.spec.ts opens them.
    await expect(page.getByRole('link', { name: /^Super 12 / })).toHaveAttribute('href', 'formatos/super-12/');
  });
});

test.describe('setup wizard', () => {
  test('walks from configuration to players to review, and needs enough players to continue', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Configure a competição' })).toBeVisible();
    await page.locator('#setupName').fill('Super de sábado E2E');

    await page.getByRole('button', { name: /Adicionar jogadores/ }).click();
    await expect(page.getByRole('heading', { name: 'Inscreva os participantes' })).toBeVisible();
    await expect(page.getByText('Faltam 8 jogadores.')).toBeVisible();

    await page.getByRole('button', { name: /Adicionar em lote/ }).click();
    await page.locator('textarea[name=batchPlayers]').fill(PLAYER_NAMES.join('\n'));
    await page.getByRole('button', { name: /Gerar prévia/ }).click();
    await page.getByRole('button', { name: /Adicionar 8 participante/ }).click();

    await page.getByRole('button', { name: /Revisar torneio/ }).click();
    await expect(page.getByRole('heading', { name: 'Revisar e iniciar' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Gerar tabela e iniciar/ })).toBeEnabled();
  });
});
