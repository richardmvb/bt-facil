import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryStorage } from '../testing/memory-storage';
import { tournamentState } from '../testing/tournament-state';
import { ANALYTICS } from './ports/analytics.port';
import { APP_CONFIG } from './ports/app-config.port';
import { CLOCK } from './ports/clock.port';
import { LOCAL_STORE, SESSION_STORE } from './ports/key-value-store.port';
import { FakeAnalytics } from './ports/testing/analytics.fake';
import { testConfig } from './ports/testing/app-config.fake';
import { FakeClock } from './ports/testing/clock.fake';
import { SetupFlow } from './setup-flow';
import { StorageService } from './storage.service';

function setup(options: { enabled?: boolean; saved?: boolean; store?: MemoryStorage } = {}) {
  const analytics = new FakeAnalytics();
  analytics.start();
  const store = options.store ?? new MemoryStorage();
  TestBed.configureTestingModule({
    providers: [
      { provide: ANALYTICS, useValue: analytics },
      { provide: CLOCK, useValue: new FakeClock() },
      { provide: LOCAL_STORE, useValue: store },
      { provide: SESSION_STORE, useValue: new MemoryStorage() },
      { provide: APP_CONFIG, useValue: testConfig({ setupCardsEnabled: options.enabled ?? false }) },
    ],
  });
  if (options.saved) TestBed.inject(StorageService).saveTournament(tournamentState());
  return { flow: TestBed.inject(SetupFlow), analytics, store };
}

const events = (analytics: FakeAnalytics, name: string) =>
  analytics.calls.filter((call) => 'event' in call && call.event === name);

beforeEach(() => TestBed.resetTestingModule());

describe('SetupFlow', () => {
  it('with the flag off every device is classic, the cohort is stored, and the flow is not', () => {
    const { flow, store, analytics } = setup();
    expect(flow.properties()).toEqual({ setup_flow: 'classic', setup_cohort: 'new' });
    expect(store.getItem('setpoint.setup.cohort')).toBe('new');
    expect(store.getItem('setpoint.setup.flow')).toBeNull();
    expect(events(analytics, 'setup_flow_assigned')).toHaveLength(1);
  });

  it('a device that already holds a tournament is returning', () => {
    const { flow } = setup({ saved: true });
    expect(flow.properties()).toEqual({ setup_flow: 'classic', setup_cohort: 'returning' });
  });

  it('the cohort is decided once: a new device that then saves a tournament stays new', () => {
    const store = new MemoryStorage();
    const first = setup({ store });
    expect(first.flow.cohort()).toBe('new');
    TestBed.inject(StorageService).saveTournament(tournamentState());
    TestBed.resetTestingModule();
    const later = setup({ store });
    expect(later.flow.cohort()).toBe('new');
    expect(events(later.analytics, 'setup_flow_assigned')).toHaveLength(0);
  });

  it('with the flag on a new device gets the cards, once, and keeps them', () => {
    const store = new MemoryStorage();
    const first = setup({ enabled: true, store });
    expect(first.flow.flow()).toBe('cards');
    expect(events(first.analytics, 'setup_flow_assigned')).toEqual([
      { kind: 'capture', event: 'setup_flow_assigned', properties: { flow: 'cards', setup_cohort: 'new' } },
    ]);
    TestBed.inject(StorageService).saveTournament(tournamentState());
    TestBed.resetTestingModule();
    expect(setup({ enabled: true, store }).flow.flow()).toBe('cards');
  });

  it('with the flag on a returning device gets the classic screen', () => {
    expect(setup({ enabled: true, saved: true }).flow.properties()).toEqual({
      setup_flow: 'classic',
      setup_cohort: 'returning',
    });
  });

  it('a device counted as new in the baseline weeks that has made a tournament since stays classic', () => {
    const store = new MemoryStorage();
    setup({ store }).flow.cohort();
    TestBed.inject(StorageService).saveTournament(tournamentState());
    TestBed.resetTestingModule();
    expect(setup({ enabled: true, store }).flow.properties()).toEqual({ setup_flow: 'classic', setup_cohort: 'new' });
  });

  it('turning the flag off sends every device back to classic and keeps the stored choice for later', () => {
    const store = new MemoryStorage();
    setup({ enabled: true, store }).flow.flow();
    TestBed.resetTestingModule();
    expect(setup({ enabled: false, store }).flow.flow()).toBe('classic');
    expect(store.getItem('setpoint.setup.flow')).toBe('cards');
  });

  it('switching changes the flow, sticks, and is reported with where it came from', () => {
    const store = new MemoryStorage();
    const { flow, analytics } = setup({ enabled: true, store });
    flow.switchTo('classic');
    flow.switchTo('classic');
    expect(flow.flow()).toBe('classic');
    expect(store.getItem('setpoint.setup.flow')).toBe('classic');
    expect(events(analytics, 'setup_flow_switched')).toEqual([
      {
        kind: 'capture',
        event: 'setup_flow_switched',
        properties: { from: 'cards', to: 'classic', setup_cohort: 'new' },
      },
    ]);
  });

  it('switching does nothing while the flag is off', () => {
    const { flow, analytics, store } = setup();
    flow.switchTo('cards');
    expect(flow.flow()).toBe('classic');
    expect(events(analytics, 'setup_flow_switched')).toEqual([]);
    expect(store.getItem('setpoint.setup.flow')).toBeNull();
  });
});

describe('SetupFlow: deciding before analytics starts', () => {
  it('decide stores the cohort without an event, and the next read reports it once', () => {
    const { flow, analytics, store } = setup();
    flow.decide();
    expect(store.getItem('setpoint.setup.cohort')).toBe('new');
    expect(events(analytics, 'setup_flow_assigned')).toHaveLength(0);
    flow.properties();
    flow.properties();
    expect(events(analytics, 'setup_flow_assigned')).toHaveLength(1);
  });
});
