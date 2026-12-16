# Plan: the Finais page, semifinal and final, finishing early and the finals score

Requests from the owner (2026-12-16), after the finals format work ([open-super-16-and-finals-format-plan.md](open-super-16-and-finals-format-plan.md)):

1. Can the organizer play only semifinals and final, without quarterfinals?
2. Supers with more than ten rounds: the option to finish early, once everybody has played the same number of matches, is on by default.
3. The finals leave the Ranking page for their own menu item, locked until the finals can be generated.
4. A wrong score typed in a final turns red, as it does in the rounds.
5. The final and the 3rd place match only: an optional professional format (ITF), 2 sets to 6 games with a tie-break at 6 to 6 and, at one set all, a super tie-break to 10 points.

Wireframes: `wireframes-finals-menu.html` (repo root, not committed).

## 1. What exists today

1. Finals formats: "Final direta" (the top 8 make 4 pairs, final and 3rd place) and, with 16 athletes or more, "Quartas, semi e final" (the top 16 make 8 pairs). Grupos 20 has its own bracket with byes. There is no semifinal-only format.
2. Early finals exist only for the mixed Super 24 on 3 courts (`earlyFinalsEnabled`, off by default, set in the wizard). `earlyFinalsReady` ([finals.ts](../src/app/domain/tournament-play/finals.ts)) is true whenever every athlete has the same number of scored matches, with no minimum. Once the finals exist the rounds are locked (`roundsLocked`), and when the tournament is finished the unplayed matches are hidden from guests and the TV (`viewerRounds`).
3. The format choice, "Gerar finais", the finals (Jogos | Chave), "Trocar formato", the podium and "Finalizar torneio" all live on the Ranking page ([ranking-page.component.html](../src/app/features/tournament/ranking/ranking-page.component.html)). The guest view already has its own Finais section; the TV is not affected.
4. Round scores are kept as a draft until they are valid (`isValidRoundScore`), and an invalid draft shows the fields in red with "Placar incompleto ou inválido" ([match-score-form](../src/app/features/tournament/components/match-score-form.component.html)). A final's games and tie-break are saved on every keystroke (`TournamentStore.finalScoreChanged`, `withFinalScore`) and `finalScoreStatus` has no invalid state, so 9 to 3 reads "Set em andamento" and is sent to guests and the TV.
5. Every final match is one set to 6 games with a tie-break at 6 to 6 (`FinalsService.winnerSide`). The championship can also be scored point by point (`calculateFinalLiveScore`), which uses the padel score engine with `sets: 3, superTieBreak: false` and stops after the first set.

## 2. Owner decisions

| #   | Question                         | Decision                                                                                                                                                       |
| --- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Which tournaments get semifinals | Only where the finals choice already shows (16 athletes or more): a third card "Semi e final"                                                                  |
| 2   | When the early finish is offered | A switch, on by default for Supers with more than 10 rounds; the offer shows at every point where everybody is equal, from half the matches of each athlete on |
| 3   | Running tournaments              | Only tournaments drawn after the release (stamped at the draw)                                                                                                 |
| 4   | The Finais menu item             | Always visible, locked (grey, lock, a tip when tapped) until the finals can be generated; a gold dot while they can be generated and do not exist yet          |
| 5   | Wrong final scores               | Red, as in the rounds, for every final match (quarterfinals, semifinals, final, 3rd place)                                                                     |
| 6   | Professional format              | Optional, off by default, only for the final and the 3rd place match; one choice for both matches; point-by-point scoring supported                            |

## 3. PR 1: the Finais page

1. `Page` gains `'finals'`. The menu shows "Finais" between Ranking and Projeção, with a trophy icon. The page does not change the address (pages never do), so the URL contract is untouched.
2. The lock: a domain function `finalsPageStatus(state, standings)` returns `locked`, `ready` (the finals can be generated and none exist) or `open` (they exist), ignoring the edit permission, so a viewer with no edit rights can still open existing finals. `ShellState.finalsPage` exposes it as a signal for the menu. A locked tap shows the reason with `Notices.show` ("As finais liberam quando todas as partidas tiverem placar."); the item has `aria-disabled` and a label that says it is locked, as Projeção does. The gold dot shows while `canGenerateFinals` holds and there are no finals (no storage).
3. A new `appFinalsPage` (`features/tournament/finals/`) takes the generate card and the finals card from the Ranking page unchanged. The Ranking page keeps only the ranking. In group tournaments the board no longer folds on the organizer page (the fold existed because the finals sat above the board); `folded` and the `fold` input are removed if nothing else reads them.
4. Partidas: the end-of-rounds button "Ranking e finais →" becomes "Ir para as finais →" and opens the Finais page.
5. Size: the tournament chunk is at 115.45 of 116 kB. The Finais page goes in its own chunk (`@defer` inside `TournamentComponent`) and is added to `prefetchTournamentViews`, so it still opens offline. Moving the two cards out should lower the tournament chunk.
6. Tests: unit specs for `finalsPageStatus` and the menu lock; the e2e helper `generateFinals` opens the Finais page first, and the e2e that look for the finals on Ranking change to Finais; the Finais page joins the a11y suite (must be `{}`) and the page announcer test; the visual baselines are paused (owner, 2026-12-16), so none is regenerated in this plan; when they are turned back on they are regenerated once.

