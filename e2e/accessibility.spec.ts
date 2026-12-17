import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  completeFinalMatches,
  completeRoundMatches,
  createLocalTournament,
  expect,
  generateFinals,
  openRanking,
  test,
} from './support/fixtures';
import { openLibrary, seedTwoTournaments } from './support/library';
import { openSettingsTab } from './support/settings';
import { mockSupabase, tournamentFixture } from './support/supabase-mock';
import { initialTvScene, TV_CLOCK, TV_SCENES, tvSceneEnds, tvSceneState } from './support/tv-scenes';

/**
 * Accessibility ratchet. e2e/a11y-baseline.json lists the axe violations that exist today, as
 * `{ page: { ruleId: affectedNodes } }`. A page fails when a rule appears that is not in the baseline,
 * or affects more nodes than recorded, so accessibility can only improve. Fix the violation, then lower
 * the baseline with `A11Y_RECORD=1 npm run e2e -- e2e/accessibility.spec.ts`, which never raises a count.
 */
const BASELINE_FILE = join(__dirname, 'a11y-baseline.json');
const groups20Json = readFileSync(
  join(__dirname, '..', 'tests', 'fixtures', 'persisted', 'tournament', 'v2.json'),
  'utf8',
);
type Baseline = Record<string, Record<string, number>>;

function readBaseline(): Baseline {
  return existsSync(BASELINE_FILE) ? (JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) as Baseline) : {};
}

/** Make the page static before measuring: no running transitions and no transient notices. */
async function settle(page: Page, closeNotices: boolean): Promise<void> {
  await page.addStyleTag({
    content: '*, *::before, *::after { transition: none !important; animation: none !important; }',
  });
  if (!closeNotices) return;
  const notices = page.locator('.notice button');
  while ((await notices.count()) > 0) await notices.first().click();
}

/**
 * `closeNotices` false while a modal dialog is open (the notices behind it cannot be reached), and `only` limits the
 * scan to the dialog, since the page behind it is not what the test is about.
 */
async function scan(page: Page, closeNotices = true, only?: string): Promise<Record<string, number>> {
  await settle(page, closeNotices);
  const axe = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
  const results = await (only ? axe.include(only) : axe).analyze();
  return Object.fromEntries(results.violations.map((violation) => [violation.id, violation.nodes.length]));
}

/** Compare against the baseline (or, in record mode, lower the baseline). Returns the regressions. */
function check(name: string, found: Record<string, number>, baseline: Baseline): string[] {
  if (process.env['A11Y_RECORD']) {
    const current = readBaseline();
    const previous = current[name];
    current[name] = previous
      ? Object.fromEntries(
          Object.entries(found)
            .filter(([rule]) => rule in previous)
            .map(([rule, count]) => [rule, Math.min(count, previous[rule])]),
        )
      : found;
    const sorted = Object.fromEntries(Object.entries(current).sort(([a], [b]) => a.localeCompare(b)));
    writeFileSync(BASELINE_FILE, JSON.stringify(sorted, null, 2) + '\n');
    return [];
  }
  const allowed = baseline[name] ?? {};
  return Object.entries(found)
    .filter(([rule, count]) => count > (allowed[rule] ?? 0))
    .map(([rule, count]) => `${name}: ${rule} affects ${count} nodes (baseline ${allowed[rule] ?? 0})`);
}

async function createLocalPlayers(page: Page): Promise<void> {
  await page.getByRole('button', { name: /Adicionar em lote/ }).click();
  await page.locator('textarea[name=batchPlayers]').fill('Ana\nBia\nCaio\nDuda\nEdu\nFabi\nGui\nHana');
  await page.getByRole('button', { name: 'Gerar prévia' }).click();
  await page.getByRole('button', { name: /Adicionar 8 participante/ }).click();
}

