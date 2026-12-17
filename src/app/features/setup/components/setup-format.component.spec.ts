import { TestBed } from '@angular/core/testing';
import { fireEvent, render, screen } from '@testing-library/angular';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import setupPtBr from '../../../../../public/i18n/setup/pt-BR.json';
import { CurrentTournament } from '../../../core/current-tournament';
import { DialogService } from '../../../core/dialog.service';
import { translocoTesting } from '../../../testing/transloco-testing';
import { SetupStore } from '../data/setup.store';
import { setupFakes } from '../setup.fakes';
import { FORMAT_HELP_TITLE_ID, FormatHelpDialogComponent } from './format-help-dialog.component';
import { SetupFormatComponent } from './setup-format.component';

beforeEach(() => TestBed.resetTestingModule());

/** The format screen with a fake `DialogService` that answers with `answer` when the help sheet opens. */
async function open(answer?: 'super' | 'groups') {
  const fakes = setupFakes({ cards: true });
  const dialog = { open: vi.fn((_component: unknown, _options: unknown) => Promise.resolve(answer)) };
  await render(SetupFormatComponent, {
    imports: [translocoTesting({ 'setup/pt-BR': setupPtBr })],
    providers: [...fakes.providers, SetupStore, { provide: DialogService, useValue: dialog }],
  });
  const quiet = ['setup_flow_assigned', 'tournament_setup_onboarding_viewed'];
  const heard = () =>
    fakes.analytics.calls.flatMap((call) =>
      call.kind === 'capture' && !quiet.includes(call.event) ? [[call.event, call.properties]] : [],
    );
  return { ...fakes, dialog, heard, store: TestBed.inject(SetupStore), tournament: TestBed.inject(CurrentTournament) };
}

describe('SetupFormatComponent: Como funciona', () => {
  it('has one button per card, beside the card and never inside it', async () => {
    await open();
    const buttons = screen.getAllByRole('button', { name: 'Como funciona ›' });
    expect(buttons).toHaveLength(2);
    for (const button of buttons) expect(button.closest('button.format-card')).toBeNull();
  });

  it('opens the sheet of that format, as a sheet on a phone, and counts it', async () => {
    const { dialog, heard } = await open();
    fireEvent.click(screen.getAllByRole('button', { name: 'Como funciona ›' })[1]);
    await vi.waitFor(() => expect(dialog.open).toHaveBeenCalledOnce());
    expect(dialog.open).toHaveBeenCalledWith(
      FormatHelpDialogComponent,
      expect.objectContaining({ data: { mode: 'groups' }, labelledBy: FORMAT_HELP_TITLE_ID, sheetBelow: 620 }),
    );
    expect(heard()).toEqual([
      ['setup_format_help_opened', { tournament_mode: 'groups', setup_flow: 'cards', setup_cohort: 'new' }],
    ]);
  });

  it('chooses the format the sheet closes with, and reports that it came from the sheet', async () => {
    const { heard, store, tournament } = await open('groups');
    fireEvent.click(screen.getAllByRole('button', { name: 'Como funciona ›' })[0]);
    await vi.waitFor(() => expect(store.onboardingScreen()).toBe('name'));
    expect(tournament.state().tournamentMode).toBe('groups');
    expect(heard().map(([event]) => event)).toEqual(['setup_format_help_opened', 'tournament_setup_format_chosen']);
    expect(heard()[1][1]).toMatchObject({ tournament_mode: 'groups', from: 'help' });
  });

  it('chooses nothing when the sheet closes any other way', async () => {
    const { dialog, heard, store, tournament } = await open(undefined);
    const before = tournament.state();
    fireEvent.click(screen.getAllByRole('button', { name: 'Como funciona ›' })[1]);
    await vi.waitFor(() => expect(dialog.open).toHaveBeenCalledOnce());
    await Promise.resolve();
    expect(store.onboardingScreen()).toBe('format');
    expect(tournament.state()).toBe(before);
    expect(heard().map(([event]) => event)).toEqual(['setup_format_help_opened']);
  });
});
