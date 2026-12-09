import type { Page } from '@playwright/test';
import { createLocalTournament, expect, test } from './support/fixtures';
import { mockSupabase, tournamentFixture } from './support/supabase-mock';

const TOKEN = 'tv-code-read-token';
const SAVED = 'setpoint.tv.session';

/** The TV was paired before: its saved token is there on the first load only, so a later load shows what the app did. */
async function pairedTv(page: Page): Promise<void> {
  await page.addInitScript(
    ([key, token]) => {
      if (sessionStorage.getItem('e2e.paired')) return;
      sessionStorage.setItem('e2e.paired', '1');
      localStorage.setItem(key, token);
    },
    [SAVED, TOKEN],
  );
}

test.describe('TV code entry', () => {
  test.use({ tvModeEnabled: true });

  test('a TV types the 6-digit code and lands on the TV display', async ({ page }) => {
    const supabase = await mockSupabase(page);
    supabase.rpc('redeem_tv_code', { readToken: TOKEN });
    supabase.rpc('get_local_live_tournament', { id: 'tv-live', status: 'active', state: tournamentFixture() });

    await page.goto('/tv');
    await expect(page.getByRole('heading', { name: 'Digite o código da TV' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Abrir torneio' })).toBeDisabled();
    await page.getByLabel('Código de 6 números').fill('482173');

    await expect(page.getByRole('button', { name: 'Toque ou pressione OK para iniciar' })).toBeVisible();
    const address = new URL(page.url());
    expect(address.pathname).toBe('/');
    expect(address.search).toBe(`?live=${TOKEN}&tv=1`);
    expect(supabase.calls('redeem_tv_code')).toEqual([{ p_code: '482173' }]);
    expect(await page.evaluate((key) => localStorage.getItem(key), SAVED)).toBe(TOKEN);
  });

  test('a wrong code says so and lets the person try again', async ({ page }) => {
    const supabase = await mockSupabase(page);
    supabase.rpc('redeem_tv_code', null);

    await page.goto('/tv');
    await page.getByLabel('Código de 6 números').fill('000000');

    await expect(page.getByRole('alert')).toContainText('Código inválido ou vencido');
    await expect(page.getByLabel('Código de 6 números')).toHaveValue('');
    expect(new URL(page.url()).pathname).toBe('/tv');
  });

  test('a TV paired before opens its tournament without asking for the code again', async ({ page }) => {
    const supabase = await mockSupabase(page);
    supabase.rpc('get_local_live_tournament', { id: 'tv-live', status: 'active', state: tournamentFixture() });
    await pairedTv(page);

    await page.goto('/tv');

    await expect(page.getByRole('button', { name: 'Toque ou pressione OK para iniciar' })).toBeVisible();
    expect(new URL(page.url()).search).toBe(`?live=${TOKEN}&tv=1`);
    expect(supabase.calls('redeem_tv_code')).toEqual([]);
  });

  test('a paired TV whose tournament is gone says so and asks for a new code the next time', async ({ page }) => {
    const supabase = await mockSupabase(page);
    supabase.fail('get_local_live_tournament', 'invalid_live_link');
    await pairedTv(page);

    await page.goto('/tv');

    await expect(page.getByRole('alert')).toContainText('Este link da TV não é mais válido.');
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), SAVED)).toBeNull();
    await page.goto('/tv');
    await expect(page.getByLabel('Código de 6 números')).toBeVisible();
  });

  test('the organizer asks for a code on the Ajustes page and reads it out in two groups', async ({ page }) => {
    const supabase = await mockSupabase(page);
    supabase.rpc('create_local_live_tournament', {
      id: 'live-1',
      readToken: 'a'.repeat(64),
      writeToken: 'b'.repeat(64),
    });
    supabase.rpc('create_tv_code', {
      code: '482173',
      expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    });
    await createLocalTournament(page);
    await page.getByRole('button', { name: 'Ajustes' }).first().click();
    await page.getByRole('button', { name: 'Gerar e copiar link' }).click();

    await page.getByRole('button', { name: 'Gerar código da TV' }).click();

    await expect(page.getByText('482 173')).toBeVisible();
    await expect(page.getByText(/Vale por 1[45]:\d\d e só funciona uma vez/)).toBeVisible();
    await expect(page.getByText(/acesse .*\/tv e digite o código abaixo/)).toBeVisible();
    expect(supabase.calls('create_tv_code')).toEqual([{ p_write_token: 'b'.repeat(64), p_read_token: 'a'.repeat(64) }]);
  });
});

test.describe('TV code entry without TV mode', () => {
  test('/tv is just an unknown address when the deploy has TV mode off', async ({ page }) => {
    await page.goto('/tv');

    await expect(page.getByRole('heading', { name: 'Digite o código da TV' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Configure a competição' })).toBeVisible();
  });
});
