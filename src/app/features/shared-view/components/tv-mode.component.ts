import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { calculateFinalLiveScore } from '../../../core/final-live-score';
import type { Match, Round } from '../../../core/models';
import { ANALYTICS, ERROR_REPORTER } from '../../../core/ports/analytics.port';
import { FULLSCREEN, SCREEN_WAKE_LOCK } from '../../../core/ports/screen-control.port';
import { URL_STATE } from '../../../core/routing/url-state';
import { QrCodeComponent } from '../../../shared/qr-code.component';
import { ProjectionController } from '../../tournament/projection/projection-controller';
import { SharedViewStore } from '../data/shared-view.store';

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
  protected readonly started = signal(false);
  protected readonly starting = signal(false);
  protected readonly fullscreenWarning = signal(false);
  protected readonly wakeLockWarning = signal(false);
  private readonly fullscreen = inject(FULLSCREEN);
  private readonly urlState = inject(URL_STATE);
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
  private staleWasReported = false;
  protected readonly liveRound = computed<Round | null>(() => {
    const rounds = this.store.rounds().visible;
    return this.store.rounds().spotlight ?? rounds.at(-1) ?? null;
  });
  protected readonly rankingRows = computed(() => {
    const rows = this.store.standings()?.all ?? [];
    const page = this.store.tvRankingPage();
    const start = page * 8;
    return {
      rows: rows.slice(start, start + 8).map((row, index) => ({
        id: row.playerId,
        name: row.name,
        wins: row.setsWon,
        place: start + index + 1,
        move: this.store.tvRankingMoves()[row.playerId] ?? 0,
        moveMagnitude: Math.abs(this.store.tvRankingMoves()[row.playerId] ?? 0),
      })),
      page: page + 1,
      pages: Math.max(1, Math.ceil(rows.length / 8)),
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
      const scene = this.store.tvScene();
      if (scene && scene !== this.lastReportedScene) {
        this.lastReportedScene = scene;
        this.analytics.capture('tv_scene_shown', { scene });
      }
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
      if (this.fullscreen.isSupported()) {
        try {
          await this.fullscreen.enter();
        } catch (error) {
          this.fullscreenWarning.set(true);
          this.errorReporter.report(this.asError(error));
        }
      } else {
        this.fullscreenWarning.set(true);
      }

      try {
        this.wakeLockWarning.set(!(await this.wakeLock.request()));
      } catch (error) {
        this.wakeLockWarning.set(true);
        this.errorReporter.report(this.asError(error));
      }

      this.started.set(true);
      this.analytics.capture('tv_mode_started', {
        fullscreen: this.fullscreen.isActive(),
        wake_lock: !this.wakeLockWarning(),
      });
    } finally {
      this.starting.set(false);
    }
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
