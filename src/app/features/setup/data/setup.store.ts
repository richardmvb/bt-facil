import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { CurrentTournament } from '../../../core/current-tournament';
import { TournamentPersistence } from '../../../core/tournament-persistence';
import { Notices } from '../../../core/notices';
import { LocalProfileStore } from '../../../core/local-profile.store';
import type { FinalsPairing, GroupSize, Player, PlayerGender, TournamentMode } from '../../../core/models';
import { OwnedSharedTournament } from '../../../core/owned-shared-tournament';
import { profileAutoJoin } from '../../../core/profile';
import { ANALYTICS } from '../../../core/ports/analytics.port';
import { CLOCK } from '../../../core/ports/clock.port';
import { LOCAL_STORE } from '../../../core/ports/key-value-store.port';
import { RANDOM } from '../../../core/ports/random.port';
import { SavedTournaments } from '../../../core/saved-tournaments';
import { SetupFlow, type SetupFlowKind } from '../../../core/setup-flow';
import { SetupProgress, type SetupStepNumber } from '../../../core/setup-progress';
import type { BatchDraft } from '../../../domain/tournament-setup/batch';
import { estimatedDuration, formatHours, MINUTES_PER_ROUND } from '../../../domain/tournament-setup/duration-estimate';
import { type NameSuggestion, nameSuggestions } from '../../../domain/tournament-setup/name-suggestions';
import {
  addPlayer,
  addPlayers,
  type NewPlayer,
  type PlayerError,
  removePlayer,
  setPlayerGender,
  swapFixedPair,
} from '../../../domain/tournament-setup/players';
import {
  availableCourts,
  availableGamesToWin,
  availableSizes,
  enrollment,
  hasSchedule,
  newTournament,
  requiredRounds,
  reviewKind,
  withCourts,
  withDoublesFormat,
  withEarlyFinals,
  withFinalsPairing,
  withGamesToWin,
  withGroupFormat,
  withGroupSize,
  withHostingMode,
  withMixedFinalFormat,
  withName,
  withQualificationStats,
  withRequiredRounds,
  withSize,
  withTournamentMode,
  withTrimmedName,
} from '../../../domain/tournament-setup/setup-rules';
import {
  selectedTableOption,
  tableOptions,
  tableSizes,
  withTableGames,
  withTableOption,
  withTableSize,
} from '../../../domain/tournament-setup/table-options';
import {
  fixedPairsMode,
  isEarlyFinalsOptionAvailable,
  isGroupTournament,
  isMixedDoubles,
  usesGroupQualification,
} from '../../../domain/tournament-view/format';
import { tourKey, TUTORIAL_KEY } from './setup-tour-steps';

const EMPTY_PLAYER: NewPlayer = { name: '', gender: '', avatar: '' };

/** The three screens of step 1 in the onboarding (docs/onboarding-plan.md), in the order a new device sees them. */
export type OnboardingScreen = 'format' | 'name' | 'variation';
/** How the name was set, for analytics; the name itself is never sent. */
export type NameHow = 'typed' | 'suggested' | 'skipped';

/**
 * The setup wizard's state and actions. Provided by `SetupComponent`, so it lives and dies with the page; what must
 * outlive the page is in root services: the tournament (`CurrentTournament`), the step (`SetupProgress`) and the
 * moderator's shared tournament (`OwnedSharedTournament`). The store only replaces the tournament, never edits it,
 * and saves through `TournamentPersistence.save`. Persistence follows the old wizard: the format choices
 * are kept in memory until "next", the roster and the toggles are saved as they change.
 */
@Injectable()
export class SetupStore {
  private readonly tournament = inject(CurrentTournament);
  private readonly persistence = inject(TournamentPersistence);
  private readonly notices = inject(Notices);
  private readonly owned = inject(OwnedSharedTournament);
  private readonly progress = inject(SetupProgress);
  private readonly profile = inject(LocalProfileStore);
  private readonly analytics = inject(ANALYTICS);
  private readonly random = inject(RANDOM);
  private readonly clock = inject(CLOCK);
  private readonly local = inject(LOCAL_STORE);
  private readonly transloco = inject(TranslocoService);
  private readonly savedTournaments = inject(SavedTournaments);
  private readonly setupFlow = inject(SetupFlow);

  readonly state = this.tournament.state;
  readonly step = this.progress.step;
  readonly savedCount = computed(() => this.savedTournaments.entries().length);

