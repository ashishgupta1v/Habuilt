# Phase 5C-1 Design Spec — Weekly Experiment & Week-over-Week Review

Date: 2026-12-21  
Status: Approved (ready for implementation)

## Understanding Summary
- **Split:** Phase 5C is split into **5C-1 (Weekly experiment)** first, and **5C-2 (Habit stacking & anchors)** afterward.
- **Scope (5C-1):** On **Review** (`resources/js/Components/Review/SundayReview.vue`), add:
  1. A compact **Last week vs. This week** delta row comparing the **same elapsed days** (e.g. Mon–Wed vs. Mon–Wed), showing kept count, rate %, sample size, schedule-history coverage note, and last week's full 7-day kept count as subtle secondary text.
  2. A **"Keep doing"** highlight card picking the strongest consistent habit (≥3 scheduled days, or ≥2 kept for flexible weekly quotas); hidden cleanly when no habit qualifies.
  3. Per-habit last-week vs. this-week delta inline inside the **Week by habit** disclosure.
  4. **One active reversible weekly experiment** at a time in a dedicated **Weekly experiment** card between the Summary card and **Private notes** (replacing the old inline suggestion box), supporting 4 structured single-habit presets:
     - **Shift start time** (`shift_time`)
     - **Lower weekly frequency** (`weekly_frequency`, `1..6` times/week)
     - **Trim target / add floor version** (`trim_or_floor`)
     - **Pause 1 week** (`pause_week`, adding `today + 1 .. today + 7` to `skippedDates`)
  5. **Lifecycle:** User confirms **Apply experiment** → sees live **Baseline vs. This week** stats → chooses **Keep change** (closes experiment) or **Revert** (field-level restore with inline conflict warning if touched fields were manually edited, graceful skip with `outcome: 'deleted'` if habit was deleted), plus a collapsible history of the **10** most recent closed experiments.
- **Why it exists:** Turns Review from passive counts into one small, reversible, evidence-based weekly adjustment while reinforcing what already works.
- **Target users:** Signed-in Habuilt users reviewing their own check-ins on phone, desktop, or installed Android/PWA app.
- **Explicit non-goals (5C-1):**
  - **Deferred to 5C-2:** Habit stacking (`afterHabitId` anchors), "when I finish this" follow-up reminders, printable routine cards, QR/shareable routine previews, and curated starter library.
  - No multi-habit or concurrent experiments (strictly 1 active at a time).
  - No AI/LLM-generated experiment proposals or note analysis.
  - No rewriting historical check-in points on the server ledger.
  - No new database tables or dedicated experiment REST endpoints.

## Non-Functional Requirements
- **Storage & migration:** Zero DB migration. `activeExperiment` and `experimentHistory` (max 10) live inside `user_settings.weekly_reviews` JSON and save atomically with `custom_habits` via `POST /api/user-settings` (`expected_updated_at` optimistic concurrency / `409` handling). Automatically included in `/api/account-export`.
- **Privacy & security:** Strictly private to the owner. `weekly_review` is never read by Partner view, WhatsApp/Copy summary, or ZoetiCoach.
- **Reliability & offline:** Uses existing confirmed save / retry flow. `Apply`, `Keep change`, and `Revert` save immediately, refresh `GET /api/sunday-review`, call `pushToNativeWidget()`, and preserve unsaved reflection notes and checklist drafts in `SundayReview.vue`.
- **Performance & scale:** `GET /api/sunday-review` computes both weeks from a single `habit_check_ins` query (`completed_on <= today`) plus `HabitScheduleHistory`. No extra network round-trips.
- **Consistency & maintenance:** Deterministic rules only. Honors `weekStart` (`mon` / `sun`), Calm Ivory / Dark / High-Contrast tokens, and `PRODUCT.md` voice guidelines.

## Assumptions
- **Fair rate comparison:** Only show a `%` rate delta when schedule history is known for the compared days; otherwise show raw kept counts and note unavailable schedule days.
- **`partial` check-ins:** Excluded from full kept counts in both weeks, matching `SundayWeekSummary.php` and `sundayReview.js`.
- **Mid-week `weekStart` switches:** Both `last_week` and current week recompute from the active `weekStart` preference.
- **Preset defaults:**
  - `shift_time`: if timed, shifts `startTime` by `+30 min` while preserving duration; if anytime, defaults to `09:00–09:30` and sets `isTimed: true`.
  - `weekly_frequency`: `1..6` times/week (default `max(1, min(6, currentCount - 1))`).
  - `trim_or_floor`: lowers `targetValue` (~75% default) for quantitative habits, or sets `floorLabel` (`"2-minute version"`) + `floorPoints` (`max(1, ceil(points / 2))`) for any habit.
  - `pause_week`: adds exact ISO dates `today + 1 .. today + 7` to `skippedDates` so today remains untouched across JS, PHP, and Android Kotlin.
