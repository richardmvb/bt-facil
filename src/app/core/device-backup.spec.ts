import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { FakeAnalytics } from './ports/testing/analytics.fake';
import { FakeClock } from './ports/testing/clock.fake';
import { ANALYTICS } from './ports/analytics.port';
import { CLOCK } from './ports/clock.port';
import { LOCAL_STORE, SESSION_STORE } from './ports/key-value-store.port';
import { PAGE_RELOADER } from './ports/page-reloader.port';
import { DeviceBackupService } from './device-backup';
import { MemoryStorage } from '../testing/memory-storage';
import { storedTournament } from '../testing/tournament-state';
import { TournamentLibrary } from './tournament-library';
import deviceBackupFixture from '../../../tests/fixtures/persisted/device-backup/v1.json';

function setup() {
  const local = new MemoryStorage();
  const session = new MemoryStorage();
  const analytics = new FakeAnalytics();
  const reload = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: LOCAL_STORE, useValue: local },
      { provide: SESSION_STORE, useValue: session },
      { provide: ANALYTICS, useValue: analytics },
      { provide: CLOCK, useValue: new FakeClock() },
      { provide: PAGE_RELOADER, useValue: { reload } },
    ],
  });
  analytics.start();
  return { local, analytics, reload, service: TestBed.inject(DeviceBackupService) };
}

function backup(items: Record<string, string>): File {
  return new File(
    [
      JSON.stringify({
        kind: 'bt-facil-device-backup',
        version: 1,
        exportedAt: '2026-12-15T12:00:00.000Z',
        items,
      }),
    ],
    'backup.json',
    { type: 'application/json' },
  );
}

