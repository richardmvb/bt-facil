import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import setupPtBr from '../../../../../public/i18n/setup/pt-BR.json';
import { CurrentTournament } from '../../../core/current-tournament';
import { OwnedSharedTournament } from '../../../core/owned-shared-tournament';
import { PROFILE_KEY } from '../../../core/profile';
import { SetupProgress } from '../../../core/setup-progress';
import { namedPlayers, tournamentState } from '../../../testing/tournament-state';
import { translocoTesting } from '../../../testing/transloco-testing';
import { setupFakes } from '../setup.fakes';
import { SetupStore } from './setup.store';

function setup(options: { configured?: boolean; profile?: object; cards?: boolean } = {}) {
  const fakes = setupFakes({ configured: options.configured, cards: options.cards });
  if (options.profile) fakes.local.setItem(PROFILE_KEY, JSON.stringify(options.profile));
  TestBed.configureTestingModule({
    imports: [translocoTesting({ 'setup/pt-BR': setupPtBr })],
    providers: [...fakes.providers, SetupStore],
  });
  const store = TestBed.inject(SetupStore);
  const tournament = TestBed.inject(CurrentTournament);
  const progress = TestBed.inject(SetupProgress);
  const owned = TestBed.inject(OwnedSharedTournament);
  const hooks = fakes.hooks;
  /** What analytics heard, without the one-time `setup_flow_assigned` that the first read of the flow sends. */
  const events = () =>
    fakes.analytics.calls
      .map((call) => (call.kind === 'capture' ? call.event : call.kind))
      .filter((event) => event !== 'setup_flow_assigned');
  return { ...fakes, store, tournament, progress, owned, hooks, events };
}

const fill = (store: SetupStore, names: string[]) => {
  for (const name of names) {
    store.setNewPlayer({ name });
    store.addPlayer();
  }
};
const EIGHT = ['Ana', 'Bia', 'Caio', 'Duda', 'Edu', 'Fabi', 'Gui', 'Hana'];

beforeEach(() => TestBed.resetTestingModule());

