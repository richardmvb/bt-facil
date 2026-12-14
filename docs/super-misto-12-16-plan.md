# Super misto 12 and 16: analysis and implementation plan

Plan for [spec-super-misto-12-e-16.md](spec-super-misto-12-e-16.md). Status: proposal, nothing implemented. Written 2026-12-14 against `main` at `ef2851e`.

The main rule: every existing format must behave exactly as before. That includes producing the same draw for the same random seed, so the e2e runs and the visual baselines do not move. The new formats are additive branches, behind one format helper that is false for every tournament that exists today.

## 1. Summary

1. The spec is feasible and fits the current architecture. Most of the pieces exist already: the mixed partner rotation (`createMixedPartnerRounds`), the 4+4 mixed final (`FinalsService.createMixedDirect`), the per-gender ranking and tie draw (`usesMixedFinals`), the Monte Carlo mode of "Seu caminho", and the gender-balance check on the server.
2. What is new: a schedule generator for "each athlete plays once with each person of the other gender" (I call it the single rotation), a size 16, a way to tell the new 12-athlete table apart from today's mixed Super 12, and rounds that do not fill every court (the last round of Super 16 on 3 courts).
3. Several statements in the spec do not match the code (see [section 3](#3-corrections-to-the-spec)). The most important: `generateBalanced` cannot be reused as it is, the finals rule to reuse is the Super 24 mixed direct final (not the Grupos 20 pairing rule), and "Seu caminho" already switches to simulation above 18 open matches.
4. Proposed delivery: 5 pull requests, each green and shippable, plus 1 optional. The first PR has no visible change; it adds the safety net and the "read side" (types, storage validation, database) before any screen can create the new formats.

## 2. What exists today

| Area                      | Today                                                                                                                         | File                                                                                                                           |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Sizes, super mode         | `[8, 10, 12, 24]`, open and mixed alike                                                                                       | [setup-rules.ts](../src/app/domain/tournament-setup/setup-rules.ts)                                                            |
| Courts, super mode        | 12 → `[2, 3]`; 24 → `[6]` open, `[6, 3]` mixed; others `[2]`                                                                  | same                                                                                                                           |
| Mixed Super 12            | 11 rounds on 3 courts (11 matches each), 12 rounds on 2 courts (8 each); partners may repeat up to twice                      | [schedule.service.ts](../src/app/core/schedule.service.ts)                                                                     |
| Generator for 8, 10, 12   | `generateBalanced`: annealing until every pair of players has met (`covered === totalPairs`), else retries and throws         | same                                                                                                                           |
| Generator for 24          | `generateSuper24`, then `toSuper24Rounds` splits each round in 2 on 3 courts                                                  | same                                                                                                                           |
| Round order and courts    | `shuffleRoundsAndCourts` with a uniform `blockSize` (2 only for Super 24 on 3 courts)                                         | [schedule-shuffle.ts](../src/app/core/schedule-shuffle.ts)                                                                     |
| Checks after a draw       | `validateSchedule`: every round has exactly `courts` matches, every pair met (except mixed 24), equal matches per player      | schedule.service.ts                                                                                                            |
| Mixed finals per gender   | Only Super 24 mixed on 3 courts with early finals on: knockout 8+8 (`createMixedBracket`) or direct 4+4 (`createMixedDirect`) | [finals.service.ts](../src/app/core/finals.service.ts), [format.ts](../src/app/domain/tournament-view/format.ts)               |
| Finals of mixed 8, 10, 12 | `finals.create(standings)`: top 8 of the overall ranking, so a pair can be two men                                            | [tournament.store.ts](../src/app/features/tournament/data/tournament.store.ts) `createFinals`                                  |
| Early finals              | `earlyFinalsReady`: everyone has the same `matchesPlayed` (a generic equity check)                                            | [finals.ts](../src/app/domain/tournament-play/finals.ts)                                                                       |
| Seu caminho               | Exact up to 18 open matches, Monte Carlo above (Super 24 already uses it); goals are the overall top 1, 2 and 3               | [scenario-engine.ts](../src/app/core/scenario-engine.ts), [qualification.service.ts](../src/app/core/qualification.service.ts) |
| Stored tournament check   | Size must be in `[8, 10, 12, 20, 24]`; an invalid stored tournament is **removed** from the device                            | [storage.service.ts](../src/app/core/storage.service.ts) `loadTournament`                                                      |
| Database                  | Capacity and metrics size checks list `(8, 10, 12, 20, 24)`; start checks `capacity / 2` per gender                           | latest bodies in `supabase/migrations/202611180001_groups20.sql`                                                               |

## 3. Corrections to the spec

1. **Today's Super 12** (spec section 1): 11 rounds on 3 courts give **11** matches per athlete, not 8. Only the 2-court table (12 rounds) gives 8.
2. **A mixed Super 12 already exists** with 11 or 12 rounds. The new 12-athlete table needs its own flag so the old one keeps working; see [section 4.1](#41-how-the-new-formats-are-represented).
3. **`generateBalanced` cannot be reused** (spec 3.2, 4.2). It runs until every pair has met, and the single rotation covers at most about 58 of 66 pairs (Super 12) or about 116 of 120 (Super 16), so it would retry 1000 times and throw. The new generator reuses its parts (`PairCounter`, `createRoundOptions`, the annealing pattern) with a budgeted search that keeps the best result.
4. **Finals rule** (spec 3.4, question 3): the rule to reuse is the Super 24 mixed **direct** final, `createMixedDirect`: 1st man with 1st woman against 2nd with 2nd for the title, 3rd with 3rd against 4th with 4th for third place. The "How the 12 qualifiers become pairs" rule belongs to Grupos 20. Question 3 is answered by the code.
5. **Default finals format trap**: `usesMixedFinalBracket` treats a missing `mixedFinalFormat` as `knockout` (8+8). Turned on as it is for the new formats, it would ask for 8 men in a 6-man tournament and fail. The new formats must always take the direct path.
6. **"Seu caminho"** (spec 4.6, question 6): nothing to change in the engine. Super 12 compact has 18 matches, so it runs exact at the start; Super 16 has 32 and runs Monte Carlo, like Super 24. The goals stay the overall top 1, 2 and 3, the same as Super 24 mixed today. Per-gender goals would be a separate feature.
7. **`blockSize`** (spec 4.3): a single number cannot describe Super 16 on 3 courts, whose blocks are 4, 4 and 3 rounds. The shuffle needs block sizes as a list, or the generator keeps the order (see [section 5.4](#54-pr-4-super-16-on-3-courts)).
8. **Equity milestone rounds** (spec 3.3): "rounds 4, 8 and 11" holds only for one block order. Blocks are shuffled, so the milestones must be computed from the schedule, never hard-coded in text.
9. **Super 12 on 2 courts is always feasible** (spec section 8, question 5). In a block of 2 cycles (A and B, 3 matches each), play a1 and a2 in round 1, a3 with a B match that shares nobody with it in round 2, and the other two B matches in round 3. Such a B match always exists: the 2 men and 2 women of a3 sit in at most 4 of the 6 B pairs, so at least 2 B pairs are free of them. Each athlete plays 2 of the 3 rounds and rests once, so the milestones are rounds 3, 6 and 9.
10. **Scoring** (question 2): one set to 6 games is `gamesToWin: 6`, which exists. The app records games, not points, so "deciding point at 40-40" is a rule for the players, not something the app stores (only the live final counts points).
11. **Performance**: the spec's simulation took about 2 minutes for 10 thousand constructions. The phone target is about 3 seconds, so the search must run on a fixed iteration budget, with a fallback if that is not enough (see [section 5.4](#54-pr-4-super-16-on-3-courts)).

## 4. Design

### 4.1 How the new formats are represented

1. `TournamentSize` gains `16`. It is offered only in mixed super mode: `availableSizes` becomes `[8, 10, 12, 16, 24]` for mixed and stays `[8, 10, 12, 24]` for open.
2. A new optional field on `TournamentState`, `mixedRotation?: 'single'`. Missing means today's tables. Only mixed super 12 lets the person choose it; Super 16 always gets it. Switching away from mixed, from super or from size 12 removes it (in `normalizeSizeAndQualification`).
3. One helper in [format.ts](../src/app/domain/tournament-view/format.ts), `usesSingleRotation(state)`: mixed, super, and size 16 or (size 12 and `mixedRotation === 'single'`). Every new branch in the code checks this helper and nothing else. It is false for every tournament stored today.
4. Name for the person: under size 12 in mixed mode, two choice cards, "Tabela completa" (today, 11 or 12 rounds) and "Tabela curta" (6 matches each, one with each person of the other gender). The existing table stays the default, so nobody gets a different tournament by accident. Final names are an open decision ([section 7](#7-decisions-for-the-owner)).

### 4.2 Schedule profile

| Format          | Courts | Rounds | Matches per round   | Matches per athlete | Partners                      | Every pair must meet |
| --------------- | ------ | ------ | ------------------- | ------------------- | ----------------------------- | -------------------- |
| Super 12 single | 3      | 6      | 3                   | 6                   | each of the other gender once | no                   |
| Super 12 single | 2      | 9      | 2                   | 6                   | same                          | no                   |
| Super 16        | 3      | 11     | 3 (one round has 2) | 8                   | same                          | no                   |
| Super 16        | 2      | 16     | 2                   | 8                   | same                          | no                   |

`requiredRounds` (setup rules) and `expectedRounds` (generator) get one new branch each, placed first and guarded by the helper, so the old branches are untouched. `validateSchedule` gets a single-rotation branch that checks the 6 invariants of spec 4.4: matches per athlete, each man with each woman exactly once, mixed pairs, nobody twice in a round, matches per round at most `courts` (exactly `courts` except the one short round), and equal counts at every block end.

### 4.3 Generator

New file `src/app/core/single-rotation-schedule.ts`, pure functions that take the `RandomSource` as a parameter (no `Math.random` default, so no new ESLint exemption). `ScheduleService.generate` delegates to it when the new `rotation` argument is `'single'`; the argument is added last with a default, so existing calls do not change.

1. Partners: `createMixedPartnerRounds(players, n)` with `n` = 6 or 8 cycles.
2. Opponents: per cycle, choose how the `n` pairs split into `n/2` matches (15 ways for 6 pairs, 105 for 8), by annealing on the spec's cost: uncovered opponent pairs, highest repeat of the same opponent, then back-to-back matches. Fixed iteration budget, keep the best.
3. Rounds: depends on the format ([section 5](#5-delivery-plan)).
4. Shuffle: `shuffleRoundsAndCourts` with blocks, so the milestones survive. A new optional `blocks: number[]` (sizes) is used only when given; when missing, the code path and the number of random draws are exactly today's.
5. Error text: `schedule.service.ts` is in the raw-text `PENDING` list. New failures reuse the existing message ("Tente gerar novamente") instead of adding Portuguese literals.

### 4.4 Finals and ranking

1. `usesMixedFinals(state)` becomes "Super 24 early finals (today) **or** single rotation". `mixedFinalistCount` returns 4 for the single rotation. That alone moves the ranking explanation, the tie draw (`openTies`), the shared view and the TV to per-gender lists with 4 places, the way Super 24 direct works today.
2. `usesMixedFinalBracket` stays true only for the Super 24 path, so the new formats always reach `createMixedDirect`.
3. Finals are created when every round is scored (that is also the last milestone). `earlyFinalsReady` already uses a generic equity check, so an early cut later only needs the option to be offered; it is not in the first version ([section 7](#7-decisions-for-the-owner)).
4. The finals notice and analytics in `createFinals` already have the mixed direct branch.

### 4.5 Compatibility

1. **Stored data**: the new field is optional and size 16 is new; every older tournament reads as before. Add the next version of `tests/fixtures/persisted/tournament/` with a Super 16 and a Super 12 single, and keep the old versions.
2. **Rollback risk**: today's release removes a stored tournament it considers invalid, and it considers size 16 invalid. So the release that can read size 16 must reach production before the release that can create it. PR 1 is that release.
3. **Database**: one forward-only migration that widens the two checks and `create_shared_tournament` and the metrics function to accept 16, copying the latest bodies from `202611180001_groups20.sql` (the same pattern that migration used). No new functions, so the security allowlists do not change. The start check (`capacity / 2` per gender) already works for 16. Then `npm run db:types`.
4. **Old screens on cached clients**: a viewer on an older cached version gets size 16 through the RPC parsers, which only check that the size is a number. It renders the rounds; only the per-gender finals rule is new, and viewers do not create finals.

## 5. Delivery plan

Each PR passes `npm run check`, the e2e suite, the visual and a11y baselines unchanged, and coverage at or above the floors.

### 5.1 PR 1: safety net and read side (no visible change)

1. **Characterisation tests first**, before any other change: for every existing super and group format (size × courts × open/mixed) and 3 fixed seeds, store a hash of the generated schedule and assert it in a spec. Same for the finals each format creates. Any accidental change in the old paths fails here.
2. `TournamentSize` adds 16; `storage.service.ts` accepts 16 and `mixedRotation`; new persisted fixture version.
3. `usesSingleRotation` in format.ts (false everywhere for now) with its tests.
4. `normalizeStoredTournament`: its court fallback is `Math.floor(size / 4)`, which would give 4 courts for 16. Use `availableCourts(state)[0]` for every size it does not already handle.
5. Database migration and regenerated types; pgTAP and `npm run db:lint` green.

### 5.2 PR 2: Super 12 single rotation on 3 courts

1. Setup rules: `mixedRotation` transitions, `requiredRounds` 6, courts `[3]` for now; wizard and Ajustes show the two table cards only for mixed super 12.
2. Generator: 6 cycles, each cycle is one round of 3 matches, nobody rests. Shuffle with `blockSize` 1.
3. Finals and ranking per [section 4.4](#44-finals-and-ranking).
4. Text in pt-BR (keys only, like C1), analytics: add `mixed_rotation` to the started and finals events, update `docs/analytics.md` and the catalog spec.
5. Tests: unit (invariants), property test over many seeds (`*.property.spec.ts`), e2e: create, play every round, finals with 4 mixed pairs, podium. a11y scan of the setup with the cards visible.

### 5.3 PR 3: Super 16 on 2 courts

1. Size 16 appears for mixed super; courts `[2]` for now.
2. Generator: 8 cycles, each split into 2 rounds of 2 matches; choose which 2 go first to reduce back-to-back matches across cycles. Shuffle with `blockSize` 2, so the milestones are every 2 rounds.
3. Tests as in PR 2, plus a check that rounds have restingPlayerIds for the 8 who wait.

### 5.4 PR 4: Super 16 on 3 courts

1. Blocks of 3, 3 and 2 cycles packed into rounds of capacity `[3,3,3,3]`, `[3,3,3,3]`, `[3,3,2]` with backtracking (nobody twice in a round), inside the annealing over opponent splits; cost from spec section 5 (longest streak ≤ 4 first).
2. Order: either the shuffle gets `blocks: [4, 4, 3]`, or the generator keeps its own order and the shuffle only rotates courts. I recommend the second, because the streak cost crosses block borders.
3. Fix `assignCourts`, which reads the court count from `rounds[0]`: pass the court count explicitly. For existing formats every round has the same number of matches, so the result is identical (the characterisation tests prove it).
4. `availableCourts` for 16 becomes `[3, 2]`.
5. **Decision gate on speed**: measure the draw in a production build on a mid-range phone. If the fixed budget cannot reach the spec section 6 levels in about 1 to 3 seconds, switch to precomputed templates: an offline script finds good schedules by player index, they ship as small tables, the draw maps shuffled players onto one at random, and unit tests validate every template. The quality is then fixed and the draw is instant.
6. Tests: capacity per round, milestones computed from the schedule, quality floors over fixed seeds (deterministic, so not flaky).

### 5.5 PR 5: Super 12 single rotation on 2 courts

1. Blocks of 2 cycles into 3 rounds of 2 matches, using the construction in [section 3](#3-corrections-to-the-spec) item 9. Shuffle with `blockSize` 3.
2. `availableCourts` for Super 12 single becomes `[3, 2]`. Tests as before.

### 5.6 PR 6 (optional): time estimate and docs

1. Setup summary "X rodadas, about Y h": rounds + 1 for the finals, times 20 to 30 minutes, computed, with no new stored fields.
2. Text that explains "rodada" and the equity milestone; update `CLAUDE.md` (architecture paragraph) and the "Como funciona" copy if it names Super 24 only.

## 6. What must not change

| Behaviour                                                               | How it is checked                                    |
| ----------------------------------------------------------------------- | ---------------------------------------------------- |
| Same seed gives the same draw for every existing format                 | Characterisation hashes (PR 1), e2e seeded fixture   |
| Today's mixed Super 12 (11 or 12 rounds) stays the default for mixed 12 | Setup rules spec                                     |
| Open super sizes stay `[8, 10, 12, 24]`                                 | Setup rules spec                                     |
| Super 24 early finals, knockout and direct, unchanged                   | Existing finals and format specs                     |
| Finals of open formats, groups, Grupos 20 and fixed pairs unchanged     | Characterisation of finals (PR 1)                    |
| Older stored tournaments, queues and shared snapshots still load        | Persisted fixtures, old versions kept                |
| Screens look the same                                                   | Visual baselines unchanged; any diff is a regression |
| Accessibility                                                           | a11y baseline stays `{}`                             |

## 7. Decisions of the owner (answered 2026-12-14)

1. **Names** of the two Super 12 tables in the wizard. Proposal: "Tabela completa" and "Tabela curta".
2. **Final 2+2** (title only, no third place). Recommendation: not in this work. It needs a finals stage with one match, and the podium, bracket, report, TV and finalize banner all assume two matches and 8 podium places.
3. **Early cut** at the milestones. Recommendation: not in the first version; finals when every round is scored. Adding it later is small, because the equity check already exists.
4. **Time estimate**. Recommendation: a computed range in the summary (PR 6), without the duration and break fields of spec 4.7.
5. **Super 12 on 2 courts** in the first delivery. Recommendation: yes, as PR 5; it is proved feasible.
6. **Super 16 on 3 courts if the phone is too slow**. Recommendation: accept the template fallback in PR 4.

## 8. Found along the way (not part of this work)

1. Today's mixed Super 8, 10 and 12 make the finals from the overall top 8 (`finals.create`), so a finals pair can be two men or two women. Changing that would change existing tournaments, so it is left alone here; it deserves its own decision.

## 9. Effort

| PR                           | Estimate                                     |
| ---------------------------- | -------------------------------------------- |
| 1. Safety net and read side  | 1 day                                        |
| 2. Super 12 single, 3 courts | 1.5 to 2 days                                |
| 3. Super 16, 2 courts        | 1 to 1.5 days                                |
| 4. Super 16, 3 courts        | 2 to 3 days (plus 1 if templates are needed) |
| 5. Super 12 single, 2 courts | 1 day                                        |
| 6. Time estimate and docs    | 0.5 day                                      |
| **Total**                    | **about 7 to 9 days**                        |

## 10. Owner answers and progress

Answers to [section 7](#7-decisions-of-the-owner-answered-2026-12-14):

1. Names: "Tabela completa" and "Tabela curta". Agreed.
2. The final keeps its third place match, so the 4+4 final stays and the 2+2 option is dropped.
3. No early cut in the first version.
4. The time estimate (PR 6) is wanted.
5. Super 12 on 2 courts is in the first delivery (PR 5). Agreed.
6. The template fallback for Super 16 on 3 courts is accepted. Agreed.

The mixed finals pair issue of [section 8](#8-found-along-the-way-not-part-of-this-work) has its own plan: [mixed-finals-pairs-plan.md](mixed-finals-pairs-plan.md).

Progress:

| PR                          | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Safety net and read side | Merged (#93, `cd76874`, 2026-12-14). Migration `202612140001` applied and the Pages deploy finished. Both leftovers closed in PR 3: `npm run db:types` produced no diff after `npm run db:reset` (the change only widened CHECK lists), and the e2e on the v3 fixture is `e2e/super-16.spec.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 2. Super 12 short, 3 courts | Merged (#94, `f293ae9`, 2026-12-14); the Pages deploy finished. Names "Tabela completa" (default) and "Tabela curta". New: `core/single-rotation-schedule.ts` (search with a fixed budget: 6 restarts of 4000 steps), `withMixedRotation` and the 3-courts, 6-rounds rules, `offersMixedRotationChoice`, `usesMixedFinals` true for the single rotation (the 4 + 4 direct final through `createMixedDirect`, `usesMixedFinalBracket` unchanged), the table choice in the wizard (cards) and in Ajustes (a select), analytics `mixed_rotation`. Measured over 300 seeds: every draw meets 57 of the 66 pairs, the same opponent at most 3 times, about 23 ms per draw on a laptop (PR 4 decides the phone question).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 3. Super 16, 2 courts       | Merged (#95, `f5e6dc3`, 2026-12-14). Size 16 is offered for mixed super only (`availableSizes` is `[8, 10, 12, 16, 24]` there, `[8, 10, 12, 24]` for open), courts `[2]`, 16 rounds. `singleRotationRounds` takes the courts: each cycle of 4 matches is two rounds of 2, and `groupMatches` picks which 2 go first with an exact search (Held-Karp over the 8 cycles) so that few athletes play two rounds in a row: about 16 per draw, against 28 for an unplanned one. The shuffle uses `blockSize` 2 (derived from the rounds per cycle), so every 2 rounds everybody has the same number of matches; `validateSchedule` now checks that for every single rotation. `allowedCourts`, `expectedRounds` and `requiredRounds` know the 16. Measured over 100 seeds: 106 to 116 of 120 opponent pairs met (average 115), the same opponent at most 3 times (2 on average), about 56 ms per draw on a laptop. Text: the wizard note under the size and the Ajustes rule (`rules.singleRotation16`). e2e: `e2e/super-16.spec.ts` (wizard to podium, and the v3 fixture).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 4. Super 16, 3 courts       | Merged (#96, `8ba8166`, 2026-12-14). `availableCourts` for the Super 16 is `[2, 3]` (2 stays the default), `requiredRounds` is 16 on 2 courts and 11 on 3; `singleRotationShape(size, courts)` gives the matches of every round by block (`[3,3,3,3]`, `[3,3,3,3]`, `[3,3,2]` on 3 courts) and the generator, the validator and `expectedRounds` read it. `singleRotationRounds` is now one search for every single rotation (it replaces the Held-Karp `groupMatches` special case): a randomised colouring puts the teams of each block into rounds so nobody plays twice in one, then an annealing over pairings inside a round, team swaps between rounds of a block (Kempe chains), and moves that only reorder rounds, blocks or matches, with a last pass that only reorders. The cost follows spec section 5 (a streak above 4 rounds first, then pairs not met and repeats, then back-to-back). The generator keeps the round order (`keepOrder` in the shuffle, which then only rotates courts; `courts` is passed explicitly, so a short last round is on courts 1 and 2). The validator checks the matches of each round and the equal match count at every block end. Measured over 300 seeds on a laptop, no template fallback needed: Super 16 on 3 courts 102 to 111 of 120 pairs (spec 79 to 91), the same opponent at most 3 times (spec 3 to 5), longest streak 4 in every draw, 76 to 78 back-to-back, median 75 ms and worst 178 ms; on 2 courts 105 to 116 pairs (average 114, it was 115), back-to-back 14 to 20 (average 16.7, it was about 16), 67 ms; Super 12 on 3 courts unchanged in kind (57 of 66, repeat 3). Text: `rotation.super16Courts3` and `rotation.super16Choice` in the wizard, `rules.singleRotation16Courts3` and `rules.singleRotation16Choice` in Ajustes (the existing strings are untouched). e2e: `e2e/super-16.spec.ts` plays the 3-court table to the podium, with an axe scan of the setup note. |
| 5. Super 12 short, 2 courts | Merged (#97, `0012378`, 2026-12-14); the deploy failed only on the known intermittent visual job (tv-break). `availableCourts` for the short Super 12 is `[3, 2]` (3 stays the default, so a stored short table keeps working; choosing "Tabela curta" always lands on 3 courts, 6 rounds, as before), `requiredRounds` is 6 on 3 courts and 9 on 2, and `allowedCourts` in `ScheduleService.generate` is `[2, 3]` for every single rotation. `singleRotationShape(12, 2)` is 3 blocks of `[2, 2, 2]` (2 cycles each); the Super 16 search needed no change (12 athletes fit the bitmasks, `playsPerBlock` gives 2, `colourBlock` puts each athlete's 2 teams in 2 of the 3 rounds), so the equity milestones are rounds 3, 6 and 9, read from the schedule. The generator keeps its round order, and the Super 12 on 3 courts, the Super 16 and every other format draw exactly as before (characterisation specs and baselines untouched). Measured over 300 seeds on a laptop: Super 12 on 2 courts 58 to 66 of 66 pairs (average 62), the same opponent at most 3 times, longest streak 4, back-to-back 32 to 34, median 39 ms and worst 87 ms; Super 12 on 3 courts 57 of 66, repeat 3, 16 ms; Super 16 on 2 courts 105 to 116 of 120 (back-to-back average 16.7); Super 16 on 3 courts 102 to 111, streak 4, back-to-back 76 to 78: the PR 4 numbers, unchanged. Text: `rotation.short12Courts2` and `rotation.short12Choice` in the wizard (the card hint `rotation.single.hint` now says "6 rodadas em 3 quadras ou 9 em 2"), `rules.singleRotation12Courts2` and `rules.singleRotation12Choice` in Ajustes (the existing strings are untouched). e2e: `e2e/super-12-short-table.spec.ts` plays the 2-court table to the podium, with an axe scan of the setup note.                                                                                                                                                                        |
| 6. Time estimate and docs   | Merged (#98, `10f4e5c`, 2026-12-14). `domain/tournament-setup/duration-estimate.ts`: `estimatedDuration(state)` is (`requiredRounds` + 1) times 20 to 30 minutes, for the single rotations only (null for every other format, whose finals have several stages), and `formatHours`; the wizard shows it as `#setupEstimate` under the summary (keys `summary.estimate` and `summary.roundExplained`, new; the summary markup is untouched, so no baseline moves). `singleRotationMilestones(size, courts)` in `core/single-rotation-schedule.ts` gives the rounds after which everybody has played the same number of matches (the ends of the blocks of `singleRotationShape`, which `validateSchedule` checks in every draw; a spec confirms them against real draws), and Ajustes lists them (`rules.equityRounds`, store `equityNote`) when somebody rests (not for the Super 12 on 3 courts, where everybody plays every round). A first version read them from the stored schedule in `domain/`, but it pushed the `tournament-component` chunk over its 112 kB budget (111.61 kB before, 111.95 kB now), so it was dropped. "Como funciona" needed no change: its mixed text is generic (`slots` of each gender). CLAUDE.md and README.md describe the single rotation. No stored field was added (spec 4.7 duration and break fields are not built).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
