import { completeRoundMatches, createLocalTournament, expect, test } from './support/fixtures';

/**
 * What the keyboard and a screen reader get from the shell: a skip link, a title and a focused heading for each screen,
 * and no motion when the person asked for none. The axe ratchet (accessibility.spec.ts) covers the markup itself.
 */
test.describe('skip link', () => {
  test('is the first stop, shows while focused, and moves focus to the content without changing the address', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Novo torneio' })).toBeVisible();
    const address = page.url();
    await page.keyboard.press('Tab');
    const skip = page.getByRole('button', { name: 'Ir para o conteúdo' });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(page.locator('main#main-content')).toBeFocused();
    expect(page.url()).toBe(address);
  });

  test('is hidden until it has focus', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Novo torneio' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ir para o conteúdo' })).not.toBeInViewport();
  });
});

test.describe('title and focus on a screen change', () => {
  test('the title names the page, and focus goes to its heading after a navigation (not on the first load)', async ({
    page,
  }) => {
    await createLocalTournament(page);
    await expect(page).toHaveTitle('Partidas · BT Fácil');
    await page
      .getByRole('button', { name: /Ranking/ })
      .first()
      .click();
    await expect(page).toHaveTitle('Ranking · BT Fácil');
    await expect(page.getByRole('heading', { level: 1, name: 'Ranking' })).toBeFocused();
    await page
      .getByRole('button', { name: /Ajustes/ })
      .first()
      .click();
    await expect(page).toHaveTitle('Ajustes · BT Fácil');
    await expect(page.getByRole('heading', { level: 1, name: 'Ajustes' })).toBeFocused();
  });

  test('Finais is locked until every match has a score, then it gets its title and focus', async ({ page }) => {
    await createLocalTournament(page);
    const nav = page.getByRole('navigation', { name: 'Navegação principal' });
    await expect(nav.getByRole('button', { name: /^Finais — bloqueadas/ })).toHaveAttribute('aria-disabled', 'true');
    await completeRoundMatches(page);
    await nav.getByRole('button', { name: /^Finais/ }).click();
    await expect(page).toHaveTitle('Finais · BT Fácil');
    await expect(page.getByRole('heading', { level: 1, name: 'Finais' })).toBeFocused();
  });

  test('a reload only sets the title and leaves focus where the browser puts it', async ({ page }) => {
    await createLocalTournament(page);
    await page.reload();
    await expect(page).toHaveTitle('Visão geral · BT Fácil');
    // Give a late focus move time to happen, then look once.
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('H1');
  });

  test('opening the profile panel keeps focus inside it, not on the heading', async ({ page }) => {
    await createLocalTournament(page);
    await page.getByRole('button', { name: 'Perfil' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[role=dialog]') !== null)).toBe(true);
    // The page behind a modal dialog is out of the accessibility tree, so find the heading by CSS.
    await expect(page.locator('h1').first()).not.toBeFocused();
  });

  test.describe('landing page', () => {
    test.use({ onboarding: { skipLanding: false, disableTour: true, skipProfilePrompt: true } });
    test('moves focus to the heading of the screen that replaced it', async ({ page }) => {
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.getByRole('button', { name: 'Criar torneio' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Novo torneio' })).toBeFocused();
      await expect(page).toHaveTitle('Novo torneio · BT Fácil');
    });

    test('goes back to the landing heading from the brand button', async ({ page }) => {
      await page.goto('/');
      await page.getByRole('button', { name: 'Criar torneio' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Novo torneio' })).toBeVisible();
      await page
        .getByRole('button', { name: /BT Fácil/ })
        .first()
        .click();
      await expect(page.locator('main#main-content h1').first()).toBeFocused();
      await expect(page).toHaveTitle('Torneio de beach tennis grátis, do Super 8 ao 16 | BT Fácil');
    });

    test('has the product title', async ({ page }) => {
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page).toHaveTitle('Torneio de beach tennis grátis, do Super 8 ao 16 | BT Fácil');
    });
  });
});

test.describe('onboarding screens', () => {
  test.use({ setupCards: true });

  test('the heading of each screen takes focus after a change, and not on the first load', async ({ page }) => {
    await page.goto('/');
    const format = page.getByRole('heading', { name: 'Que torneio vai ser?' });
    await expect(format).toBeVisible();
    await page.waitForTimeout(500);
    await expect(format).not.toBeFocused();
    await page.getByRole('button', { name: /SUPER/ }).click();
    await expect(page.getByRole('heading', { name: 'Como se chama?' })).toBeFocused();
    await page.getByRole('button', { name: /^Pular/ }).click();
    await expect(page.getByRole('heading', { name: 'Quem joga?' })).toBeFocused();
    await page.getByRole('button', { name: /^Voltar para/ }).click();
    await expect(page.getByRole('heading', { name: 'Como se chama?' })).toBeFocused();
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test.describe('onboarding animations', () => {
    test.use({ setupCards: true });

    test('stop on their first frame: the Super round 1 label shows, the others do not', async ({ page }) => {
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Que torneio vai ser?' })).toBeVisible();
      const moving = await page.evaluate(
        () =>
          Array.from(document.querySelectorAll('app-format-animation *')).filter((element) => {
            const style = getComputedStyle(element);
            return style.animationName !== 'none' && style.animationDuration !== '0s';
          }).length,
      );
      expect(moving).toBe(0);
      const opacity = (label: string) =>
        page
          .locator('app-format-animation .label', { hasText: label })
          .evaluate((element) => getComputedStyle(element).opacity);
      expect(await opacity('RODADA 1')).toBe('1');
      expect(await opacity('RODADA 2')).toBe('0');
    });
  });

  for (const [name, path] of [
    ['setup', '/'],
    ['dashboard sign-in', '/dashboard'],
  ] as const) {
    test(`nothing animates or transitions on the ${name}, pseudo-elements included`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const moving = await page.evaluate(() => {
        const offenders: string[] = [];
        for (const element of Array.from(document.querySelectorAll('*'))) {
          for (const pseudo of [null, '::before', '::after']) {
            const style = getComputedStyle(element, pseudo);
            const animated = style.animationName !== 'none' && style.animationDuration !== '0s';
            const transitioned = style.transitionDuration.split(',').some((duration) => duration.trim() !== '0s');
            if (animated || transitioned)
              offenders.push(`${element.tagName.toLowerCase()}.${element.className}${pseudo ?? ''}`);
          }
        }
        return offenders;
      });
      expect(moving).toEqual([]);
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe('auto');
    });
  }
});
