# TV code plan

The TV link (`?live=<64 hex>&tv=1`) is about 125 characters and cannot be typed with a remote. This plan replaces typing it with a short path and a 6-digit code.

## Decisions (owner, 2026-12-09)

1. Option 1: the TV opens a short path (`<base>/tv`) and types a numeric code shown on the organizer's screen.
2. The code is 6 digits, all numbers, single-use, valid for 15 minutes.
3. A custom domain (`btfacil.com.br`) is planned for later, not part of this work.
4. Invite-based TV links (`?invite=<token>&tv=1`) keep the long link in v1.

## How it works

- The organizer's device knows both tokens of its live tournament; the database stores only their hashes. So the device asks for a code with `create_tv_code(write_token, read_token)`. The server checks that both belong to the same tournament and keeps the plain read token with the code for at most 15 minutes.
- The TV calls `redeem_tv_code(code)` and receives the real 64-hex read token. The code is deleted on use. The TV keeps the token (never the code) in `LOCAL_STORE`, so the 6-hour reload and a power cycle resume without typing.
- After redeeming, the address becomes the canonical `?live=<token>&tv=1`, so the shell, the shared view and TV mode run unchanged.
- "Novo código" issues another code, one per TV (up to 5 open codes per tournament).
- Old long links keep working. The long link and QR stay as a fallback.
- An invalid code does not raise: the function records the failure and returns null, because a raise would roll the failure count back. Failures are counted globally per minute; at 30 failures in a minute, redeem raises `tv_code_rate_limited`. Cost: an attacker can briefly block pairing. Benefit: guessing a code stays out of reach (at most about 1,800 guesses an hour against about 1,000,000 codes, and a code lives 15 minutes).

## Status (2026-12-09)

Steps 0 to 4 are built. Step 5 (the real Samsung TV) is open. The invite TV link keeps the long link.

## Steps

0. Samsung TV freeze fix (done): the start button waited without limit for `requestFullscreen()` and the wake lock, and Samsung's browser never settles the promise. Both are now bounded (`core/settle-within.ts`, 1.5 s) and the display starts anyway. `100vh` fallback added before `100dvh` for TV browsers older than Chromium 108. Needs a check on the real TV.
1. Database: migration `202612090001_tv_pairing_codes.sql`, PGlite tests, pgTAP allowlists and negative tests, `db:types`, `db:lint`.
2. App core: `LocalLiveRepository.createTvCode` and `redeemTvCode` (adapter, fake, contract suite, Valibot parsers), `LocalLiveLink.tvCode`, a pure `domain/` function that formats and validates codes.
3. UI: `/tv` URL shape (both URL modes, `e2e/url-contract.spec.ts`), the entry screen (large digits, remote friendly, no wait on browser API promises), resume from `LOCAL_STORE`, the organizer's TV card (address, code, countdown, "Novo código"), visual baseline, a11y baseline, e2e.
4. Docs: ADR 0009, `docs/security.md`, `docs/analytics.md` (`tv_code_created`, `tv_code_redeemed`, `tv_code_failed`), `docs/state-machines.md`.
5. Final check on the Samsung TV: start button, `/tv` code entry with the remote, resume after power cycle.

## Open follow-ups

- Invite TV links with a code (same table with a `kind` column).
- Custom domain `btfacil.com.br`.
- Other old-browser risks on TVs: the global stylesheet uses CSS relative colors (`rgb(from …)`, Chromium 119+) in 37 places; TV mode itself does not.
