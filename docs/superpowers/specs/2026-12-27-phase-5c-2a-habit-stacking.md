# Phase 5C-2a Design Spec — Habit Stacking, Anchors & Follow-up Nudges

Date: 2026-12-27  
Status: Approved (ready for implementation)

## Understanding Summary
- **Split:** Phase 5C-2 is split into **5C-2a (Habit stacking, anchors & follow-up nudges)** first, and **5C-2b (Printable routine card, QR/shareable preview & curated starter library)** afterward.
- **Scope (5C-2a):**
  1. **Anchor model:** Optional `afterHabitId` (links to one active parent habit; allows branching — multiple children per parent; rejects self-links and cycles `A → B → A`) **plus** 1-tap anchor cue chips populating the existing `hint` ("Helpful cue") field (e.g. *"After morning coffee"*, *"Right after lunch"*). No duplicate cue field.
  2. **Soft-anchor behavior:** Stacked habits always remain due on their own schedule. Missing, paused, skipped, or off-day parents never hide or block them (subtle status context appears when relevant). Deleting or archiving a parent clears `afterHabitId` and `followUpDelayMinutes` on its children cleanly.
  3. **Visual display & grouping:** On **Today** (`TodayPlan.vue`) and **Habits** (`HabitCard.vue`), render a compact `"After <Parent>"` chip (`>= 4.5:1` contrast). Group children directly underneath their parent (max 1 indent level, flattened cleanly on mobile) when both share a phase — or when an `Anytime` child has an open parent in that phase. Otherwise keep the child in its own phase with its `"After <Parent>"` chip.
  4. **In-app handoff & optional follow-up alerts:** Completing an anchor habit with **Full** or **Floor** (never **Partial**, never duplicate/undo-redo spam) triggers an instant in-app handoff (toast + crisp `"Do it now"` banner highlighting the next open stacked habit, with `"+N more stacked"` count). Users can opt into per-habit `followUpDelayMinutes` (`null` default = in-app only, or `0 | 5 | 15` min) dispatched via existing local/Android notifications (`useDueNowNotifications.js`), honoring quiet hours and `hideHabitNames`.
  5. **Editor UX:** Place **"Stack after habit"** (`afterHabitId` select, `followUpDelayMinutes` pills, honest web vs. Android 1-line note, and 1-tap `hint` cue chips) inside `HabitFormModal.vue → More options`.
- **Why it exists:** Improves follow-through by linking habits to everyday cues and prior habits without rigid blockers, noisy alerts, or duplicate fields.
- **Target users:** Signed-in and guest Habuilt users sequencing daily habits on web, PWA, or Android wrapper.
- **Explicit non-goals (5C-2a):**
  - **Deferred to 5C-2b:** Printable routine cards, QR/shareable routine previews, and curated starter library.
  - No server-queued cross-device Web Push follow-up jobs or new cron/queue tables.
  - No blocking check-offs or auto-hiding children when parents are skipped/paused.
  - No separate `anchorLabel` field alongside `hint`.
  - No Android widget Kotlin (`HabitScheduleFilter.kt`) changes.
  - No database migration.

## Non-Functional Requirements
- **Storage & migration:** Zero DB migration. `afterHabitId` and `followUpDelayMinutes` live inside `user_settings.custom_habits` JSON (`HABIT_FIELDS` in `resources/js/lib/savedHabitList.js` + two-pass sanitization in `HabitLedgerApiController::habitDefinitions()`). Automatically included in `/api/account-export` and `409` optimistic locking.
- **Privacy & security:** Partner view still sees `Kept` / `Not yet` only. `hideHabitNames` masks stacked habit titles inside OS/Android follow-up notifications (`"Scheduled habit"`).
- **Reliability & duplicate prevention:** Track fired `${parentId}:${childId}:${dateKey}` keys in `sessionStorage` so repeat saves/reloads never re-fire. Cancel pending scheduled follow-up alerts on parent undo or child completion.
- **Performance & scale:** Pure O(N) client-side helpers and two-pass server sanitization. Zero extra API round-trips.
- **Consistency & voice:** Honors Calm Ivory / Dark / High-Contrast tokens, `44px` tap targets, and `PRODUCT.md` sentence-case calm voice. Honest platform delivery note directly beneath the follow-up alert selector.

