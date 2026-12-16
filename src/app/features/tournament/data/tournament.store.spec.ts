import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import organizerPtBr from '../../../../../public/i18n/organizer/pt-BR.json';
import tournamentPtBr from '../../../../../public/i18n/tournament/pt-BR.json';
import { CurrentTournament } from '../../../core/current-tournament';
import type { Match, TournamentState } from '../../../core/models';
import { OwnedSharedTournament } from '../../../core/owned-shared-tournament';
import { ScheduleService } from '../../../core/schedule.service';
import { requiredRounds } from '../../../domain/tournament-setup/setup-rules';
import { SelectedRound } from '../../../core/selected-round';
import { withTieDraw } from '../../../domain/tournament-play/tie-draw';
import { openTies } from '../../../domain/tournament-view/open-ties';
import { unresolvedQualificationTie } from '../../../domain/tournament-view/group-qualification';
import { seededRandom } from '../../../testing/seeded-random';
import {
  fixedPairs8State,
  fixedPairsState,
  groups20State,
  mixedGroups12State,
  mixedGroups24State,
  strongerPairWins,
} from '../../../testing/groups20';
import { namedPlayers, storedTournament, tournamentState } from '../../../testing/tournament-state';
import { translocoTesting } from '../../../testing/transloco-testing';
import { ShareResultsSession } from '../share-results-dialog/share-results-session';
import { tournamentFakes } from '../tournament.fakes';
import { TournamentStore } from './tournament.store';

function setup(initial: TournamentState = storedTournament()) {
  const fakes = tournamentFakes();
  TestBed.configureTestingModule({
    imports: [translocoTesting({ 'organizer/pt-BR': organizerPtBr, 'tournament/pt-BR': tournamentPtBr })],
    providers: [...fakes.providers, TournamentStore],
  });
  const tournament = TestBed.inject(CurrentTournament);
  tournament.set(initial);
  const hooks = fakes.hooks;
  const store = TestBed.inject(TournamentStore);
  const events = () => fakes.analytics.calls.map((call) => (call.kind === 'capture' ? call.event : call.kind));
  return { ...fakes, store, tournament, hooks, events };
}

/** Every group-stage match played: the winner has 4 games, the loser 0 to 3 (so the ranking is not all tied). */
function played(state: TournamentState = storedTournament()): TournamentState {
  let index = 0;
  const rounds = state.rounds.map((round) => ({
    ...round,
    matches: round.matches.map((match) => ({ ...match, scoreA: 4, scoreB: index++ % 4 })),
  }));
  return { ...state, rounds };
}

/** Every match ends 4 to 4: no rule can separate the players, so the tie draw is needed. */
function allTied(): TournamentState {
  const state = storedTournament();
  return {
    ...state,
    rounds: state.rounds.map((round) => ({
      ...round,
      matches: round.matches.map((match) => ({ ...match, scoreA: 4, scoreB: 4 })),
    })),
  };
}

const roundMatch = (state: TournamentState, id: string): Match =>
  state.rounds.flatMap((round) => round.matches).find((match) => match.id === id)!;
const finalMatch = (state: TournamentState, kind: string): Match =>
  state.finals!.matches.find((match) => match.finalKind === kind)!;

beforeEach(() => TestBed.resetTestingModule());
afterEach(() => vi.useRealTimers());

describe('TournamentStore: who may edit', () => {
  it('a local tournament is editable until its finals exist, and its finals until it is finished', () => {
    const { store, tournament } = setup(played());
    expect(store.canEditRoundScores()).toBe(true);
    expect(store.canEditFinalScores()).toBe(true);
    tournament.update((state) => ({ ...state, finals: { matches: [], complete: false, podiumPlayerIds: [] } }));
    expect(store.canEditRoundScores()).toBe(false);
    expect(store.roundsLocked()).toBe(true);
    expect(store.canEditFinalScores()).toBe(true);
    tournament.update((state) => ({ ...state, finishedAt: '2026-11-17T12:00:00.000Z' }));
    expect(store.canEditFinalScores()).toBe(false);
  });

  it('a shared tournament is editable only by its moderator, and only while active', () => {
    const { store, tournament } = setup({ ...storedTournament(), hostingMode: 'shared', sharedStatus: 'active' });
    expect(store.canEditScores()).toBe(false);
    TestBed.inject(OwnedSharedTournament).setModerator(true);
    expect(store.canEditScores()).toBe(true);
    tournament.update((state) => ({ ...state, sharedStatus: 'completed' }));
    expect(store.canEditScores()).toBe(false);
  });
});

