# Habuilt architecture and data model

Design prepared 5 December 2026 · repository baseline `130792b` · status updated 7 December 2026

Two design decisions are approved and implemented locally. The server limits partner activity to the subject's current local date and verifies an owned habit definition for each new ledger row. The diagrams also show planned components, including durable operation receipts. See the delivery status and release checks in the [implementation plan](../plans/2026-12-05-habuilt-implementation.md).

Habuilt helps one person answer “What did I mean to do today, and what have I kept?” They can use it as a guest, carry their list into an account, review their week on Sunday and spend earned points. A confirmed partner can see whether they have kept anything today. A correct implementation lets a person check off a habit on Android, open the website later, and find one completion at the price stored when they earned it.

This design takes the existing Laravel, Vue and Android application as its starting point. I recommend keeping one Laravel application and one primary PostgreSQL ledger. The most valuable work is to make every entry point agree about identity, dates, points and sharing. The companion plan gives the order of delivery and the checks for each change. [Product brief](../../../PRODUCT.md) · [Repository overview](../../../README.md) · [Implementation plan](../plans/2026-12-05-habuilt-implementation.md)

## Where things run

```mermaid
flowchart TB
    subgraph Device["On the person's device"]
        Web["Browser or installed PWA · Vue 3"]
        Native["Android · bundled Vue app in Capacitor"]
        Widget["Kotlin widget and local alarms"]
        Local["Guest checklist, cached account view and pending edits"]
        Web --> Local
        Native --> Local
        Native -->|session and schedule| Widget
    end
    subgraph Host["Hostinger KVM"]
        Edge["Nginx and PHP-FPM"]
        App["Laravel 11 · Inertia shell and JSON API"]
        DB[("Application PostgreSQL")]
        Worker["Queue worker and scheduler"]
        Edge --> App
        App --> DB
        Worker --> App
    end
    Auth["Supabase Auth"]
    Old[("Optional secondary ledger")]
    Services["Optional ZoetiCoach proxy and Sentry relay"]
    Web -->|HTTPS| Edge
    Native -->|HTTPS| Edge
    Widget -->|bearer check-in| Edge
    Web -->|sign in| Auth
    Native -->|sign in| Auth
    App -->|session refresh and identity operations| Auth
    App -.->|export, erasure and ledger maintenance| Old
    App -.-> Services
```

The website serves the Inertia shell from Laravel. The Android app packages the same Vue interface and calls the HTTPS API. Its home-screen widget has its own Kotlin transport and queue. Supabase issues identities. Hostinger PostgreSQL owns the account checklist, kept days and spending. The optional secondary connection participates in export, erasure and explicit maintenance. A missing coach or telemetry service must leave the daily flow usable. [Entry points](../../../resources/js/app.js) · [Android transport](../../../android/app/src/main/java/com/habuilt/app/widget/LaravelCheckInClient.kt) · [Deployment script](../../../deploy/deploy.sh)

## Product and service boundaries

| Area | User-visible behavior | Authority and implementation boundary |
| --- | --- | --- |
| Session and onboarding | A guest can begin on this device. Signing in restores an account or imports eligible guest data. | Vue owns the guest store. Laravel takes the account from the verified Supabase JWT subject. Web access tokens live in tab memory and Web refresh uses an HttpOnly cookie. Native refresh currently uses Capacitor Preferences and widget access uses its encrypted token store. |
| Today and Habits | Create, edit, order, schedule, archive and tick habits. An intentionally empty list stays empty on the next launch. | The ordered saved definitions determine the checklist. For an account, overlay the selected month's ledger rows. The same local weekday rules drive Today and Review. |
| Reminders | After saving a start time, the person can enable a local reminder. Tapping it opens the app. | The device owns permission and scheduling. Reschedule after changes to the saved start, local day or time zone. Browser delivery depends on platform support. Keep the checklist usable with permission denied. Delivery channels in scope are local browser and Android notifications. |
| Rewards | A person sets their reward prices and can spend their earned balance. | Laravel computes earnings from stored check-ins and spending from stored redemptions. The database transaction decides affordability. |
| Sunday Review | Show completed and missed scheduled slots, streak, and the person's private reflection. | Laravel calculates a Monday-through-selected-day summary from saved schedules and check-ins. The personal review document persists separately from that calculation. |
| Partner | An accepted invite grants today's status. Revocation ends access. | The server checks participation on each read. It uses the partner's current calendar date in their saved time zone, with UTC for accounts that have never supplied a zone. Return that date and `kept` or `not_yet`. Cross-account reads always resolve the current day, including when an older client supplies a past date. Names, schedules, totals and reflections are private. |
| Account | Focus, Insights, export and deletion live here. | Export the caller's account file. Existing protocols, self-entered wellness records and coach integrations remain compatible. Insights must have a recorded source for each measurement. |

