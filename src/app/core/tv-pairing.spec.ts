import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryStorage } from '../testing/memory-storage';
import { ANALYTICS } from './ports/analytics.port';
import { AUTH } from './ports/auth.port';
import { LOCAL_STORE, SESSION_STORE } from './ports/key-value-store.port';
import { FakeAnalytics } from './ports/testing/analytics.fake';
import { FakeAuth } from './ports/testing/auth.fake';
import { FakeLocalLive } from './ports/testing/local-live.fake';
import { LOCAL_LIVE } from './ports/tournaments.port';
import { TvPairing } from './tv-pairing';

function setup(options: { configured?: boolean } = {}) {
  TestBed.resetTestingModule();
  const local = new MemoryStorage();
  const session = new MemoryStorage();
  const live = new FakeLocalLive();
  const auth = new FakeAuth();
  auth.configured = options.configured ?? true;
  const analytics = new FakeAnalytics();
  analytics.start();
  TestBed.configureTestingModule({
    providers: [
      { provide: LOCAL_STORE, useValue: local },
      { provide: SESSION_STORE, useValue: session },
      { provide: LOCAL_LIVE, useValue: live },
      { provide: AUTH, useValue: auth },
      { provide: ANALYTICS, useValue: analytics },
    ],
  });
  const events = () => analytics.calls.flatMap((call) => (call.kind === 'capture' ? [call.event] : []));
  return { pairing: TestBed.inject(TvPairing), local, session, live, events };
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

  describe('clearDevice', () => {
    it('removes every TV key from both stores and keeps the organizer data', () => {
      const { pairing, local, session } = setup();
      local.setItem('setpoint.tv.session', 'read-1');
      local.setItem('setpoint.tv.layout', 'panel');
      session.setItem('setpoint.tv.anything', 'x');
      local.setItem('setpoint.tournament.v1', '{"name":"Meu torneio"}');
      local.setItem('setpoint.offline.queue.v1', '[1]');
      session.setItem('setpoint.theme.v1', 'dark');

      pairing.clearDevice();

      expect(local.keys().sort()).toEqual(['setpoint.offline.queue.v1', 'setpoint.tournament.v1']);
      expect(session.keys()).toEqual(['setpoint.theme.v1']);
      expect(pairing.savedToken()).toBeNull();
    });

    it('keeps going when a store throws', () => {
      const { local } = setup();
      local.setItem('setpoint.tv.layout', 'panel');
      const failing = {
        keys: () => {
          throw new Error('blocked');
        },
        getItem: () => null,
        setItem: () => undefined,
        removeItem: () => undefined,
      };
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          { provide: LOCAL_STORE, useValue: failing },
          { provide: SESSION_STORE, useValue: local },
          { provide: LOCAL_LIVE, useValue: new FakeLocalLive() },
          { provide: AUTH, useValue: new FakeAuth() },
          { provide: ANALYTICS, useValue: new FakeAnalytics() },
        ],
      });

      expect(() => TestBed.inject(TvPairing).clearDevice()).not.toThrow();
      expect(local.keys()).toEqual([]);
    });
  });
});
