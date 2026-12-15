import { describe, expect, it } from 'vitest';
import { rankingBoard } from '../domain/tournament-view/ranking-board';
import { createStandingsMemo } from '../domain/tournament-view/standings';
import { tvRankingLayout } from '../domain/tournament-view/tv-ranking';
import { mixedSuper12 } from '../testing/mixed-super';
import { FinalsService } from './finals.service';

describe('the TV finals preview', () => {
  it('shows the same final the organizer will draw, with a recorded tie draw inside the top 4', () => {
    const undrawn = mixedSuper12([
      [6, 2],
      [6, 2],
      [6, 2],
    ]);
    const winners = createStandingsMemo()(undrawn)
      .male.filter((row) => row.setsWon === 1)
      .map((row) => row.playerId);
    const womenWinners = createStandingsMemo()(undrawn)
      .female.filter((row) => row.setsWon === 1)
      .map((row) => row.playerId);
    const state = mixedSuper12(
      [
        [6, 2],
        [6, 2],
        [6, 2],
      ],
      [
        { playerIds: winners, order: [...winners].reverse(), createdAt: '2026-12-15T10:00:00.000Z' },
        { playerIds: womenWinners, order: [...womenWinners].reverse(), createdAt: '2026-12-15T10:00:00.000Z' },
      ],
    );
    const { layout, standings } = {
      layout: tvRankingLayout(state, rankingBoard(state), createStandingsMemo()(state)),
      standings: createStandingsMemo()(state),
    };

    const stage = new FinalsService().createMixedDirect(standings.male, standings.female);
    const [final, third] = [stage.matches[0], stage.matches[1]];
    expect(layout.preview?.final.map((pair) => pair.playerIds)).toEqual([final.teamA, final.teamB]);
    expect(layout.preview?.thirdPlace.map((pair) => pair.playerIds)).toEqual([third.teamA, third.teamB]);
    expect(layout.preview?.final.some((pair) => pair.pending)).toBe(false);
    expect(layout.columns[0].rows.slice(0, 4).map((row) => row.id)).toEqual(
      standings.male.slice(0, 4).map((row) => row.playerId),
    );
    // The athletes who lost still share places 4 to 6: only the 4th pair depends on that draw.
    expect(layout.columns[0].rows.slice(0, 3).some((row) => row.tied)).toBe(false);
    expect(layout.preview?.thirdPlace.map((pair) => pair.pending)).toEqual([false, true]);
  });
});
