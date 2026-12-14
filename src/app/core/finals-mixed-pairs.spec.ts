import { describe, expect, it } from 'vitest';
import { createStandingsMemo } from '../domain/tournament-view/standings';
import { mixedGroups24State, strongerPairWins } from '../testing/groups20';
import { FinalsService } from './finals.service';

const finals = new FinalsService();

describe('the finals of a mixed rotating group tournament', () => {
  it('the finals pairs are one man and one woman, and an unstamped state keeps the overall top 8', () => {
    // Strength grows with the player number, so the overall top 8 pairs two athletes of one gender.
    const played = mixedGroups24State(2, strongerPairWins);
    const view = createStandingsMemo()({ ...played, mixedFinalPairs: 'perGender' });
    const genderOf = new Map(played.players.map((player) => [player.id, player.gender]));
    const pairs = (stage: ReturnType<typeof finals.create>) => stage.matches.flatMap((one) => [one.teamA, one.teamB]);
    const perGender = finals.createMixedDirect(view.male, view.female);
    for (const pair of pairs(perGender)) expect(new Set(pair.map((id) => genderOf.get(id))).size).toBe(2);
    const overall = finals.create(createStandingsMemo()(played).all);
    expect(pairs(overall).some((pair) => genderOf.get(pair[0]) === genderOf.get(pair[1]))).toBe(true);
  });
});