## Assumptions
- **Multiple open children:** Handoff banner prioritizes the first open child in clock/saved order and displays `"+N more stacked"` count (no stacked toast spam).
- **Unscheduled/already-kept child:** No handoff banner or notification fires if the stacked child is already kept, paused, skipped, archived, or unscheduled today.
- **Duplicate habit:** Preserves `afterHabitId` and `hint`, clears `followUpDelayMinutes` to prevent accidental double alerts.
- **Undo cancellation:** Undoing the parent check-in immediately cancels any pending follow-up alert for `(parentId, childId, dateKey)`.
- **Chain depth:** Cycles (`A → A`, `A → B → A`, etc.) are prevented in both the editor dropdown and server sanitization; visual indent caps at 1 level.

## Decision Log

| # | Decision | Alternatives considered | Why chosen |
| --- | --- | --- | --- |
| 1 | Split 5C-2 into **5C-2a (Stacking/anchors/nudges)** and **5C-2b (Printable/QR/starters)** | Combined 5C-2; drop print/QR; print first | Matches 5A/5B/5C-1 cadence; smaller verifiable releases |
| 2 | `afterHabitId` + reuse existing `hint` ("Helpful cue") | Separate `anchorLabel` field; `afterHabitId` only | Zero duplicate cue field; honors `PRODUCT.md` |
| 3 | Same-phase grouping with 1-level indent + `"After <Parent>"` chip (cross-phase stays in own phase; `Anytime` joins open parent's phase) | Strict clock order only; nested accordion; always pull into parent's phase | Clean mobile layout while keeping times truthful |
| 4 | In-app handoff + optional `0 / 5 / 15 min` local/Android follow-up (default: in-app only), honoring quiet hours & `hideHabitNames` | In-app only; server Web Push delayed job; immediate OS alert by default | Low noise, zero new cron/queue migration |
| 5 | Soft anchors only; clear `afterHabitId` on parent delete or archive | Auto-hide children; block child check-off | Avoids silently dropping scheduled habits |
| 6 | Trigger on **Full** or **Floor** (never **Partial**); prevent duplicate/undo-redo spam; cancel pending alert on undo | Full only; include Partial | Matches "smallest version counts" philosophy |
| 7 | Controls in `HabitFormModal → More options`; allow branching (multiple children per parent), reject cycles | Top of modal; strict 1:1 chain | Keeps core habit creation fast; flexible branching |
| 8 | Leave Android widget Kotlin (`HabitScheduleFilter.kt`) untouched | Update widget instruction text | Zero native bridge risk; soft anchors already stay due |
| 9 | **Approach A:** Pure `habitStacking.js` helper + `custom_habits` JSON fields + existing notification layer | Separate `habit_stacks` DB column; client-only `localStorage` | Zero migration, cross-device sync, auto-exported |
| 10 | Honest 1-line web vs. Android delivery note + `sessionStorage` fired-key guard | Rely only on Settings → Reminders copy | Addresses audit P1 reminder honesty finding directly |

## Final Design

### 1. Data Model & Server Sanitization
- Add `afterHabitId` and `followUpDelayMinutes` to `HABIT_FIELDS` in `resources/js/lib/savedHabitList.js`.
- In `HabitLedgerApiController::habitDefinitions()`:
  - **Pass 1:** Trim `afterHabitId` (max `120` chars; omit if empty). Keep `followUpDelayMinutes` only if `afterHabitId` is set and value is `0`, `5`, or `15`.
  - **Pass 2:** Build active habit ID set (`archived !== true`). Drop `afterHabitId` (and `followUpDelayMinutes`) when parent is missing, archived, or equals self. Walk parent links to break any cycle deterministically so the stored graph is always a valid DAG/forest.

### 2. Pure Helper (`resources/js/lib/habitStacking.js`)
- `FOLLOW_UP_DELAYS = [0, 5, 15]`
- `ANCHOR_CUE_CHIPS = ['After morning coffee', 'Right after lunch', 'After brushing teeth', 'When I close my laptop']`
- `wouldCreateStackCycle(habits, childId, candidateParentId)`
- `availableAnchorHabits(habits, currentHabitId)`
- `clearStackReferences(habits, removedOrArchivedId)`
- `resolveStackAnchorMeta(habit, habitsById, context)` → `{ parentId, parentName, contextLabel }`
- `orderHabitsWithStacks(rows, { phaseForHabit })` → keeps base order, places children directly under their parent when sharing a phase (or `Anytime` child with an open parent in that phase), capping indent at 1 level.
- `eligibleFollowUpChildren({ habits, parentHabitId, dateKey, isDue, isKept })`

### 3. Notifications (`resources/js/Composables/useDueNowNotifications.js`)
- `scheduleFollowUpReminder({ parentId, childHabit, delayMinutes, dateKey })` & `cancelFollowUpReminder({ parentId, childId, dateKey })`:
  - Deterministic numeric notification IDs for Capacitor `LocalNotifications`; `Map` of `setTimeout` handles + SW `showNotification` on web.
  - Respects `notificationsEnabled`, `isTimestampInQuietHours(fireAt, prefs)`, and `hideHabitNames`.
  - Guards repeat triggers per `${parentId}:${childId}:${dateKey}` in `sessionStorage`.
  - Cancels pending alerts immediately on parent undo or child check-in.

### 4. UI & State Integration
- **`HabitFormModal.vue` (`More options`):** **"Stack after habit"** select, **Follow-up alert** pills (`In-app only`, `Right after`, `5 min later`, `15 min later`), honest 1-line web vs. Android delivery note, and 1-tap `ANCHOR_CUE_CHIPS` filling `hint`. Duplicate preserves `afterHabitId` + `hint` and clears `followUpDelayMinutes`.
- **`todaySummary.js` & `TodayPlan.vue`:** `orderHabitsWithStacks` inside `groupRemainingHabits`; compact **Next up in stack** banner with **Do it now** button and `"+N more stacked"` count triggered on Full/Floor check-in (never Partial).
- **`HabitCard.vue`:** Calm high-contrast `"After <Parent>"` chip (`>= 4.5:1` contrast) plus subtle context text when parent is paused, skipped, or not scheduled today.
- **`Dashboard.vue`:** Call `clearStackReferences` on delete/archive; wire handoff banner state and `scheduleFollowUpReminder` / `cancelFollowUpReminder` into check-in and undo paths.

### 5. Key Risks & Mitigations
- **Stale/cyclic parent links from concurrent edits:** Two-pass server sanitization guarantees acyclic references on every `POST /api/user-settings`.
- **Noisy alerts on rapid toggle/undo/reload:** `sessionStorage` fired-key guard + cancel-on-undo + cancel-on-child-completion.
- **Horizontal overflow with nested chip + indent on `320–390px`:** Cap visual indent at 1 level (`0.75rem–1rem` on mobile), `min-width: 0`, `overflow-wrap: anywhere`.

### 6. Testing Strategy
- **JS (`node --test`):** `tests/js/habitStacking.test.js` covering cycle detection, delete/archive clearing, branching, cross-phase & `Anytime` ordering (max 1 indent), eligible follow-up children (`full`/`floor` vs `partial`, paused/skipped/kept), and `savedHabitList.js` round-trip.
- **PHP (`php artisan test --compact` + PHPStan level 2):** `tests/Feature/HabitStackingTest.php` verifying trimming, missing/archived/self clearing, 2- and 3-node cycle breaking, `0|5|15` whitelist, clearing `followUpDelayMinutes` when unlinked, and Partner redaction.
- **Browser (`python tests/browser/today.py`):** `390` / `800` / `1440px` verifying `HabitFormModal → More options`, `"After <Parent>"` chip, 1-level indent, `"Do it now"` banner on Full/Floor (not Partial), undo dismissal, delete/archive clearing, and zero horizontal overflow.
