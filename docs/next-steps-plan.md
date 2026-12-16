# Plan: next steps after the move to btfacil.com.br

Status: written 2026-12-16 after checking [custom-domain-plan.md](custom-domain-plan.md) against the live site, DNS, the repositories and the GitHub settings. In progress; the table below is updated as each step finishes.

| #   | Step                                                                   | State                                                                                                                                               |
| --- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | [Owner actions](#3-step-1-owner-actions-now-no-code)                   | In progress: SPF and DMARC done 2026-12-16, Search Console done 2026-12-16 (domain verified, sitemap processed), `btfacil-teste` deleted 2026-12-16 |
| 2   | [Phase 1 cleanup PR](#4-step-2-phase-1-cleanup-pr)                     | Done 2026-12-16 (notice and hint removed; GitHub variable `NG_APP_DEVICE_IMPORT_HINT` deleted after the push)                                       |
| 3   | [PR 4, trim CI](#5-step-3-pr-4-trim-ci-now)                            | In progress: branch `ci/trim-minutes`, PR open; merge is next, then measure after 2 weeks                                                           |
| 4   | [Release versioning](#6-step-4-release-versioning)                     | Not started                                                                                                                                         |
| 5   | [Rest of Phase 2](#7-step-5-the-rest-of-phase-2-from-about-2026-12-30) | Not started, from about 2026-12-30                                                                                                                  |

## 1. Where Phase 1 stands

Checked on 2026-12-16:

1. DNS is on Registro.br's advanced mode (`e.sec.dns.br`, `f.sec.dns.br`). The A, AAAA, `www` and GitHub verification records are in place. There is no DS record and no CAA record.
2. GitHub Pages serves `btfacil.com.br` with HTTPS enforced. `http://` and `www` both answer 301 to `https://btfacil.com.br/`.
3. Old links still work. GitHub answers 301 for `/bt-facil/<rest>` to `btfacil.com.br/<rest>` with the query kept (the browser keeps the hash). The stub repository forwards `/setpoint-beach-tennis/` and holds the export page, and its files match `old-address/`.
4. PR #110 has the import, the export page, the move notice, base path `/` everywhere, ADR 0010 and the docs. PR #111 added the old-address e2e test and `c2c9f77` the search and social metadata.
5. The owner checked these: the Supabase URLs and the magic link, the PostHog URLs, the round trip on a phone, the TV and the WhatsApp preview.

Where it differs from the plan:

1. **The move notice was never shown.** The cutover happened before any notice period, so the notice code is dead. The origin does not change in Phase 2, so it will not be needed again.
2. **The landing hint stays off** (decision 2026-12-16). GitHub's own 301 takes old `/bt-facil/` visitors straight to the new address, so they never see the stub's export prompt. The only ways they learn about the export are "Meus torneios" and the announcement.
3. **`/dashboard` and `/tv` answer HTTP 404.** The page is still the app (`404.html`), the same as before the move, and Phase 2 fixes it.
4. **The rehearsal repository `richardmvb/btfacil-teste` still exists**, but its DNS record was removed.

## 2. Decisions

Made by the owner on 2026-12-16:

| #   | Decision         | Choice                                                                                                   |
| --- | ---------------- | -------------------------------------------------------------------------------------------------------- |
| 1   | Landing hint     | Stays off                                                                                                |
| 2   | Phase 2          | Start the CI trim now (PR 4). Cloudflare and the private repository wait for about 2026-12-30            |
| 3   | Extra work items | Anti-spoofing DNS records, Google Search Console, release versioning                                     |
| 4   | Not now          | The e2e gaps (saved tournaments, offline sync, dashboard) stay as listed in the professionalization plan |

Still open, decided during the work:

| #   | Decision                                   | When                                   | Suggestion                                                                 |
| --- | ------------------------------------------ | -------------------------------------- | -------------------------------------------------------------------------- |
| 5   | Remove the landing hint code too           | [Step 2](#4-step-2-phase-1-cleanup-pr) | Decided 2026-12-16: yes, removed (`git revert` brings it back)             |
| 6   | Token that opens the release PR            | [Step 4](#6-step-4-release-versioning) | A GitHub App: unlike a personal token, it does not expire                  |
| 7   | First version number                       | Step 4                                 | `1.0.0`, to mark the launch on the domain                                  |
| 8   | Show the version in the app and in PostHog | Step 4                                 | No: the commit id already ties each error to its build and its source maps |

## 3. Step 1: owner actions (now, no code)

1. Add these records at Registro.br. The domain sends no e-mail, so they stop anyone from sending mail as `@btfacil.com.br`:

   | Name                    | Type | Value                |
   | ----------------------- | ---- | -------------------- |
   | `btfacil.com.br`        | TXT  | `v=spf1 -all`        |
   | `_dmarc.btfacil.com.br` | TXT  | `v=DMARC1; p=reject` |

   Check with `dig +short TXT btfacil.com.br` and `dig +short TXT _dmarc.btfacil.com.br`. If e-mail is ever sent from the domain (for example custom SMTP for the magic link), change the SPF record first.

2. Google Search Console: add a **Domain** property for `btfacil.com.br`, verify it with the TXT record it shows, and submit `https://btfacil.com.br/sitemap.xml`. Keep that TXT record for good, because removing it drops the verification.
3. Delete the rehearsal repository `richardmvb/btfacil-teste` ([custom-domain-plan.md 3.5](custom-domain-plan.md#35-rehearsal)).
4. Until 2026-12-30, watch PostHog for `device_backup_imported`, `archive_owner_mismatch` and `analytics_owner_mismatch` ([custom-domain-plan.md 3.9](custom-domain-plan.md#39-after-phase-1)).
5. On or after 2027-01-15, remove the `/bt-facil/` entries from Supabase's Redirect URLs (decision 12 of the domain plan).

## 4. Step 2: Phase 1 cleanup PR

1. Remove the move notice: `NG_APP_DOMAIN_MOVE_DATE` in `scripts/generate-runtime-config.cjs`, `src/env.d.ts`, the `AppConfig` port, its fake and the browser adapter, the shell's template and component, the `shell.domainMove.*` keys, the two workflow env lines, and their tests (`tests/runtime-config.test.cjs`, `app.component.spec.ts`, `runtime-config.spec.ts`).
2. If decision 5 is yes, remove the landing hint the same way (`NG_APP_DEVICE_IMPORT_HINT`, the `importHint` block and keys, and the landing specs and fakes), and delete the variable in GitHub. The "Trazer dados de outro endereço" action in "Meus torneios" stays.
3. In `CLAUDE.md`, update "What this is": BT Fácil, Angular 22, served at `btfacil.com.br`.
4. Tests: `npm run check`, plus `npm run e2e` for the shell. The visual baselines should not change, because both parts are off in the fixture.
5. Result: removing the hint left the import code used only by "Meus torneios", which pushed `library-dialog-component` over its 7 kB bundle budget. The import service now loads on the first file picked, and the button sits in an `@defer (on immediate)` block, so the budget stays as it was.

## 5. Step 3: PR 4, trim CI (now)

Follow [custom-domain-plan.md 5.2](custom-domain-plan.md#52-pr-4-trim-ci-to-fit-about-2000-minutes) unchanged: a deploy gate instead of re-running CI, a weekly instead of nightly run, visual and Lighthouse jobs path-filtered, and `pr-title` inside `changes`. While the repository is public the minutes are free, so the gain today is a faster deploy and a tested gate before the repository goes private. Branch protection stays on until [5.5](custom-domain-plan.md#55-make-the-repository-private).

Before merging, write down the minutes of the last 30 days, then compare after 2 weeks. Tests are the ones listed in 5.2.

What was built, and where it differs from 5.2:

1. The `gate` job and the weekly schedule are as written. A direct push to `main` is no longer deployed (the gate refuses it); from now on every change goes through a pull request, and `Deploy Manual (no CI)` is the way out for an emergency.
2. Visual runs when a style, template (also the inline ones in `*.component.ts`), font, text (`public/`) or baseline changes. Lighthouse runs when the entry, the shell, `ui/`, or the landing, dashboard, shared-view or TV-entry folder changes. Both always run in the weekly run. The script is tested in the PR with 12 sets of changed files.
3. `pr-title` stays its own job. Moving it into `changes` would not save a minute: it needs Node and `npm ci`, so the merged job would bill 2 minutes instead of 1 plus 1, and it would delay every other job.
4. The gate was run against real history before the PR: a squash-merged PR with green CI passes; a direct push and a PR whose last `CI passed` was red (PR 109) are refused.

## 6. Step 4: release versioning

Today the build id is the commit (`BUILD_ID`, 7 characters), the build number is the commit count, `package.json` says `0.1.0`, and there are no tags and no `CHANGELOG.md`.

1. Add `.github/workflows/release-please.yml`, run on every push to `main`, with `googleapis/release-please-action` pinned by SHA, `release-type: node`, plus `release-please-config.json` and `.release-please-manifest.json` starting at the version from decision 7.
2. The release PR must run CI, or branch protection (and later the deploy gate) blocks it. A PR opened with the default `GITHUB_TOKEN` does not trigger other workflows, so the action uses the token from decision 6. For a GitHub App: create the app with "Contents" and "Pull requests" write access, install it on `bt-facil` only, store `RELEASE_APP_ID` and `RELEASE_APP_PRIVATE_KEY`, and get the token with `actions/create-github-app-token`, pinned by SHA.
3. The deploy does not change: every merge to `main` still deploys. A tag marks the commit of a release, and a rollback is `deploy-manual.yml` run on the previous tag.
4. Docs: `docs/releasing.md` (how a release is cut, rollback by tag) and `CLAUDE.md` (commands).

Tests:

1. Merge a `feat:` PR and check that the release PR opens with the changelog and that CI runs on it.
2. Merge the release PR and check the tag, the GitHub release and the deploy.
3. Run the rollback once on purpose: `deploy-manual.yml` on the previous tag, then again on the latest one. This is the professionalization plan's Verification item "tested once on purpose".

## 7. Step 5: the rest of Phase 2 (from about 2026-12-30)

PR 5, the cutover to Cloudflare and the private repository go as in [custom-domain-plan.md 5.3 to 5.5](custom-domain-plan.md#53-pr-5-cloudflare-deploy-and-headers). This review added two corrections, already written into that plan's step 5.4:

1. The stub's `redirect.js` sends a bare `/bt-facil/` visit on a device with data to `/bt-facil/exportar/`. Today no request reaches that branch, because GitHub answers `/bt-facil/` itself. In Phase 2 the user site will answer it, so point it at `/setpoint-beach-tennis/exportar/` (same origin, same storage) instead of copying the export page.
2. The Cloudflare zone must also copy the SPF, DMARC and Search Console TXT records from [step 1](#3-step-1-owner-actions-now-no-code).

## 8. Not in this plan

1. The e2e gaps (decision 4) and the other open parts of the professionalization plan (router, design-system leftovers, `en`, service worker).
2. DNSSEC: turn it on in Cloudflare after Phase 2. A DS record during the nameserver change is the risk 5 of the domain plan.
3. Custom SMTP for the magic link, per-PR preview deploys, path URLs (as in [custom-domain-plan.md 7](custom-domain-plan.md#7-not-in-this-plan)).
