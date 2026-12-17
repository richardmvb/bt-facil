# Start screen: new cards flow next to the classic one

**Status 2026-12-15:** PR 1 (#102, `SetupFlow`, flag, analytics) and PR 2 (#103, `table-options.ts`) are merged. PR 3 (#104, the cards screen, switch links, e2e, a11y) is merged. PR 4 (the flag) was done by the Actions variable `NG_APP_SETUP_CARDS_ENABLED`, `true` since 2026-12-15, so the cards screen and, from 2026-12-17, the onboarding that replaced it for new devices are live ([onboarding-plan.md](onboarding-plan.md)). Because the flag was on days after PR 3, the baseline of section 4 point 3 was not collected: there is no run of new devices on the classic screen before the launch. A concurrent comparison needs the hold-back share of [section 7](#7-open-points).

Plan of 2026-12-15. Source of the design: `wireframes-start-tournament.html` (a local file, not committed) (Option 4, section 7). Nothing here is built yet.

## 1. Decisions (owner, 2026-12-15)

1. New devices get the onboarding ([onboarding-plan.md](onboarding-plan.md)): the format (SUPER or GRUPOS), the name, then the variation. The Option 4 cards (doubles type, player count, then one card per valid table) are its variation screen, filtered to the chosen format.
2. New devices get the new screen; returning devices keep the classic one. Both screens have a link to switch.
3. The classic screen is frozen during the test. Option 5 (fold the classic screen) is not done.
4. Only step 1 changes. Players, review and the moment the shared tournament is created stay as today.
5. Time shows only where `estimatedDuration` already computes it (short mixed Super 12 and Super 16).
6. In the cards flow, picking a short mixed Super 12 or a Super 16 card sets 6 games (the estimate assumes 6). The classic flow keeps 4.
7. Defaults are the same as today: mixed 12 starts on 3 courts, mixed 16 on 2 courts.
8. Acceptance is decided on step 1 completion, tournament started, and switch-back rate, plus the per-screen funnel of the onboarding (format → name → variation → step 1 completed, see [analytics.md](analytics.md)).
9. Sharing (local or shared, moderator fields) goes below the cards on the new screen.
10. Every valid card is shown (at most 4), none folded.
11. The test is open-ended: both flows stay, with the switch link, until the owner decides.

## 2. Impact of PR #101 on the wireframe

1. A new mixed Super 12 has only the short table, so a card label "Curta" contrasts with nothing. Cards are named by courts.
2. The wireframe pre-selects 3 courts for mixed 16; today's default is 2. Decision 7 keeps 2.
3. "Seu caminho" (`qualificationStats`) exists only for shared, non-group tournaments. On the new screen it shows inside the sharing block, as today.
4. "Repetir o último" is out of scope (new devices have no previous tournament). If it comes later, the copy must go through the `with*` rules so an old full-table mixed Super 12 is not recreated.

## 3. How a device gets its flow

1. A root service `SetupFlow` (`core/setup-flow.ts`) owns the choice. It reads and writes `LOCAL_STORE` key `setpoint.setup.flow`, value `cards` or `classic`.
2. `ShellStartup.restore()` decides it first of all (before anything is loaded or saved, otherwise the first save would make a new device look returning), only if the key is empty:
   1. new device: no `setpoint.tournament.v1` was loaded at start and the `SavedTournaments` library is empty, so it gets `cards`;
   2. otherwise `classic`.
3. It also stores `setpoint.setup.cohort` (`new` or `returning`) at that moment. That is the cohort for good. It is never recomputed, because once a new device adds players it would look returning.
4. The switch link on each screen sets the flow and fires `setup_flow_switched` (`from`, `to`). The choice sticks for the next tournament.
5. A runtime flag `setupCardsEnabled` (in `AppConfig`, default false, like `tvModeEnabled`) turns the whole thing on. When off, everyone is `classic`, no link shows, and the flow is not stored (the cohort still is, to collect the baseline). This is the kill switch. Turning it on or off is a config change, not a code change.

## 4. Measurement

1. `setup_flow` (`cards` or `classic`) and `setup_cohort` (`new` or `returning`) are added to `tournament_setup_step_viewed`, `_completed`, `_back`, `tournament_created` and `tournament_started`, in both flows.
2. `setup_flow_assigned` fires once, at assignment (`flow`, `cohort`).
3. Assignment by cohort means no new device stays on the classic screen at the same time. The comparison for new devices is therefore against new devices before the launch. That is why PR 1 ships these properties first, with the flag off: it collects that baseline under the same definition. It should run at least 2 to 4 weekends before PR 4.
4. Weekend effects and seasonality can still skew a before/after comparison. A small share of new devices (for example 10 to 20 %) held on the classic screen would fix that. That is a change to decision 2, so it is listed in [section 7](#7-open-points) and not built.
5. Switch-back rate: `setup_flow_switched` with `from: cards`, divided by `setup_flow_assigned` with `flow: cards`.
6. `docs/analytics.md` gets the new events and properties and the three funnels: step 1 viewed to completed, step 1 viewed to `tournament_started`, and switch-back. Each is broken down by `setup_flow` and `setup_cohort`.

## 5. What the new screen does

1. A new pure function `tableOptions(state)` in `domain/tournament-setup/` lists the cards for the current doubles type and size. Each card holds the mode, group format, courts and, for Grupos 20, the group size, plus rounds, matches per athlete, how many rest, and the estimate when there is one. It builds each card by applying the existing `with*` rules and drops what they refuse.
2. `withTableOption(state, option)` applies a card through the same rules. `tableSizes` and `withTableSize` drive the size chips (the classic `withSize` refuses 20 in a Super and 16 in groups, so the chips move to the mode that has the size). `withTableGames(previous, next)` sets 6 games on arriving at a table with an estimate and puts 4 back on leaving. Choosing a card must give the same `TournamentState` as the matching classic choices, so the same seed gives the same draw (the characterisation tests of PR #93 cover the classic side).
3. Grupos 20 is the one size whose courts stay outside the cards (4 values): group size cards plus a court chip row, as in the wireframe.
4. A new `setup-cards` component in `features/setup/components/` uses the same `SetupStore`. `setup.component.html` step 1 renders `app-setup-config` or `app-setup-cards` from `SetupFlow`. Steps 2 and 3 do not change.
5. Advanced settings (games, early finals, mixed final format, finals pairing) sit in a closed `<details>` under the cards, showing the current values. They use the same controls as the classic screen.
6. The tour is off in this flow, including the onboarding screens: the button is hidden and it does not start by itself. It points at classic control IDs, and it starts by itself for new devices, who are exactly the ones on this screen.
7. Text goes in `public/i18n/setup/pt-BR.json` under `setup.cards.*`.

## 6. Delivery in small PRs

| PR  | What goes in                                                                                                                                                                                                                                                                                                                                    | Risk                          |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| 1   | `SetupFlow` with the flag, the cohort decided once, the `setup_flow` and `setup_cohort` properties, `setup_flow_assigned`, and `docs/analytics.md`. No new screen: with the flag off everything is `classic`. Ship early to start the baseline.                                                                                                 | Low                           |
| 2   | `tableOptions` and `withTableOption` in `domain/tournament-setup/`, with unit tests and a property test: every card gives a schedule that passes `validateSchedule`, and applying a card matches the classic choices. No screen.                                                                                                                | Low                           |
| 3   | `setup-cards` component, the switch links on both screens, the tour off in cards. E2E for the cards flow, an e2e fixture option for the flow (default `classic`, so every existing test and baseline passes unchanged), new visual baselines for the cards screen named in the PR, and the a11y baseline at `{}` for it. Still behind the flag. | Medium                        |
| 4   | Turn `setupCardsEnabled` on in the deploy config. It now ships the onboarding (PRs 2 and 3 of the onboarding plan), not only the cards screen.                                                                                                                                                                                                  | Low, and reversible by config |

## 7. Open points

1. Optional: hold a share of new devices on the classic screen for a concurrent comparison ([section 4](#4-measurement), point 4).
2. "Somos 14" help for sizes with no format: not built. The chips show only valid sizes.
3. The wireframe's other PRs (confirm sheet, paste the list, sharing in the players step, repeat last) wait for the test result.
