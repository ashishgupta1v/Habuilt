# Four-Book Habuilt Superpower — Commit-Ready Implementation Plan

Date: 2026-12-27  
Blueprint Source: `docs/superpowers/specs/2026-12-27-four-books-habuilt-superpower-blueprint.md`  
Visual Atlas: `docs/research/four-books-atlas/`  
Baseline Commit: `c05b7bd` (`main`)

**Release Strategy:** 5 independently shippable vertical slices (R1 → R5). Each release builds, passes PHPUnit + JS unit tests + Playwright (`390px`/`800px`/`1440px`) + startup budgets (`public <280,000 B`, `Today <440,000 B`), and ships with an explicit rollback path. **No app code changes happen until approved.**

> **End-to-End Audit Status (2026-12-27):** Verified against `c05b7bd` — fixed wrong paths (`Modals/ProtocolSettingsModal.vue`), wrong symbol (`SMALL_STARTER_PACKS`), component role (`HabitFormModal.vue` vs. bulk `HabitEditorModal.vue`), `cockpitRef.toggleAudioBriefing()`, `DashboardController.php:84` fallback, `user_reward_items.kind` migration + `saveRewards` preserve, `samePersonalReview()` dirty tracking, `Quiet week` ↔ `activeExperiment` `skippedDates` collision guard, `FirstRunOnboarding` emit compatibility, `AndroidManifest.xml` `RECORD_AUDIO`, R4 `string` IDs + `deleteSpaRows()` / `exportOwnedRows()` GDPR erasure/export, and R5 `partner_signals` `kind = 'weekly'` uniqueness.

---

## Global Invariants (Enforced on Every Release)
- **Brand & Tokens:** `#F7F8F2` ground, `#0C110D` ink, `#D9F27A` fill only, `Urbanist`/`Inter`, sentence case, `>=44px` tap targets, `prefers-reduced-motion: reduce`, zero `#fff`/`#ffffff`, zero `transition: all|width`.
- **No Second Score:** Never compute or display `Flow %`, `0–4 XPS`, `HRV`, `Cortisol`, `Vitality`, `Alpha`, or stress scores.
- **Immutable Ledger:** `habit_check_ins.points` and `reward_ledger` are **never** mutated retroactively. Focus timers/pauses never mint points directly.
- **Partner Privacy Wall:** Partner endpoints emit `Kept` / `Not yet` + zero-text preset signals only. Zero habit names, focus titles, notes, Feel Checks, `purposeNote`, `currentSeason`, `weeklyCommitments`, or audio clips.
- **Server Allowlist Parity:** Any new key inside `user_settings.weekly_reviews` MUST be added simultaneously to **both**:
  - `src/Application/Http/Controllers/Api/HabitLedgerApiController.php` -> `personalReviewDocument()`
  - `resources/js/lib/savedHabitList.js` -> `personalReview()`, `samePersonalReview()`, `rebasePersonalReview()`, `applyPersonalReview()`
- **Lazy Loading & TDZ Safety:** Keep secondary modals/panels behind `defineAsyncComponent` with mount-once latches and `{ immediate: true }` prop watchers.

---

## Release R1 — Cleanup, Unified Audio & `PRODUCT.md` Sync
**Goal:** Eliminate verified `PRODUCT.md` debt, silent-mode bugs, dead direct-Gemini code, and misleading labels with zero DB migrations and **net-negative JS bundle size**.

### Files Changed
- **Delete dead code:**
  - `resources/js/lib/geminiHabitCoach.js`: delete `generateAIBriefing`, `generateHeuristicBriefing`, `getGeminiApiKey`, `setGeminiApiKey`, `buildBriefingContext`, `LOCAL_BRIEFING_CACHE_PREFIX`, `LOCAL_AI_KEY_STORAGE`, `sessionGeminiKey`; rename remaining `VOICE_PERSONAS` keys `executive/spartan/zen` -> `calm/clear/brief` (keep `speechController`).
