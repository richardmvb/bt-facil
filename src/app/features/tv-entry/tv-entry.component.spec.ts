import { fireEvent, render, screen, waitFor } from '@testing-library/angular';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import tvPtBr from '../../../../public/i18n/tv/pt-BR.json';
import { ANALYTICS } from '../../core/ports/analytics.port';
import { AUTH } from '../../core/ports/auth.port';
import { LOCAL_STORE, SESSION_STORE } from '../../core/ports/key-value-store.port';
import { FakeAnalytics } from '../../core/ports/testing/analytics.fake';
import { FakeAuth } from '../../core/ports/testing/auth.fake';
import { FakeLocalLive } from '../../core/ports/testing/local-live.fake';
import { LOCAL_LIVE } from '../../core/ports/tournaments.port';
import { URL_STATE } from '../../core/routing/url-state';
import { MemoryStorage } from '../../testing/memory-storage';
import { translocoTesting } from '../../testing/transloco-testing';
import { TvEntryComponent } from './tv-entry.component';

async function setup(saved?: string) {
  const local = new MemoryStorage();
  if (saved) local.setItem('setpoint.tv.session', saved);
  const live = new FakeLocalLive();
  const auth = new FakeAuth();
  const analytics = new FakeAnalytics();
  analytics.start();
  const openAddress = vi.fn();
  await render(TvEntryComponent, {
    imports: [translocoTesting({ 'tv/pt-BR': tvPtBr })],
    providers: [
      { provide: LOCAL_STORE, useValue: local },
      { provide: SESSION_STORE, useValue: new MemoryStorage() },
      { provide: LOCAL_LIVE, useValue: live },
      { provide: AUTH, useValue: auth },
      { provide: ANALYTICS, useValue: analytics },
      {
        provide: URL_STATE,
        useValue: { baseLiveTvUrl: (token: string) => `https://app.test/?live=${token}&tv=1`, openAddress },
      },
    ],
  });
  const field = () => screen.queryByLabelText<HTMLInputElement>('Código de 6 números');
  const type = (value: string) => {
    const input = field();
    if (!input) throw new Error('no code field');
    input.value = value;
    fireEvent.input(input);
  };
  return { live, local, openAddress, field, type };
}

describe('TvEntryComponent', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('asks for the code, and the button waits for 6 digits', async () => {
    const { field, type, live } = await setup();
    expect(screen.getByRole('heading', { name: 'Digite o código da TV' })).toBeTruthy();
    expect(field()).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Abrir torneio' }).hasAttribute('disabled')).toBe(true);
    type('48217');
    expect(screen.getByRole('button', { name: 'Abrir torneio' }).hasAttribute('disabled')).toBe(true);
    expect(live.redeems).toEqual([]);
  });

  it('opens the live tournament in TV mode as soon as the 6th digit is typed, and keeps the token', async () => {
    const { live, local, openAddress, type } = await setup();
    live.givenTvCode('482173', 'read-1');

    type('482173');

    await waitFor(() => expect(openAddress).toHaveBeenCalledWith('https://app.test/?live=read-1&tv=1'));
    expect(screen.getByRole('status').textContent).toContain('Abrindo o torneio');
    expect(local.getItem('setpoint.tv.session')).toBe('read-1');
  });

  it('accepts a code typed with spaces or pasted with other characters', async () => {
    const { live, openAddress, type } = await setup();
    live.givenTvCode('482173', 'read-1');
    type('482 173');
    await waitFor(() => expect(openAddress).toHaveBeenCalled());
  });

  it('says a wrong or expired code is invalid, clears the field and lets the person try again', async () => {
    const { live, openAddress, field, type } = await setup();
    live.givenTvCode('482173', 'read-1');

    type('000000');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Código inválido ou vencido'));
    expect(field()?.value).toBe('');
    expect(openAddress).not.toHaveBeenCalled();

    type('482173');
    await waitFor(() => expect(openAddress).toHaveBeenCalled());
  });

  it('tells a rate limit and a connection problem apart', async () => {
    const limited = await setup();
    limited.live.fail('tv_code_rate_limited');
    limited.type('482173');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Muitas tentativas'));
    limited.live.fail('network down');
    limited.type('482174');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Não foi possível conectar'));
  });

  it('a TV that was paired before opens the saved tournament without asking for a code', async () => {
    const { openAddress, field } = await setup('read-saved');
    expect(openAddress).toHaveBeenCalledWith('https://app.test/?live=read-saved&tv=1');
    expect(field()).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('Abrindo o torneio');
  });
});