describe('SetupStore: the format', () => {
  it('keeps size, mode and games in memory until the step is left, and saves the toggles at once', () => {
    const { store, tournament, hooks } = setup();
    store.setSize(12);
    store.setTournamentMode('groups');
    store.setGamesToWin(5);
    store.setName('Sábado');
    expect(tournament.state()).toMatchObject({ size: 12, tournamentMode: 'groups', gamesToWin: 5, name: 'Sábado' });
    expect(hooks.save).not.toHaveBeenCalled();
    store.setDoublesFormat('mixed');
    expect(hooks.save).toHaveBeenCalledTimes(1);
    expect(store.isMixed()).toBe(true);
    expect(store.courts()).toEqual([3]);
  });

  it('offers the group size and the finals pairing only for the 20-player rotating groups', () => {
    const { store, tournament } = setup();
    store.setGroupSize(5);
    expect(tournament.state().groupSize).toBeUndefined();
    store.setTournamentMode('groups');
    store.setSize(20);
    expect(store.groupQualification()).toBe(true);
    store.setGroupSize(5);
    store.setFinalsPairing('seededDraw');
    expect(tournament.state()).toMatchObject({ groupSize: 5, finalsPairing: 'seededDraw', courts: 4 });
    expect(store.review()).toBe('groupsQualification');
    store.setSize(12);
    expect(store.groupQualification()).toBe(false);
  });

  it('offers early finals only for the Super 24 mixed on 3 courts', () => {
    const { store, tournament, hooks } = setup();
    store.setEarlyFinals(true);
    expect(tournament.state().earlyFinalsEnabled).toBeUndefined();
    store.setDoublesFormat('mixed');
    store.setSize(24);
    store.setCourts(3);
    hooks.save.mockClear();
    expect(store.earlyFinalsAvailable()).toBe(true);
    store.setEarlyFinals(true);
    store.setMixedFinalFormat('direct');
    expect(tournament.state()).toMatchObject({ earlyFinalsEnabled: true, mixedFinalFormat: 'direct' });
    expect(hooks.save).toHaveBeenCalledTimes(2);
  });

  it('gives the mixed Super 12 the short table, with its courts and rounds', () => {
    const { store, tournament } = setup();
    store.setDoublesFormat('mixed');
    store.setSize(12);
    expect(tournament.state()).toMatchObject({ mixedRotation: 'single', courts: 3 });
    expect(store.rounds()).toBe(6);
    expect(store.courts()).toEqual([2, 3]);
    store.setCourts(2);
    expect(tournament.state()).toMatchObject({ mixedRotation: 'single', courts: 2 });
    expect(store.rounds()).toBe(9);
    store.setSize(24);
    expect(tournament.state().mixedRotation).toBeUndefined();
    store.setSize(12);
    expect(tournament.state()).toMatchObject({ mixedRotation: 'single', courts: 3 });
    expect(store.rounds()).toBe(6);
  });

  it('has a time estimate only for the single rotations, and it follows the courts', () => {
    const { store } = setup();
    expect(store.estimate()).toBeNull();
    store.setDoublesFormat('mixed');
    store.setSize(12);
    expect(store.estimate()).toEqual({ min: '2h20', max: '3h30', from: 20, to: 30 });
    store.setCourts(2);
    expect(store.estimate()).toEqual({ min: '3h20', max: '5h', from: 20, to: 30 });
    store.setSize(16);
    expect(store.estimate()).toEqual({ min: '5h40', max: '8h30', from: 20, to: 30 });
    store.setSize(24);
    expect(store.estimate()).toBeNull();
  });

  it('the hosting choice needs a backend', () => {
    const { store, tournament, hooks } = setup({ configured: false });
    store.setHostingMode('shared');
    expect(tournament.state().hostingMode).toBe('local');
    expect(hooks.save).not.toHaveBeenCalled();
  });

  it('choosing shared resets the shared messages, turns the projection on and saves', () => {
    const { store, tournament, hooks, owned } = setup();
    owned.fail({ key: 'full' });
    store.setHostingMode('shared');
    expect(tournament.state()).toMatchObject({ hostingMode: 'shared', qualificationStats: true });
    expect(owned.error()).toBeNull();
    expect(hooks.save).toHaveBeenCalledOnce();
  });

  it('locks every choice once the schedule exists', () => {
    const { store, tournament, hooks } = setup();
    tournament.set(tournamentState({ rounds: [{ number: 1, matches: [], restingPlayerIds: [] }] }));
    store.setDoublesFormat('mixed');
    store.setHostingMode('shared');
    store.setQualificationStats(true);
    expect(tournament.state().doublesFormat).toBeUndefined();
    expect(hooks.save).not.toHaveBeenCalled();
    expect(store.canGoTo(1)).toBe(false);
  });
});

