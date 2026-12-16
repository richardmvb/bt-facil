import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import {
  completeFinalMatches,
  completeRoundMatches,
  expect,
  generateFinals,
  openRanking,
  test,
} from './support/fixtures';
import { mockSupabase } from './support/supabase-mock';

/** Mixed doubles of 24 with rotating groups, drawn after the per-gender rule: it carries `mixedFinalPairs` (e2e/support/mixed24-pairs.json). */
const stamped24 = readFileSync(join(__dirname, 'support', 'mixed24-pairs.json'), 'utf8');

interface Stored {
  mixedFinalPairs?: string;
  players: { id: string; gender: string }[];
  finals: { matches: { finalKind: string; teamA: string[]; teamB: string[] }[] };
}

const stored = (page: Page): Promise<Stored> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('setpoint.tournament.v1') ?? '{}') as Stored);

async function expectMixedPairs(page: Page): Promise<void> {
  const { players, finals } = await stored(page);
  const gender = new Map(players.map((player) => [player.id, player.gender]));
  const pairs = finals.matches.flatMap((match) => [match.teamA, match.teamB]);
  expect(finals.matches.map((match) => match.finalKind)).toEqual(['championship', 'third-place']);
  expect(pairs).toHaveLength(4);
  for (const pair of pairs) expect(pair.map((id) => gender.get(id)).sort()).toEqual(['female', 'male']);
}

