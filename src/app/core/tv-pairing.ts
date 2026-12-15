import { inject, Injectable } from '@angular/core';
import { errorMessage } from '../shared/parsers/error-message';
import { isCompleteTvCode, normalizeTvCode } from '../domain/tv-code/tv-code';
import { ANALYTICS } from './ports/analytics.port';
import { AUTH } from './ports/auth.port';
import { LOCAL_STORE, SESSION_STORE, type KeyValueStore } from './ports/key-value-store.port';
import { LOCAL_LIVE } from './ports/tournaments.port';

/** Every key this TV device keeps starts with this: the saved tournament and the mode. Nothing else may. */
const TV_KEY_PREFIX = 'setpoint.tv.';
const TV_TOKEN_KEY = `${TV_KEY_PREFIX}session`;

/** How a try at a TV code ended. `invalid` covers a wrong, used or expired code: the TV cannot tell them apart. */
export type TvRedeemResult =
  { status: 'ok'; readToken: string } | { status: 'invalid' } | { status: 'rateLimited' } | { status: 'unavailable' };

/**
 * The TV side of a TV code: trades the code the organizer reads out for the live read token, and keeps that token
 * (never the code) so a reload, the six-hour refresh or a power cycle opens the same tournament without typing again.
 * The token is the one the long TV link carries, so keeping it on the TV adds no new exposure.
 */
@Injectable({ providedIn: 'root' })
export class TvPairing {
  private readonly local = inject(LOCAL_STORE);
  private readonly session = inject(SESSION_STORE);
  private readonly live = inject(LOCAL_LIVE);
  private readonly auth = inject(AUTH);
  private readonly analytics = inject(ANALYTICS);

  async redeem(input: string): Promise<TvRedeemResult> {
    const code = normalizeTvCode(input);
    if (!isCompleteTvCode(code)) return this.failed('invalid');
    if (!this.auth.configured) return this.failed('unavailable');
    try {
      const readToken = await this.live.redeemTvCode(code);
      if (!readToken) return this.failed('invalid');
      this.save(readToken);
      this.analytics.capture('tv_code_redeemed');
      return { status: 'ok', readToken };
    } catch (error) {
      return this.failed(errorMessage(error).includes('tv_code_rate_limited') ? 'rateLimited' : 'unavailable');
    }
  }

  /** The read token this TV kept the last time it was paired, or null. */
  savedToken(): string | null {
    try {
      return this.local.getItem(TV_TOKEN_KEY) || null;
    } catch {
      return null;
    }
  }

  /** Forgets the paired tournament (it is gone or finished), so the TV asks for a code again. */
  forget(): void {
    try {
      this.local.removeItem(TV_TOKEN_KEY);
    } catch {
      /* sem armazenamento local */
    }
  }

  /**
   * Leaves the TV as if it was never set up: removes every `setpoint.tv.*` key (the saved tournament and the mode) from
   * both stores, and nothing else. TV mode also runs from the long link on the organizer's phone or laptop, where the
   * tournament, the offline queue and the library live next to these keys.
   */
  clearDevice(): void {
    for (const store of [this.local, this.session]) this.clearTvKeys(store);
  }

  private clearTvKeys(store: KeyValueStore): void {
    let keys: string[] = [];
    try {
      keys = store.keys();
    } catch {
      /* sem armazenamento */
    }
    for (const key of keys.filter((name) => name.startsWith(TV_KEY_PREFIX))) {
      try {
        store.removeItem(key);
      } catch {
        /* the next key may still go */
      }
    }
  }

  private save(readToken: string): void {
    try {
      this.local.setItem(TV_TOKEN_KEY, readToken);
    } catch {
      /* the TV still shows the tournament; it just asks for a code after a restart */
    }
  }

  private failed(status: 'invalid' | 'rateLimited' | 'unavailable'): TvRedeemResult {
    this.analytics.capture('tv_code_failed', { reason: status });
    return { status };
  }
}