describe('SetupStore: moving between steps', () => {
  it('step 1 trims the name, saves, goes to step 2 and tells analytics', async () => {
    const { store, tournament, progress, hooks, events } = setup();
    store.setName('  Sábado  ');
    expect(await store.next()).toBe(true);
    expect(tournament.state().name).toBe('Sábado');
    expect(hooks.save).toHaveBeenCalledOnce();
    expect(progress.step()).toBe(2);
    expect(events()).toEqual(['tournament_setup_step_completed', 'tournament_setup_step_viewed']);
  });

  it('a blank name becomes a default one', async () => {
    const { store, tournament } = setup();
    store.setName('   ');
    await store.next();
    expect(tournament.state().name).toBe('Meu torneio');
  });

  it('adds the device owner as the first player when the profile says so', async () => {
    const { store, tournament, events } = setup({ profile: { name: 'Ana Souza', autoJoin: true } });
    await store.next();
    expect(tournament.state().players.map((player) => player.name)).toEqual(['Ana Souza']);
    expect(events()).toContain('profile_auto_joined');
  });

  it('does not add the owner who chose only to manage, or in a mixed tournament without a category (and says why)', async () => {
    const off = setup({ profile: { name: 'Ana', autoJoin: false } });
    await off.store.next();
    expect(off.tournament.state().players).toEqual([]);
    TestBed.resetTestingModule();
    const mixed = setup({ profile: { name: 'Ana', autoJoin: true } });
    mixed.store.setDoublesFormat('mixed');
    await mixed.store.next();
    expect(mixed.tournament.state().players).toEqual([]);
    expect(mixed.hooks.notify).toHaveBeenCalledWith(
      'Defina sua categoria no perfil para entrar automaticamente em torneios mistos.',
      'success',
    );
  });

  it('step 2 needs the whole roster, then goes to step 3 and clears the notice', async () => {
    const { store, progress, hooks, tournament } = setup();
    await store.next();
    expect(await store.next()).toBe(false);
    expect(hooks.notify).toHaveBeenCalledWith('Cadastre exatamente 8 jogadores para continuar.', 'error');
    fill(store, EIGHT);
    expect(tournament.state().players).toHaveLength(8);
    expect(await store.next()).toBe(true);
    expect(progress.step()).toBe(3);
    expect(hooks.clearNotice).toHaveBeenCalled();
  });

  it('a completed step can be revisited (and says so), "← Voltar" goes back silently', async () => {
    const { store, progress, events } = setup();
    await store.next();
    fill(store, EIGHT);
    await store.next();
    store.goTo(1);
    expect(progress.step()).toBe(1);
    expect(events()).toContain('tournament_setup_step_back');
    await store.next();
    store.previous();
    expect(progress.step()).toBe(1);
    store.goTo(2);
    expect(progress.step()).toBe(1);
  });
});

describe('SetupStore: the players', () => {
  it('adds a player, clears the form, saves and tells analytics', () => {
    const { store, tournament, hooks, events } = setup();
    store.setNewPlayer({ name: ' Ana ' });
    expect(store.addPlayer()).toBe(true);
    expect(tournament.state().players.map((player) => player.name)).toEqual(['Ana']);
    expect(store.newPlayer()).toEqual({ name: '', gender: '', avatar: '' });
    expect(hooks.save).toHaveBeenCalledOnce();
    expect(events()).toEqual(['player_added']);
  });

  it('shows why a player was not added, and clears the message when the name changes', () => {
    const { store } = setup();
    store.setNewPlayer({ name: 'Ana' });
    store.addPlayer();
    store.setNewPlayer({ name: 'ana' });
    expect(store.addPlayer()).toBe(false);
    expect(store.playerError()).toBe('duplicate');
    store.setNewPlayer({ name: 'Bia' });
    expect(store.playerError()).toBeNull();
  });

  it('ignores an empty name without a message', () => {
    const { store } = setup();
    expect(store.addPlayer()).toBe(false);
    expect(store.playerError()).toBeNull();
  });

  it('adds a batch with one notice, removes a player, and changes a category in mixed doubles', () => {
    const { store, tournament, hooks } = setup();
    store.addBatch([
      { name: 'Ana', gender: '' },
      { name: 'Bia', gender: '' },
    ]);
    expect(hooks.save).toHaveBeenCalledWith('Participantes adicionados em lote.');
    const [ana] = tournament.state().players;
    store.removePlayer(ana.id);
    expect(tournament.state().players.map((player) => player.name)).toEqual(['Bia']);
    store.setDoublesFormat('mixed');
    store.setPlayerGender(tournament.state().players[0].id, 'female');
    expect(tournament.state().players[0].gender).toBe('female');
  });

  it('swaps the fixed pairs', () => {
    const { store, tournament } = setup();
    store.setTournamentMode('groups');
    store.setGroupFormat('fixed');
    store.addBatch(EIGHT.map((name) => ({ name, gender: '' as const })));
    const ids = tournament.state().players.map((player) => player.id);
    store.swapFixedPair(0, 0, ids[2]);
    expect(tournament.state().fixedPairs?.[0]).toEqual([ids[2], ids[1]]);
    expect(tournament.state().fixedPairs?.[1]).toEqual([ids[0], ids[3]]);
  });

  it('refuses a fixed pair of the same category in mixed doubles', () => {
    const { store, tournament, hooks } = setup();
    store.setTournamentMode('groups');
    store.setGroupFormat('fixed');
    store.setDoublesFormat('mixed');
    store.addBatch(EIGHT.map((name, index) => ({ name, gender: index < 4 ? ('male' as const) : ('female' as const) })));
    const { players, fixedPairs } = tournament.state();
    expect(fixedPairs?.[0]).toEqual([players[0].id, players[4].id]);
    hooks.notify.mockClear();
    store.swapFixedPair(0, 1, players[1].id);
    expect(hooks.notify).toHaveBeenCalledWith('Cada dupla precisa ter um atleta masculino e um feminino.', 'error');
    expect(tournament.state().fixedPairs).toEqual(fixedPairs);
    store.swapFixedPair(0, 0, players[1].id);
    expect(tournament.state().fixedPairs?.[0]).toEqual([players[1].id, players[4].id]);
  });

  it('cannot remove a participant of a shared tournament', () => {
    const { store, tournament, hooks } = setup();
    tournament.set(tournamentState({ hostingMode: 'shared', players: namedPlayers(2) }));
    store.removePlayer('p1');
    expect(hooks.notify).toHaveBeenCalledWith(
      'Não é possível remover participantes do torneio compartilhado.',
      'error',
    );
    expect(tournament.state().players).toHaveLength(2);
  });
});

