# ADR 0008 – TV Mode for Public Tournament Display

**Status:** Accepted  
**Date:** 2026-12-08  
**Context:** Arena tournaments need a fullscreen, hands-free display for live scores, rankings, and results. The existing shared-view feature already fetches public tournament data via a read-only token.

## Decision

Implement a **TV mode** that reuses public live and invite links (`?live=<token>` and `?invite=<token>`) with an additional parameter `?tv=1` to switch from the guest viewer to a fullscreen, rotating display of scenes (revised: results of a closed round are held, the bracket and the podium follow the finals, and a single-panel layout is an option; see `docs/state-machines.md`):

- `waiting` – tournament not started
- `live` – current round scores
- `ranking` – standings table with pagination
- `break` – next matches and rest schedule
- `finalLive` – championship match point-by-point
- `podium` – tournament results and winners

## Rationale

1. **No new authentication:** Reuse the read-only token from the live link, sharing the same RPC and data snapshot.
2. **No code duplication:** TV mode lives inside the shared-view feature, consuming the same `SharedViewStore` for data and poll. Only the presentation layer (scene selection and components) is new.
3. **No service worker:** Browsers cache assets; a periodic reload handles new deployments (ADR 0007).
4. **Offline-capable for hours:** Wake Lock API (with fallback) keeps the screen on; Fullscreen API hides UI chrome.
5. **Resilient to network:** Stale-data indicator and automatic reconnection via existing poll and realtime feed.
6. **Extensible for white label:** Scene components accept logo and color tokens as inputs; patrocinio and arena branding follow as new scenes and footer.
7. **Shared invite links in v1:** `?invite=<token>&tv=1` uses the invite token's existing public read path; it does not expose join controls in TV mode.
8. **QR dependency:** Use `qrcode` to generate a data URL locally. This avoids a remote QR service (which would expose public link tokens) and keeps QR generation out of templates; verify the production bundle impact before rollout.

## Consequences

- **URL shape (ADR 0005):** `?live=<token>&tv=1` and `?invite=<token>&tv=1` are added query parameters, backward-compatible.
- **New ports:** `ScreenWakeLock` and `FullscreenControl` abstract browser APIs; adapters handle the actual Wake Lock and Fullscreen calls.
- **New domain logic:** `selectTvScene()` pure function selects the current scene based on tournament state and rotation tick, documented in `docs/state-machines.md`.
- **Store extension:** `SharedViewStore` gains scene tracking and rotation without changing data fetch.
- **New i18n scope:** `public/i18n/tv/pt-BR.json` for TV-specific strings (cena names, stale indicator, start button).
- **Analytics events:** `tv_mode_link_opened`, `tv_mode_started`, `tv_scene_shown`, `tv_mode_stale_shown`.
- **Runtime flag:** `tvModeEnabled` gates the feature for safe rollout.
- **Long-running page:** TV polling continues when browsers mark the tab hidden; the page reloads after six hours to pick up deployments.

## Alternatives Considered

1. **Separate `?tv=` link (not shared with live):** Would duplicate link creation, token management, and data reads. Rejected.
2. **Websocket instead of poll + realtime:** Already have a poll and realtime feed; adding WS complexity for the 4 s latency target is not justified.
3. **Full-screen via CSS (not API):** `max-width: 100vw; overflow: hidden` does not hide the browser UI; lacks the persistent wake-lock guarantee.

## See Also

- `docs/state-machines.md` – scene selection state machine
- `src/app/features/shared-view/` – shared-view feature structure
- ADR 0005 – URL scheme (ADR 0005)
- ADR 0007 – no service worker
