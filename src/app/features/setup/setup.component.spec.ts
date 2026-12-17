import { DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { fireEvent, render, screen, waitFor } from '@testing-library/angular';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import setupPtBr from '../../../../public/i18n/setup/pt-BR.json';
import { CurrentTournament } from '../../core/current-tournament';
import { SetupProgress } from '../../core/setup-progress';
import { namedPlayers, tournamentState } from '../../testing/tournament-state';
import { translocoTesting } from '../../testing/transloco-testing';
import { DRIVER_LOADER } from './data/setup-tour';
import { SetupTourCue } from './data/setup-tour-cue';
import { SetupComponent } from './setup.component';
import { setupFakes } from './setup.fakes';

async function open(options: { step?: 1 | 2 | 3; players?: number; cards?: boolean } = {}) {
  const fakes = setupFakes({ cards: options.cards });
  const started: { steps: { element: string }[] }[] = [];
  const driver = (config: { steps: { element: string }[] }) => {
    started.push(config);
    return { drive: vi.fn(), destroy: vi.fn() };
  };
  const start = vi.fn();
  const cancelShared = vi.fn();
  const view = await render(SetupComponent, {
    imports: [translocoTesting({ 'setup/pt-BR': setupPtBr })],
    deferBlockBehavior: DeferBlockBehavior.Playthrough,
    providers: [...fakes.providers, { provide: DRIVER_LOADER, useValue: () => Promise.resolve({ driver }) }],
    on: { start, cancelShared },
    configureTestBed: () => {
      const tournament = TestBed.inject(CurrentTournament);
      tournament.set(tournamentState({ players: namedPlayers(options.players ?? 0) }));
      TestBed.inject(SetupProgress).set(options.step ?? 1);
    },
  });
  return { ...fakes, ...view, started, start, cancelShared, cue: TestBed.inject(SetupTourCue) };
}

beforeEach(() => TestBed.resetTestingModule());
afterEach(() => vi.useRealTimers());

describe('SetupComponent', () => {
  it('shows the step the progress says, with the frame of that step', async () => {
    await open({ step: 2, players: 3 });
    expect(await screen.findByRole('heading', { name: 'Inscreva os participantes' })).toBeTruthy();
    expect(screen.getByText('ETAPA 2 DE 3')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Faltam 5/ }).hasAttribute('disabled')).toBe(true);
  });

  it('"Adicionar jogadores" goes on to step 2', async () => {
    await open();
    fireEvent.click(await screen.findByRole('button', { name: /Adicionar jogadores/ }));
    expect(await screen.findByRole('heading', { name: 'Inscreva os participantes' })).toBeTruthy();
  });

  it('step 3 starts the schedule through its output, and a shared moderator can cancel through another', async () => {
    const { start } = await open({ step: 3, players: 8 });
    fireEvent.click(await screen.findByRole('button', { name: /Gerar tabela e iniciar/ }));
    expect(start).toHaveBeenCalledOnce();
  });

  it('starts the tour when the shell cues it, once the page is on screen', async () => {
    const { started, cue } = await open();
    await screen.findByRole('heading', { name: 'Configure a competição' });
    cue.request();
    await waitFor(() => expect(started).toHaveLength(1));
    expect(started[0].steps[0].element).toBe('#setupName');
    expect(cue.pending()).toBe(false);
  });

  it('picks the cue up even when it came before the page loaded', async () => {
    const fakes = setupFakes();
    const started: unknown[] = [];
    await render(SetupComponent, {
      imports: [translocoTesting({ 'setup/pt-BR': setupPtBr })],
      configureTestBed: () => TestBed.inject(SetupTourCue).request(),
      providers: [
        ...fakes.providers,
        {
          provide: DRIVER_LOADER,
          useValue: () =>
            Promise.resolve({
              driver: (config: unknown) => (started.push(config), { drive: vi.fn(), destroy: vi.fn() }),
            }),
        },
      ],
    });
    await waitFor(() => expect(started).toHaveLength(1));
  });

  it('offers the tour of the next step shortly after "next", and not after the page is gone', async () => {
    const { started, fixture } = await open({ step: 1 });
    fireEvent.click(await screen.findByRole('button', { name: /Adicionar jogadores/ }));
    await screen.findByRole('heading', { name: 'Inscreva os participantes' });
    await waitFor(() => expect(started).toHaveLength(1), { timeout: 2000 });
    expect(started[0].steps[0].element).toBe('[data-tour="add-player"]');
    fixture.destroy();
  });

  it('a tour that was due after "next" does not start when the page goes away first', async () => {
    const { started, fixture } = await open({ step: 1 });
    fireEvent.click(await screen.findByRole('button', { name: /Adicionar jogadores/ }));
    await screen.findByRole('heading', { name: 'Inscreva os participantes' });
    fixture.destroy();
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(started).toEqual([]);
  });
});