describe('SetupStore: the shared tournament', () => {
  it('needs a backend, a name, a category in mixed doubles and an empty roster', async () => {
    const off = setup({ configured: false });
    off.tournament.update((state) => ({ ...state, hostingMode: 'shared' }));
    expect(await off.store.next()).toBe(false);
    expect(off.hooks.notify).toHaveBeenLastCalledWith(
      'O modo compartilhado ainda não está configurado neste deploy.',
      'error',
    );
    TestBed.resetTestingModule();
    const { store, tournament, hooks } = setup();
    store.setHostingMode('shared');
    await store.next();
    expect(hooks.notify).toHaveBeenLastCalledWith('Informe seu nome para entrar como moderador.', 'error');
    store.setModerator({ name: 'Moderadora' });
    store.setDoublesFormat('mixed');
    await store.next();
    expect(hooks.notify).toHaveBeenLastCalledWith('Selecione sua categoria para entrar no torneio misto.', 'error');
    store.setModerator({ gender: 'female' });
    tournament.update((state) => ({ ...state, players: namedPlayers(1) }));
    await store.next();
    expect(hooks.notify).toHaveBeenLastCalledWith(
      'Para compartilhar, comece com um torneio sem lista local. Os participantes entrarão pelo convite.',
      'error',
    );
  });

  it('creates it, goes to step 2 and tells analytics', async () => {
    const { store, tournament, progress, owned, shared, events } = setup();
    store.setHostingMode('shared');
    store.setModerator({ name: 'Moderadora' });
    expect(await store.next()).toBe(false);
    expect(owned.moderator()).toBe(true);
    expect(tournament.state().sharedTournamentId).toBe('shared-1');
    expect(progress.step()).toBe(2);
    expect(store.canManageParticipants()).toBe(true);
    expect(store.inviteUrl()).toBe('https://app.test/?invite=invite-1');
    expect(shared.calls.map((call) => call.method)).toEqual(['createSharedTournament']);
    expect(events()).toEqual([
      'tournament_setup_step_completed',
      'tournament_setup_step_viewed',
      'tournament_created',
      'shared_tournament_created',
    ]);
  });

  it('stays on step 1 and shows the error when the server refuses', async () => {
    const { store, progress, shared } = setup();
    store.setHostingMode('shared');
    store.setModerator({ name: 'Moderadora' });
    shared.fail('authentication_required');
    await store.next();
    expect(progress.step()).toBe(1);
    expect(store.sharedError()).toEqual({ key: 'authRequired' });
  });

  it('adds and removes a participant who has no phone', async () => {
    const { store, tournament } = setup();
    store.setHostingMode('shared');
    store.setModerator({ name: 'Moderadora' });
    await store.next();
    store.setManualParticipant({ name: 'Sem celular' });
    await store.addManualParticipant();
    expect(tournament.state().players.map((player) => player.name)).toEqual(['Moderadora', 'Sem celular']);
    expect(store.manualParticipant().name).toBe('');
    const manual = tournament.state().players.find((player) => player.manual)!;
    await store.removeManualParticipant(manual.id);
    expect(tournament.state().players).toHaveLength(1);
  });

  it('asks for the category of a manual participant in mixed doubles', async () => {
    const { store, shared } = setup();
    store.setHostingMode('shared');
    store.setDoublesFormat('mixed');
    store.setModerator({ name: 'Moderadora', gender: 'female' });
    await store.next();
    store.setManualParticipant({ name: 'Sem celular' });
    await store.addManualParticipant();
    expect(store.sharedError()).toEqual({ key: 'categoryRequired' });
    expect(shared.calls.map((call) => call.method)).toEqual(['createSharedTournament']);
  });

  it('can start only when the moderator has all the seats filled', async () => {
    const { store, tournament } = setup();
    expect(store.canStart()).toBe(true);
    store.setHostingMode('shared');
    store.setModerator({ name: 'Moderadora' });
    await store.next();
    expect(store.canStart()).toBe(false);
    tournament.update((state) => ({ ...state, sharedStatus: 'ready' }));
    expect(store.canStart()).toBe(true);
  });

  it('fills the moderator from the profile without overriding what was typed', () => {
    const { store } = setup({ profile: { name: 'Ana Souza', gender: 'female' } });
    TestBed.flushEffects();
    expect(store.moderator()).toMatchObject({ name: 'Ana Souza', gender: 'female' });
    store.setModerator({ name: 'Outra pessoa' });
    TestBed.flushEffects();
    expect(store.moderator().name).toBe('Outra pessoa');
  });
});

