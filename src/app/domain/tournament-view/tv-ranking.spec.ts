import { describe, expect, it } from 'vitest';
import {
  fixedPairsState,
  groups20State,
  groups24State,
  mixedGroups24State,
  mixedGroups8State,
  strongerPairWins,
} from '../../testing/groups20';
import type { TournamentState } from '../../core/models';
import { mixedSuper12 } from '../../testing/mixed-super';
import { tournamentState } from '../../testing/tournament-state';
import { rankingBoard } from './ranking-board';
import { createStandingsMemo } from './standings';
import { tvRankingLayout, tvRankingRows } from './tv-ranking';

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

const layoutOf = (state: TournamentState) => {
  const standings = createStandingsMemo()(state);
  return { layout: tvRankingLayout(state, rankingBoard(state), standings), standings };
};

describe('tvRankingLayout', () => {
  it('gives a mixed Super a column for the men and one for the women, each with its cut, on one screen', () => {
    const { layout, standings } = layoutOf(
      mixedSuper12([
        [6, 2],
        [6, 2],
        [6, 2],
      ]),
    );

    expect(layout.columns.map((column) => column.heading)).toEqual(['men', 'women']);
    expect(layout.columns[0].rows.map((row) => row.id)).toEqual(standings.male.map((row) => row.playerId));
    expect(layout.columns[1].rows.map((row) => row.id)).toEqual(standings.female.map((row) => row.playerId));
    expect(layout.columns.map((column) => column.rows.findIndex((row) => row.cutAfter))).toEqual([3, 3]);
    expect(layout.columns.every((column) => column.rows.every((row, index) => row.place === index + 1))).toBe(true);
    expect(layout.paged).toBe(false);
    expect(layout.cut).toBe(4);
  });

  it('marks the athletes of a tie nobody has drawn, and shows the pairs that depend on it as pending', () => {
    const { layout } = layoutOf(
      mixedSuper12([
        [6, 2],
        [6, 2],
        [6, 2],
      ]),
    );

    expect(layout.columns[0].rows.filter((row) => row.tied).length).toBeGreaterThan(1);
    expect(layout.preview?.final[0].pending).toBe(true);
  });

  it('has no preview before a match is played, and none for the knockout final', () => {
    expect(layoutOf(mixedSuper12([])).layout.preview).toBeNull();
    const knockout = {
      ...mixedSuper12([
        [6, 2],
        [6, 2],
        [6, 2],
      ]),
      mixedRotation: undefined,
      size: 24 as const,
      courts: 3,
      earlyFinalsEnabled: true,
      mixedFinalFormat: 'knockout' as const,
    };
    expect(layoutOf(knockout).layout.preview).toBeNull();
  });

  it.each([
    [12, [6, 6]],
    [16, [8, 8]],
    [24, [8, 8, 8]],
  ] as const)('fills the columns of an open Super of %i in place order, on one screen', (size, columns) => {
    const players = Array.from({ length: size }, (_, index) => ({ id: `p${index + 1}`, name: `Jogador ${index + 1}` }));
    const { layout } = layoutOf(tournamentState({ size, players }));

    expect(layout.columns.map((column) => column.rows.length)).toEqual(columns);
    expect(layout.columns[0].heading).toEqual({ from: 1, to: columns[0] });
    expect(layout.columns.map((column) => column.rows[0].place)).toEqual(
      columns.map((_, index) => index * columns[0] + 1),
    );
    expect(layout.paged).toBe(false);
    expect(layout.preview).toBeNull();
  });

  it('keeps one list, paged, for a Super of 8 and for the group tournaments without a gender split', () => {
    const players = Array.from({ length: 8 }, (_, index) => ({ id: `p${index + 1}`, name: `Jogador ${index + 1}` }));
    expect(layoutOf(tournamentState({ size: 8, players })).layout).toMatchObject({ paged: true });
    const groups = groups20State(4, 1, strongerPairWins);
    const { layout } = layoutOf(groups);
    expect(layout.columns).toHaveLength(1);
    expect(layout.columns[0].heading).toBeNull();
    expect(layout.paged).toBe(true);
    expect(layout.cut).toBe(rankingBoard(groups)!.slots);
  });

  it('puts the men and the women of a stamped mixed group tournament in a column each, never paged', () => {
    const state = { ...mixedGroups24State(1, strongerPairWins), mixedFinalPairs: 'perGender' as const };
    const { layout } = layoutOf(state);

    expect(layout.columns.map((column) => [column.heading, column.rows.length])).toEqual([
      ['men', 12],
      ['women', 12],
    ]);
    expect(layout.paged).toBe(false);
    expect(layout.cut).toBe(4);
    expect(layout.preview).not.toBeNull();
  });
});
