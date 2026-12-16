import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  type ElementRef,
  inject,
  Injector,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { DialogService } from '../../../core/dialog.service';
import { calculateFinalLiveScore, finalLiveMoment } from '../../../core/final-live-score';
import { setsText } from '../../../domain/tournament-view/final-sets';
import type { Match, Round } from '../../../core/models';
import { ANALYTICS, ERROR_REPORTER } from '../../../core/ports/analytics.port';
import { FULLSCREEN, SCREEN_WAKE_LOCK } from '../../../core/ports/screen-control.port';
import { URL_STATE } from '../../../core/routing/url-state';
import { settleWithin } from '../../../core/settle-within';
import { TvPairing } from '../../../core/tv-pairing';
import type { BracketMatch, BracketSlot } from '../../../domain/tournament-view/bracket';
import { shownScore } from '../../../domain/tournament-view/final-score';
import { usesMixedFinalBracket, usesMixedFinals } from '../../../domain/tournament-view/format';
import { isScored } from '../../../domain/tournament-view/scoring';
import type {
  TvPreviewPair,
  TvRankingColumn,
  TvRankingLayout,
  TvRankingRow,
} from '../../../domain/tournament-view/tv-ranking';
import { initialsOf, shortName } from '../../../domain/tournament-view/tv-names';
import { DEFAULT_TV_CONFIG, tvRounds, type TvScene } from '../../../domain/tournament-view/tv-scene';
import { TvBracketComponent } from './tv-bracket.component';
import { TvFinalBoardComponent } from './tv-final-board.component';
import { TvFinaleComponent } from './tv-finale.component';
import { TvMenuComponent, TV_MENU_TITLE_ID, type TvMenuChoice, type TvMenuData } from './tv-menu/tv-menu.component';
import { TvRankTableComponent } from './tv-rank-table.component';
import { QrCodeComponent } from '../../../shared/qr-code.component';
import { ProjectionController } from '../../tournament/projection/projection-controller';
import { SharedViewStore } from '../data/shared-view.store';
import type {
  TvBracketCell,
  TvBracketColumn,
  TvChampions,
  TvFinalBoard,
  TvHighlightChip,
  TvIntro,
  TvIntroTeam,
  TvPath,
  TvPreviewPairView,
  TvPlayerView,
  TvRankRowView,
  TvRankTableView,
  TvSlotView,
  TvTeamView,
} from './tv-view';

/** How long the start button waits for fullscreen and the wake lock before it shows the display anyway. */
const BROWSER_API_WAIT_MS = 1500;

/** How many ranking rows the single screen lists before it says how many more there are. */
const PANEL_RANKING_ROWS = 10;
/** From this many rows in all, columns drop the avatars and use short names. */
const DENSE_FROM_ROWS = 16;
/** How many of the latest points the final shows as a strip. */
const POINT_STRIP = 8;

/** Two columns, men and women. */
function isGenderSplit(columns: readonly TvRankingColumn[]): boolean {
  return columns.length === 2 && columns[0].heading === 'men' && columns[1].heading === 'women';
}

interface TvMatchView {
  id: string;
  court: number;
  status: 'done' | 'live' | 'next';
  a: TvTeamView;
  b: TvTeamView;
  scoreA: number | null;
  scoreB: number | null;
  tieBreak: string | null;
  changed: boolean;
  kind: Match['finalKind'] | null;
}

interface TvRoundView {
  number: number;
  matches: TvMatchView[];
  done: number;
  live: number;
  resting: string[];
}

