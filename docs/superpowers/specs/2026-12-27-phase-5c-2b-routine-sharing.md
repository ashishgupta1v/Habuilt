# Phase 5C-2b Design Spec — Printable Routine Card, QR / Shareable Preview & Curated Starter Library

Date: 2026-12-27  
Status: Approved (ready for implementation)

## Understanding Summary
- **Scope (5C-2b):** One cohesive, lazy-loaded modal (`RoutineShareModal.vue`) and pure helper (`routineSharing.js`) covering:
  1. **Printable routine card:** Ink-friendly `@media print` sheet triggered via `window.print()`, grouped by phase (`Morning`, `Midday`, `Evening`, `Anytime`), offering **Single-day checklist** (default) or **7-day grid** (honoring `weekStart: 'mon' | 'sun'`), plus toggles for **Include QR code** and **Include cues & stack links**.
  2. **QR / shareable routine link (`/#routine=...`):** Stateless client-side URL fragment carrying **definitions only** (strips `completed_days`, `pausedUntil`, `skippedDates`, `startsOn`, `endsOn`, personal notes, reminder offsets/mutes, and account IDs). Uses versioned JSON with optional native `CompressionStream('deflate-raw')` base64url (auto-detects `z.` vs `j.` prefix for older WebViews), canonical `https://habuilt.com` origin on localhost/Capacitor wrappers, and a **2,200-char QR limit** with a **Copy JSON** fallback.
  3. **Curated starter library:** Reuses all 4 existing archetypes (`Focused work`, `Daily well-being`, `Family time`, `Training & recovery` from `useDynamicProtocols.js`) plus **3 small 3-habit starter packs** (`Morning reset`, `Workday focus`, `Evening wind-down`).
  4. **Unified Preview & Edit Import tab:** Opening a `/#routine=...` link (signed-in or guest) or choosing a starter pack lets the user check/uncheck individual habits, tweak names/times, and confirm with **"Add new only"** as default (dedupes case-insensitive trimmed names against active habits), plus an explicit secondary **"Replace my list"** confirmation matching `DataBackupModal.vue`.
- **Entry points:** **Habits → Manage list**, compact **Share & print** button inside **Habits**, and **Settings → Account** (keeps **Today** uncluttered).
- **Zero DB migration & privacy-first:** `#routine=...` fragments never hit server logs; strict sanitization caps count (`≤50`) and field lengths, remaps `afterHabitId` internally with fresh `c-<uuid>` IDs (breaking cycles), and clears `#routine=...` via `history.replaceState` after handling/dismissing.
- **Explicit non-goals:** No `/r/{slug}` database short-link table, no sharing of check-in history/points/notes/partner status, and no automatic import without confirmation.

## Decision Log

| # | Decision | Alternatives considered | Why chosen |
| --- | --- | --- | --- |
| 1 | Include Printable card, QR/share link, and Curated starter library | Skip starters; add server short-links | Completes Phase 5C cleanly with zero DB migration |
| 2 | Stateless `/#routine=...` with `z.` deflate-raw + `j.` plain base64url fallback & 2,200-char QR cap | Server `routine_shares` table; plain JSON only | Privacy-first, works offline, fits more habits in scannable QRs |
| 3 | Preview & edit import modal; default **"Add new only"** + explicit secondary **"Replace my list"** | Auto-add all; always replace; additive-only | Matches `DataBackupModal.vue` safety pattern |
| 4 | Entry points in **Habits → Manage list**, **Habits**, and **Settings → Account** | Top header bar; Settings only | Discoverable without crowding Today |
| 5 | Dedicated lazy-loaded `RoutineShareModal.vue` + pure `routineSharing.js` | Extend `DataBackupModal.vue`; split modals | Zero Today startup bloat; reuses `qrcode` dynamically |
| 6 | Printable sheet offers Single-day or 7-day grid (`mon`/`sun`), plus QR and cues/stack toggles | Fixed single-day checklist only | Useful both as daily desk sheet and weekly fridge tracker |
| 7 | Reuse 4 existing archetypes + 3 small 3-habit starter packs (`Morning reset`, `Workday focus`, `Evening wind-down`) | Archetypes only | Gives beginners small realistic options alongside full schedules |
| 8 | Canonical `https://habuilt.com` QR origin on localhost/Capacitor; `window.location.origin` elsewhere | Always `window.location.origin` | Ensures QR codes generated on Android APK open cleanly on any phone |

## Final Design

