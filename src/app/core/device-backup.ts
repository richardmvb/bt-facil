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
import { TournamentLibrary } from './tournament-library';

export interface DeviceBackupImportResult {
  ok: true;
  tournaments: number;
  libraryEntries: number;
  hasSession: boolean;
  ignoredKeys: number;
  sessionReplaced: boolean;
}

export interface DeviceBackupImportFailure {
  ok: false;
  reason: 'too-large' | 'invalid';
}

export type DeviceBackupImportOutcome = DeviceBackupImportResult | DeviceBackupImportFailure;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasPendingQueue(local: KeyValueStore): boolean {
  if (local.getItem('setpoint.offline.queue.v1')) return true;
  return local.keys().some((key) => {
    if (!key.startsWith('setpoint.sync.')) return false;
    const raw = local.getItem(key);
    if (!raw) return false;
    try {
      const record: unknown = JSON.parse(raw);
      return isRecord(record) && record['pending'] !== null && record['pending'] !== undefined;
    } catch {
      return false;
    }
  });
}

function mergeLibraryIndex(local: KeyValueStore, imported: DeviceBackup): number {
  let existingEntries: Array<Record<string, unknown>> = [];
  let existingIds = new Set<string>();
  try {
    const raw = local.getItem('setpoint.library.v1');
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (isRecord(parsed) && Array.isArray(parsed['entries'])) {
      existingEntries = parsed['entries'].filter(isRecord);
      existingIds = new Set(
        existingEntries.map((entry) => entry['id']).filter((id): id is string => typeof id === 'string'),
      );
    }
  } catch {
    existingEntries = [];
  }

  let importedEntries: Array<Record<string, unknown>> = [];
  try {
    const parsed: unknown = JSON.parse(imported.items['setpoint.library.v1'] ?? 'null');
    if (isRecord(parsed) && Array.isArray(parsed['entries'])) importedEntries = parsed['entries'].filter(isRecord);
  } catch {
    importedEntries = [];
  }

  const additions = importedEntries.filter((entry) => {
    const id = entry['id'];
    return typeof id === 'string' && !existingIds.has(id);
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

  async importFile(file: File): Promise<DeviceBackupImportOutcome> {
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
      return this.merge(backup, ignoredKeys);
    } catch (error) {
      if (error instanceof DeviceBackupParseError) return { ok: false, reason: 'invalid' };
      if (error instanceof SyntaxError) return { ok: false, reason: 'invalid' };
      throw error;
    }
  }

  private merge(imported: DeviceBackup, ignoredKeys: number): DeviceBackupImportOutcome {
    const existingSession = this.local.keys().find((key) => /^sb-[a-z0-9-]+-auth-token$/.test(key));
    let sessionReplaced = false;
    let hasSession = false;
    const importedSession = Object.entries(imported.items).find(([key]) => /^sb-[a-z0-9-]+-auth-token$/.test(key));
    if (importedSession) {
      hasSession = true;
      if (!existingSession) {
        this.local.setItem(importedSession[0], importedSession[1]);
        sessionReplaced = true;
      }
    }

    const libraryEntries = mergeLibraryIndex(this.local, imported);
    for (const [key, value] of Object.entries(imported.items)) {
      if (!key.startsWith('setpoint.library.v1.state.') || this.local.getItem(key) !== null) continue;
      const id = key.slice('setpoint.library.v1.state.'.length);
      const existingIds = this.libraryIds();
      if (!existingIds.has(id)) this.local.setItem(key, value);
    }

    const importedTournament = imported.items['setpoint.tournament.v1'];
    let tournaments = 0;
    if (importedTournament !== undefined) {
      const existingTournament = this.local.getItem('setpoint.tournament.v1');
      if (existingTournament === null) {
        this.local.setItem('setpoint.tournament.v1', importedTournament);
        tournaments = 1;
      } else {
        const state = this.storage.parseTournament(importedTournament);
        if (state) {
          const library = new TournamentLibrary(
            this.local,
            (raw) => this.storage.parseTournament(raw),
            undefined,
            () => this.clock.date(),
          );
          if (library.save(state)) tournaments = 1;
        }
      }
    }

    if (!hasPendingQueue(this.local)) {
      for (const [key, value] of Object.entries(imported.items)) {
        if (key === 'setpoint.offline.queue.v1' || key.startsWith('setpoint.sync.')) {
          if (this.local.getItem(key) === null) this.local.setItem(key, value);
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
      if (this.local.getItem(key) === null) this.local.setItem(key, value);
    }

    this.analytics.capture('device_backup_imported', {
      tournaments,
      library_entries: libraryEntries,
      has_session: hasSession,
    });
    this.reloader.reload();
    return { ok: true, tournaments, libraryEntries, hasSession, ignoredKeys, sessionReplaced };
  }

  private libraryIds(): Set<string> {
    try {
      const raw = this.local.getItem('setpoint.library.v1');
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      if (!isRecord(parsed) || !Array.isArray(parsed['entries'])) return new Set();
      return new Set(
        parsed['entries']
          .filter(isRecord)
          .map((entry) => entry['id'])
          .filter((id): id is string => typeof id === 'string'),
      );
    } catch {
      return new Set();
    }
  }
}
