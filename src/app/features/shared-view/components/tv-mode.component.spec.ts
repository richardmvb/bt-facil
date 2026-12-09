import { DeferBlockBehavior } from '@angular/core/testing';
import { render, screen } from '@testing-library/angular';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import sharedPtBr from '../../../../../public/i18n/shared/pt-BR.json';
import tournamentPtBr from '../../../../../public/i18n/tournament/pt-BR.json';
import tvPtBr from '../../../../../public/i18n/tv/pt-BR.json';
import type { TournamentState } from '../../../core/models';
import { rankingBoard } from '../../../domain/tournament-view/ranking-board';
import { fixedPairsState, groups20State, strongerPairWins } from '../../../testing/groups20';
import { storedTournament } from '../../../testing/tournament-state';
import { translocoTesting } from '../../../testing/transloco-testing';
import { sharedViewFakes } from '../shared-view.fakes';
import { SharedViewComponent } from '../shared-view.component';

const STARTED = '2026-11-13T10:00:00.000Z';

async function showTv(state: TournamentState) {
  const fakes = sharedViewFakes({ url: { liveToken: 'live', tvMode: true }, tvModeEnabled: true });
  fakes.live.given('live', { id: 'live-tv', status: 'active', state: { ...state, startedAt: STARTED } });
  const view = await render(SharedViewComponent, {
    imports: [translocoTesting({ 'shared/pt-BR': sharedPtBr, 'tournament/pt-BR': tournamentPtBr, 'tv/pt-BR': tvPtBr })],
    providers: fakes.providers,
    deferBlockBehavior: DeferBlockBehavior.Playthrough,
  });
  expect(await screen.findByText('PLACARES')).toBeTruthy();
  return { ...fakes, view };
}

describe('TvModeComponent ranking', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  it('lists a 20-player tournament in the order of the race to the finals, with groups and the cut', async () => {
    const state = groups20State(4, 1, strongerPairWins);
    await showTv(state);
    await vi.advanceTimersByTimeAsync(21_000);

    expect(await screen.findByText('CLASSIFICAÇÃO')).toBeTruthy();
    const board = rankingBoard(state)!;
    const names = screen.getAllByRole('listitem').map((item) => item.querySelector('.tv-player')?.textContent);
    expect(names).toEqual(board.list.slice(0, 8).map((entry) => entry.name));
    expect(screen.getAllByText(/^Grupo [A-E]$/).length).toBe(8);
    expect(screen.getByText(`Os ${board.slots} primeiros vão às finais`)).toBeTruthy();
    expect(screen.getByText('Página 1 de 3')).toBeTruthy();
  });

  it('lists fixed pairs as pairs, one row each, on a single page', async () => {
    const { state, pairs } = fixedPairsState(12);
    await showTv(state);
    await vi.advanceTimersByTimeAsync(21_000);

    expect(await screen.findByText('CLASSIFICAÇÃO')).toBeTruthy();
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(pairs.length);
    expect(rows[0].querySelector('.tv-player')?.textContent).toContain(' + ');
    expect(screen.getByText('As 4 primeiras duplas vão às finais')).toBeTruthy();
    expect(screen.queryByText(/^Página/)).toBeNull();
  });

  it('reports the alternating live and ranking scenes once, not on every turn', async () => {
    const fakes = await showTv(storedTournament());
    // Three turns of the 30 s cycle, letting the page react after each scene change.
    for (let second = 0; second < 100; second += 5) {
      await vi.advanceTimersByTimeAsync(5_000);
      fakes.view.detectChanges();
    }

    const scenes = fakes.analytics.calls.flatMap((call) =>
      call.kind === 'capture' && call.event === 'tv_scene_shown' ? [call.properties?.['scene']] : [],
    );
    expect(scenes.filter((scene) => scene === 'live')).toHaveLength(1);
    expect(scenes.filter((scene) => scene === 'ranking')).toHaveLength(1);
  });
});
