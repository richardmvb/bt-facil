import { inject, Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { CurrentTournament } from './current-tournament';
import type { TournamentState } from './models';
import { ANALYTICS } from './ports/analytics.port';
import { AUTH } from './ports/auth.port';
import { LOCAL_STORE } from './ports/key-value-store.port';
import { RANDOM } from './ports/random.port';
import { LOCAL_LIVE, type TvCode } from './ports/tournaments.port';
import { URL_STATE } from './routing/url-state';
import { errorMessage } from '../shared/parsers/error-message';

const LOCAL_LIVE_KEY = 'setpoint.local.live';

/** What went wrong with the live link, as data; the screen turns the key into words and shows `detail` as it came. */
export interface LiveLinkError {
  key: 'notConfigured' | 'createFailed' | 'copyFailed' | 'tvCodeFailed' | 'tooManyTvCodes';
  detail?: string;
}

/** The link was just created: the sync queue starts for it, the tournament is saved and its archive re-queued. */
export interface LiveLinkPublished {
  analyticsId: string;
  published: TournamentState;
}

/**
 * The public "follow live" link of this device's own (local) tournament: its read and write tokens, kept per
 * tournament in `LOCAL_STORE` under `setpoint.local.live.<analyticsId>`, and the calls that create and copy it. The
 * shell's sync reads the write token; the Ajustes card shows the link. A root service so both see the same link.
 */
@Injectable({ providedIn: 'root' })
export class LocalLiveLink {
  private readonly local = inject(LOCAL_STORE);
  private readonly auth = inject(AUTH);
  private readonly repository = inject(LOCAL_LIVE);
  private readonly urlState = inject(URL_STATE);
  private readonly analytics = inject(ANALYTICS);
  private readonly tournament = inject(CurrentTournament);
  private readonly random = inject(RANDOM);

  private readonly link = signal('');
  private readonly televisionLink = signal('');
  private readonly busy = signal(false);
  private readonly tvCodeValue = signal<TvCode | null>(null);
  private readonly tvCodeBusy = signal(false);
  private readonly message = signal<'copied' | null>(null);
  private readonly failure = signal<LiveLinkError | null>(null);
  private readToken = '';
  private readonly writeCredential = signal('');
  private forAnalyticsId = '';

  readonly url = this.link.asReadonly();
  readonly tvUrl = this.televisionLink.asReadonly();
  readonly loading = this.busy.asReadonly();
  /** The TV code the owner is showing (6 digits, single-use, 15 minutes), or null until one is asked for. */
  readonly tvCode = this.tvCodeValue.asReadonly();
  readonly tvCodeLoading = this.tvCodeBusy.asReadonly();
  readonly notice = this.message.asReadonly();
  readonly error = this.failure.asReadonly();

  /** Whether the cloud backend is set up for this deploy; the link needs it. */
  get configured(): boolean {
    return this.auth.configured;
  }

  /** Emits once the link is created and stored (`createOrCopy`). */
  readonly published$ = new Subject<LiveLinkPublished>();

  /** The token that sends this device's scores to the link, or empty when the tournament has no link. */
  writeToken(): string {
    return this.writeCredential();
  }

  /** The link stored for this tournament, if any. Returns whether there is one (the shell then starts its sync). */
  restore(state: TournamentState): boolean {
    if (!state.analyticsId || state.hostingMode === 'shared') return false;
    try {
      const stored = this.local.getItem(`${LOCAL_LIVE_KEY}.${state.analyticsId}`);
      if (!stored) return false;
      const credentials = JSON.parse(stored) as { id?: string; readToken?: string; writeToken?: string };
      if (!credentials.id || !credentials.readToken || !credentials.writeToken) return false;
      if (this.forAnalyticsId !== state.analyticsId) this.tvCodeValue.set(null);
      this.readToken = credentials.readToken;
      this.writeCredential.set(credentials.writeToken);
      this.forAnalyticsId = state.analyticsId;
      this.link.set(this.urlState.liveUrl(credentials.readToken));
      this.televisionLink.set(this.urlState.baseLiveTvUrl(credentials.readToken));
      return true;
    } catch {
      /* link remains unavailable if browser storage is blocked */
      return false;
    }
  }

  /** The id of the live tournament stored for this analytics id (the archive records it). */
  storedId(analyticsId?: string): string | undefined {
    if (!analyticsId) return undefined;
    try {
      const stored = this.local.getItem(`${LOCAL_LIVE_KEY}.${analyticsId}`);
      return stored ? (JSON.parse(stored) as { id?: string }).id : undefined;
    } catch {
      return undefined;
    }
  }

  /** Forgets the link of the tournament being left (its stored credentials go too). */
  clear(): void {
    try {
      if (this.forAnalyticsId) this.local.removeItem(`${LOCAL_LIVE_KEY}.${this.forAnalyticsId}`);
    } catch {
      /* sem armazenamento local */
    }
    this.readToken = '';
    this.writeCredential.set('');
    this.forAnalyticsId = '';
    this.link.set('');
    this.televisionLink.set('');
    this.tvCodeValue.set(null);
    this.message.set(null);
  }

  /** The analytics id the current link was made for (a different tournament drops it). */
  analyticsId(): string {
    return this.forAnalyticsId;
  }

  async createOrCopy(): Promise<void> {
    if (this.tournament.state().finishedAt) return;
    if (this.readToken) return this.copy();
    if (!this.auth.configured) {
      this.failure.set({ key: 'notConfigured' });
      return;
    }
    this.busy.set(true);
    this.failure.set(null);
    this.message.set(null);
    try {
      if (!this.tournament.state().analyticsId)
        this.tournament.update((state) => ({ ...state, analyticsId: this.random.uuid() }));
      const published: TournamentState = structuredClone(this.tournament.state());
      const analyticsId = published.analyticsId ?? '';
      const credentials = await this.repository.createLocalLiveTournament(published);
      this.readToken = credentials.readToken;
      this.writeCredential.set(credentials.writeToken);
      this.forAnalyticsId = analyticsId;
      this.link.set(this.urlState.liveUrl(credentials.readToken));
      this.televisionLink.set(this.urlState.baseLiveTvUrl(credentials.readToken));
      this.local.setItem(`${LOCAL_LIVE_KEY}.${analyticsId}`, JSON.stringify(credentials));
      this.published$.next({ analyticsId, published });
      this.analytics.capture('local_live_link_created');
      await this.copy();
    } catch (error) {
      this.failure.set({ key: 'createFailed', detail: error instanceof Error ? error.message : undefined });
    } finally {
      this.busy.set(false);
    }
  }

  async copy(): Promise<void> {
    if (await this.copyAddress(this.link())) this.analytics.capture('local_live_link_copied');
  }

  /** Copies the read-only TV address. It is not a live link copy, so it does not count as `local_live_link_copied`. */
  async copyTv(): Promise<void> {
    await this.copyAddress(this.televisionLink());
  }

  /**
   * Asks for a new TV code for this tournament's link (one per TV; each lives 15 minutes and works once). The server
   * needs both tokens, because it keeps only their hashes. Does nothing before the link exists.
   */
  async newTvCode(): Promise<void> {
    const writeToken = this.writeCredential();
    if (!this.readToken || !writeToken || this.tvCodeBusy()) return;
    this.tvCodeBusy.set(true);
    this.failure.set(null);
    try {
      this.tvCodeValue.set(await this.repository.createTvCode(writeToken, this.readToken));
      this.analytics.capture('tv_code_created');
    } catch (error) {
      this.failure.set({ key: errorMessage(error).includes('too_many_tv_codes') ? 'tooManyTvCodes' : 'tvCodeFailed' });
    } finally {
      this.tvCodeBusy.set(false);
    }
  }

  /** The short address a TV opens to type its code. */
  tvEntryUrl(): string {
    return this.urlState.tvEntryUrl();
  }

  tvLinkOpened(): void {
    this.analytics.capture('tv_mode_link_opened');
  }

  private async copyAddress(url: string): Promise<boolean> {
    if (!url) return false;
    try {
      await navigator.clipboard.writeText(url);
      this.message.set('copied');
      this.failure.set(null);
      return true;
    } catch {
      this.failure.set({ key: 'copyFailed' });
      return false;
    }
  }
}
