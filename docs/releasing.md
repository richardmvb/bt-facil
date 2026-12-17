# Releasing

This is the release and rollback procedure. The design (gates, order of deploy, compatibility rules) is in [professionalization-plan.md](professionalization-plan.md), section "Release and delivery".

## Normal release

1. Open a PR. Its title is a Conventional Commit. CI must be green (PR title, quality, build).
2. Merge the pull request to `main` (squash). The `Deploy Angular to GitHub Pages` workflow does not run CI again: its `gate` job requires that the commit is the merge of a pull request whose last `CI passed` run succeeded, then it builds and deploys. A direct push to `main`, or a pull request merged with a red CI, is not deployed; to ship it anyway run `Deploy Manual (no CI)`.
3. The build fails if `SUPABASE_URL` or `SUPABASE_PUBLISHABLE_KEY` is missing (`scripts/generate-runtime-config.cjs --require-values`).
4. Check the PostHog error rate for the new build against the previous one.

## Custom domain

The app moved to `https://btfacil.com.br/` on 2026-12-15. The base path comes from the repository variable `PAGES_BASE_HREF` (default `/`). After a deploy, the workflow checks that `https://btfacil.com.br/` answers with `<app-root>`.

The device import keeps existing data. If a browser already has a Supabase session, it warns before importing: old live links and shared tournaments may need an import on a clean browser or a new live link. If the library cannot accept a tournament without removing existing entries, or storage is full, the import stops and reports the problem instead.

## Custom-domain rollback

Before anyone imports data on `btfacil.com.br`, set `PAGES_BASE_HREF=/bt-facil/`, deploy, remove the custom domain in Pages settings and point the old stub back to `/bt-facil/`.

After data is imported and played on the custom domain, prefer a fix forward. Rolling back then leaves the newer data on `btfacil.com.br`.

## Database changes

Apply migrations before the frontend that needs them. Keep the previous release working: add new columns and functions first, remove old ones only in a later release (expand, then contract). Migrations already on `main` are never edited.

Apply with the Supabase CLI: `npx supabase link --project-ref <ref>` once, then `npx supabase db push`. Run `npm run db:start` and `npm run db:reset` first to prove the migrations apply from empty. CI does this on every PR (job `database`): migration rules, squawk, splinter lints, pgTAP permission tests and the generated-types check. Migrations are applied automatically when a PR merges to `main` (Supabase GitHub integration), so the `database` job must be a required check. Apply by hand (`db push`) only if the integration is off.

## Rollback

1. Find the previous good commit on `main`.
2. Create a branch that points to that commit and run the `Deploy Angular to GitHub Pages` workflow on it with `workflow_dispatch`. The gate accepts it because that commit is the merge of a pull request whose CI passed. If the gate refuses (for example the commit came from a direct push), run `Deploy Manual (no CI)` on the branch instead.
3. Do not roll back a migration that drops or renames things; the expand-first rule keeps the previous frontend working against the current database.

Rollback is rehearsed once on purpose before Phase 4 (see the plan, Verification).

## Router flag

The Angular Router handles the app's address only when the runtime flag `routerEnabled` is on (ADR 0005). It is off by default, and with it off the router is never downloaded, so production behaves exactly as before.

**Turn it on:** GitHub, Settings, Secrets and variables, Actions, Variables: add `NG_APP_ROUTER_ENABLED` with the value `true`, then run the deploy workflow (Actions, "Deploy Angular to GitHub Pages", Run workflow). The flag is written into `runtime-config.js` at build time, so a deploy is required.

**Turn it off (rollback):** delete the variable or set it to `false`, run the deploy workflow again. No code revert is needed.

## Setup cards flag

`setupCardsEnabled` (off by default) lets new devices see the cards version of setup step 1, with a link to the classic one ([plan](start-screen-ab-plan.md)). Set the Actions variable `NG_APP_SETUP_CARDS_ENABLED` to `true` and redeploy; remove it or set `false` and redeploy to turn it off (every device goes back to the classic screen, nothing needs clearing). The variable has been `true` since 2026-12-15, so production runs it: new devices get the onboarding (format, name, variation; [plan](onboarding-plan.md)), returning devices stay on the classic screen, and both screens link to each other. With the flag off nothing is lost: the cohort is still recorded and the next deploy with it on assigns the flow as before. Analytics: [analytics.md](analytics.md#setup-screen-comparison-onboarding-vs-classic).

## TV mode flag

The public TV display and its organizer controls are gated by `tvModeEnabled` (off by default). Set the Actions variable `NG_APP_TV_MODE_ENABLED` to `true` and redeploy to enable it; remove the variable or set it to `false` and redeploy to turn it off. TV links remain read-only and use the same public live/invite tokens.

**Check after turning it on** (the real e-mail sign-in cannot run in CI):

1. Open `<site>/dashboard` and `<site>/dashboard/` (with the trailing slash): both show the admin sign-in. Open an unknown path such as `<site>/nowhere`: it opens the app.
2. Open an invite link (`?invite=`), a live link (`?live=`) and an admin link (`?dashboardTournament=...&source=...`): each opens as before.
3. Sign in on the dashboard with your authorized e-mail and follow the link in the message. The address must end up as `<site>/dashboard` with **no `#access_token=` or `?code=`** in it, and the dashboard must open. Check the browser history too: pressing Back must not land on an address with a token in it.
4. In the browser network tab, confirm a separate router script (about 73 kB) is downloaded only when the flag is on.

If any step fails, turn the flag off as above and tell the team which step.

The follow-up that makes the router the default (and deletes the original URL code) should wait until these checks have passed in production for a while.