describe('TournamentStore: round scores', () => {
  it('commits a valid score as a new tournament, saves it and tells analytics', () => {
    const { store, tournament, hooks, events } = setup();
    const before = tournament.state();
    const match = roundMatch(before, 'r1-m2');
    store.scoreChanged(match, 'a', 4);
    expect(hooks.save).not.toHaveBeenCalled();
    store.scoreChanged(match, 'b', 2);
    const after = tournament.state();
    expect(after).not.toBe(before);
    expect(roundMatch(after, 'r1-m2')).toMatchObject({ scoreA: 4, scoreB: 2 });
    expect(roundMatch(before, 'r1-m2').scoreA).toBeNull();
    expect(hooks.save).toHaveBeenCalledOnce();
    expect(events()).toContain('match_score_recorded');
  });

  it('keeps what is typed until it is a score, and says what is missing', () => {
    const { store, tournament, hooks } = setup();
    const match = roundMatch(tournament.state(), 'r1-m2');
    expect(store.scoreStatus(match)).toBe('fillBoth');
    store.scoreChanged(match, 'a', 3);
    expect(store.draftOf(match)).toMatchObject({ a: 3, b: null });
    expect(store.scoreStatus(match)).toBe('fillBoth');
    store.scoreChanged(match, 'b', 2);
    expect(store.scoreStatus(match)).toBe('invalid');
    expect(roundMatch(tournament.state(), 'r1-m2').scoreA).toBeNull();
    expect(hooks.save).not.toHaveBeenCalled();
  });

  it('a valid score replaces the draft and reads as saved', () => {
    const { store, tournament } = setup();
    const match = roundMatch(tournament.state(), 'r1-m2');
    store.scoreChanged(match, 'a', 4);
    store.scoreChanged(match, 'b', 1);
    const saved = roundMatch(tournament.state(), 'r1-m2');
    expect(store.draftOf(saved)).toEqual({ a: 4, b: 1 });
    expect(store.scoreStatus(saved)).toBe('saved');
  });

  it('ignores a draft once the match changed under it (a sync, another tournament)', () => {
    const { store, tournament } = setup();
    const match = roundMatch(tournament.state(), 'r1-m2');
    store.scoreChanged(match, 'a', 3);
    // The match gets a score from elsewhere: what was typed over the old, empty score no longer applies.
    tournament.update((state) => ({
      ...state,
      rounds: state.rounds.map((round) => ({
        ...round,
        matches: round.matches.map((m) => (m.id === 'r1-m2' ? { ...m, scoreA: 4, scoreB: 0 } : m)),
      })),
    }));
    expect(store.draftOf(roundMatch(tournament.state(), 'r1-m2'))).toEqual({ a: 4, b: 0 });
  });

  it('forgets a draft when another tournament with the same match ids is opened', () => {
    const { store, tournament } = setup();
    store.scoreChanged(roundMatch(tournament.state(), 'r1-m2'), 'a', 3);
    tournament.set({ ...storedTournament(), createdAt: '2026-12-01T10:00:00.000Z' });
    expect(store.draftOf(roundMatch(tournament.state(), 'r1-m2'))).toEqual({ a: null, b: null });
  });

  it('does nothing when the rounds are locked', () => {
    const { store, tournament, hooks } = setup(played());
    tournament.update((state) => ({ ...state, finals: { matches: [], complete: false, podiumPlayerIds: [] } }));
    const match = roundMatch(tournament.state(), 'r1-m2');
    store.scoreChanged(match, 'a', 4);
    store.scoreChanged(match, 'b', 0);
    expect(hooks.save).not.toHaveBeenCalled();
  });

  it('does not save the score a match already has', () => {
    const { store, tournament, hooks } = setup();
    const match = roundMatch(tournament.state(), 'r1-m1');
    store.scoreChanged(match, 'a', 4);
    expect(hooks.save).not.toHaveBeenCalled();
    expect(match.scoreB).toBe(2);
  });

  it('removes a score after confirming, and keeps it when the person declines', async () => {
    const { store, tournament, hooks, dialogs } = setup();
    const match = roundMatch(tournament.state(), 'r1-m1');
    dialogs.confirmAnswer = false;
    await store.clearScore(match);
    expect(roundMatch(tournament.state(), 'r1-m1').scoreA).toBe(4);
    dialogs.confirmAnswer = true;
    await store.clearScore(match);
    expect(roundMatch(tournament.state(), 'r1-m1')).toMatchObject({ scoreA: null, scoreB: null });
    expect(hooks.save).toHaveBeenCalledWith('Placar removido.');
    expect(dialogs.confirms[0].title).toBe('Remover o placar desta partida?');
  });

  it('selects a round inside the schedule only', () => {
    const { store } = setup();
    store.selectRound(3);
    expect(store.selectedRound()).toBe(3);
    store.selectRound(99);
    expect(store.selectedRound()).toBe(3);
    TestBed.inject(SelectedRound).reset();
    expect(store.currentRound()?.number).toBe(1);
  });
});