- **Tie-breaking for "Keep doing":** Highest completion ratio among qualifying habits (≥3 scheduled days, or ≥2 kept weekly goal), then highest `kept` count, then alphabetical by name.
- **History cap:** Retains the 10 most recent closed experiments (`kept`, `reverted`, or `deleted`).

## Decision Log

| # | Decision | Alternatives considered | Why chosen |
| --- | --- | --- | --- |
| 1 | Split 5C into **5C-1 (Weekly experiment)** first, **5C-2 (Habit stacking)** later | Combined slim 5C; experiment only; stacking first | Matches 5A/5B cadence; smaller independently verifiable releases |
| 2 | 4 structured single-habit presets with 1-click Revert | Full `HabitFormModal` edit snapshot; note-only tracker | Low-friction concrete changes with deterministic rollback |
| 3 | 1 active experiment at a time + max-10 closed history | No history; up to 3 concurrent | Aligns with "1% rule" and keeps Review focused |
| 4 | Compact delta row + "Keep doing" card in Review summary | Two full 7-day sparklines; disclosure-only | Scannable above the fold without clutter |
| 5 | Zero migration in `user_settings.weekly_reviews` JSON + extend `GET /api/sunday-review` | New `weekly_experiments` table | Atomic with `custom_habits`, private by construction, auto-exported |
| 6 | Field-level Revert with warning if edited, graceful skip if deleted | Full-object overwrite; disable Revert | Preserves unrelated edits made during the week |
| 7 | **Approach A:** pure JS helper (`weeklyExperiment.js`) + extended `SundayWeekSummary` + atomic `POST /api/user-settings` | Dedicated `/api/weekly-experiment/*` endpoints; client-only math | Reuses existing retry/409/widget/export flows; handles month boundaries & schedule history |
| 8 | Same elapsed days (`Mon–Wed` vs. `Mon–Wed`) + subtle full 7-day count | Always compare partial week vs. full 7-day week; rate-only | Keeps counts and rates apples-to-apples every day of the week |
| 9–10 | `pause_week` uses `skippedDates` for `today + 1 .. today + 7` | `pausedUntil = today + 7` (also pauses today); new `pausedFrom` field | Existing `dateKey < pausedUntil` hides today on JS/PHP/Kotlin; `skippedDates` is zero-platform-change and exact |
| 11 | Dedicated **Weekly experiment** card between Summary and **Private notes**, saving immediately | Inline inside Private notes saved via `Save review` | Replaces old box cleanly and never blocks or loses unsaved note drafts |

## Final Design

### 1. Data Schema (`user_settings.weekly_reviews`)
Sanitized in `HabitLedgerApiController::personalReviewDocument()`:
- `activeExperiment`: `null` or:
  - `id`: string UUID / slug (max 80 chars)
  - `habitId`: string (max 120 chars)
  - `habitName`: string (max 160 chars)
  - `preset`: `'shift_time' | 'weekly_frequency' | 'trim_or_floor' | 'pause_week'`
  - `summary`: string (max 240 chars)
  - `startedOn`: `YYYY-MM-DD`
  - `weekStartDay`: `'mon' | 'sun'`
  - `baseline`: `{ kept: int, scheduled: int, missed: int, scheduleKnown: bool }`
  - `before`: map of touched field name → `{ present: bool, value: mixed }`
  - `after`: map of touched field name → `{ present: bool, value: mixed }`
  - `addedSkippedDates`: optional array of `YYYY-MM-DD` (up to 14 entries) for `pause_week`
- `experimentHistory`: list of up to 10 closed objects:
  - `{ id, habitId, habitName, preset, summary, startedOn, closedOn, outcome: 'kept' | 'reverted' | 'deleted' }`
- Update `HabitLedgerApiController::reviewIsUnmarkedBlank()` so a non-null `activeExperiment` or non-empty `experimentHistory` marks the review document as non-blank.