  readonly isShared = computed(() => this.state().hostingMode === 'shared');
  readonly isGroup = computed(() => isGroupTournament(this.state()));
  readonly isMixed = computed(() => isMixedDoubles(this.state()));
  readonly fixedPairs = computed(() => fixedPairsMode(this.state()));
  /** The 20-player format: its group size and finals pairing are choices of the setup. */
  readonly groupQualification = computed(() => usesGroupQualification(this.state()));
  readonly hasSchedule = computed(() => hasSchedule(this.state()));
  readonly earlyFinalsAvailable = computed(() => isEarlyFinalsOptionAvailable(this.state()));
  readonly sizes = computed(() => availableSizes(this.state()));
  readonly courts = computed(() => [...availableCourts(this.state())].sort((a, b) => a - b));
  readonly gamesToWin = computed(() => availableGamesToWin(this.state()));
  readonly rounds = computed(() => requiredRounds(this.state()));
  /** The time the short Super 12 and the Super 16 take, as the words of the summary note; null for every other format. */
  readonly estimate = computed(() => {
    const duration = estimatedDuration(this.state());
    if (!duration) return null;
    return {
      min: formatHours(duration.minMinutes),
      max: formatHours(duration.maxMinutes),
      from: MINUTES_PER_ROUND.min,
      to: MINUTES_PER_ROUND.max,
    };
  });
  /** SUPER or GRUPOS: what the format screen chose, and the only format the variation screen shows. */
  readonly chosenMode = computed<TournamentMode>(() => this.state().tournamentMode ?? 'super');
  /** Which of the three onboarding screens step 1 shows; a new store (the page created again) starts on the format. */
  readonly onboardingScreen = signal<OnboardingScreen>('format');
  /** True once the person moved between screens, so only then does the new screen's heading take focus. */
  readonly screenMoved = signal(false);
  private readonly nameSource = signal<'typed' | 'suggested' | null>(null);
  /** Which first screen this device shows (docs/start-screen-ab-plan.md); the link on either screen switches it. */
  readonly flow = signal<SetupFlowKind>(this.setupFlow.flow());
  /** The deploy has the cards screen, so both screens show the link to the other. */
  readonly flowSwitchable = this.setupFlow.available;
  /** The cards screen: the sizes some table has, the tables of the chosen size, and the one the tournament is on. */
  readonly tableSizes = computed(() => tableSizes(this.state(), this.chosenMode()));
  readonly tableOptions = computed(() =>
    tableOptions(this.state()).filter((option) => option.mode === this.chosenMode()),
  );
  readonly selectedTable = computed(() => selectedTableOption(this.state(), this.tableOptions()));
  readonly enrollment = computed(() => enrollment(this.state()));
  readonly review = computed(() => reviewKind(this.state()));
  readonly full = computed(() => this.state().players.length >= this.state().size);
  readonly complete = computed(() => this.state().players.length === this.state().size);
  readonly sharedConfigured = this.owned.configured;

  /** Does the moderator of this shared tournament still take participants (registration open)? */
  readonly canManageParticipants = computed(
    () =>
      this.isShared() &&
      this.owned.moderator() &&
      (this.state().sharedStatus === 'registration' || this.state().sharedStatus === 'ready'),
  );
  readonly isModerator = this.owned.moderator;
  readonly snapshot = this.owned.snapshot;
  readonly inviteUrl = this.owned.inviteUrl;
  readonly sharedLoading = this.owned.loading;
  readonly sharedError = this.owned.error;
  readonly sharedNotice = this.owned.notice;
  readonly canStart = computed(
    () => !this.isShared() || (this.owned.moderator() && this.state().sharedStatus === 'ready'),
  );

  private readonly newPlayerDraft = signal<NewPlayer>({ ...EMPTY_PLAYER });
  private readonly manualDraft = signal<NewPlayer>({ ...EMPTY_PLAYER });
  private readonly moderatorDraft = signal<NewPlayer>({ ...EMPTY_PLAYER });
  private readonly playerFailure = signal<PlayerError | null>(null);
  private readonly tutorial = signal(this.readTutorialEnabled());

  readonly newPlayer = this.newPlayerDraft.asReadonly();
  readonly manualParticipant = this.manualDraft.asReadonly();
  readonly moderator = this.moderatorDraft.asReadonly();
  readonly playerError = this.playerFailure.asReadonly();
  readonly tutorialEnabled = this.tutorial.asReadonly();

