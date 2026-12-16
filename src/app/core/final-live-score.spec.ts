import { TestBed } from '@angular/core/testing';
import { provideBrowserAdapters } from './adapters/browser/provide-browser-adapters';
import { beforeEach, describe, expect, it } from 'vitest';
import { calculateFinalLiveScore, finalLiveMatchScore, finalLiveMoment, type FinalLivePoint } from './final-live-score';
import { FinalsService } from './finals.service';
import type { FinalMatchKind, FinalStage, Match, PlayerStanding, TournamentState } from './models';
import { ShareCardService } from './share-card.service';
import { StorageService } from './storage.service';
import { translocoTesting } from '../testing/transloco-testing';

/** A point sequence from a string of 'A' and 'B'. */
function sequence(text: string): FinalLivePoint[] {
  return [...text] as FinalLivePoint[];
}
function game(points: FinalLivePoint[], side: FinalLivePoint): void {
  points.push(...Array<FinalLivePoint>(4).fill(side));
}
function tiedSet(): FinalLivePoint[] {
  const points: FinalLivePoint[] = [];
  for (let index = 0; index < 12; index++) game(points, index % 2 ? 'B' : 'A');
  return points;
}
function standing(playerId: string): PlayerStanding {
  return {
    playerId,
    name: playerId,
    setsWon: 0,
    gamesFor: 0,
    gamesAgainst: 0,
    gameBalance: 0,
    rests: 0,
    matchesPlayed: 0,
  };
}
function finalMatch(stage: FinalStage, kind: FinalMatchKind): Match {
  const match = stage.matches.find((item) => item.finalKind === kind);
  if (!match) throw new Error(`Final sem partida ${kind}.`);
  return match;
}
/** Results come from the private `playerResults`; a typed view keeps the test honest about what it calls. */
function finalResult(cards: ShareCardService, state: TournamentState, playerId: string) {
  const view = cards as unknown as {
    playerResults(state: TournamentState, playerId: string): { label: string; won: boolean | null; score: string }[];
  };
  return view.playerResults(state, playerId).find((result) => result.label === 'Final');
}
function fixture(): { service: FinalsService; state: TournamentState & { finals: FinalStage } } {
  const players = Array.from({ length: 8 }, (_, index) => ({ id: `p${index}`, name: `Jogador ${index}` }));
  const service = TestBed.inject(FinalsService);
  return {
    service,
    state: {
      version: 1,
      name: 'Final',
      size: 8,
      courts: 2,
      gamesToWin: 4,
      roundCount: 7,
      createdAt: '2026-11-08T10:00:00Z',
      players,
      rounds: [],
      finals: service.create(players.map((player) => standing(player.id))),
    },
  };
}

