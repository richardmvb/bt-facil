import { fireEvent, render, screen, within } from '@testing-library/angular';
import { describe, expect, it } from 'vitest';
import tournamentPtBr from '../../../../../../public/i18n/tournament/pt-BR.json';
import { LOCAL_STORE } from '../../../../core/ports/key-value-store.port';
import { rankingBoard } from '../../../../domain/tournament-view/ranking-board';
import { mixedGroups24State, sideAWins, strongerPairWins } from '../../../../testing/groups20';
import { MemoryStorage } from '../../../../testing/memory-storage';
import { translocoTesting } from '../../../../testing/transloco-testing';
import { RankingBoardComponent } from './ranking-board.component';

async function setup(stamped: boolean, score: typeof sideAWins | typeof strongerPairWins, highlightId = '') {
  const state = { ...mixedGroups24State(2, score), ...(stamped ? { mixedFinalPairs: 'perGender' as const } : {}) };
  await render(RankingBoardComponent, {
    imports: [translocoTesting({ 'tournament/pt-BR': tournamentPtBr })],
    providers: [{ provide: LOCAL_STORE, useValue: new MemoryStorage() }],
    inputs: { board: rankingBoard(state)!, highlightId },
  });
}

describe('RankingBoardComponent, mixed rotating groups', () => {
  it('Compacto with per-gender pairs: one list per gender with its own cut line, each named', async () => {
    await setup(true, strongerPairWins);
    for (const name of ['Ranking dos homens', 'Ranking das mulheres']) {
      const table = screen.getByRole('table', { name });
      // Four places and the first one out, the rest behind "Ver todos".
      expect(within(table).getAllByRole('row')).toHaveLength(1 + 5 + 1);
      expect(within(table).getByText('LINHA DE CORTE · 4 VAGAS')).toBeTruthy();
    }
    expect(screen.getByText('MULHERES · 4 VAGAS NA FINAL')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Ver todos (12)' })).toHaveLength(2);
    expect(screen.queryByRole('table', { name: 'Ranking geral' })).toBeNull();
  });

  it('Compacto without the stamp keeps the single list of 8 places', async () => {
    await setup(false, strongerPairWins);
    expect(screen.getByRole('table', { name: 'Ranking geral' })).toBeTruthy();
    expect(screen.getByText('LINHA DE CORTE · 8 VAGAS')).toBeTruthy();
    expect(screen.queryByRole('table', { name: 'Ranking dos homens' })).toBeNull();
  });

  it('notes the ties across each cut, per gender', async () => {
    await setup(true, sideAWins);
    // Every match ends 6-4 to side A, so ties cross the cut of at least one gender.
    expect(screen.getAllByText(/empatados disputam|estão empatados/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('empate').length).toBeGreaterThan(0);
  });

  it('Resumo says how many of each gender go on and speaks to the viewer inside their own gender list', async () => {
    await setup(true, strongerPairWins, 'p1');
    fireEvent.click(screen.getByRole('button', { name: 'Resumo' }));
    expect(screen.getByText('Os 4 melhores homens e as 4 melhores mulheres vão para a final.')).toBeTruthy();
    expect(screen.getByText(/lugar no ranking dos homens\./)).toBeTruthy();
    expect(screen.getByText('Ranking de homens e de mulheres (24 atletas)')).toBeTruthy();
  });
});
