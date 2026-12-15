# ADR 0006: Stay on GitHub Pages for now

- Status: Accepted
- Date: 2026-11-13

## Context

The plan lists hosting as a decision to make before Phase 4, because it decides real security headers, per-PR preview deploys, the base href and the 404 fallback. The app is deployed to GitHub Pages under `/setpoint-beach-tennis/`, built with `--base-href` and with `404.html` copied from `index.html` for the route fallback. The alternatives are Cloudflare Pages and Netlify.

## Decision

Stay on GitHub Pages until the branding and custom-domain step. At that point, re-evaluate Cloudflare Pages (real headers, preview deploys, no base path) together with the new domain.

## Consequences

- The Content-Security-Policy stays a `<meta>` tag in `src/index.html`. `frame-ancestors`, `report-uri` and HSTS cannot be set that way. This is an accepted, recorded limitation in `docs/security.md`.
- No preview deploys per PR. CI (unit, SQL, pgTAP, e2e) is the gate instead.
- The router must work with both a base path (`/setpoint-beach-tennis/`) and a root path (`/`), read from `document.baseURI` and never hardcoded, so a later move needs no routing change. The `404.html` fallback copy stays in the deploy workflow.
- The re-evaluation is triggered by the branding decision or by a need that headers or previews would meet, whichever comes first.

## Update 2026-12-09

The repository was renamed from `setpoint-beach-tennis` to `bt-facil`, so GitHub Pages now serves the app under `/bt-facil/` (same `richardmvb.github.io` origin, so device data is kept). The old Pages address does not redirect on its own; a small stub site under the old repository name forwards visitors to the new address. The text above is kept as it was written. The next step is a custom domain (`btfacil.com.br`), which serves the app at `/`.

## Update 2026-12-15

The custom-domain cutover adds `btfacil.com.br` at the root path on GitHub Pages in Phase 1. Device migration is implemented with an allowlisted export file and an in-app import. A later move to Cloudflare is separate and does not change the origin or persisted browser data.