Public pages include sign-in, privacy, terms and disclaimer. Preserve the product's calm copy, Urbanist titles, Inter interface type, `#F7F8F2` ground, `#0C110D` text and `#D9F27A` fill. [Product brief](../../../PRODUCT.md) · [Web routes](../../../routes/web.php) · [Session transport](../../../resources/js/lib/browserSession.js)

**Database access.** The browser, wrapper and widget send product writes to Laravel. The API scopes reads and writes to the verified subject on the primary database. When a separate ledger has the Supabase Auth schema, its maintenance path can also install owner-scoped row-level security policies. Keep the Auth service-role credential on the server for identity deletion. Restrict the new replay and erasure tables to server-side access. Confirm effective privileges on the configured database during the staging rehearsal. [Authorization middleware](../../../src/Application/Http/Middleware/VerifyApiAuthorization.php) · [Ledger policies](../../../database/sql/2026_11_02_row_level_security.sql)

## How a check-in becomes a stored fact

Target flow for an authenticated client. Guest taps update the device's guest data. A pending tick represents intent. Confirmed points come from the server.

```mermaid
sequenceDiagram
    actor P as Person
    participant C as Website or widget
    participant Q as Device queue
    participant A as Laravel
    participant D as PostgreSQL
    P->>C: Mark habit kept
    C->>Q: Save owner, habit, local date and desired state
    C-->>P: Show pending tick
    Q->>A: Submit operation ID with current owner's bearer token
    A->>A: Verify subject and normalize date
    A->>D: Check receipt and resolve stored row or saved definition
    alt Valid saved habit
        A->>D: Commit row and operation receipt atomically
        D-->>A: Stored record and original points
        A-->>C: Success and canonical record
        C->>Q: Acknowledge this intent
    else Permanently invalid habit or date
        A-->>C: Validation rejection
        C->>Q: Remove rejected intent
        C-->>P: Reconcile tick and show reason
    else No response or temporary outage
        C->>Q: Keep intent for bounded retry
    end
```

**Example.** On Monday an 8-point habit is kept. The server commits, then the phone loses the response. On Tuesday the person edits the habit to 12 points and the phone replays Monday's write. Monday still has one row worth 8. Tuesday's new completion earns 12. A 10-point reward leaves 10 spendable points. Removing Monday's check-in later leaves 2. This one example exercises the date key, replay, immutable earned price, independent reward price and undo.

The current API returns `success` on a write. Returning a canonical record alongside it is proposed. A retry after a definition has been deleted can still discover a previously committed row belonging to that person. A genuinely new write needs an eligible saved definition. Archive hides a habit from future scheduling and the weekly denominator. Under the proposed compatibility rule, a delayed tick for an archived definition still on the saved list may settle against its original local date. [Ledger writer](../../../src/Application/Services/Ledger/SpaCheckInLedger.php) · [API controller](../../../src/Application/Http/Controllers/Api/HabitLedgerApiController.php)

## Logical data model

Edges indicate ownership or logical references. CHECK_IN_MUTATIONS is a proposed receipt table. The Auth identity lives outside the application database. A habit definition is currently embedded in an ordered JSON array. A historical check-in or redemption can outlive its definition or catalog item.

```mermaid
erDiagram
    AUTH_SUBJECT ||--o| USER_SETTINGS : owns
    USER_SETTINGS ||--o{ HABIT_DEFINITION : contains
    USER_SETTINGS ||--o| PERSONAL_REVIEW : contains
    AUTH_SUBJECT ||--o{ HABIT_CHECK_INS : earns
    HABIT_DEFINITION o|--o{ HABIT_CHECK_INS : identifies
    AUTH_SUBJECT ||--o{ USER_REWARD_ITEMS : prices
    AUTH_SUBJECT ||--o{ USER_REWARD_REDEMPTIONS : spends
    USER_REWARD_ITEMS o|--o{ USER_REWARD_REDEMPTIONS : identifies
    AUTH_SUBJECT ||--o{ PARTNER_CONNECTIONS : invites
    AUTH_SUBJECT o|--o{ PARTNER_CONNECTIONS : accepts
    AUTH_SUBJECT ||--o{ HOUSEHOLD_DAYS : owns
    AUTH_SUBJECT ||--o{ CHECK_IN_MUTATIONS : deduplicates
    AUTH_SUBJECT ||--o{ USER_PROTOCOLS : configures
    AUTH_SUBJECT ||--o{ USER_BIOMARKERS : records
```