describe('SetupStore: the tour', () => {
  it('starts by itself only while it is on and the step was not finished', () => {
    const { store, local } = setup();
    expect(store.shouldAutoStartTour(1)).toBe(true);
    store.tourFinished(1);
    expect(local.getItem('setpoint.tutorial.setup')).toBe('done');
    expect(store.shouldAutoStartTour(1)).toBe(false);
    expect(store.shouldAutoStartTour(2)).toBe(true);
    store.tourFinished(2);
    expect(local.getItem('setpoint.tutorial.setup.step2')).toBe('done');
  });

  it('turning the tips off is remembered and stops the tour; turning them on makes every tour new again', () => {
    const { store, local, events } = setup();
    store.tourFinished(3);
    store.toggleTutorial();
    expect(store.tutorialEnabled()).toBe(false);
    expect(local.getItem('setpoint.tutorial.setup')).toBe('off');
    expect(store.shouldAutoStartTour(2)).toBe(false);
    store.toggleTutorial();
    expect(store.tutorialEnabled()).toBe(true);
    expect(store.shouldAutoStartTour(3)).toBe(true);
    expect(events()).toEqual(['tutorial_finished', 'tutorial_disabled', 'tutorial_enabled']);
  });

  it('"Desligar dicas" from the popover turns them off for good', () => {
    const { store, local, events } = setup();
    store.tourSwitchedOff(2);
    expect(store.tutorialEnabled()).toBe(false);
    expect(local.getItem('setpoint.tutorial.setup')).toBe('off');
    expect(events()).toEqual(['tutorial_disabled']);
  });

  it('reads the saved preference when it starts', () => {
    const fakes = setupFakes();
    fakes.local.setItem('setpoint.tutorial.setup', 'off');
    TestBed.configureTestingModule({
      imports: [translocoTesting({ 'setup/pt-BR': setupPtBr })],
      providers: [...fakes.providers, SetupStore],
    });
    expect(TestBed.inject(SetupStore).tutorialEnabled()).toBe(false);
  });
});