- **Rename & clean legacy cockpit:**
  - Rename `resources/js/Components/Intelligence/WarriorIntelligenceCockpit.vue` -> `resources/js/Components/Intelligence/InsightsToolsCard.vue`.
  - **Preserve `defineExpose({ toggleAudioBriefing })`** because `resources/js/Pages/Dashboard.vue:617-618` invokes `cockpitRef.value.toggleAudioBriefing()`.
  - Drop **unused** cockpit props only: `isAshish`, `isJyoti`, `dayType`, `partnerName`, `consistencyScore`, `adherenceRate`, `performanceGrade` (replace with plain check-in summary props from `sundayReview.js`).
  - Keep existing `biomarkers` / `hydrationMl` DB/API prop plumbing intact across `PerformanceAnalytics.vue` (`L18–19`), `DataBackupModal.vue` (`L33, 139`), `Dashboard.vue` (`L666–670, 2603–2622, 3159, 3537, 3796, 3816–3817, 5361, 5698`), and `apiClient.js` (`L405–417`) so `saveUserBiomarker` and account exports never break — while removing hardcoded `04:45–08:30` / `13:00–14:30` windows, hardcoded `3000 ml` target (`4000 ml` cap), and `"stiffness"` UI framing inside `InsightsToolsCard.vue`.
  - Fix `weekCompletedCount` cross-month bug by reusing `sundayReview.js` `checkInDayCounts` across month boundary.
  - Update import/template in `resources/js/Pages/Dashboard.vue` (`L91`, `L5396`) and **all 3** references in `tests/js/calmThemeTokens.test.mjs` (`L127`, `L223`, `L235`).
  - Clean residual `"Warrior"` strings: `src/Application/Http/Controllers/DashboardController.php:84` fallback (`'Warrior Tracker (Habuilt)'` -> `'Habuilt'`), comments in `resources/js/lib/soundEffects.js` (`L147, 201`), and comments in `resources/css/app.css` (`L13820, 16449, 16636`).
  - *Optional infra follow-up:* after removing `generateAIBriefing`, drop unused `https://generativelanguage.googleapis.com` from live Nginx CSP `connect-src`.
- **Unify audio & mute preferences:**
  - Update `resources/js/lib/soundEffects.js`: migrate legacy keys (`habuilt.sound_effects.enabled`, `habuilt.sound_effects.volume`, `habuilt.sound_effects.profile`, `habuilt_sound_profile`, `habuilt_feedback_mode`) via one-shot read fallback into canonical `habuilt_audio_prefs` (`{ mode: 'rich'|'haptic'|'silent', volume: 0..1, profile: 'calm'|'click'|'minimal' }`).
  - Update `resources/js/Composables/useAudioHapticFeedback.js` to delegate storage/volume scaling directly to `soundEffects.js` (oscillator gain scaled by `volume`).
  - Update `resources/js/Composables/useDeepWorkTimer.js` (`L257`, `L296`) and `resources/js/Components/Focus/DeepWorkStation.vue` (`L72`):
    - Route `playTimerChime` and `navigator.vibrate` through the unified audio/haptic helper so `silent` mode actually silences timer chimes and vibration!
    - Rename `'binaural_40hz'` UI label to `'Steady hum'` (keep internal ID alias fallback so stored `habuilt_soundscape_type` stays compatible; default toggle-from-off to `'rain'`).
- **Privacy label & doc sync:**
  - `resources/js/Components/Household/HouseholdDayCard.vue:252`: change `aria-label="Shared day anchors"` -> `aria-label="Your private day rhythm"`.
  - `PRODUCT.md`: reconcile outdated `"No email, SMS, or push subscription"` line -> `"No email or SMS. Web Push reminders and partner nudges are strictly opt-in and respect quiet hours."`
  - `resources/js/lib/changelog.js`: note calm cleanup (`Audio mute fix and clearer labels`).

### Tests & Acceptance Criteria
- New `tests/js/unifiedAudioPrefs.test.js`: legacy key migration, `silent` blocks chime + vibrate, volume scales gain, `'binaural_40hz'` alias maps to `'Steady hum'`.
- Update `tests/js/calmThemeTokens.test.mjs` for `InsightsToolsCard.vue`.
- Static check: zero imports of deleted `generateAIBriefing` / `WarriorIntelligenceCockpit` / `isAshish` / `isJyoti`.
- PHPUnit: `ApiSecurityAndAccountDeletionTest`, `FollowUpGatesTest` pass.
- Playwright `tests/browser/today.py`: `Today` startup `<440 KB` (expect decrease), `HouseholdDayCard` aria-label verified, zero overflow `390/800/1440px`.

### Rollback
Single clean `git revert` — zero DB migrations, backward-compatible `localStorage` read fallbacks preserved.

---