### 1. Pure Helpers (`resources/js/lib/routineSharing.js`)
- `ROUTINE_SHARE_PREFIX_RAW = 'j.'`, `ROUTINE_SHARE_PREFIX_ZIP = 'z.'`, `ROUTINE_QR_MAX_CHARS = 2200`, `ROUTINE_MAX_HABITS = 50`.
- `resolveShareOrigin(loc)` → `'https://habuilt.com'` for Capacitor/localhost origins, otherwise `loc.origin`.
- `pickShareableDefinitions(habits, title)` → strips private/transient fields (`completed_days`, `pausedUntil`, `skippedDates`, `startsOn`, `endsOn`, `reminderOffsetMinutes`, `reminderMuted`), validates ranges, keeps `afterHabitId` only when both parent & child are included and acyclic, caps at 50 habits.
- `encodeRoutinePayload(payload)` / `decodeRoutinePayload(fragment)` → async helpers using `CompressionStream('deflate-raw')` / `DecompressionStream('deflate-raw')` with automatic `j.` base64url UTF-8 fallback.
- `buildRoutineShareUrl(payload, origin)` → `{ url, length, fitsQr }`.
- `prepareRoutineImport({ incomingHabits, existingHabits, mode })` → generates fresh `c-<uuid>` IDs while remapping internal `afterHabitId` links, marks case-insensitive name duplicates in `'merge'` mode, breaks any cycles, and returns `{ habits, addedCount, skippedCount }`.
- `STARTER_PACKS` (`Morning reset`, `Workday focus`, `Evening wind-down`) + `buildStarterCatalog(PROTOCOL_ARCHETYPES)` mapping the 4 existing archetypes cleanly (no duplicate habit data).

### 2. Lazy-Loaded Modal (`resources/js/Components/Modals/RoutineShareModal.vue`)
- Uses `useDialogFocus` and Calm Ivory / Dark / High-Contrast tokens (zero literal `#fff`/`#ffffff`, `>= 44px` controls, `transition` safe).
- 4 tabs (`role="tablist"` with keyboard arrows):
  1. **Print card:** mode (`Single day` / `7-day grid`), toggles (`Include cues & stack links`, `Include QR code`), live preview sheet, **Print routine card** (`window.print()`). Dedicated `@media print` CSS renders only `.printable-routine-sheet` in crisp black-on-white.
  2. **Share & QR:** dynamically imports `qrcode` (`QRCode.toDataURL`), displays scannable QR when `fitsQr` (or clear notice + **Copy JSON** fallback when `>2,200` chars), **Copy link**, **Paste routine JSON** importer trigger.
  3. **Starter library:** cards for the 3 small packs + 4 archetypes; selecting any opens **Import preview**.
  4. **Import preview:** per-habit checkboxes, editable name/start-time inputs, duplicate badges (`Already on list`), `"Add new only"` default, secondary `"Replace my list"` confirmation checkbox + action.

### 3. Wiring & Startup Budget
- **`Dashboard.vue`:** `defineAsyncComponent(() => import('@/Components/Modals/RoutineShareModal.vue'))` so Today's startup asset budget stays untouched. Detect `#routine=...` on mount, decode into `pendingRoutineImport`, open modal on **Import preview**, strip hash via `history.replaceState`. Reuse existing `submitSingleHabit` / `writeHabitEdit` save path (supports guest and signed-in accounts with `409` conflict guard and `pushToNativeWidget()`).
- **`HabitEditorModal.vue` (`Manage list`):** add **Share & print** button alongside `Calendar (.ics)`.
- **`TodayChecklist.vue` (`Habits`):** add compact **Share & print** button in header actions.
- **`ProtocolSettingsModal.vue` (`Settings → Account`):** add **Print / share routine & starters** link opening `RoutineShareModal`.

### 4. Testing Strategy
- **JS (`node --test`):** `tests/js/routineSharing.test.js` covering round-trip encode/decode (`j.` + `z.` when supported), private-field stripping, `2,200`-char QR cap, `resolveShareOrigin` for Capacitor/localhost vs production, ID remapping with `afterHabitId` preservation, duplicate detection, cycle breaking, and starter catalog mapping.
- **Browser (`python tests/browser/today.py`):** `390` / `800` / `1440px` verifying `RoutineShareModal` opens from **Habits → Manage list**, **Print card** toggles (`7-day grid`, `mon`/`sun`), **Share & QR** renders QR + copies link, **Starter library** opens **Import preview** with `Add new only` default, and opening `/#routine=...` imports additively and clears the URL hash with zero horizontal overflow.