describe('final live score', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [translocoTesting()], providers: [provideBrowserAdapters()] });
  });

  it('40–40 é ponto decisivo sem vantagem', () => {
    const points = sequence('AAABBB');
    expect(calculateFinalLiveScore(points).pointsA).toBe('40');
    expect(calculateFinalLiveScore(points).pointsB).toBe('40');
    const score = calculateFinalLiveScore([...points, 'B']);
    expect(score.gamesA).toBe(0);
    expect(score.gamesB).toBe(1);
    expect(score.pointsA).toBe('0');
    expect(score.pointsB).toBe('0');
  });

  it('set termina em 6–4 ou 7–5, sem encerrar em 6–5', () => {
    const points: FinalLivePoint[] = [];
    for (let index = 0; index < 10; index++) game(points, index % 2 ? 'B' : 'A');
    game(points, 'A');
    expect(calculateFinalLiveScore(points).winner).toBe(null);
    expect(calculateFinalLiveScore(points).gamesA).toBe(6);
    game(points, 'A');
    expect(calculateFinalLiveScore(points).winner).toBe(1);
    expect(finalLiveMatchScore(calculateFinalLiveScore(points))).toStrictEqual({
      scoreA: 7,
      scoreB: 5,
      tieBreakA: null,
      tieBreakB: null,
    });
    const sixFour: FinalLivePoint[] = [];
    for (let index = 0; index < 4; index++) {
      game(sixFour, 'A');
      game(sixFour, 'B');
    }
    game(sixFour, 'A');
    game(sixFour, 'A');
    expect(calculateFinalLiveScore(sixFour).winner).toBe(1);
    expect(calculateFinalLiveScore(sixFour).gamesA).toBe(6);
    expect(() => calculateFinalLiveScore([...sixFour, 'A'])).toThrow(/inválida/);
  });

  it('tie-break em 6–6 exige sete pontos e dois de diferença, inclusive ao desfazer', () => {
    const points = tiedSet();
    let score = calculateFinalLiveScore(points);
    expect(score.tieBreak).toBe(true);
    expect(score.gamesA).toBe(6);
    expect(score.gamesB).toBe(6);
    points.push(...sequence('ABABABABABAB'));
    score = calculateFinalLiveScore(points);
    expect(score.winner).toBe(null);
    expect(score.tieBreakA).toBe(6);
    expect(score.tieBreakB).toBe(6);
    points.push('A', 'A');
    score = calculateFinalLiveScore(points);
    expect(score.winner).toBe(1);
    expect(finalLiveMatchScore(score)).toStrictEqual({ scoreA: 7, scoreB: 6, tieBreakA: 8, tieBreakB: 6 });
    expect(calculateFinalLiveScore(points.slice(0, -1)).winner).toBe(null);
    expect(calculateFinalLiveScore(points.slice(0, -1)).tieBreakA).toBe(7);
    expect(() => calculateFinalLiveScore([...points, 'B'])).toThrow(/inválida/);
  });

  it('a dupla 2 pode vencer o tie-break e desfazer reabre o set', () => {
    const points = tiedSet();
    points.push(...sequence('ABABABABABABBB'));
    const score = calculateFinalLiveScore(points);
    expect(score.winner).toBe(2);
    expect(finalLiveMatchScore(score)).toStrictEqual({ scoreA: 6, scoreB: 7, tieBreakA: 6, tieBreakB: 8 });
    expect(calculateFinalLiveScore(points.slice(0, -1)).winner).toBe(null);
    expect(() => calculateFinalLiveScore(sequence('X'))).toThrow(/inválida/);
  });

  it('o pódio exige a final e o terceiro lugar, sem alterar a disputa de terceiro', () => {
    const { service, state } = fixture();
    const championship = finalMatch(state.finals, 'championship');
    const third = finalMatch(state.finals, 'third-place');
    const points = tiedSet();
    points.push(...sequence('ABABABABABABAA'));
    championship.livePoints = points;
    Object.assign(championship, finalLiveMatchScore(calculateFinalLiveScore(points)));
    expect(service.winnerSide(championship)).toBe(1);
    expect(service.updatePodium(state.finals).complete).toBe(false);
    third.scoreA = 4;
    third.scoreB = 6;
    const final = service.updatePodium(state.finals);
    expect(final.complete).toBe(true);
    expect(service.winnerSide(third)).toBe(2);
    expect(finalMatch(final, 'third-place').livePoints).toBeUndefined();
    expect(final.podiumPlayerIds.slice(0, 2)).toStrictEqual(championship.teamA);
    state.finals = final;
    const cards = TestBed.inject(ShareCardService);
    const winner = finalResult(cards, state, championship.teamA[0]);
    const runnerUp = finalResult(cards, state, championship.teamB[0]);
    expect(winner?.won).toBe(true);
    expect(runnerUp?.won).toBe(false);
    expect(winner?.score).toMatch(/7 × 6 \(8–6\)/);
  });

  it('backup preserva o ponto a ponto e rejeita histórico inconsistente ou na disputa de terceiro', () => {
    const { state } = fixture();
    const championship = finalMatch(state.finals, 'championship');
    const livePoints = sequence('AAABBB');
    championship.livePoints = livePoints;
    Object.assign(championship, finalLiveMatchScore(calculateFinalLiveScore(livePoints)));
    const storage = TestBed.inject(StorageService);
    const parsed = storage.parseTournament(JSON.stringify(state));
    expect(parsed?.finals?.matches[0].livePoints).toStrictEqual(livePoints);
    const invalid = structuredClone(state);
    invalid.finals.matches[0].scoreA = 6;
    expect(storage.parseTournament(JSON.stringify(invalid))).toBeNull();
    const third = structuredClone(state);
    third.finals.matches[1].livePoints = [];
    expect(storage.parseTournament(JSON.stringify(third))).toBeNull();
    const afterWinner = structuredClone(state);
    const complete = tiedSet();
    complete.push(...sequence('AAAAAAAA'));
    afterWinner.finals.matches[0].livePoints = complete;
    expect(storage.parseTournament(JSON.stringify(afterWinner))).toBeNull();
    const longTie = tiedSet();
    for (let index = 0; index < 99; index++) longTie.push('A', 'B');
    longTie.push('A', 'A');
    championship.livePoints = longTie;
    Object.assign(championship, finalLiveMatchScore(calculateFinalLiveScore(longTie)));
    expect(championship.tieBreakA).toBe(101);
    expect(storage.parseTournament(JSON.stringify(state))).toBeTruthy();
  });

  it('alterar as semifinais limpa os pontos de uma final com outras duplas', () => {
    const { service } = fixture();
    const men = Array.from({ length: 8 }, (_, index) => standing(`m${index}`));
    const women = Array.from({ length: 8 }, (_, index) => standing(`w${index}`));
    const stage = service.createMixedBracket(men, women);
    const championship = finalMatch(stage, 'championship');
    championship.teamA = ['m0', 'w0'];
    championship.teamB = ['m1', 'w1'];
    championship.livePoints = ['A'];
    championship.scoreA = 0;
    championship.scoreB = 0;
    const updated = finalMatch(service.updatePodium(stage), 'championship');
    expect(updated.livePoints).toBeUndefined();
    expect(updated.scoreA).toBeNull();
    expect(updated.scoreB).toBeNull();
  });
});

