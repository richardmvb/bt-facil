import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import type { TournamentState } from '../src/app/core/models';
import {
  completeFinalMatches,
  completeRoundMatches,
  expect,
  generateFinals,
  openRanking,
  test,
} from './support/fixtures';
import { withFinals } from './support/final-states';
import { openLibrary, seedTwoTournaments } from './support/library';
import { openSettingsTab, openTableRules } from './support/settings';
import { skipToVariation } from './support/setup-onboarding';
import { mockSupabase, tournamentFixture } from './support/supabase-mock';
import { initialTvScene, TV_CLOCK, TV_SCENES, type TvSceneName, tvSceneEnds, tvSceneState } from './support/tv-scenes';

/**
 * Visual baselines: screenshots of the key pages and overlays in e2e/__screenshots__, on desktop in light and dark, and at
 * phone width in light (the stylesheet has dozens of phone-only rules). The six TV scenes also have 1920×1080 and 1366×768
 * baselines. They are expected output, not a suppression baseline.
 * A change that is meant to be visual regenerates them with `npm run e2e:visual:update` (the Playwright image CI uses)
 * and the PR names each image that changed. A style refactor must pass them unchanged.
 */

/** Fixed so every elapsed-time label reads the same on every run. */
const NOW = new Date('2026-11-12T13:30:00.000Z');

const tournamentJson = readFileSync(
  join(__dirname, '..', 'tests', 'fixtures', 'persisted', 'tournament', 'v1.json'),
  'utf8',
);

const groups20Json = readFileSync(
  join(__dirname, '..', 'tests', 'fixtures', 'persisted', 'tournament', 'v2.json'),
  'utf8',
);

/** 24 players in 6 groups, every group match scored, no finals yet (e2e/support/groups24.json). */
const groups24Json = readFileSync(join(__dirname, 'support', 'groups24.json'), 'utf8');

/** 24 players in mixed doubles groups and 12 players in fixed pairs: every group match scored, no finals yet. */
const mixed24Json = readFileSync(join(__dirname, 'support', 'mixed24.json'), 'utf8');
const pairs12Json = readFileSync(join(__dirname, 'support', 'pairs12.json'), 'utf8');
/** The same mixed 24 drawn after the per-gender finals pairs rule (it carries `mixedFinalPairs`): one list per gender. */
const mixed24PairsJson = readFileSync(join(__dirname, 'support', 'mixed24-pairs.json'), 'utf8');

/** The Grupos 20 fixture without its finals: the group stage is over, so the ranking board shows open. */
const groups20BoardJson = ((): string => {
  const state = JSON.parse(groups20Json) as Record<string, unknown>;
  delete state['finals'];
  return JSON.stringify(state);
})();

/** A Super 16 on 3 courts (11 rounds) whose finals are generated and partly scored: e2e/support/super16-*.json. */
const super16SemisJson = readFileSync(join(__dirname, 'support', 'super16-semis.json'), 'utf8');
const super16KnockoutJson = readFileSync(join(__dirname, 'support', 'super16-knockout.json'), 'utf8');
/** The same Super 16 stopped after an early finish: the rest of the rounds is cancelled, the direct finals have no score. */
const super16EarlyFinishJson = readFileSync(join(__dirname, 'support', 'super16-early-finish.json'), 'utf8');
/** The early-finish Super 16 before the finals: Ajustes still offers the "Pode encerrar antes" switch. */
const super16EarlyOpenJson = ((): string => {
  const state = JSON.parse(super16EarlyFinishJson) as Record<string, unknown>;
  delete state['finals'];
  return JSON.stringify(state);
})();

/** Store a tournament in the active slot before the app loads; a reload keeps whatever the test changed. */
async function seed(page: Page, state: string | object): Promise<void> {
  await page.addInitScript(
    (value: string) => {
      if (!localStorage.getItem('setpoint.tournament.v1')) localStorage.setItem('setpoint.tournament.v1', value);
    },
    typeof state === 'string' ? state : JSON.stringify(state),
  );
}

type Theme = 'light' | 'dark';
interface Config {
  theme: Theme;
  phone: boolean;
}
const DESKTOP = { width: 1280, height: 720 };
const PHONE = { width: 390, height: 844 };
const CONFIGS: Config[] = [
  { theme: 'light', phone: false },
  { theme: 'dark', phone: false },
  { theme: 'light', phone: true },
];

