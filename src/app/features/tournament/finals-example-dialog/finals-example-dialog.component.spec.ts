import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { render, screen, within } from '@testing-library/angular';
import { describe, expect, it, vi } from 'vitest';
import organizerPtBr from '../../../../../public/i18n/organizer/pt-BR.json';
import type { TournamentState } from '../../../core/models';
import { namedPlayers, tournamentState } from '../../../testing/tournament-state';
import { translocoTesting } from '../../../testing/transloco-testing';
import { FINALS_EXAMPLE_TITLE_ID, FinalsExampleDialogComponent } from './finals-example-dialog.component';

async function setup(state: TournamentState) {
  const close = vi.fn();
  const overall = state.players.map((player) => player.id);
  await render(FinalsExampleDialogComponent, {
    imports: [translocoTesting({ 'organizer/pt-BR': organizerPtBr })],
    providers: [
      { provide: DIALOG_DATA, useValue: { state, overall, male: [], female: [] } },
      { provide: DialogRef, useValue: { close } },
    ],
  });
  return { close };
}

const open16 = (patch: Partial<TournamentState> = {}) =>
  tournamentState({ size: 16, courts: 2, players: namedPlayers(16), ...patch });

describe('FinalsExampleDialogComponent', () => {
  it('shows both formats with the names of the ranking now, and marks the chosen one', async () => {
    await setup(open16());
    expect(screen.getByRole('heading', { name: 'Como ficam as finais' }).id).toBe(FINALS_EXAMPLE_TITLE_ID);
    const direct = screen.getByRole('region', { name: 'Final direta' });
    expect(within(direct).getByText('Sua escolha')).toBeTruthy();
    expect(within(direct).getByText('1 rodada · 2 jogos')).toBeTruthy();
    const knockout = screen.getByRole('region', { name: 'Quartas, semi e final' });
    expect(within(knockout).queryByText('Sua escolha')).toBeNull();
    expect(within(knockout).getAllByText(/^Q[1-4]$/)).toHaveLength(4);
    expect(within(knockout).getByText('Vence Q1 × vence Q2')).toBeTruthy();
  });

  it('with the seeded draw, the partners are shown as the draw, and the knockout is marked when chosen', async () => {
    await setup(open16({ finalsFormat: 'knockout', finalsPairing: 'seededDraw' }));
    const knockout = screen.getByRole('region', { name: 'Quartas, semi e final' });
    expect(within(knockout).getByText('Sua escolha')).toBeTruthy();
    expect(within(knockout).getAllByText('+ sorteio')).toHaveLength(8);
  });

  it('shows the semifinal and final too, and marks it when chosen', async () => {
    await setup(open16({ finalsFormat: 'semis' }));
    const semis = screen.getByRole('region', { name: 'Semi e final' });
    expect(within(semis).getByText('Sua escolha')).toBeTruthy();
    expect(within(semis).getByText('2 rodadas · 4 jogos')).toBeTruthy();
    expect(within(semis).getByText('S1')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Final direta' })).queryByText('Sua escolha')).toBeNull();
  });

  it('closes from the button', async () => {
    const { close } = await setup(open16());
    screen.getByRole('button', { name: 'Entendi' }).click();
    expect(close).toHaveBeenCalled();
  });
});
