import { describe, expect, it } from 'vitest';
import { errorMessage } from '../../../shared/parsers/error-message';
import type { LocalLiveTournamentSnapshot } from '../../models';
import type { LocalLiveViewerPort, TvCodePort } from './local-live.fake';

export interface LocalLiveHarness {
  port: LocalLiveViewerPort;
  /** The server has this tournament published behind this read token. */
  given: (readToken: string, snapshot: LocalLiveTournamentSnapshot) => void;
  /** The server refuses the next reads with this error code (for example `invalid_live_link`). */
  fail: (code: string) => void;
}

/** A published local tournament, as the server sends it. */
function liveSnapshot(overrides: Partial<LocalLiveTournamentSnapshot> = {}): LocalLiveTournamentSnapshot {
  return {
    id: 'live-1',
    status: 'active',
    state: {
      version: 1,
      name: 'Torneio ao vivo',
      size: 8,
      courts: 2,
      gamesToWin: 4,
      roundCount: 7,
      players: [{ id: 'p1', name: 'Ana' }],
      rounds: [],
      createdAt: '2026-11-13T10:00:00.000Z',
      hostingMode: 'local',
    },
    ...overrides,
  };
}

/** What a live viewer relies on from every LocalLiveRepository implementation. */
export function localLiveContract(name: string, create: () => LocalLiveHarness): void {
  describe(`LocalLiveRepository viewer contract: ${name}`, () => {
    it('reads the tournament behind a read token', async () => {
      const { port, given } = create();
      given('read-1', liveSnapshot({ status: 'completed' }));
      const snapshot = await port.getLocalLiveTournament('read-1');
      expect(snapshot.id).toBe('live-1');
      expect(snapshot.status).toBe('completed');
      expect(snapshot.state.name).toBe('Torneio ao vivo');
    });

    it('a refused read rejects with the server code in the message', async () => {
      const { port, given, fail } = create();
      given('read-1', liveSnapshot());
      fail('invalid_live_link');
      const error: unknown = await port.getLocalLiveTournament('read-1').catch((caught: unknown) => caught);
      expect(errorMessage(error)).toContain('invalid_live_link');
    });
  });
}

export interface TvCodeHarness {
  port: TvCodePort;
  /** The server answers the next `createTvCode` with this code. */
  givenCreated: (code: string) => void;
  /** The server holds this code for this read token. */
  givenRedeemable: (code: string, readToken: string) => void;
  /** The server refuses the next calls with this error code (for example `tv_code_rate_limited`). */
  fail: (code: string) => void;
}

/** What the owner's card and the TV screen rely on from every LocalLiveRepository implementation. */
export function tvCodeContract(name: string, create: () => TvCodeHarness): void {
  describe(`LocalLiveRepository TV code contract: ${name}`, () => {
    it('trades the two live tokens for a 6-digit code with an expiry', async () => {
      const { port, givenCreated } = create();
      givenCreated('482173');
      const created = await port.createTvCode('write-1', 'read-1');
      expect(created.code).toBe('482173');
      expect(Number.isNaN(Date.parse(created.expiresAt))).toBe(false);
    });

    it('trades a live code for the read token', async () => {
      const { port, givenRedeemable } = create();
      givenRedeemable('482173', 'read-1');
      expect(await port.redeemTvCode('482173')).toBe('read-1');
    });

    it('answers null for a code nobody holds', async () => {
      const { port } = create();
      expect(await port.redeemTvCode('000000')).toBeNull();
    });

    it('a refused call rejects with the server code in the message', async () => {
      const { port, fail } = create();
      fail('tv_code_rate_limited');
      const redeem: unknown = await port.redeemTvCode('482173').catch((caught: unknown) => caught);
      expect(errorMessage(redeem)).toContain('tv_code_rate_limited');
      fail('too_many_tv_codes');
      const created: unknown = await port.createTvCode('write-1', 'read-1').catch((caught: unknown) => caught);
      expect(errorMessage(created)).toContain('too_many_tv_codes');
    });
  });
}
