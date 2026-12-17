import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { fireEvent, render, screen } from '@testing-library/angular';
import { describe, expect, it, vi } from 'vitest';
import setupPtBr from '../../../../../public/i18n/setup/pt-BR.json';
import type { TournamentMode } from '../../../core/models';
import { translocoTesting } from '../../../testing/transloco-testing';
import { FORMAT_HELP_TITLE_ID, FormatHelpDialogComponent } from './format-help-dialog.component';

async function open(mode: TournamentMode) {
  const close = vi.fn();
  const { container } = await render(FormatHelpDialogComponent, {
    imports: [translocoTesting({ 'setup/pt-BR': setupPtBr })],
    providers: [
      { provide: DIALOG_DATA, useValue: { mode } },
      { provide: DialogRef, useValue: { close } },
    ],
  });
  return { close, container };
}

const facts = () => screen.getAllByRole('listitem').map((item) => item.textContent?.trim());

describe('FormatHelpDialogComponent', () => {
  it('explains the Super: the animation, three facts and "Escolher Super", titled for the dialog name', async () => {
    const { container } = await open('super');
    expect(screen.getByRole('heading', { name: 'Como funciona o Super' }).id).toBe(FORMAT_HELP_TITLE_ID);
    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(facts()).toEqual([
      'Você joga com todos, um parceiro por rodada.',
      'O ranking é individual; os melhores vão para a final.',
      'De 8 a 24 atletas.',
    ]);
    expect(screen.getByRole('button', { name: 'Escolher Super' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Escolher Grupos' })).toBeNull();
  });

  it('explains Grupos, with the fixed pairs named', async () => {
    await open('groups');
    expect(screen.getByRole('heading', { name: 'Como funciona Grupos' })).toBeTruthy();
    expect(facts()).toEqual([
      'Cada grupo joga entre si.',
      'Os melhores de cada grupo vão para as finais.',
      'Parceiro muda a cada jogo, ou duplas fixas.',
    ]);
    expect(screen.getByRole('button', { name: 'Escolher Grupos' })).toBeTruthy();
  });

  it('"Escolher" closes with the mode, and the close button closes with nothing', async () => {
    const { close } = await open('groups');
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(close).toHaveBeenLastCalledWith();
    fireEvent.click(screen.getByRole('button', { name: 'Escolher Grupos' }));
    expect(close).toHaveBeenLastCalledWith('groups');
  });
});
