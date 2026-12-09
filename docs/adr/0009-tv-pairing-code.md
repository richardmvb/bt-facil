# ADR 0009 – TV pairing code and the short `/tv` address

**Status:** Accepted  
**Date:** 2026-12-09  
**Context:** The TV link of ADR 0008 (`?live=<64 hex>&tv=1`) is about 125 characters. A person cannot type it with a TV remote. The goal is the least typing on the TV, with no change to who can read a tournament.

## Decision

A TV opens a short address, `<base>/tv`, and types a **6-digit code** that the organizer reads from the Ajustes page. The code is single-use and valid for 15 minutes. It is only a handoff: the TV trades it for the real 64-hex read token, keeps the token (never the code) in `LOCAL_STORE` under `setpoint.tv.session`, and opens `?live=<token>&tv=1` with a full page load, so TV mode runs exactly as before.

- `create_tv_code(write_token, read_token)` (signed-in owner): both tokens must belong to one live tournament owned by the caller. Up to 5 open codes per tournament, one per TV. Returns `{ code, expiresAt }`.
- `redeem_tv_code(code)` (anon and signed-in): returns `{ readToken }` and deletes the code, or `null` for a code that is wrong, used or expired. A malformed code raises `invalid_tv_code`.
- A TV that was paired before skips the typing: `/tv` with a saved token opens the tournament straight away. If the tournament is gone, the TV display says so and forgets the token.
- Live links only in v1. Invite-based TV links keep the long link.

## Why the code is traded for the token instead of being the credential

The database stores only the hash of each live token, so a code cannot be derived from the tournament. The owner's device knows the plain read token and sends it with the write token. If the TV kept the code as its credential, a 6-digit value (1,000,000 possibilities) would stay valid for the whole tournament and could be enumerated over hours. Trading it once for the high-entropy token keeps the exposure to 15 minutes and one use.

## Consequences

- **Plain read token in a table:** `tv_pairing_codes.read_token` holds the plain read token for at most 15 minutes (deleted on use, and on the next create or redeem after it expires). It is the same secret every spectator of the live link already holds. This is the one place the "hashes only" convention is broken, on purpose.
- **Guessing:** a wrong code is answered with `null`, not an error, because a function that raises rolls its writes back and the failure count would be lost. Failures are counted globally per minute (`tv_code_failures`); at 30 in a minute `redeem_tv_code` raises `tv_code_rate_limited`. That allows at most about 1,800 guesses an hour against 1,000,000 codes, of which a handful exist for 15 minutes. The cost: someone can block TV pairing for the rest of a minute by sending 30 wrong codes. Pairing of already-paired TVs is not affected.
- **URL shape (ADR 0005):** `/tv` is a new path, next to `/` and `/dashboard`. It is only live when the `tvModeEnabled` flag is on; otherwise `/tv` is an unknown address and opens the root. `e2e/url-contract.spec.ts` covers it in both URL modes.
- **New port methods:** `LocalLiveRepository.createTvCode` and `redeemTvCode`, with a fake and a shared contract suite (`tvCodeContract`). `UrlState` gains `tvEntryUrl()` and `openAddress(url)`.
- **New analytics events:** `tv_code_created`, `tv_code_redeemed`, `tv_code_failed` (`reason`).
- **Samsung and other TV browsers:** some never settle the promise of `requestFullscreen()` or the wake lock. The entry screen waits for no browser API, and the TV display bounds both calls (`core/settle-within.ts`, 1.5 s).

## Alternatives considered

1. **Pair the other way (the TV shows a code, the organizer types it on the phone):** the TV types nothing but the short address. It needs a pairing table, the TV polling for the link, and an input on the organizer's side. Kept as a possible later step; the table here could be reused.
2. **Shorter token (base64url):** about 20 characters less, still not typable. Rejected.
3. **A custom domain** (`btfacil.com.br`) to shorten the address further. Planned for later and independent of this decision.

## See also

- ADR 0005 (URL scheme), ADR 0008 (TV mode), `docs/tv-code-plan.md`, `docs/security.md`
