import { inject, Injectable } from '@angular/core';
import {
  DEVICE_BACKUP_MAX_BYTES,
  DeviceBackupParseError,
  parseDeviceBackup,
  type DeviceBackup,
} from '../shared/parsers/device-backup';
import { ANALYTICS } from './ports/analytics.port';
import { CLOCK } from './ports/clock.port';
import { LOCAL_STORE, type KeyValueStore } from './ports/key-value-store.port';
import { PAGE_RELOADER } from './ports/page-reloader.port';
import { StorageService } from './storage.service';
import { libraryId, TournamentLibrary } from './tournament-library';

interface DeviceBackupImportResult {
  ok: true;
  tournaments: number;
  libraryEntries: number;
  hasSession: boolean;
  ignoredKeys: number;
  sessionReplaced: boolean;
}

interface DeviceBackupImportFailure {
  ok: false;
  reason: 'too-large' | 'invalid' | 'storage' | 'conflict' | 'session-conflict';
}

export type DeviceBackupImportOutcome = DeviceBackupImportResult | DeviceBackupImportFailure;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

class ImportConflict extends Error {}

class StagedStorage implements KeyValueStore {
  private readonly values: Map<string, string>;

  constructor(source: KeyValueStore) {
    this.values = new Map(
      source.keys().flatMap((key) => {
        const value = source.getItem(key);
        return value === null ? [] : [[key, value]];
      }),
    );
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  keys(): string[] {
    return [...this.values.keys()];
  }
}

function readLibraryEntries(raw: string | null): Array<Record<string, unknown>> {
  if (raw === null) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ImportConflict('invalid-library-index');
  }
  if (
    !isRecord(parsed) ||
    parsed['version'] !== 1 ||
    !Array.isArray(parsed['entries']) ||
    !parsed['entries'].every((entry: unknown) => isRecord(entry) && typeof entry['id'] === 'string')
  ) {
    throw new ImportConflict('invalid-library-index');
  }
  const entries: unknown[] = parsed['entries'];
  return entries.filter(isRecord);
}

function hasPendingQueue(local: KeyValueStore): boolean {
  if (local.getItem('setpoint.offline.queue.v1')) return true;
  return local.keys().some((key) => {
    if (!key.startsWith('setpoint.sync.')) return false;
    const raw = local.getItem(key);
    if (!raw) return false;
    try {
      const record: unknown = JSON.parse(raw);
      return !isRecord(record) || (record['pending'] !== null && record['pending'] !== undefined);
    } catch {
      return true;
    }
  });
}

function mergeLibraryIndex(local: KeyValueStore, imported: DeviceBackup): number {
  const existingEntries = readLibraryEntries(local.getItem('setpoint.library.v1'));
  const existingIds = new Set(existingEntries.map((entry) => entry['id']));
  const importedEntries = readLibraryEntries(imported.items['setpoint.library.v1'] ?? null);

  const additions = importedEntries.filter((entry) => {
    const id = entry['id'];
    if (typeof id !== 'string' || existingIds.has(id)) return false;
    existingIds.add(id);
    const stateKey = `setpoint.library.v1.state.${id}`;
    if (local.getItem(stateKey) !== null) throw new ImportConflict('existing-library-snapshot');
    if (imported.items[stateKey] === undefined) throw new ImportConflict('missing-library-snapshot');
    return true;
  });
  if (additions.length) {
    for (const entry of additions) {
      const id = entry['id'];
      if (typeof id !== 'string') continue;
      const stateKey = `setpoint.library.v1.state.${id}`;
      const state = imported.items[stateKey];
      if (state !== undefined && local.getItem(stateKey) === null) local.setItem(stateKey, state);
    }
  }

  const merged = [...existingEntries, ...additions];
  if (additions.length) local.setItem('setpoint.library.v1', JSON.stringify({ version: 1, entries: merged }));
  else if (local.getItem('setpoint.library.v1') === null && imported.items['setpoint.library.v1']) {
    local.setItem('setpoint.library.v1', imported.items['setpoint.library.v1']);
  }
  return additions.length;
}

@Injectable({ providedIn: 'root' })
export class DeviceBackupService {
  private readonly local = inject(LOCAL_STORE);
  private readonly analytics = inject(ANALYTICS);
  private readonly reloader = inject(PAGE_RELOADER);
  private readonly storage = inject(StorageService);
  private readonly clock = inject(CLOCK);
  private pendingImport: { backup: DeviceBackup; ignoredKeys: number } | null = null;

