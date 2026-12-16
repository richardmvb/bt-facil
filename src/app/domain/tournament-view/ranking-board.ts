import type { PlayerGender, PlayerStanding, TournamentState } from '../../core/models';
import { finalistPlaces, usesGroupQualification, usesMixedFinals, usesRankingBoard } from './format';
import { qualificationField, type QualificationStatus } from './group-qualification';
import { FINALIST_PAIRS, fixedPairsOf, rankedPairGroups } from './pair-standings';
import { openTies } from './open-ties';
import { scheduledGroupMatches } from './player-matches';
import { groupStageComplete } from './progress';
import { decidingList } from './ranking-explanation';
import { isScored } from './scoring';
import { openStandingTies, rankedStandingGroups } from './standings';

/**
 * One athlete of the board, with what the mini group cards and the cut list show. In a fixed pairs tournament an
 * entry is a pair, in the groups and in the list alike: `name` joins both names, `playerId` is the first partner (who
 * opens when tapped, and stands for the pair) and `playerIds` has both.
 */
export interface BoardEntry {
  playerId: string;
  playerIds: string[];
  name: string;
  /** An athlete's gender (mixed doubles show it); null for a pair. */
  gender: PlayerGender | null;
  setsWon: number;
  gameBalance: number;
  matchesPlayed: number;
  /** Group-stage matches the athlete is scheduled for. */
  scheduled: number;
  /** Place in the list that decides the finals (1-based); inside the gender's list when the board has `genders`. */
  place: number;
  /** The group's short name: "A" for "Grupo A". */
  group: string;
  /** 20-player format: the place inside the group. */
  groupPlace: number | null;
  /** 20-player format, once every group match has a score: does the athlete reach the finals. */
  status: QualificationStatus | null;
  /** Tied with others across the cut line, and nobody has drawn it yet: the draw decides who goes on. */
  tied: boolean;
}

/** A set of athletes the rules cannot separate, some inside the cut and some outside: they compete for `spots` places. */
export interface CutTie {
  count: number;
  spots: number;
}

/** Mixed finals pairs: one gender's list, with its own cut and its own ties across the cut. */
interface GenderList {
  gender: PlayerGender;
  entries: BoardEntry[];
  /** How many of this gender reach the finals; all of them when nobody is cut (size 8). */
  slots: number;
  cutTies: CutTie[];
}

export interface BoardGroup {
  id: string;
  name: string;
  entries: BoardEntry[];
}

/** The ranking of a group tournament as the board shows it: the groups, and one list of athletes with a cut line. */
export interface RankingBoard {
  /** Fixed pairs: the groups and the list are of pairs, and the best four go to the finals. */
  pairs: boolean;
  /** `qualification`: the groups decide who goes on (20 players); `overall`: the overall ranking decides (the rest). */
  kind: 'qualification' | 'overall';
  groups: BoardGroup[];
  /** Every athlete in the order of the race to the finals (the overall order, which the group cards follow). */
  list: BoardEntry[];
  /**
   * Mixed finals pairs (`usesMixedFinals` on a group tournament): the men and the women as two lists, each with its
   * own cut; null for every other board, where `list` is what decides the finals.
   */
  genders: GenderList[] | null;
  /** How many places reach the finals: the cut line is after this many rows (the sum of the genders' when split). */
  slots: number;
  /** Every group match has a score. */
  settled: boolean;
  /** No finals yet and the group stage is still open: the order changes with every score. */
  provisional: boolean;
  /** The finals exist and the group stage is over: the board folds into one row under the finals. */
  folded: boolean;
  leaderName: string;
  /** Group-stage matches with a score, and all of them. */
  matchesDone: number;
  matchesTotal: number;
  /** 20-player format: the places for the top two of every group, and for the best third places. 0 otherwise. */
  directSlots: number;
  thirdSlots: number;
  /** 20-player format: everybody by the plain standings (the groups do not decide it); null otherwise, where `list` is it. */
  individual: BoardEntry[] | null;
  /** Ties across the cut line that still need a draw; empty while the group stage is open (the order still moves). */
  cutTies: CutTie[];
}

/** What the viewer's own line says: where one athlete stands today. */
export interface BoardViewer {
  entry: BoardEntry;
  /** Inside the places that go to the finals today. */
  inside: boolean;
  /** The places that go on in the list the athlete is in (their gender's, when the board is split). */
  slots: number;
  /** 20-player format: a top-two place of the group, a best third place, or out; null for 24. */
  how: 'direct' | 'bestThird' | 'out' | null;
  matchesLeft: number;
}

/** The short name of a group: the last word of its name ("Grupo A" gives "A"). */
function groupShortName(name: string): string {
  return name.trim().split(/\s+/).pop() ?? name;
}

