import { expect, test } from './support/fixtures';
import { mockSupabase, tournamentFixture } from './support/supabase-mock';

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
