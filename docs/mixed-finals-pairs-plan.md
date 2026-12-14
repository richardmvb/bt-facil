# Mixed finals pairs: plan

Plan for [section 8 of super-misto-12-16-plan.md](super-misto-12-16-plan.md#8-found-along-the-way-not-part-of-this-work). Status: Option 1 with the recommended answers of [section 6](#6-decisions-of-the-owner) is implemented (owner chose Option 1 on 2026-12-14). Written 2026-12-14 against `main` at `10f4e5c`.

The main rule is the same as before: a tournament that exists today must finish with the rule it started with, and the same random seed must give the same schedule.

## 1. What happens today

In a mixed doubles tournament the partners rotate, so the finals are made from the overall ranking, not from the gender lists:

1. [`createFinals`](../src/app/features/tournament/data/tournament.store.ts) picks `finals.create(standings)` unless the tournament is a group format, fixed pairs, or has per-gender finals ([`usesMixedFinals`](../src/app/domain/tournament-view/format.ts)).
2. [`FinalsService.create`](../src/app/core/finals.service.ts) takes the overall top 8 and builds the pairs 1st with 3rd against 2nd with 4th for the title, and 5th with 7th against 6th with 8th for third place. It never looks at gender, so a finals pair can be two men or two women.
3. The rule is used by every mixed format that is not a group format and has no per-gender finals: the mixed Super 8, 10 and 12 (full table), the mixed Super 24 on 6 courts, and the mixed Super 24 on 3 courts with early finals off.
   The mixed rotating group tournaments (8, 12 and 24) end in `finals.create` too, with the same flaw, but their ranking board is one list of 8 places; they are left out of this plan (decision 5).
4. Per-gender finals already exist for the Super 24 on 3 courts with early finals, and for the Super 12 short table and the Super 16 (`usesSingleRotation`): the 4 best men and the 4 best women, 1st man with 1st woman against 2nd with 2nd, 3rd with 3rd against 4th with 4th ([`createMixedDirect`](../src/app/core/finals.service.ts)). The ranking page, the tie draw and "Como funciona" already follow `usesMixedFinals`, so they show each gender's list with 4 places.

The finals shape is the same in both rules (a title match and a third place match), so the bracket, the podium, the report and the TV need no new layout.

## 2. Options

| Option                                           | Who reaches the finals                                                                                                            | Pairs                                               | Cost                                                                                                            |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Option 1: per-gender top 4 (`createMixedDirect`) | The 4 best men and the 4 best women                                                                                               | Always one man and one woman                        | Small: the helper, the ranking, the tie draw and the explanation already exist                                  |
| Option 2: overall top 8 with a gender fix        | The overall top 8, then the lowest of the larger gender is swapped for the best of the other gender when the split is not 4 and 4 | Always one man and one woman, but only after a swap | Large: a new "why am I out" reason, ties across genders, and a cut line that no longer matches the overall list |
| Option 3: keep the rule and explain it           | Overall top 8                                                                                                                     | Unchanged, can be two men                           | Text only; the mixed formats stay inconsistent with each other                                                  |

Recommendation: Option 1. It is the rule the owner already accepted for the Super 16 and the short Super 12, it needs no new code path in the screens, and it makes every mixed format agree. For the mixed Super 8 it changes nothing about who plays the finals (all 8 athletes), only who partners whom.

## 3. What Option 1 changes

| Area                        | Change                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stored tournaments          | One new optional field, for example `mixedFinalPairs?: 'perGender'` (absent means the overall rule, as for every tournament today). `storage.service.ts` validates it like `mixedRotation`. A new fixture `tests/fixtures/persisted/tournament/v4.json`; `v1` to `v3` stay and keep loading.                                                                                                                                  |
| Who gets the field          | Only a tournament whose schedule is drawn after the release, set in the draw step of [`TournamentLifecycle`](../src/app/shell/tournament-lifecycle.ts) when it has no rounds yet. A tournament already drawn keeps the overall rule to its end. The field is dropped when the format stops being mixed (the same place that clears `mixedRotation` in [`setup-rules.ts`](../src/app/domain/tournament-setup/setup-rules.ts)). |
| Finals already created      | Untouched: the finals are stored, and nothing recomputes them.                                                                                                                                                                                                                                                                                                                                                                |
| Shared snapshots            | The field travels inside `state`, which the database treats as opaque JSON. An older app that is still cached ignores the unknown field, shows the overall ranking, and still renders the stored finals correctly; the version reload brings it up to date.                                                                                                                                                                   |
| Database                    | No migration. The size and capacity checks do not change and no function reads the field. The dashboard counts that read `state` keys (`earlyFinalsEnabled`) are not affected. If a count of the new rule is wanted later, it is a forward-only migration of its own.                                                                                                                                                         |
| Ranking and tie draw        | `usesMixedFinals` becomes true for the field, so the ranking page, the guest ranking, `openTies` and `decidingList` use each gender's list with 4 places; nothing else to write. The overall list stays as the order in the table.                                                                                                                                                                                            |
| Ranking explanation         | Already per gender when `usesMixedFinals` is true (`list: 'male'` or `'female'`, 4 slots). Each reason must stay true; the existing specs for the per-gender list cover it, and one is added for a mixed Super 8.                                                                                                                                                                                                             |
| TV                          | The ranking scene lists the overall standings with no cut line for a non-group tournament, so nothing there is wrong. The finals scenes read the stored stage. No change.                                                                                                                                                                                                                                                     |
| "Seu caminho"               | The goals stay the overall top 1, 2 and 3 (the same as the Super 24 mixed today). A per-gender goal is a separate feature.                                                                                                                                                                                                                                                                                                    |
| Analytics                   | `tournament_started` and `schedule_generated` get an enum property, like `mixed_rotation`.                                                                                                                                                                                                                                                                                                                                    |
| Same draw for the same seed | The schedule generator is not touched and the finals use no random numbers, so a seed gives the same rounds, the same standings and the same overall list. Only the four finals pairs differ, and only for a tournament that has the field. A tie draw is stored by the person and is not seeded.                                                                                                                             |

## 4. Compatibility rules

1. A tournament without the field behaves exactly as today, to its end. A characterisation spec fixes `finals.create` for a mixed state without the field (the golden in `schedule-characterisation.spec.ts` already covers the method).
2. The field is optional and added in a new fixture version; the older versions are never edited.
3. No migration, so nothing can run out of order. If a database change is wanted later, it is forward-only and vendor-neutral, and an old client must still read the state it writes.
4. The visual baselines do not move: the finals baselines use open doubles and the mixed fixture (`mixed24.json`) is a group format, which this change does not touch. Any diff is a regression.

## 5. Delivery plan

One pull request is enough; it stays small because the screens already follow `usesMixedFinals`.

1. Model and rule: the field in `models.ts`, `usesPerGenderFinalPairs` in `format.ts` and `usesMixedFinals` reading it, validation in `storage.service.ts`, the stamp in the draw step and the clean-up in `setup-rules.ts`, fixture `v4`.
2. Text and analytics: the `mixed_finals` property on `tournament_started` and `schedule_generated` (the shell, not the tournament chunk), CLAUDE.md, README.md and the persisted fixtures README. "Como funciona" is generic and needs no change. A line in Ajustes that explains the rule was written and dropped: the `tournament-component` chunk is at its 112 kB error budget (the line cost about 150 bytes), and the ranking page ("Top 4 classificados" per gender) and the finals notice already say it. It can come back with a budget decision.

Tests:

1. Format and setup rules: the field is set only when drawing a mixed non-group tournament with no rounds, never on an already drawn one, and cleared when the format stops being mixed.
2. Finals: with a ranking where the three best are men, every finals pair has one man and one woman; a state without the field still gives the old pairs.
3. Ranking and tie draw: the 8 and 10 athlete cases list 4 places per gender and ask for ties per gender.
4. Storage: `v1` to `v4` load; an invalid value is rejected like `mixedRotation`.
5. e2e: a mixed Super 8 played to the podium, asserting that each finals pair is one man and one woman (structure, not names).

Effort: about 1 day.

## 6. Decisions of the owner

1. Option 1, 2 or 3. Recommendation: Option 1.
2. Tournaments already drawn but without finals yet: keep the overall rule (recommended, nothing changes mid-tournament), or let the organizer switch in Ajustes.
3. Option or fixed rule: always on for new tournaments (recommended, one behaviour for every mixed format), or a setting in the wizard.
4. The mixed Super 24 on 6 courts: include it (recommended, the same rule), or leave it on the overall top 8.
5. The mixed rotating group tournaments (8, 12 and 24): left on the overall top 8 here (recommended, the ranking board is one list and needs its own design), or given per-gender finals in a follow-up.