  constructor() {
    // Each onboarding screen that comes on screen is counted, which gives the drop-off inside step 1.
    effect(() => {
      const screen = this.onboardingScreen();
      if (this.flow() !== 'cards' || this.step() !== 1) return;
      untracked(() =>
        this.analytics.capture('tournament_setup_onboarding_viewed', { screen, ...this.setupFlow.properties() }),
      );
    });
    // A saved profile fills the moderator fields of the setup (it never overrides what was typed).
    effect(() => {
      const { name, gender, photoDataUrl } = this.profile.profile();
      untracked(() =>
        this.moderatorDraft.update((draft) => ({
          name: draft.name.trim() ? draft.name : name,
          gender: draft.gender || gender || '',
          avatar: draft.avatar || photoDataUrl || '',
        })),
      );
    });
  }

  // ---- Step 1: the format --------------------------------------------------------------------------------------

  setName(name: string): void {
    this.tournament.update((state) => withName(state, name));
  }

  setHostingMode(mode: 'local' | 'shared'): void {
    if (this.hasSchedule() || (mode === 'shared' && !this.owned.configured)) return;
    this.tournament.update((state) => withHostingMode(state, mode));
    this.owned.clearMessages();
    this.persistence.save();
  }

  setQualificationStats(enabled: boolean): void {
    if (this.hasSchedule()) return;
    this.tournament.update((state) => withQualificationStats(state, enabled));
    this.persistence.save();
  }

  setDoublesFormat(format: 'open' | 'mixed'): void {
    if (this.hasSchedule()) return;
    const cards = this.flow() === 'cards';
    this.tournament.update((state) => {
      const next = withDoublesFormat(state, format);
      return cards ? withTableGames(state, next) : next;
    });
    this.persistence.save();
  }

  // ---- Step 1, the onboarding: format, name, variation ---------------------------------------------------------

  /**
   * A big card of the format screen, or "Escolher" on its help sheet (`from`). The same mode keeps what was chosen
   * before; another one goes through the setup rules.
   */
  chooseFormat(mode: TournamentMode, from: 'card' | 'help' = 'card'): void {
    if (this.hasSchedule()) return;
    if (this.chosenMode() !== mode) {
      this.tournament.update((state) => withTableGames(state, withTournamentMode(state, mode)));
    }
    // The name of a tournament nobody named yet ("Super de sábado") would be wrong for the other format: start empty.
    if (!this.nameSource() && this.state().name === newTournament('').name) this.setName('');
    this.analytics.capture('tournament_setup_format_chosen', {
      tournament_mode: mode,
      from,
      ...this.setupFlow.properties(),
    });
    this.moveTo('name');
  }

  /** "Como funciona" on a big card: the sheet for this format is opening. */
  formatHelpOpened(mode: TournamentMode): void {
    this.analytics.capture('setup_format_help_opened', { tournament_mode: mode, ...this.setupFlow.properties() });
  }

  /** The back button of the name and variation screens: one screen back, nothing is lost. */
  backOnboarding(): void {
    this.moveTo(this.onboardingScreen() === 'variation' ? 'name' : 'format');
  }

  /** What the person types in the name field. */
  typeName(name: string): void {
    this.nameSource.set('typed');
    this.setName(name);
  }

  /** A chip of the name screen fills the field. */
  suggestName(suggestion: NameSuggestion): void {
    this.nameSource.set('suggested');
    this.setName(this.suggestionLabel(suggestion));
  }

  /** "Continuar": an empty name is the same as "Pular". */
  continueName(): void {
    if (!this.state().name.trim()) {
      this.skipName();
      return;
    }
    this.nameSet(this.nameSource() ?? 'typed');
  }

  /** "Pular": the name becomes the format and the date. */
  skipName(): void {
    this.setName(this.suggestionLabel(this.nameSuggestions()[1]));
    this.nameSet('skipped');
  }

  /** The two names offered for the chosen format and today, as data (the screen shows `suggestionLabel`). */
  readonly nameSuggestions = computed(() => nameSuggestions(this.chosenMode(), this.clock.date()));