describe('TournamentStore: finals', () => {
  describe('the open knockout (finals format chosen)', () => {
    /** An open Super 16 drawn with a fixed seed and played to the end, with the knockout picked. */
    const open16 = (finalsPairing: 'crossed' | 'seededDraw'): TournamentState => {
      const scheduler = new ScheduleService();
      scheduler.random = seededRandom(5);
      const base = tournamentState({ size: 16, courts: 2, players: namedPlayers(16) });
      const rounds = scheduler.generate(base.players, 16, 2, requiredRounds(base), false, 'single');
      return played({ ...base, roundCount: rounds.length, rounds, finalsFormat: 'knockout', finalsPairing });
    };
    const knockoutOf = async (state: TournamentState) => {
      const { store, tournament, dialogs, hooks, analytics } = setup(state);
      dialogs.onOpen = () => {
        for (let ties = openTies(tournament.state()); ties.length; ties = openTies(tournament.state())) {
          const ids = ties[0].players.map((row) => row.playerId);
          tournament.update((current) => withTieDraw(current, ids, ids, '2026-12-16T10:00:00.000Z'));
        }
      };
      await store.generateFinal();
      return { store, tournament, dialogs, hooks, analytics, matches: tournament.state().finals!.matches };
    };

    it('pairs the top 16 crossed (1+3, 2+4, ...) and plays D1 x D8 first', async () => {
      const { store, hooks, analytics, matches } = await knockoutOf(open16('crossed'));
      const top = store.standings().map((row) => row.playerId);
      expect(matches.map((match) => match.id)).toEqual([
        'final-qf-1',
        'final-qf-2',
        'final-qf-3',
        'final-qf-4',
        'final-sf-1',
        'final-sf-2',
        'final-championship',
        'final-third-place',
      ]);
      expect(matches[0]).toMatchObject({ teamA: [top[0], top[2]], teamB: [top[13], top[15]] });
      expect(hooks.save).toHaveBeenCalledWith('Quartas de final geradas com os dezesseis primeiros do ranking.');
      expect(
        analytics.calls.find((call) => call.kind === 'capture' && call.event === 'finals_generated'),
      ).toMatchObject({
        properties: { finals_format: 'knockout', finals_pairing: 'crossed' },
      });
    });

    it('with the seeded draw, the 8 best head the pairs', async () => {
      const { store, matches } = await knockoutOf(open16('seededDraw'));
      const top = store.standings().map((row) => row.playerId);
      const heads = matches.slice(0, 4).flatMap((match) => [match.teamA[0], match.teamB[0]]);
      expect(heads.sort()).toEqual(top.slice(0, 8).sort());
    });

    it('semifinal and final: the top 8 become 4 crossed pairs and D1 plays D4', async () => {
      const { store, hooks, analytics, matches } = await knockoutOf({ ...open16('crossed'), finalsFormat: 'semis' });
      const top = store.standings().map((row) => row.playerId);
      expect(matches.map((match) => match.id)).toEqual([
        'final-sf-1',
        'final-sf-2',
        'final-championship',
        'final-third-place',
      ]);
      expect(matches[0]).toMatchObject({ teamA: [top[0], top[2]], teamB: [top[5], top[7]] });
      expect(matches[1]).toMatchObject({ teamA: [top[1], top[3]], teamB: [top[4], top[6]] });
      expect(hooks.save).toHaveBeenCalledWith('Semifinais geradas com os oito melhores do ranking.');
      expect(
        analytics.calls.find((call) => call.kind === 'capture' && call.event === 'finals_generated'),
      ).toMatchObject({ properties: { finals_format: 'semis', finals_pairing: 'crossed' } });
    });

    it('semifinal and final with the seeded draw: the 4 best head the pairs', async () => {
      const { store, matches } = await knockoutOf({ ...open16('seededDraw'), finalsFormat: 'semis' });
      const top = store.standings().map((row) => row.playerId);
      const heads = matches.slice(0, 2).flatMap((match) => [match.teamA[0], match.teamB[0]]);
      expect(heads.sort()).toEqual(top.slice(0, 4).sort());
    });

    it('a direct choice keeps the usual top 8 finals', async () => {
      const { matches } = await knockoutOf({ ...open16('crossed'), finalsFormat: 'direct' });
      expect(matches.map((match) => match.finalKind)).toEqual(['championship', 'third-place']);
    });

    it('the choice is saved at once, and only while the finals can be generated', () => {
      const { store, tournament, hooks } = setup({ ...open16('crossed'), finalsFormat: undefined });
      expect(store.offersFinalsFormatChoice()).toBe(true);
      expect(store.finalsFormat()).toBe('direct');
      store.changeFinalsFormat('knockout');
      expect(tournament.state().finalsFormat).toBe('knockout');
      expect(store.usesOpenKnockout()).toBe(true);
      expect(hooks.save).toHaveBeenCalledTimes(1);
      store.changeFinalsPairing('seededDraw');
      expect(tournament.state().finalsPairing).toBe('seededDraw');
    });

    it('a change of mind throws the finals away after a confirmation, until a final has a score', async () => {
      const { store, tournament, dialogs, hooks, matches } = await knockoutOf({
        ...open16('crossed'),
        finalsFormat: 'direct',
      });
      expect(matches).toHaveLength(2);
      expect(store.canDiscardFinals()).toBe(true);
      dialogs.confirmAnswer = false;
      await store.discardFinals();
      expect(tournament.state().finals).not.toBeNull();
      dialogs.confirmAnswer = true;
      await store.discardFinals();
      expect(tournament.state().finals).toBeNull();
      expect(dialogs.confirms.at(-1)!.title).toBe('Trocar o formato das finais?');
      expect(hooks.save).toHaveBeenLastCalledWith('Finais apagadas. Escolha o formato e gere as finais de novo.');
      store.changeFinalsFormat('knockout');
      await store.generateFinal();
      expect(tournament.state().finals!.matches).toHaveLength(8);
      store.finalScoreChanged(tournament.state().finals!.matches[0], 'a', 6);
      expect(store.canDiscardFinals()).toBe(false);
    });
  });

  it('generates the finals from the ranking once every match is played', async () => {
    const { store, tournament, hooks, events, dialogs } = setup(played());
    expect(store.canGenerateFinal()).toBe(true);
    await store.generateFinal();
    expect(dialogs.opened).toHaveLength(0);
    expect(tournament.state().finals?.matches.map((m) => m.finalKind)).toEqual(['championship', 'third-place']);
    expect(hooks.save).toHaveBeenCalledWith('Finais geradas com base nos oito primeiros do ranking.');
    expect(events()).toContain('finals_generated');
  });

  it.each([
    [4, 'crossed'],
    [4, 'seededDraw'],
    [5, 'crossed'],
    [5, 'seededDraw'],
  ] as const)(
    'builds the bracket with byes for the 20-player format (groups of %i, %s)',
    async (groupSize, finalsPairing) => {
      const { store, tournament, dialogs, events, analytics } = setup({
        ...groups20State(groupSize, 4, strongerPairWins),
        finalsPairing,
      });
      expect(store.qualification()?.seeding).toHaveLength(12);
      // Equal groups tie across groups: the draws are made the way the dialog would.
      dialogs.onOpen = () => {
        for (let tied = unresolvedQualificationTie(tournament.state()); tied.length;) {
          const ids = tied.map((row) => row.playerId);
          tournament.update((state) => withTieDraw(state, ids, ids, '2026-11-18T10:00:00.000Z'));
          tied = unresolvedQualificationTie(tournament.state());
        }
      };
      await store.generateFinal();
      const matches = tournament.state().finals!.matches;
      expect(matches.map((m) => m.id)).toEqual([
        'final-qfb-1',
        'final-qfb-2',
        'final-sf-1',
        'final-sf-2',
        'final-championship',
        'final-third-place',
      ]);
      expect(matches.find((m) => m.id === 'final-sf-1')!.teamB).toEqual(['', '']);
      expect(events()).toContain('finals_generated');
      const sent = analytics.calls.find((call) => call.kind === 'capture' && call.event === 'finals_generated');
      expect(sent).toMatchObject({ properties: { group_size: groupSize, finals_pairing: finalsPairing } });
      expect(dialogs.opened.length).toBeLessThanOrEqual(1);
    },
  );

  it('Super 12 short table: the finals are the 4 best men with the 4 best women, final and third place', async () => {
    const players = namedPlayers(12).map((player, index) => ({
      ...player,
      gender: index < 6 ? ('male' as const) : ('female' as const),
    }));
    const scheduler = new ScheduleService();
    scheduler.random = seededRandom(5);
    const rounds = scheduler.generate(players, 12, 3, 6, true, 'single').map((round) => ({
      ...round,
      // The pair with the lower player numbers wins, so the ranking follows the player numbers inside a gender.
      matches: round.matches.map((match) => {
        const strength = (team: readonly string[]) => team.reduce((sum, id) => sum - Number(id.slice(1)), 0);
        return strength(match.teamA) > strength(match.teamB)
          ? { ...match, scoreA: 4, scoreB: 1 }
          : { ...match, scoreA: 1, scoreB: 4 };
      }),
    }));
    const { store, tournament, dialogs, hooks, analytics } = setup(
      tournamentState({
        size: 12,
        courts: 3,
        roundCount: 6,
        doublesFormat: 'mixed',
        mixedRotation: 'single',
        players,
        rounds,
      }),
    );
    expect(store.usesMixedFinals()).toBe(true);
    expect(store.usesMixedFinalBracket()).toBe(false);
    expect(store.mixedFinalistCount()).toBe(4);
    dialogs.onOpen = () => {
      for (let ties = openTies(tournament.state()); ties.length; ties = openTies(tournament.state())) {
        const ids = ties[0].players.map((row) => row.playerId);
        tournament.update((state) => withTieDraw(state, ids, ids, '2026-12-14T10:00:00.000Z'));
      }
    };
    expect(store.canGenerateFinal()).toBe(true);
    await store.generateFinal();
    const finals = tournament.state().finals!.matches;
    expect(finals.map((match) => match.finalKind)).toEqual(['championship', 'third-place']);
    const male = new Set(players.filter((player) => player.gender === 'male').map((player) => player.id));
    const top4 = (gender: 'male' | 'female') =>
      store[`${gender}Standings`]()
        .slice(0, 4)
        .map((row) => row.playerId);
    expect(finals.flatMap((match) => [match.teamA, match.teamB])).toEqual(
      [0, 1, 2, 3].map((place) => [top4('male')[place], top4('female')[place]]),
    );
    expect(
      finals.every((match) => [match.teamA, match.teamB].every((team) => male.has(team[0]) && !male.has(team[1]))),
    ).toBe(true);
    expect(hooks.save).toHaveBeenCalledWith('Finais diretas geradas com os quatro melhores de cada categoria.');
    expect(analytics.calls.find((call) => call.kind === 'capture' && call.event === 'finals_generated')).toMatchObject({
      properties: { mixed_rotation: 'single', tournament_size: 12 },
    });
  });

  describe('mixed Super 8 (full table): the men win everything, so the overall top 4 are all men', () => {
    const players = namedPlayers(8).map((player, index) => ({
      ...player,
      gender: index < 4 ? ('male' as const) : ('female' as const),
    }));
    const mixed8 = (stamp: boolean) => {
      const base = tournamentState({ size: 8, courts: 2, doublesFormat: 'mixed', players });
      const scheduler = new ScheduleService();
      scheduler.random = seededRandom(3);
      const rounds = scheduler.generate(players, 8, 2, requiredRounds(base), true).map((round) => ({
        ...round,
        matches: round.matches.map((match) => {
          const strength = (team: readonly string[]) => team.reduce((sum, id) => sum - Number(id.slice(1)), 0);
          return strength(match.teamA) > strength(match.teamB)
            ? { ...match, scoreA: 4, scoreB: 1 }
            : { ...match, scoreA: 1, scoreB: 4 };
        }),
      }));
      return {
        ...base,
        roundCount: rounds.length,
        rounds,
        ...(stamp ? { mixedFinalPairs: 'perGender' as const } : {}),
      };
    };
    const finalsOf = async (state: TournamentState) => {
      const { store, tournament, dialogs } = setup(state);
      dialogs.onOpen = () => {
        for (let ties = openTies(tournament.state()); ties.length; ties = openTies(tournament.state())) {
          const ids = ties[0].players.map((row) => row.playerId);
          tournament.update((current) => withTieDraw(current, ids, ids, '2026-12-14T10:00:00.000Z'));
        }
      };
      await store.generateFinal();
      return { store, matches: tournament.state().finals!.matches };
    };
    const male = new Set(players.filter((player) => player.gender === 'male').map((player) => player.id));
    const kinds = (team: readonly string[]) => team.map((id) => (male.has(id) ? 'M' : 'F')).sort();

    it('with per-gender pairs, every finals pair is one man and one woman, best with best', async () => {
      const { store, matches } = await finalsOf(mixed8(true));
      expect(store.usesMixedFinals()).toBe(true);
      expect(store.usesMixedFinalBracket()).toBe(false);
      expect(store.mixedFinalistCount()).toBe(4);
      expect(matches.map((match) => match.finalKind)).toEqual(['championship', 'third-place']);
      expect(matches.flatMap((match) => [match.teamA, match.teamB]).map(kinds)).toEqual(Array(4).fill(['F', 'M']));
      const top = (gender: 'male' | 'female') => store[`${gender}Standings`]().map((row) => row.playerId);
      expect(matches.flatMap((match) => [match.teamA, match.teamB])).toEqual(
        [0, 1, 2, 3].map((place) => [top('male')[place], top('female')[place]]),
      );
    });

    it('without the stamp (a tournament drawn before) the old overall top 8 is kept, two men in a pair', async () => {
      const { store, matches } = await finalsOf(mixed8(false));
      expect(store.usesMixedFinals()).toBe(false);
      expect(matches.flatMap((match) => [match.teamA, match.teamB]).map(kinds)).toContainEqual(['M', 'M']);
    });
  });

  describe.each([
    ['12', mixedGroups12State],
    ['24', mixedGroups24State],
  ])('mixed rotating groups of %s: pairs follow the finals rule the draw stamped', (_size, build) => {
    const finalsOf = async (stamp: boolean) => {
      const base = build(2, strongerPairWins);
      const { store, tournament, dialogs } = setup(stamp ? { ...base, mixedFinalPairs: 'perGender' } : base);
      dialogs.onOpen = () => {
        for (let ties = openTies(tournament.state()); ties.length; ties = openTies(tournament.state())) {
          const ids = ties[0].players.map((row) => row.playerId);
          tournament.update((current) => withTieDraw(current, ids, ids, '2026-12-14T10:00:00.000Z'));
        }
      };
      await store.generateFinal();
      const male = new Set(base.players.filter((player) => player.gender === 'male').map((player) => player.id));
      const kinds = (team: readonly string[]) => team.map((id) => (male.has(id) ? 'M' : 'F')).sort();
      const pairs = tournament.state().finals!.matches.flatMap((match) => [match.teamA, match.teamB]);
      return { store, kinds: pairs.map(kinds), pairs, male };
    };

    it('with per-gender pairs, every finals pair is one man and one woman, the best of each with the best of each', async () => {
      const { store, kinds, pairs, male } = await finalsOf(true);
      expect(store.usesMixedFinals()).toBe(true);
      expect(kinds).toEqual([
        ['F', 'M'],
        ['F', 'M'],
        ['F', 'M'],
        ['F', 'M'],
      ]);
      const top = (list: { playerId: string }[]) => list.slice(0, 4).map((row) => row.playerId);
      expect(pairs.map((pair) => pair.find((id) => male.has(id)))).toEqual(top(store.maleStandings()));
      expect(pairs.map((pair) => pair.find((id) => !male.has(id)))).toEqual(top(store.femaleStandings()));
    });

    it('without the stamp (drawn before the rule) the overall top 8 is kept, with a pair of one gender', async () => {
      const { store, kinds } = await finalsOf(false);
      expect(store.usesMixedFinals()).toBe(false);
      expect(kinds.some(([first, second]) => first === second)).toBe(true);
    });
  });

  it('opens the tie draw for a qualification tie in the 20-player format', async () => {
    const { store, tournament, dialogs } = setup(groups20State(4, 5, () => [6, 4]));
    dialogs.openAnswer = false;
    await store.generateFinal();
    expect(dialogs.opened).toHaveLength(1);
    expect(tournament.state().finals).toBeFalsy();
  });

  it('fixed pairs: the finals are between the best four pairs, which stay together', async () => {
    const { store, tournament, hooks, dialogs } = setup(fixedPairsState(8, 3).state);
    expect(store.fixedPairsMode()).toBe(true);
    await store.generateFinal();
    // The pairs rank cleanly, so there is nothing to draw (partners are never drawn against each other).
    expect(dialogs.opened).toHaveLength(0);
    const [final, third] = tournament.state().finals!.matches;
    // The builder makes the pair with the higher player numbers the stronger one.
    expect(final).toMatchObject({ finalKind: 'championship', teamA: ['p7', 'p8'], teamB: ['p5', 'p6'] });
    expect(third).toMatchObject({ finalKind: 'third-place', teamA: ['p3', 'p4'], teamB: ['p1', 'p2'] });
    expect(hooks.save).toHaveBeenCalledWith('Finais geradas com as quatro melhores duplas.');
  });

  it('fixed pairs: asks for a draw between tied pairs, and the finals follow the draw', async () => {
    const { store, tournament, dialogs } = setup(fixedPairs8State(3).state);
    dialogs.onOpen = () =>
      tournament.update((state) => {
        let next = state;
        for (let step = 0; step < 4 && openTies(next).length; step++) {
          const ids = openTies(next)[0].players.map((row) => row.playerId);
          next = withTieDraw(next, ids, [...ids].reverse(), '2026-11-26T10:00:00.000Z');
        }
        return next;
      });
    await store.generateFinal();
    expect(dialogs.opened).toHaveLength(1);
    const teams = tournament.state().finals!.matches.flatMap((match) => [match.teamA, match.teamB]);
    // Whatever the draw gave, every team is one of the original pairs.
    for (const team of teams)
      expect(fixedPairs8State(3).pairs.some((pair) => pair[0] === team[0] && pair[1] === team[1])).toBe(true);
  });

  it('says so when the schedule is not over', async () => {
    const { store, tournament, hooks } = setup();
    await store.generateFinal();
    expect(tournament.state().finals).toBeFalsy();
    expect(hooks.notify).toHaveBeenCalledWith('Conclua todas as partidas da fase atual para gerar a final.', 'error');
  });

  it('asks for the tie draw first when the ranking cannot split the finalists, then generates the finals', async () => {
    const { store, tournament, dialogs } = setup(allTied());
    dialogs.onOpen = () =>
      tournament.update((state) =>
        withTieDraw(
          state,
          state.players.map((p) => p.id),
          state.players.map((p) => p.id),
          '2026-11-17T10:00:00.000Z',
        ),
      );
    await store.generateFinal();
    expect(dialogs.opened).toHaveLength(1);
    expect(tournament.state().finals?.matches).toHaveLength(2);
  });

  it('generates nothing when the tie draw is cancelled', async () => {
    const { store, tournament, dialogs } = setup(allTied());
    dialogs.openAnswer = false;
    await store.generateFinal();
    expect(dialogs.opened).toHaveLength(1);
    expect(tournament.state().finals).toBeFalsy();
  });

  it('does not open a second tie draw while the first is opening', async () => {
    const { store, dialogs } = setup(allTied());
    dialogs.openAnswer = false;
    await Promise.all([store.generateFinal(), store.generateFinal()]);
    expect(dialogs.opened).toHaveLength(1);
  });

  async function withFinals() {
    const context = setup(played());
    await context.store.generateFinal();
    return context;
  }

  it('records the games of a final, and the tie-break only at 6 to 6', async () => {
    const { store, tournament, events } = await withFinals();
    const champ = () => finalMatch(tournament.state(), 'championship');
    store.finalScoreChanged(champ(), 'a', 6);
    store.finalScoreChanged(champ(), 'b', 6);
    expect(store.finalStatus(champ())).toBe('tieBreak');
    store.finalScoreChanged(champ(), 'tieBreakA', 7);
    store.finalScoreChanged(champ(), 'tieBreakB', 5);
    expect(champ()).toMatchObject({ scoreA: 6, scoreB: 6, tieBreakA: 7, tieBreakB: 5 });
    expect(store.finalStatus(champ())).toBe('resultSaved');
    store.finalScoreChanged(champ(), 'b', 4);
    expect(champ()).toMatchObject({ scoreB: 4, tieBreakA: null, tieBreakB: null });
    expect(events().filter((event) => event === 'final_score_recorded')).toHaveLength(1);
  });

  it('keeps an impossible final score out of the tournament and flags it', async () => {
    const { store, tournament, events } = await withFinals();
    const champ = () => finalMatch(tournament.state(), 'championship');
    store.finalScoreChanged(champ(), 'a', 9);
    store.finalScoreChanged(champ(), 'b', 3);
    expect(champ()).toMatchObject({ scoreA: null, scoreB: null });
    expect(store.finalShown(champ())).toMatchObject({ a: 9, b: 3 });
    expect(store.finalStatus(champ())).toBe('invalidGames');
    expect(events()).not.toContain('final_score_recorded');
    store.finalScoreChanged(champ(), 'a', 6);
    expect(champ()).toMatchObject({ scoreA: 6, scoreB: 3 });
    expect(store.finalStatus(champ())).not.toBe('invalidGames');
  });

  describe('the professional format', () => {
    it('is chosen for the final and the 3rd place, and plays two sets with a super tie-break', async () => {
      const { store, tournament, events } = await withFinals();
      const champ = () => finalMatch(tournament.state(), 'championship');
      expect(store.canChangeFinalFormat()).toBe(true);
      store.changeFinalFormat(3);
      expect(store.finalBestOf()).toBe(3);
      expect(finalMatch(tournament.state(), 'third-place').bestOf).toBe(3);
      expect(store.proLines(champ())).toHaveLength(1);
      store.proSetChanged(champ(), 0, 'a', 6);
      store.proSetChanged(champ(), 0, 'b', 4);
      expect(store.proLines(champ())).toHaveLength(2);
      store.proSetChanged(champ(), 1, 'a', 3);
      store.proSetChanged(champ(), 1, 'b', 6);
      expect(store.proLines(champ())).toHaveLength(3);
      expect(store.finalStatus(champ())).toBe('inProgress');
      store.proSetChanged(champ(), 2, 'a', 10);
      store.proSetChanged(champ(), 2, 'b', 8);
      expect(champ()).toMatchObject({ scoreA: 2, scoreB: 1 });
      expect(store.finalStatus(champ())).toBe('resultSaved');
      expect(store.winnerSide(champ())).toBe(1);
      expect(store.canChangeFinalFormat()).toBe(false);
      expect(events().filter((event) => event === 'final_score_recorded')).toHaveLength(1);
    });

    it('keeps an impossible line out of the tournament and flags it', async () => {
      const { store, tournament } = await withFinals();
      const champ = () => finalMatch(tournament.state(), 'championship');
      store.changeFinalFormat(3);
      store.proSetChanged(champ(), 0, 'a', 9);
      store.proSetChanged(champ(), 0, 'b', 3);
      expect(champ().sets).toEqual([]);
      expect(store.proLines(champ())[0]).toMatchObject({ a: 9, b: 3 });
      expect(store.finalStatus(champ())).toBe('invalidGames');
      store.proSetChanged(champ(), 0, 'a', 6);
      expect(champ().sets).toEqual([{ a: 6, b: 3, tieBreakA: null, tieBreakB: null }]);
    });

    it('flags a super tie-break past 10 that is not by 2', async () => {
      const { store, tournament } = await withFinals();
      const champ = () => finalMatch(tournament.state(), 'championship');
      store.changeFinalFormat(3);
      for (const [index, a, b] of [
        [0, 6, 4],
        [1, 3, 6],
      ] as const) {
        store.proSetChanged(champ(), index, 'a', a);
        store.proSetChanged(champ(), index, 'b', b);
      }
      store.proSetChanged(champ(), 2, 'a', 12);
      store.proSetChanged(champ(), 2, 'b', 5);
      expect(store.finalStatus(champ())).toBe('invalidSuper');
      expect(store.proLineProblem(champ(), 2)).toBe('super');
      // Only the half-typed 12 was saved; the impossible 12 to 5 is a draft.
      expect(champ().sets?.[2]).toMatchObject({ a: 12, b: null });
    });

    it('can be scored point by point: the points make the sets, and the format locks once one is played', async () => {
      const { store, tournament } = await withFinals();
      const champ = () => finalMatch(tournament.state(), 'championship');
      store.changeFinalFormat(3);
      await store.toggleFinalLiveScore(champ());
      expect(champ()).toMatchObject({ livePoints: [], bestOf: 3, sets: [], scoreA: 0, scoreB: 0 });
      expect(store.canChangeFinalFormat()).toBe(true);
      for (let point = 0; point < 24; point++) store.addFinalLivePoint(champ(), 'A');
      expect(champ()).toMatchObject({ scoreA: 1, scoreB: 0 });
      expect(champ().sets).toEqual([{ a: 6, b: 0, tieBreakA: null, tieBreakB: null }]);
      expect(store.canChangeFinalFormat()).toBe(false);
      expect(store.winnerSide(champ())).toBeNull();
      for (let point = 0; point < 24; point++) store.addFinalLivePoint(champ(), 'A');
      expect(champ()).toMatchObject({ scoreA: 2, scoreB: 0 });
      expect(store.winnerSide(champ())).toBe(1);
      store.addFinalLivePoint(champ(), 'B');
      expect(champ().livePoints).toHaveLength(48);
    });

    it('goes back to one set until a final has a score', async () => {
      const { store, tournament } = await withFinals();
      store.changeFinalFormat(3);
      store.changeFinalFormat(1);
      expect(finalMatch(tournament.state(), 'championship').bestOf).toBeUndefined();
    });
  });

  it('completes the podium when both finals have a winner, and offers to finish the tournament', async () => {
    const { store, tournament } = await withFinals();
    for (const kind of ['championship', 'third-place']) {
      store.finalScoreChanged(finalMatch(tournament.state(), kind), 'a', 6);
      store.finalScoreChanged(finalMatch(tournament.state(), kind), 'b', 2);
    }
    expect(tournament.state().finals?.complete).toBe(true);
    expect(store.finalPodium()).toHaveLength(4);
    expect(store.canFinalizeTournament()).toBe(true);
  });

  it('scores the championship point by point, and asks before going back to typing', async () => {
    const { store, tournament, dialogs } = await withFinals();
    const champ = () => finalMatch(tournament.state(), 'championship');
    await store.toggleFinalLiveScore(champ());
    expect(champ().livePoints).toEqual([]);
    store.addFinalLivePoint(champ(), 'A');
    store.addFinalLivePoint(champ(), 'B');
    store.addFinalLivePoint(champ(), 'A');
    expect(champ().livePoints).toEqual(['A', 'B', 'A']);
    store.undoFinalLivePoint(champ());
    expect(champ().livePoints).toEqual(['A', 'B']);
    expect(dialogs.confirms).toHaveLength(0);
    dialogs.confirmAnswer = false;
    await store.toggleFinalLiveScore(champ());
    expect(champ().livePoints).toEqual(['A', 'B']);
    dialogs.confirmAnswer = true;
    await store.toggleFinalLiveScore(champ());
    expect('livePoints' in champ()).toBe(false);
    expect(champ()).toMatchObject({ scoreA: null, scoreB: null });
    expect(dialogs.confirms[0].title).toBe('Alterar o modo de placar?');
  });

  it('finishes the tournament only after the confirmation', async () => {
    const { store, tournament, hooks, dialogs, events } = await withFinals();
    for (const kind of ['championship', 'third-place']) {
      store.finalScoreChanged(finalMatch(tournament.state(), kind), 'a', 6);
      store.finalScoreChanged(finalMatch(tournament.state(), kind), 'b', 1);
    }
    dialogs.confirmAnswer = false;
    expect(await store.finalizeTournament()).toBe(false);
    expect(tournament.state().finishedAt).toBeUndefined();
    expect(events()).toContain('tournament_finalize_cancelled');
    dialogs.confirmAnswer = true;
    expect(await store.finalizeTournament()).toBe(true);
    expect(tournament.state().finishedAt).toBeTruthy();
    expect(hooks.save).toHaveBeenLastCalledWith('Torneio finalizado.');
    expect(dialogs.confirms[0]).toMatchObject({
      title: 'Finalizar o torneio?',
      confirmText: 'Finalizar torneio',
      cancelText: 'Voltar',
    });
    expect(dialogs.confirms[0]).not.toHaveProperty('phrase');
    expect(store.canEditFinalScores()).toBe(false);
  });

  it('tells analytics and the survey once the tournament is finished', async () => {
    const { store, events, surveys } = await withFinals();
    surveys.available = true;
    store.finalized();
    expect(events()).toContain('tournament_finalized');
    await vi.waitFor(() => expect(surveys.shown).toHaveLength(1));
  });
});

