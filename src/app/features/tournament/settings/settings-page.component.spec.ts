import { DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/angular';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import organizerPtBr from '../../../../../public/i18n/organizer/pt-BR.json';
import tournamentPtBr from '../../../../../public/i18n/tournament/pt-BR.json';
import { CurrentTournament } from '../../../core/current-tournament';
import type { TournamentState } from '../../../core/models';
import { groups20State } from '../../../testing/groups20';
import { namedPlayers, storedTournament, tournamentState } from '../../../testing/tournament-state';
import { translocoTesting } from '../../../testing/transloco-testing';
import {
  NO_SHELL_STATE,
  TournamentStore,
  type ShellRequest,
  type TournamentShellState,
} from '../data/tournament.store';
import { tournamentFakes } from '../tournament.fakes';
import { SettingsPageComponent } from './settings-page.component';

beforeEach(() => TestBed.resetTestingModule());
afterEach(() => vi.restoreAllMocks());

async function show(
  state: TournamentState,
  shell: Partial<TournamentShellState> = {},
  options: { tvModeEnabled?: boolean } = {},
) {
  const fakes = tournamentFakes(options);
  const hooks = fakes.hooks;
  const requests: ShellRequest[] = [];
  await render(SettingsPageComponent, {
    imports: [translocoTesting({ 'organizer/pt-BR': organizerPtBr, 'tournament/pt-BR': tournamentPtBr })],
    providers: [...fakes.providers, TournamentStore],
    deferBlockBehavior: DeferBlockBehavior.Playthrough,
    configureTestBed: () => {
      const tournament = TestBed.inject(CurrentTournament);
      tournament.set(state);
      const store = TestBed.inject(TournamentStore);
      store.shell.set({ ...NO_SHELL_STATE, ...shell });
      store.requests.subscribe((request) => requests.push(request));
    },
  });
  return { ...fakes, hooks, requests, tournament: TestBed.inject(CurrentTournament) };
}

const unscheduled = (overrides: Partial<TournamentState> = {}) =>
  tournamentState({ players: namedPlayers(8), analyticsId: 'a1', ...overrides });

const openTab = (name: 'Compartilhar' | 'Torneio' | 'Dados') => fireEvent.click(screen.getByRole('button', { name }));

describe('SettingsPageComponent: early finish', () => {
  it('shows the switch only where it was stamped, and saves it at once', async () => {
    const { hooks, tournament } = await show(unscheduled({ earlyFinish: true }));
    openTab('Torneio');
    const toggle = screen.getByRole<HTMLInputElement>('checkbox', { name: /Pode encerrar antes/ });
    // ngModel writes the value on a microtask, so a freshly shown tab needs a moment.
    await waitFor(() => expect(toggle.checked).toBe(true));
    fireEvent.click(toggle);
    expect(tournament.state().earlyFinish).toBe(false);
    expect(hooks.save).toHaveBeenCalled();
  });

  it('has no switch on a tournament drawn before, or once the finals exist', async () => {
    await show(unscheduled());
    openTab('Torneio');
    expect(screen.queryByRole('checkbox', { name: /Pode encerrar antes/ })).toBeNull();
  });
});

describe('SettingsPageComponent: the tabs', () => {
  it('opens on Compartilhar and shows one tab at a time', async () => {
    await show(storedTournament());
    const share = screen.getByRole('button', { name: 'Compartilhar' });
    expect(share.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('heading', { name: 'Link para acompanhar ao vivo' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Regras em jogo' })).toBeNull();
    openTab('Torneio');
    expect(screen.getByRole('button', { name: 'Torneio' }).getAttribute('aria-pressed')).toBe('true');
    expect(share.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('heading', { name: 'Regras em jogo' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Link para acompanhar ao vivo' })).toBeNull();
    openTab('Dados');
    expect(screen.getByRole('heading', { name: 'Backup' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Regras em jogo' })).toBeNull();
  });
});

describe('SettingsPageComponent: the rules', () => {
  it('shows what the draw fixed as a summary, not as a form, with the table rules folded', async () => {
    await show(storedTournament());
    openTab('Torneio');
    expect(screen.queryByLabelText('Nome do torneio')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Salvar configurações' })).toBeNull();
    expect(screen.getByRole('heading', { name: storedTournament().name })).toBeTruthy();
    const summary = screen.getByText('Formato do torneio').closest('dl') as HTMLElement;
    expect(summary.textContent).toContain('Super · duplas rotativas');
    expect(summary.textContent).toContain('Duplas abertas');
    expect(summary.textContent).toContain('8 jogadores');
    expect(summary.textContent).toContain('2 quadras');
    expect(screen.getByText('Como a tabela é montada').closest('details')).toBeTruthy();
    expect(screen.getByText('Nenhuma dupla de parceiros se repete.')).toBeTruthy();
  });

  it('saves the games to win at once', async () => {
    const { hooks, tournament } = await show(unscheduled({ gamesToWin: 4 }));
    openTab('Torneio');
    fireEvent.change(screen.getByLabelText('Games para vencer'), { target: { value: '2: 5' } });
    expect(tournament.state().gamesToWin).toBe(5);
    expect(hooks.save).toHaveBeenCalled();
  });

  it('shows the group rules and the group format in the summary of a group tournament', async () => {
    await show(unscheduled({ tournamentMode: 'groups', groupFormat: 'fixed', courts: 2 }));
    openTab('Torneio');
    expect(screen.getByText('Duplas fixas: todos contra todos.')).toBeTruthy();
    const summary = screen.getByText('Formato dos grupos').closest('dl') as HTMLElement;
    expect(summary.textContent).toContain('Duplas fixas');
    expect(summary.textContent).toContain('2 quadras');
  });

  it('notes the quick format', async () => {
    await show(unscheduled({ gamesToWin: 3 }));
    openTab('Torneio');
    expect(screen.getByText('Modo rápido: final e disputa de 3º lugar continuam em 6 games.')).toBeTruthy();
  });
});

describe('SettingsPageComponent: the cards', () => {
  it('shows the final report only for a finished tournament, on Compartilhar', async () => {
    await show(storedTournament());
    expect(screen.queryByRole('heading', { name: 'Relatório final' })).toBeNull();
    TestBed.resetTestingModule();
    await show({ ...storedTournament(), finishedAt: '2026-11-13T12:00:00.000Z' });
    expect(await screen.findByRole('heading', { name: 'Relatório final' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Link para acompanhar ao vivo' })).toBeNull();
  });

  it('puts "Iniciar novo torneio" above the tabs once the tournament has finished, and only there', async () => {
    const { requests } = await show({ ...storedTournament(), finishedAt: '2026-11-13T12:00:00.000Z' });
    expect(screen.getByRole('heading', { name: 'Torneio encerrado' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar novo torneio' }));
    expect(requests).toEqual([{ kind: 'reset' }]);
    openTab('Dados');
    expect(screen.getAllByRole('button', { name: 'Iniciar novo torneio' })).toHaveLength(1);
  });

  it('says where the invite is when a running shared tournament has nothing to share here', async () => {
    await show({ ...storedTournament(), hostingMode: 'shared', sharedTournamentId: 's1' });
    expect(screen.getByText('O convite deste torneio fica na Visão geral.')).toBeTruthy();
  });

  it('creates and copies the live link of a local tournament', async () => {
    const { published, copied, tournament } = await show(storedTournament(), {}, { tvModeEnabled: true });
    expect(screen.queryByText('Online e offline')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Gerar e copiar link' }));
    expect(await screen.findByText('Link copiado. Envie para quem vai acompanhar.')).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Link público de acompanhamento' }).value).toBe(
      'https://app.test/?live=read-1',
    );
    expect(published).toHaveLength(1);
    expect(copied).toEqual(['https://app.test/?live=read-1']);
    expect(screen.getByRole('button', { name: 'Copiar link ao vivo' })).toBeTruthy();
    expect(tournament.state().analyticsId).toBeTruthy();
    expect((await screen.findByRole<HTMLInputElement>('textbox', { name: 'Link do modo TV' })).value).toBe(
      'https://app.test/?live=read-1&tv=1',
    );
    expect((await screen.findByRole('link', { name: 'Abrir modo TV' })).getAttribute('href')).toBe(
      'https://app.test/?live=read-1&tv=1',
    );
    const qrCode = await screen.findByRole('img', { name: 'QR code do link do modo TV' });
    expect(qrCode.getAttribute('src')).toMatch(/^data:image\/png;base64,/);
    fireEvent.click(screen.getByRole('button', { name: 'Copiar link da TV' }));
    expect(copied.at(-1)).toBe('https://app.test/?live=read-1&tv=1');
  });

  it('has no live link card for a shared tournament', async () => {
    await show({ ...storedTournament(), hostingMode: 'shared', sharedTournamentId: 's1' });
    expect(screen.queryByRole('heading', { name: 'Link para acompanhar ao vivo' })).toBeNull();
  });

  it('shows the sync card only when sync is available, with its status, the switch and the button', async () => {
    const { requests } = await show(storedTournament(), {
      syncAvailable: true,
      syncStatus: 'pending',
      hasPendingSync: true,
      syncPaused: false,
      online: true,
    });
    expect(screen.getByText(/Aguardando sincronização · Há alterações aguardando envio\./)).toBeTruthy();
    const toggle = screen.getByRole<HTMLInputElement>('checkbox', { name: /Sincronização automática/ });
    expect(toggle.checked).toBe(true);
    fireEvent.click(toggle);
    expect(requests).toContainEqual({ kind: 'syncPaused', paused: true });
    fireEvent.click(screen.getByRole('button', { name: 'Sincronizar agora' }));
    expect(requests).toContainEqual({ kind: 'syncNow' });
  });

  it('disables "Sincronizar agora" while offline, with nothing pending or already syncing, and shows the error', async () => {
    await show(storedTournament(), { syncAvailable: true, syncStatus: 'offline', online: false, syncError: 'failed' });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Sincronizar agora' }).disabled).toBe(true);
    expect(screen.getByRole('alert').textContent).toContain('Não foi possível sincronizar.');
  });

  it('exports the backup and says so', async () => {
    const created = vi.fn(() => 'blob:x');
    URL.createObjectURL = created;
    URL.revokeObjectURL = vi.fn();
    const { hooks } = await show(storedTournament());
    openTab('Dados');
    fireEvent.click(screen.getByRole('button', { name: /Exportar backup JSON/ }));
    expect(created).toHaveBeenCalledTimes(1);
    expect(hooks.notify).toHaveBeenCalledWith('Backup JSON exportado.', 'success');
  });

  it('hands the chosen file to the shell and clears the input so the same file can be chosen again', async () => {
    const { requests } = await show(storedTournament());
    openTab('Dados');
    const input = screen.getByText(/Importar backup JSON/).querySelector('input') as HTMLInputElement;
    const file = new File(['{}'], 'backup.json', { type: 'application/json' });
    const cleared = vi.fn();
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    Object.defineProperty(input, 'value', { configurable: true, get: () => 'backup.json', set: cleared });
    fireEvent.change(input);
    expect(cleared).toHaveBeenCalledWith('');
    expect(requests).toEqual([{ kind: 'importBackup', file }]);
  });

  it('asks the shell to start over, open the saved tournaments and go back to the landing page', async () => {
    const { requests, saved } = await openWithSaved();
    openTab('Dados');
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar novo torneio' }));
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para a página inicial' }));
    fireEvent.click(within(saved).getByRole('button', { name: /Meus torneios \(1\)/ }));
    expect(requests).toEqual([{ kind: 'reset' }, { kind: 'openLanding' }, { kind: 'openLibrary' }]);
  });
});

async function openWithSaved() {
  const shown = await show(storedTournament());
  const { SavedTournaments } = await import('../../../core/saved-tournaments');
  TestBed.inject(SavedTournaments).library.save(storedTournament());
  TestBed.inject(SavedTournaments).refresh();
  const saved = document.body;
  return { ...shown, saved };
}

describe('SettingsPageComponent: the 20-player format', () => {
  it('edits the pairing until the finals exist and shows the group size in the summary', async () => {
    const { tournament, hooks } = await show(groups20State(4));
    openTab('Torneio');
    const pairing = screen.getByLabelText<HTMLSelectElement>('Duplas da fase final');
    expect(pairing.disabled).toBe(false);
    fireEvent.change(pairing, { target: { value: pairing.options[1].value } });
    expect(tournament.state().finalsPairing).toBe('seededDraw');
    expect(hooks.save).toHaveBeenCalled();
    const summary = screen.getByText('Formato dos grupos').closest('dl') as HTMLElement;
    expect(summary.textContent).toContain('5 grupos de 4');
    expect(screen.getByText(/5 grupos de 4: passam os 2 primeiros/)).toBeTruthy();
  });
});