### Persisted records

| Record and storage | Key fields and types | Invariant and read path |
| --- | --- | --- |
| Account identity · Supabase | JWT `sub`, opaque string in application ownership columns | One verified subject per request. Existing UUID and legacy subject formats must round-trip. An owner ID supplied by a client cannot select another account. |
| `user_settings` · PostgreSQL | `user_id` string PK, `custom_habits` JSON array, `weekly_reviews` JSON object, `updated_at` timestamp and ancillary settings | One row per owner. Array order is presentation order. The saved marker is `weekly_reviews.listSaved`. Distinguish missing row, old unmarked blank and deliberately saved empty array. |
| Habit definition · embedded | `id` opaque per owner, `name`, numerical `points`, `category`, `hint`, local start time, schedule and weekday fields, `archived` flag | Preserve IDs, order and supported legacy field spellings. Normalize on read. Check-in lookup currently matches IDs case-insensitively. Use the saved ID spelling for a new ledger key and preserve historical spelling on replay. |
| Personal Sunday review · embedded | `reviewDate` string, `checks` array, `reflections` object, `listSaved` boolean | Current contract holds one personal review document. Preserve omitted fields on partial settings writes at the column level. Keep couple-only material on the device. A multiweek notes archive would need a separate product decision. |
| `habit_check_ins` · PostgreSQL | `id` UUID PK, `user_id`, `habit_id`, `month_key` (YYYY-MM), `day` integer, `completed_on` date, `points` integer, optional `habit_name` and `canonical_key`, `source`, timestamps | Unique on (`user_id`, `habit_id`, `month_key`, `day`). Derive all date fields from one calendar day. At first write, missing price defaults to 1 and stored price is bounded to 1–100. A price edit has no effect on existing rows. |
| `user_reward_items` · PostgreSQL | `id` string PK, indexed `user_id`, `name`, `cost_points` integer | Owner edits a personal catalog. Existing handler accepts costs 1–100,000 and stores up to 80 characters for the name. |
| `user_reward_redemptions` · PostgreSQL | `id` string PK, indexed `user_id` and `reward_id`, `cost_points` integer, `redeemed_at` timestamp | Snapshot price at purchase. Keep history if the catalog changes. Spendable balance is the greater of zero and earned minus spent. Proposed nullable `request_id` uniquely identifies one purchase intent per owner. |
| `partner_connections` · PostgreSQL | `id` UUID PK, indexed `user_id` and nullable `partner_user_id`, unique `invite_code`, `status`, `alias`, `permissions` JSON | Pending invite belongs to the host. Accept binds the other subject. Read both legacy one-row connections and current reciprocal rows. Revoke applies to links involving the caller. |
| `household_days` · PostgreSQL | `id` string PK, `user_id`, `day_key`, `day_type`, `anchors` serialized list | Unique per owner and date. Current endpoint returns selected partner day information. Proposed activity privacy rule exposes only status to the other person. |
| `user_protocols`, `user_biomarkers` · PostgreSQL | Protocol UUID, indexed owner, slots/habits JSON. Biomarker UUID, owner, log date and entered observations | Keep protocol definitions separate from the saved checklist. Unique biomarker row per owner and log date. Treat missing observations as unknown in Insights and exports. Preserve stored legacy values. |
| Secondary and legacy records | Optional `user_monthly_states` where present. Older domain tables include `habits`, `check_ins`, `point_transactions` and `rewards`. | Inventory actual use before changing them. Never combine legacy credits with SPA check-in points when computing the shop balance. Keep export and erasure coverage explicit for each store. |

Physical table definitions and compatibility rules are in the following sources. [Ledger schema](../../../src/Application/Services/Ledger/SpaLedgerGuard.php) · [Product tables](../../../src/Application/Services/Product/ProductTables.php) · [Saved-list adapter](../../../resources/js/lib/savedHabitList.js) · [Weekly summary](../../../src/Application/Services/Review/SundayWeekSummary.php)

### Device data and proposed schema changes