describe('TournamentStore: sharing and the clock', () => {
  it('lists the athletes by place and keeps the pick in the session', () => {
    const { store } = setup(played());
    const candidates = store.shareCandidates();
    expect(candidates).toHaveLength(8);
    expect(candidates.map((c) => c.place)).toEqual([...candidates.map((c) => c.place)].sort((a, b) => a - b));
    store.selectSharePlayer(candidates[2].playerId);
    expect(store.sharePlayerId()).toBe(candidates[2].playerId);
    expect(TestBed.inject(ShareResultsSession).playerId()).toBe(candidates[2].playerId);
  });

  it('opens nothing to share before the finals are complete', async () => {
    const { store, dialogs } = setup(played());
    store.selectSharePlayer('p1');
    await store.shareResults();
    expect(dialogs.opened).toHaveLength(0);
  });

  it('shows the elapsed time of a running tournament and moves it with the clock', () => {
    vi.useFakeTimers();
    const fakes = tournamentFakes();
    const started = fakes.clock.iso();
    TestBed.configureTestingModule({
      imports: [translocoTesting({ 'organizer/pt-BR': organizerPtBr })],
      providers: [...fakes.providers, TournamentStore],
    });
    TestBed.inject(CurrentTournament).set({ ...tournamentState({ rounds: [] }), startedAt: started });
    const store = TestBed.inject(TournamentStore);
    expect(store.elapsedLabel()).toBe('00:00:00');
    fakes.clock.advance(65_000);
    vi.advanceTimersByTime(1000);
    expect(store.elapsedLabel()).toBe('00:01:05');
  });

  it('a name for a removed player', () => {
    const { store } = setup();
    expect(store.playerName('nobody')).toBe('Jogador removido');
  });
});

