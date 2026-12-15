import { readFile } from 'node:fs/promises';
import { expect, test } from './support/fixtures';
import { tournamentFixture } from './support/supabase-mock';

test('exports and imports a tournament and its saved library on the same device', async ({ page }) => {
  const active = tournamentFixture();
  const older = { ...active, name: 'Torneio antigo', analyticsId: 'old-tournament' };
  await page.goto('/');
  await page.evaluate(
    ({ activeState, olderState }) => {
      localStorage.setItem('setpoint.tournament.v1', JSON.stringify(activeState));
      localStorage.setItem('setpoint.library.v1.state.old-tournament', JSON.stringify(olderState));
      localStorage.setItem(
        'setpoint.library.v1',
        JSON.stringify({
          version: 1,
          entries: [
            {
              id: 'old-tournament',
              name: olderState.name,
              mode: 'super',
              hosting: 'local',
              size: 8,
              playerCount: 8,
              phase: 'qualifying',
              matchesCompleted: 3,
              matchesTotal: 28,
              createdAt: '2026-01-01T10:00:00.000Z',
              updatedAt: '2026-01-01T12:00:00.000Z',
              archivePending: false,
            },
          ],
        }),
      );
      localStorage.setItem('setpoint.profile.v1', '{"name":"Ana","autoJoin":true}');
      localStorage.setItem('setpoint.build.v1', 'excluded');
      localStorage.setItem('ph_test', 'excluded');
    },
    { activeState: active, olderState: older },
  );

  await page.route('**/migration-export/', (route) =>
    route.fulfill({ path: 'old-address/exportar/index.html', contentType: 'text/html' }),
  );
  await page.route('**/migration-export/export.js', (route) =>
    route.fulfill({ path: 'old-address/exportar/export.js', contentType: 'text/javascript' }),
  );
  await page.route('**/migration-export/export.css', (route) =>
    route.fulfill({ path: 'old-address/exportar/export.css', contentType: 'text/css' }),
  );
  await page.goto('/migration-export/');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar dados deste dispositivo' }).click();
  const download = await downloadPromise;
  const path = await download.path();
  if (!path) throw new Error('Export download has no local path');
  const contents = await readFile(path);
  const exported = JSON.parse(contents.toString()) as { items: Record<string, string> };
  expect(exported.items['setpoint.tournament.v1']).toBeTruthy();
  expect(exported.items['setpoint.library.v1.state.old-tournament']).toBeTruthy();
  expect(exported.items['setpoint.build.v1']).toBeUndefined();
  expect(exported.items['ph_test']).toBeUndefined();

  await page.evaluate(() => localStorage.clear());
  await page.goto('/');
  await page.getByRole('button', { name: /perfil/i }).click();
  await page.getByRole('button', { name: 'Trazer dados de outro endereço' }).click();
  const dialog = page.getByRole('dialog', { name: 'Meus torneios' });
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'invalido.json',
    mimeType: 'application/json',
    buffer: Buffer.from('not json'),
  });
  await expect(dialog.getByRole('alert')).toContainText('Arquivo inválido');
  await Promise.all([
    page.waitForEvent('load'),
    dialog.locator('input[type=file]').setInputFiles({
      name: 'dados.json',
      mimeType: 'application/json',
      buffer: contents,
    }),
  ]);
  expect(
    await page.evaluate(
      () => (JSON.parse(localStorage.getItem('setpoint.tournament.v1') ?? '{}') as { name?: string }).name,
    ),
  ).toBe(active['name']);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('setpoint.profile.v1'))).toContain('Ana');
  await page.getByRole('button', { name: /perfil/i }).click();
  await page.getByRole('button', { name: /Ver todos/ }).click();
  await expect(page.getByRole('dialog', { name: 'Meus torneios' })).toContainText('Torneio antigo');
});