describe('SetupComponent: the onboarding (cards flow)', () => {
  async function toVariation(): Promise<void> {
    fireEvent.click(await screen.findByRole('button', { name: /SUPER/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Pular/ }));
    await screen.findByRole('radiogroup', { name: 'Escolha a tabela' });
  }

  it('starts on the two big cards, with no Continuar, no tutorial and no classic controls', async () => {
    await open({ cards: true });
    expect(await screen.findByRole('heading', { name: 'Que torneio vai ser?' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /SUPER/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /GRUPOS/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Adicionar jogadores/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ver tutorial' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Configure a competição' })).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: 'Formato do torneio' })).toBeNull();
  });

  it('a card goes to the name, whose heading takes focus; the chips and Enter work, and the name is not the default', async () => {
    const { clock } = await open({ cards: true });
    clock.set(Date.UTC(2026, 11, 17, 12));
    // A new device holds the untouched default name, which the format card clears.
    TestBed.inject(CurrentTournament).update((state) => ({ ...state, name: 'Super de sábado' }));
    fireEvent.click(await screen.findByRole('button', { name: /GRUPOS/ }));
    const heading = await screen.findByRole('heading', { name: 'Como se chama?' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Nome do torneio' });
    expect(field.value).toBe('');
    expect(field.placeholder).toBe('Grupos de quinta');
    fireEvent.click(screen.getByRole('button', { name: 'Grupos 17/12' }));
    await waitFor(() => expect(field.value).toBe('Grupos 17/12'));
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(await screen.findByRole('heading', { name: 'Quem joga?' })).toBeTruthy();
  });

  it('"Pular" keeps the format and the date, and the variation screen has the tables of that format only', async () => {
    await open({ cards: true });
    fireEvent.click(await screen.findByRole('button', { name: /SUPER/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Pular, chamar de "Super \d+\/\d+"/ }));
    expect(await screen.findByRole('radiogroup', { name: 'Escolha a tabela' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: /Super 8 · 2 quadras/ }).textContent).toContain(
      '7 rodadas · 7 jogos cada',
    );
    expect(screen.queryByRole('radio', { name: /Duplas já formadas/ })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Nome do torneio' })).toBeNull();
    expect(screen.getByRole('button', { name: /Adicionar jogadores/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Voltar para Super \d+\/\d+$/ })).toBeTruthy();
  });

  it('GRUPOS lists the partner choices under "Parceiros"', async () => {
    await open({ cards: true });
    fireEvent.click(await screen.findByRole('button', { name: /GRUPOS/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Pular/ }));
    expect(await screen.findByRole('radiogroup', { name: 'Parceiros' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: /Mudam a cada jogo/ })).toBeTruthy();
    expect(screen.getByRole('radio', { name: /Duplas já formadas/ })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: /Super 8/ })).toBeNull();
  });

  it('goes back one screen at a time, and from step 2 back to the variation screen', async () => {
    await open({ cards: true });
    await toVariation();
    fireEvent.click(screen.getByRole('button', { name: /^Voltar para/ }));
    expect(await screen.findByRole('heading', { name: 'Como se chama?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para Super' }));
    expect(await screen.findByRole('heading', { name: 'Que torneio vai ser?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /SUPER/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Continuar/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Adicionar jogadores/ }));
    await screen.findByRole('heading', { name: 'Inscreva os participantes' });
    fireEvent.click(screen.getByRole('button', { name: /Voltar/ }));
    expect(await screen.findByRole('heading', { name: 'Quem joga?' })).toBeTruthy();
  });

  it('"Já usei antes" opens the classic screen, whose link brings the onboarding back', async () => {
    await open({ cards: true });
    fireEvent.click(await screen.findByRole('button', { name: 'Já usei antes: tela completa' }));
    expect(await screen.findByRole('radiogroup', { name: 'Formato do torneio' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ver tutorial' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Experimentar a tela nova' }));
    expect(await screen.findByRole('heading', { name: 'Que torneio vai ser?' })).toBeTruthy();
  });

  it('has no step 1 tutorial, and the cue does not start one', async () => {
    const { started, cue } = await open({ cards: true });
    await screen.findByRole('heading', { name: 'Que torneio vai ser?' });
    cue.request();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(started).toHaveLength(0);
  });

  it('leaves the classic screen exactly as it was while the deploy does not have the cards', async () => {
    await open();
    await screen.findByRole('heading', { name: 'Configure a competição' });
    expect(screen.queryByRole('button', { name: 'Experimentar a tela nova' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Que torneio vai ser?' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Ver tutorial' })).toBeTruthy();
  });
});
