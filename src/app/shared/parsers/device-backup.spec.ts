import { describe, expect, it } from 'vitest';
import { parseDeviceBackup } from './device-backup';

describe('parseDeviceBackup', () => {
  it('accepts the v1 envelope and ignores keys outside the allowlist', () => {
    const result = parseDeviceBackup(
      JSON.stringify({
        kind: 'bt-facil-device-backup',
        version: 1,
        exportedAt: '2026-12-15T12:00:00.000Z',
        items: {
          'setpoint.profile.v1': '{"name":"Ana"}',
          'setpoint.tv.session': 'private-cache',
        },
      }),
    );
    expect(result.ignoredKeys).toBe(1);
    expect(result.backup.items).toEqual({ 'setpoint.profile.v1': '{"name":"Ana"}' });
  });

  it('rejects text that is not JSON', () => {
    expect(() => parseDeviceBackup('not json')).toThrow();
  });

  it('rejects wrong kind and unknown version', () => {
    expect(() =>
      parseDeviceBackup(
        JSON.stringify({
          kind: 'wrong',
          version: 1,
          exportedAt: '2026-12-15T12:00:00.000Z',
          items: { 'setpoint.profile.v1': '{}' },
        }),
      ),
    ).toThrow();
    expect(() =>
      parseDeviceBackup(
        JSON.stringify({
          kind: 'bt-facil-device-backup',
          version: 2,
          exportedAt: '2026-12-15T12:00:00.000Z',
          items: { 'setpoint.profile.v1': '{}' },
        }),
      ),
    ).toThrow();
  });

  it('rejects values that are not strings and empty items', () => {
    expect(() =>
      parseDeviceBackup(
        JSON.stringify({
          kind: 'bt-facil-device-backup',
          version: 1,
          exportedAt: '2026-12-15T12:00:00.000Z',
          items: { 'setpoint.profile.v1': 123 },
        }),
      ),
    ).toThrow();
    expect(() =>
      parseDeviceBackup(
        JSON.stringify({
          kind: 'bt-facil-device-backup',
          version: 1,
          exportedAt: '2026-12-15T12:00:00.000Z',
          items: {},
        }),
      ),
    ).toThrow();
  });

  it('accepts only the allowlisted key shapes', () => {
    expect(() =>
      parseDeviceBackup(
        JSON.stringify({
          kind: 'bt-facil-device-backup',
          version: 1,
          exportedAt: '2026-12-15T12:00:00.000Z',
          items: {
            'setpoint.build.v1': 'bad',
            'setpoint.setup.flow': 'cards',
            'setpoint.tv.session': 'bad',
            'setpoint.chance.local': 'bad',
            ph_project: 'bad',
          },
        }),
      ),
    ).toThrow();
  });
});
