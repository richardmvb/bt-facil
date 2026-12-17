# First-visit onboarding: format, name, variation

**Status 2026-12-17:** PR 1 (#127, the domain), PR 2 (#128, the screens) and PR 3 (#129, the help sheet) are merged. PR 4 (the flag) needed no code: the Actions variable `NG_APP_SETUP_CARDS_ENABLED` has been `true` since 2026-12-15, so the onboarding has been live for new devices on `btfacil.com.br` since the deploy of #128 (2026-12-17). Turning it off is the rollback in [releasing.md](releasing.md#setup-cards-flag); what to watch is in [analytics.md](analytics.md#setup-screen-comparison-onboarding-vs-classic). Owner decisions taken on 2026-12-17 from `wireframes-onboarding.html` (a local file at the repo root, not committed). This plan changes [the start-screen plan](start-screen-ab-plan.md): the onboarding replaces its cards screen for new devices ([section 7](#7-changes-to-the-start-screen-plan)).

## 1. Decisions (owner, 2026-12-17)

1. Flow: two big animated cards (SUPER, GRUPOS), then the name, then the variation. Each card has a "Como funciona" link that opens a sheet.
2. Duplas fixas stay inside Grupos, as a choice on the variation screen. The first screen has two cards only.
3. The name can be skipped. Suggestions are offered; "Pular" keeps a default made of the format and the date.
4. The onboarding replaces the cards arm of the A/B test. New devices get it, returning devices keep the classic screen.
5. Aberto or Misto is the first control of the variation screen.
6. Both big cards loop their animation. With reduced motion they show the first frame.
7. Time shows only where `estimatedDuration` computes it, as today.
8. The first screen has "Já usei antes: tela completa", which switches to the classic screen like the current switch link.

## 2. What exists and is reused

1. `SetupFlow` (`core/setup-flow.ts`), the `setupCardsEnabled` flag, the cohort and the `setup_flow` property. The flow value stays `cards`: from now on it means the onboarding (the flag has never been on in production, so no `cards` data exists to mix up).
2. `setup-cards` (`features/setup/components/`) becomes the variation screen, rendered inside the same `@defer` block in `setup.component.html`, so the whole onboarding is one lazy chunk and the `setup-component` budget (78.5 of 84 kB) only sees the frame changes.
3. `tableOptions`, `withTableOption`, `withTableGames`, `tableSizes` and `withTableSize` (`domain/tournament-setup/table-options.ts`). Every table card number on the wireframe already comes from them.
4. `withTournamentMode` (`setup-rules.ts`) applies the SUPER or GRUPOS choice, with its existing size and courts normalization.
5. `DialogService.open(component, { data, labelledBy, sheetBelow })` for the help sheet (focus trap, Escape, backdrop and focus return are already handled).
6. `SetupProgress` events (`tournament_setup_step_viewed`, `_completed`, `_back`). The onboarding stays inside step 1, so the step funnel keeps its meaning.

## 3. Behaviour

### 3.1 Screens

The three screens are sub-screens of wizard step 1, held in `SetupStore.onboardingScreen` (`'format' | 'name' | 'variation'`), a store signal (page-scoped, like the store). Step 2 (players) and step 3 (review) do not change.

1. **format**: heading "Que torneio vai ser?", two big buttons (SUPER, GRUPOS), each with its animation, a one-line description and a "Como funciona ›" button. Tapping a big button calls `chooseFormat(mode)` and goes to **name**. There is no Continuar button on this screen. At the bottom: "Já usei antes: tela completa" (`store.switchFlow('classic')`).
2. **name**: heading "Como se chama?", the name field, suggestion chips (buttons that fill the field), "Continuar" and "Pular, chamar de "{default}"". Enter in the field is Continuar.
3. **variation**: the current `setup-cards` screen without the name field, with the tables of the chosen format only ([section 3.3](#33-variation-screen)). The frame's existing `#setupNext` button ("Adicionar jogadores", or "Criar torneio compartilhado" when shared) leaves step 1, as today.

### 3.2 Moving around

1. `chooseFormat(mode)`: when the mode differs, `withTableGames(state, withTournamentMode(state, mode))`; the same mode keeps the state as it is (choices made earlier are kept). Then the screen becomes `name`.
2. A back button at the top of **name** and **variation** ("‹ Super", "‹ {name}") goes one screen back. Choices are kept.
3. Leaving step 2 back to step 1 (`previous()` or `goTo(1)`) shows **variation**, since everything is already chosen. A new store (the page created again) starts on **format**.
4. On each screen change, focus moves to that screen's heading (`tabindex="-1"`), so a screen reader hears the new screen. The frame's `h2` (`frame.title1`) and kicker are hidden in the cards flow; each screen renders its own `h2`.
5. The frame hides `#setupNext` on **format** and **name** (`store.flow() !== 'cards' || store.onboardingScreen() === 'variation'`).
6. Three small dots at the top of the panel show the screen (decorative, `aria-hidden`; the heading carries the meaning).

### 3.3 Variation screen

1. The table list is `tableOptions(state)` filtered to the chosen mode. For GRUPOS this already gives "partners change" and "Duplas já formadas" as two cards (and the two 20-athlete group sizes for open 20), which is decision 2 with no new control.
2. In the cards flow the labels change: the list label for GRUPOS reads "Parceiros", and the rotating groups card reads "Mudam a cada jogo" (key change in `setup/pt-BR.json`; `setup-cards` is used only by this flow).
3. The size chips show only the sizes of the chosen mode: `tableSizes(state, mode)` gains an optional `mode` that restricts `FORMATS`, and `withTableSize(state, size, mode)` the same, so a size chip never moves the tournament to the other format. Without `mode` both behave as today.
4. Everything else stays: Aberto/Misto first, courts for the 20-athlete groups, the estimate note, sharing and the moderator fields, "Ajustes avançados", the feedback block. The old "Usar a tela clássica" link at the bottom goes; the switch now lives on **format**.

### 3.4 Name

1. A pure function `nameSuggestions(mode, date)` in `domain/tournament-setup/name-suggestions.ts` returns data, not text: `[{ kind: 'weekday', weekday }, { kind: 'date', day, month }]`. The component translates them (`onboarding.name.weekday`: "{{format}} de {{weekday}}", `onboarding.name.date`: "{{format}} {{day}}/{{month}}"), the weekday from seven keys (`onboarding.weekday.0` to `6`: "domingo", "segunda", ...). The format word is "Super" or "Grupos". The wireframe's "Super da arena" is dropped: the app knows no venue.
2. The date comes from `CLOCK.date()`, never `new Date()`.
3. A new tournament holds the name "Super de sábado" (`newTournament`); `chooseFormat` clears it while nobody has typed or chosen a name, so the field starts empty and the placeholder is the weekday suggestion. "Pular" sets the name to the date suggestion and goes to **variation**. An empty name on Continuar does the same. `withTrimmedName` still guards step 1's exit.
4. The completion of **name** records how the name was set: `typed`, `suggested` or `skipped` (see [section 5](#5-analytics)). The name itself is never sent.

### 3.5 Animations

1. One component, `format-animation` (`features/setup/components/`), input `kind: 'super' | 'groups'`, inline SVG drawn from the wireframe. It is decorative (`aria-hidden="true"`); the card text says the same thing.
2. CSS keyframes in its own `.css`, colours from `tokens.css` only (Stylelint forbids colour literals). Use existing tokens (`--surface-soft`, `--border`, `--muted`, `--text`, `--accent`); if a court colour is needed, add one themed token and pin it in `e2e/design-tokens.spec.ts` for both themes.
3. `@media (prefers-reduced-motion: reduce)` stops every animation; the first frame must read on its own ("RODADA 1 · A COM B", the two groups). The round labels are SVG `<text>`, so they are Transloco text, not hard-coded.
4. The wireframe's small fixed-pairs animation is dropped: the variation cards are text-only choice cards.

### 3.6 Help sheet

1. `format-help-dialog` (`features/setup/components/`), opened with `DialogService.open(FormatHelpDialogComponent, { data: { mode }, labelledBy, sheetBelow })`. It shows the heading, the large animation, three short facts and "Escolher Super" / "Escolher Grupos".
2. "Escolher" closes the dialog with the mode; the format screen then calls `chooseFormat(mode)`. Closing it any other way does nothing.
3. The facts are text keys only, no numbers that depend on the table (the wireframe's "Com 12 atletas em 3 quadras: 11 jogos cada" is dropped; ranges like "De 8 a 24 atletas" are fine).

## 4. Text

All text in `public/i18n/setup/pt-BR.json` under `onboarding.*` (format, name, help, weekday, animation labels), plus the two label changes of [section 3.3](#33-variation-screen). `cards.switchToClassic` becomes unused when its link goes: delete it (`npm run i18n:check` fails on unused keys). No raw Portuguese in templates or string literals (`scripts/check-raw-text.mjs`).

## 5. Analytics

1. `tournament_setup_onboarding_viewed` with `screen` (`format`, `name`, `variation`) and the usual `setup_flow` and `setup_cohort`, on each screen shown. This gives the drop-off per screen inside step 1.
2. `tournament_setup_format_chosen` with `tournament_mode` and `from` (`card` or `help`).
3. `setup_format_help_opened` with `tournament_mode`.
4. `tournament_setup_name_set` with `how` (`typed`, `suggested`, `skipped`).
5. `docs/analytics.md`: add the four events to the table, and in "Setup screen comparison" say that `setup_flow: cards` is the onboarding, add the per-screen funnel (format → name → variation → step 1 completed) and the help-opened rate.

## 6. Tests

1. **Unit, domain:** `name-suggestions.spec.ts` (weekday and date for a fixed date, the turn of the month); `table-options.spec.ts` for `tableSizes` and `withTableSize` with `mode` (super never offers 20, groups never 10 or 16, a chip never changes the mode), and the existing property test extended so every option of a mode keeps that mode.
2. **Unit, store:** `chooseFormat` (same mode keeps the state; GRUPOS from the default mixed 16 applies `withTournamentMode`), the screen order, back, name typed, suggested and skipped (with a fake `CLOCK`), `previous()` from step 2 showing **variation**, and the four analytics events.
3. **Unit, components:** format (two buttons, help opens the dialog through a fake `DialogService`, "Escolher" chooses), name (chips fill the field, Enter continues), animation (renders both kinds, `aria-hidden`).
4. **E2E** (`e2e/setup-cards.spec.ts`, rewritten; fixture option `setupCards: true` stays):
   1. SUPER → skip the name → Misto, 12, the 2-court table → 9 rounds drawn; the name is the date default.
   2. GRUPOS → typed name → open 20 → group size and courts shown, only group sizes in the chips.
   3. The help sheet opens from GRUPOS, Escape closes it with nothing chosen, "Escolher Grupos" chooses.
   4. "Já usei antes" goes to the classic screen; the classic link goes back to the onboarding.
   5. Back from step 2 shows the variation screen with the choices kept.
5. **Accessibility:** `e2e/accessibility.spec.ts` scans the format screen, the help sheet and the name screen (new keys `setup-onboarding-format`, `setup-onboarding-help`, `setup-onboarding-name` in `a11y-baseline.json`, each `{}`); the existing `setup-cards` scans now reach the variation screen through the onboarding. `e2e/a11y-navigation.spec.ts`: focus on the heading after each screen change, and the animations stopped under `reducedMotion: 'reduce'`.
6. **Visual baselines:** paused (owner decision 2026-12-16), so no new PNGs. When they are turned back on, add the three onboarding screens.
7. Coverage thresholds must not drop; the new domain function is fully covered.

## 7. Changes to the start-screen plan

Edit [docs/start-screen-ab-plan.md](start-screen-ab-plan.md) in PR 2:

1. Decision 1: new devices get the onboarding (format, name, variation); the cards screen is its variation screen.
2. Decision 4 stays: only step 1 changes.
3. Decision 8 stays; add the per-screen funnel of [section 5](#5-analytics).
4. Section 5 point 6: the tour stays off in this flow.
5. PR 4 (turn the flag on) now ships the onboarding.

## 8. Delivery in small PRs

| PR  | What goes in                                                                                                                                                                                                                                                                                                                 | Risk   |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| 1   | Domain only: `tableSizes` and `withTableSize` with `mode`, `nameSuggestions`, their unit and property tests. No screen.                                                                                                                                                                                                      | Low    |
| 2   | The onboarding behind the flag: `onboardingScreen` and `chooseFormat` in `SetupStore`, the format screen with `format-animation`, the name screen, `setup-cards` trimmed and filtered, the frame changes, text, the analytics events and `docs/analytics.md`, the start-screen plan edits, e2e 1, 2, 4 and 5, accessibility. | Medium |
| 3   | The help sheet: `format-help-dialog`, the "Como funciona" buttons, `setup_format_help_opened`, e2e 3, its accessibility scan.                                                                                                                                                                                                | Low    |
| 4   | Turn `setupCardsEnabled` on. Already done by the variable (2026-12-15); the docs PR only records it and lists what to watch.                                                                                                                                                                                                 | Low    |

Each PR runs `npm run check`, `npm run i18n:check` and `npm run e2e`. Check the size of the lazy setup chunks in the build output after PR 2 and say it in the PR.

## 9. Open points

1. Decided 2026-12-17: GRUPOS keeps whatever `withTournamentMode` gives (a Super of 16 that is mixed falls back to size 8), with no special case. A brand-new tournament is an open Super of 8, so GRUPOS on a new device is open groups of 8.
2. The wireframe's "Super da arena" suggestion needs a venue the app does not know; dropped unless the owner wants a saved venue.
