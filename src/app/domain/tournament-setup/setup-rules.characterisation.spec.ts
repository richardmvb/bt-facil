import { describe, expect, it } from 'vitest';
import type { DoublesFormat, GroupFormat, TournamentMode, TournamentSize } from '../../core/models';
import { textHash as hash } from '../../testing/text-hash';
import { newTournament, availableCourts, availableGamesToWin, availableSizes, requiredRounds } from './setup-rules';

/**
 * What the setup rules allow today for every combination of choices, as one text. The Super misto 12 and 16 work adds
 * options for mixed Super 12 and the new size 16, and must not change anything listed here (size 16 is left out of the
 * list of sizes, because it is the one addition).
 */
function matrix(): string {
  const lines: string[] = [];
  const sizes: TournamentSize[] = [8, 10, 12, 20, 24];
  const modes: TournamentMode[] = ['super', 'groups'];
  const formats: GroupFormat[] = ['rotating', 'fixed'];
  const doubles: DoublesFormat[] = ['open', 'mixed'];
  for (const tournamentMode of modes) {
    for (const groupFormat of formats) {
      for (const doublesFormat of doubles) {
        for (const size of sizes) {
          for (const courts of [1, 2, 3, 4, 5, 6]) {
            const state = {
              ...newTournament('2026-01-01T00:00:00.000Z'),
              tournamentMode,
              groupFormat,
              doublesFormat,
              size,
              courts,
            };
            lines.push(
              [
                tournamentMode,
                groupFormat,
                doublesFormat,
                size,
                courts,
                availableSizes(state)
                  .filter((available) => (available as number) !== 16)
                  .join(','),
                availableCourts(state).join(','),
                availableGamesToWin(state).join(','),
                requiredRounds(state),
              ].join('|'),
            );
          }
        }
      }
    }
  }
  return lines.join('\n');
}

describe('setup rules of the existing formats are unchanged', () => {
  it('sizes, courts, games and rounds for every combination of choices', () => {
    expect(hash(matrix())).toBe('3bb4348b');
  });
});
