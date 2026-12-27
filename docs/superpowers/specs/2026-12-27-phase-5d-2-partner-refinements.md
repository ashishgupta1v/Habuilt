# Phase 5D-2 — Partner Refinements

Date: 2026-12-27
Status: Approved for implementation

## Understanding Summary
Tighten invite hygiene, privacy transparency, and gentle encouragement inside Habuilt's Partner flow while preserving the strict two-state (`Kept` / `Not yet`) current-day privacy boundary.

Scope:
1. **Invite expiry & lifecycle controls:**
   - Pending invite codes expire after **7 days** (`partner_connections.expires_at`; legacy null rows evaluate against `updated_at + 7 days`).
   - Pending invite screen displays expiry countdown, **`Regenerate code`** (revokes old pending row + issues a fresh 7-day code), and **`Cancel invite`** (`POST /api/partner-connections/cancel-invite`, touches caller's `status = 'pending'` rows only).
   - Connected view replaces browser `confirm()` with an inline **`Confirm unpair`** bar.
2. **Preset encouragement reactions & neutral nudges:**
   - Dedicated `partner_signals` table (`id`, `connection_id`, `sender_id`, `recipient_id`, `day_key`, `kind`, `code`, `dismissed_at`, `created_at`, `updated_at`, unique on `[sender_id, recipient_id, day_key, kind]`). Zero free text, current recipient local day only, zero history UI.
   - When partner status is `kept`: 3 preset chips (`nice_work` / `Nice work`, `cheering` / `Cheering you on`, `with_you` / `Right there with you`).
   - When partner status is `not_yet`: 1 neutral nudge (`check_in` / `Checking in — no rush today.`).
   - Server enforces ownership (`403`), status match (`422`), and uniqueness/upsert rules (1 nudge per day; 1 reaction per day, replaceable while kept).
3. **Opt-in gentle Web Push + in-app banner:**
   - `user_settings.partner_nudges_enabled` (`boolean`, default `false`), updated via `PATCH /api/partner-preferences`.
   - Dismissible in-app banner (`aria-live="polite"`) inside `Shared day` / `Partner` modal.
   - Optional Web Push sent only when recipient opted in AND recipient's local time is outside `reminder_preferences` quiet hours. Neutral copy only; push failures never fail the API request.
4. **Redacted preview & calm token polish:**
   - Live **"What your partner sees"** preview card inside `Account -> Partner` showing strictly `Kept` / `Not yet` and listing hidden fields (`Habit names`, `Private notes`, `Points & rewards`, `Past history`).
   - Drop legacy rose/emerald/teal classes and `Sovereign` default from `UniversalPartnerPairModal.vue` and `PartnerSyncModal.vue`.

## Non-Functional Requirements & Constraints
- Privacy: zero free text, zero habit names/notes/points/history in signals, push copy, or previews.
- Migration: one idempotent migration (`2026_12_27_140000_add_partner_refinements.php`) compatible with PostgreSQL and SQLite.
- Accessibility & tokens: `>=44px` tap targets, `aria-live="polite"` incoming banner, Calm Ivory CSS tokens only (no `#fff`/`#ffffff`, no `transition: all|width`), `prefers-reduced-motion: reduce`.
- Guest mode: continues showing `"An account is required."` for pairing and signals.
- Explicit non-goals: no Android native widget changes, no free-text chat, no signal history UI, no unread guilt counters, no changes to `Today`.

## Decision Log
| Decision | Chosen | Alternatives rejected |
| --- | --- | --- |
| Scope | All 4 pillars (expiry/lifecycle, preset reactions, neutral nudges, redacted preview + polish) | Subset |
| Invite TTL | 7 days + `Regenerate code` + `Cancel invite` + inline `Confirm unpair` | 24h TTL; manual only |
| Delivery | In-app banner + opt-in Web Push (`partner_nudges_enabled`, default `false`, honors quiet hours) | Default ON; in-app only |
| Signal rules | 3 presets when `Kept`; 1 neutral nudge when `Not yet`; dedicated `partner_signals` table | Always-on reactions; JSON column |
| Widget scope | In-app redacted preview card only | Android home widget row |

## Verification Plan
- PHPUnit (`tests/Feature/PartnerRefinementsTest.php`): 7-day invite expiry (`410`), legacy null fallback, `cancel-invite` safety (leaves connected pair untouched), `partner_signals` status enforcement (`422`), non-partner `403`, 1/day uniqueness, opt-in push gating + quiet hours, `dismiss`, `partner-preferences`.
- Node unit tests (`tests/js/partnerRefinements.test.js`): preset definitions, expiry label formatting, redacted preview fields, calm token & no-`confirm()` checks.
- Playwright E2E (`tests/browser/today.py`): `390px`, `800px`, `1440px` covering pending expiry + regenerate + cancel, redacted preview card, opt-in toggle, inline confirm unpair (no native `confirm()`), preset reaction (`Kept`) / neutral nudge (`Not yet`), dismissible incoming banner, zero horizontal overflow.