## 4. PR 2: wrong final scores in red

1. A pure `finalSetStatus(games, tieBreak)` in `domain/tournament-play/score-entry.ts` says whether a set's numbers are impossible. Impossible games: either side above 7, 7 against fewer than 5, or 7 to 7. Impossible tie-break: a side above 7 that does not win by exactly 2 (12 to 5). The super tie-break of PR 5 uses the same rule with 10. Possible partial scores (3 to 2, 5 to 5, a tie-break at 5 to 3) are not errors.
2. `finalScoreStatus` gains `'invalid'`, with a reason (`games` or `tieBreak`) so the line under the match says what is wrong.
3. The store keeps an impossible final score as a draft, as it does for round scores (the same `drafts` map, keyed by match id, already saved per device): it is not saved, so guests, the TV and the podium never see it. A possible score clears the draft and saves as today.
4. `match-score-form` already turns the games red on `'invalid'`; the tie-break fields of the finals card get the same class. Text in the `organizer` scope.
5. Point-by-point scoring is unchanged: its score comes from the count, not from typed numbers.
6. Tests: specs for every impossible case and the possible partial ones; a store spec that an impossible final score is not saved; e2e: type 9 to 3 in a final, see the red field and that the podium does not change.

## 5. PR 3: semifinal and final

1. `FinalsFormat` becomes `'direct' | 'semis' | 'knockout'`; the storage validator accepts `'semis'`; persisted fixture version.
2. `format.ts`: `usesSemifinalFinals(state)` (the choice is offered and is `'semis'`). Finalists stay 8 (4 per gender), so the cut, the tie draw, the ranking board and the explanations do not change. `offersFinalsPairing` also covers open semis (crossed 1+3, 2+4, 5+7, 6+8, or the 4 best as heads with partners drawn from 5 to 8); `pairQualifiers` accepts 8.
3. `FinalsService.createSemifinals(pairs)` for 4 pairs D1 to D4: `final-sf-1` D1 × D4, `final-sf-2` D2 × D3, then championship and 3rd place. Mixed: man and woman of the same place make a pair. `updatePodium` fills the final from the semifinals whenever they exist (today only after quarterfinals or byes).
4. `finalsBracket` gets a four-pair layout (semifinals and final), so the Chave view, the guest view and the TV draw it.
5. The format choice shows three cards; "Ver exemplo" draws the semifinal format too; `finals_generated` reports `finals_format: 'semis'`.
6. Tests: specs for the new service method, the podium after semifinals, the layout and the pairing of 8; the existing finals characterisation stays unchanged; e2e: an open Super 16 from the rounds to a semifinal podium.

## 6. PR 4: finishing the rounds early

