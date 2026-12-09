import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryStorage } from '../testing/memory-storage';
import { ANALYTICS } from './ports/analytics.port';
import { AUTH } from './ports/auth.port';
import { LOCAL_STORE } from './ports/key-value-store.port';
import { FakeAnalytics } from './ports/testing/analytics.fake';
import { FakeAuth } from './ports/testing/auth.fake';
import { FakeLocalLive } from './ports/testing/local-live.fake';
import { LOCAL_LIVE } from './ports/tournaments.port';
import { TvPairing } from './tv-pairing';

function setup(options: { configured?: boolean } = {}) {
  TestBed.resetTestingModule();
  const local = new MemoryStorage();
  const live = new FakeLocalLive();
  const auth = new FakeAuth();
  auth.configured = options.configured ?? true;
  const analytics = new FakeAnalytics();
  analytics.start();
  TestBed.configureTestingModule({
    providers: [
      { provide: LOCAL_STORE, useValue: local },
      { provide: LOCAL_LIVE, useValue: live },
      { provide: AUTH, useValue: auth },
      { provide: ANALYTICS, useValue: analytics },
    ],
  });
  const events = () => analytics.calls.flatMap((call) => (call.kind === 'capture' ? [call.event] : []));
  return { pairing: TestBed.inject(TvPairing), local, live, events };
}

describe('TvPairing', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('trades the typed code for the read token and keeps the token, not the code', async () => {
    const { pairing, live, local, events } = setup();
    live.givenTvCode('482173', 'read-1');

    expect(await pairing.redeem('482 173')).toEqual({ status: 'ok', readToken: 'read-1' });

    expect(live.redeems).toEqual(['482173']);
    expect(pairing.savedToken()).toBe('read-1');
    expect(local.getItem('setpoint.tv.session')).toBe('read-1');
    expect(events()).toEqual(['tv_code_redeemed']);
  });

  it('a code works once: the second try is invalid', async () => {
    const { pairing, live } = setup();
    live.givenTvCode('482173', 'read-1');
    await pairing.redeem('482173');
    expect(await pairing.redeem('482173')).toEqual({ status: 'invalid' });
  });

  it('a wrong, expired or incomplete code is invalid, and an incomplete one never reaches the server', async () => {
    const { pairing, live, events } = setup();
    live.givenTvCode('482173', 'read-1');
    live.expireTvCode('482173');
    expect(await pairing.redeem('482173')).toEqual({ status: 'invalid' });
    expect(await pairing.redeem('4821')).toEqual({ status: 'invalid' });
    expect(live.redeems).toEqual(['482173']);
    expect(pairing.savedToken()).toBeNull();
    expect(events()).toEqual(['tv_code_failed', 'tv_code_failed']);
  });

  it('tells a rate limit apart from a server problem, and from a deploy without a backend', async () => {
    const limited = setup();
    limited.live.fail('tv_code_rate_limited');
    expect(await limited.pairing.redeem('482173')).toEqual({ status: 'rateLimited' });

    const down = setup();
    down.live.fail('network down');
    expect(await down.pairing.redeem('482173')).toEqual({ status: 'unavailable' });

    const unconfigured = setup({ configured: false });
    expect(await unconfigured.pairing.redeem('482173')).toEqual({ status: 'unavailable' });
    expect(unconfigured.live.redeems).toEqual([]);
  });

  it('forget drops the saved token so the TV asks for a code again', async () => {
    const { pairing, live } = setup();
    live.givenTvCode('482173', 'read-1');
    await pairing.redeem('482173');
    pairing.forget();
    expect(pairing.savedToken()).toBeNull();
  });
});