describe('TournamentStore: the numbers of the overview', () => {
  it('counts the matches and the progress', () => {
    const { store } = setup(played());
    const total = store.totalMatches();
    expect(total).toBeGreaterThan(0);
    expect(store.completedMatches()).toBe(total);
    expect(store.progress()).toBe(100);
    TestBed.resetTestingModule();
    expect(setup(tournamentState()).store.progress()).toBe(0);
  });

  it('knows whether the doubles are mixed', () => {
    expect(setup(tournamentState({ doublesFormat: 'mixed' })).store.isMixed()).toBe(true);
    TestBed.resetTestingModule();
    expect(setup(tournamentState({ doublesFormat: 'open' })).store.isMixed()).toBe(false);
  });

  it('names the status of the shared tournament, "loading" until there is a snapshot', () => {
    const { store } = setup();
    expect(store.sharedStatusKey()).toBe('loading');
    for (const status of ['archived', 'registration', 'ready', 'active', 'completed'] as const) {
      TestBed.inject(OwnedSharedTournament).replaceSnapshot({
        id: 's',
        status,
        capacity: 8,
        state: storedTournament(),
        inviteToken: '',
        inviteExpiresAt: '',
        expiresAt: null,
      });
      expect(store.sharedStatusKey()).toBe(status);
    }
  });

  it('keeps what the shell last said until it says something else', () => {
    const { store } = setup();
    expect(store.shell().syncAvailable).toBe(false);
    store.shell.set({ ...store.shell(), syncAvailable: true, syncStatus: 'synced' });
    expect(store.shell()).toMatchObject({ syncAvailable: true, syncStatus: 'synced' });
  });
});

