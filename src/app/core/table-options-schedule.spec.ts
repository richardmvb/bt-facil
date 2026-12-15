import { describe, expect, it, vi } from 'vitest';
import { tableOptions, tableSizes, withTableOption, withTableSize } from '../domain/tournament-setup/table-options';
import { withDoublesFormat } from '../domain/tournament-setup/setup-rules';
import { groupSizeOf, usesSingleRotation } from '../domain/tournament-view/format';
import { seededRandom } from '../testing/seeded-random';
import { tournamentState } from '../testing/tournament-state';
import { GroupScheduleService } from './group-schedule.service';
import type { DoublesFormat, Player } from './models';
import { ScheduleService } from './schedule.service';

vi.setConfig({ testTimeout: 60_000 });

const roster = (size: number, mixed: boolean): Player[] =>
  Array.from({ length: size }, (_, index) => ({
    id: `p${index + 1}`,
    name: `Jogador ${index + 1}`,
    ...(mixed ? { gender: index < size / 2 ? ('male' as const) : ('female' as const) } : {}),
  }));

/** Every table the cards screen can offer must be one the schedulers can draw, with the rounds the card promises. */
describe('every table option can be drawn', () => {
  for (const format of ['open', 'mixed'] as DoublesFormat[]) {
    const start = withDoublesFormat(tournamentState(), format);
    for (const size of tableSizes(start)) {
      it(`${format} ${size}`, () => {
        const sized = withTableSize(start, size);
        const mixed = format === 'mixed';
        for (const option of tableOptions(sized)) {
          const state = withTableOption(sized, option);
          const players = roster(size, mixed);
          if (state.tournamentMode === 'groups') {
            const fixedPairs: [string, string][] = mixed
              ? Array.from({ length: size / 2 }, (_, i) => [players[i].id, players[size / 2 + i].id])
              : Array.from({ length: size / 2 }, (_, i) => [players[i * 2].id, players[i * 2 + 1].id]);
            const service = new GroupScheduleService();
            service.random = seededRandom(7);
            const schedule = service.generate(
              players,
              state.groupFormat ?? 'rotating',
              fixedPairs,
              mixed,
              groupSizeOf(state),
            );
            expect(schedule.rounds, option.id).toHaveLength(option.rounds);
          } else {
            const service = new ScheduleService();
            service.random = seededRandom(7);
            const rounds = service.generate(
              players,
              size,
              state.courts,
              state.roundCount,
              mixed,
              usesSingleRotation(state) ? 'single' : undefined,
            );
            expect(rounds, option.id).toHaveLength(option.rounds);
          }
        }
      });
    }
  }
});
