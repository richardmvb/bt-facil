import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { mockSupabase, tournamentFixture } from './support/supabase-mock';
import { tvSceneState } from './support/tv-scenes';

const TOKEN = 'tv-mode-read-token';

test.describe('TV mode', () => {
  test.use({ tvModeEnabled: true });

  test('shows the public TV display for a live link when the runtime flag is enabled', async ({ page }) => {
    const supabase = await mockSupabase(page);
    supabase.rpc('get_local_live_tournament', {
      id: 'tv-live',
      status: 'active',
      state: tournamentFixture(),
    });

    await page.goto(`/?live=${TOKEN}&tv=1`);

    await expect(page.getByRole('heading', { name: 'Fixture v1' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Toque ou pressione OK para iniciar' })).toBeVisible();
    await expect(page.locator('header').getByText('BT Fácil · MODO TV')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Partidas' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Ranking' })).toHaveCount(0);
  });

  test('shows the same read-only TV display for a shared invite link', async ({ page }) => {
    const supabase = await mockSupabase(page);
    supabase.rpc('get_shared_tournament', {
      id: 'shared-tv',
      status: 'active',
      capacity: 8,
      state: {
        ...tournamentFixture(),
        hostingMode: 'shared',
        startedAt: '2026-11-13T10:00:00.000Z',
      },
      inviteExpiresAt: '2099-01-01T00:00:00Z',
      expiresAt: null,
      canJoin: false,
    });

    await page.goto('/?invite=tv-invite-token&tv=1');

    await expect(page.getByRole('heading', { name: 'Fixture v1' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Toque ou pressione OK para iniciar' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Entre no torneio' })).toHaveCount(0);
  });
});

const START = 'Toque ou pressione OK para iniciar';
const MENU_DIALOG = 'Menu da TV';

/** What this TV and the organizer keep on the device, put there on the first load only. */
async function seedDevice(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('e2e.seeded')) return;
    sessionStorage.setItem('e2e.seeded', '1');
    localStorage.setItem('setpoint.tv.session', 'tv-mode-read-token');
    localStorage.setItem('setpoint.tv.layout', 'rotate');
    localStorage.setItem('setpoint.tournament.v1', '{"name":"Torneio do organizador"}');
  });
}

const tvKeys = (page: Page) =>
  page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('setpoint.tv.')));

test.describe('TV menu and leaving', () => {
  test.use({ tvModeEnabled: true });

  test('the footer Menu button opens the menu with the keyboard and switches the mode', async ({ page }) => {
    const supabase = await mockSupabase(page);
    supabase.rpc('get_local_live_tournament', { id: 'tv-live', status: 'active', state: tournamentFixture() });
    await page.goto(`/?live=${TOKEN}&tv=1`);
    await page.getByRole('button', { name: START }).click();
    await expect(page.locator('[data-scene="live"]')).toBeVisible();

    await page.getByRole('button', { name: /Menu/ }).focus();
    await page.keyboard.press('Enter');
    const menu = page.getByRole('dialog', { name: MENU_DIALOG });
    await expect(menu).toBeVisible();
    await expect(menu.getByText(/^Versão /)).toBeVisible();
    await expect(menu.getByRole('button', { name: /Alternar telas/ })).toBeFocused();

    await page.keyboard.press('ArrowDown');
    await expect(menu.getByRole('button', { name: /Painel único/ })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(menu).toHaveCount(0);
    await expect(page.locator('[data-scene="panel"]')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('setpoint.tv.layout'))).toBe('panel');
    await expect(page.getByRole('button', { name: /Menu/ })).toBeFocused();

    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: /Alternar telas/ }).click();
    await expect(page.locator('[data-scene="live"]')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('setpoint.tv.layout'))).toBe('rotate');
  });

  test('Escape closes the menu and changes nothing', async ({ page }) => {
    const supabase = await mockSupabase(page);
    supabase.rpc('get_local_live_tournament', { id: 'tv-live', status: 'active', state: tournamentFixture() });
    await page.goto(`/?live=${TOKEN}&tv=1`);
    await page.getByRole('button', { name: START }).click();
    await page.getByRole('button', { name: /Menu/ }).click();
    await expect(page.getByRole('dialog', { name: MENU_DIALOG })).toBeVisible();

    await page.keyboard.press('Escape');

    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('[data-scene="live"]')).toBeVisible();
  });

  test('Sair e digitar novo código clears the TV, keeps the organizer data and lands on the code screen', async ({
    page,
  }) => {
    await seedDevice(page);
    const supabase = await mockSupabase(page);
    supabase.rpc('get_local_live_tournament', { id: 'tv-live', status: 'active', state: tournamentFixture() });
    await page.goto(`/?live=${TOKEN}&tv=1`);
    await page.getByRole('button', { name: START }).click();
    await page.getByRole('button', { name: /Menu/ }).click();

    await page.getByRole('button', { name: 'Sair e digitar novo código' }).click();

    await expect(page.getByRole('heading', { name: 'Digite o código da TV' })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/tv');
    expect(await tvKeys(page)).toEqual([]);
    expect(await page.evaluate(() => localStorage.getItem('setpoint.tournament.v1'))).toBe(
      '{"name":"Torneio do organizador"}',
    );
  });

  test('a podium that ended more than 2 hours ago goes back to the code screen', async ({ page }) => {
    await seedDevice(page);
    const supabase = await mockSupabase(page);
    const ended = new Date(Date.now() - 3 * 60 * 60 * 1000);
    supabase.rpc('get_local_live_tournament', {
      id: 'tv-live',
      status: 'completed',
      state: { ...tvSceneState('podium', ended), finishedAt: ended.toISOString(), hostingMode: 'local' },
    });

    await page.goto(`/?live=${TOKEN}&tv=1`);

    await expect(page.getByRole('heading', { name: 'Digite o código da TV' })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/tv');
    expect(await tvKeys(page)).toEqual([]);
  });

  test('a podium that just ended says when the TV goes back to the code screen', async ({ page }) => {
    const supabase = await mockSupabase(page);
    const ended = new Date(Date.now() - 10 * 60 * 1000);
    supabase.rpc('get_local_live_tournament', {
      id: 'tv-live',
      status: 'completed',
      state: { ...tvSceneState('podium', ended), finishedAt: ended.toISOString(), hostingMode: 'local' },
    });

    await page.goto(`/?live=${TOKEN}&tv=1`);
    await page.getByRole('button', { name: START }).click();

    await expect(page.getByText(/^Esta TV volta para a tela do código às \d{2}:\d{2}$/)).toBeVisible();
    await expect(page.getByRole('button', { name: /Menu/ })).toBeVisible();
  });
});