describe('TournamentStore: the rules form', () => {
  const unscheduled = (overrides: Partial<TournamentState> = {}) =>
    tournamentState({ players: storedTournament().players, ...overrides });

  it('replaces the tournament on every change instead of editing it', () => {
    const { store, tournament } = setup(unscheduled());
    const before = tournament.state();
    store.setName('Copa');
    store.setGamesToWin(5);
    expect(tournament.state()).not.toBe(before);
    expect(before.name).toBe('Teste');
    expect(tournament.state()).toMatchObject({ name: 'Copa', gamesToWin: 5 });
  });

  it('changes the size, the courts, the mode and the group format through the setup rules', () => {
    const { store, tournament } = setup(unscheduled());
    store.changeSize(12);
    expect(tournament.state()).toMatchObject({ size: 12, courts: 2 });
    store.changeCourts(3);
    expect(tournament.state().courts).toBe(3);
    store.changeTournamentMode('groups');
    expect(tournament.state()).toMatchObject({ tournamentMode: 'groups', courts: 3 });
    expect(store.availableSizes()).toEqual([8, 12, 20, 24]);
    store.changeGroupFormat('fixed');
    expect(tournament.state().groupFormat).toBe('fixed');
    expect(store.requiredRounds()).toBe(tournament.state().size / 2 - 1);
  });

  it('keeps a value the format does not allow out', () => {
    const { store, tournament } = setup(unscheduled());
    store.changeSize(7);
    store.changeCourts(9);
    expect(tournament.state()).toMatchObject({ size: 8, courts: 2 });
  });

  it('saves the doubles format at once, and only before the schedule exists', () => {
    const { store, tournament, hooks } = setup(unscheduled());
    store.changeDoublesFormat('mixed');
    expect(tournament.state().doublesFormat).toBe('mixed');
    expect(hooks.save).toHaveBeenCalledTimes(1);
    TestBed.resetTestingModule();
    const scheduled = setup();
    scheduled.store.changeDoublesFormat('mixed');
    expect(scheduled.tournament.state().doublesFormat).not.toBe('mixed');
    expect(scheduled.hooks.save).not.toHaveBeenCalled();
  });

  it('allows saving after the schedule exists for gamesToWin changes', () => {
    const { store, hooks } = setup();
    store.saveSettings();
    expect(hooks.save).toHaveBeenCalledWith('Configurações salvas.');
    expect(hooks.notify).not.toHaveBeenCalled();
  });

  it('saves a trimmed name and the rounds of the format, and tells analytics', () => {
    const { store, tournament, hooks, events } = setup(unscheduled({ name: '  Copa  ', roundCount: 1 }));
    store.saveSettings();
    expect(tournament.state()).toMatchObject({ name: 'Copa', roundCount: 7 });
    expect(hooks.save).toHaveBeenCalledWith('Configurações salvas.');
    expect(events()).toContain('tournament_settings_saved');
  });

  it('does not save with more athletes than places', () => {
    const { store, hooks } = setup(
      unscheduled({ players: [...storedTournament().players, { id: 'x', name: 'Extra' }] }),
    );
    store.saveSettings();
    expect(hooks.notify).toHaveBeenCalledWith('Remova participantes até ficar com 8.', 'error');
    expect(hooks.save).not.toHaveBeenCalled();
  });
});

describe('TournamentStore: the backup', () => {
  it('downloads the tournament and says so', () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const { store, hooks, events } = setup();
    store.exportBackup();
    expect(click).toHaveBeenCalledTimes(1);
    expect(hooks.notify).toHaveBeenCalledWith('Backup JSON exportado.', 'success');
    expect(events()).toContain('backup_exported');
    click.mockRestore();
  });

  it('forwards what only the shell can do', () => {
    const { store } = setup();
    const seen: unknown[] = [];
    store.requests.subscribe((request) => seen.push(request));
    store.request({ kind: 'syncNow' });
    store.request({ kind: 'syncPaused', paused: true });
    expect(seen).toEqual([{ kind: 'syncNow' }, { kind: 'syncPaused', paused: true }]);
  });
});
