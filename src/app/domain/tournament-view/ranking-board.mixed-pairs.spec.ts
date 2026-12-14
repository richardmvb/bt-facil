import { describe, expect, it } from 'vitest';
import type { TournamentState } from '../../core/models';
import {
  mixedGroups12State,
  mixedGroups24State,
  mixedGroups8State,
  sideAWins,
  strongerPairWins,
} from '../../testing/groups20';
import { withTieDraw } from '../tournament-play/tie-draw';
import { openTies } from './open-ties';
import { boardViewer, rankingBoard } from './ranking-board';
import { decidingList, placeExplanation } from './ranking-explanation';

const stamped = (state: TournamentState): TournamentState => ({ ...state, mixedFinalPairs: 'perGender' });

describe('rankingBoard, mixed rotating groups with per-gender finals pairs', () => {
  it('splits the list by gender, 4 places each in a 24, and keeps the overall order for the group cards', () => {
    const old = rankingBoard(mixedGroups24State(2, strongerPairWins))!;
    const board = rankingBoard(stamped(mixedGroups24State(2, strongerPairWins)))!;
    expect(old.genders).toBeNull();
    expect(old.slots).toBe(8);
    expect(board.list.map((entry) => entry.playerId)).toEqual(old.list.map((entry) => entry.playerId));
    expect(board.genders?.map((list) => [list.gender, list.entries.length, list.slots])).toEqual([
      ['male', 12, 4],
      ['female', 12, 4],
    ]);
    expect(board.slots).toBe(8);
    for (const list of board.genders ?? []) {
      expect(list.entries.map((entry) => entry.place)).toEqual(Array.from({ length: 12 }, (_, index) => index + 1));
      expect(list.entries.every((entry) => entry.gender === list.gender)).toBe(true);
    }
    // The groups still hold two men and two women, ordered by the overall place.
    for (const group of board.groups) expect(group.entries).toHaveLength(4);
  });

  it('a 12 gives 6 + 6 with 4 places each, and a 8 has no cut at all', () => {
    expect(
      rankingBoard(stamped(mixedGroups12State(2, strongerPairWins)))!.genders?.map((list) => [
        list.entries.length,
        list.slots,
      ]),
    ).toEqual([
      [6, 4],
      [6, 4],
    ]);
    const eight = rankingBoard(stamped(mixedGroups8State(2, strongerPairWins)))!;
    expect(eight.genders?.map((list) => [list.entries.length, list.slots, list.cutTies])).toEqual([
      [4, 4, []],
      [4, 4, []],
    ]);
    expect(eight.slots).toBe(8);
  });

  it('puts the athlete inside or outside by the slots of their own gender list', () => {
    const board = rankingBoard(stamped(mixedGroups24State(2, strongerPairWins)))!;
    const men = board.genders![0].entries;
    expect(boardViewer(board, men[3].playerId)).toMatchObject({ inside: true, slots: 4 });
    expect(boardViewer(board, men[4].playerId)).toMatchObject({ inside: false, slots: 4 });
    // A woman 9th overall can be in while a man 6th overall is out: the gender list decides.
    const women = board.genders![1].entries;
    expect(boardViewer(board, women[0].playerId)?.inside).toBe(true);
  });

  it('shows the ties across each gender cut, the same ones the draw dialog asks about', () => {
    const state = stamped(mixedGroups24State(2, sideAWins));
    const board = rankingBoard(state)!;
    const asked = openTies(state).filter((tie) => tie.spots < tie.players.length);
    expect(asked.length).toBeGreaterThan(0);
    for (const list of board.genders!) {
      const mine = asked.filter((tie) => tie.gender === list.gender);
      expect(list.cutTies).toEqual(mine.map((tie) => ({ count: tie.players.length, spots: tie.spots })));
      const tied = list.entries.filter((entry) => entry.tied).length;
      expect(tied).toBe(mine.reduce((sum, tie) => sum + tie.players.length, 0));
    }
  });

  it('removes the chip of a gender once its tie is drawn, and keeps the other', () => {
    const state = stamped(mixedGroups24State(2, sideAWins));
    const [first] = openTies(state);
    const ids = first.players.map((row) => row.playerId);
    const drawn = withTieDraw(state, ids, [...ids].reverse(), '2026-12-14T10:00:00.000Z');
    const board = rankingBoard(drawn)!;
    expect(board.genders!.find((list) => list.gender === first.gender)!.entries.some((entry) => entry.tied)).toBe(
      false,
    );
    expect(openTies(drawn).every((tie) => tie.gender !== first.gender)).toBe(true);
  });

  it('shows no ties while the group stage is open', () => {
    const open = stamped(mixedGroups24State(2));
    expect(rankingBoard(open)!.genders!.every((list) => list.cutTies.length === 0)).toBe(true);
  });

  it('explains the place in the gender list, with the 4 places of the cut', () => {
    const state = stamped(mixedGroups24State(2, strongerPairWins));
    const board = rankingBoard(state)!;
    const man = board.genders![0].entries[2];
    expect(decidingList(state, 'male').slots).toBe(4);
    expect(placeExplanation(state, man.playerId)).toMatchObject({ list: 'male', place: 3, slots: 4 });
  });

  it('explains every athlete of a stamped 8 (no cut) and 12 (ties across the cut) inside their own gender list', () => {
    for (const [state, size, slots] of [
      [stamped(mixedGroups8State(3, sideAWins)), 8, null],
      [stamped(mixedGroups12State(3, sideAWins)), 12, 4],
    ] as const) {
      for (const player of state.players) {
        const explained = placeExplanation(state, player.id);
        expect(explained?.list).toBe(player.gender);
        expect(explained?.slots ?? null).toBe(slots);
        expect(explained!.place).toBeLessThanOrEqual(size / 2);
      }
    }
  });
});