test.describe('Grupos mistos: final com duplas de um homem e uma mulher', () => {
  // The draws of many ties are covered by the tie draw tests, so skip the shuffle here.
  test.use({ reducedMotion: 'reduce' });

  test('a stamped mixed 24 has a list per gender with its own cut, and plays to the podium', async ({ page }) => {
    test.slow();
    await page.addInitScript((state: string) => {
      if (!localStorage.getItem('setpoint.tournament.v1')) localStorage.setItem('setpoint.tournament.v1', state);
    }, stamped24);
    await page.goto('/');
    await page
      .getByRole('button', { name: /Ranking/ })
      .first()
      .click();

    // One list per gender, each with four places; the overall "Ranking geral" is gone.
    await expect(page.getByRole('heading', { name: 'Top 4 classificados' })).toHaveCount(0);
    for (const title of ['Ranking dos homens', 'Ranking das mulheres']) {
      const card = page.getByRole('article', { name: title });
      await expect(card.getByText('LINHA DE CORTE · 4 VAGAS')).toBeVisible();
      await expect(card.getByRole('button', { name: 'Ver todos (12)' })).toBeVisible();
    }
    await expect(page.getByRole('heading', { name: 'Ranking geral' })).toHaveCount(0);
    await expect(page.getByText('MULHERES · 4 VAGAS NA FINAL')).toBeVisible();
    // The groups still show everybody with a gender.
    const groups = page.getByRole('region', { name: 'Grupos' });
    await expect(groups.locator('.gender-icon.male')).toHaveCount(12);
    await expect(groups.locator('.gender-icon.female')).toHaveCount(12);

    // Resumo says how many of each gender go on.
    await page.getByRole('button', { name: 'Resumo' }).click();
    await expect(page.getByText('Os 4 melhores homens e as 4 melhores mulheres vão para a final.')).toBeVisible();
    await page.getByRole('button', { name: 'Compacto' }).click();

    await generateFinals(page);
    await expect(page.getByText('Finais diretas geradas com os quatro melhores de cada categoria.')).toBeVisible();
    await expectMixedPairs(page);
    // The draws made for the finals leave nothing tied across either cut.
    await expect(page.locator('.tie-chip')).toHaveCount(0);

    await completeFinalMatches(page);
    await expect(page.getByText('PÓDIO FINAL')).toBeVisible();
    await page.getByRole('button', { name: 'Finalizar torneio' }).click();
    await page
      .getByRole('alertdialog', { name: 'Finalizar o torneio?' })
      .getByRole('button', { name: 'Finalizar torneio' })
      .click();
    await expect(page.getByRole('heading', { name: 'Relatório final' })).toBeVisible();
  });

  test('a mixed group tournament of 8 from the wizard: stamped, two lists with no cut, finals of one man and one woman', async ({
    page,
  }) => {
    test.slow();
    await page.goto('/');
    await page.getByRole('radio', { name: /Duplas mistas/ }).click();
    await page
      .locator('#tournamentMode')
      .getByRole('radio', { name: /^Grupos/ })
      .click();
    await page.getByRole('button', { name: /Adicionar jogadores/ }).click();
    await page.getByRole('button', { name: /Adicionar em lote/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Adicionar participantes em lote' });
    const roster = (gender: 'M' | 'F', names: string[]): string => names.map((name) => `${name}, ${gender}`).join('\n');
    await dialog
      .getByRole('textbox', { name: 'Lista de participantes' })
      .fill(`${roster('M', ['Ana', 'Bruno', 'Caio', 'Diego'])}\n${roster('F', ['Iris', 'Julia', 'Kika', 'Lia'])}`);
    await dialog.getByRole('button', { name: 'Gerar prévia' }).click();
    await dialog.getByRole('button', { name: /Adicionar 8 participante/ }).click();
    await page.getByRole('button', { name: /Revisar torneio/ }).click();
    await page.getByRole('button', { name: /Gerar tabela/ }).click();
    await expect(page.getByRole('heading', { name: 'Partidas', exact: true })).toBeVisible();
    expect((await stored(page)).mixedFinalPairs).toBe('perGender');

    await completeRoundMatches(page);
    await page.getByRole('button', { name: 'Ir para as finais →' }).first().click();
    await openRanking(page);
    // Everybody goes on at 8: each list says so and has no cut line.
    await expect(page.getByText('HOMENS · TODOS VÃO PARA A FINAL')).toBeVisible();
    await expect(page.getByText('MULHERES · TODAS VÃO PARA A FINAL')).toBeVisible();
    await expect(page.getByText(/LINHA DE CORTE/)).toHaveCount(0);
    await generateFinals(page);
    await expectMixedPairs(page);
    await completeFinalMatches(page);
    await expect(page.getByRole('button', { name: 'Finalizar torneio' })).toBeVisible();
  });

  test('a mixed 24 drawn before the rule keeps the single list of 8 and the overall top 8', async ({ page }) => {
    const unstamped = readFileSync(join(__dirname, 'support', 'mixed24.json'), 'utf8');
    await page.addInitScript((state: string) => {
      if (!localStorage.getItem('setpoint.tournament.v1')) localStorage.setItem('setpoint.tournament.v1', state);
    }, unstamped);
    await page.goto('/');
    await page
      .getByRole('button', { name: /Ranking/ })
      .first()
      .click();
    await expect(
      page.getByRole('article', { name: 'Ranking geral' }).getByText('LINHA DE CORTE · 8 VAGAS'),
    ).toBeVisible();
    await expect(page.getByRole('article', { name: 'Ranking dos homens' })).toHaveCount(0);
  });

  test('the live link shows the same two lists', async ({ page }) => {
    const supabase = await mockSupabase(page);
    supabase.rpc('get_local_live_tournament', { id: 'live-m24p', status: 'active', state: JSON.parse(stamped24) });
    await page.goto('/?live=live-read-token-123');
    await expect(page.getByRole('heading', { level: 1, name: 'Fixture Grupos 24 mistos por gênero' })).toBeVisible();
    await page.getByRole('button', { name: 'Ranking' }).click();
    await expect(page.getByRole('heading', { name: 'Quem vai para a final' })).toBeVisible();
    await page.getByRole('button', { name: 'Compacto' }).click();
    await expect(page.getByRole('article', { name: 'Ranking dos homens' })).toBeVisible();
    await expect(page.getByRole('article', { name: 'Ranking das mulheres' })).toBeVisible();
  });
});