describe('finalLiveMoment', () => {
  const pts = sequence;
  const won = (side: 'A' | 'B') => side.repeat(4);

  it('has no banner at the start of a game', () => {
    expect(finalLiveMoment(pts(''))).toEqual({ banner: null, side: null, run: { side: null, count: 0 } });
    expect(finalLiveMoment(pts('A')).banner).toBeNull();
  });

  it('calls a game point for the side that is a point from the game', () => {
    expect(finalLiveMoment(pts('AAA'))).toMatchObject({ banner: 'gamePoint', side: 'A' });
    expect(finalLiveMoment(pts('BBB'))).toMatchObject({ banner: 'gamePoint', side: 'B' });
  });

  it('calls the deciding point at 40-40, for both sides', () => {
    expect(finalLiveMoment(pts('AAABBB'))).toMatchObject({ banner: 'decidingPoint', side: null });
  });

  it('calls a match point when one more point wins the set', () => {
    const fiveZero = won('A').repeat(5);
    expect(finalLiveMoment(pts(fiveZero + 'AAA'))).toMatchObject({ banner: 'matchPoint', side: 'A' });
    expect(finalLiveMoment(pts(fiveZero)).banner).toBeNull();
  });

  it('calls the tie-break at 6-6, and a match point inside it', () => {
    const sixAll = (won('A') + won('B')).repeat(5) + won('A') + won('B');
    expect(calculateFinalLiveScore(pts(sixAll)).tieBreak).toBe(true);
    expect(finalLiveMoment(pts(sixAll))).toMatchObject({ banner: 'tieBreak', side: null });
    expect(finalLiveMoment(pts(sixAll + 'AAAAAA'))).toMatchObject({ banner: 'matchPoint', side: 'A' });
  });

  it('has no banner once the match is over', () => {
    expect(finalLiveMoment(pts(won('A').repeat(6))).banner).toBeNull();
  });

  it('counts the run of trailing points won by the same side', () => {
    expect(finalLiveMoment(pts('ABBB')).run).toEqual({ side: 'B', count: 3 });
    expect(finalLiveMoment(pts('AABA')).run).toEqual({ side: 'A', count: 1 });
  });
});

