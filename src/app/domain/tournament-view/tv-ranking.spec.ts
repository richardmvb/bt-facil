import { describe, expect, it } from 'vitest';
import {
  fixedPairsState,
  groups20State,
  groups24State,
  mixedGroups24State,
  mixedGroups8State,
  strongerPairWins,
} from '../../testing/groups20';
import { rankingBoard } from './ranking-board';
import { createStandingsMemo } from './standings';
import { tvRankingRows } from './tv-ranking';

const standingsOf = (state: Parameters<ReturnType<typeof createStandingsMemo>>[0]) => createStandingsMemo()(state).all;

const times = <T>(count: number, value: T): T[] => Array.from({ length: count }, () => value);
const upTo = (count: number): number[] => Array.from({ length: count }, (_, index) => index + 1);

describe('tvRankingRows', () => {
  it('lists the plain standings when the tournament has no ranking board', () => {
    const standings = standingsOf(groups20State(4, 1, strongerPairWins));
    const rows = tvRankingRows(null, standings);

    expect(rows.map((row) => row.id)).toEqual(standings.map((row) => row.playerId));
    expect(rows[0]).toMatchObject({ place: 1, group: null, tied: false, cutAfter: false });
    expect(rows.map((row) => row.place)).toEqual(standings.map((_, index) => index + 1));
  });

  it('follows the race to the finals in the 20-player format, with its groups and the cut after the last place in', () => {
    const state = groups20State(4, 1, strongerPairWins);
    const board = rankingBoard(state)!;
    const rows = tvRankingRows(board, standingsOf(state));

    expect(rows.map((row) => row.id)).toEqual(board.list.map((entry) => entry.playerId));
    expect(rows.every((row) => row.group !== null)).toBe(true);
    expect(rows.filter((row) => row.cutAfter)).toHaveLength(1);
    expect(rows[board.slots - 1].cutAfter).toBe(true);
    expect(rows).toHaveLength(20);
  });

  it('is not the plain standings order for the 20-player format, which the groups decide', () => {
    const state = groups20State(4, 1, strongerPairWins);
    const plain = standingsOf(state).map((row) => row.playerId);
    const race = tvRankingRows(rankingBoard(state), standingsOf(state)).map((row) => row.id);

    expect(race).not.toEqual(plain);
    expect([...race].sort()).toEqual([...plain].sort());
  });

  it('lists the pairs, one row each, in fixed pairs', () => {
    const { state, pairs } = fixedPairsState(12);
    const board = rankingBoard(state)!;
    const rows = tvRankingRows(board, standingsOf(state));

    expect(rows).toHaveLength(pairs.length);
    expect(board.pairs).toBe(true);
    expect(rows[0].name).toContain(' + ');
    expect(rows.map((row) => row.id)).toEqual(board.list.map((entry) => entry.playerId));
    expect(rows[board.slots - 1].cutAfter).toBe(true);
  });

  it('shows no group tag for a single group and no cut line when everybody goes on', () => {
    const { state } = fixedPairsState(8);
    const rows = tvRankingRows(rankingBoard(state), standingsOf(state));

    expect(rows.every((row) => row.group === null)).toBe(true);
    expect(rows.some((row) => row.cutAfter)).toBe(false);
  });

  it('puts the cut after the 8th place in the 24-player format', () => {
    const state = groups24State(1, strongerPairWins);
    const rows = tvRankingRows(rankingBoard(state), standingsOf(state));

    expect(rows).toHaveLength(24);
    expect(rows.findIndex((row) => row.cutAfter)).toBe(7);
  });

  it('with per-gender finals pairs lists the men and then the women, each block with its own places and cut', () => {
    const state = { ...mixedGroups24State(1, strongerPairWins), mixedFinalPairs: 'perGender' as const };
    const rows = tvRankingRows(rankingBoard(state), standingsOf(state));

    expect(rows).toHaveLength(24);
    expect(rows.map((row) => row.gender)).toEqual([...times(12, 'male'), ...times(12, 'female')]);
    expect(rows.map((row) => row.place)).toEqual([...upTo(12), ...upTo(12)]);
    expect(rows.flatMap((row, index) => (row.cutAfter ? [index] : []))).toEqual([3, 15]);
  });

  it('with per-gender finals pairs and everybody going on (8) shows two blocks and no cut line', () => {
    const state = { ...mixedGroups8State(1, strongerPairWins), mixedFinalPairs: 'perGender' as const };
    const rows = tvRankingRows(rankingBoard(state), standingsOf(state));

    expect(rows.map((row) => row.gender)).toEqual([...times(4, 'male'), ...times(4, 'female')]);
    expect(rows.some((row) => row.cutAfter)).toBe(false);
  });

  it('leaves the order and the cut of a mixed 24 drawn before the rule untouched', () => {
    const state = mixedGroups24State(1, strongerPairWins);
    const rows = tvRankingRows(rankingBoard(state), standingsOf(state));

    expect(rows.every((row) => row.gender === null)).toBe(true);
    expect(rows.findIndex((row) => row.cutAfter)).toBe(7);
  });
});
