import { DeferBlockBehavior } from '@angular/core/testing';
import { fireEvent, render, screen } from '@testing-library/angular';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import sharedPtBr from '../../../../../public/i18n/shared/pt-BR.json';
import tournamentPtBr from '../../../../../public/i18n/tournament/pt-BR.json';
import tvPtBr from '../../../../../public/i18n/tv/pt-BR.json';
import type { FinalStage, Match, TournamentState } from '../../../core/models';
import { rankingBoard } from '../../../domain/tournament-view/ranking-board';
import { fixedPairsState, groups20State, mixedGroups24State, strongerPairWins } from '../../../testing/groups20';
import { MemoryStorage } from '../../../testing/memory-storage';
import { match, storedTournament, tournamentState } from '../../../testing/tournament-state';
import { translocoTesting } from '../../../testing/transloco-testing';
import { sharedViewFakes } from '../shared-view.fakes';
import { SharedViewComponent } from '../shared-view.component';
import { POLL_MS } from '../data/shared-view.store';

const STARTED = '2026-11-13T10:00:00.000Z';
const CREDIT = 'Organize o seu em btfacil.com.br';

async function showTv(state: TournamentState, layout?: 'panel', local?: MemoryStorage) {
  const fakes = sharedViewFakes({ url: { liveToken: 'live', tvMode: true }, tvModeEnabled: true, local });
  if (layout) fakes.local.setItem('setpoint.tv.layout', layout);
  const given = (next: TournamentState) =>
    fakes.live.given('live', { id: 'live-tv', status: 'active', state: { ...next, startedAt: STARTED } });
  given(state);
  const view = await render(SharedViewComponent, {
    imports: [translocoTesting({ 'shared/pt-BR': sharedPtBr, 'tournament/pt-BR': tournamentPtBr, 'tv/pt-BR': tvPtBr })],
    providers: fakes.providers,
    deferBlockBehavior: DeferBlockBehavior.Playthrough,
  });
  await screen.findByRole('heading', { level: 1 });
  const scene = () => view.container.querySelector<HTMLElement>('[data-scene]')?.dataset['scene'];
  /** A new snapshot arrives on the next poll. */
  const receive = async (next: TournamentState, seconds = POLL_MS / 1000) => {
    given(next);
    await vi.advanceTimersByTimeAsync(seconds * 1000);
    view.detectChanges();
  };
  const pass = async (seconds: number) => {
    await vi.advanceTimersByTimeAsync(seconds * 1000);
    view.detectChanges();
  };
  return { ...fakes, view, scene, receive, pass };
}

/** The first `rounds` rounds of the fixture fully scored, and the first `extra` matches of the next one. */
function played(rounds: number, extra = 0): TournamentState {
  const state = storedTournament();
  state.rounds.forEach((round, index) => {
    round.matches.forEach((m, position) => {
      const scored = index < rounds || (index === rounds && position < extra);
      m.scoreA = scored ? 4 : null;
      m.scoreB = scored ? 2 : null;
    });
  });
  delete state.finals;
  return state;
}

function withFinals(
  state: TournamentState,
  matches: (ids: string[]) => Match[],
  stage: Partial<FinalStage> = {},
): TournamentState {
  const ids = state.players.map((player) => player.id);
  return { ...played(7), finals: { matches: matches(ids), complete: false, podiumPlayerIds: [], ...stage } };
}

const final = (ids: string[], extra: Partial<Match> = {}) =>
  match('final-championship', [ids[0], ids[1]], [ids[2], ids[3]], null, null, { finalKind: 'championship', ...extra });
const third = (ids: string[], extra: Partial<Match> = {}) =>
  match('final-third-place', [ids[4], ids[5]], [ids[6], ids[7]], null, null, { finalKind: 'third-place', ...extra });