test.describe('accessibility (axe, no new violations)', () => {
  test.describe.configure({ mode: 'serial' });

  test('setup wizard: configuration, players and review', async ({ page }) => {
    const baseline = readBaseline();
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Configure a competição' })).toBeVisible();
    const problems = check('setup-configuration', await scan(page), baseline);

    await page.getByRole('button', { name: /Adicionar jogadores/ }).click();
    await expect(page.getByRole('heading', { name: 'Inscreva os participantes' })).toBeVisible();
    problems.push(...check('setup-players', await scan(page), baseline));

    await page.getByRole('button', { name: /Adicionar em lote/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Adicionar participantes em lote' });
    await dialog.getByRole('textbox', { name: 'Lista de participantes' }).fill('Ana\nBia');
    await dialog.getByRole('button', { name: 'Gerar prévia' }).click();
    problems.push(...check('batch-dialog', await scan(page), baseline));
    await page.keyboard.press('Escape');

    await createLocalPlayers(page);
    await page.getByRole('button', { name: /Revisar torneio/ }).click();
    await expect(page.getByRole('heading', { name: 'Revisar e iniciar' })).toBeVisible();
    problems.push(...check('setup-review', await scan(page), baseline));
    expect(problems).toEqual([]);
  });

  test('setup wizard: the note of the short table of the mixed Super 12', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('radio', { name: /Duplas mistas/ }).click();
    await page.locator('#setupSize').fill('2');
    await expect(page.getByText(/^Escolha 2 quadras para jogar em 9 rodadas/)).toBeVisible();
    expect(check('setup-configuration-table-choice', await scan(page), readBaseline())).toEqual([]);
  });

  test.describe('setup wizard, cards version of step 1', () => {
    test.use({ setupCards: true });

    test('the format screen, the name screen, then the doubles type, the size, the table cards and the advanced settings', async ({
      page,
    }) => {
      const baseline = readBaseline();
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Que torneio vai ser?' })).toBeVisible();
      const problems = check('setup-onboarding-format', await scan(page), baseline);
      await page.getByRole('button', { name: 'Como funciona ›' }).first().click();
      await expect(page.getByRole('dialog', { name: 'Como funciona o Super' })).toBeVisible();
      problems.push(...check('setup-onboarding-help', await scan(page, false, '[role=dialog]'), baseline));
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.getByRole('button', { name: /SUPER/ }).click();
      await expect(page.getByRole('heading', { name: 'Como se chama?' })).toBeVisible();
      problems.push(...check('setup-onboarding-name', await scan(page), baseline));
      await page.getByRole('button', { name: /^Pular/ }).click();
      await expect(page.getByRole('radiogroup', { name: 'Escolha a tabela' })).toBeVisible();
      problems.push(...check('setup-cards', await scan(page), baseline));
      await page.getByRole('radio', { name: /Duplas mistas/ }).click();
      await page.locator('#setupSize').fill('2');
      await expect(page.getByRole('radio', { name: /Super 12 · 2 quadras/ })).toBeVisible();
      await page.getByText('Ajustes avançados').click();
      problems.push(...check('setup-cards-mixed-12-advanced', await scan(page), baseline));
      expect(problems).toEqual([]);
    });
  });

  test.describe('landing page', () => {
    test.use({ onboarding: { skipLanding: false, disableTour: true, skipProfilePrompt: true } });
    test('landing', async ({ page }) => {
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Seu torneio de beach tennis. Mais fácil.' })).toBeVisible();
      expect(check('landing', await scan(page), readBaseline())).toEqual([]);
    });
  });

  test('shared views: invite and live link', async ({ page }) => {
    const baseline = readBaseline();
    const supabase = await mockSupabase(page);
    supabase.rpc('get_shared_tournament', {
      id: 'shared-1',
      status: 'registration',
      capacity: 8,
      state: { ...tournamentFixture(), hostingMode: 'shared', rounds: [], players: [{ id: 'p1', name: 'Moderadora' }] },
      inviteExpiresAt: '2099-01-01T00:00:00Z',
      expiresAt: null,
      canJoin: true,
    });
    supabase.rpc('get_local_live_tournament', {
      id: 'live-1',
      status: 'active',
      state: { ...tournamentFixture(), hostingMode: 'local' },
    });

    await page.goto('/?invite=invite-token');
    await expect(page.getByRole('heading', { name: 'Entre no torneio' })).toBeVisible();
    const problems = check('shared-invite', await scan(page), baseline);

    await page.goto('/?live=live-token');
    await expect(page.getByText('EM QUADRA AGORA')).toBeVisible();
    problems.push(...check('shared-live', await scan(page), baseline));
    expect(problems).toEqual([]);
  });

  test.describe('TV display', () => {
    test.use({ tvModeEnabled: true });

    for (const scene of TV_SCENES) {
      test(`${scene} scene`, async ({ page }) => {
        const now = new Date('2026-11-12T13:30:00.000Z');
        await page.clock.setFixedTime(now);
        if (scene === 'panel') await page.addInitScript(() => localStorage.setItem('setpoint.tv.layout', 'panel'));
        const supabase = await mockSupabase(page);
        supabase.rpc('get_local_live_tournament', {
          id: 'tv-a11y',
          status: scene === 'podium' ? 'completed' : 'active',
          state: { ...tvSceneState(scene, now), hostingMode: 'local' },
        });

        await page.goto('/?live=tv-a11y-token&tv=1');
        await expect(page.locator(`[data-scene="${initialTvScene(scene)}"]`)).toBeVisible();
        await page.getByRole('button', { name: 'Toque ou pressione OK para iniciar' }).click();
        const ends = tvSceneEnds(scene, now);
        if (ends) {
          supabase.rpc('get_local_live_tournament', {
            id: 'tv-a11y',
            status: 'active',
            state: { ...ends, hostingMode: 'local' },
          });
        }
        const clock = TV_CLOCK[scene];
        if (clock.run) await page.clock.runFor(clock.run * 1000);
        await expect(page.locator(`[data-scene="${clock.shows}"]`)).toBeVisible();
        if (scene === 'waiting' || scene === 'podium') await expect(page.locator('app-qr-code img')).toBeVisible();
        if (scene === 'menu') {
          await page.getByRole('button', { name: /Menu/ }).click();
          await expect(page.getByRole('dialog', { name: 'Menu da TV' })).toBeVisible();
        }
        expect(check(`tv-${scene}`, await scan(page), readBaseline())).toEqual([]);
      });
    }

    test('code entry, empty and after a wrong code', async ({ page }) => {
      const supabase = await mockSupabase(page);
      supabase.rpc('redeem_tv_code', null);
      await page.goto('/tv');
      await expect(page.getByRole('heading', { name: 'Digite o código da TV' })).toBeVisible();
      const problems = check('tv-entry', await scan(page), readBaseline());

      await page.getByLabel('Código de 6 números').fill('000000');
      await expect(page.getByRole('alert')).toContainText('Código inválido ou vencido');
      problems.push(...check('tv-entry', await scan(page), readBaseline()));
      expect(problems).toEqual([]);
    });

    test('ranking scene of a group tournament, with its group tags and cut line', async ({ page }) => {
      await page.clock.setFixedTime(new Date('2026-11-12T13:30:00.000Z'));
      const supabase = await mockSupabase(page);
      supabase.rpc('get_local_live_tournament', {
        id: 'tv-a11y-groups',
        status: 'active',
        state: { ...(JSON.parse(groups20Json) as Record<string, unknown>), hostingMode: 'local' },
      });

      await page.goto('/?live=tv-a11y-token&tv=1');
      await page.getByRole('button', { name: 'Toque ou pressione OK para iniciar' }).click();
      await page.clock.runFor(31_000);
      await expect(page.locator('[data-scene="ranking"]')).toBeVisible();
      await expect(page.getByText(/^Grupo [A-E]$/).first()).toBeVisible();
      await expect(page.getByText(/primeiros vão às finais/)).toBeVisible();
      expect(check('tv-ranking-groups', await scan(page), readBaseline())).toEqual([]);
    });
  });

  test.describe('TV display, mixed groups with per-gender finals pairs', () => {
    test.use({ tvModeEnabled: true });

    test('ranking scene: the men and the women, each block with its own cut line', async ({ page }) => {
      await page.clock.setFixedTime(new Date('2026-11-12T13:30:00.000Z'));
      const supabase = await mockSupabase(page);
      supabase.rpc('get_local_live_tournament', {
        id: 'tv-a11y-mixed',
        status: 'active',
        state: {
          ...(JSON.parse(readFileSync(join(__dirname, 'support', 'mixed24-pairs.json'), 'utf8')) as Record<
            string,
            unknown
          >),
          startedAt: '2026-11-12T13:00:00.000Z',
          hostingMode: 'local',
        },
      });

      await page.goto('/?live=tv-a11y-token&tv=1');
      await page.getByRole('button', { name: 'Toque ou pressione OK para iniciar' }).click();
      await page.clock.runFor(31_000);
      await expect(page.locator('[data-scene="ranking"]')).toBeVisible();
      await expect(page.getByText('Homens', { exact: true })).toBeVisible();
      await expect(page.getByText(/primeiros de cada gênero vão às finais/)).toBeVisible();
      expect(check('tv-ranking-mixed-pairs', await scan(page), readBaseline())).toEqual([]);
    });
  });

  test('tournament: rounds, ranking, finals and profile', async ({ page }) => {
    test.slow();
    const baseline = readBaseline();
    await createLocalTournament(page);
    const problems = check('rounds', await scan(page), baseline);

    await completeRoundMatches(page);
    await page.getByRole('button', { name: 'Ir para as finais →' }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'Finais' })).toBeVisible();
    problems.push(...check('finals-generate', await scan(page), baseline));
    await openRanking(page);
    await expect(page.getByRole('heading', { name: 'Ranking individual' })).toBeVisible();
    problems.push(...check('ranking', await scan(page), baseline));

    await generateFinals(page);
    problems.push(...check('finals', await scan(page), baseline));

    await page.getByRole('button', { name: 'Perfil' }).click();
    await expect(page.locator('#profileName')).toBeVisible();
    problems.push(...check('profile-panel', await scan(page), baseline));
    expect(problems).toEqual([]);
  });

  test('tournament: overview, players and settings', async ({ page }) => {
    const stored = JSON.parse(
      readFileSync(join(__dirname, '..', 'tests', 'fixtures', 'persisted', 'tournament', 'v1.json'), 'utf8'),
    ) as Record<string, unknown>;
    await page.addInitScript((value: string) => {
      if (!localStorage.getItem('setpoint.tournament.v1')) localStorage.setItem('setpoint.tournament.v1', value);
    }, JSON.stringify(stored));
    const baseline = readBaseline();
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Visão geral' })).toBeVisible();
    const problems = check('overview', await scan(page), baseline);

    await page
      .getByRole('button', { name: /Jogadores/ })
      .first()
      .click();
    await expect(page.getByRole('heading', { name: 'Jogadores inscritos' })).toBeVisible();
    problems.push(...check('players', await scan(page), baseline));

    await page
      .getByRole('button', { name: /Ajustes/ })
      .first()
      .click();
    await expect(page.getByRole('heading', { name: 'Link para acompanhar ao vivo' })).toBeVisible();
    problems.push(...check('settings', await scan(page), baseline));
    await openSettingsTab(page, 'Torneio');
    await expect(page.getByRole('heading', { name: 'Regras em jogo' })).toBeVisible();
    problems.push(...check('settings-tournament', await scan(page), baseline));
    await openSettingsTab(page, 'Dados');
    await expect(page.getByRole('heading', { name: 'Backup' })).toBeVisible();
    problems.push(...check('settings-data', await scan(page), baseline));
    expect(problems).toEqual([]);
  });

  test('tournament: the tie-draw dialog, before and after the draw', async ({ page }) => {
    // Every match ends 4 to 4 on the stored fixture, so nothing separates the eight players.
    const stored = JSON.parse(
      readFileSync(join(__dirname, '..', 'tests', 'fixtures', 'persisted', 'tournament', 'v1.json'), 'utf8'),
    ) as { rounds: { matches: Record<string, unknown>[] }[] };
    for (const round of stored.rounds)
      for (const match of round.matches) Object.assign(match, { scoreA: 4, scoreB: 4 });
    await page.addInitScript((value: string) => {
      if (!localStorage.getItem('setpoint.tournament.v1')) localStorage.setItem('setpoint.tournament.v1', value);
    }, JSON.stringify(stored));
    const baseline = readBaseline();
    await page.goto('/');
    await page
      .getByRole('button', { name: /Finais/ })
      .first()
      .click();
    await page.getByRole('button', { name: 'Gerar finais' }).click();
    const dialog = page.getByRole('dialog', { name: /Empate do/ });
    await expect(dialog).toBeVisible();
    const problems = check('tie-draw-dialog', await scan(page, false, '[role=dialog]'), baseline);
    await dialog.getByRole('button', { name: 'Realizar sorteio' }).click();
    // The list shuffles first; scan the settled result.
    await expect(dialog.getByRole('status')).toHaveText('Sorteio concluído.');
    await expect(dialog.getByRole('listitem')).toHaveCount(8);
    problems.push(...check('tie-draw-dialog-drawn', await scan(page, false, '[role=dialog]'), baseline));
    expect(problems).toEqual([]);
  });

  test('the lock screen and the dashboard sign-in', async ({ page }) => {
    const baseline = readBaseline();
    await page.addInitScript(() => {
      (window as unknown as { __SETPOINT_CONFIG__: object }).__SETPOINT_CONFIG__ = {
        production: false,
        lockScreenEnabled: true,
      };
    });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Desbloquear torneio' })).toBeVisible();
    const problems = check('lock-screen', await scan(page), baseline);
    expect(problems).toEqual([]);
  });

  test('the dashboard sign-in', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    expect(check('dashboard-login', await scan(page), readBaseline())).toEqual([]);
  });

  test("dialogs: saved tournaments, confirmation and a player's matches", async ({ page }) => {
    const baseline = readBaseline();
    await seedTwoTournaments(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Visão geral' })).toBeVisible();
    const library = await openLibrary(page);
    const problems = check('library-dialog', await scan(page, false, '[role=dialog]'), baseline);
    await library
      .getByRole('button', { name: /Fechar/ })
      .first()
      .click();

    await page
      .getByRole('button', { name: /Ajustes/ })
      .first()
      .click();
    await openSettingsTab(page, 'Dados');
    await page.getByRole('button', { name: 'Iniciar novo torneio' }).click();
    const confirm = page.getByRole('alertdialog');
    await expect(confirm).toBeVisible();
    problems.push(...check('confirm-dialog', await scan(page, false, '[role=alertdialog]'), baseline));
    await page.keyboard.press('Escape');
    await expect(confirm).toHaveCount(0);

    await page
      .getByRole('button', { name: /Ranking/ })
      .first()
      .click();
    await expect(page.getByRole('heading', { name: 'Ranking individual' })).toBeVisible();
    await page.locator('button.ranking-player-button').first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    problems.push(...check('player-matches-dialog', await scan(page, false, '[role=dialog]'), baseline));
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.getByRole('button', { name: /Como funciona/ }).click();
    await expect(page.getByRole('dialog', { name: 'Como funciona o ranking' })).toBeVisible();
    problems.push(...check('ranking-help-dialog', await scan(page, false, '[role=dialog]'), baseline));
    expect(problems).toEqual([]);
  });

  test('the share-results dialog', async ({ page }) => {
    test.slow();
    await createLocalTournament(page);
    await completeRoundMatches(page);
    await page.getByRole('button', { name: 'Ir para as finais →' }).first().click();
    await generateFinals(page);
    await completeFinalMatches(page);
    await page.getByRole('radiogroup', { name: 'Atleta para gerar a imagem' }).getByRole('radio').first().click();
    await page.getByRole('button', { name: /^Gerar imagem de / }).click();
    const dialog = page.getByRole('dialog', { name: 'Personalize e confira' });
    await expect(dialog.getByRole('img', { name: 'Prévia do card de resultados' })).toBeVisible();
    expect(check('share-results-dialog', await scan(page, false, '[role=dialog]'), readBaseline())).toEqual([]);
  });

  test.describe('guest bracket (live link, Grupos 20 finals)', () => {
    const bracketState = (): Record<string, unknown> =>
      JSON.parse(
        readFileSync(join(__dirname, '..', 'tests', 'fixtures', 'persisted', 'tournament', 'v2.json'), 'utf8'),
      ) as Record<string, unknown>;
    async function openBracket(page: Page): Promise<void> {
      const supabase = await mockSupabase(page);
      supabase.rpc('get_local_live_tournament', { id: 'live-20', status: 'active', state: bracketState() });
      await page.goto('/?live=live-read-token-123');
      await expect(page.getByRole('region', { name: 'Chave da fase final' })).toBeVisible();
    }

    test('light', async ({ page }) => {
      await openBracket(page);
      expect(check('guest-bracket', await scan(page), readBaseline())).toEqual([]);
    });

    test('dark', async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('setpoint.theme.v1', 'dark'));
      await openBracket(page);
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      expect(check('dark-guest-bracket', await scan(page), readBaseline())).toEqual([]);
    });

    test.describe('on a phone', () => {
      test.use({ viewport: { width: 390, height: 844 } });
      test('the tabs and the sliding columns', async ({ page }) => {
        await openBracket(page);
        expect(check('guest-bracket-phone', await scan(page), readBaseline())).toEqual([]);
      });
    });
  });

  test.describe('ranking board (groups of 20 and 24)', () => {
    const board = (file: string[], withFinals = false): string => {
      const state = JSON.parse(readFileSync(join(__dirname, ...file), 'utf8')) as Record<string, unknown>;
      if (!withFinals) delete state['finals'];
      return JSON.stringify(state);
    };
    const groups20 = (): string => board(['..', 'tests', 'fixtures', 'persisted', 'tournament', 'v2.json']);
    const groups24 = (): string => board(['support', 'groups24.json']);

    /** The groups open in place and the whole list unfolded: the most the board ever shows. */
    async function openBoard(page: Page, state: string, heading: string, dark = false): Promise<void> {
      await page.addInitScript(
        (init: { value: string; dark: boolean }) => {
          if (init.dark) localStorage.setItem('setpoint.theme.v1', 'dark');
          if (!localStorage.getItem('setpoint.tournament.v1'))
            localStorage.setItem('setpoint.tournament.v1', init.value);
        },
        { value: state, dark },
      );
      await page.goto('/');
      await page
        .getByRole('button', { name: /Ranking/ })
        .first()
        .click();
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
      await page.getByRole('button', { name: 'Ver a tabela do Grupo A' }).click();
      await expect(page.getByRole('table', { name: 'Tabela do Grupo A' })).toBeVisible();
      // A board split by gender has one "Ver todos" per list.
      const more = page.getByRole('button', { name: /^Ver todos/ });
      for (let left = await more.count(); left > 0; left--) await more.first().click();
    }

    test('Grupos 20, light', async ({ page }) => {
      await openBoard(page, groups20(), 'Corrida para a final');
      expect(check('ranking-board', await scan(page), readBaseline())).toEqual([]);
    });

    test('Grupos 20, dark', async ({ page }) => {
      await openBoard(page, groups20(), 'Corrida para a final', true);
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      expect(check('dark-ranking-board', await scan(page), readBaseline())).toEqual([]);
    });

    test('24 in groups, light', async ({ page }) => {
      await openBoard(page, groups24(), 'Ranking geral');
      expect(check('ranking-board-24', await scan(page), readBaseline())).toEqual([]);
    });

    test.describe('on a phone', () => {
      test.use({ viewport: { width: 390, height: 844 } });
      test('Grupos 20', async ({ page }) => {
        await openBoard(page, groups20(), 'Corrida para a final');
        expect(check('ranking-board-phone', await scan(page), readBaseline())).toEqual([]);
      });
    });

    const mixed24 = (): string => board(['support', 'mixed24.json']);
    const pairs12 = (): string => board(['support', 'pairs12.json']);

    test('mixed doubles of 24', async ({ page }) => {
      await openBoard(page, mixed24(), 'Ranking geral');
      expect(check('ranking-board-mixed', await scan(page), readBaseline())).toEqual([]);
    });

    test('mixed doubles of 24 with per-gender finals pairs: a list for each gender', async ({ page }) => {
      await openBoard(page, board(['support', 'mixed24-pairs.json']), 'Ranking dos homens');
      expect(check('ranking-board-mixed-pairs', await scan(page), readBaseline())).toEqual([]);
    });

    test('fixed pairs of 12', async ({ page }) => {
      await openBoard(page, pairs12(), 'Ranking de duplas');
      expect(check('ranking-board-pairs', await scan(page), readBaseline())).toEqual([]);
    });

    test.describe('the live link of mixed doubles of 24, on a phone', () => {
      test.use({ viewport: { width: 390, height: 844 } });
      test('the sections: Partidas and Ranking', async ({ page }) => {
        const supabase = await mockSupabase(page);
        supabase.rpc('get_local_live_tournament', { id: 'live-m24', status: 'active', state: JSON.parse(mixed24()) });
        await page.goto('/?live=live-read-token-123');
        await expect(page.getByRole('button', { name: 'Partidas' })).toHaveAttribute('aria-current', 'page');
        expect(check('guest-rounds-mixed-phone', await scan(page), readBaseline())).toEqual([]);
        await page.getByRole('button', { name: 'Ranking' }).click();
        await expect(page.getByRole('heading', { name: 'Quem vai para a final' })).toBeVisible();
        expect(check('guest-ranking-mixed-phone', await scan(page), readBaseline())).toEqual([]);
      });
    });

    test.describe('the live link of mixed doubles of 24 with per-gender finals pairs, on a phone', () => {
      test.use({ viewport: { width: 390, height: 844 } });
      test('Ranking: Resumo with the split and the viewer line', async ({ page }) => {
        const supabase = await mockSupabase(page);
        supabase.rpc('get_local_live_tournament', {
          id: 'live-m24p',
          status: 'active',
          state: JSON.parse(board(['support', 'mixed24-pairs.json'])),
        });
        await page.goto('/?live=live-read-token-123');
        await page.getByRole('button', { name: 'Ranking' }).click();
        await expect(page.getByText('Os 4 melhores homens e as 4 melhores mulheres vão para a final.')).toBeVisible();
        expect(check('guest-ranking-mixed-pairs-phone', await scan(page), readBaseline())).toEqual([]);
      });
    });

    /** Resumo with every group open and both lists unfolded: the most it ever shows. */
    async function openSummary(page: Page, dark = false): Promise<void> {
      await page.addInitScript(
        (init: { value: string; dark: boolean }) => {
          localStorage.setItem('setpoint.ranking.view.host', 'summary');
          if (init.dark) localStorage.setItem('setpoint.theme.v1', 'dark');
          if (!localStorage.getItem('setpoint.tournament.v1'))
            localStorage.setItem('setpoint.tournament.v1', init.value);
        },
        { value: groups20(), dark },
      );
      await page.goto('/');
      await page
        .getByRole('button', { name: /Ranking/ })
        .first()
        .click();
      await expect(page.getByRole('heading', { name: 'Quem vai para a final' })).toBeVisible();
      for (const summary of await page.locator('details > summary').all()) {
        const details = summary.locator('xpath=..');
        if ((await details.getAttribute('open')) === null) await summary.click();
      }
      await expect(page.getByRole('table', { name: 'Corrida para a final' })).toBeVisible();
    }

    test('Resumo, light', async ({ page }) => {
      await openSummary(page);
      expect(check('ranking-board-summary', await scan(page), readBaseline())).toEqual([]);
    });

    test('Resumo, dark', async ({ page }) => {
      await openSummary(page, true);
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      expect(check('dark-ranking-board-summary', await scan(page), readBaseline())).toEqual([]);
    });

    test.describe('the live link, on a phone', () => {
      test.use({ viewport: { width: 390, height: 844 } });
      test('Resumo with the guest line', async ({ page }) => {
        await page.addInitScript(() =>
          localStorage.setItem('setpoint.profile.v1', JSON.stringify({ name: 'Diego', autoJoin: false })),
        );
        const supabase = await mockSupabase(page);
        supabase.rpc('get_local_live_tournament', { id: 'live-20', status: 'active', state: JSON.parse(groups20()) });
        await page.goto('/?live=live-read-token-123');
        await page.getByRole('button', { name: 'Ranking' }).click();
        await expect(page.getByText(/Você: Diego\./)).toBeVisible();
        expect(check('guest-ranking-summary-phone', await scan(page), readBaseline())).toEqual([]);
      });
    });
  });

  test.describe('dark theme', () => {
    test('overview, players, rounds, ranking and settings', async ({ page }) => {
      test.slow();
      const stored = JSON.parse(
        readFileSync(join(__dirname, '..', 'tests', 'fixtures', 'persisted', 'tournament', 'v1.json'), 'utf8'),
      ) as Record<string, unknown>;
      await page.addInitScript((value: string) => {
        localStorage.setItem('setpoint.theme.v1', 'dark');
        if (!localStorage.getItem('setpoint.tournament.v1')) localStorage.setItem('setpoint.tournament.v1', value);
      }, JSON.stringify(stored));
      const baseline = readBaseline();
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1, name: 'Visão geral' })).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      const problems = check('dark-overview', await scan(page), baseline);
      for (const [name, button, heading] of [
        ['dark-players', /Jogadores/, 'Jogadores'],
        ['dark-rounds', /Partidas/, 'Partidas'],
        ['dark-ranking', /Ranking/, 'Ranking'],
        ['dark-settings', /Ajustes/, 'Ajustes'],
      ] as const) {
        await page.getByRole('button', { name: button }).first().click();
        await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
        problems.push(...check(name, await scan(page), baseline));
      }
      expect(problems).toEqual([]);
    });

    test.describe('landing and setup', () => {
      test.use({ onboarding: { skipLanding: false, disableTour: true, skipProfilePrompt: true } });
      test('dark landing', async ({ page }) => {
        await page.addInitScript(() => localStorage.setItem('setpoint.theme.v1', 'dark'));
        await page.goto('/');
        await expect(page.getByRole('heading', { name: 'Seu torneio de beach tennis. Mais fácil.' })).toBeVisible();
        expect(check('dark-landing', await scan(page), readBaseline())).toEqual([]);
      });
    });

    test('dark setup', async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('setpoint.theme.v1', 'dark'));
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Configure a competição' })).toBeVisible();
      expect(check('dark-setup', await scan(page), readBaseline())).toEqual([]);
    });
  });
});