  /**
   * "Super de quinta", "Super 17/12": the text of a suggestion. The weekday key is built from the number, so the seven
   * keys are declared for the keys manager (a comment marker each):
   * t(setup.onboarding.weekday.0)
   * t(setup.onboarding.weekday.1)
   * t(setup.onboarding.weekday.2)
   * t(setup.onboarding.weekday.3)
   * t(setup.onboarding.weekday.4)
   * t(setup.onboarding.weekday.5)
   * t(setup.onboarding.weekday.6)
   */
  suggestionLabel(suggestion: NameSuggestion): string {
    const format = this.formatWord(suggestion.mode);
    if (suggestion.kind === 'date')
      return this.transloco.translate(
        'onboarding.name.date',
        { format, day: suggestion.day, month: suggestion.month },
        'setup/pt-BR',
      );
    const weekday = this.transloco.translate(`onboarding.weekday.${suggestion.weekday}`, {}, 'setup/pt-BR');
    return this.transloco.translate('onboarding.name.weekday', { format, weekday }, 'setup/pt-BR');
  }

  /** "Super" or "Grupos": the format as a word, for names and the back button. */
  formatWord(mode: TournamentMode): string {
    return mode === 'groups'
      ? this.transloco.translate('onboarding.word.groups', {}, 'setup/pt-BR')
      : this.transloco.translate('onboarding.word.super', {}, 'setup/pt-BR');
  }

  private nameSet(how: NameHow): void {
    this.analytics.capture('tournament_setup_name_set', { how, ...this.setupFlow.properties() });
    this.moveTo('variation');
  }

  private moveTo(screen: OnboardingScreen): void {
    this.screenMoved.set(true);
    this.onboardingScreen.set(screen);
  }

  switchFlow(flow: SetupFlowKind): void {
    this.setupFlow.switchTo(flow);
    this.flow.set(this.setupFlow.flow());
  }

  setTableSize(size: number): void {
    this.tournament.update((state) => withTableGames(state, withTableSize(state, size, this.chosenMode())));
  }

  chooseTable(id: string): void {
    const option = this.tableOptions().find((candidate) => candidate.id === id);
    if (option) this.tournament.update((state) => withTableGames(state, withTableOption(state, option)));
  }

  setTournamentMode(mode: 'super' | 'groups'): void {
    this.tournament.update((state) => withTournamentMode(state, mode));
  }

  setGroupFormat(format: 'rotating' | 'fixed'): void {
    this.tournament.update((state) => withGroupFormat(state, format));
  }

  setSize(size: number): void {
    this.tournament.update((state) => withSize(state, size));
  }

  setGroupSize(groupSize: GroupSize): void {
    this.tournament.update((state) => withGroupSize(state, groupSize));
  }

  setFinalsPairing(pairing: FinalsPairing): void {
    this.tournament.update((state) => withFinalsPairing(state, pairing));
  }

  setCourts(courts: number): void {
    this.tournament.update((state) => withCourts(state, courts));
  }

  setGamesToWin(games: number): void {
    this.tournament.update((state) => withGamesToWin(state, games));
  }

  setEarlyFinals(enabled: boolean): void {
    if (this.hasSchedule() || !this.earlyFinalsAvailable()) return;
    this.tournament.update((state) => withEarlyFinals(state, enabled));
    this.persistence.save();
  }

  setMixedFinalFormat(format: 'knockout' | 'direct'): void {
    if (this.hasSchedule() || !this.earlyFinalsAvailable()) return;
    this.tournament.update((state) => withMixedFinalFormat(state, format));
    this.persistence.save();
  }

  setModerator(patch: Partial<NewPlayer>): void {
    this.moderatorDraft.update((draft) => ({ ...draft, ...patch }));
  }

  // ---- Moving between steps ------------------------------------------------------------------------------------

  /** Completed steps can be revisited, except in shared mode (the server tournament already exists). */
  canGoTo(step: SetupStepNumber): boolean {
    return step < this.step() && !this.isShared() && !this.hasSchedule();
  }

  goTo(step: SetupStepNumber): void {
    if (!this.canGoTo(step)) return;
    this.progress.revisit(step);
    if (step === 1) this.moveTo('variation');
    this.notices.clear();
  }

  previous(): void {
    const step = this.step();
    if (step > 1) this.progress.set((step - 1) as SetupStepNumber);
    // Everything of step 1 is already chosen, so coming back shows the variation screen.
    if (step === 2) this.moveTo('variation');
    this.notices.clear();
  }