describe('SetupStore: the cards version of step 1', () => {
  it('is the flow of a new device when the deploy has it, and classic when it does not', () => {
    expect(setup({ cards: true }).store.flow()).toBe('cards');
    TestBed.resetTestingModule();
    const off = setup();
    expect(off.store.flow()).toBe('classic');
    off.store.switchFlow('cards');
    expect(off.store.flow()).toBe('classic');
  });

  it('lists the tables of the size and marks the one the tournament is on', () => {
    const { store } = setup({ cards: true });
    store.setDoublesFormat('mixed');
    store.setTableSize(12);
    expect(store.tableOptions().map((option) => option.id)).toEqual(['super-rotating--3', 'super-rotating--2']);
    expect(store.selectedTable()?.id).toBe('super-rotating--3');
    store.chooseTable('super-rotating--2');
    expect(store.state()).toMatchObject({ size: 12, courts: 2, roundCount: 9 });
    expect(store.selectedTable()?.id).toBe('super-rotating--2');
    store.chooseTable('groups-fixed--');
    expect(store.state().tournamentMode).toBe('super');
    store.chooseTable('does-not-exist');
    expect(store.state()).toMatchObject({ size: 12, courts: 2 });
  });

  it('after GRUPOS the tables are the partner choices, and a size chip never moves to the other format', () => {
    const { store } = setup({ cards: true });
    store.setDoublesFormat('mixed');
    store.chooseFormat('groups');
    store.setTableSize(12);
    expect(store.tableOptions().map((option) => option.id)).toEqual(['groups-rotating--', 'groups-fixed--']);
    expect(store.tableSizes()).not.toContain(16);
    store.setTableSize(16);
    expect(store.state()).toMatchObject({ size: 12, tournamentMode: 'groups' });
    store.chooseTable('groups-fixed--');
    expect(store.state()).toMatchObject({ tournamentMode: 'groups', groupFormat: 'fixed' });
    store.chooseTable('does-not-exist');
    expect(store.state().groupFormat).toBe('fixed');
  });

  it('sets 6 games on a table with a time estimate and puts the default back when it is left', () => {
    const { store } = setup({ cards: true });
    store.setDoublesFormat('mixed');
    store.setTableSize(16);
    expect(store.state()).toMatchObject({ size: 16, gamesToWin: 6, courts: 2 });
    store.setTableSize(8);
    expect(store.state()).toMatchObject({ size: 8, gamesToWin: 4 });
    store.setTableSize(12);
    expect(store.state().gamesToWin).toBe(6);
    store.setDoublesFormat('open');
    expect(store.state()).toMatchObject({ doublesFormat: 'open', gamesToWin: 4 });
  });

  it('size 20 only exists in GRUPOS, where it has group size cards and a courts choice', () => {
    const { store } = setup({ cards: true });
    store.setDoublesFormat('open');
    expect(store.tableSizes()).not.toContain(20);
    store.setTableSize(20);
    expect(store.state().size).not.toBe(20);
    store.chooseFormat('groups');
    store.setTableSize(20);
    expect(store.state()).toMatchObject({ size: 20, tournamentMode: 'groups' });
    expect(store.tableOptions().map((option) => option.groupSize)).toEqual([4, 5]);
    expect(store.selectedTable()?.courtChoices.length).toBeGreaterThan(1);
  });

  it('switching is remembered, reported once, and leaves the tournament as it was', () => {
    const { store, events, local, tournament } = setup({ cards: true });
    store.setTableSize(12);
    const before = tournament.state();
    store.switchFlow('classic');
    store.switchFlow('classic');
    expect(store.flow()).toBe('classic');
    expect(tournament.state()).toBe(before);
    expect(local.getItem('setpoint.setup.flow')).toBe('classic');
    expect(events().filter((event) => event === 'setup_flow_switched')).toHaveLength(1);
  });
});