### 2. Backend Summary (`GET /api/sunday-review`)
Extend `App\Services\Review\SundayWeekSummary::summarize(...)` to compute and include:
- `last_week`: same elapsed days (`offset = 0..elapsedDays - 1`) starting 7 days before `week_start`, honoring `weekStartDay` and `HabitScheduleHistory`, returning `{ week_start, week_end, elapsed_days, completed_slots, scheduled_completed_slots, open_slots, missed_slots, unknown_schedule_days, full_week_completed_slots, full_week_scheduled_completed_slots }`.
- `habit_comparisons`: per-habit map `{ [habitId]: { kept, scheduled, missed, scheduleKnown } }` for the same elapsed days in `last_week` (including flexible weekly quotas proportional to the week window).
- Reuse the single `habit_check_ins` query (`completed_on <= today`, excluding `partial` rows).

### 3. Pure Frontend Helper (`resources/js/lib/weeklyExperiment.js`)
- `buildExperimentDraft({ habit, preset, today, params })`
- `detectRevertConflicts(habit, experiment)`
- `applyExperimentRevert(habits, experiment)`
- `pickKeepDoingHabit(weekHabits)`
- `compareWeekCounts(current, lastWeek)`
- Mirror `last_week` and `habit_comparisons` fallback in `resources/js/lib/sundayReview.js` for guest/offline views.

### 4. UI Components
- **`SundayReview.vue`:**
  - Compact **Last week vs. This week** delta row inside the Summary card.
  - **"Keep doing"** highlight strip (hidden when `null`).
  - Inline last-week delta in **Week by habit** rows.
  - Dedicated **Weekly experiment** card between Summary and **Private notes** (replaces old `week-experiment` suggestion box): idle draft form, active Baseline vs. This week comparison + **Keep change** / **Revert** (with inline conflict confirmation), and collapsible **Past experiments (≤10)**.
- **`Dashboard.vue`:**
  - Handlers `handleApplyExperiment`, `handleKeepExperiment`, `handleRevertExperiment` saving atomically via `POST /api/user-settings` with `expected_updated_at`, preserving unsaved `weeklyReview.reflections` / `checks` drafts, refreshing `GET /api/sunday-review`, and calling `pushToNativeWidget()`.
  - Surface `409` / network errors inline without clearing the user's draft or notes.

### 5. Key Risks & Mitigations
- **Unsaved reflection notes overwritten during experiment save:** Merge only `activeExperiment` + `experimentHistory` onto the last-saved `weekly_review` document sent to the server, while keeping local `reflections` / `checks` intact.
- **PHP vs. JS math drift:** Share identical boundary fixtures across `tests/js/weeklyExperiment.test.js` and `tests/Feature/WeeklyExperimentTest.php` (including month-boundary weeks and `mon`/`sun` week starts).
- **`weekly_frequency` snapshot completeness:** `HabitLedgerApiController::habitDefinitions()` clears `days`/`daysOfWeek`/`customDays` when `scheduleType === 'weekly'`. Snapshot all 6 schedule keys (`schedule`, `scheduleType`, `weeklyTarget`, `days`, `daysOfWeek`, `customDays`) with `{ present, value }` so Revert restores exact prior rules.
- **Concurrent edits during `Revert`:** Field-level restore + conflict warning before overwriting any experiment-owned field modified after Apply.

### 6. Testing Strategy
- **JS (`node --test`):** `tests/js/weeklyExperiment.test.js` covering all 4 presets, `pause_week` 7-day `skippedDates`, field-level revert & conflicts, deleted habit handling, `pickKeepDoingHabit`, rate-comparison coverage guard, and `sundayReview.js` `last_week` fallback.
- **PHP (`php artisan test --compact` + PHPStan level 2):** `tests/Feature/WeeklyExperimentTest.php` covering `last_week` same-elapsed-days across month boundary and `mon`/`sun`, `partial` exclusion, `personalReviewDocument` sanitization & max-10 cap, `reviewIsUnmarkedBlank`, and privacy exclusion from Partner view & share summary.
- **Browser (`python tests/browser/today.py`):** `390px`, `800px`, `1440px` verifying delta row, Keep doing card, Apply `pause_week` / `shift_time`, Keep / Revert + conflict warning, and preservation of unsaved reflection notes.