/** Wait for the web fonts and stop every transition, so the shot is of a settled page. */
async function settle(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  // No leftover focus ring, spinner or hover from the last interaction.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.mouse.move(0, 0);
  await page.addStyleTag({
    // The TV's "Atualizado há N s" counts from the last poll, whose mocked response lands in real time while the clock is
    // fake: it reads "há 0 s" or "há 1 s" from run to run, and "1" is narrower, so its box (and any mask over it)
    // changes width. The text is not in the shot; the dot and "Ao vivo" are.
    content: `*, *::before, *::after { transition: none !important; animation: none !important; }
      .tv-live-state small { display: none !important; }`,
  });
}

const TV_VIEWPORTS = [
  { width: 1920, height: 1080 },
  { width: 1366, height: 768 },
] as const;

for (const viewport of TV_VIEWPORTS) {
  test.describe(`TV visual baselines (${viewport.width}×${viewport.height})`, () => {
    test.use({
      viewport,
      tvModeEnabled: true,
      onboarding: { skipLanding: true, disableTour: true, skipProfilePrompt: true },
    });

    // `ranking-groups` is the ranking scene of a group tournament: group tags and the cut line. `ranking-mixed-pairs`
    // is the one of a mixed group tournament with per-gender finals pairs: the men and the women, a cut in each.
    const GROUP_SCENES = { 'ranking-groups': groups20Json, 'ranking-mixed-pairs': mixed24PairsJson } as const;
    for (const scene of [...TV_SCENES, ...(Object.keys(GROUP_SCENES) as (keyof typeof GROUP_SCENES)[])] as const) {
      test(scene, async ({ page }) => {
        // The rotation ticks every second and the countdown shows them, so the clock must stand still until the
        // test advances it; a fixed Date alone leaves the timers running in real time.
        await page.clock.install({ time: NOW });
        await page.clock.pauseAt(new Date(NOW.getTime() + 1000));
        await page.addInitScript(() => {
          localStorage.setItem('setpoint.theme.v1', 'light');
          let fullscreenElement: Element | null = null;
          Object.defineProperty(document, 'fullscreenElement', {
            configurable: true,
            get: () => fullscreenElement,
          });
          // On the prototype, not on `<html>`: it does not exist yet when this script runs, so an instance patch
          // throws and leaves the real browser calls, which are slow under load.
          Object.defineProperty(Element.prototype, 'requestFullscreen', {
            configurable: true,
            value: () => {
              fullscreenElement = document.documentElement;
              return Promise.resolve();
            },
          });
          Object.defineProperty(document, 'exitFullscreen', {
            configurable: true,
            value: () => {
              fullscreenElement = null;
              return Promise.resolve();
            },
          });
          // Denied, as headless Chromium does: the baselines show the "tela ligada" warning.
          Object.defineProperty(navigator, 'wakeLock', {
            configurable: true,
            value: { request: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) },
          });
        });
        if (scene === 'panel') await page.addInitScript(() => localStorage.setItem('setpoint.tv.layout', 'panel'));
        const supabase = await mockSupabase(page);
        supabase.rpc('get_local_live_tournament', {
          id: 'tv-visual',
          status: scene === 'podium' ? 'completed' : 'active',
          state: {
            ...(scene in GROUP_SCENES
              ? ({
                  ...JSON.parse(GROUP_SCENES[scene as keyof typeof GROUP_SCENES]),
                  startedAt: NOW.toISOString(),
                } as TournamentState)
              : tvSceneState(scene as TvSceneName, NOW)),
            hostingMode: 'local',
          },
        });
        await page.goto('/?live=tv-visual-token&tv=1');
        // The rotation timer starts with the first scene, so the clock may only move once one is on screen.
        await expect(
          page.locator(
            scene in GROUP_SCENES ? '[data-scene]' : `[data-scene="${initialTvScene(scene as TvSceneName)}"]`,
          ),
        ).toBeVisible();
        await page.getByRole('button', { name: 'Toque ou pressione OK para iniciar' }).click();
        const ends = scene in GROUP_SCENES ? null : tvSceneEnds(scene as TvSceneName, NOW);
        if (ends) {
          supabase.rpc('get_local_live_tournament', {
            id: 'tv-visual',
            status: 'active',
            state: { ...ends, hostingMode: 'local' },
          });
        }
        const clock = scene in GROUP_SCENES ? { run: 31, shows: 'ranking' } : TV_CLOCK[scene as TvSceneName];
        if (clock.run) await page.clock.runFor(clock.run * 1000);
        await expect(page.locator(`[data-scene="${clock.shows}"]`)).toBeVisible();
        if (scene === 'waiting' || scene === 'podium') {
          await expect(page.locator('app-qr-code img')).toBeVisible();
        }
        if (scene === 'menu') {
          await page.getByRole('button', { name: /Menu/ }).click();
          await expect(page.getByRole('dialog', { name: 'Menu da TV' })).toBeVisible();
        }
        await settle(page);
        await expect(page).toHaveScreenshot(`tv-${scene}-${viewport.width}x${viewport.height}.png`, {
          animations: 'disabled',
          caret: 'hide',
          // Rounded card edges can differ by one color level between CI runners.
          maxDiffPixels: 8,
        });
      });
    }
  });
}

