import * as v from 'valibot';

export const DEVICE_BACKUP_KIND = 'bt-facil-device-backup';
export const DEVICE_BACKUP_VERSION = 1;
export const DEVICE_BACKUP_MAX_BYTES = 5 * 1024 * 1024;

export interface DeviceBackup {
  kind: typeof DEVICE_BACKUP_KIND;
  version: typeof DEVICE_BACKUP_VERSION;
  exportedAt: string;
  items: Record<string, string>;
}

export interface DeviceBackupParseResult {
  backup: DeviceBackup;
  ignoredKeys: number;
}

const exactAllowlist = new Set([
  'setpoint.tournament.v1',
  'setpoint.library.v1',
  'setpoint.profile.v1',
  'setpoint.profile.prompted',
  'setpoint.offline.queue.v1',
  'setpoint.theme.v1',
  'setpoint.finals.view',
  'setpoint.landing.seen',
]);

const prefixAllowlist = [
  'setpoint.library.v1.state.',
  'setpoint.sync.',
  'setpoint.local.live.',
  'setpoint.shared.',
  'setpoint.drafts.',
  'setpoint.final-report.',
  'setpoint.ranking.',
  'setpoint.tutorial.',
  'setpoint.projection.seen.',
];

export function isSupabaseSessionKey(key: string): boolean {
  return /^sb-[a-z0-9-]+-auth-token$/.test(key);
}

export function isDeviceBackupKey(key: string): boolean {
  return (
    exactAllowlist.has(key) || prefixAllowlist.some((prefix) => key.startsWith(prefix)) || isSupabaseSessionKey(key)
  );
}

const backupSchema = v.object({
  kind: v.literal(DEVICE_BACKUP_KIND),
  version: v.literal(DEVICE_BACKUP_VERSION),
  exportedAt: v.pipe(
    v.string(),
    v.check((value) => !Number.isNaN(Date.parse(value)), 'invalid export date'),
  ),
  items: v.record(v.string(), v.string()),
});

export class DeviceBackupParseError extends Error {}

export function parseDeviceBackup(text: string): DeviceBackupParseResult {
  const parsed = v.safeParse(backupSchema, JSON.parse(text));
  if (!parsed.success) throw new DeviceBackupParseError('invalid-device-backup');

  const backup: DeviceBackup = parsed.output;
  if (Object.keys(backup.items).length === 0) throw new DeviceBackupParseError('empty-device-backup');

  let ignoredKeys = 0;
  const items: Record<string, string> = {};
  for (const [key, value] of Object.entries(backup.items)) {
    if (!isDeviceBackupKey(key)) {
      ignoredKeys++;
      continue;
    }
    items[key] = value;
  }

  if (Object.keys(items).length === 0) throw new DeviceBackupParseError('empty-device-backup');
  return { backup: { ...backup, items }, ignoredKeys };
}