  /** Leaves the current step. Returns true when the step changed (the page may then offer the tour). */
  async next(): Promise<boolean> {
    if (this.step() === 1) {
      if (this.isShared()) {
        await this.createShared();
        return false;
      }
      this.tournament.update((state) => withRequiredRounds(withTrimmedName(state)));
      this.autoJoinProfile();
      this.persistence.save();
      this.progress.completed(1);
      this.progress.show(2);
      return true;
    }
    if (!this.complete()) {
      this.notices.show(
        this.transloco.translate('notices.exactPlayers', { size: this.state().size }, 'setup/pt-BR'),
        'error',
      );
      return false;
    }
    this.progress.completed(2);
    this.progress.show(3);
    this.notices.clear();
    return true;
  }

  // ---- Step 2: the players -------------------------------------------------------------------------------------

  setNewPlayer(patch: Partial<NewPlayer>): void {
    this.newPlayerDraft.update((draft) => ({ ...draft, ...patch }));
    if ('name' in patch) this.playerFailure.set(null);
  }

  /** Adds the athlete typed in the form. Returns true when added (the form is then cleared). */
  addPlayer(): boolean {
    const result = addPlayer(this.state(), this.newPlayerDraft(), this.random.uuid());
    if ('error' in result) {
      if (result.error !== 'empty') this.playerFailure.set(result.error);
      return false;
    }
    this.tournament.set(result.state);
    this.newPlayerDraft.set({ ...EMPTY_PLAYER });
    this.playerFailure.set(null);
    this.persistence.save();
    const state = this.state();
    this.analytics.capture('player_added', {
      tournament_mode: state.tournamentMode,
      doubles_format: state.doublesFormat ?? 'open',
      tournament_size: state.size,
      participant_count: state.players.length,
    });
    return true;
  }

  /** Adds the athletes of the batch dialog. */
  addBatch(drafts: readonly BatchDraft[]): void {
    const ids = drafts.map(() => this.random.uuid());
    this.tournament.update((state) => addPlayers(state, drafts, ids));
    this.persistence.save(this.transloco.translate('notices.batchAdded', {}, 'setup/pt-BR'));
  }

  removePlayer(id: string): void {
    const result = removePlayer(this.state(), id);
    if ('error' in result) {
      if (result.error === 'shared')
        this.notices.show(this.transloco.translate('notices.sharedNoRemove', {}, 'setup/pt-BR'), 'error');
      return;
    }
    this.tournament.set(result.state);
    this.persistence.save();
  }

  setPlayerGender(playerId: string, gender: PlayerGender | ''): void {
    const next = setPlayerGender(this.state(), playerId, gender);
    if (next === this.state()) return;
    this.tournament.set(next);
    this.persistence.save();
  }

  /** The athletes that can fill a seat of pair `pairIndex` in the fixed-pairs list. */
  fixedPairOptions(pairIndex: number): readonly Player[] {
    return this.state().fixedPairs?.[pairIndex] ? this.state().players : [];
  }

  swapFixedPair(pairIndex: number, side: 0 | 1, playerId: string): void {
    const result = swapFixedPair(this.state(), pairIndex, side, playerId);
    if ('error' in result) {
      this.notices.show(this.transloco.translate('notices.mixedPair', {}, 'setup/pt-BR'), 'error');
      return;
    }
    if (result.state === this.state()) return;
    this.tournament.set(result.state);
    this.persistence.save();
  }

  // ---- Step 2: the shared tournament ---------------------------------------------------------------------------

  setManualParticipant(patch: Partial<NewPlayer>): void {
    this.manualDraft.update((draft) => ({ ...draft, ...patch }));
  }

  async addManualParticipant(): Promise<void> {
    const draft = this.manualDraft();
    if (!draft.name.trim() || !this.canManageParticipants() || !this.state().sharedTournamentId) return;
    if (this.isMixed() && !draft.gender) {
      this.owned.fail({ key: 'categoryRequired' });
      return;
    }
    if (await this.owned.addParticipant(draft)) this.manualDraft.set({ ...EMPTY_PLAYER });
  }

  async removeManualParticipant(playerId: string): Promise<void> {
    if (!this.canManageParticipants() || !this.state().sharedTournamentId) return;
    await this.owned.removeParticipant(playerId);
  }

  copyInvite(): Promise<void> {
    return this.owned.copyInvite();
  }