describe('DeviceBackupService', () => {
  it('does not replace a saved tournament with the imported current tournament of the same id', async () => {
    const { local, service } = setup();
    const existing = { ...storedTournament(), analyticsId: 'saved', hostingMode: 'local' as const, name: 'Existing' };
    const library = new TournamentLibrary(local, undefined, undefined, () => new Date('2026-12-15T12:00:00Z'));
    library.save(existing);
    const snapshot = local.getItem('setpoint.library.v1.state.saved');
    local.setItem('setpoint.tournament.v1', JSON.stringify({ ...existing, analyticsId: 'active' }));

    const result = await service.importFile(
      backup({ 'setpoint.tournament.v1': JSON.stringify({ ...existing, name: 'Imported' }) }),
    );

    expect(result.ok).toBe(true);
    expect(local.getItem('setpoint.library.v1.state.saved')).toBe(snapshot);
  });
  it('imports the persisted v1 fixture', async () => {
    const { local, service } = setup();
    const file = new File([JSON.stringify(deviceBackupFixture)], 'device-backup-v1.json', {
      type: 'application/json',
    });
    const result = await service.importFile(file);
    expect(result.ok).toBe(true);
    expect(local.getItem('setpoint.profile.v1')).toBe('{"name":"Ana","autoJoin":true}');
    expect(local.getItem('setpoint.theme.v1')).toBe('dark');
    expect(local.getItem('setpoint.library.v1')).toContain('fixture-a');
    expect(local.getItem('setpoint.library.v1.state.fixture-a')).toContain('Torneio Ana');
    expect(local.getItem('sb-arbptgxzjzzpmgdteawj-auth-token')).toBe('fixture-session');
  });
  it('imports preferences and a Supabase session when the device has no data', async () => {
    const { local, reload, service } = setup();
    const result = await service.importFile(
      backup({
        'setpoint.profile.v1': '{"name":"Ana","autoJoin":true}',
        'setpoint.theme.v1': 'dark',
        'sb-arbptgxzjzzpmgdteawj-auth-token': 'session-value',
      }),
    );
    expect(result.ok).toBe(true);
    expect(local.getItem('setpoint.profile.v1')).toBe('{"name":"Ana","autoJoin":true}');
    expect(local.getItem('setpoint.theme.v1')).toBe('dark');
    expect(local.getItem('sb-arbptgxzjzzpmgdteawj-auth-token')).toBe('session-value');
    expect(reload).toHaveBeenCalledOnce();
  });

  it('keeps preferences and a session already present on the device', async () => {
    const { local, service, reload } = setup();
    local.setItem('setpoint.profile.v1', '{"name":"Bia"}');
    local.setItem('setpoint.theme.v1', 'light');
    local.setItem('sb-arbptgxzjzzpmgdteawj-auth-token', 'existing');
    const result = await service.importFile(
      backup({
        'setpoint.profile.v1': '{"name":"Ana"}',
        'setpoint.theme.v1': 'dark',
        'setpoint.finals.view': 'bracket',
        'sb-arbptgxzjzzpmgdteawj-auth-token': 'imported',
      }),
    );
    expect(result).toEqual({ ok: false, reason: 'session-conflict' });
    expect(reload).not.toHaveBeenCalled();
    expect(local.getItem('setpoint.finals.view')).toBeNull();
    const confirmed = service.confirmImport();
    expect(confirmed.ok).toBe(true);
    expect(local.getItem('setpoint.profile.v1')).toBe('{"name":"Bia"}');
    expect(local.getItem('setpoint.theme.v1')).toBe('light');
    expect(local.getItem('setpoint.finals.view')).toBe('bracket');
    expect(local.getItem('sb-arbptgxzjzzpmgdteawj-auth-token')).toBe('existing');
    expect(reload).toHaveBeenCalledOnce();
  });

  it('does not evict saved tournaments when the library is full', async () => {
    const { local, service, reload } = setup();
    const library = new TournamentLibrary(local, undefined, undefined, () => new Date('2026-12-15T12:00:00Z'));
    const existing = { ...storedTournament(), hostingMode: 'local' as const };
    for (let index = 0; index < 30; index++) {
      expect(library.save({ ...existing, analyticsId: `saved-${index}` })).not.toBeNull();
    }
    local.setItem('setpoint.tournament.v1', JSON.stringify({ ...existing, analyticsId: 'active' }));
    const before = new Map(local.keys().map((key) => [key, local.getItem(key)]));

    const result = await service.importFile(
      backup({ 'setpoint.tournament.v1': JSON.stringify({ ...existing, analyticsId: 'imported' }) }),
    );

    expect(result).toEqual({ ok: false, reason: 'conflict' });
    expect(new Map(local.keys().map((key) => [key, local.getItem(key)]))).toEqual(before);
    expect(reload).not.toHaveBeenCalled();
  });

  it('does not replace a malformed existing library index', async () => {
    const { local, service, reload } = setup();
    local.setItem('setpoint.library.v1', '{invalid');
    const result = await service.importFile(backup({ 'setpoint.profile.v1': '{"name":"Ana"}' }));
    expect(result).toEqual({ ok: false, reason: 'conflict' });
    expect(local.getItem('setpoint.library.v1')).toBe('{invalid');
    expect(local.getItem('setpoint.profile.v1')).toBeNull();
    expect(reload).not.toHaveBeenCalled();
  });

  it('restores previous data if storage fills during import', async () => {
    const { local, service, reload } = setup();
    local.setItem('setpoint.library.v1', '{"version":1,"entries":[]}');
    const before = new Map(local.keys().map((key) => [key, local.getItem(key)]));
    const setItem = local.setItem.bind(local);
    vi.spyOn(local, 'setItem').mockImplementation((key, value) => {
      if (key === 'setpoint.profile.v1') throw new Error('QuotaExceededError');
      setItem(key, value);
    });
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const result = await service.importFile(
      backup({
        ...deviceBackupFixture.items,
      }),
    );
    expect(result).toEqual({ ok: false, reason: 'storage' });
    expect(new Map(local.keys().map((key) => [key, local.getItem(key)]))).toEqual(before);
    expect(reload).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it('does not import sync data while the device has a pending queue', async () => {
    const { local, service } = setup();
    local.setItem('setpoint.sync.local.a', '{"version":1,"base":{},"pending":{"name":"pending"},"revision":1}');
    const result = await service.importFile(
      backup({
        'setpoint.sync.local.b': '{"version":1,"base":{},"pending":{"name":"imported"},"revision":1}',
      }),
    );
    expect(result.ok).toBe(true);
    expect(local.getItem('setpoint.sync.local.b')).toBeNull();
  });

  it('imports a pending queue when the device has none', async () => {
    const { local, service } = setup();
    const pending = '{"version":1,"base":{},"pending":{"name":"offline"},"revision":1}';
    const result = await service.importFile(backup({ 'setpoint.sync.local.test': pending }));
    expect(result.ok).toBe(true);
    expect(local.getItem('setpoint.sync.local.test')).toBe(pending);
  });

  it('rejects an invalid current tournament before importing any other data', async () => {
    const { local, service, reload } = setup();
    const result = await service.importFile(
      backup({ 'setpoint.tournament.v1': '{"name":"bad"}', 'setpoint.profile.v1': '{"name":"Ana"}' }),
    );
    expect(result).toEqual({ ok: false, reason: 'invalid' });
    expect(local.getItem('setpoint.tournament.v1')).toBeNull();
    expect(local.getItem('setpoint.profile.v1')).toBeNull();
    expect(reload).not.toHaveBeenCalled();
  });

  it('rejects files over 5 MB', async () => {
    const { service } = setup();
    const file = new File(['x'.repeat(5 * 1024 * 1024 + 1)], 'large.json');
    expect(await service.importFile(file)).toEqual({ ok: false, reason: 'too-large' });
  });

  it('rejects malformed JSON', async () => {
    const { service } = setup();
    const file = new File(['not json'], 'backup.json');
    expect(await service.importFile(file)).toEqual({ ok: false, reason: 'invalid' });
  });
});
