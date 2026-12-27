# Phase 5D-3 — Website Utilities & Help Center

Date: 2026-12-27
Status: Approved for implementation

## Understanding Summary
Provide calm, plain-language onboarding guidance, an interactive partner privacy explainer, device-specific install steps, and curated release notes — without adding bytes to the homepage first fold or `Today` startup.

Scope:
1. **`/help` (`Help.vue`):** Lazy-loaded route mirrored in `routes/web.php` (Inertia) and `Main.vue` (`defineAsyncComponent`):
   - `#first-check-in`: 3-step *Before your first check-in* guide with direct link back to `/auth`.
   - `#partner-privacy`: interactive `Kept` / `Not yet` preview card showing strictly what a connected partner sees vs. always-hidden fields (`Habit names`, `Private notes`, `Points & rewards`, `Past history`), linking to `/privacy`.
   - `#install`: device-specific install cards (Android APK download from `/downloads/habuilt.apk`, iPhone Home Screen steps, desktop browser install) plus lazy-loaded `AppInstallModal` trigger for QR/full steps.
   - `#faq`: client-side searchable FAQ covering reminders, offline check-ins, backups/JSON/CSV, passkeys & trusted devices, routine sharing/QR, and partner pairing, with `aria-live="polite"` result count.
2. **`/changelog` (`Changelog.vue`):** Lazy-loaded route powered by `resources/js/lib/changelog.js` covering user-facing releases from Phase 4C → Phase 5D-2 in calm sentence-case plain English (grouped by date, zero commit hashes or internal jargon).
3. **Contextual entry points** (homepage hero/first fold untouched):
   - `Auth.vue` footer: `Help` (`/help`), `What’s new` (`/changelog`).
   - `Dashboard.vue` Account menu: `Help` (`/help`), `What’s new` (`/changelog`).
   - `ProtocolSettingsModal.vue` header: subtle `Help` link (`/help#faq` on Reminders/Settings).

## Non-Functional Requirements & Constraints
- Startup budgets: homepage `< 280,000` B, `Today` `< 440,000` B (new pages live in lazy chunks).
- Copy: calm plain English, no internal jargon (`ledger`, `reconciliation`, `Supabase`, commit hashes).
- Offline/Capacitor friendly: zero API calls required; all content bundled locally.
- Accessibility & tokens: `>=44px` tap targets, Calm Ivory CSS tokens only (no `#fff`/`#ffffff`, no `transition: all|width`), `prefers-reduced-motion: reduce`, heading focus on anchor jumps, `aria-pressed` on preview toggle, `aria-live="polite"` on FAQ search count.
- Explicit non-goals: no CMS/database table, no server-side search, no contact/support ticket form, no changes to homepage hero/first fold.

## Decision Log
| Decision | Chosen | Alternatives rejected |
| --- | --- | --- |
| Scope | `/help`, `/changelog`, interactive partner explainer, install cards, contextual links | Subset |
| Routing | Separate lazy-loaded `/help` and `/changelog` (Inertia + `Main.vue`) | Single tabbed page; modal-only |
| Changelog source | Static curated `resources/js/lib/changelog.js` | Auto-generated git log |
| Entry points | Footer + Account menu + Settings header (hero untouched) | Top homepage header button |
| Partner explainer | Interactive `Kept` / `Not yet` toggle + hidden list + `/privacy` link | Static card |
| Help layout | Anchor-linked sections + client-side FAQ search | Accordion only |
| Changelog range | Phase 4C → 5D-2 (8 entries) | Full history |

## Verification Plan
- PHPUnit (`tests/Feature/LegalRoutesTest.php`): `/help` and `/changelog` return `200` with Inertia components `Help` and `Changelog`.
- Node unit tests (`tests/js/websiteUtilities.test.js`): changelog shape/no-jargon, FAQ filtering, calm tokens & accessibility attributes on `Help.vue` and `Changelog.vue`.
- Playwright E2E (`tests/browser/today.py`): `390px`, `800px`, `1440px` covering `/help` sections, interactive partner toggle, FAQ search + empty state, `/changelog` rendering, footer links, zero horizontal overflow, plus public startup byte budget check.
