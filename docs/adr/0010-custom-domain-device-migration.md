# ADR 0010: Custom domain and device migration

- Status: Accepted
- Date: 2026-12-15

## Context

The app currently lives on the `richardmvb.github.io/bt-facil/` origin. Browser storage belongs to that origin, including tournaments, the anonymous Supabase session and live-link credentials.

## Decision

Use `btfacil.com.br` as the main origin and `www.btfacil.com.br` as a redirect. Keep GitHub Pages public in Phase 1, move to Cloudflare only later, and move device data through a versioned, allowlisted JSON export/import flow.

The export file carries the device's Supabase session. It is credential-bearing and is never uploaded. The import validates it at the trust boundary and never overwrites existing device data.

## Consequences

- The production base href changes from `/bt-facil/` to `/`.
- Existing `/bt-facil/` and `/setpoint-beach-tennis/` addresses are preserved by redirects.
- The old origin remains published as a stub because it is the only place that can still read old localStorage data.
- Persisted keys and live-link behavior stay backward compatible.
