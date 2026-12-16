import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import storedState from '../../../tests/fixtures/persisted/tournament/v2.json';
import storedSuper16 from '../../../tests/fixtures/persisted/tournament/v3.json';
import storedMixed8 from '../../../tests/fixtures/persisted/tournament/v4.json';
import storedOpenKnockout from '../../../tests/fixtures/persisted/tournament/v5.json';
import storedOpenSemis from '../../../tests/fixtures/persisted/tournament/v6.json';
import storedSnapshot from '../../../tests/fixtures/persisted/shared-snapshot/v2.json';
import { normalizeSharedState } from '../domain/tournament-view/shared-state';
import {
  finalistPlaces,
  usesGroupQualification,
  usesOpenKnockout,
  usesOpenSemifinals,
  usesMixedFinals,
  usesPerGenderFinalPairs,
  usesSingleRotation,
} from '../domain/tournament-view/format';
import { parseSharedSnapshot } from '../shared/parsers/rpc-responses';
import { shellFakes } from '../testing/shell-fakes';
import { StorageService } from './storage.service';

describe('persisted Grupos 20 fixtures (v2)', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: shellFakes().providers }));

  it('the stored tournament is read by this release, with its bracket with byes', () => {
    const state = TestBed.inject(StorageService).parseTournament(JSON.stringify(storedState));
    expect(state).toMatchObject({ size: 20, groupSize: 5, finalsPairing: 'seededDraw' });
    expect(usesGroupQualification(state!)).toBe(true);
    expect(state!.groups).toHaveLength(4);
    expect(state!.rounds).toHaveLength(5);
    expect(state!.finals!.matches.map((match) => match.id)).toEqual([
      'final-qfb-1',
      'final-qfb-2',
      'final-sf-1',
      'final-sf-2',
      'final-championship',
      'final-third-place',
    ]);
  });

  it('the shared snapshot is parsed and normalized', () => {
    const snapshot = parseSharedSnapshot(structuredClone(storedSnapshot));
    expect(snapshot.capacity).toBe(20);
    expect(normalizeSharedState(snapshot)).toMatchObject({ size: 20, groupSize: 5, hostingMode: 'shared' });
  });
});

describe('persisted Super misto 16 fixture (v3)', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: shellFakes().providers }));

  it('the stored tournament of 16 is read by this release, with its rotation', () => {
    const state = TestBed.inject(StorageService).parseTournament(JSON.stringify(storedSuper16));
    expect(state).toMatchObject({ size: 16, doublesFormat: 'mixed', mixedRotation: 'single' });
    expect(usesSingleRotation(state!)).toBe(true);
    expect(state!.players).toHaveLength(16);
  });

  it('a mixed rotation other than single is refused, and an older tournament has none', () => {
    const storage = TestBed.inject(StorageService);
    expect(storage.parseTournament(JSON.stringify({ ...storedSuper16, mixedRotation: 'double' }))).toBeNull();
    const older = storage.parseTournament(JSON.stringify(storedState));
    expect(older!.mixedRotation).toBeUndefined();
    expect(usesSingleRotation(older!)).toBe(false);
  });
});

describe('persisted mixed Super 8 fixture (v4)', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: shellFakes().providers }));

  it('the stored tournament is read by this release, with its per-gender finals pairs', () => {
    const state = TestBed.inject(StorageService).parseTournament(JSON.stringify(storedMixed8));
    expect(state).toMatchObject({ size: 8, doublesFormat: 'mixed', mixedFinalPairs: 'perGender' });
    expect(usesPerGenderFinalPairs(state!)).toBe(true);
    expect(usesMixedFinals(state!)).toBe(true);
  });

  it('another value is refused, and every older fixture reads as the overall top 8', () => {
    const storage = TestBed.inject(StorageService);
    expect(storage.parseTournament(JSON.stringify({ ...storedMixed8, mixedFinalPairs: 'overall' }))).toBeNull();
    for (const older of [storedState, storedSuper16]) {
      const state = storage.parseTournament(JSON.stringify(older));
      expect(state!.mixedFinalPairs).toBeUndefined();
      expect(usesPerGenderFinalPairs(state!)).toBe(false);
    }
  });
});

describe('persisted open Super 16 with the knockout chosen (v5)', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: shellFakes().providers }));

  it('the stored tournament is read by this release, with its finals format and pairing', () => {
    const state = TestBed.inject(StorageService).parseTournament(JSON.stringify(storedOpenKnockout));
    expect(state).toMatchObject({
      size: 16,
      doublesFormat: 'open',
      finalsFormat: 'knockout',
      finalsPairing: 'seededDraw',
    });
    expect(usesOpenKnockout(state!)).toBe(true);
    expect(finalistPlaces(state!)).toBe(16);
  });

  it('another value is refused, and every older fixture keeps its own finals', () => {
    const storage = TestBed.inject(StorageService);
    expect(storage.parseTournament(JSON.stringify({ ...storedOpenKnockout, finalsFormat: 'groups' }))).toBeNull();
    for (const older of [storedState, storedSuper16, storedMixed8]) {
      const state = storage.parseTournament(JSON.stringify(older));
      expect(state!.finalsFormat).toBeUndefined();
      expect(usesOpenKnockout(state!)).toBe(false);
    }
  });
});

describe('persisted open Super 16 with the semifinal and final chosen (v6)', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: shellFakes().providers }));

  it('the stored tournament is read by this release: 8 finalists, 4 pairs', () => {
    const state = TestBed.inject(StorageService).parseTournament(JSON.stringify(storedOpenSemis));
    expect(state).toMatchObject({ size: 16, finalsFormat: 'semis', finalsPairing: 'crossed' });
    expect(usesOpenSemifinals(state!)).toBe(true);
    expect(usesOpenKnockout(state!)).toBe(false);
    expect(finalistPlaces(state!)).toBe(8);
  });
});