| Model | Lifetime and key | Proposed behavior |
| --- | --- | --- |
| Guest list, review and kept days | Device-local, separate guest namespace | Read server settings after sign-in. Import only into an account eligible for first import. Preserve guest data after a conflict, a skip or an unacknowledged write. |
| Pending check-in or undo | Device-local, keyed by subject, habit and original calendar day, with a stable operation ID and enqueue order | Persist before acknowledging the tap. Serialize delivery per key. Coalesce only unsent changes. Acknowledge only the operation actually sent. Pause if the active subject changes. |
| Reminder | Device-local, subject or guest namespace + habit + scheduled local date/time | Replace pending alarms on edit, archive, sign-out or a time-zone change. Permission denial is a supported state. |
| Settings version | Proposed positive `revision` bigint in `user_settings` | Start existing rows at 1. Use a conditional update that increments the version once. Continue serving the existing `updated_at` token to installed clients during transition. |
| Guest import receipt | Proposed nullable `last_guest_import_id` UUID in `user_settings` | A stable guest import ID and the saved definitions/kept days commit together. A replay with the same owner and ID confirms success after a lost response. Another ID follows the existing saved-list rule. |
| Purchase intent | Proposed nullable `request_id` UUID in `user_reward_redemptions` | Unique on (`user_id`, `request_id`) for non-null values. Legacy rows and installed clients can omit it. Replaying a key for a different reward is a conflict. |
| Check-in mutation receipt | Proposed `check_in_mutations` with composite PK (`user_id` string, `operation_id` UUID), `payload_digest` and `applied_at` | Hash the normalized habit ID, local date and desired state. Persist the receipt and keep/undo in one transaction. Retain receipts through undo and month reset until account erasure. Replaying the same operation returns the current state, including a later undo. Distinct intents from different devices apply in server commit order. A reused ID with a different digest returns 409. |
| Local time zone | Nullable `time_zone` IANA zone name on `user_settings`, with a migration in this checkout | Update on authenticated device use when the zone changes. Use the last saved zone to select partner-facing “today.” Owned historical check-ins retain the local calendar date captured at the tap. |
| Erasure progress | Proposed `account_erasure_requests` in primary PostgreSQL, keyed by a keyed digest of the subject, with encrypted subject for outstanding work, step status, attempts and retry time | Fence account writes before erasure begins. Persist app, optional ledger and Auth results independently. Clear the encrypted subject on completion. Expire the fence only after identity deletion and the maximum remaining accepted token lifetime plus clock skew. A provider outage keeps the job pending. |

For example, a phone commits operation A, loses its response, and a laptop then submits undo B. A later replay of A returns “currently unkept” and leaves the ledger empty. Existing clients without operation IDs still receive their established row-key semantics. This is why the API upgrade must precede the client rollout.

**Deliberate scope choice.** Keep saved definitions in JSON for this release. Normalizing them into new habit and schedule tables would require reconciling protocol IDs, intentional empty lists, archived habits and historic ledger references. Today's list reads as a single ordered document, so a guarded document update is sufficient. Revisit normalization if a concrete feature needs independent concurrent edits of individual habits or schedule history.

## Baseline discrepancies and rollout decisions

The evidence column describes commit `130792b`. The first three rows informed the approved implementation. Durable account erasure remains roadmap work.

| Evidence in the checkout | Proposed decision | Consequence for rollout |
| --- | --- | --- |
| The JSON check-in route requires membership in the saved list. The legacy web route can award the fallback point for an unknown ID, and a feature test asserts this behavior. | Apply one eligibility rule for new writes. Preserve replay and undo for existing rows. Handle actual legacy definitions through an explicit migration or adapter. | Measure eligible legacy callers and inventory definitions first. Update the compatibility test and document the changed 422 contract before enforcing it. |
| The status endpoint returns a date and binary status. Household Day also returns the partner's day type and shared anchors. | Follow the product brief's narrower sharing promise. Retain the caller's own selections. | Make the UI tolerate unavailable partner fields, then suppress them server-side for all clients. Updating only the UI would leave a wider API response available. |
| Browser code distinguishes permanent validation rejection. The widget transport currently treats a failed POST as a retryable failure and updates its local display optimistically. | Give both clients the same terminal, retry and reauthentication outcomes. | Keep old APKs working with the additive success payload. Compare website, reloaded app and widget after a failed write. |
| Account deletion spans independent stores and the external identity provider. | Track progress durably and show completion only when required stores confirm. | Implement retry and cleanup of device state, including old offline queues. Simulate each dependency being unavailable independently. |

This is an architecture decision document based on the checkout. Live schema, installed client versions and production traffic are inputs to the first delivery stage. [Legacy web writer](../../../src/Application/Http/Controllers/HabitCheckInController.php) · [Household and reward responses](../../../src/Application/Http/Controllers/Api/AccountProductController.php) · [Compatibility tests](../../../tests/Feature/ApiSecurityAndAccountDeletionTest.php)