describe('the professional final point by point', () => {
  const games = (side: FinalLivePoint, count: number): FinalLivePoint[] =>
    Array.from({ length: count }, () => Array<FinalLivePoint>(4).fill(side)).flat();
  const oneAll = [...games('A', 6), ...games('B', 6)];

  it('ends at two sets and keeps each set', () => {
    const score = calculateFinalLiveScore([...games('A', 6), ...games('B', 2), ...games('A', 6)], true);
    expect(score).toMatchObject({ winner: 1, setsA: 2, setsB: 0 });
    expect(score.sets).toEqual([
      { a: 6, b: 0, tieBreakA: null, tieBreakB: null },
      { a: 6, b: 2, tieBreakA: null, tieBreakB: null },
    ]);
    expect(() => calculateFinalLiveScore([...games('A', 12), 'A'], true)).toThrow();
  });

  it('shows the set in play after the sets already won', () => {
    const score = calculateFinalLiveScore([...games('A', 6), ...games('B', 2)], true);
    expect(score).toMatchObject({ winner: null, setsA: 1, setsB: 0, gamesA: 0, gamesB: 2 });
    expect(score.sets).toEqual([
      { a: 6, b: 0, tieBreakA: null, tieBreakB: null },
      { a: 0, b: 2, tieBreakA: null, tieBreakB: null },
    ]);
    expect(calculateFinalLiveScore([...games('A', 6)], true).sets).toHaveLength(1);
  });

  it('records the tie-break of a set', () => {
    const tieBreak = [...tiedSet(), ...Array<FinalLivePoint>(7).fill('B')];
    const score = calculateFinalLiveScore(tieBreak, true);
    expect(score.sets?.[0]).toEqual({ a: 6, b: 7, tieBreakA: 0, tieBreakB: 7 });
    expect(score).toMatchObject({ setsA: 0, setsB: 1, winner: null });
  });

  it('plays a super tie-break to 10 with two points of lead at one set all', () => {
    const at = (a: number, b: number) =>
      calculateFinalLiveScore(
        [
          ...oneAll,
          ...Array<FinalLivePoint>(9).fill('A'),
          ...Array<FinalLivePoint>(9).fill('B'),
          ...Array<FinalLivePoint>(a - 9).fill('A'),
          ...Array<FinalLivePoint>(b - 9).fill('B'),
        ],
        true,
      );
    expect(at(9, 9)).toMatchObject({ winner: null, tieBreak: true, tieBreakA: 9, tieBreakB: 9 });
    expect(at(10, 9).winner).toBeNull();
    expect(at(10, 10).winner).toBeNull();
    const won = at(11, 9);
    expect(won).toMatchObject({ winner: 1, setsA: 2, setsB: 1 });
    expect(won.sets?.[2]).toEqual({ a: 11, b: 9 });
    expect(finalLiveMatchScore(won)).toMatchObject({ scoreA: 2, scoreB: 1, tieBreakA: null, tieBreakB: null });
  });

  it('calls a game point, not a match point, when one more point only wins the first set', () => {
    const points = [...games('A', 5), 'A', 'A', 'A'] as FinalLivePoint[];
    expect(finalLiveMoment(points, true)).toMatchObject({ banner: 'gamePoint', side: 'A' });
    expect(finalLiveMoment([...games('A', 6), ...games('A', 5), 'A', 'A', 'A'], true)).toMatchObject({
      banner: 'matchPoint',
      side: 'A',
    });
  });

  it('is saved with its sets, and a backup with other sets is rejected', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [translocoTesting()], providers: [provideBrowserAdapters()] });
    const { state } = fixture();
    const championship = finalMatch(state.finals, 'championship');
    const points = [...games('A', 6), ...games('B', 2)];
    Object.assign(
      championship,
      { bestOf: 3, livePoints: points },
      finalLiveMatchScore(calculateFinalLiveScore(points, true)),
    );
    const storage = TestBed.inject(StorageService);
    expect(storage.parseTournament(JSON.stringify(state))?.finals?.matches[0].sets).toHaveLength(2);
    const tampered = structuredClone(state);
    tampered.finals.matches[0].sets = [{ a: 6, b: 0 }];
    expect(storage.parseTournament(JSON.stringify(tampered))).toBeNull();
  });
});
