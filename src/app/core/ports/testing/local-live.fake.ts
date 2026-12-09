import type { LocalLiveTournamentSnapshot } from '../../models';
import type { LocalLiveRepository, TvCode } from '../tournaments.port';

/** The part of the repository a viewer uses: read a published tournament with its read token. */
export type LocalLiveViewerPort = Pick<LocalLiveRepository, 'getLocalLiveTournament'>;

/** The TV code calls: the owner asks for a code, the TV trades it for the read token. */
export type TvCodePort = Pick<LocalLiveRepository, 'createTvCode' | 'redeemTvCode'>;

/**
 * In-memory live tournaments for specs: `given` publishes one behind a read token, `fail` refuses the next calls.
 * TV codes behave like the server's: 6 digits, single-use, `null` for a code nobody holds.
 */
export class FakeLocalLive implements LocalLiveViewerPort, TvCodePort {
  private readonly tournaments = new Map<string, LocalLiveTournamentSnapshot>();
  private readonly tvCodes = new Map<string, string>();
  private readonly nextTvCodes: string[] = [];
  private issued = 0;
  private failure: string | null = null;
  /** The read tokens asked for, in order. */
  readonly reads: string[] = [];
  /** The codes tried on `redeemTvCode`, in order. */
  readonly redeems: string[] = [];
  /** The token pairs `createTvCode` received, in order. */
  readonly tvCodeRequests: { writeToken: string; readToken: string }[] = [];
  /** What `createTvCode` reports as the expiry. */
  tvCodeExpiresAt = '2026-11-13T10:15:00.000Z';

  given(readToken: string, snapshot: LocalLiveTournamentSnapshot): void {
    this.tournaments.set(readToken, structuredClone(snapshot));
  }
  fail(code: string | null): void {
    this.failure = code;
  }

  /** The next `createTvCode` answers with this code (otherwise 100001, 100002, ...). */
  nextTvCode(code: string): void {
    this.nextTvCodes.push(code);
  }
  /** A TV code somebody already holds, as if the owner had asked for it. */
  givenTvCode(code: string, readToken: string): void {
    this.tvCodes.set(code, readToken);
  }
  /** The code is no longer valid (15 minutes passed). */
  expireTvCode(code: string): void {
    this.tvCodes.delete(code);
  }

  createTvCode(writeToken: string, readToken: string): Promise<TvCode> {
    this.tvCodeRequests.push({ writeToken, readToken });
    if (this.failure) return Promise.reject(new Error(this.failure));
    const code = this.nextTvCodes.shift() ?? String(100000 + ++this.issued);
    this.tvCodes.set(code, readToken);
    return Promise.resolve({ code, expiresAt: this.tvCodeExpiresAt });
  }

  redeemTvCode(code: string): Promise<string | null> {
    this.redeems.push(code);
    if (this.failure) return Promise.reject(new Error(this.failure));
    if (!/^[0-9]{6}$/.test(code)) return Promise.reject(new Error('invalid_tv_code'));
    const readToken = this.tvCodes.get(code) ?? null;
    this.tvCodes.delete(code);
    return Promise.resolve(readToken);
  }

  getLocalLiveTournament(readToken: string): Promise<LocalLiveTournamentSnapshot> {
    this.reads.push(readToken);
    if (this.failure) return Promise.reject(new Error(this.failure));
    const snapshot = this.tournaments.get(readToken);
    return snapshot ? Promise.resolve(structuredClone(snapshot)) : Promise.reject(new Error('invalid_live_link'));
  }
}
