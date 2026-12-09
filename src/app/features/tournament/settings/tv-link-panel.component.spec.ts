import { fireEvent, render, screen } from '@testing-library/angular';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import organizerPtBr from '../../../../../public/i18n/organizer/pt-BR.json';
import { ERROR_REPORTER } from '../../../core/ports/analytics.port';
import { CLOCK } from '../../../core/ports/clock.port';
import { QR_CODE } from '../../../core/ports/qr-code.port';
import { FakeClock } from '../../../core/ports/testing/clock.fake';
import { translocoTesting } from '../../../testing/transloco-testing';
import { TvLinkPanelComponent } from './tv-link-panel.component';

const START = Date.UTC(2026, 10, 13, 10, 0, 0);
const qr = { toDataUrl: () => Promise.resolve('data:image/png;base64,test') };
const CODE = { code: '482173', expiresAt: new Date(START + 15 * 60_000).toISOString() };

async function setup(code: typeof CODE | null) {
  const clock = new FakeClock(START);
  const codeRequested = vi.fn();
  const view = await render(TvLinkPanelComponent, {
    imports: [translocoTesting({ 'organizer/pt-BR': organizerPtBr })],
    providers: [
      { provide: CLOCK, useValue: clock },
      { provide: QR_CODE, useValue: qr },
      { provide: ERROR_REPORTER, useValue: { report: () => undefined } },
    ],
    inputs: {
      url: 'https://app.test/?live=abc&tv=1',
      entryUrl: 'https://app.test/setpoint-beach-tennis/tv',
      code,
    },
    on: { codeRequested },
  });
  return { clock, view, codeRequested };
}

describe('TvLinkPanelComponent', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  it('tells where to go on the TV and offers a code before one exists', async () => {
    const { codeRequested } = await setup(null);
    expect(screen.getByText(/app\.test\/setpoint-beach-tennis\/tv/)).toBeTruthy();
    expect(screen.queryByText('Código da TV')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Gerar código da TV' }));
    expect(codeRequested).toHaveBeenCalledOnce();
  });

  it('shows the code in two groups with the time it lasts, and offers a new one', async () => {
    await setup(CODE);
    expect(screen.getByText('482 173')).toBeTruthy();
    expect(screen.getByText(/Vale por 15:00 e só funciona uma vez/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Gerar novo código' })).toBeTruthy();
  });

  it('counts down and says when the code is no longer valid', async () => {
    const { clock, view } = await setup(CODE);
    clock.advance(5 * 60_000 + 1_000);
    await vi.advanceTimersByTimeAsync(1_000);
    view.detectChanges();
    expect(screen.getByText(/Vale por 9:59/)).toBeTruthy();

    clock.advance(20 * 60_000);
    await vi.advanceTimersByTimeAsync(1_000);
    view.detectChanges();
    expect(screen.getByText('Código vencido. Gere um novo.')).toBeTruthy();
  });

  it('keeps the long link and the QR code as a fallback, folded away', async () => {
    await setup(CODE);
    const fallback = screen.getByText('Usar o link completo ou o QR code').closest('details');
    expect(fallback?.hasAttribute('open')).toBe(false);
    expect(screen.getByLabelText<HTMLInputElement>('Link do modo TV').value).toBe('https://app.test/?live=abc&tv=1');
  });

  it('without a short address (a shared invite) shows only the long link and the QR code', async () => {
    await render(TvLinkPanelComponent, {
      imports: [translocoTesting({ 'organizer/pt-BR': organizerPtBr })],
      providers: [
        { provide: CLOCK, useValue: new FakeClock(START) },
        { provide: QR_CODE, useValue: qr },
        { provide: ERROR_REPORTER, useValue: { report: () => undefined } },
      ],
      inputs: { url: 'https://app.test/?invite=abc&tv=1' },
    });
    expect(screen.queryByRole('button', { name: 'Gerar código da TV' })).toBeNull();
    expect(screen.queryByText('Usar o link completo ou o QR code')).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>('Link do modo TV').value).toBe('https://app.test/?invite=abc&tv=1');
  });
});
