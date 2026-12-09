import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { calculateFinalLiveScore } from '../../../core/final-live-score';
import type { Match, Round } from '../../../core/models';
import { ANALYTICS, ERROR_REPORTER } from '../../../core/ports/analytics.port';
import { FULLSCREEN, SCREEN_WAKE_LOCK } from '../../../core/ports/screen-control.port';
import { URL_STATE } from '../../../core/routing/url-state';
import { settleWithin } from '../../../core/settle-within';
import { TvPairing } from '../../../core/tv-pairing';
import { DEFAULT_TV_CONFIG } from '../../../domain/tournament-view/tv-scene';
import { QrCodeComponent } from '../../../shared/qr-code.component';
import { ProjectionController } from '../../tournament/projection/projection-controller';
import { SharedViewStore } from '../data/shared-view.store';

/** How long the start button waits for fullscreen and the wake lock before it shows the display anyway. */
const BROWSER_API_WAIT_MS = 1500;

@Component({
  selector: 'app-tv-mode',
  imports: [TranslocoDirective, QrCodeComponent],
  providers: [provideTranslocoScope('tv')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './tv-mode.component.css',
  templateUrl: './tv-mode.component.html',
})
export class TvModeComponent {
  protected readonly store = inject(SharedViewStore);
  protected readonly projection = inject(ProjectionController);
  /** Rows on one ranking page; the stylesheet shares the height among this many. */
  protected readonly pageSize = DEFAULT_TV_CONFIG.athletesPerRankingPage;
  protected readonly started = signal(false);
  protected readonly starting = signal(false);
  protected readonly fullscreenWarning = signal(false);
  protected readonly wakeLockWarning = signal(false);
  private readonly fullscreen = inject(FULLSCREEN);
  private readonly urlState = inject(URL_STATE);
  private readonly pairing = inject(TvPairing);
  private readonly wakeLock = inject(SCREEN_WAKE_LOCK);
  private readonly analytics = inject(ANALYTICS);
  private readonly errorReporter = inject(ERROR_REPORTER);
  private readonly destroyRef = inject(DestroyRef);
  private readonly playerNames = computed(
    () => new Map((this.store.tournament()?.players ?? []).map((player) => [player.id, player.name])),
  );
  protected readonly burnOffset = computed(() => {
    const position = Math.floor(this.store.tvRotationTick() / 60) % 5;
    return [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 0, y: 2 },
      { x: -2, y: 0 },
      { x: 0, y: -2 },
    ][position];
  });
  private lastReportedScene: string | null = null;
  private readonly rotatingScenesReported = new Set<string>();
  private staleWasReported = false;
  protected readonly liveRound = computed<Round | null>(() => {
    const rounds = this.store.rounds().visible;
    return this.store.rounds().spotlight ?? rounds.at(-1) ?? null;
  });
  protected readonly rankingRows = computed(() => {
    const list = this.store.tvRanking();
    const size = this.pageSize;
    const page = this.store.tvRankingPage();
    const moves = this.store.tvRankingMoves();
    const board = this.store.board();
    return {
      rows: list.slice(page * size, (page + 1) * size).map((row) => ({
        ...row,
        move: row.tied ? 0 : (moves[row.id] ?? 0),
        moveMagnitude: Math.abs(moves[row.id] ?? 0),
      })),
      page: page + 1,
      pages: Math.max(1, Math.ceil(list.length / size)),
      /** How many places reach the finals, when the list has a cut line. */
      cut: board && board.slots < list.length ? board.slots : null,
      pairs: board?.pairs ?? false,
    };
  });
  protected readonly championship = computed(
    () => this.store.tournament()?.finals?.matches.find((match) => match.finalKind === 'championship') ?? null,
  );
  protected readonly finalScore = computed(() => {
    const points = this.championship()?.livePoints;
    return points?.length ? calculateFinalLiveScore(points) : null;
  });
  protected readonly finalists = computed(() => {
    const match = this.championship();
    return match
      ? {
          teamAName: this.teamName(match.teamA),
          teamBName: this.teamName(match.teamB),
        }
      : null;
  });
  protected readonly liveMatches = computed(() => this.viewMatches(this.liveRound()?.matches ?? []));
  protected readonly breakRound = computed(() => this.store.rounds().spotlight);
  protected readonly breakMatches = computed(() => this.viewMatches(this.breakRound()?.matches ?? []));
  protected readonly breakRestingPlayers = computed(() => {
    const players = this.playerNames();
    return (this.breakRound()?.restingPlayerIds ?? []).map((id) => players.get(id) ?? '');
  });
  protected readonly podiumRows = computed(() => {
    const players = new Map((this.store.tournament()?.players ?? []).map((player) => [player.id, player.name]));
    return this.store.podium().map((place) => ({
      ...place,
      names: place.playerIds.map((id) => players.get(id) ?? ''),
    }));
  });
  /** The short address a TV opens to type a new code, without `https://`. */
  protected readonly entryAddress = this.urlState.tvEntryUrl().replace(/^https?:\/\//, '');
  protected readonly companionUrl = computed(() => {
    const url = this.urlState.snapshot();
    return url.liveToken
      ? this.urlState.liveUrl(url.liveToken)
      : url.inviteToken
        ? this.urlState.inviteUrl(url.inviteToken)
        : '';
  });

  constructor() {
    effect(() => {
      // A paired TV reopens the saved tournament; once that link is dead it must ask for a code again.
      if (this.store.error()?.key === 'invalidLiveLink') this.pairing.forget();
    });
    effect(() => {
      const scene = this.store.tvScene();
      if (!scene || scene === this.lastReportedScene) return;
      this.lastReportedScene = scene;
      // Live and ranking alternate all day on a timer: report each once, not on every turn.
      const rotating = scene === 'live' || scene === 'ranking';
      if (rotating && this.rotatingScenesReported.has(scene)) return;
      if (rotating) this.rotatingScenesReported.add(scene);
      this.analytics.capture('tv_scene_shown', { scene });
    });
    effect(() => {
      const stale = this.store.isDataStale();
      if (stale && !this.staleWasReported) this.analytics.capture('tv_mode_stale_shown');
      this.staleWasReported = stale;
    });
    this.destroyRef.onDestroy(() => {
      this.wakeLock.release();
      if (this.fullscreen.isActive()) {
        void this.fullscreen.exit().catch((error: unknown) => this.errorReporter.report(this.asError(error)));
      }
    });
  }

  protected async startDisplay(): Promise<void> {
    if (this.starting() || this.started()) return;
    this.starting.set(true);
    this.fullscreenWarning.set(false);
    this.wakeLockWarning.set(false);
    try {
      // Both start inside the tap (browsers want that) and both are bounded: a TV browser may never settle either
      // promise, and the screen must not stay on "Iniciando…" for it.
      await Promise.all([this.enterFullscreen(), this.requestWakeLock()]);
      this.started.set(true);
      this.analytics.capture('tv_mode_started', {
        fullscreen: this.fullscreen.isActive(),
        wake_lock: !this.wakeLockWarning(),
      });
    } finally {
      this.starting.set(false);
    }
  }

  private async enterFullscreen(): Promise<void> {
    if (!this.fullscreen.isSupported()) {
      this.fullscreenWarning.set(true);
      return;
    }
    const result = await settleWithin(this.fullscreen.enter(), BROWSER_API_WAIT_MS);
    if (result.status === 'rejected') {
      this.fullscreenWarning.set(true);
      this.errorReporter.report(this.asError(result.error));
    } else if (result.status === 'timeout') {
      // The promise never settled, but the browser may well be in fullscreen already (Samsung TV): look, do not wait.
      this.fullscreenWarning.set(!this.fullscreen.isActive());
    }
  }

  private async requestWakeLock(): Promise<void> {
    const result = await settleWithin(this.wakeLock.request(), BROWSER_API_WAIT_MS);
    if (result.status === 'rejected') this.errorReporter.report(this.asError(result.error));
    this.wakeLockWarning.set(result.status !== 'fulfilled' || !result.value);
  }

  private asError(error: unknown): Error | string {
    return error instanceof Error ? error : String(error);
  }

  private teamName(team: readonly [string, string]): string {
    const players = this.playerNames();
    return `${players.get(team[0]) ?? ''} / ${players.get(team[1]) ?? ''}`;
  }

  private viewMatches(matches: readonly Match[]) {
    return matches.map((match) => ({
      ...match,
      teamAName: this.teamName(match.teamA),
      teamBName: this.teamName(match.teamB),
    }));
  }
}