  async renewInvite(): Promise<void> {
    await this.owned.renewInvite();
  }

  private async createShared(): Promise<boolean> {
    const state = this.state();
    const moderator = this.moderatorDraft();
    const reject = (key: 'sharedNotConfigured' | 'moderatorName' | 'moderatorCategory' | 'shareFresh'): false => {
      this.notices.show(this.rejection(key), 'error');
      return false;
    };
    if (!this.owned.configured) return reject('sharedNotConfigured');
    if (!moderator.name.trim()) return reject('moderatorName');
    if (this.isMixed() && !moderator.gender) return reject('moderatorCategory');
    if (state.players.length || state.rounds.length) return reject('shareFresh');
    this.tournament.update((current) => ({ ...withRequiredRounds(withTrimmedName(current)), hostingMode: 'shared' }));
    const created = await this.owned.create(this.state(), moderator, () => {
      this.progress.completed(1);
      this.progress.show(2);
    });
    if (created) this.persistence.save();
    return created;
  }

  private rejection(key: 'sharedNotConfigured' | 'moderatorName' | 'moderatorCategory' | 'shareFresh'): string {
    switch (key) {
      case 'sharedNotConfigured':
        return this.transloco.translate('notices.sharedNotConfigured', {}, 'setup/pt-BR');
      case 'moderatorName':
        return this.transloco.translate('notices.moderatorName', {}, 'setup/pt-BR');
      case 'moderatorCategory':
        return this.transloco.translate('notices.moderatorCategory', {}, 'setup/pt-BR');
      case 'shareFresh':
        return this.transloco.translate('notices.shareFresh', {}, 'setup/pt-BR');
    }
  }

  // ---- The tour ------------------------------------------------------------------------------------------------

  private readTutorialEnabled(): boolean {
    try {
      return this.local.getItem(TUTORIAL_KEY) !== 'off';
    } catch {
      return true;
    }
  }

  /** Should the tour start by itself on this step: it is on, and this step's tour was not finished before. */
  shouldAutoStartTour(step: SetupStepNumber): boolean {
    try {
      return this.local.getItem(TUTORIAL_KEY) !== 'off' && !this.local.getItem(tourKey(step));
    } catch {
      return false;
    }
  }

  tourStarted(step: SetupStepNumber): void {
    this.analytics.capture('tutorial_started', { step });
  }

  tourFinished(step: SetupStepNumber): void {
    this.remember(tourKey(step), 'done');
    this.analytics.capture('tutorial_finished', { step });
  }

  /** "Desligar dicas" from the tour popover. */
  tourSwitchedOff(step: SetupStepNumber): void {
    this.tutorial.set(false);
    this.remember(TUTORIAL_KEY, 'off');
    this.analytics.capture('tutorial_disabled', { step });
  }

  toggleTutorial(): void {
    const enabled = !this.tutorial();
    this.tutorial.set(enabled);
    try {
      if (enabled) ([1, 2, 3] as const).forEach((step) => this.local.removeItem(tourKey(step)));
      else this.local.setItem(TUTORIAL_KEY, 'off');
    } catch {
      /* sem persistência */
    }
    this.analytics.capture(enabled ? 'tutorial_enabled' : 'tutorial_disabled');
  }

  private remember(key: string, value: string): void {
    try {
      this.local.setItem(key, value);
    } catch {
      /* sem persistência */
    }
  }

  // ---- Auto-join -----------------------------------------------------------------------------------------------

  /** Adds the device owner as a player of a fresh local tournament, unless they chose to only manage. */
  private autoJoinProfile(): void {
    const state = this.state();
    if (this.isShared() || this.hasSchedule() || state.players.length) return;
    const result = profileAutoJoin(this.profile.profile(), state.players, state.size, this.isMixed());
    if ('player' in result) {
      const { name, gender, photoDataUrl } = result.player;
      const added = addPlayer(state, { name, gender: gender ?? '', avatar: photoDataUrl ?? '' }, this.random.uuid());
      if ('state' in added) this.tournament.set(added.state);
      this.analytics.capture('profile_auto_joined', {
        tournament_mode: state.tournamentMode,
        doubles_format: state.doublesFormat ?? 'open',
      });
    } else if (result.skipped === 'needs-gender') {
      this.notices.show(this.transloco.translate('notices.autoJoinNeedsGender', {}, 'setup/pt-BR'));
    }
  }
}