@Component({
  selector: 'app-tv-mode',
  imports: [
    NgTemplateOutlet,
    TranslocoDirective,
    QrCodeComponent,
    TvBracketComponent,
    TvFinalBoardComponent,
    TvFinaleComponent,
    TvRankTableComponent,
  ],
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
  private readonly dialogs = inject(DialogService);
  private readonly injector = inject(Injector);
  /** The footer's Menu button; whichever footer is on screen holds the only one. */
  private readonly menuButton = viewChild<ElementRef<HTMLButtonElement>>('menuButton');
  private leaving = false;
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
  protected readonly plan = this.store.tvPlan;
  protected readonly layout = this.store.tvLayout;
  private readonly roundsView = computed(() => {
    const state = this.store.tournament();
    return state ? tvRounds(state) : null;
  });

  /** The round on court, or the last one once every round is played. */
  protected readonly currentRound = computed<TvRoundView | null>(() => {
    const rounds = this.roundsView();
    const round = rounds?.spotlight ?? rounds?.previous[0];
    return round ? this.roundView(round, rounds?.spotlight === round) : null;
  });
  /** The round that just closed: it stays on screen after its last game. */
  protected readonly closedRound = computed<TvRoundView | null>(() => {
    const round = this.roundsView()?.previous[0];
    return round ? this.roundView(round, false) : null;
  });
  /** Up to three highlights for the strip: a win streak, the biggest score of the last round, the biggest climb. */
  protected readonly highlightChips = computed<TvHighlightChip[]>(() => {
    const highlights = this.store.tvHighlights();
    if (!highlights) return [];
    const names = (playerIds: readonly string[]) => playerIds.map((id) => this.playerView(id).short).join(' / ');
    const chips: TvHighlightChip[] = [];
    if (highlights.streak) {
      chips.push({ kind: 'streak', name: names(highlights.streak.playerIds), count: highlights.streak.count });
    }
    const score = highlights.biggestScore;
    if (score) {
      const aWon = score.scoreA > score.scoreB;
      chips.push({
        kind: 'score',
        round: score.round,
        winners: names(aWon ? score.teamA : score.teamB),
        losers: names(aWon ? score.teamB : score.teamA),
        score: `${Math.max(score.scoreA, score.scoreB)}×${Math.min(score.scoreA, score.scoreB)}`,
      });
    }
    if (highlights.climb) {
      chips.push({ kind: 'climb', name: names(highlights.climb.playerIds), places: highlights.climb.places });
    }
    return chips;
  });
  /** The single screen: the round on court (or the last), the one before it, and the rest as score lines. */
  protected readonly panelRounds = computed(() => {
    const rounds = this.roundsView();
    if (!rounds) return null;
    const offset = rounds.spotlight ? 0 : 1;
    const second = rounds.previous[offset];
    return { main: this.currentRound(), second: second ? this.roundView(second, false) : null };
  });
  protected readonly rankingRows = computed(() => {
    const layout = this.store.tvRankingLayout();
    const size = this.pageSize;
    const page = this.store.tvRankingPage();
    const first = layout.columns[0]?.rows ?? [];
    // A list that pages shows 8 rows a time; a layout of columns is always whole.
    const columns = layout.paged
      ? [{ ...layout.columns[0], rows: first.slice(page * size, (page + 1) * size) }]
      : layout.columns;
    return {
      table: this.table(layout.columns.length ? columns : [], layout, false),
      page: page + 1,
      pages: layout.paged ? Math.max(1, Math.ceil(first.length / size)) : 1,
    };
  });
  protected readonly panelRanking = computed(() => {
    const layout = this.store.tvRankingLayout();
    const total = layout.columns.reduce((sum, column) => sum + column.rows.length, 0);
    const byGender = isGenderSplit(layout.columns);
    // Two narrow columns (men, women) share the single screen: the places that go on, plus one.
    const limit = byGender ? (layout.cut ? layout.cut + 1 : PANEL_RANKING_ROWS / 2) : PANEL_RANKING_ROWS;
    const columns = byGender
      ? layout.columns.map((column) => ({ ...column, rows: column.rows.slice(0, limit) }))
      : [
          {
            heading: null,
            rows: this.store.tvRanking().slice(0, layout.cut ? Math.min(layout.cut + 1, limit) : limit),
          },
        ];
    const shown = columns.reduce((sum, column) => sum + column.rows.length, 0);
    return { table: this.table(columns, layout, true), more: total - shown, cut: layout.cut };
  });

  protected readonly championship = computed(
    () => this.store.tournament()?.finals?.matches.find((match) => match.finalKind === 'championship') ?? null,
  );
  protected readonly finalScore = computed(() => {
    const points = this.championship()?.livePoints;
    return points?.length ? calculateFinalLiveScore(points, this.championship()?.bestOf === 3) : null;
  });
  protected readonly finalLive = computed<TvFinalBoard | null>(() => {
    const match = this.championship();
    if (!match) return null;
    const score = this.finalScore();
    const moment = match.livePoints?.length ? finalLiveMoment(match.livePoints, match.bestOf === 3) : null;
    const a = this.teamView(match.teamA, '');
    const b = this.teamView(match.teamB, '');
    const side = (value: 'A' | 'B' | null) => (value === 'A' ? 'a' : value === 'B' ? 'b' : '');
    return {
      a,
      b,
      sets: score?.sets ? `${score.setsA}-${score.setsB} · ${setsText(score.sets)}` : '',
      gamesA: score?.gamesA ?? 0,
      gamesB: score?.gamesB ?? 0,
      pointsA: score?.pointsA ?? '',
      pointsB: score?.pointsB ?? '',
      lastPoints: (match.livePoints ?? []).slice(-POINT_STRIP),
      leading: score ? (score.gamesA > score.gamesB ? 'a' : score.gamesB > score.gamesA ? 'b' : '') : '',
      banner: moment?.banner ?? null,
      bannerNames: moment?.side ? (moment.side === 'A' ? a.short : b.short) : '',
      run: { side: side(moment?.run.side ?? null), count: moment?.run.count ?? 0 },
    };
  });
  /** Who plays the final, for the introduction. Null until both pairs are known. */
  protected readonly intro = computed<TvIntro | null>(() => {
    const state = this.store.tournament();
    const match = this.championship();
    if (!state || !match || ![...match.teamA, ...match.teamB].every(Boolean)) return null;
    const third = state.finals?.matches.find((candidate) => candidate.finalKind === 'third-place');
    const thirdKnown = !!third && [...third.teamA, ...third.teamB].every(Boolean);
    const team = (ids: readonly string[], index: number): TvIntroTeam => {
      const view = this.teamView(ids, '');
      return {
        players: view.players,
        names: view.players.map((player) => player.name).join(' / '),
        path: this.pathOf(ids, index),
      };
    };
    return {
      court: match.court,
      a: team(match.teamA, 0),
      b: team(match.teamB, 1),
      third: thirdKnown
        ? { court: third.court, a: this.teamView(third.teamA, '').short, b: this.teamView(third.teamB, '').short }
        : null,
    };
  });
  /** The champions, once the championship has a winner. */
  protected readonly champions = computed<TvChampions | null>(() => {
    const match = this.championship();
    if (!match) return null;
    const view = this.matchView(match, false);
    const winner = view.a.result === 'win' ? view.a : view.b.result === 'win' ? view.b : null;
    const loser = winner === view.a ? view.b : view.a;
    if (!winner) return null;
    return {
      players: winner.players,
      names: winner.players.map((player) => player.name).join(' / '),
      score: this.gamesText(match),
      against: loser.players.map((player) => player.name).join(' / '),
    };
  });
  /** Every final but the championship, as cards: the other finals next to the live one, and formats with no bracket. */
  protected readonly otherFinals = computed(() =>
    (this.store.tournament()?.finals?.matches ?? [])
      .filter((match) => match.finalKind !== 'championship')
      .map((match) => this.matchView(match, false)),
  );
  protected readonly championshipCard = computed(
    () => this.allFinals().find((match) => match.kind === 'championship') ?? null,
  );
  protected readonly allFinals = computed(() =>
    (this.store.tournament()?.finals?.matches ?? []).map((match) => this.matchView(match, false)),
  );
  /** The bracket by stage; null for the formats whose finals are only a final and a third place. */
  protected readonly bracketView = computed<TvBracketColumn[] | null>(() => {
    const view = this.store.bracket();
    if (!view) return null;
    const stages = ['qf', 'sf', 'final'] as const;
    const cell = (match: BracketMatch): TvBracketCell => ({
      id: match.id,
      kind: match.kind,
      state: match.state,
      slots: match.slots.map((slot) => this.slotView(slot)),
    });
    return view.columns
      .map((matches, index) => ({
        stage: stages[index],
        cells: [...matches, ...(index === 2 && view.thirdPlace ? [view.thirdPlace] : [])].map(cell),
      }))
      .filter((column) => column.cells.length > 0);
  });
  protected readonly podiumRows = computed(() => {
    const finals = this.store.tournament()?.finals;
    const champion = finals?.matches.find((match) => match.finalKind === 'championship');
    const third = finals?.matches.find((match) => match.finalKind === 'third-place');
    return this.store.podium().map((place) => {
      const source = place.place <= 2 ? champion : third;
      const score = source ? this.gamesText(source) : null;
      return {
        place: place.place,
        players: place.playerIds.map((id) => this.playerView(id)),
        names: place.playerIds.map((id) => this.playerView(id).name).join(' / '),
        score: score ? { kind: place.place <= 2 ? ('final' as const) : ('third' as const), text: score } : null,
      };
    });
  });

  /** Which single screen applies: the group stage or the finals; null when the TV rotates or the phase has none. */
  protected readonly panel = computed<'rounds' | 'finals' | null>(() => {
    if (this.layout() !== 'panel') return null;
    switch (this.plan()?.phase) {
      case 'live':
      case 'break':
      case 'groupsDone':
        return 'rounds';
      case 'finals':
      case 'finalLive':
        return 'finals';
      default:
        return null;
    }
  });
  /** What is on screen: a scene, or the single screen. */
  protected readonly view = computed<TvScene | 'panel' | null>(() => (this.panel() ? 'panel' : this.store.tvScene()));
  /** The footer text of a screen that has no countdown. */
  protected readonly stillLabel = computed<'noRotation' | 'panelFooter' | null>(() => {
    if (this.panel()) return 'panelFooter';
    return this.plan()?.scene === 'finalLive' ? 'noRotation' : null;
  });
  /** The footer: the dots, the label and the bar. Null when the screen has no countdown. */
  protected readonly countdown = computed(() => {
    const plan = this.plan();
    if (!plan || this.panel() || plan.length === null || plan.next === null) return null;
    return {
      steps: plan.steps,
      current: plan.steps.indexOf(plan.scene),
      next: plan.next,
      seconds: Math.max(1, Math.ceil(plan.length - plan.elapsed)),
      /** Where the bar ends this second; the stylesheet eases it there. */
      progress: Math.min(1, (plan.elapsed + 1) / plan.length),
      restart: plan.elapsed === 0,
    };
  });

  /** The clock time the podium hands the TV back to the code screen ("18:40"); null when the podium is not on screen. */
  protected readonly returnTime = computed(() => {
    const at = this.view() === 'podium' ? this.store.tvLeaveAt() : null;
    return at === null ? null : new Date(at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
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
      // Two hours after the end the podium has done its job: the TV goes back to the code screen by itself.
      const leaveAt = this.store.tvLeaveAt();
      if (leaveAt !== null && this.store.now() >= leaveAt) untracked(() => void this.leave('finished'));
    });
    effect(() => {
      const scene = this.view();
      if (!scene || scene === this.lastReportedScene) return;
      this.lastReportedScene = scene;
      // These alternate all day on a timer: report each once, not on every turn.
      const rotating =
        scene === 'live' || scene === 'ranking' || scene === 'break' || scene === 'bracket' || scene === 'finalIntro';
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

  protected setLayout(layout: 'rotate' | 'panel'): void {
    this.store.setTvLayout(layout);
  }

  /** The footer's Menu button: the mode and the way out. A real button, so the remote's arrows reach it. */
  protected async openMenu(): Promise<void> {
    this.analytics.capture('tv_menu_opened');
    const choice = await this.dialogs.open<TvMenuChoice, TvMenuData, TvMenuComponent>(TvMenuComponent, {
      data: { layout: this.layout(), version: this.store.versionLabel },
      labelledBy: TV_MENU_TITLE_ID,
      autoFocus: '[aria-pressed="true"]',
    });
    if (choice === 'leave') {
      await this.leave('menu');
    } else if (choice) {
      this.setLayout(choice);
      this.analytics.capture('tv_mode_changed', { layout: choice });
    }
    // A mode change swaps the footer, so the button the dialog would give the focus back to is gone: focus the new one.
    if (choice !== 'leave')
      afterNextRender(() => this.menuButton()?.nativeElement.focus(), { injector: this.injector });
  }

  /**
   * Hands the TV back to the code screen: lets go of the screen, forgets everything this TV kept (the saved
   * tournament and the mode, never the organizer's data) and opens `/tv` with a full page load.
   */
  private async leave(reason: 'menu' | 'finished'): Promise<void> {
    if (this.leaving) return;
    this.leaving = true;
    this.wakeLock.release();
    if (this.fullscreen.isActive()) {
      // A TV browser may never settle this promise: the way out must not wait for it.
      const result = await settleWithin(this.fullscreen.exit(), BROWSER_API_WAIT_MS);
      if (result.status === 'rejected') this.errorReporter.report(this.asError(result.error));
    }
    this.pairing.clearDevice();
    if (this.pairing.savedToken()) this.pairing.forget();
    if (this.pairing.savedToken()) {
      // The saved tournament would reopen on `/tv` and bring this screen back here, over and over: stay put instead.
      this.errorReporter.report('The TV could not forget its saved tournament');
      return;
    }
    this.analytics.capture('tv_left', { reason });
    this.urlState.openAddress(this.urlState.tvEntryUrl());
  }

  private table(columns: TvRankingColumn[], layout: TvRankingLayout, narrow: boolean): TvRankTableView {
    const count = columns.reduce((sum, column) => sum + column.rows.length, 0);
    const pair = (pair: TvPreviewPair): TvPreviewPairView => ({
      names: pair.playerIds.map((id) => this.playerView(id).short).join(' / '),
      pending: pair.pending,
    });
    const preview = layout.preview;
    return {
      columns: columns.map((column) => ({
        heading: column.heading,
        rows: column.rows.map((row) => this.rankRow(row)),
      })),
      dense: columns.length > 1 && (narrow || count >= DENSE_FROM_ROWS),
      cut: layout.cut,
      pairs: this.store.board()?.pairs ?? false,
      byGender: isGenderSplit(columns),
      preview:
        preview && !narrow
          ? {
              final: [pair(preview.final[0]), pair(preview.final[1])],
              thirdPlace: [pair(preview.thirdPlace[0]), pair(preview.thirdPlace[1])],
            }
          : null,
    };
  }

  private playerView(id: string): TvPlayerView {
    const name = this.playerNames().get(id) ?? '';
    return { name, short: shortName(name), initials: initialsOf(name) };
  }

  private teamView(team: readonly string[], result: TvTeamView['result']): TvTeamView {
    const players = team.map((id) => this.playerView(id));
    return { players, short: players.map((player) => player.short).join(' / '), result };
  }

  private matchView(match: Match, inPlay: boolean): TvMatchView {
    const shown = shownScore(match);
    const done = isScored(match);
    const winner =
      done && shown.a !== null && shown.b !== null && shown.a !== shown.b ? (shown.a > shown.b ? 'a' : 'b') : null;
    return {
      id: match.id,
      court: match.court,
      status: done ? 'done' : inPlay || !!match.livePoints?.length ? 'live' : 'next',
      a: this.teamView(match.teamA, winner ? (winner === 'a' ? 'win' : 'lose') : ''),
      b: this.teamView(match.teamB, winner ? (winner === 'b' ? 'win' : 'lose') : ''),
      scoreA: shown.a,
      scoreB: shown.b,
      tieBreak: shown.sets ?? (shown.tieBreakA !== null ? `${shown.tieBreakA}-${shown.tieBreakB}` : null),
      changed: this.store.tvChanged().has(match.id),
      kind: match.finalKind ?? null,
    };
  }

  private roundView(round: Round, inPlay: boolean): TvRoundView {
    const matches = round.matches.map((match) => this.matchView(match, inPlay));
    return {
      number: round.number,
      matches,
      done: matches.filter((match) => match.status === 'done').length,
      live: matches.filter((match) => match.status === 'live').length,
      resting: round.restingPlayerIds.map((id) => this.playerNames().get(id) ?? '').filter(Boolean),
    };
  }

  private rankRow(row: TvRankingRow): TvRankRowView {
    const move = row.tied ? 0 : (this.store.tvRankingMoves()[row.id] ?? 0);
    return {
      ...row,
      avatars: row.playerIds.map((id) => this.playerView(id)),
      balanceText: row.balance > 0 ? `+${row.balance}` : String(row.balance),
      move,
      moveMagnitude: Math.abs(move),
      short: row.playerIds.map((id) => this.playerView(id).short).join(' / '),
    };
  }

  private slotView(slot: BracketSlot): TvSlotView {
    const empty = { short: '', games: null, won: false, feedKey: null, number: 0 };
    switch (slot.kind) {
      case 'pair':
        return {
          ...empty,
          kind: 'pair',
          short: this.teamView(slot.playerIds, '').short,
          games: slot.games,
          won: slot.won,
        };
      case 'feed':
        return {
          ...empty,
          kind: 'feed',
          number: slot.number,
          feedKey: slot.outcome === 'loser' ? 'loserSf' : slot.round === 'qf' ? 'winnerQf' : 'winnerSf',
        };
      default:
        return { ...empty, kind: slot.kind };
    }
  }

  /** The games of a scored match, winner first ("6×4"), or null while it has no score. */
  /** How a pair of the final got there: its places in the mixed direct finals, or the semifinal it won; else nothing. */
  private pathOf(team: readonly string[], index: number): TvPath {
    const state = this.store.tournament();
    if (!state) return null;
    if (usesMixedFinals(state) && !usesMixedFinalBracket(state)) return { kind: 'places', place: index + 1 };
    const key = [...team].sort().join('|');
    const semifinal = state.finals?.matches.find(
      (match) =>
        match.finalKind === 'semifinal' &&
        [match.teamA, match.teamB].some((ids) => [...ids].sort().join('|') === key) &&
        shownScore(match).a !== null,
    );
    const score = semifinal ? this.gamesText(semifinal) : null;
    return score ? { kind: 'semifinal', score } : null;
  }

  private gamesText(match: Match): string | null {
    const shown = shownScore(match);
    return shown.a === null || shown.b === null ? null : `${Math.max(shown.a, shown.b)}×${Math.min(shown.a, shown.b)}`;
  }
}