  async importFile(file: File): Promise<DeviceBackupImportOutcome> {
    this.pendingImport = null;
    if (file.size > DEVICE_BACKUP_MAX_BYTES) return { ok: false, reason: 'too-large' };

    let text: string;
    try {
      text =
        typeof file.text === 'function'
          ? await file.text()
          : await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
              reader.onerror = () => reject(reader.error ?? new Error('file-read-failed'));
              reader.readAsText(file);
            });
      const { backup, ignoredKeys } = parseDeviceBackup(text);
      const sessionKey = (key: string) => /^sb-[a-z0-9-]+-auth-token$/.test(key);
      if (this.local.keys().some(sessionKey) && Object.keys(backup.items).some(sessionKey)) {
        this.pendingImport = { backup, ignoredKeys };
        return { ok: false, reason: 'session-conflict' };
      }
      return this.merge(backup, ignoredKeys);
    } catch (error) {
      if (error instanceof DeviceBackupParseError) return { ok: false, reason: 'invalid' };
      if (error instanceof SyntaxError) return { ok: false, reason: 'invalid' };
      throw error;
    }
  }

  confirmImport(): DeviceBackupImportOutcome {
    const pending = this.pendingImport;
    this.pendingImport = null;
    if (!pending) throw new Error('No device backup is awaiting confirmation');
    return this.merge(pending.backup, pending.ignoredKeys);
  }

  private merge(imported: DeviceBackup, ignoredKeys: number): DeviceBackupImportOutcome {
    let staged: StagedStorage;
    try {
      staged = new StagedStorage(this.local);
      return this.mergeStaged(staged, imported, ignoredKeys);
    } catch (error) {
      if (error instanceof ImportConflict) return { ok: false, reason: 'conflict' };
      throw error;
    }
  }

  private mergeStaged(local: StagedStorage, imported: DeviceBackup, ignoredKeys: number): DeviceBackupImportOutcome {
    const existingSession = local.keys().find((key) => /^sb-[a-z0-9-]+-auth-token$/.test(key));
    let sessionReplaced = false;
    let hasSession = false;
    const importedSession = Object.entries(imported.items).find(([key]) => /^sb-[a-z0-9-]+-auth-token$/.test(key));
    if (importedSession) {
      hasSession = true;
      if (!existingSession) {
        local.setItem(importedSession[0], importedSession[1]);
        sessionReplaced = true;
      }
    }

    const libraryEntries = mergeLibraryIndex(local, imported);
    for (const [key, value] of Object.entries(imported.items)) {
      if (!key.startsWith('setpoint.library.v1.state.') || local.getItem(key) !== null) continue;
      const id = key.slice('setpoint.library.v1.state.'.length);
      const existingIds = new Set(readLibraryEntries(local.getItem('setpoint.library.v1')).map((entry) => entry['id']));
      if (!existingIds.has(id)) local.setItem(key, value);
    }

    const importedTournament = imported.items['setpoint.tournament.v1'];
    let tournaments = 0;
    if (importedTournament !== undefined) {
      const existingTournament = local.getItem('setpoint.tournament.v1');
      const state = this.storage.parseTournament(importedTournament);
      if (!state) return { ok: false, reason: 'invalid' };
      if (existingTournament === null) {
        local.setItem('setpoint.tournament.v1', importedTournament);
        tournaments = 1;
      } else {
        const library = new TournamentLibrary(
          local,
          (raw) => this.storage.parseTournament(raw),
          undefined,
          () => this.clock.date(),
        );
        const id = libraryId(state);
        const current = this.storage.parseTournament(existingTournament);
        if (!id) throw new ImportConflict('tournament-has-no-id');
        if (id !== (current && libraryId(current)) && !library.get(id)) {
          const snapshots = local.keys().filter((key) => key.startsWith('setpoint.library.v1.state.'));
          const before = snapshots.map((key) => [key, local.getItem(key)] as const);
          const previousIds = library.list().map((entry) => entry.id);
          if (local.getItem(`setpoint.library.v1.state.${id}`) !== null || !library.save(state)) {
            throw new ImportConflict('tournament-not-saved');
          }
          if (
            !library.get(id) ||
            before.some(([key, value]) => local.getItem(key) !== value) ||
            previousIds.some((previousId) => !library.get(previousId))
          ) {
            throw new ImportConflict('library-would-evict');
          }
          tournaments = 1;
        }
      }
    }

    if (!hasPendingQueue(local)) {
      for (const [key, value] of Object.entries(imported.items)) {
        if (key === 'setpoint.offline.queue.v1' || key.startsWith('setpoint.sync.')) {
          if (local.getItem(key) === null) local.setItem(key, value);
        }
      }
    }

    for (const [key, value] of Object.entries(imported.items)) {
      if (
        key === 'setpoint.tournament.v1' ||
        key === 'setpoint.library.v1' ||
        key.startsWith('setpoint.library.v1.state.') ||
        key === 'setpoint.offline.queue.v1' ||
        key.startsWith('setpoint.sync.') ||
        /^sb-[a-z0-9-]+-auth-token$/.test(key)
      )
        continue;
      if (local.getItem(key) === null) local.setItem(key, value);
    }

    const changes = local.keys().flatMap((key) => {
      const value = local.getItem(key);
      const previous = this.local.getItem(key);
      return value !== null && value !== previous ? [{ key, value, previous }] : [];
    });
    const applied: typeof changes = [];
    try {
      for (const change of changes) {
        this.local.setItem(change.key, change.value);
        applied.push(change);
      }
    } catch (error) {
      for (const change of applied.filter((item) => item.previous === null)) this.local.removeItem(change.key);
      for (const change of applied.filter((item) => item.previous !== null)) {
        if (change.previous !== null) this.local.setItem(change.key, change.previous);
      }
      console.error('Device backup could not be written to local storage.', error);
      return { ok: false, reason: 'storage' };
    }

    this.analytics.capture('device_backup_imported', {
      tournaments,
      library_entries: libraryEntries,
      has_session: hasSession,
    });
    this.reloader.reload();
    return { ok: true, tournaments, libraryEntries, hasSession, ignoredKeys, sessionReplaced };
  }
}