/** The board of a group tournament; null for the other formats and before the schedule exists. */
export function rankingBoard(state: TournamentState): RankingBoard | null {
  if (!usesRankingBoard(state) || !state.rounds.length || !state.groups?.length) return null;
  const { entries, slots, pairs } = decidingList(state);
  const split = !usesGroupQualification(state) && !pairs && usesMixedFinals(state);
  const genderLists = split
    ? (['male', 'female'] as const).map((gender) => ({ gender, ...decidingList(state, gender) }))
    : null;
  const settled = groupStageComplete(state);
  const field = usesGroupQualification(state) ? qualificationField(state) : null;
  const statuses = new Map(
    (field?.qualification.byGroup ?? []).flatMap((table) =>
      table.rows.map((row) => [row.standing.playerId, row.status] as const),
    ),
  );
  const groupNames = new Map(state.groups.map((group) => [group.id, group.name]));
  const groupIdOf = new Map(state.groups.flatMap((group) => group.playerIds.map((id) => [id, group.id] as const)));
  const overall = new Map(entries.map((row, index) => [row.playerId, index + 1] as const));
  const places = genderLists
    ? new Map(genderLists.flatMap((list) => list.entries.map((row, index) => [row.playerId, index + 1] as const)))
    : overall;
  const total = genderLists
    ? genderLists.reduce((sum, list) => sum + (list.slots ?? list.entries.length), 0)
    : (slots ?? entries.length);

  // Athletes the rules cannot separate, with some inside the cut and some outside, and no draw yet: the list shows
  // them in name order, but the draw decides. Only once the group stage is over; before that everybody is tied.
  const pairGroups = rankedPairGroups(state).map((group) => group.map((pair) => pair.standing));
  const pendingTies = field
    ? field.open
    : pairs
      ? openStandingTies(state, pairGroups, FINALIST_PAIRS)
      : openStandingTies(state, rankedStandingGroups(state), finalistPlaces(state));
  const cutTies: { ids: string[]; spots: number; gender?: PlayerGender | null }[] = !settled
    ? []
    : genderLists
      ? openTies(state)
          .filter((tie) => tie.spots < tie.players.length)
          .map((tie) => ({ ids: tie.players.map((row) => row.playerId), spots: tie.spots, gender: tie.gender }))
      : pendingTies.flatMap((tie) => {
          const tiePlaces = tie.map((row) => places.get(row.playerId) ?? 0);
          const inside = tiePlaces.filter((place) => place <= total).length;
          return inside > 0 && inside < tie.length ? [{ ids: tie.map((row) => row.playerId), spots: inside }] : [];
        });
  const tiedIds = new Set(cutTies.flatMap((tie) => tie.ids));

  const genders = new Map(state.players.map((player) => [player.id, player.gender ?? null] as const));
  const pairOf = new Map(fixedPairsOf(state).map((pair) => [pair[0], pair] as const));
  const entryOf = (row: PlayerStanding): BoardEntry => {
    const groupId = groupIdOf.get(row.playerId) ?? '';
    return {
      playerId: row.playerId,
      playerIds: pairs ? [...(pairOf.get(row.playerId) ?? [row.playerId])] : [row.playerId],
      name: row.name,
      gender: pairs ? null : (genders.get(row.playerId) ?? null),
      setsWon: row.setsWon,
      gameBalance: row.gameBalance,
      matchesPlayed: row.matchesPlayed,
      scheduled: scheduledGroupMatches(state, row.playerId),
      place: places.get(row.playerId) ?? 0,
      group: groupShortName(groupNames.get(groupId) ?? ''),
      groupPlace: field?.groupOf.get(row.playerId)?.place ?? null,
      status: settled ? (statuses.get(row.playerId) ?? null) : null,
      tied: tiedIds.has(row.playerId),
    };
  };
  const byId = new Map(entries.map((row) => [row.playerId, entryOf(row)] as const));
  const list = entries.map((row) => byId.get(row.playerId)!);
  const byGender: GenderList[] | null =
    genderLists?.map((one) => ({
      gender: one.gender,
      entries: one.entries.map((row) => byId.get(row.playerId)!),
      slots: one.slots ?? one.entries.length,
      cutTies: cutTies
        .filter((tie) => tie.gender === one.gender)
        .map((tie) => ({ count: tie.ids.length, spots: tie.spots })),
    })) ?? null;

  const groups = state.groups.map((group): BoardGroup => {
    // In fixed pairs a group lists its pairs (each is one entry of the list); otherwise its athletes.
    const ids = pairs ? (group.fixedPairs ?? []).map((pair) => pair[0]) : group.playerIds;
    const members = ids.map((id) => byId.get(id)).filter((entry): entry is BoardEntry => !!entry);
    // The 20-player format orders a group by its own rules (head-to-head, draws); the others follow the overall place.
    members.sort(
      (a, b) => (a.groupPlace ?? overall.get(a.playerId) ?? 0) - (b.groupPlace ?? overall.get(b.playerId) ?? 0),
    );
    return { id: group.id, name: group.name, entries: members };
  });

  const directSlots = field ? Math.min(total, 2 * state.groups.length) : 0;
  const matches = state.rounds.flatMap((round) => round.matches);
  const individual = field
    ? rankedStandingGroups(state)
        .flat()
        .map((row, index) => ({ ...byId.get(row.playerId)!, place: index + 1, tied: false }))
    : null;

  return {
    pairs,
    kind: field ? 'qualification' : 'overall',
    groups,
    list,
    genders: byGender,
    slots: total,
    matchesDone: matches.filter(isScored).length,
    matchesTotal: matches.length,
    directSlots,
    thirdSlots: field ? total - directSlots : 0,
    individual,
    cutTies: cutTies.map((tie) => ({ count: tie.ids.length, spots: tie.spots })),
    settled,
    provisional: !state.finals && !settled,
    folded: !!state.finals && settled,
    leaderName: list[0]?.name ?? '',
  };
}

/** Where one athlete stands today, for the viewer's own line; null when the athlete is not in the board. */
export function boardViewer(board: RankingBoard, playerId: string): BoardViewer | null {
  const entry = board.list.find((candidate) => candidate.playerIds.includes(playerId));
  if (!entry) return null;
  const slots = board.genders?.find((one) => one.gender === entry.gender)?.slots ?? board.slots;
  const inside = entry.place <= slots;
  const how = board.kind === 'overall' ? null : !inside ? 'out' : (entry.groupPlace ?? 0) <= 2 ? 'direct' : 'bestThird';
  return { entry, inside, slots, how, matchesLeft: Math.max(0, entry.scheduled - entry.matchesPlayed) };
}
