import { describe, expect, it } from 'vitest';
import type { TournamentState } from '../../core/models';
import { newTournament, withMixedFinalPairs } from '../tournament-setup/setup-rules';
import {
  finalistPlaces,
  mixedFinalistCount,
  offersFinalsFormatChoice,
  offersFinalsPairing,
  usesKnockoutFinals,
  usesMixedFinalBracket,
  usesOpenKnockout,
  usesOpenSemifinals,
  usesSemifinalFinals,
} from './format';

const base = newTournament('2026-12-16T00:00:00.000Z');
const open = (patch: Partial<TournamentState>): TournamentState => ({ ...base, doublesFormat: 'open', ...patch });
const mixed = (patch: Partial<TournamentState>): TournamentState =>
  withMixedFinalPairs({ ...base, doublesFormat: 'mixed', ...patch });

describe('the finals format chosen when the rounds end', () => {
  it('is offered with 16 athletes or more, never to Grupos 20, fixed pairs or an unstamped mixed tournament', () => {
    expect(offersFinalsFormatChoice(open({ size: 16, courts: 2 }))).toBe(true);
    expect(offersFinalsFormatChoice(open({ size: 24, courts: 6 }))).toBe(true);
    expect(offersFinalsFormatChoice(open({ size: 24, tournamentMode: 'groups' }))).toBe(true);
    expect(offersFinalsFormatChoice(mixed({ size: 16, courts: 2 }))).toBe(true);
    expect(offersFinalsFormatChoice(mixed({ size: 24, tournamentMode: 'groups' }))).toBe(true);
    for (const size of [8, 10, 12] as const) expect(offersFinalsFormatChoice(open({ size }))).toBe(false);
    expect(offersFinalsFormatChoice(open({ size: 20, tournamentMode: 'groups' }))).toBe(false);
    expect(offersFinalsFormatChoice(open({ size: 24, tournamentMode: 'groups', groupFormat: 'fixed' }))).toBe(false);
    expect(offersFinalsFormatChoice({ ...base, doublesFormat: 'mixed', size: 24, courts: 6 })).toBe(false);
  });

  it('is direct with no choice made, and the knockout takes the overall top 16 in open', () => {
    const super24 = open({ size: 24, courts: 6 });
    expect(usesKnockoutFinals(super24)).toBe(false);
    expect(finalistPlaces(super24)).toBe(8);
    const knockout = { ...super24, finalsFormat: 'knockout' as const };
    expect(usesOpenKnockout(knockout)).toBe(true);
    expect(usesMixedFinalBracket(knockout)).toBe(false);
    expect(finalistPlaces(knockout)).toBe(16);
    expect(finalistPlaces({ ...super24, finalsFormat: 'direct' })).toBe(8);
  });

  it('in mixed, the knockout is the 8 + 8 bracket, per gender', () => {
    const knockout = mixed({ size: 16, courts: 2, finalsFormat: 'knockout' });
    expect(usesMixedFinalBracket(knockout)).toBe(true);
    expect(usesOpenKnockout(knockout)).toBe(false);
    expect(mixedFinalistCount(knockout)).toBe(8);
    expect(mixedFinalistCount({ ...knockout, finalsFormat: 'direct' })).toBe(4);
  });

  it('is ignored where it is not offered, and the Super 24 mixed early finals keep their setup choice until one is made', () => {
    expect(usesKnockoutFinals(open({ size: 12, finalsFormat: 'knockout' }))).toBe(false);
    const early = mixed({ size: 24, courts: 3, earlyFinalsEnabled: true });
    expect(usesMixedFinalBracket(early)).toBe(true);
    expect(usesMixedFinalBracket({ ...early, mixedFinalFormat: 'direct' })).toBe(false);
    expect(usesMixedFinalBracket({ ...early, mixedFinalFormat: 'direct', finalsFormat: 'knockout' })).toBe(true);
    expect(usesMixedFinalBracket({ ...early, finalsFormat: 'direct' })).toBe(false);
  });

  it('lets the organizer pick the pairing for Grupos 20 and an open tournament that can have a knockout', () => {
    expect(offersFinalsPairing(open({ size: 20, tournamentMode: 'groups' }))).toBe(true);
    expect(offersFinalsPairing(open({ size: 24, courts: 6 }))).toBe(true);
    expect(offersFinalsPairing(open({ size: 12 }))).toBe(false);
    expect(offersFinalsPairing(mixed({ size: 24, courts: 6 }))).toBe(false);
  });
});

describe('the semifinal and final choice', () => {
  it('keeps the finalists at 8 (4 per gender in mixed) and is neither knockout', () => {
    const semis = open({ size: 16, courts: 2, finalsFormat: 'semis' });
    expect(usesSemifinalFinals(semis)).toBe(true);
    expect(usesOpenSemifinals(semis)).toBe(true);
    expect(usesKnockoutFinals(semis)).toBe(false);
    expect(usesOpenKnockout(semis)).toBe(false);
    expect(finalistPlaces(semis)).toBe(8);
    expect(offersFinalsPairing(semis)).toBe(true);
    const mixedSemis = mixed({ size: 16, courts: 2, finalsFormat: 'semis' });
    expect(usesSemifinalFinals(mixedSemis)).toBe(true);
    expect(usesOpenSemifinals(mixedSemis)).toBe(false);
    expect(usesMixedFinalBracket(mixedSemis)).toBe(false);
    expect(mixedFinalistCount(mixedSemis)).toBe(4);
  });

  it('is ignored where the choice is not offered', () => {
    expect(usesSemifinalFinals(open({ size: 12, finalsFormat: 'semis' }))).toBe(false);
  });
});
