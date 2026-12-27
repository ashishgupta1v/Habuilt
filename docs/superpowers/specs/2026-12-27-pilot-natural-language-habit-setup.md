# Pilot — Natural-Language Habit Setup

Date: 2026-12-27
Status: Approved for implementation

## Understanding Summary
Allow users to type one plain sentence inside **Add habit** (for example: `"Walk for 20 minutes after lunch on weekdays, or at least 5 minutes"`) and deterministically populate editable form fields locally — zero AI API calls, zero network latency, zero auto-save.

Scope:
1. Pure local parser (`resources/js/lib/naturalHabitParser.js`):
   - **Duration & counts:** `20 minutes`, `for 45 min`, `1 hour`, `10 pages`, `3 glasses`, `8 cups`, `500 ml` → `trackingMode`, `targetValue`, `unit`, and `endTime` when timed.
   - **Schedules:** `every day` / `daily`, `weekdays` / `on weekdays`, `weekends`, day lists (`Mon/Wed/Fri`, `tues and thurs`), `3 times a week` / `3x/wk` → `scheduleType`, `customDays`, `weeklyTarget`.
   - **Times & anchors:** clocks (`at 7am`, `at 7:30 pm`, `07:30`), dayparts (`morning` → `07:30`, `afternoon` → `13:30`, `evening` → `20:00`, `anytime` → untimed), and `after <cue|existing habit>` → matches active habits for `afterHabitId`, otherwise saves `hint`.
   - **Minimum floor:** `or at least 5 min`, `at least 1 page`, `min 2 pages` → `floorValue` / `floorLabel`.
   - **Category guess:** keyword map (`fitness`, `nutrition`, `rest`, `work`, `family`, fallback `ops`).
2. `HabitFormModal.vue` (`Add habit` only; `Edit habit` stays untouched):
   - Inline `"Describe a habit"` input + explicit **`Fill draft`** button (`Enter` inside input fills draft instead of submitting form).
   - Compact **Parsed chips** row + `aria-live="polite"` summary.
   - Snapshot-based **`Undo fill`** button restoring every field to its prior value before parsing.
   - Preserves initial focus on `nameInput` and explicit **`Create habit`** confirm step.

## Non-Functional Requirements & Constraints
- 100% offline client-side deterministic JS; zero network calls, zero AI APIs, zero telemetry of habit text.
- Small bundle footprint (`Today` startup stays under `440,000` B).
- Accessibility & tokens: `>=44px` tap targets, explicit `type="button"`, `aria-live="polite"`, Calm Ivory CSS tokens only (no `#fff`/`#ffffff`, no `transition: all|width`), `prefers-reduced-motion: reduce`.
- Explicit non-goals: no LLM/cloud/WebAI dependency, no auto-save, no multi-habit splitting, no changes to `Edit habit` or PHP/DB schema.

## Decision Log
| Decision | Chosen | Alternatives rejected |
| --- | --- | --- |
| Placement | Inside `Add habit` modal only | Habits header bar; both |
| Engine | 100% deterministic local JS parser | Chrome built-in AI / cloud LLM |
| Extraction scope | Duration/counts, schedules, clocks/dayparts/anchors/stack links, floors, category guess | Schedules & times only |
| Trigger | Explicit `Fill draft` button / `Enter` + parsed chips + `Undo fill` | Debounced keystroke auto-fill |

## Verification Plan
- Node unit tests (`tests/js/naturalHabitParser.test.js`): complex combined sentences, day lists, weekly quotas, 12h/24h clocks, dayparts, stack-link matching vs. plain cue hint, floor parsing, category guess, calm tokens.
- Playwright E2E (`tests/browser/today.py`): `390px`, `800px`, `1440px` verifying `"Walk for 20 minutes after Morning walk on weekdays, or at least 5 minutes"` fills fields, shows parsed chips, supports `Undo fill`, re-fills and creates habit, keeps `Edit habit` clean, zero horizontal overflow.
