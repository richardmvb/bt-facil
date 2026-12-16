# Ajustes in three tabs: plan

Wireframes: `wireframes-ajustes.html` (repo root, untracked). One PR, `feat(tournament): split Ajustes into three tabs`. No stored data and no database change.

## Decisions (owner, 2026-12-16)

1. Layout: three tabs, Compartilhar, Torneio and Dados.
2. The tournament name stays locked after the draw.
3. Games to win keeps today's rule (it can change at any time).
4. `tournament_settings_saved` is dropped, with no replacement event.
5. "Iniciar novo torneio" lives in Dados while the tournament is running. When it has finished, it also shows at the top of the page, above the tabs.
6. Defaults I chose (not yet confirmed): Compartilhar opens first, and the final report sits at the top of Compartilhar once the tournament has finished.

## What each tab holds

| Tab          | Content                                                                                                                                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Compartilhar | the report (finished only), live link card with the TV panel, sync card (only when sync is available)                                                                                                                     |
| Torneio      | "Regras em jogo": games to win, "Pode encerrar antes" (when `offersEarlyFinishSwitch`), "Duplas da fase final" (Grupos 20 only); then the read-only summary of what the draw fixed, with "Como a tabela é montada" folded |
| Dados        | backup (Meus torneios, export, import), "Novo torneio" card, footer link "Rever a página inicial"                                                                                                                         |

Above the tabs, only when `store.state().finishedAt`: a banner with "Iniciar novo torneio". It calls the same `store.request({ kind: 'reset' })`, so the confirmation and the unsynced-changes check do not change. Dados does not repeat the card while the banner shows, so the button is never twice on one screen.

## Changes

1. `settings/settings-page.component.html` and `.ts`: a tab switch, one `@switch` over a `tab` signal (`'share' | 'tournament' | 'data'`, default `'share'`, not stored). The switch reuses the `.queue-toggle` group with `aria-pressed` buttons from the Rounds page, with the three labels. The disabled selects and the save button go. The summary is a `dl` (name, format, doubles type, participants, courts, rounds, and group options for groups). "Como a tabela é montada" moves into a `details` and keeps its `@if` list as it is.
2. A small `new-tournament-card` component (the reset button and its text), used by Dados and by the finished banner (the banner may be the same markup with a variant, no second component).
3. `data-card.component.*`: remove the reset button and the `data-card-primary` rule (`order: -1`).
4. `tournament.store.ts`: delete `saveSettings` and its analytics call, and the mutators only the old form used (`setName`, `changeSize`, `changeCourts`, `changeTournamentMode`, `changeDoublesFormat`, `changeGroupSize`, `changeGroupFormat`, and the `availableSizes` and `availableCourts` computeds). Check that nothing else uses `notices.settingsSaved`, then delete that key too.
5. `public/i18n/organizer/pt-BR.json`: new keys for the tab labels, the summary, the "Regras em jogo" card (with the fixed line "As alterações são salvas na hora.", no state) and the new-tournament card. Remove keys that become unused (`settings.save`, `settings.kicker`, and the disabled-field labels that the summary no longer needs). `npm run i18n:check` and the raw-text check must pass.
6. `docs/analytics.md`: remove the `tournament_settings_saved` row.
7. CSS: the tab switch and the summary in `settings-page.component.css`, colours from tokens only. Same two-class rule for tables is not needed here.

## Tests

1. `settings-page.component.spec.ts`: drop the save test. Add: Compartilhar is the first tab; each tab shows its cards; the finished banner shows only when `finishedAt` is set; games to win still saves on change; the summary shows the locked values.
2. `tournament.store.spec.ts`: remove the `tournament_settings_saved` expectation.
3. e2e that open Ajustes and wait for "Regras do torneio" (`accessibility.spec.ts`, `a11y-navigation.spec.ts`, `groups20.spec.ts`, and any that change games to win or the pairing): go through the Torneio tab first. The a11y scan covers each tab for the settings screen; the baseline must stay at zero.
4. `e2e/url-contract.spec.ts` is unaffected (the URL does not change).

## Risks

- The a11y baseline lists settings as one screen. The scan should run once per tab; extend `e2e/accessibility.spec.ts` for that and keep every entry at `{}`.
- The `tournament-component` bundle budget was close (115.45 of 116 kB after the Open 16 PR); the Ajustes page is in that chunk. Removing the form selects should leave room, but check `npm run build` before pushing, and do not raise the budget without asking.
- No commit or push until asked. The wireframe file stays untracked and out of any commit.
