# Phase 5D-1 — Reward Refinements

Date: 2026-12-27
Status: Approved for implementation

## Understanding Summary
Make Habuilt's Rewards surface calmer, intentional, and harder to mis-tap without adding new currencies, gamification clutter, or changing `Today`.

Scope:
1. Calm starter defaults (`4–60 pts`) replacing legacy `defaultRewards` copy (`"Cheat Meal"`, `"1 Hour+ social media"`, `"under 500"`, `"International Vacation"`), plus 4 one-tap starter suggestion chips in the empty state.
2. Favorite/pinned rewards (`user_reward_items.is_favorite`, default `false`). Multiple favorites allowed, sorted first; hero `Next target` picks the lowest-cost unaffordable favorite, else lowest-cost unaffordable overall.
3. Lightweight `PATCH /api/rewards/{id}/favorite` endpoint (optimistic UI toggle with rollback on failure) and backward-compatible `is_favorite` preservation inside `POST /api/rewards`.
4. Inline two-step redeem confirmation inside the reward card showing remaining balance (`Redeem "<name>" for X pts? Y pts left after redeeming`) with `Confirm redeem`, `Cancel`, and `Escape` dismissal. Ledger stays strictly append-only (no undo/refund).
5. Dismissible inline celebration receipt banner inside `Rewards` (`aria-live="polite"`) showing `Claimed: <name> · <remaining> pts left`, with a calm SVG halo pulse honoring `prefers-reduced-motion: reduce`.
6. Quiet dot nudge on the `Rewards` nav item when `≥1` reward is affordable (hidden while viewing `Rewards`; clears on visit until balance rises above the seen value, with `sr-only` count text).
7. Ledger summary totals strip (`Earned`, `Spent`, `Available`) inside collapsible `Redemption history`, driven by server-authoritative totals when signed in.

## Non-Functional Requirements & Constraints
- No new heavy JS dependencies; `Today` startup stays under `440,000` bytes.
- Auth & ownership on `PATCH /api/rewards/{id}/favorite`: `401` unauthenticated/guest, `404` missing, `403` wrong owner, `422` invalid input.
- Migration is idempotent (`hasTable` / `hasColumn`), default `false`, compatible with PostgreSQL and SQLite, and mirrored in `ProductTables::ensure()`.
- Accessibility & tokens: `>=44px` tap targets, `aria-pressed` on star buttons, `aria-live="polite"` on celebration receipt, Calm Ivory CSS tokens only (no `#fff`/`#ffffff`, no `transition: all|width`), `prefers-reduced-motion: reduce`.
- Guest mode supports local favorite toggling and starter chip creation; redeeming remains signed-in only.
- Explicit non-goals: no new currencies, no confetti/streak multipliers, no redemption undo/refunds, no banner on `Today`, no Partner visibility changes.

## Decision Log
| Decision | Chosen | Alternatives considered |
| --- | --- | --- |
| Favorites | Multiple allowed; pinned first; hero target prefers lowest unaffordable favorite | Single pinned favorite; no pinning |
| Persistence | `is_favorite` column + `PATCH /api/rewards/{id}/favorite` (preserved on `POST /api/rewards`) | `localStorage`-only; full catalog rewrite |
| Confirmation & ledger | Inline two-step confirm + append-only auditable ledger | One-tap redeem; modal dialog; 24h reversal |
| Celebration | Inline dismissible receipt banner with calm reduced-motion SVG halo | Toast only |
| Soft nudge | Quiet dot on `Rewards` nav (hides on visit until balance grows) + `sr-only` count | Always-on number badge; `Today` banner |
| Starter defaults | Replace legacy `defaultRewards` with calm `4–60 pt` rewards + 4 empty-state chips | Keep legacy copy |

## Starter Catalog Defaults
1. `Coffee or tea outside` — `4 pts` (empty-state chip)
2. `30 min unhurried reading` — `5 pts` (empty-state chip)
3. `Favorite meal or takeout` — `12 pts` (empty-state chip)
4. `Movie or night out` — `20 pts` (empty-state chip)
5. `Relaxed weekend day out` — `60 pts`

## Verification Plan
- PHPUnit (`HouseholdSundayRewardTest.php`): `is_favorite` round-trip in `POST /api/rewards`, preservation when omitted, `PATCH /api/rewards/{id}/favorite` auth/ownership/404/422/toggle, redemption response totals.
- Node unit tests (`tests/js/rewardRefinements.test.js`): calm defaults, sorting favorites first, hero target selection, calm tokens, nav nudge logic.
- Playwright E2E (`tests/browser/today.py`): `390px`, `800px`, `1440px` covering empty-state starter chip, favorite star toggle & hero target switch, inline redeem confirmation (`Cancel`/`Escape` and `Confirm`), calm receipt banner, ledger summary totals, quiet nav dot clearing on visit, and zero horizontal overflow.
