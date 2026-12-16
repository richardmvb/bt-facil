# Plan: move BT Fácil to btfacil.com.br

Status: Phase 1 done 2026-12-15 (PRs #110, #111); Phase 2 not started. What is left and the follow-up work: [next-steps-plan.md](next-steps-plan.md). This is the "separate plan" that the Branding section of [professionalization-plan.md](professionalization-plan.md#branding-bt-fácil-and-future-domain) asks for before changing the origin.

## 1. Goal and what changes

Today the app is served at `https://richardmvb.github.io/bt-facil/` from GitHub Pages, with a public repository. A stub repository (`richardmvb/setpoint-beach-tennis`) forwards the older `/setpoint-beach-tennis/` addresses to `/bt-facil/`.

The target is `https://btfacil.com.br/` (base path `/`), in two phases:

1. **Phase 1:** the domain goes on the current GitHub Pages site. The repository stays public. Users move their device data with an export file.
2. **Phase 2:** hosting moves to Cloudflare (free tier), with real security headers, and the repository becomes private on GitHub Free. The origin does not change in this phase, so device data is not affected.

The origin change happens once, in Phase 1. Browser storage (`localStorage`) belongs to the origin, so a redirect alone leaves every saved tournament, profile and Supabase session behind on `richardmvb.github.io`. Section [4](#4-moving-device-data) covers how it moves.

## 2. Decisions

Made by the owner on 2026-12-15:

| #   | Decision                   | Choice                                                                                                                                                              |
| --- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Hosting                    | Phase 1: public repository, GitHub Pages with the custom domain. Phase 2: Cloudflare free tier, repository private on GitHub Free                                   |
| 2   | Main host                  | `btfacil.com.br`; `www.btfacil.com.br` redirects to it                                                                                                              |
| 3   | Device data                | Export file plus import, with a notice on the old address 2 to 3 weeks before the cutover                                                                           |
| 4   | Supabase session in export | Carried. The file is a credential for that device's anonymous account; the screens say so                                                                           |
| 5   | Setup cards comparison     | Not running yet, so nothing to protect; its keys are not exported                                                                                                   |
| 6   | CI budget in Phase 2       | Trim CI to fit the about 2,000 minutes GitHub Free includes (US$12 of compute), US$0 extra                                                                          |
| 7   | Deploy gate in Phase 2     | Without branch protection, the deploy job checks that the commit came from a merged PR whose `CI passed` check succeeded                                            |
| 8   | CodeQL in Phase 2          | Not available on private repositories without a paid license. It is not configured today (`code-scanning/default-setup` is `not-configured`), so nothing is removed |

Still open, decided by the owner during the work:

| #   | Decision                                     | When                                                                                                                      | Suggestion                                                          |
| --- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| 9   | Cutover date and hour                        | After [step 3.1](#31-measure-and-pick-the-date)                                                                           | A weekday night with no tournament in progress                      |
| 10  | Final wording of the notice and the hints    | Review of the PRs in [3.3](#33-pr-1-device-import-and-the-export-page) and [3.4](#34-pr-2-move-notice-on-the-old-address) | Short, with the date and the export address                         |
| 11  | When to start Phase 2                        | After Phase 1 is stable                                                                                                   | At least 2 weeks after the cutover                                  |
| 12  | When to remove the old address from Supabase | After the cutover                                                                                                         | 30 days after the cutover                                           |
| 13  | HSTS lifetime in Phase 2                     | In [5.3](#53-pr-5-cloudflare-deploy-and-headers)                                                                          | 1 day first, then 1 year after 2 weeks without problems; no preload |

Facts these decisions rest on (checked 2026-12-15):

1. `btfacil.com.br` is registered at Registro.br, on its automatic DNS (`a.auto.dns.br`, `b.auto.dns.br`), with no A, CNAME or DS record yet (DNSSEC is off).
2. GitHub Free cannot publish Pages from a private repository and has no branch protection on private repositories. GitHub Pro can do both. Actions on private repositories use included compute: US$12 a month on Free, US$18 on Pro, at US$0.006 per Linux minute. Code scanning on private repositories needs a GitHub Code Security license. Sources: [GitHub plans](https://docs.github.com/en/get-started/learning-about-github/githubs-plans), [Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions), [code scanning](https://docs.github.com/en/code-security/code-scanning/introduction-to-code-scanning/about-code-scanning).
3. The repository used about 4,060 Actions minutes between 2026-11-15 and 2026-12-15. PR CI took about 1,960, the deploy workflow's full re-run of CI about 1,400, the nightly run about 530, and build plus deploy about 130.
4. Live links, TV pairing, the cloud archive, the usage metrics and shared tournaments all belong to the device's anonymous Supabase user, and the SQL checks it (`owner_id = auth.uid()`, `archive_owner_mismatch`, `analytics_owner_mismatch`). That is why decision 4 carries the session.
5. The user site repository `richardmvb/richardmvb.github.io` does not exist. Phase 2 creates it to keep `/bt-facil/` links working once the project site stops being published.

## 3. Phase 1: custom domain on GitHub Pages

Order of work: steps 3.1 and 3.2 can start now; PRs 1 and 2 merge before the cutover with their new parts switched off; the rehearsal proves the whole path; PR 3 is merged during the cutover.

### 3.1 Measure and pick the date

Owner, in PostHog and the dashboard:

1. Count the devices with a saved tournament or a live link active in the last 30 days. This tells how many people need the export.
2. Pick the cutover date (decision 9): no tournament in progress, no live link being updated. Check the dashboard's activity tab on the day.
3. Announce the date in the groups where organizers are, with the export address from [3.3](#33-pr-1-device-import-and-the-export-page).

### 3.2 DNS and domain verification (owner, at least 3 days before)

1. At Registro.br, switch the domain's DNS to advanced mode (it can take some hours to become active). Check that DNSSEC stays off, or that Registro.br signs the zone itself; never leave a DS record that no server answers for.
2. In GitHub (account Settings, Pages, "Add a verified domain"), verify `btfacil.com.br` with the TXT record GitHub shows (`_github-pages-challenge-richardmvb`). This stops anyone else from claiming the domain or its subdomains on GitHub Pages.
3. Do not add the A records yet. They go in during the rehearsal ([3.5](#35-rehearsal)) for `teste.btfacil.com.br`, and at the cutover for the apex.

Records for the cutover:

| Name                 | Type  | Value                                                                                      |
| -------------------- | ----- | ------------------------------------------------------------------------------------------ |
| `btfacil.com.br`     | A     | `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`                 |
| `btfacil.com.br`     | AAAA  | `2606:50c0:8000::153`, `2606:50c0:8001::153`, `2606:50c0:8002::153`, `2606:50c0:8003::153` |
| `www.btfacil.com.br` | CNAME | `richardmvb.github.io.`                                                                    |

With the apex set as the custom domain and `www` pointing to GitHub, GitHub redirects `www` to the apex. Leave out CAA records; if one is ever added, it must allow `letsencrypt.org` while the site is on GitHub Pages.

### 3.3 PR 1: device import and the export page

The app side (import) ships in the app; the export side is a static page that runs on the old origin, where the data is. Details of the format and the rules are in [section 4](#4-moving-device-data).

Code:

1. `old-address/` (new folder in this repository): the sources of the static pages published in the stub repository. `exportar/index.html` plus its script as a separate file (so its meta CSP can be `default-src 'none'; script-src 'self'`), and the forwarding `index.html` and `404.html` (from [3.6](#36-pr-3-cutover-to-btfacilcombr)). No build step, no dependencies; a short `old-address/README.md` says how to copy them to the stub repository.
2. Import in the app: a root service in `core/` reads the file, validates it at the trust boundary with a Valibot parser in `shared/parsers/`, applies the merge rules, writes through `LOCAL_STORE`, and reloads through `PageReloader`. The entry points are a "Trazer dados de outro endereço" action in "Meus torneios" (always), and a hint on the landing page for a device with no data (behind a runtime flag, `NG_APP_DEVICE_IMPORT_HINT`, off until the cutover; read by `scripts/generate-runtime-config.cjs` and passed in `deploy.yml` like the other flags).
3. Analytics: a `device_backup_imported` event in the typed catalog with counts only (tournaments, library entries, whether a session came along), documented in [analytics.md](analytics.md).
4. Text in pt-BR Transloco keys; nothing raw in templates.

Tests:

1. Unit, parser (malformed input, standard 7): not JSON, wrong `kind`, unknown `version`, values that are not strings, a key outside the allowlist (ignored and counted, not written), a file over the size limit, an empty `items`.
2. Unit, merge rules: one test per rule in [4.3](#43-import-rules), including "the device already has a session" and "the device already has a current tournament".
3. Persisted fixture: `tests/fixtures/persisted/device-backup/v1.json` (standard 9), built from the existing tournament, library and offline queue fixtures; a test imports it and checks the result. Never edited later.
4. e2e, the full loop in one test: seed storage on the dev server's origin with the existing persisted fixtures and a fake Supabase session value; open the export page (served at a localhost address through `page.route`, so it shares the app's origin); capture the download; check it holds exactly the allowlisted keys (no `setpoint.build.v1`, `setpoint.tv.*`, `setpoint.setup.*`, `ph_*`); clear storage; open the app, import the file from "Meus torneios"; check the tournament, "Meus torneios" and the profile are back and the session key was written.
5. e2e, the landing hint: with the flag on and empty storage the hint shows; with any saved data it does not.
6. Accessibility: the import action and the landing hint join the axe screens with zero violations; the export page is checked with axe in the same e2e test.
7. Visual: the library baseline changes (the new action), regenerated with `npm run e2e:visual:update` and named in the PR. The landing baseline does not change (flag off).

### 3.4 PR 2: move notice on the old address

1. A runtime flag with the date (`NG_APP_DOMAIN_MOVE_DATE`, empty means off) read by `scripts/generate-runtime-config.cjs`, validated as a date, and passed in `deploy.yml`.
2. When set, the shell shows one dismissible line under the top bar: the move date, the new address, and "no dia, abra o endereço de exportação para levar seus torneios". The dismissal is kept per device. It never offers an export: exporting before the cutover would carry a session that the still-running app refreshes and invalidates (see [4.4](#44-the-supabase-session)).
3. Tests: generator rejects a bad date; component spec for shown and dismissed; axe with the flag on.
4. The owner sets the variable 2 to 3 weeks before the date and redeploys. The cutover build (PR 3) leaves it unset.

### 3.5 Rehearsal

On a throwaway public repository (for example `richardmvb/btfacil-teste`) with the custom domain `teste.btfacil.com.br` (CNAME to `richardmvb.github.io.`), deploy the production build with base `/`. Use a separate browser profile and a test tournament: importing a real session moves its refresh token to the new origin, and the old copy stops working.

Check and write down:

1. How long the certificate takes, and that "Enforce HTTPS" can be turned on.
2. `https://richardmvb.github.io/btfacil-teste/?live=x#y` redirects to `https://teste.btfacil.com.br/?live=x#y` with the query and the hash kept (this is the behaviour the old `/bt-facil/` links will rely on).
3. `/dashboard` and `/tv` open (through `404.html`, as today).
4. The full move on a phone: create a tournament with a live link on `richardmvb.github.io` (a test page under the stub repository is enough to hold the data), export, import on `teste.btfacil.com.br`, change a score, and see the viewer's live link update on another phone.
5. The magic link to `/dashboard` with the test domain temporarily in Supabase's Redirect URLs.
6. PostHog receives events with the new host, and no CSP error shows in the console.

Delete the throwaway repository, the test DNS record and the test redirect URL afterwards.

### 3.6 PR 3: cutover to btfacil.com.br

Code (merged at the cutover, not before):

1. The base href comes from one place: `vars.PAGES_BASE_HREF`, default `/`, in `deploy.yml` and `deploy-manual.yml`. Rolling back to `/bt-facil/` then only needs the variable (see [3.8](#38-rollback)).
2. Everything that builds or serves under `/bt-facil/` moves to `/`: the three builds in `ci.yml`, `package.json` (`e2e:prod`), `playwright.config.ts` (`productionURL`), `lighthouserc.cjs`, `scripts/serve-dist.cjs`, `scripts/lighthouse-page.cjs`, and the path assertions in `e2e/production.spec.ts`. The unit specs that use `/bt-facil/` stay: they prove the app works under any base path (ADR 0006).
3. Docs: `README.md` (app and guide links, hosting row, Supabase redirect instructions, build command), `CLAUDE.md` (commands that mention `/bt-facil/`), `docs/releasing.md` (cutover and rollback), `docs/security.md` (the export file is a credential), and a new ADR 0010 (custom domain, two-phase hosting, device data with the session). ADR 0006 gets a short update pointing to 0010.
4. A post-deploy step in `deploy.yml`: `curl` the live site and fail if `https://btfacil.com.br/` does not answer 200 with the app's `<app-root>`.

Tests: `npm run check`, `npm run e2e`, `npm run e2e:prod` and Lighthouse at `/` all green. Lighthouse compares against the base checkout built at its own path, so the base-path change does not break the comparison.

Stub repository `richardmvb/setpoint-beach-tennis` (same day): forward directly to `https://btfacil.com.br/<rest>` (one hop, query and hash kept), except a bare visit (no `live`, `invite`, `dashboardTournament`, `tv`) on a device that holds `setpoint.tournament.v1` or `setpoint.library.v1`: that visit shows the export page first, with a "continuar" link. Publish `exportar/` from `old-address/`.

### 3.7 Cutover day runbook

1. Confirm no tournament is in progress (dashboard) and nothing is pending in the PRs.
2. Supabase, Authentication, URL Configuration: Site URL `https://btfacil.com.br`; add `https://btfacil.com.br/dashboard` to the Redirect URLs. Keep the `/bt-facil/` entries until decision 12.
3. PostHog: add `https://btfacil.com.br` to Authorized URLs (toolbar, heatmaps), update survey and replay URL conditions and any insight filtered by the `/bt-facil/` path, and add an annotation with the cutover date (devices start as new persons on the new origin).
4. Add the A, AAAA and `www` records from [3.2](#32-dns-and-domain-verification-owner-at-least-3-days-before).
5. Set the variables: `NG_APP_DEVICE_IMPORT_HINT=true`, remove `NG_APP_DOMAIN_MOVE_DATE`. Merge PR 3 (it deploys).
6. Repository Settings, Pages: custom domain `btfacil.com.br`; wait for the certificate; turn on "Enforce HTTPS".
7. Publish the stub repository change.
8. Run the checks in [3.7.1](#371-checks-after-the-cutover).

#### 3.7.1 Checks after the cutover

1. `dig btfacil.com.br` and `www.btfacil.com.br` resolve; `http://` goes to `https://`; `www` goes to the apex.
2. Old addresses land on the new one with the query and hash kept: `/bt-facil/`, `/bt-facil/?live=<token>`, `/bt-facil/?invite=<token>`, `/bt-facil/dashboard`, `/bt-facil/tv`, `/setpoint-beach-tennis/?live=<token>`. Use a real token of a finished tournament.
3. A printed or shared QR code with an old address still opens the tournament.
4. The magic-link sign-in on `https://btfacil.com.br/dashboard` ends on `/dashboard` with no token left in the address.
5. A new live link, shown on a second phone, updates within seconds (realtime over `wss` passes the CSP).
6. The Samsung TV: open `btfacil.com.br/tv`, type the code, see the tournament. TVs paired on the old address need a new code.
7. The export page on a device with old data, then import on the new address: the tournament, its live link and "Meus torneios" work.
8. A WhatsApp message with `https://btfacil.com.br` shows the preview.
9. PostHog: events arrive with the new host; the error rate of the new build is not above the previous one.

### 3.8 Rollback

Before anybody imports data on the new origin, rollback is cheap: remove the custom domain in Pages settings, set `PAGES_BASE_HREF=/bt-facil/`, run the deploy workflow, and point the stub back to `/bt-facil/`. After people import and keep playing on `btfacil.com.br`, their new data lives there and a rollback strands it, so prefer a fix forward after the first day. Note this in `docs/releasing.md`.

### 3.9 After Phase 1

1. Watch for 2 weeks: `device_backup_imported` count, `archive_owner_mismatch` and `analytics_owner_mismatch` errors (should stay zero, since sessions travel), and support questions.
2. Turn the landing hint off after about 60 days (variable removed); the "Meus torneios" import stays.
3. Remove the old `/bt-facil/` entries from Supabase's Redirect URLs (decision 12).
4. Never delete the stub repository: it is the only place that can still read the old origin's storage.

## 4. Moving device data

### 4.1 Flow

1. Before the cutover, the app on the old address shows the move notice ([3.4](#34-pr-2-move-notice-on-the-old-address)).
2. After the cutover, the person opens the export page on the old origin (`https://richardmvb.github.io/setpoint-beach-tennis/exportar/`), linked from the notice, the announcement, the new landing hint, and the stub's forwarder. It reads the allowlisted keys and downloads one file, `bt-facil-dados-<date>.json`.
3. On `btfacil.com.br`, "Trazer dados de outro endereço" (landing hint or "Meus torneios") opens the file picker; the app imports and reloads.

Every page on `richardmvb.github.io` shares one origin, so the stub's page reads the same storage the app wrote under `/bt-facil/`, even after GitHub redirects `/bt-facil/` away.

### 4.2 File format and allowlist

```json
{ "kind": "bt-facil-device-backup", "version": 1, "exportedAt": "<ISO date>", "items": { "<key>": "<stored string>" } }
```

The values are the stored strings unchanged, so each one is read later by the parser the app already uses for that key. The importer accepts only these keys:

| Exported                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Not exported, and why                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `setpoint.tournament.v1`, `setpoint.library.v1` and `setpoint.library.v1.state.*`, `setpoint.profile.v1`, `setpoint.profile.prompted`, `setpoint.offline.queue.v1`, `setpoint.sync.*`, `setpoint.local.live.*`, `setpoint.shared.*` (owner invite, setup, guest), `setpoint.drafts.*`, `setpoint.final-report.*`, preferences and hints (`setpoint.theme.v1`, `setpoint.ranking.*`, `setpoint.finals.view`, `setpoint.landing.seen`, `setpoint.tutorial.*`, `setpoint.projection.seen.*`), and the Supabase session `sb-<project ref>-auth-token` | `setpoint.build.v1` (the new origin sets its own build marker), `setpoint.setup.cohort` and `setpoint.setup.flow` (comparison not running, decision 5), `setpoint.tv.*` (a TV pairs again with a code), `setpoint.unlocked` (the lock screen asks again), `setpoint.chance.*` (a cache that rebuilds), PostHog keys (`ph_*`), anything in `sessionStorage` |

PR 1 confirms each key against the code once (the list above comes from the key literals in `src/app` on 2026-12-15) and keeps the allowlist in one constant shared by the export page's documentation and the parser.

### 4.3 Import rules

The device's data always wins; the import never overwrites something the person already has on the new address.

1. The file must parse (envelope schema, known keys, string values, at most 5 MB). Otherwise nothing is written and the person sees why.
2. Library entries are added by id; an id that already exists on the device is skipped.
3. Current tournament: if the device has none, the imported one becomes current. If it has one, the imported one goes into "Meus torneios".
4. Offline queue and `setpoint.sync.*`: imported only if the device has no pending queue.
5. Preferences and hints: written only when the device has no value.
6. Supabase session: written only when the device has no session (the normal case: the new origin signs in anonymously only when it first needs to). If the device already has one, the rest is imported, and the person is told that live links and shared tournaments from the old address need the export again on a clean browser, or a new live link.
7. After writing, the app reloads, so every service reads the new data the same way it does at startup.

### 4.4 The Supabase session

1. The session carries a refresh token that works once. If a tab of the old app stays open after the export and refreshes, the exported token stops working. The import then fails to refresh it, and the app says "exporte de novo" (the old storage holds the newer token, so a new export fixes it). Rules 4 and 7 make a second import safe.
2. The export page says, before the download: the file gives access to the tournaments of this device; keep it only for yourself and delete it after importing.
3. The page and the file never leave the device: the page loads nothing from the network, and the file is not uploaded anywhere.
4. Record this in `docs/security.md`: what the file contains, who it lets act, and that it expires on the first refresh after import.

## 5. Phase 2: Cloudflare and a private repository

The origin stays `https://btfacil.com.br`, so no device data moves. The order matters: the domain must stop depending on GitHub Pages before the repository goes private, because a private repository on GitHub Free stops publishing Pages.

### 5.1 Before starting

1. Phase 1 stable for at least 2 weeks (decision 11).
2. A Cloudflare account; an API token limited to "Cloudflare Pages: Edit" for this account, stored as the Actions secret `CLOUDFLARE_API_TOKEN`, with the account id as the variable `CLOUDFLARE_ACCOUNT_ID`.
3. A Cloudflare Pages project `bt-facil` for direct upload (no Git integration). If Cloudflare by then steers new static sites to Workers static assets instead, use that; the steps are the same.

### 5.2 PR 4: trim CI to fit about 2,000 minutes

Measured basis: about 4,060 minutes in 30 days ([section 2](#2-decisions), fact 3). Changes:

1. `deploy.yml` stops calling `ci.yml`. A `gate` job (about 1 minute) asks the API for the PR merged as this commit and requires its `CI passed` check to have succeeded on the PR's head; a push without such a PR does not deploy. `workflow_dispatch` on an older commit (rollback) passes the same check. Saves about 1,400 minutes.
2. The nightly schedule becomes weekly. Saves about 400.
3. Visual baselines run on a PR only when styles, templates, `src/index.html`, `e2e/visual.spec.ts` or `e2e/__screenshots__/` change (a new output of the `changes` filter), and in the weekly run. Lighthouse runs on a PR only when the entry files, `angular.json`, `package*.json`, `src/styles/**`, the shell or the measured pages (landing, dashboard, shared view, TV) change, and weekly.
4. `pr-title` runs inside the `changes` job instead of its own (each job rounds up to a whole minute).

Estimate: about 1,700 minutes at this month's PR volume. With the included US$12 and no payment budget, Actions stops when the minutes run out, which would also stop deploys. The emergency path is a local deploy (`npx wrangler pages deploy dist/setpoint/browser --project-name bt-facil`), documented in `docs/releasing.md`. Measure each month in the billing page; if a month passes 1,800, the next lever is fewer e2e shards.

Tests: the workflows themselves. Open a docs-only PR (no app jobs run), a CSS-only PR (visual runs, Lighthouse does not), and a PR touching the landing (both run). Then merge one and check that the deploy gate passes; push a test commit directly on a branch and run the deploy on it to see the gate refuse it.

### 5.3 PR 5: Cloudflare deploy and headers

1. `public/_headers` (copied into the build; GitHub Pages ignores it):
   - `Content-Security-Policy`: the same policy as the `<meta>` in `src/index.html` plus `frame-ancestors 'none'`. The meta stays, so the dev server and e2e keep enforcing the CSP; two equal policies intersect to the same result.
   - `Strict-Transport-Security` (decision 13), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` that turns off what the app does not use (camera, microphone, geolocation, payment) and keeps `fullscreen` and `screen-wake-lock` for `self` (the TV uses both).
   - `Cache-Control: no-cache` on `index.html` and `runtime-config.js` (not hashed); hashed chunks keep Cloudflare's default.
2. The build for Cloudflare does not copy `index.html` to `404.html`: without a top-level `404.html`, Cloudflare Pages answers unknown paths with `index.html` and status 200, so `/dashboard` and `/tv` stop being HTTP 404 (the WhatsApp preview problem in ADR 0005 goes away).
3. `deploy.yml` deploys to Cloudflare with the official Wrangler action, pinned by SHA, next to the GitHub Pages deploy, until the cutover in [5.4](#54-cutover-to-cloudflare).
4. `scripts/serve-dist.cjs` applies the rules from `public/_headers`, so `npm run e2e:prod` and Lighthouse run with the real headers. Add to `e2e/production.spec.ts`: the response headers are present, a deep link answers 200, and no CSP violation appears.
5. The post-deploy step checks the headers with `curl -sI` on `/` and `/dashboard`.
6. Docs: ADR 0010 update (Phase 2 done), `docs/security.md` (headers now real; the meta-CSP limits are closed), `docs/vendors.md` (Cloudflare: hosting and DNS, export path = the build output, swap effort small), `docs/releasing.md` (deploy, rollback by redeploying an older commit or with Cloudflare's "rollback to this deployment").

Check on `bt-facil.pages.dev` before the cutover: headers with `curl -sI`, deep links 200, a real tournament with a live link, the magic link (add the `pages.dev` address to Supabase temporarily, then remove it).

### 5.4 Cutover to Cloudflare

1. Create the user site repository `richardmvb/richardmvb.github.io` (public), with `bt-facil/index.html` and `404.html`: the same forwarder and export prompt as the stub, for the `/bt-facil/` prefix. It does nothing while the `bt-facil` project site is published, because project sites take their own path. First change the stub's `redirect.js` to send a bare visit with data to `/setpoint-beach-tennis/exportar/` for both prefixes (same origin, same storage), so the user site needs no copy of the export page.
2. In Cloudflare, add the zone `btfacil.com.br` and recreate today's records (GitHub A, AAAA, `www`, the verification TXT, and the SPF, DMARC and Search Console TXT records from [next-steps-plan.md](next-steps-plan.md#3-step-1-owner-actions-now-no-code)) as DNS only. Then, at Registro.br, change the nameservers to Cloudflare's (Registro.br checks that the new servers answer for the zone, so the zone must exist first). Before the change, make sure no DS record exists at Registro.br. Wait until `dig NS btfacil.com.br` shows Cloudflare everywhere. The site keeps running on GitHub during this.
3. In Cloudflare, turn off everything that injects scripts or rewrites HTML (Email Address Obfuscation, Rocket Loader, Web Analytics auto-injection) because the CSP blocks them, and leave Bot Fight Mode off so link previews keep working.
4. Quiet hour: delete the A, AAAA and `www` records that point to GitHub, add `btfacil.com.br` and `www.btfacil.com.br` as custom domains of the Pages project, and add a redirect rule from `www` to the apex. Then unpublish the GitHub Pages site of `bt-facil` (Settings, Pages, or `DELETE /repos/richardmvb/bt-facil/pages`). From now on `/bt-facil/` is answered by the user site's forwarder.
5. Checks: the list in [3.7.1](#371-checks-after-the-cutover) again, plus `curl -sI https://btfacil.com.br/` showing the headers, and the old `/bt-facil/?live=<token>` going through the user site's forwarder.
6. Remove the GitHub Pages deploy job and the `github-pages` environment from the workflows.

### 5.5 Make the repository private

After at least a few days on Cloudflare without problems:

1. Check what GitHub says it will do: on the switch to private, stars and watchers are erased, the GitHub Pages site is not published, and the branch protection rules stop applying on GitHub Free.
2. Remove the README badges that read public data (CI, deploy and Pages status); shields.io cannot read a private repository.
3. Switch the visibility. Check that Dependabot alerts and updates still arrive, and that a PR runs the trimmed CI.
4. Update `CLAUDE.md` and `docs/professionalization-plan.md`: CI minutes are no longer free; branch protection is replaced by the deploy gate; the standard that lists CodeQL records it as not available. Update the memory note about the repository.

## 6. Risks

| #   | Risk                                                              | What limits it                                                                                                   |
| --- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 1   | People never export and lose tournaments on the old origin        | Notice for 2 to 3 weeks, announcement, landing hint, stub forwarder prompt; the old data stays readable for good |
| 2   | The export file leaks and someone edits that person's tournaments | Warning on the page; the token stops working at the first refresh after import                                   |
| 3   | GitHub's redirect from `/bt-facil/` drops the query or the hash   | Checked in the rehearsal before the cutover                                                                      |
| 4   | A tournament in progress during the cutover                       | Date picked from the dashboard; live viewers on the old address are redirected and keep reading                  |
| 5   | DNSSEC or the nameserver change breaks resolution in Phase 2      | No DS record before the change; the site stays on GitHub until the zone answers from Cloudflare                  |
| 6   | Actions minutes run out in a private month, blocking deploys      | Trimmed CI, monthly check, local Wrangler deploy as the emergency path                                           |
| 7   | Cloudflare features inject scripts that the CSP blocks            | Turned off in [5.4](#54-cutover-to-cloudflare); the production smoke fails on any CSP violation                  |

## 7. Not in this plan

1. Per-PR preview deploys on Cloudflare: they would use the production Supabase and PostHog; a separate decision.
2. `btfacil.app` or other domains, e-mail on the domain (custom SMTP for the magic link), Search Console.
3. Path URLs such as `/t/ABC123` (ADR 0005 keeps the query shapes; this plan does not change them).
4. An export button inside the app, for moving to another phone: possible later with the same file format.
5. Renaming persisted keys (`setpoint.*`), the Supabase project id or the PostHog service name.