1. `TournamentState.earlyFinish?: boolean`. `TournamentLifecycle.generateSchedule` stamps `true` for a Super with more than 10 rounds (open Super 12, Super 16, Super 24 open and mixed). Missing means off, so every tournament drawn before keeps all its rounds. Persisted fixture version.
2. `earlyFinalsReady` also holds when `earlyFinish` is on, every athlete has the same number of scored matches, and that number is at least half of each athlete's planned matches (the schedule's matches times 4 over the roster). The rule of the mixed Super 24 early finals (no minimum) stays as it is.
3. Ajustes: a switch "Pode encerrar antes" (with the round it starts from) while the finals do not exist, for the tournaments that have the stamp. The wizard gets no switch (see [section 9](#9-open-points-for-approval)).
4. Partidas: at a point where the finals can be generated early, the round navigation shows "Ir para as finais →" next to the arrows (the arrows stay, so the organizer can keep playing). The Finais page explains that the remaining rounds will not be played, as `earlyText` does today.
5. Once the finals exist after an early finish, the live view does not hide the unplayed matches (owner, 2026-12-16): the rounds show three states, a match with a score ("ENCERRADA"), a match cancelled by the early finish ("CANCELADA", dashed card and badge, the round header says "ENCERRAMENTO ANTECIPADO") and a match still to be played ("AGUARDANDO", "EM QUADRA"; only while the finals do not exist). No round is on court after the cut (`roundsCutShort`, `isCancelledMatch` in `domain/tournament-view/rounds.ts`). The progress counts only the matches that can still be played or were played, and the report leaves the cancelled ones out. The organizer's Partidas keeps them, locked.
6. Analytics: `finals_generated` gains `early_finish: true` when rounds were left.
7. Tests: specs for the stamp per format, the readiness rule (equal but under half, equal and at half, unequal), `viewerRounds` and progress; e2e: an open Super 16 ended at half its rounds.

## 7. PR 5: the professional format for the final and 3rd place

1. Rule (ITF): 2 sets to 6 games, a tie-break to 7 points (win by 2) at 6 to 6 in a set; at one set all, a super tie-break to 10 points (win by 2) decides. Quarterfinals and semifinals stay one set.
2. Data: a final match in this format carries `bestOf: 3` and `sets` (up to three entries of games and tie-break points; the third holds the super tie-break points). `scoreA` and `scoreB` hold the sets won once there is a result, so a reader that shows one number per side still reads right. Missing `bestOf` means one set, so every stored and shared tournament reads as before. Validated in `storage.service.ts`; persisted fixture version.
3. The choice: on the Finais page, "Formato do jogo" with "1 set" and "Profissional (ITF)" (option 1 in the wireframe: one choice for both matches), off by default. It sets `bestOf` on the championship and the 3rd place match and can change until either has a score. Shown in every finals format, including fixed pairs and Grupos 20, never in the rounds or the wizard.
4. `FinalsService.winnerSide` reads the sets when `bestOf` is 3: two sets won, or one set each and the super tie-break won. `updatePodium` and the podium are unchanged.
5. Score entry: the finals card shows one line per set and opens the super tie-break line only at one set all. Every line uses the red rule of PR 2 (the super tie-break with 10). Saved per line as today.
6. Display: `shownScore` and its readers (bracket, battle card, player matches, report, TV podium and arena) show "6-4 3-6 [10-8]" for a match of 3 sets.
7. Point by point (PR 5b, done 2026-12-16; split off 5a so each PR stays small; the live toggle shows for a professional championship, the format can change while live scoring is on until the first point, and the TV and the live board show the sets): `calculateFinalLiveScore` takes the match's format and creates the engine with 3 sets and the super tie-break when the match is professional (checked 2026-12-16: at one set all the engine opens a super tie-break to 10, and 10 to 9 does not end it, 11 to 9 does). The TV arena's game and match point banner reads the same engine.
8. Analytics: `finals_generated` or the score event reports `final_format: 'pro'` (an enum only).
9. Tests: specs for `winnerSide` over every outcome (2 to 0, 2 to 1 by the super tie-break, incomplete), the score lines, the live engine with the super tie-break and `shownScore`; e2e: a final played in the professional format to the podium.

## 8. PR order

1. Finais page, 2. wrong final scores in red, 3. semifinal and final, 4. early finish, 5. professional format. Each PR is green on its own. PR 2 comes before PR 5 because the professional score lines reuse its rule.

## 9. Open points for approval

1. The wizard switch for the early finish: the wireframe put it in the wizard and in Ajustes. Step 1 of the wizard has two versions while the start-screen comparison runs (the classic one is frozen), so this plan puts the switch only in Ajustes, on by default. Say if it must be in the wizard too.
2. Rollback: the release before rejects a stored tournament with `finalsFormat: 'semis'`, and does not know `bestOf`, so it would show a professional final as 2 to 1 with no winner. Rolling back after people use these would break those devices' tournaments. Same trade-off as #114.
3. The phone menu goes from 6 to 7 items (8 with Projeção): about 48 px per item at 390 px. The labels are already 8 px. It fits; check it by eye at 390 px, since the visual baselines are paused.

## 10. Out of scope

1. Semifinals for tournaments of 8 to 12 athletes and for fixed pairs.
2. Early finish for Supers of 10 rounds or fewer, and for group tournaments.
3. The professional format for quarterfinals, semifinals or the rounds.
4. Changes to the guest view's sections and to the TV scenes beyond showing the sets.

## 11. Status

| PR                     | Status                                                 |
| ---------------------- | ------------------------------------------------------ |
| 1. Finais page         | Merged #117 (`08dce38`, 2026-12-16)                    |
| 2. Wrong final scores  | Built on branch `feat/final-score-validation`, PR open |
| 3. Semifinal finals    | Planned                                                |
| 4. Early finish        | Planned                                                |
| 5. Professional format | Planned                                                |
