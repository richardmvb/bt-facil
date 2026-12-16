# Plan: open Super 16 and the finals format chosen at the end

Two requests from the owner (2026-12-16):

1. A Super 16 for all men or all women (the "open" doubles format). Today size 16 exists only for mixed.
2. When the rounds end, the organizer chooses the finals: a direct final (final and 3rd place) or quarterfinals, semifinals and final. They may change their mind until a final has a score.

## 1. Why the open Super 16 did not exist

It was out of scope on purpose: [the spec](spec-super-misto-12-e-16.md) only asked for mixed 12 and 16. So `availableSizes` offers 16 only for mixed super ([setup-rules.ts](../src/app/domain/tournament-setup/setup-rules.ts)), and `ScheduleService.generate` only knows 16 as a mixed single rotation ([schedule.service.ts](../src/app/core/schedule.service.ts)). Nothing technical blocks it: `singleRotationRounds` ([single-rotation-schedule.ts](../src/app/core/single-rotation-schedule.ts)) takes a list of partner rounds and never reads a gender.

## 2. Owner decisions

| #   | Question                              | Decision                                                                                                                                    |
| --- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | "Singles (man or woman)"              | Open doubles: 16 men or 16 women, in pairs, partners rotating                                                                               |
| 2   | Open Super 16 table                   | Short table only: 8 matches each, 8 different partners; 16 rounds on 2 courts, 11 on 3                                                      |
| 3   | Pairs of an open knockout             | The organizer chooses: crossed (1+3, 2+4, 5+7, ...) or seeded draw (the 8 best head a pair, partners drawn from 9 to 16), as Grupos 20 does |
| 4   | Tournaments of 8 to 12 athletes       | No choice, keep today's direct finals                                                                                                       |
| 5   | Fixed pairs 24                        | No choice, keep 1st vs 2nd and 3rd vs 4th                                                                                                   |
| 6   | Change of mind after the finals exist | Allowed until a final match has a score: the finals are thrown away (with a confirmation) and the choice shows again                        |
| 7   | Knockout when all 16 go on (size 16)  | Offered; the rounds only decide the seeds and pairs, and the ranking says everybody goes on                                                 |

## 3. PR 1: open Super 16 (short table)

1. `format.ts`: a new `isOpenSuper16(state)` (super, open, size 16) and `usesShortTable(state)` (`usesSingleRotation` or `isOpenSuper16`). `usesSingleRotation` keeps its meaning (mixed only), because it also turns on the finals per gender (`usesMixedFinals`).
2. The table shape reads `usesShortTable`: `availableCourts` (`[2, 3]`), `requiredRounds` (16 or 11), `estimatedDuration`, `describe` in `table-options.ts` (8 matches per athlete), `withTableGames` (6 games), the draw in `TournamentLifecycle.generateSchedule` (passes `'single'`), and the Ajustes rules and equity rounds (`TournamentStore.singleRotation`).
3. `setup-rules.ts`: open super sizes become `[8, 10, 12, 16, 24]`.
4. `ScheduleService.generate`: no longer forces `mixed` for `'single'`. Open: the partner rounds are the first `size / 2` rounds of `createPartnerRounds` (the players are shuffled first, so which 8 of the 15 does not matter). `validateSchedule` already skips the gender check for open and allows one meeting per partner pair.
5. Finals are unchanged for open: the top 8 overall, `finals.create`.
6. Text (pt-BR): open versions of the wizard notes (`setup` scope `rotation.super16*`) and the Ajustes rules (`organizer` scope `rules.singleRotation16*`). The current ones say "uma com cada pessoa da outra categoria", which is wrong for open; the open text says 8 partners, all different. The `rules.everyone` line must not show for the open 16 (not everybody partners everybody).
7. Nothing new is stored: open plus size 16 is the format. No fixture change.
8. Tests: the characterisation specs stay unchanged; a spec for the open 16 draw on 2 and 3 courts (no repeated partner, shape, equity blocks) plus the opponent coverage measured over 100 seeds (102 to 107 of the 120 pairs met, average 105, the same opponent at most 3 times, about 50 ms per draw, on 2 and on 3 courts; the mixed 16 meets 106 to 116); setup-rules and table-options specs; one e2e from the wizard to the podium (`e2e/super-16.spec.ts`).