for (const viewport of TV_VIEWPORTS) {
  test.describe(`TV code entry baseline (${viewport.width}×${viewport.height})`, () => {
    test.use({
      viewport,
      tvModeEnabled: true,
      onboarding: { skipLanding: true, disableTour: true, skipProfilePrompt: true },
    });

    test('tv-entry', async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('setpoint.theme.v1', 'light'));
      await mockSupabase(page);
      await page.goto('/tv');
      await expect(page.getByRole('heading', { name: 'Digite o código da TV' })).toBeVisible();
      await settle(page);
      await expect(page).toHaveScreenshot(`tv-entry-${viewport.width}x${viewport.height}.png`, {
        animations: 'disabled',
        caret: 'hide',
      });
    });
  });
}

/**
 * Grow the viewport to the page height before a full-page shot. Otherwise the sticky header and the floating tab bar
 * are pasted over the middle of the content. Two passes, because a taller viewport can change viewport-relative sizes.
 */
async function fitViewportToPage(page: Page, base: { width: number; height: number }): Promise<void> {
  // Start from the default height: scrollHeight never reports less than the viewport, so a page shorter than the last shot would keep its height.
  await page.setViewportSize(base);
  for (let pass = 0; pass < 2; pass++) {
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: base.width, height });
    await page.evaluate(() => document.fonts.ready);
  }
}