## Release R2 — Calm Core: 3-Step Review, Quiet Week, Habits, Onboarding & Rewards
**Goal:** Ship the highest-leverage behavioral upgrades from all four books using existing JSON columns **plus 1 tiny additive nullable column** (`user_reward_items.kind`).

### Additive Migration (R2)
- `src/Application/Infrastructure/Persistence/Migrations/add_kind_to_user_reward_items.php`: add nullable `string('kind', 16)->nullable()` to `user_reward_items` (mirrors `2026_12_27_120000_add_reward_is_favorite.php`; SQLite & PostgreSQL safe).
- Mirror column in `src/Application/Services/Product/ProductTables.php` (`ensure()`).
- In `src/Application/Http/Controllers/Api/AccountProductController.php`:
  - `saveRewards()` (`L164–215`): read existing `kind` map before delete/re-insert so legacy clients omitting `kind` preserve it (same pattern as `existingFavorites` for `is_favorite`); allowlist `null | 'rest' | 'active'`.
  - `rewardPayload()` (`L523–537`): return `'kind' => $row->kind ?? null` per reward item.

### Files Changed
- **Server & client review allowlist (MUST update together):**
  - `src/Application/Http/Controllers/Api/HabitLedgerApiController.php` -> `personalReviewDocument()`: allowlist:
    - `currentSeason` (string, `<=80` chars)
    - `reviewedOn` (`YYYY-MM-DD` or `''`)
    - `lastTweakOutcome` (`'kept'|'partial'|'busy'|''`)
    - `weeklyCommitments` (list, max `2`, each `{ id, text <=120, bucket: 'tweak'|'friction', status: 'open'|'kept'|'partial'|'missed', repeatCount: 1..10 }`)
    - `quietWeek` (`null` or `{ startedOn, endOn, coreHabitIds <=3, pausedDatesByHabit: Record<string, string[]> }`)
    - Allow `'raise_slightly'` in `sanitizeActiveExperiment()` `$allowedPresets`.
  - `resources/js/lib/savedHabitList.js`: mirror all keys above in `personalReview()`, **`samePersonalReview()`** (otherwise `Dashboard.vue` won't detect unsaved `currentSeason` / `weeklyCommitments` / `quietWeek` changes!), `rebasePersonalReview()`, and `applyPersonalReview()`. Note `importGuest()` (`HabitLedgerApiController.php:388`) reuses `personalReviewDocument()` automatically.
- **Pure logic helpers:**
  - `resources/js/lib/weeklyExperiment.js`:
    - Add `'raise_slightly'` preset (`EXPERIMENT_PRESETS`), incrementing quantitative `targetValue` by `stepValue` (or suggesting craft cue edit for binary habits); field-scoped snapshot/revert intact.
    - Add `buildQuietWeekDraft(habits, coreHabitIds, today)` and `restoreQuietWeek(habits, quietWeek, activeExperiment)` using existing `skippedDates`. **Overlap guard:** restoring `Quiet week` removes only `quietWeek.pausedDatesByHabit[id]` **minus** `activeExperiment.addedSkippedDates` (and reverting `activeExperiment` avoids stripping dates owned by `quietWeek`). Never deletes past check-ins or alters points.
    - Add `countRepeatedCommitment(text, history)` (triggers gentle anti-staleness hint at `repeatCount >= 3`, *4DX* `p. 269`).
    - Add `detectHabitStageNote(habit, checkIns, today)` for calm week 2–4 plateau message (*4DX* `p. 202`).
  - `resources/js/lib/reviewAssistant.js`:
    - Add **4-path drift check** (`Silva` Ch. 20): gentle tip when `>=4` habits were added in last 14 days with `<50%` kept rate (*"Consider steadying what you have before adding more"*).
    - Add **graceful re-entry detection** for habits with `14+` quiet days (*`Restart small (2-min version)`*, *`Move time`*, *`Archive cleanly`*).
    - Keep hard guarantee: **never reads `reflections` or `currentSeason`**.
  - `resources/js/lib/routineSharing.js` (reuse existing **`SMALL_STARTER_PACKS`** export at `L20`):
    - Add 3 curated calm packs (`<=6` items each, `<5 min` defaults):
      1. `Create before scrolling` (*6 slow breaths before news*, *Write 1 line before feeds*, *5 min fresh air*, *Clear 1 surface before bed*, *1-week calm audio*)
      2. `Screen-free minds` (*Recall 3 details from yesterday*, *Write 1 short paragraph*, *Notice 1 pattern outside*, *Ask 1 family story*)
      3. `Relationship & household` (*10-min uninterrupted check-in* with paraphrase-back hint, *1 honest thank-you note*, *Unhurried hello/hug*)
  - `resources/js/lib/rewardHelpers.js`:
    - Add optional `kind` (`'rest' | 'active' | null`), active low-cost starter chips (*30 min uninterrupted reading*, *Cook a new recipe*, *Solo walk, no podcasts*), and `countMonthlyRewardKinds(redemptions, monthKey)`.
- **UI surfaces:**
  - `resources/js/Components/Review/SundayReview.vue`:
    - Calm **3-step layout**: *1. Check last week's tweak (`Kept` / `Partially kept` / `Busy week`)* -> *2. Glance at your week (delta + plateau note + specific stored recognition + drift/re-entry chips)* -> *3. Pick 1–2 tweaks (`weeklyExperiment` incl. `raise_slightly`, `Habit tweak` vs. `Remove friction` weekly actions, 3-week repeat hint, playful twist chip)*.
    - Quiet optional **`Current season`** line (`<=80` chars) at top of Review.
    - Optional **`Quiet week / Bare minimum`** drawer (`1–3` core habits -> pause rest for 7 days via `skippedDates`, 1-tap early restore; double-bind guilt-free copy).
    - **3 secular collapsible prompts** + **first-week-of-month alignment & balance check** (*"Does this list still reflect what you chose?"* + *"Is any habit taking energy from sleep, rest, or people you care about?"*) + optional **unstructured weekend hour** line.
  - `resources/js/Components/Checklist/TodayPlan.vue` / `HabitCard.vue`:
    - Reframe `floor` button copy gently to **`Just start with: [floorLabel]`**.
    - Keep `Today` strictly minimal — zero new cards, charts, or banners; optional quiet `"Kept N times last week"` reference-point line inside expanded row only.
  - `resources/js/Components/Modals/HabitFormModal.vue` (single-habit create/edit — note `HabitEditorModal.vue` is strictly the bulk `"Manage list"` reorder/archive screen and stays untouched for per-habit fields):
    - Add approach-goal cue chips, **`One window`** ramp hint + realistic target date note, optional **`"What counts as done well?"`** helper, optional **`purposeNote`** (`<=120` chars, `"Why I chose this"`), **craft ladder** chips (`Add a detail` on mastered habits), and **`"Stuck?"`** friction helper (`Too big?` / `Wrong time?` / `Need rest?`).
  - `resources/js/Components/Onboarding/FirstRunOnboarding.vue` + `resources/js/Pages/Main.vue`:
    - Preserve 1-step default and keep **`@complete` emit shape as the `startingHabits` array** so `handleOnboardingComplete` (`Main.vue:184`) stays unbroken; add a separate **`@update-week-start`** emit (persisted via existing `saveAppearancePreferences` / `weekStart`) and collapsed `<details>` **`More options`** exposing existing `naturalHabitParser.js`, schedule/time chips, and optional `floor`.
  - `resources/js/Components/Rewards/RewardShop.vue`:
    - Optional `Rest` / `Active` toggle in editor + quiet factual monthly caption (`"This month: 3 rest · 2 active claimed."`).
  - `resources/js/Components/Modals/ProtocolSettingsModal.vue`:
    - Mirror `Quiet week / Bare minimum` toggle inside Settings.
  - `resources/js/lib/dataPortability.js`: verify new `weekly_reviews` fields, `purposeNote`, and reward `kind` round-trip in JSON export/import cleanly (`GET /api/account-export` already exports full `user_settings` and `user_reward_items` rows).
  - `resources/js/lib/changelog.js` & `docs/qa/real-device-checklist.md`.

### Tests & Acceptance Criteria
- PHPUnit: `HabitLedgerApiController` round-trip & sanitization tests for all new `weekly_reviews` keys + `'raise_slightly'` + partner payload redaction check; `HouseholdSundayRewardTest` tests `user_reward_items.kind` create/preserve/clear/invalid-value.
- JS unit tests: `weeklyExperiment.test.js` (`raise_slightly`, `quietWeek` apply/restore + `activeExperiment` overlap guard, `repeatCount >= 3`, plateau note), `reviewAssistant.test.js` (4-path drift, 14-day re-entry, reflection privacy), `savedHabitList.test.js` (`samePersonalReview` dirty check), `rewardRefinements.test.js` (`Rest`/`Active` counts), `routineSharing.test.js` (3 new `SMALL_STARTER_PACKS`).
- Playwright `tests/browser/today.py` (`390/800/1440px`): 3-step Review, `raise_slightly`, `Quiet week` pause & restore, `Current season`, Onboarding `More options` + `weekStart`, Rewards `Rest`/`Active`, zero overflow, `Today <440 KB`.

### Rollback
`git revert` R2; server `personalReviewDocument()` ignores extra JSON keys safely, `user_reward_items.kind` is nullable and ignored safely, and `quietWeek` pause dates live in normal `skippedDates` editable in Habits.

---

## Release R3 — `Account → Focus` Full Upgrade (Local-First + IndexedDB Voice)
**Goal:** Turn `Account → Focus` into a true calm flow & self-regulation station combining **Silva Ch. 3, 6, 7**, **Mind to Matter Ch. 3, 4, 5**, and **Flow Ch. 3, 4, 7**. Zero new PostgreSQL tables (localStorage + IndexedDB only).

### Files Created / Changed
- **New pure helpers:**
  - `resources/js/lib/focusSessions.js`: timer persistence serialization/rehydration (`reconcilePersistedTimer`), session record schema (`id, date, timeOfDay, habitId, goalText, plannedMin, actualMin, completed, challengeTag, attentionTag`), Feel-Check actionable feedback copy (`light|stretch|heavy` × `scattered|steady|absorbed` -> single plain sentence), and `buildFocusPatternSummary(sessions)` (requires `>=5` logged sessions).
  - `resources/js/lib/focusLocalStore.js`: lightweight IndexedDB wrapper for **bedside note** (`habuilt_focus_bedside_note`) and **own-voice clips** (`habuilt_focus_voice_clips`: `{ id, title, blob, mimeType, durationSec <= 90, createdAt, replayAfterDate? }`), with strict device-only CRUD + Blob download helper + quota/private-mode error handling.
- **Update:**
  - `resources/js/Composables/useDeepWorkTimer.js`: persist/restore running timer on mount/`visibilitychange`, add `goalText`, `ritualLine`, `hideCountdown`, auto-record session summary on completion/stop without minting habit points.
  - `resources/js/Components/Focus/DeepWorkStation.vue`:
    - **Session goal input** (`"One thing to finish in this block"`), **pre-block ritual line** (`"Water, desk clear, phone away"`), and **`Hide countdown while running`** (`Quiet timer` arc + `"In session"`).
    - **60–90s Settling Pause drawer** (`"Settle first"`): `5→1` (~15 s) / `10→1` (~30 s) / `25→1` (~60–90 s), `#D9F27A` ring, fixed user-editable start/exit script, 3-step **`"Practice in real life"`** eyes-closed -> eyes-open -> daily cue guide (*MtM* `pp. 181–182`), optional ephemeral **`0–10` self-check** pre/post (`"Only for you — this isn't a health score"`).
    - **Skippable 2-tap Feel Check** inside completion panel (`Too light / Good stretch / Too heavy` × `Scattered / Steady / Absorbed`) + `"Back to Today"` / `"Mark habit kept"` + calm Beta break card.
    - **Local-only Bedside Note & Own-Voice Clip panel** (`MediaRecorder` `<=90 s`, playback, `"Replay in 3 days"` badge, download file, delete, explicit device-only warning, graceful fallback when mic permission is denied/unavailable or `MediaRecorder` is unsupported).
    - `android/app/src/main/AndroidManifest.xml`: add `<uses-permission android:name="android.permission.RECORD_AUDIO" />` (prompted only when tapping **Record**; verify Capacitor WebView `onPermissionRequest` in real-device Android QA; note `NSMicrophoneUsageDescription` required if ever wrapped natively for iOS).
    - `resources/js/Pages/Help.vue`: add brief `"Unstuck recall"` calm context-reinstatement tip & sequential mastery reminder.

### Tests & Acceptance Criteria
- New `tests/js/focusSessions.test.js`: reload catch-up math, expired timer completion, Feel-Check copy matrix, zero-score invariant, `>=5` session threshold.
- Playwright `tests/browser/today.py` (`390/800/1440px`): timer survives `page.reload()`, silent mode mutes chimes, Settling Pause runs cleanly, `Hide countdown` hides clock digits, Feel Check saves & never alters habit points, bedside note persists, zero overflow, `Today <440 KB` (lazy chunk).
- Real-device QA (`docs/qa/real-device-checklist.md`): verify `MediaRecorder` record/playback/download on Android WebView + iOS Safari Home Screen app.

### Rollback
`git revert` R3; client IndexedDB/localStorage keys are ignored harmlessly if reverted.

---

## Release R4 — Single Main Focus (`4DX D1–D3`) + Additive PostgreSQL Tables
**Goal:** Ship optional `0–1` active **Main focus** (`From X to Y by When` or milestone mode) linked to `1–2` existing habits, plus the calm 5-second inline SVG actual-vs-pace card and raw 4-row consistency strip.

### Additive Database Migrations (Use `string` IDs Matching `ProductTables.php` — Never Native Postgres `uuid`)
1. `create_user_focus_goals_table.php`:
   - Columns: `string('id')->primary()`, `string('user_id')->index()`, `status` (`active|achieved|paused|archived`), `kind` (`numeric|milestone`), `title` (`<=120`), `from_value`, `to_value`, `current_value` (nullable decimal), `unit` (`<=32`), `started_on` (date), `target_date` (date), `ramp_up` (boolean default false), `linked_habit_ids` (json, max 2), `milestones_json` (json nullable, max 6, `2–6 wk` spacing), `completed_on` (date nullable), timestamps.
   - PostgreSQL partial unique index: `CREATE UNIQUE INDEX user_focus_goals_one_active ON user_focus_goals (user_id) WHERE status = 'active'`. (SQLite test compatibility via app-level transaction check + unique constraint fallback.)
2. `create_user_focus_readings_table.php`:
   - Append-only log: `string('id')->primary()`, `string('focus_goal_id')->index()` (FK cascade on delete), `string('user_id')->index()`, `recorded_on` (date), `value` (decimal), `created_at`.
3. `create_focus_sessions_table.php` (optional sync for R3 history — zero audio blobs):
   - `string('id')->primary()`, `string('user_id')->index()`, `started_at`, `ended_at`, `planned_min`, `actual_min`, `completed` (bool), `habit_id` (nullable), `goal_text` (`<=120` nullable), `challenge_tag` (nullable), `attention_tag` (nullable), timestamps.

### Backend API, GDPR Erasure & Privacy Contracts
- New `FocusGoalController.php` + routes under `VerifyApiAuthorization`:
  - `GET /api/focus-goal` (active + last 10 archived + readings)
  - `POST /api/focus-goal` (enforces `<=1` active inside DB transaction, validates `linked_habit_ids` exist in user's own `custom_habits`, max `2`, rejects unknown/foreign IDs with `422`)
  - `POST /api/focus-goal/readings` (append reading + update `current_value` on active goal)
  - `POST /api/focus-goal/milestones/{milestoneId}/toggle`
  - `POST /api/focus-goal/archive` (`achieved|paused|archived`)
  - `GET/POST /api/focus-sessions` (optional sync, strips/rejects any audio payload)
- **Account Deletion & Server Export (`HabitLedgerApiController.php` — CRITICAL):**
  - Add `user_focus_readings`, `user_focus_goals`, and `focus_sessions` to **`deleteSpaRows()`** (`L1043`) (delete `user_focus_readings` before `user_focus_goals` for clean FK order) so account erasure removes 100% of user rows (Apple 5.1.1(v) / GDPR).
  - Add `user_focus_goals`, `user_focus_readings`, and `focus_sessions` to **`exportOwnedRows()`** (`L1088`) so `GET /api/account-export` includes all user records.
- **Habit Delete / Archive Cleanup:** When a habit referenced in `linked_habit_ids` is deleted or archived, unlink it gracefully (never crash `FocusGoalCard` or `TodayPlan`).
- **Strict Partner Wall:** Never add Focus or Session fields to `getPartnerMetrics`, `showHouseholdDay`, or `showPartnerSignals`.
- **Client Backup Import:** Handle optional `user_focus_goals`, `user_focus_readings`, and `focus_sessions` cleanly in `resources/js/lib/dataPortability.js`.

### Frontend Files
- New `resources/js/lib/focusPace.js`: pure SVG pace-line geometry (linear + optional 3-week diagonal **ramp-up** target line), `On pace` / `Ahead` / `N days behind pace`, stalled-focus detector (leads `>=80%` for `3+` weeks while lag flat), active-only milestone filter.
- New `resources/js/Components/Focus/FocusGoalCard.vue` (lazy): 3-question `2×2` picker helper, `From X to Y by When` or Milestone builder, `<=2` linked habits selector, **Black & Gray** calendar tip linking to `CalendarSyncModal`, 5-sec inline SVG pace card + `"Update current number"` timestamp, graduation prompt.
- Integrate into:
  - `Account → Focus` (create/edit/archive)
  - `SundayReview.vue` Step 2 (5-sec read-only pace card + **5 Optimizing Questions** disclosure when stalled)
  - `PerformanceAnalytics.vue` (5-sec card + **plain 4-row consistency strip**: raw fractions only — `Weekly reviews`, `Weekly tweaks kept`, `Focus habit consistency`, `Focus progress` — **zero `0–4` XPS score**)
  - `TodayPlan.vue`: tiny quiet `Focus` label on the `1–2` linked habits only (zero clutter!).

### Tests & Acceptance Criteria
- PHPUnit `tests/Feature/FocusGoalsTest.php`: partial unique index rejects 2nd active goal, foreign/unknown `linked_habit_ids` returns `422`, reading append updates `current_value`, milestone toggle, immutable `habit_check_ins.points`, deleted/archived habit unlinks safely, `GET /api/account-export` includes all 3 tables, `DELETE /api/user-account` (`deleteSpaRows`) removes all 3 tables cleanly, Partner endpoint redaction proof.
- JS unit `tests/js/focusPace.test.js`: linear vs. ramp-up pace math, stalled-focus trigger, active-only milestone filter (hides completed, keeps overdue).
- Playwright `tests/browser/today.py` (`390/800/1440px`): create Focus goal, link 2 habits, log reading, verify 5-sec SVG card in Review + Insights, tiny `Focus` tag on Today, graduation prompt, zero overflow, `Today <440 KB`.

### Rollback
`git revert` R4 code; all 3 new tables are purely additive and leave `habit_check_ins`, `user_settings`, and `partner_connections` untouched (`down()` drops only the 3 new tables if ever needed).

---

## Release R5 — Pattern Insights & Optional Zero-Text Partner Check-In
**Goal:** Close the long-term reflection loop with zero new DB tables (reuses `focus_sessions` and `partner_signals`).

### Files Changed
- `resources/js/Components/Analytics/PerformanceAnalytics.vue`:
  - Show **`Focus sessions logged`** breakdown once `>=5` Feel Checks exist (time-of-day counts + frequent tag + disclaimer *"From your own session check-ins. No estimated health or energy scores."* + link back to Review).
  - Add **`Show all`** toggle on `Habit streaks` (removes 5-row hard cap on demand).
- `src/Application/Http/Controllers/Api/AccountProductController.php` & `resources/js/lib/partnerRefinements.js` & `HouseholdDayCard.vue`:
  - Add optional zero-free-text preset signal code **`weekly_check_in`** (`"Checked in for the week"`) using **distinct `kind = 'weekly'`** (so it never collides with `partner_signals_daily_unique` on `(sender_id, recipient_id, day_key, kind)` in `ProductTables.php:88`!), **skip** the daily `'kept'/'not_yet'` status gate in `sendPartnerSignal()` (`L706–L711`), and register `'weekly_check_in'` in `PARTNER_SIGNAL_LABELS` (`L561`), gated behind `partner_nudges_enabled` + quiet hours.
  - Optional `"Shared hour"` private rhythm button label (still zero content shared).
- `docs/qa/real-device-checklist.md` & `resources/js/lib/changelog.js`.

### Tests & Acceptance Criteria
- PHPUnit `PartnerRefinementsTest.php`: `weekly_check_in` respects opt-in + quiet hours + daily limit + rejects free text.
- JS unit + Playwright `390/800/1440px`: Feel-Check card hidden `<5` sessions and visible `>=5`, `Show all` streaks works, Partner card stays strictly zero-text.

### Rollback
Single `git revert`; existing `partner_signals` rows stay harmless.

---

## Optional Follow-Up (Outside App Code)
If you ever want browsable standalone offline HTML knowledge vaults for each individual book, run `book-to-visual-skill` against `docs/research/four-books-atlas/` (or per PDF) into a local study folder outside git.