describe('TvModeComponent', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  describe('rounds', () => {
    it('shows the round on court with its matches, and points out highlights instead of the past scores', async () => {
      const tv = await showTv(played(2, 1));

      expect(await screen.findByRole('heading', { name: 'Rodada 3' })).toBeTruthy();
      expect(tv.scene()).toBe('live');
      expect(screen.getByText(CREDIT)).toBeTruthy();
      expect(screen.getByText('● Em quadra: 1')).toBeTruthy();
      expect(screen.getByText('Encerrados: 1')).toBeTruthy();
      expect(screen.queryByText(/^Rodada 2 4×2 · 4×2$/)).toBeNull();
      const strip = screen.getByRole('list', { name: 'Destaques' });
      expect(strip.textContent).toContain('Em sequência');
      expect(strip.textContent).toMatch(/\d+ vitórias seguidas/);
      expect(strip.textContent).toContain('Maior placar · rodada 2');
    });

    it('has no highlights before the first round closes', async () => {
      await showTv(played(0, 1));

      expect(screen.queryByRole('list', { name: 'Destaques' })).toBeNull();
    });

    it('shows the highlights on the results of a round that just closed', async () => {
      const tv = await showTv(played(2));

      expect(tv.scene()).toBe('roundResults');
      expect(screen.getByRole('list', { name: 'Destaques' }).textContent).toContain('Maior placar · rodada 2');
    });

    it('shows the highlights on the single screen too', async () => {
      const tv = await showTv(played(2), 'panel');

      expect(tv.scene()).toBe('panel');
      expect(screen.getByRole('list', { name: 'Destaques' })).toBeTruthy();
    });

    it('keeps the round that just closed on screen, with its results, instead of jumping to the next one', async () => {
      const tv = await showTv(played(0, 1));
      expect(tv.scene()).toBe('live');

      await tv.receive(played(1));

      expect(tv.scene()).toBe('roundResults');
      expect(screen.getByRole('heading', { name: 'Resultados da rodada 1' })).toBeTruthy();
      expect(screen.getByText('✓ Rodada concluída')).toBeTruthy();
      expect(screen.getAllByText('Encerrado')).toHaveLength(2);
      await tv.pass(20);
      expect(tv.scene()).toBe('roundResults');
    });

    it('then shows the break with the next games and the results that just ended, and the ranking in turn', async () => {
      const tv = await showTv(played(0, 1));
      await tv.receive(played(1));

      await tv.pass(31);

      expect(tv.scene()).toBe('break');
      expect(screen.getByRole('heading', { name: 'Intervalo' })).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'Próximos jogos · Rodada 2' })).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'Acabou de terminar · Rodada 1' })).toBeTruthy();

      await tv.pass(21);
      expect(tv.scene()).toBe('ranking');
    });

    it('does not replay the results of a round when one of its scores is corrected', async () => {
      const tv = await showTv(played(0, 1));
      await tv.receive(played(1));
      await tv.pass(31);
      expect(tv.scene()).toBe('break');

      const corrected = played(1);
      corrected.rounds[0].matches[0].scoreA = 6;
      await tv.receive(corrected);

      expect(tv.scene()).toBe('break');
    });

    it('goes back to the round on court when the next round gets its first score', async () => {
      const tv = await showTv(played(1));
      expect(tv.scene()).toBe('roundResults');

      await tv.receive(played(1, 1));

      expect(tv.scene()).toBe('live');
      expect(screen.getByRole('heading', { name: 'Rodada 2' })).toBeTruthy();
    });

    it('flashes the card whose score just changed, for a few seconds', async () => {
      const tv = await showTv(played(0, 1));
      expect(tv.view.container.querySelector('.tv-card.changed')).toBeNull();

      const changed = played(0, 1);
      changed.rounds[0].matches[1].scoreA = 3;
      changed.rounds[0].matches[1].scoreB = 1;
      await tv.receive(changed);

      expect(tv.view.container.querySelectorAll('.tv-card.changed')).toHaveLength(1);
      await tv.pass(7);
      expect(tv.view.container.querySelector('.tv-card.changed')).toBeNull();
    });
  });

  describe('countdown', () => {
    it('names the next screen and counts the seconds down, with a bar that fills to the end of the scene', async () => {
      const tv = await showTv(played(0, 1));

      expect(screen.getByText(/Próxima tela:/).textContent).toMatch(/Ranking\s+em 20 s/);
      expect(tv.view.container.querySelector<HTMLElement>('.tv-bar i')?.style.transform).toBe('scaleX(0.05)');

      await tv.pass(5);

      expect(screen.getByText(/Próxima tela:/).textContent).toMatch(/em 15 s/);
      expect(tv.view.container.querySelector<HTMLElement>('.tv-bar i')?.style.transform).toBe('scaleX(0.3)');
      expect(tv.view.container.querySelectorAll('.tv-steps li')).toHaveLength(2);
    });

    it('has no countdown on the final point by point, which says it stays', async () => {
      const tv = await showTv(
        withFinals(played(7), (ids) => [final(ids, { livePoints: ['A', 'B', 'A'] }), third(ids)]),
      );

      expect(tv.scene()).toBe('finalLive');
      expect(screen.queryByText(CREDIT)).toBeNull();
      expect(screen.queryByText(/Próxima tela:/)).toBeNull();
      expect(screen.getByText('Ao vivo, sem troca de tela')).toBeTruthy();
    });
  });

  describe('ranking', () => {
    it('lists a 20-player tournament in the order of the race to the finals, with groups and the cut', async () => {
      const state = groups20State(4, 1, strongerPairWins);
      const tv = await showTv(state);
      await tv.pass(31);

      expect(await screen.findByRole('heading', { name: 'Classificação' })).toBeTruthy();
      const board = rankingBoard(state)!;
      const names = [...tv.view.container.querySelectorAll('.tv-r:not(.th) .tv-n b')].map((n) => n.textContent);
      expect(names).toEqual(board.list.slice(0, 8).map((entry) => entry.name));
      expect(screen.getAllByText(/^Grupo [A-E]$/).length).toBe(8);
      expect(screen.getByText(`Os ${board.slots} primeiros vão às finais`)).toBeTruthy();
      expect(screen.getByText('Página 1 de 3')).toBeTruthy();
    });

    it('lists fixed pairs as pairs, one row each, on a single page', async () => {
      const { state, pairs } = fixedPairsState(12);
      const tv = await showTv(state);
      await tv.pass(31);

      expect(await screen.findByRole('heading', { name: 'Classificação' })).toBeTruthy();
      const rows = [...tv.view.container.querySelectorAll('.tv-r:not(.th)')];
      expect(rows).toHaveLength(pairs.length);
      expect(rows[0].querySelector('.tv-n b')?.textContent).toContain(' + ');
      expect(rows[0].querySelectorAll('.tv-av')).toHaveLength(2);
      expect(screen.getByText('As 4 primeiras duplas vão às finais')).toBeTruthy();
      expect(screen.queryByText(/^Página/)).toBeNull();
    });

    it('puts the men and the women side by side on one screen, each with its own places and cut', async () => {
      const state = { ...mixedGroups24State(1, strongerPairWins), mixedFinalPairs: 'perGender' as const };
      const tv = await showTv(state);
      await tv.pass(31);

      expect(await screen.findByRole('heading', { name: 'Classificação' })).toBeTruthy();
      const columns = [...tv.view.container.querySelectorAll('.tv-rk')];
      expect(columns).toHaveLength(2);
      expect(columns.map((column) => column.querySelector('.tv-blk')?.textContent?.trim())).toEqual([
        'Homens',
        'Mulheres',
      ]);
      expect(columns.map((column) => column.querySelectorAll('.tv-r:not(.th)').length)).toEqual([12, 12]);
      expect(columns.map((column) => column.querySelectorAll('.tv-cut').length)).toEqual([1, 1]);
      expect(screen.getByText('Os 4 primeiros de cada gênero vão às finais')).toBeTruthy();
      expect(screen.queryByText(/^Página /)).toBeNull();
      // 24 rows are too many for the avatars.
      expect(tv.view.container.querySelectorAll('.tv-r .tv-avs')).toHaveLength(0);
    });

    it('splits an open Super of 12 into two columns of 6 and never pages it', async () => {
      const players = Array.from({ length: 12 }, (_, index) => ({ id: `p${index + 1}`, name: `Jogador ${index + 1}` }));
      const tv = await showTv(tournamentState({ size: 12, courts: 3, players }));
      await tv.pass(21);

      expect(tv.scene()).toBe('ranking');
      const columns = [...tv.view.container.querySelectorAll('.tv-rk')];
      expect(columns.map((column) => column.querySelector('.tv-blk')?.textContent?.trim())).toEqual([
        '1 a 6',
        '7 a 12',
      ]);
      expect(columns.map((column) => column.querySelectorAll('.tv-r:not(.th)').length)).toEqual([6, 6]);
      expect(screen.queryByText(/^Página /)).toBeNull();
    });

    it('shows wins and game balance, and the line where the finals places end', async () => {
      const state = groups20State(4, 1, strongerPairWins);
      const tv = await showTv(state);
      // After the 30 s hold of the last round, the second page holds the 12th place and the line under it.
      await tv.pass(40);

      expect(screen.getByText('Página 2 de 3')).toBeTruthy();
      expect(screen.getByText('Saldo')).toBeTruthy();
      expect(screen.getByText(/^Linha das finais · \d+ vagas$/)).toBeTruthy();
    });

    it('reports the alternating scenes once, not on every turn', async () => {
      const tv = await showTv(storedTournament());
      // Three turns of the 30 s cycle, letting the page react after each scene change.
      for (let second = 0; second < 100; second += 5) await tv.pass(5);

      const scenes = tv.analytics.calls.flatMap((call) =>
        call.kind === 'capture' && call.event === 'tv_scene_shown' ? [call.properties?.['scene']] : [],
      );
      expect(scenes.filter((scene) => scene === 'live')).toHaveLength(1);
      expect(scenes.filter((scene) => scene === 'ranking')).toHaveLength(1);
    });
  });

  describe('finals', () => {
    it('shows the final introduction first, then the bracket, once both pairs are known and nothing is scored', async () => {
      const tv = await showTv(withFinals(played(7), (ids) => [final(ids), third(ids)]));

      expect(tv.scene()).toBe('finalIntro');
      expect(screen.queryByText(CREDIT)).toBeNull();
      expect(screen.getByRole('heading', { name: 'A final vai começar' })).toBeTruthy();
      expect(screen.getByText('VS')).toBeTruthy();
      expect(screen.getByText(/Próxima tela:/).textContent).toMatch(/Chave/);
      await tv.pass(20);
      expect(tv.scene()).toBe('bracket');
      expect(screen.getByText(CREDIT)).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'Finais' })).toBeTruthy();
      expect(screen.getAllByText('Final').length).toBeGreaterThan(0);
      expect(screen.getAllByText('3º lugar').length).toBeGreaterThan(0);
      expect(screen.getByText(/Próxima tela:/).textContent).toMatch(/Apresentação/);
    });

    it('says which semifinal a pair won, when the final comes from a knockout', async () => {
      await showTv(
        withFinals(played(7), (ids) => [
          match('final-sf-1', [ids[0], ids[1]], [ids[4], ids[5]], 6, 4, { finalKind: 'semifinal' }),
          final(ids),
          third(ids),
        ]),
      );
      expect(screen.getByText('venceu a semifinal 6×4')).toBeTruthy();
    });

    it('rotates the bracket with the ranking while a pair of the final is not known yet', async () => {
      const tv = await showTv(
        withFinals(played(7), (ids) => [
          match('final-championship', ['', ''], ['', ''], null, null, { finalKind: 'championship' }),
          third(ids),
        ]),
      );
      expect(tv.scene()).toBe('bracket');
      expect(screen.getByText(/Próxima tela:/).textContent).toMatch(/Ranking/);
    });

    it('follows the final point by point, with games, points and the latest points', async () => {
      const tv = await showTv(
        withFinals(played(7), (ids) => [final(ids, { livePoints: ['A', 'B', 'A', 'A', 'A'] }), third(ids)]),
      );

      expect(tv.scene()).toBe('finalLive');
      expect(screen.getByRole('heading', { name: 'Final · ponto a ponto' })).toBeTruthy();
      expect(tv.view.container.querySelectorAll('.tv-strip i')).toHaveLength(5);
      expect(tv.view.container.querySelector('.tv-g strong')?.textContent).toBe('1');
      expect(screen.getByText('3 seguidos')).toBeTruthy();
    });

    it('says what the next point means', async () => {
      // Three points of a game for the first pair: game point.
      await showTv(withFinals(played(7), (ids) => [final(ids, { livePoints: ['A', 'A', 'A'] }), third(ids)]));
      expect(screen.getByRole('status', { name: '' }).textContent).toMatch(/GAME POINT · /);
    });

    it('shows the podium as soon as every final is scored, without the organizer finishing the tournament', async () => {
      const ids = played(7).players.map((player) => player.id);
      const tv = await showTv(
        withFinals(played(7), (all) => [final(all, { scoreA: 6, scoreB: 3 }), third(all, { scoreA: 2, scoreB: 6 })], {
          complete: true,
          podiumPlayerIds: ids,
        }),
      );

      expect(tv.scene()).toBe('podium');
      expect(screen.getByRole('heading', { name: 'Pódio final' })).toBeTruthy();
      expect(screen.getByText('1º lugar')).toBeTruthy();
      expect(screen.getAllByText('Final 6×3')).toHaveLength(2);
      expect(screen.getAllByText('3º lugar 6×2')).toHaveLength(2);
    });

    it('leaves the point by point for the bracket once the final has a winner and the third place is open', async () => {
      const tv = await showTv(withFinals(played(7), (ids) => [final(ids, { livePoints: ['A', 'B'] }), third(ids)]));
      expect(tv.scene()).toBe('finalLive');

      await tv.receive(withFinals(played(7), (ids) => [final(ids, { scoreA: 6, scoreB: 1 }), third(ids)]));

      expect(tv.scene()).toBe('bracket');
    });
  });

  describe('the champions', () => {
    const ended = (leaderPoints = false): TournamentState => {
      const ids = played(7).players.map((player) => player.id);
      return withFinals(
        played(7),
        (all) => [
          final(all, { scoreA: 6, scoreB: 3, ...(leaderPoints ? { livePoints: ['A'] } : {}) }),
          third(all, { scoreA: 2, scoreB: 6 }),
        ],
        { complete: true, podiumPlayerIds: ids },
      );
    };
    const live = () => withFinals(played(7), (ids) => [final(ids, { livePoints: ['A', 'B'] }), third(ids)]);

    it('shows the champions for a minute when the final ends in front of the TV, then the podium', async () => {
      const tv = await showTv(live());
      await tv.receive(ended());

      expect(tv.scene()).toBe('champions');
      expect(screen.queryByText(CREDIT)).toBeNull();
      expect(screen.getByText('CAMPEÕES')).toBeTruthy();
      expect(screen.getByText(/^Final 6×3 contra /)).toBeTruthy();
      expect(screen.getByText(/Próxima tela:/).textContent).toMatch(/Pódio/);
      await tv.pass(30);
      expect(tv.scene()).toBe('champions');
      await tv.pass(31);
      expect(tv.scene()).toBe('podium');
      expect(screen.getByText(CREDIT)).toBeTruthy();
    });

    it('does not show them to a TV switched on after the end', async () => {
      const tv = await showTv(ended());
      expect(tv.scene()).toBe('podium');
    });

    it('does not show them again when a score is corrected and the podium comes back', async () => {
      const tv = await showTv(live());
      await tv.receive(ended());
      await tv.pass(61);
      expect(tv.scene()).toBe('podium');

      await tv.receive(live());
      await tv.receive(ended());
      expect(tv.scene()).toBe('podium');
    });
  });

  describe('single screen', () => {
    it('shows the round, the round before and the ranking at once, with no countdown', async () => {
      const tv = await showTv(played(2, 1), 'panel');

      fireEvent.click(await screen.findByRole('button', { name: 'Toque ou pressione OK para iniciar' }));
      await tv.pass(1);

      expect(tv.scene()).toBe('panel');
      expect(screen.getByRole('heading', { name: 'Rodada 3' })).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'Rodada 2' })).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'Classificação' })).toBeTruthy();
      expect(screen.getByText('Painel único · placares e ranking atualizam sozinhos')).toBeTruthy();
      expect(screen.queryByText(/Próxima tela:/)).toBeNull();
      await tv.pass(60);
      expect(tv.scene()).toBe('panel');
    });

    it('lists the places that go on plus one for the men and the women, in two narrow columns, with the cut line in each', async () => {
      const state = { ...mixedGroups24State(1, strongerPairWins), mixedFinalPairs: 'perGender' as const };
      const tv = await showTv(state, 'panel');
      fireEvent.click(await screen.findByRole('button', { name: 'Toque ou pressione OK para iniciar' }));
      await tv.pass(1);

      expect(tv.view.container.querySelectorAll('.tv-r:not(.th)')).toHaveLength(10);
      expect([...tv.view.container.querySelectorAll('.tv-blk')].map((n) => n.textContent?.trim())).toEqual([
        'Homens',
        'Mulheres',
      ]);
      expect(tv.view.container.querySelectorAll('.tv-cut')).toHaveLength(2);
      expect(screen.getByText('Mais 14 no app')).toBeTruthy();
    });

    it('shows the final, the bracket and the ranking at once while the finals run', async () => {
      const tv = await showTv(
        withFinals(played(7), (ids) => [final(ids, { livePoints: ['A', 'B', 'A'] }), third(ids)]),
        'panel',
      );

      expect(tv.scene()).toBe('panel');
      expect(screen.getByRole('heading', { name: 'Final · ponto a ponto' })).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'Chave' })).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'Classificação' })).toBeTruthy();
    });

    it('still shows the podium as a scene when the tournament is over', async () => {
      const ids = played(7).players.map((player) => player.id);
      const tv = await showTv(
        withFinals(played(7), (all) => [final(all, { scoreA: 6, scoreB: 3 }), third(all, { scoreA: 2, scoreB: 6 })], {
          complete: true,
          podiumPlayerIds: ids,
        }),
        'panel',
      );

      expect(tv.scene()).toBe('podium');
    });

    it('is chosen on the start screen and remembered on that TV', async () => {
      const tv = await showTv(played(0, 1));
      expect(screen.getByRole('radio', { name: /Alternar telas/ })).toHaveProperty('checked', true);

      fireEvent.click(screen.getByRole('radio', { name: /Painel único/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Toque ou pressione OK para iniciar' }));
      await tv.pass(1);

      expect(tv.local.getItem('setpoint.tv.layout')).toBe('panel');
      expect(tv.scene()).toBe('panel');
    });
  });

  describe('menu and leaving', () => {
    const START = 'Toque ou pressione OK para iniciar';
    const podiumState = (finishedAt?: string): TournamentState => {
      const ids = played(7).players.map((player) => player.id);
      const state = withFinals(
        played(7),
        (all) => [final(all, { scoreA: 6, scoreB: 3 }), third(all, { scoreA: 2, scoreB: 6 })],
        { complete: true, podiumPlayerIds: ids },
      );
      return finishedAt ? { ...state, finishedAt } : state;
    };
    const startDisplay = async (tv: Awaited<ReturnType<typeof showTv>>) => {
      fireEvent.click(screen.getByRole('button', { name: START }));
      await tv.pass(2);
    };
    const captured = (tv: Awaited<ReturnType<typeof showTv>>) =>
      tv.analytics.calls.flatMap((call) => (call.kind === 'capture' ? [call.event] : []));

    it('offers the Menu button in the footer only after the display has started, and opens the menu with it', async () => {
      const tv = await showTv(played(0, 1));
      expect(screen.queryByRole('button', { name: /Menu/ })).toBeNull();

      await startDisplay(tv);
      fireEvent.click(screen.getByRole('button', { name: /Menu/ }));
      await tv.pass(1);

      const menu = screen.getByRole('dialog', { name: 'Menu da TV' });
      expect(menu.textContent).toContain('Versão v42');
      expect(screen.getByRole('button', { name: /Alternar telas/ }).getAttribute('aria-pressed')).toBe('true');
      expect(captured(tv)).toContain('tv_menu_opened');
    });

    it('moves between the items with the arrows and closes on Voltar', async () => {
      const tv = await showTv(played(0, 1));
      await startDisplay(tv);
      fireEvent.click(screen.getByRole('button', { name: /Menu/ }));
      await tv.pass(1);
      const rotate = screen.getByRole('button', { name: /Alternar telas/ });
      const panel = screen.getByRole('button', { name: /Painel único/ });
      expect(document.activeElement).toBe(rotate);

      fireEvent.keyDown(rotate, { key: 'ArrowDown' });
      expect(document.activeElement).toBe(panel);
      fireEvent.keyDown(panel, { key: 'ArrowUp' });
      expect(document.activeElement).toBe(rotate);

      fireEvent.keyDown(rotate, { key: 'GoBack' });
      await tv.pass(1);
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(tv.local.getItem('setpoint.tv.layout')).toBeNull();
    });

    it('closes on the Samsung back key too', async () => {
      const tv = await showTv(played(0, 1));
      await startDisplay(tv);
      fireEvent.click(screen.getByRole('button', { name: /Menu/ }));
      await tv.pass(1);

      fireEvent.keyDown(screen.getByRole('button', { name: /Alternar telas/ }), { key: 'XF86Back' });
      await tv.pass(1);

      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('closes by itself after 15 seconds without a key press', async () => {
      const tv = await showTv(played(0, 1));
      await startDisplay(tv);
      fireEvent.click(screen.getByRole('button', { name: /Menu/ }));
      await tv.pass(1);

      await tv.pass(10);
      fireEvent.keyDown(screen.getByRole('button', { name: /Alternar telas/ }), { key: 'ArrowDown' });
      await tv.pass(10);
      expect(screen.queryByRole('dialog')).not.toBeNull();

      await tv.pass(6);
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('switches the mode at once, remembers it, and closes the menu', async () => {
      const tv = await showTv(played(0, 1));
      await startDisplay(tv);
      expect(tv.scene()).toBe('live');
      fireEvent.click(screen.getByRole('button', { name: /Menu/ }));
      await tv.pass(1);

      fireEvent.click(screen.getByRole('button', { name: /Painel único/ }));
      await tv.pass(1);

      expect(screen.queryByRole('dialog')).toBeNull();
      expect(tv.scene()).toBe('panel');
      expect(tv.local.getItem('setpoint.tv.layout')).toBe('panel');
      expect(captured(tv)).toContain('tv_mode_changed');
    });

    it('Sair e digitar novo código forgets the TV, keeps the organizer data, and opens the code screen', async () => {
      const tv = await showTv(played(0, 1));
      tv.local.setItem('setpoint.tv.session', 'read-1');
      tv.local.setItem('setpoint.tv.layout', 'panel');
      tv.local.setItem('setpoint.tournament.v1', '{"name":"Meu torneio"}');
      await startDisplay(tv);
      fireEvent.click(screen.getByRole('button', { name: /Menu/ }));
      await tv.pass(1);

      fireEvent.click(screen.getByRole('button', { name: 'Sair e digitar novo código' }));
      await tv.pass(1);

      expect(tv.opened).toEqual(['https://app.test/tv']);
      expect(tv.local.keys()).toEqual(['setpoint.tournament.v1']);
      expect(tv.wakeLock.releases).toBeGreaterThan(0);
      expect(captured(tv)).toContain('tv_left');
    });

    it('stays on the podium, and says so, when the TV cannot forget its saved tournament', async () => {
      const stuck = new MemoryStorage();
      stuck.setItem('setpoint.tv.session', 'read-1');
      stuck.removeItem = () => {
        throw new Error('blocked');
      };
      const tv = await showTv(podiumState('2026-11-13T07:00:00.000Z'), undefined, stuck);

      await tv.pass(3);

      expect(tv.opened).toEqual([]);
      expect(tv.reporter.reports).toHaveLength(1);
    });

    it('says when the podium hands the TV back, two hours after the end', async () => {
      const tv = await showTv(podiumState('2026-11-13T09:30:00.000Z'));
      await startDisplay(tv);

      expect(tv.scene()).toBe('podium');
      const expected = new Date('2026-11-13T11:30:00.000Z').toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      });
      expect(screen.getByText(`Esta TV volta para a tela do código às ${expected}`)).toBeTruthy();
      expect(screen.getByRole('button', { name: /Menu/ })).toBeTruthy();
      expect(tv.opened).toEqual([]);
    });

    it('goes back to the code screen when the two hours pass, and at once for a TV switched on after them', async () => {
      const early = await showTv(podiumState('2026-11-13T09:30:00.000Z'));
      expect(early.opened).toEqual([]);

      early.clock.advance(2 * 60 * 60 * 1000);
      await early.pass(2);

      expect(early.opened).toEqual(['https://app.test/tv']);
      expect(early.local.getItem('setpoint.tv.layout')).toBeNull();
    });

    it('leaves at once when the tournament ended more than two hours before the TV was switched on', async () => {
      const late = await showTv(podiumState('2026-11-13T07:00:00.000Z'));
      await late.pass(1);

      expect(late.opened).toEqual(['https://app.test/tv']);
      expect(captured(late)).toContain('tv_left');
    });

    it('counts from the first time it showed the podium when nobody tapped finish', async () => {
      const tv = await showTv(podiumState());
      await tv.pass(2);
      expect(tv.opened).toEqual([]);

      tv.clock.advance(2 * 60 * 60 * 1000);
      await tv.pass(2);

      expect(tv.opened).toEqual(['https://app.test/tv']);
    });
  });
});