for (const config of CONFIGS) {
  const { theme, phone } = config;
  const base = phone ? PHONE : DESKTOP;
  const tag = (name: string): string => `${phone ? 'phone-' : ''}${name}-${theme}.png`;

  /** A whole page, from the top, with the sticky bars where a visitor sees them. */
  const page_ = async (page: Page, name: string): Promise<void> => {
    await settle(page);
    await fitViewportToPage(page, base);
    await expect(page).toHaveScreenshot(tag(name), {
      fullPage: true,
      animations: 'disabled',
      caret: 'hide',
      maxDiffPixels: 32,
    });
  };
  /** What is on screen now: for panels, popovers and dialogs that float over the page. */
  const view = async (page: Page, name: string): Promise<void> => {
    // The size a visitor has: dialogs are sized from the viewport height, and a previous full-page shot may have made it page-tall.
    await page.setViewportSize(base);
    // Shrinking the viewport can leave the page behind the dialog at a scroll position that varies from run to run.
    await page.evaluate(
      () =>
        new Promise<void>((done) => {
          window.scrollTo(0, 0);
          // Autofocus can leave a scrollable dialog a pixel down, depending on timing.
          for (const element of document.querySelectorAll<HTMLElement>('.cdk-overlay-container *'))
            element.scrollTop = 0;
          requestAnimationFrame(() => requestAnimationFrame(() => done()));
        }),
    );
    await settle(page);
    // The dimmed, blurred top bar under the backdrop differs between runs by a few pixels (1 to 53 seen, 1 level each) at the corners of the brand mark, like the fixed bars of full-page shots.
    await expect(page).toHaveScreenshot(tag(name), { animations: 'disabled', caret: 'hide', maxDiffPixels: 64 });
  };
  const startFromFixture = async (page: Page): Promise<void> => {
    // Start from the stored fixture, not a fresh draw, so the players and fixtures never depend on random calls at load.
    await page.addInitScript((state: string) => {
      if (!localStorage.getItem('setpoint.tournament.v1')) localStorage.setItem('setpoint.tournament.v1', state);
    }, tournamentJson);
    await page.goto('/');
    await page
      .getByRole('button', { name: /Partidas/ })
      .first()
      .click();
    await expect(page.getByRole('heading', { name: 'Partidas', exact: true })).toBeVisible();
  };

  test.describe(`visual baselines (${phone ? 'phone ' : ''}${theme})`, () => {
    test.use({ viewport: base });

    test.beforeEach(async ({ page }, testInfo) => {
      // The projection computes in time slices that read the clock, so it never finishes under a frozen Date. It shows no elapsed time.
      if (testInfo.title !== 'projection') await page.clock.setFixedTime(NOW);
      await page.addInitScript((mode: Theme) => localStorage.setItem('setpoint.theme.v1', mode), theme);
    });

    test.describe('landing', () => {
      test.use({ onboarding: { skipLanding: false, disableTour: true, skipProfilePrompt: true } });
      test('landing', async ({ page }) => {
        await page.goto('/');
        await expect(page.getByRole('heading', { name: 'Seu torneio de beach tennis. Mais fácil.' })).toBeVisible();
        await page_(page, 'landing');
      });
    });

    test('setup', async ({ page }) => {
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Configure a competição' })).toBeVisible();
      await page_(page, 'setup');
    });

    test.describe('setup, cards version of step 1', () => {
      test.use({ setupCards: true });
      test('setup cards', async ({ page }) => {
        await page.goto('/');
        await skipToVariation(page, 'SUPER');
        await page.getByRole('radio', { name: /Duplas mistas/ }).click();
        await page.locator('#setupSize').fill('2');
        await expect(page.getByRole('radio', { name: /Super 12 · 3 quadras/ })).toHaveAttribute('aria-checked', 'true');
        await page_(page, 'setup-cards');
      });
    });

    test.describe('setup tour', () => {
      test.use({ onboarding: { skipLanding: true, disableTour: false, skipProfilePrompt: true } });
      test('tour popover', async ({ page }) => {
        await page.goto('/');
        await expect(page.locator('.driver-popover')).toBeVisible();
        await view(page, 'tour');
      });
    });

    test('rounds, ranking, finals, dialogs and podium', async ({ page }) => {
      test.slow();
      await startFromFixture(page);
      await completeRoundMatches(page);
      await page_(page, 'rounds');

      await page.getByRole('button', { name: 'Ir para as finais →' }).first().click();
      await openRanking(page);
      await expect(page.getByRole('heading', { name: 'Ranking individual' })).toBeVisible();
      await page_(page, 'ranking');

      await generateFinals(page);
      await page_(page, 'finals');

      await completeFinalMatches(page);
      await expect(page.getByRole('button', { name: 'Finalizar torneio' })).toBeVisible();
      await page.getByRole('radiogroup', { name: 'Atleta para gerar a imagem' }).getByRole('radio').first().click();
      await page.getByRole('button', { name: /^Gerar imagem de / }).click();
      const share = page.getByRole('dialog', { name: 'Personalize e confira' });
      // The preview is drawn on a canvas and handed over as an image: wait until it is on screen and decoded.
      const preview = share.getByRole('img', { name: 'Prévia do card de resultados' });
      await expect(preview).toBeVisible({ timeout: 20_000 });
      await expect
        .poll(() =>
          preview.evaluate((el) => (el instanceof HTMLImageElement ? el.complete && el.naturalWidth > 0 : true)),
        )
        .toBe(true);
      await view(page, 'share-results');
      await page.keyboard.press('Escape');
      await expect(share).toHaveCount(0);

      await page.getByRole('button', { name: 'Finalizar torneio' }).click();
      const confirm = page.getByRole('alertdialog', { name: /Finalizar o torneio/ });
      await confirm.getByRole('button', { name: 'Finalizar torneio' }).click();
      await expect(confirm).toHaveCount(0);
      // Finishing opens the final report in Ajustes; the podium is on Finais.
      await expect(page.getByRole('heading', { name: 'Relatório final' })).toBeVisible();
      await page_(page, 'final-report');
      await page
        .getByRole('button', { name: /Finais/ })
        .first()
        .click();
      await expect(page.locator('.podium-duration')).toBeVisible();
      await page_(page, 'podium');
    });

    test('projection', async ({ page }) => {
      // The host's projection needs a shared tournament with qualification stats and round 1 finished (as in shared-view.spec).
      const state = JSON.parse(tournamentJson) as Record<string, unknown>;
      const rounds = state['rounds'] as { matches: Record<string, unknown>[] }[];
      Object.assign(rounds[0].matches[1], { scoreA: 4, scoreB: 1 });
      const shared = {
        ...state,
        rounds,
        hostingMode: 'shared',
        qualificationStats: true,
        sharedTournamentId: 'shared-1',
      };
      await page.addInitScript((value: string) => {
        if (!localStorage.getItem('setpoint.tournament.v1')) localStorage.setItem('setpoint.tournament.v1', value);
      }, JSON.stringify(shared));
      await mockSupabase(page);
      await page.goto('/');
      await page.getByRole('button', { name: /^Projeção/ }).click();
      await expect(page.getByText('CAMINHO DE')).toBeVisible();
      // The "Projeção liberada!" tip in the bar leaves on a timer; wait for it so the shot never catches it mid-way.
      await expect(page.locator('.main-nav .nav-tip')).toHaveCount(0, { timeout: 15_000 });
      await page_(page, 'projection');
    });

    test('profile panel', async ({ page }) => {
      await page.goto('/');
      await page.getByRole('button', { name: 'Perfil' }).click();
      await expect(page.locator('#profileName')).toBeVisible();
      await view(page, 'profile');
    });

    test('library and delete confirmation', async ({ page }) => {
      await seedTwoTournaments(page);
      await page.goto('/');
      const library = await openLibrary(page);
      await view(page, 'library');
      await library.getByRole('button', { name: 'Excluir Torneio antigo' }).click();
      await expect(page.getByRole('alertdialog', { name: 'Excluir este torneio salvo?' })).toBeVisible();
      await view(page, 'confirm-delete');
    });

    test('live viewer', async ({ page }) => {
      const supabase = await mockSupabase(page);
      supabase.rpc('get_local_live_tournament', {
        id: 'live-1',
        status: 'active',
        state: { ...tournamentFixture(), hostingMode: 'local' },
      });
      await page.goto('/?live=live-read-token-123');
      await expect(page.getByRole('heading', { level: 1, name: 'Fixture v1' })).toBeVisible();
      await expect(page.getByRole('progressbar', { name: 'Progresso do torneio' })).toBeVisible();
      await page_(page, 'live-viewer');
    });

    test('groups 20 setup', async ({ page }) => {
      await page.goto('/');
      await page
        .locator('#tournamentMode')
        .getByRole('radio', { name: /^Grupos/ })
        .click();
      // The size slider lists 8, 12, 20 and 24: index 2 is 20.
      await page.locator('#setupSize').fill('2');
      await expect(page.getByRole('radio', { name: /4 grupos de 5/ })).toBeVisible();
      await page_(page, 'setup-groups20');
    });

    test('groups 20 ranking and bracket', async ({ page }) => {
      await page.addInitScript((state: string) => {
        if (!localStorage.getItem('setpoint.tournament.v1')) localStorage.setItem('setpoint.tournament.v1', state);
      }, groups20Json);
      await page.goto('/');
      await page
        .getByRole('button', { name: /Ranking/ })
        .first()
        .click();
      await expect(page.getByText('Corrida para a final')).toBeVisible();
      await page_(page, 'ranking-groups20');
    });

    test('groups 20 bracket view', async ({ page }) => {
      await page.addInitScript((state: string) => {
        if (!localStorage.getItem('setpoint.tournament.v1')) localStorage.setItem('setpoint.tournament.v1', state);
      }, groups20Json);
      await page.goto('/');
      // The finals have their own page since #117; the fixture already has them.
      await page
        .getByRole('button', { name: /Finais/ })
        .first()
        .click();
      await page.getByRole('button', { name: 'Chave', exact: true }).click();
      await expect(page.getByRole('region', { name: 'Chave da fase final' })).toBeVisible();
      await page_(page, 'finals-groups20-bracket');
    });

    test('groups 20 live viewer', async ({ page }) => {
      const supabase = await mockSupabase(page);
      supabase.rpc('get_local_live_tournament', {
        id: 'live-20',
        status: 'active',
        state: JSON.parse(groups20Json),
      });
      await page.goto('/?live=live-read-token-123');
      await expect(page.getByRole('heading', { level: 1, name: 'Fixture v2 Grupos 20' })).toBeVisible();
      // The finals exist, so a guest opens on Finais.
      await expect(page.getByRole('region', { name: 'Chave da fase final' })).toBeVisible();
      await page_(page, 'live-viewer-groups20');
    });

    test('groups 20 ranking board', async ({ page }) => {
      await page.addInitScript((state: string) => {
        if (!localStorage.getItem('setpoint.tournament.v1')) localStorage.setItem('setpoint.tournament.v1', state);
      }, groups20BoardJson);
      await page.goto('/');
      await page
        .getByRole('button', { name: /Ranking/ })
        .first()
        .click();
      await expect(page.getByRole('heading', { name: 'Corrida para a final' })).toBeVisible();
      await page_(page, 'ranking-groups20-board');
    });

    test('groups 24 ranking board', async ({ page }) => {
      await page.addInitScript((state: string) => {
        if (!localStorage.getItem('setpoint.tournament.v1')) localStorage.setItem('setpoint.tournament.v1', state);
      }, groups24Json);
      await page.goto('/');
      await page
        .getByRole('button', { name: /Ranking/ })
        .first()
        .click();
      await expect(page.getByRole('heading', { name: 'Ranking geral' })).toBeVisible();
      await page_(page, 'ranking-groups24-board');
    });

    test('groups 20 ranking summary', async ({ page }) => {
      await page.addInitScript((state: string) => {
        localStorage.setItem('setpoint.ranking.view.host', 'summary');
        if (!localStorage.getItem('setpoint.tournament.v1')) localStorage.setItem('setpoint.tournament.v1', state);
      }, groups20BoardJson);
      await page.goto('/');
      await page
        .getByRole('button', { name: /Ranking/ })
        .first()
        .click();
      await expect(page.getByRole('heading', { name: 'Quem vai para a final' })).toBeVisible();
      await page_(page, 'ranking-groups20-summary');
    });

    test('groups 24 ranking summary', async ({ page }) => {
      await page.addInitScript((state: string) => {
        localStorage.setItem('setpoint.ranking.view.host', 'summary');
        if (!localStorage.getItem('setpoint.tournament.v1')) localStorage.setItem('setpoint.tournament.v1', state);
      }, groups24Json);
      await page.goto('/');
      await page
        .getByRole('button', { name: /Ranking/ })
        .first()
        .click();
      await expect(page.getByRole('heading', { name: 'Quem vai para a final' })).toBeVisible();
      await page_(page, 'ranking-groups24-summary');
    });

    test('groups 20 live viewer ranking board', async ({ page }) => {
      // A guest opens on Resumo, with a line about themselves (the name saved on the device is in the tournament).
      await page.addInitScript(() =>
        localStorage.setItem('setpoint.profile.v1', JSON.stringify({ name: 'Diego', autoJoin: false })),
      );
      const supabase = await mockSupabase(page);
      supabase.rpc('get_local_live_tournament', {
        id: 'live-20',
        status: 'active',
        state: JSON.parse(groups20BoardJson),
      });
      await page.goto('/?live=live-read-token-123');
      await expect(page.getByRole('heading', { level: 1, name: 'Fixture v2 Grupos 20' })).toBeVisible();
      await page.getByRole('button', { name: 'Ranking' }).click();
      await expect(page.getByRole('heading', { name: 'Quem vai para a final' })).toBeVisible();
      await expect(page.getByText(/Você: Diego\./)).toBeVisible();
      await page_(page, 'live-viewer-groups20-board');
    });

    test('groups 24 mixed ranking board', async ({ page }) => {
      await page.addInitScript((state: string) => {
        if (!localStorage.getItem('setpoint.tournament.v1')) localStorage.setItem('setpoint.tournament.v1', state);
      }, mixed24Json);
      await page.goto('/');
      await page
        .getByRole('button', { name: /Ranking/ })
        .first()
        .click();
      await expect(page.getByRole('heading', { name: 'Ranking geral' })).toBeVisible();
      await page_(page, 'ranking-groups24-mixed-board');
    });

    test('groups 24 mixed ranking board, per-gender finals pairs', async ({ page }) => {
      await page.addInitScript((state: string) => {
        if (!localStorage.getItem('setpoint.tournament.v1')) localStorage.setItem('setpoint.tournament.v1', state);
      }, mixed24PairsJson);
      await page.goto('/');
      await page
        .getByRole('button', { name: /Ranking/ })
        .first()
        .click();
      await expect(page.getByRole('heading', { name: 'Ranking dos homens' })).toBeVisible();
      await page_(page, 'ranking-groups24-mixed-pairs-board');
    });

    test('fixed pairs 12 ranking board', async ({ page }) => {
      await page.addInitScript((state: string) => {
        if (!localStorage.getItem('setpoint.tournament.v1')) localStorage.setItem('setpoint.tournament.v1', state);
      }, pairs12Json);
      await page.goto('/');
      await page
        .getByRole('button', { name: /Ranking/ })
        .first()
        .click();
      await expect(page.getByRole('heading', { name: 'Ranking de duplas' })).toBeVisible();
      await page_(page, 'ranking-pairs12-board');
    });

    test('groups 24 mixed live viewer: matches and ranking', async ({ page }) => {
      const supabase = await mockSupabase(page);
      supabase.rpc('get_local_live_tournament', { id: 'live-m24', status: 'active', state: JSON.parse(mixed24Json) });
      await page.goto('/?live=live-read-token-123');
      await expect(page.getByRole('heading', { level: 1, name: 'Fixture Grupos 24 mistos' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Partidas' })).toHaveAttribute('aria-current', 'page');
      await page_(page, 'live-viewer-groups24-mixed-rounds');
      await page.getByRole('button', { name: 'Ranking' }).click();
      await expect(page.getByRole('heading', { name: 'Quem vai para a final' })).toBeVisible();
      await page_(page, 'live-viewer-groups24-mixed-ranking');
    });

    test('groups 24 mixed live viewer, per-gender finals pairs: ranking', async ({ page }) => {
      const supabase = await mockSupabase(page);
      supabase.rpc('get_local_live_tournament', {
        id: 'live-m24p',
        status: 'active',
        state: JSON.parse(mixed24PairsJson),
      });
      await page.goto('/?live=live-read-token-123');
      await expect(page.getByRole('heading', { level: 1, name: 'Fixture Grupos 24 mistos por gênero' })).toBeVisible();
      await page.getByRole('button', { name: 'Ranking' }).click();
      await expect(page.getByText('Os 4 melhores homens e as 4 melhores mulheres vão para a final.')).toBeVisible();
      await page_(page, 'live-viewer-groups24-mixed-pairs-ranking');
    });

    test('settings: the three tabs and the early-finish switch', async ({ page }) => {
      await seed(page, super16EarlyOpenJson);
      await page.goto('/');
      await page
        .getByRole('button', { name: /Ajustes/ })
        .first()
        .click();
      await expect(page.getByRole('heading', { level: 1, name: 'Ajustes' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Gerar e copiar link' })).toBeVisible();
      await page_(page, 'settings-share');
      await openTableRules(page);
      await expect(page.getByRole('checkbox', { name: /Pode encerrar antes/ })).toBeChecked();
      await page_(page, 'settings-tournament');
      await openSettingsTab(page, 'Dados');
      await expect(page.getByRole('button', { name: 'Iniciar novo torneio' })).toBeVisible();
      await page_(page, 'settings-data');
    });

    for (const [id, json, first] of [
      ['semis', super16SemisJson, '.final-match.semifinal'],
      ['knockout', super16KnockoutJson, '.final-match.quarterfinal'],
    ] as const) {
      test(`finals ${id}: scores and bracket`, async ({ page }) => {
        await seed(page, json);
        await page.goto('/');
        await page
          .getByRole('button', { name: /Finais/ })
          .first()
          .click();
        await expect(page.locator(first).first()).toBeVisible();
        await page_(page, `finals-${id}-games`);
        await page.getByRole('button', { name: 'Chave', exact: true }).click();
        await expect(page.getByRole('region', { name: 'Chave da fase final' })).toBeVisible();
        await page_(page, `finals-${id}-bracket`);
      });
    }

    test('professional final: sets with the super tie-break, and a wrong score in red', async ({ page }) => {
      await seed(page, withFinals());
      await page.goto('/');
      await page
        .getByRole('button', { name: /Finais/ })
        .first()
        .click();
      await page
        .getByRole('radiogroup', { name: 'Formato do jogo' })
        .getByRole('radio', { name: /Profissional/ })
        .click();
      const lines = async (n: number, a: string, b: string, side: 'set' | 'super', card: number): Promise<void> => {
        const field = (team: 1 | 2): ReturnType<Page['getByRole']> =>
          page
            .getByRole('spinbutton', {
              name:
                side === 'set' ? `Games da dupla ${team} no set ${n}` : `Pontos da dupla ${team} no super tie-break`,
            })
            .nth(card);
        await field(1).fill(a);
        await field(2).fill(b);
      };
      // The championship: one set each, then the super tie-break to 10. The third place: a set that cannot be.
      await lines(1, '6', '4', 'set', 0);
      await lines(2, '3', '6', 'set', 0);
      await lines(0, '10', '8', 'super', 0);
      await lines(1, '9', '3', 'set', 1);
      await expect(page.getByText('● Registrado')).toBeVisible();
      await expect(page.getByText(/Placar inválido: o set vai até 6 games/)).toBeVisible();
      await page_(page, 'finals-pro-sets');
    });

    test('professional final: point by point', async ({ page }) => {
      await seed(page, withFinals());
      await page.goto('/');
      await page
        .getByRole('button', { name: /Finais/ })
        .first()
        .click();
      await page
        .getByRole('radiogroup', { name: 'Formato do jogo' })
        .getByRole('radio', { name: /Profissional/ })
        .click();
      await page.getByRole('button', { name: 'Ativar ponto a ponto' }).click();
      const first = page.getByRole('button', { name: 'Adicionar ponto à dupla 1' });
      const second = page.getByRole('button', { name: 'Adicionar ponto à dupla 2' });
      // 24 points win set 1 by 6-0; then the second set goes 15-0, 15-15 and 30-15.
      for (let index = 0; index < 24; index++) await first.click();
      await expect(page.getByText('SETS 1-0 · 6-0')).toBeVisible();
      await first.click();
      await second.click();
      await first.click();
      await page_(page, 'finals-pro-live');
    });

    test('live viewer after an early finish: the finals and the cancelled matches', async ({ page }) => {
      const supabase = await mockSupabase(page);
      supabase.rpc('get_local_live_tournament', {
        id: 'live-early',
        status: 'active',
        state: JSON.parse(super16EarlyFinishJson),
      });
      await page.goto('/?live=live-read-token-123');
      await expect(page.getByRole('heading', { level: 1, name: 'Super 16 encerrado antes' })).toBeVisible();
      // The finals exist, so a guest opens on Finais.
      await expect(page.getByRole('button', { name: 'Finais' })).toHaveAttribute('aria-current', 'page');
      await page_(page, 'live-viewer-early-finish-finals');
      await page.getByRole('button', { name: 'Partidas' }).click();
      // The rounds that were not played sit in the history, each row marked as cancelled; open the first one.
      const cancelled = page.locator('details.arena-history', { has: page.locator('em.cancelled') }).first();
      await cancelled.locator('summary').click();
      await expect(cancelled.getByText('Cancelada').first()).toBeVisible();
      await page_(page, 'live-viewer-early-finish-rounds');
    });

    test.describe('onboarding of step 1', () => {
      test.use({ setupCards: true });
      test('format, name, help sheet and the sizes of Grupos', async ({ page }) => {
        await page.goto('/');
        await expect(page.getByRole('heading', { name: 'Que torneio vai ser?' })).toBeVisible();
        await page_(page, 'onboarding-format');
        await page.getByRole('button', { name: 'Como funciona ›' }).nth(1).click();
        await expect(page.getByRole('dialog', { name: 'Como funciona Grupos' })).toBeVisible();
        // The brand mark under the dimmed, blurred backdrop is the one source of pixel noise in an overlay shot (83 pixels
        // seen on the phone sheet, over the 64 `view` allows): keep its box, hide its paint, so this shot cannot flake.
        const hideMark = await page.addStyleTag({ content: '.brand-mark { visibility: hidden !important; }' });
        await view(page, 'onboarding-help');
        await hideMark.evaluate((style: Element) => style.remove());
        await page.getByRole('button', { name: 'Escolher Grupos' }).click();
        await expect(page.getByRole('heading', { name: 'Como se chama?' })).toBeVisible();
        await page_(page, 'onboarding-name');
        await page.getByRole('button', { name: /^Pular/ }).click();
        await expect(page.getByRole('heading', { name: 'Quem joga?' })).toBeVisible();
        // The size slider of open groups lists 8, 12, 20 and 24: index 2 is 20.
        await page.locator('#setupSize').fill('2');
        await expect(page.getByRole('radio', { name: /4 grupos de 5/ })).toBeVisible();
        await page_(page, 'onboarding-groups20');
      });
    });

    test('setup of the mixed Super 16 on 3 courts', async ({ page }) => {
      await page.goto('/');
      await page.getByRole('radio', { name: /Duplas mistas/ }).click();
      await page.locator('#setupSize').fill('3');
      await expect(page.getByText(/^Escolha 3 quadras para jogar em 11 rodadas/)).toBeVisible();
      await page.locator('#setupCourts').fill('1');
      await expect(page.getByText(/^Super 16 misto em 3 quadras: 11 rodadas/)).toBeVisible();
      await expect(page.locator('#setupEstimate')).toContainText('Cerca de 4h a 6h no total');
      await page_(page, 'setup-super16-mixed');
    });

    test('setup of the mixed Super 12, short table on 2 courts', async ({ page }) => {
      await page.goto('/');
      await page.getByRole('radio', { name: /Duplas mistas/ }).click();
      await page.locator('#setupSize').fill('2');
      await page.locator('#setupCourts').fill('0');
      await expect(page.getByText(/^Tabela curta em 2 quadras: 9 rodadas/)).toBeVisible();
      await expect(page.locator('#setupEstimate')).toContainText('Cerca de 3h20 a 5h no total');
      await page_(page, 'setup-super12-short');
    });

    test('guest invite', async ({ page }) => {
      const supabase = await mockSupabase(page);
      supabase.rpc('get_shared_tournament', {
        id: 'shared-1',
        status: 'registration',
        capacity: 8,
        state: {
          ...tournamentFixture(),
          hostingMode: 'shared',
          sharedStatus: 'registration',
          rounds: [],
          startedAt: undefined,
          players: [{ id: 'p1', name: 'Moderadora' }],
        },
        inviteExpiresAt: '2099-01-01T00:00:00Z',
        expiresAt: null,
        canJoin: true,
      });
      await page.goto('/?invite=invite-token-abc');
      await expect(page.getByRole('heading', { name: 'Entre no torneio' })).toBeVisible();
      await page_(page, 'guest-invite');
    });

    test('dashboard login', async ({ page }) => {
      await mockSupabase(page);
      await page.goto('/dashboard');
      await expect(page.getByText('ACESSO RESTRITO')).toBeVisible();
      await page_(page, 'dashboard-login');
    });
  });
}