## 4. PR 2: the finals format in the rules and the finals service

1. `TournamentState.finalsFormat?: 'direct' | 'knockout'`. Missing means today's finals for every format, so stored and shared tournaments read as before. Validated in `storage.service.ts`; new persisted fixture version.
2. `format.ts`:
   1. `offersFinalsFormatChoice(state)`: 16 athletes or more, not Grupos 20, not fixed pairs, and for mixed only when the finals are per gender (`usesMixedFinals`). That is the Super 16 (open and mixed), the Super 24 (open and mixed) and the rotating groups of 24 (open and mixed).
   2. `usesKnockoutFinals(state)`: `finalsFormat === 'knockout'` where offered, or today's Super 24 mixed early finals with `mixedFinalFormat` knockout when `finalsFormat` is missing. `usesMixedFinalBracket` becomes knockout and per gender.
   3. `finalistCount(state)`: 16 overall (8 per gender) with a knockout, otherwise today's 8 (4 per gender). Replaces `FINALIST_PLACES` and `mixedFinalistCount` in `open-ties.ts`, `ranking-board.ts`, `ranking-explanation.ts` and `tv-ranking.ts`. "Se acabasse agora" shows only for direct finals.
3. `finalsPairing` (crossed or seeded draw) is kept for an open tournament that offers the choice, not only Grupos 20 (`normalizeSizeAndQualification`, `withFinalsPairing`). `pairQualifiers` takes 12 or 16 qualifiers.
4. `FinalsService.createKnockout(pairs)` for 8 pairs (quarterfinals D1 vs D8, D4 vs D5, D2 vs D7, D3 vs D6, then semifinals, final and 3rd place, the ids `createMixedBracket` uses today, so `updatePodium`, `finalsBracket` and the TV work unchanged). `createMixedBracket` calls it with men and women by place.
5. `TournamentStore.createFinals` creates the open knockout from the top 16 and `pairQualifiers`; analytics `finals_generated` gains `finals_format`.
6. A pure `withFinalsFormat(state, format)` (refused once the finals exist) and `withoutFinals(state)` (refused once any final match has a score or live points, or the tournament is finished) in `domain/tournament-play/`.
7. Tests: the existing finals characterisation stays unchanged; specs for each new function; ties at the cut of 16.

## 5. PR 3: the choice on screen and the change of mind

1. Ranking page, "Gerar finais" card, when `offersFinalsFormatChoice`: choice cards "Final direta" and "Quartas, semi e final" (`app-choice-cards`), and for an open knockout the pairing choice. Picking saves the state, so the tie draw that "Gerar finais" opens asks about the ties of the chosen cut.
2. Finals card: "Trocar formato das finais" while `withoutFinals` is allowed, behind a `ConfirmDialog`; the finals are removed and the choice card shows again.
3. Text in the `organizer` scope; `npm run i18n:check` clean.
4. e2e: open Super 24 to a knockout podium, and the change of mind (direct, then knockout). a11y baseline stays `{}`.

## 6. Out of scope

- The full open Super 16 (15 matches each).
- Semifinals for 8 to 12 athletes.
- Quarterfinals for fixed pairs.
- Choosing the finals format in Ajustes during the rounds (the cut shows the direct finals until the choice is made at the end, except the Super 24 mixed early finals, which keep their setup choice).

## 7. Status

| PR                      | Status                                                                                                                                                                                                                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Open Super 16        | Merged 2026-12-16 (#113, `3964165`); the setup baselines gained the 16 label on the size slider                                                                                                                                                                                       |
| 2. Finals format rules  | Merged 2026-12-16 (#114, `2984eed`); `withFinalsFormat` and `withoutFinals` moved to PR 3, where they are first used (knip)                                                                                                                                                           |
| 3. Finals format screen | PR #115 open 2026-12-16: the choice, the open pairing, "Ver exemplo" (lazy dialog with this tournament's names, animated bracket; owner request) and "Trocar formato das finais"; tournament chunk error budget 112 to 116 kB (owner decision); 9 groups 24 ranking baselines updated |
