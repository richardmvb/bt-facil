import { render, screen } from '@testing-library/angular';
import { describe, expect, it } from 'vitest';
import sharedPtBr from '../../../../../public/i18n/shared/pt-BR.json';
import tournamentPtBr from '../../../../../public/i18n/tournament/pt-BR.json';
import type { TournamentState } from '../../../core/models';
import { historyRounds, spotlightRound } from '../../../domain/tournament-view/rounds';
import { match, namedPlayers, round, tournamentState } from '../../../testing/tournament-state';
import { translocoTesting } from '../../../testing/transloco-testing';
import { GuestRoundsComponent } from './guest-rounds.component';

const rounds = [
  round(1, [match('a', ['p1', 'p2'], ['p3', 'p4'], 4, 1)]),
  round(2, [match('b', ['p1', 'p3'], ['p2', 'p4'])]),
];
const finals = { matches: [], complete: false, podiumPlayerIds: [] };

async function show(state: TournamentState, spotlight = spotlightRound(state.rounds)) {
  await render(GuestRoundsComponent, {
    imports: [translocoTesting({ 'shared/pt-BR': sharedPtBr, 'tournament/pt-BR': tournamentPtBr })],
    inputs: { state, spotlight, history: historyRounds(state.rounds, spotlight), players: state.players },
  });
}

describe('GuestRoundsComponent: an early finish', () => {
  it('marks the matches that were cancelled, apart from the played one and the one to be played', async () => {
    await show(tournamentState({ players: namedPlayers(4), rounds, earlyFinish: true, finals }), null);
    expect(screen.getByText('ENCERRAMENTO ANTECIPADO')).toBeTruthy();
    expect(screen.getByText('CANCELADA')).toBeTruthy();
    expect(screen.getAllByText('ENCERRADA')).toHaveLength(2);
    expect(screen.queryByText('AGUARDANDO')).toBeNull();
    expect(screen.queryByText('EM QUADRA AGORA')).toBeNull();
  });

  it('keeps the match to be played as it was while the finals do not exist', async () => {
    await show(tournamentState({ players: namedPlayers(4), rounds, earlyFinish: true }));
    expect(screen.getByText('EM QUADRA AGORA')).toBeTruthy();
    expect(screen.queryByText('CANCELADA')).toBeNull();
  });
});