describe('SetupStore: the onboarding screens', () => {
  /** Thursday 17 December 2026, midday UTC: the same day in every time zone. */
  const THURSDAY = Date.UTC(2026, 11, 17, 12);

  function onboarding() {
    const result = setup({ cards: true });
    result.clock.set(THURSDAY);
    const heard = () =>
      result.analytics.calls.flatMap((call) =>
        call.kind === 'capture' && call.event !== 'setup_flow_assigned' ? [[call.event, call.properties]] : [],
      );
    return { ...result, heard };
  }

  it('starts on the format screen, and the big cards move on to the name', () => {
    const { store } = onboarding();
    expect(store.onboardingScreen()).toBe('format');
    expect(store.screenMoved()).toBe(false);
    store.chooseFormat('groups');
    expect(store.onboardingScreen()).toBe('name');
    expect(store.screenMoved()).toBe(true);
  });

  it('the same format keeps what was chosen, another one goes through the setup rules', () => {
    const { store, tournament } = onboarding();
    store.setDoublesFormat('mixed');
    store.setTableSize(12);
    store.chooseTable('super-rotating--2');
    store.typeName('Sábado');
    const before = tournament.state();
    store.chooseFormat('super');
    expect(tournament.state()).toBe(before);
    store.chooseFormat('groups');
    // Mixed groups have no 16, so a Super that had one falls back to 8 (the owner accepted it, 2026-12-17).
    expect(tournament.state()).toMatchObject({ tournamentMode: 'groups', size: 12 });
    store.setDoublesFormat('mixed');
    store.chooseFormat('super');
    store.setTableSize(16);
    store.chooseFormat('groups');
    expect(tournament.state()).toMatchObject({ tournamentMode: 'groups', size: 8 });
  });

  it('the name nobody gave ("Super de sábado") is cleared, so the field starts empty, but a name that was typed stays', () => {
    const { store, tournament } = onboarding();
    expect(tournament.state().name).toBe('Super de sábado');
    store.chooseFormat('groups');
    expect(tournament.state().name).toBe('');
    store.typeName('Arena Sol');
    store.backOnboarding();
    store.chooseFormat('super');
    expect(tournament.state().name).toBe('Arena Sol');
  });

  it('goes back one screen at a time and keeps the choices', () => {
    const { store, tournament } = onboarding();
    store.chooseFormat('groups');
    store.typeName('Sábado');
    store.continueName();
    expect(store.onboardingScreen()).toBe('variation');
    store.backOnboarding();
    expect(store.onboardingScreen()).toBe('name');
    store.backOnboarding();
    expect(store.onboardingScreen()).toBe('format');
    expect(tournament.state()).toMatchObject({ tournamentMode: 'groups', name: 'Sábado' });
  });

  it('offers the weekday and the date as names, from the clock and the chosen format', () => {
    const { store } = onboarding();
    store.chooseFormat('super');
    expect(store.nameSuggestions().map((suggestion) => store.suggestionLabel(suggestion))).toEqual([
      'Super de quinta',
      'Super 17/12',
    ]);
    store.chooseFormat('groups');
    expect(store.nameSuggestions().map((suggestion) => store.suggestionLabel(suggestion))).toEqual([
      'Grupos de quinta',
      'Grupos 17/12',
    ]);
  });

  it('a typed name, a chosen suggestion and a skip are each reported, without the name', () => {
    const typed = onboarding();
    typed.store.chooseFormat('super');
    typed.store.typeName('Arena Sol');
    typed.store.continueName();
    expect(typed.tournament.state().name).toBe('Arena Sol');
    expect(typed.heard().at(-1)).toEqual(['tournament_setup_name_set', expect.objectContaining({ how: 'typed' })]);
    TestBed.resetTestingModule();

    const suggested = onboarding();
    suggested.store.chooseFormat('super');
    suggested.store.suggestName(suggested.store.nameSuggestions()[0]);
    expect(suggested.tournament.state().name).toBe('Super de quinta');
    suggested.store.continueName();
    expect(suggested.heard().at(-1)).toEqual([
      'tournament_setup_name_set',
      expect.objectContaining({ how: 'suggested' }),
    ]);
    TestBed.resetTestingModule();

    const skipped = onboarding();
    skipped.store.chooseFormat('super');
    skipped.store.skipName();
    expect(skipped.tournament.state().name).toBe('Super 17/12');
    expect(skipped.store.onboardingScreen()).toBe('variation');
    expect(skipped.heard().at(-1)).toEqual(['tournament_setup_name_set', expect.objectContaining({ how: 'skipped' })]);
    TestBed.resetTestingModule();

    const empty = onboarding();
    empty.store.chooseFormat('groups');
    empty.store.continueName();
    expect(empty.tournament.state().name).toBe('Grupos 17/12');
    expect(empty.heard().at(-1)).toEqual(['tournament_setup_name_set', expect.objectContaining({ how: 'skipped' })]);
  });

  it('editing a chosen suggestion makes it a typed name', () => {
    const { store, heard } = onboarding();
    store.chooseFormat('super');
    store.suggestName(store.nameSuggestions()[1]);
    store.typeName('Super 17/12 final');
    store.continueName();
    expect(heard().at(-1)).toEqual(['tournament_setup_name_set', expect.objectContaining({ how: 'typed' })]);
  });

  it('coming back from step 2 shows the variation screen, by "Voltar" and by the progress bar', async () => {
    const { store, progress } = onboarding();
    store.chooseFormat('super');
    store.skipName();
    await store.next();
    store.backOnboarding();
    expect(progress.step()).toBe(2);
    store.previous();
    expect(progress.step()).toBe(1);
    expect(store.onboardingScreen()).toBe('variation');
    await store.next();
    fill(store, EIGHT);
    await store.next();
    store.backOnboarding();
    store.goTo(1);
    expect(store.onboardingScreen()).toBe('variation');
  });

  it('reports the format chosen and every screen shown, with the flow and the cohort', () => {
    const { store, heard } = onboarding();
    TestBed.tick();
    store.chooseFormat('groups');
    TestBed.tick();
    store.skipName();
    TestBed.tick();
    const flow = { setup_flow: 'cards', setup_cohort: 'new' };
    expect(heard()).toEqual([
      ['tournament_setup_onboarding_viewed', { screen: 'format', ...flow }],
      ['tournament_setup_format_chosen', { tournament_mode: 'groups', from: 'card', ...flow }],
      ['tournament_setup_onboarding_viewed', { screen: 'name', ...flow }],
      ['tournament_setup_name_set', { how: 'skipped', ...flow }],
      ['tournament_setup_onboarding_viewed', { screen: 'variation', ...flow }],
    ]);
  });

  it('"Como funciona" is counted with the format, and a format chosen from the sheet says so', () => {
    const { store, heard } = onboarding();
    store.formatHelpOpened('groups');
    store.chooseFormat('groups', 'help');
    const flow = { setup_flow: 'cards', setup_cohort: 'new' };
    expect(heard()).toEqual([
      ['setup_format_help_opened', { tournament_mode: 'groups', ...flow }],
      ['tournament_setup_format_chosen', { tournament_mode: 'groups', from: 'help', ...flow }],
    ]);
    expect(store.onboardingScreen()).toBe('name');
  });

  it('reports no screen while the device is on the classic screen', () => {
    const { store, heard } = onboarding();
    store.switchFlow('classic');
    TestBed.tick();
    expect(heard().filter(([event]) => event === 'tournament_setup_onboarding_viewed')).toEqual([]);
  });
});
