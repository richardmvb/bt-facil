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
    const { local, service } = setup();
    local.setItem('setpoint.profile.v1', '{"name":"Bia"}');
    local.setItem('setpoint.theme.v1', 'light');
    local.setItem('sb-arbptgxzjzzpmgdteawj-auth-token', 'existing');
    const result = await service.importFile(
      backup({
        'setpoint.profile.v1': '{"name":"Ana"}',
        'setpoint.theme.v1': 'dark',
        'sb-arbptgxzjzzpmgdteawj-auth-token': 'imported',
      }),
    );
    expect(result.ok).toBe(true);
    expect(local.getItem('setpoint.profile.v1')).toBe('{"name":"Bia"}');
    expect(local.getItem('setpoint.theme.v1')).toBe('light');
    expect(local.getItem('sb-arbptgxzjzzpmgdteawj-auth-token')).toBe('existing');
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
