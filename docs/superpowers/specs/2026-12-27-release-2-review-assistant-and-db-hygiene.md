# Release 2 — Private Review Assistant & Partner Permissions Default Hygiene

Date: 2026-12-27
Status: Approved for implementation

## Understanding Summary
1. **Private review assistant (`resources/js/lib/reviewAssistant.js`):**
   - 100% deterministic local JS reading **aggregate check-in stats only** (`completedSlots`, `scheduledCompletedSlots`, `openSlots`, `missedSlots`, `weekHabits`, `lastWeek`, `habitComparisons`, `habits`, `weekStartDay`).
   - **Never** reads private reflection notes; zero network calls, zero AI APIs, zero telemetry.
   - Produces:
     - One calm week headline (with exact kept/scheduled counts and week-over-week delta when known).
     - **One concrete recommendation** ranking active habits with `missed > 0` by missed count, two-week drop vs. `lastWeek`, and load/timing (`trim_or_floor`, `weekly_frequency`, `shift_time`, or `pause_week`).
     - A calm momentum card (*"Nothing needs changing this week"*) when `missed === 0` and sample size `>= 3`.
     - Explicit reason text grounded in actual counts.
2. **Calm Review integration (`SundayReview.vue`):**
   - Compact card directly above the Experiment builder (hidden when an active experiment is running; `Today` untouched).
   - `Use suggestion` pre-fills the existing reversible Experiment builder (user still reviews and explicitly clicks **Apply experiment**).
   - `Dismiss for this week` persists dismissed `weekKey` in `localStorage`.
   - Privacy note: *"Based on check-in totals only. Your private notes are never read."*
3. **DB default hygiene (`2026_12_27_180000_reset_partner_permissions_default.php`):**
   - Idempotent PostgreSQL migration altering `partner_connections.permissions` column default from legacy `{"send_emotes": true, "view_habits": true, "view_streaks": true}` to `'{}'::jsonb` for new rows only (existing rows untouched). Safe no-op on SQLite.

## Decision Log
| Decision | Chosen | Alternatives rejected |
| --- | --- | --- |
| Engine | 100% deterministic local JS using aggregate stats only | Server/LLM summary |
| Action model | Rank missed + 2-week drop + load → pre-fill existing reversible Experiment builder | Text bullets only |
| Placement | Compact card above Experiment builder with `Use suggestion` + `Dismiss for this week` | Replace basic box; `Today` banner |
| DB hygiene | Alter `partner_connections.permissions` default to `'{}'::jsonb` for new rows only (`pgsql`) | Mass-update existing rows |

## Verification Plan
- Node unit tests (`tests/js/reviewAssistant.test.js`): ranking priority, all 4 preset recommendations, momentum card when zero missed, privacy guarantee (ignores reflection notes), calm tokens.
- PHPUnit (`tests/Feature/PartnerRefinementsTest.php`): migration `up()` / `down()` executes idempotently without error or mutating existing rows.
- Playwright E2E (`tests/browser/today.py`): `390px`, `800px`, `1440px` verifying headline, concrete suggestion reason, `Use suggestion` pre-filling the Experiment builder without auto-saving, `Dismiss for this week` hiding the card cleanly, and zero horizontal overflow.
