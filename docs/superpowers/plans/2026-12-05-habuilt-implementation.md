# Habuilt technical implementation plan

**Prepared 5 December 2026 · implementation status updated 7 December 2026 · baseline commit `130792b`**

Deliver a trustworthy daily loop on the website, installed PWA and Android wrapper. A person can open their saved list, keep a habit offline, see the same result after signing in elsewhere, spend the correct points, and review their week. The architecture document contains the system diagram, check-in sequence, entity relationship diagram, physical data dictionary and proposed schema additions. [Architecture and data model](../specs/2026-12-05-habuilt-architecture.md) · [Product brief](../../../PRODUCT.md)

## Approved scope and delivery status

| Approved rule | Implemented in this checkout | Release check |
| --- | --- | --- |
| The viewer can see only the paired person's current local day. | Both partner metrics and Household Day derive the subject's date from the server clock and their last reported IANA zone. Activity consists of the date and a binary status. A historical date parameter cannot select another day. Authenticated clients report their zone to `POST /api/user-settings/time-zone`. Existing accounts use UTC until their first report. | Apply the additive time-zone migration before the server update. In staging, verify midnight rollover in two zones, revocation and a previously installed client. |
| Every new check-in must resolve to a habit definition owned by its author. | The API, legacy web route and guest import use the same ledger check. The Android widget submits to that API. The owner's saved list takes precedence, including an explicitly saved empty list. For unmigrated accounts the service also reads owned protocol habit definitions and legacy habit rows. A slot or dangling reference cannot create a completion. An existing row can be retried at its stored price or undone after its definition disappears. | Inventory accounts with slot-only historical data before rollout. Preserve old ledger rows. Affected owners will need a saved definition to record another day. |

Local verification on 7 December passed 82 PHP tests (623 assertions), 50 JavaScript tests, the production web build and the complete migration chain on fresh SQLite. The Android compile stopped before Kotlin compilation because the configured Android SDK directory was missing. PostgreSQL concurrency, old APK compatibility and physical widget behavior remain release checks. The changes are local.

**Recommended first increment.** Get one habit through sign-in, save, offline check-in, retry and reload on a second device. The milestone passes when both devices show one stored completion at its original price, even if the price changed while the phone was offline. Reviews, sharing and rewards depend on that fact.

## Starting point and technical choices

| Already in the repository | Work this plan proposes |
| --- | --- |
| PHP 8.3, Laravel 11, Inertia/Vue 3, Vite, Hostinger PostgreSQL and Supabase Auth. Capacitor packages the Vue app. Kotlin implements the widget. | Keep these deployment boundaries. Extend the existing Laravel services and client adapters. No platform rewrite is needed to deliver the daily loop. |
| A JSON saved list and private review document, a unique check-in key, a transaction for reward redemption, a device queue, local reminders and an invite flow. | Preserve existing records. Add durable replay identifiers, versioned settings, consistent date and ownership rules, and parity between web and widget responses. |
| Paired-day responses and legacy web check-ins have broader behavior than the product brief. | Introduce the narrower contracts deliberately, with compatibility fixtures for installed clients and explicit rollout checks. |
| Feature and JavaScript tests, a deploy workflow for Hostinger, and an Android build workflow already exist. | Add tests only for uncovered failures. Verify lock behavior on disposable PostgreSQL and delivery on a real Android device. |

**Product defaults** · Partner privacy is approved. Offline ordering, review history and wider migration defaults below describe the proposed roadmap.

1. **Partner privacy.** Show only the partner's status for their current local date. Use the last saved IANA time zone and fall back to UTC for older accounts. This closes the existing household and historical-date paths to a partner's activity.
2. **Offline ordering.** A duplicate of an acknowledged or committed operation has no further effect. Distinct actions from different devices take effect in server commit order. A pending action shows a pending tick and contributes no confirmed spendable points.
3. **Review history.** Preserve today's calculation using the current saved schedule and archived flags. A schedule edit can change a past week's denominator. Historical points stay fixed. An immutable schedule or private-note archive would be a separate product change.
4. **Existing accounts.** Preserve identifiers, deliberate empty lists, legacy accepted pairings, shop history and private reviews. Keep the saved list in JSON. Migrate older clients through additive API fields.

## Delivery dependencies

```mermaid
flowchart LR
    A["0 · Baseline and fixtures"] --> B["1 · Identity and saved list"]
    B --> C["2 · Check-in ledger"]
    C --> D["3 · Offline PWA and widget"]
    C --> E["4 · Week and reminders"]
    C --> F["5 · Personal rewards"]
    B --> G["6 · Partner privacy"]
    C --> G
    D --> H["7 · Account lifecycle"]
    E --> I["8 · Release verification"]
    F --> H
    G --> H
    H --> I
```

Stages 1–3 deliver the first user journey. Stages 4–6 can proceed once their inputs are stable. Within each stage, record the failing or already-passing fixture, change the smallest shared path, and rerun both the fixture and its existing suite. The exit criterion is the handoff to the next stage.

## API contracts

Paths below use the existing `/api` prefix unless an absolute web path is identified. New fields are proposals. Preserve existing response fields consumed by deployed clients.

| Contract | Request and response | Failure or conflict behavior |
| --- | --- | --- |
| `POST/GET/DELETE /auth/session` | Exchange, restore or clear the session using the browser cookie or existing native refresh flow. Use the verified bearer subject for protected endpoints. | An expired session pauses account mutations until the same owner signs in. A signed-out guest works locally. |
| `GET/POST /user-settings` | Read returns null for a missing row. Save accepts ordered `custom_habits`, personal `weekly_reviews`, optional `time_zone` and proposed `expected_revision`. Success returns `revision` and `updated_at`. | A stale write returns 409 with current definitions, personal review and both version tokens. Preserve fields omitted by the caller. |
| `POST /guest-import` | Send definitions, private review, kept days, the observed settings version and proposed `import_id`. Reply includes `imported` or the saved-list skip result. | A replay of the same committed import confirms success. A saved account list wins over a different import, including when it is empty. |
| `GET/POST/DELETE /habits/check-ins` | GET accepts `month_key`. For mutations accept habit ID, calendar day, optional stable `operation_id`, and existing date aliases at the applicable entry point. Keep `success` and add `kept` and a `check_in` object with stored ID, habit ID, local date, month, day and points, or null after undo. | Malformed or inconsistent date 400, unknown new habit 422, operation ID reused for a different action 409. A repeat undo of an absent row succeeds. |
| `GET /sunday-review` | Given an owned local date, return week bounds, completed slots, missed slots, streak and share text. Save private notes through settings. | Return an empty summary for a first-run account. A partner cannot use this route to read another person's summary. |
| `GET/POST /rewards`, `POST /rewards/{id}/redeem` | Read or edit the owner's catalog. A purchase supplies the proposed `request_id`. Return the existing catalog, redemptions and earned/spent/balance fields. | Insufficient points 422. Duplicate purchase intent returns the current wallet and the existing receipt. Reusing the key for another item returns 409. |
| `/partner-connections`, `/partner-connections/accept`, `/partner-connections/revoke`, `GET /partner-metrics`, `GET/POST /household-day` | Issue an invite, accept as the other signed-in subject, revoke, or return the current status to a confirmed participant. Keep the caller's own selections private to their view. | Pending, unrelated and revoked subjects have no partner activity access. Household compatibility payloads may carry a null partner day type and empty shared anchors. |
| `GET /account-export`, `DELETE /user-account` | Return a caller-owned JSON file with separate app and optional ledger sections. Erasure is idempotent and reports progress across app, secondary ledger if configured, and Auth. | An unavailable configured store makes export fail explicitly. For erasure, use a pending receipt until every required step succeeds. |

Older web routes use `/habits/{habit}/check-ins` for keep/undo and `/habits/check-ins` for month reset. The reset is a distinct operation from removing a single API check-in. Protocols, self-entered wellness records, legal pages, telemetry and the optional coach proxy retain their existing route contracts. [API routes](../../../routes/api.php) · [Web routes](../../../routes/web.php)

## Implementation stages

### 0. Establish the baseline

- [ ] Map which callers actually use the JSON API, legacy web routes, dashboard bootstrap and native widget. In an authorized staging copy, inventory schema versions, optional ledger configuration, check-in duplicates, case-only ID variants and owners with legacy-only habits. Record aggregate counts without account contents.
- [ ] Create synthetic fixtures for a fresh guest, a deliberate empty list, an unmarked legacy blank, a legacy-only definition, an archived habit with history, a one-row accepted pair, reciprocal pair rows, and an account with past redemptions. Exercise both a fresh database and an upgrade from the existing migration chain.
- [ ] Record baseline results for `php artisan test`, `npm run test:sync` and `npm run build`. Capture one browser and one widget trace with synthetic data. Identify legacy-only clients that need a definition adapter and confirm which older Android release will be exercised.

**Acceptance check**

Each core surface has a fixture, a named source of truth and a recorded baseline result. Resolve conflicting historical point values before altering any uniqueness key. Start with `routes/api.php`, `routes/web.php`, `src/Application/Services/Ledger/SpaLedgerGuard.php` and `tests/Feature/LedgerGuardsTest.php`.

### 1. Restore identity, the saved list and guest work

- [ ] Exercise browser sign-in, native refresh, cold start, sign-out and account switch through `resources/js/Pages/Main.vue`, `resources/js/lib/browserSession.js` and the existing session controller. Only attach a pending write to a token for the same subject. Make account changes clear cached private views and widget credentials before drawing the next account.
- [ ] Add `revision`, `time_zone` and `last_guest_import_id` via an additive migration in `src/Application/Infrastructure/Persistence/Migrations/`. Initialize existing rows to revision 1. A new client uses null to create and the observed integer to update. Put the checks and increment in the same transaction. Preserve `expected_updated_at` for older clients. Issue a strictly newer, round-trippable timestamp token on each accepted write, including two writes in one second. Compare at the precision emitted to those clients so a stale token cannot match via the current seconds-only fallback.
- [ ] Update `resources/js/lib/savedHabitList.js` and `HabitLedgerApiController` to preserve order, explicit empty state, schedule aliases and personal notes. A zone-only save must preserve the list's saved marker. On 409 load the authoritative state and tell the person their stale edit was dropped. Preserve the local draft for inspection when practical.
- [ ] Persist one import UUID with the guest data and the intended signed-in subject before the first POST. Under the settings transaction, check that receipt first, then eligibility, then insert missing days and the settings document together. Reuse existing stored points. A database error rolls the entire import back. Distinguish duplicate keys from other failures. Retry an already-attempted import with its receipt even if the initial settings read now shows a saved list. Clear guest data only on confirmed import for that subject.

**Acceptance check**

A clean install restores a deliberate empty list. Two devices editing the same revision produce one success and one 409. A lost import response followed by retry gives one set of kept days, clears only the acknowledged guest data, and leaves the account's old points intact. Extend `SavedHabitListTest`, `FollowUpGatesTest`, `savedHabitList.test.js` and `nativeSession.test.js`. Use `BrowserSessionAndContentPolicyTest` for the existing browser/native session boundary.

### 2. Make every check-in entry point agree

- [ ] Put date normalization, owned definition lookup and the keep/undo operation behind `src/Application/Services/Ledger/SpaCheckInLedger.php`. Adapt `HabitLedgerApiController`, `HabitCheckInController` and `HabitCheckInDeleteController` to call that operation. Keep valid legacy year/month/day and timestamp input shapes. Use the date in the supplied offset for a timestamp, and take a date-only value literally. Reject impossible dates and disagreement between supplied fields.
- [ ] Add `check_in_mutations` as specified in the data model. Use one transaction for receipt lookup, membership and price resolution, row write and receipt insertion. Serialize competing balance-changing transactions per subject using the existing PostgreSQL transaction-lock pattern, with a consistent lock order. Coordinate settings edits that change eligibility or price through the same owner serialization or a locked settings row. Keep legacy writes compatible when the operation ID is absent.
- [ ] Reuse the stored definition ID for new rows. Before choosing a historical row, handle existing case variants within the same owner/date. If the inventory finds ambiguous rows or conflicting point amounts, report them for reconciliation. Preserve the receipt through undo and month reset. Read back the stored row for the response.
- [ ] For the legacy path, resolve a verified owner-scoped legacy definition through an adapter when the account has no migrated list. A deliberately saved empty list suppresses fallbacks. Keep successful replay and undo of pre-existing rows. Change the older feature test that explicitly expects a new, unknown habit to earn one point. Roll out strict eligibility once supported callers can furnish a saved definition.

**Acceptance check**

The website and widget racing on the same habit/date create one row. Replaying a keep after its later undo leaves the row absent. Editing the price mid-retry preserves the original credit. February 30, mismatched date parts, wrong owners and unknown new IDs produce no credit. Verify both route families in `OfflineSyncReliabilityTest` and `ApiSecurityAndAccountDeletionTest`, plus a two-connection disposable PostgreSQL test for the lock.

### 3. Finish offline delivery on the web and Android

- [ ] In `resources/js/lib/syncEngine.js` and `syncQueuePolicy.js`, persist the operation ID, intended subject, original local date and desired state before sending. Claim and acknowledge individual records atomically across tabs. Use an IndexedDB transaction for the queue if the existing whole-array local-storage writes cannot preserve concurrent enqueues. Import legacy queue entries once, assigning stable IDs and preserving order. Quarantine unowned records until they can be safely attributed.
- [ ] In `LaravelCheckInClient.kt` and `HabitActionReceiver.kt`, persist the same intent once per tap, serialize native queue updates, and use the date represented by the displayed widget. Refresh a stale widget before accepting a new-day tap. Reconcile against the server's returned state. On a success-only response from an older server, fetch the relevant month's rows before marking points confirmed.
- [ ] Use one outcome table across clients. Success settles the matching intent. A 400 or 422 removes it and reconciles the tick. A 401 pauses for same-owner reauthentication. A 403 or operation-key conflict stops delivery and surfaces the issue. Network failures, 429 and 5xx retry with bounded backoff. Retain the current five-attempt cap for transient failures and allow an explicit retry using the original operation ID. Persist a later unsent undo if a keep is in flight.
- [ ] Verify guest isolation, account switch, restart, airplane mode and simultaneous foreground/widget actions. Clear private display data on sign-out. Serve a generic offline shell from `public/sw.js` and keep personalized HTML and account API responses out of shared caches. If an upgrade cannot attribute an old native queue item to its original subject, do not send it.

**Acceptance check**

Queue a keep offline, restart, go online, lose the first response, then reopen both clients. Exactly one kept day and one amount appear. Repeat with an undo, an invalid habit, two browser tabs, and a different signed-in owner. Extend `checkInWrite.test.js` and `syncQueuePolicy.test.js` and exercise the Kotlin path on a device as well as through an APK build.

### 4. Align Today, reminders and Sunday Review

- [ ] Exercise habit creation, editing, order and archive from `resources/js/Pages/Dashboard.vue` through the saved-list adapter. Render Today from saved definitions plus that month's stored ledger rows. Hydration must preserve an intentionally empty account. Confirm Today, Habits, Rewards and Review are reachable with Focus and Insights in Account.
- [ ] Drive `resources/js/lib/habitSchedule.js` and `src/Application/Services/Review/SundayWeekSummary.php` from the same calendar fixtures. Cover daily, weekdays, weekends, custom Sunday as 0 or legacy 7, archived definitions, and missing schedules. Count elapsed scheduled slots Monday through the selected date. Preserve the current handling of historical rows whose definition has disappeared. Include a streak crossing a month boundary.
- [ ] In `useDueNowNotifications.js` and `HabitReminderScheduler.kt`, schedule from the saved local start after permission. Replace obsolete alarms on edit or archive, and refresh on device time-zone or local-day changes. Test an unavailable browser notification API, denied permission and reopening the app after a missed alarm. Tapping a reminder opens the habit without earning points.
- [ ] Save private reflections using the settings version. Use only approved summary fields in share text. Keep self-entered measurements distinct from missing values in Insights and exports. For newly submitted partial wellness records, preserve missing values explicitly if the current writer would turn an omitted measurement into zero. Introduce nullable fields additively and retain stored historical values.

**Acceptance check**

For a Mon/Wed/Fri habit kept Monday and Friday, a Friday review reports two completed slots and one miss. Archiving it removes it from the denominator while its earned points remain. Denying reminders leaves the checklist usable. Verify the existing `SundayWeekSummaryTest`, `sundayReview.test.js`, `FollowUpGatesTest` and `NoFabricatedClinicalExportTest`, plus a real local reminder after a schedule edit.

### 5. Make reward purchases safe to retry

- [ ] Add nullable `request_id` to `user_reward_redemptions` with a unique owner/request index for non-null IDs. Generate the ID when the person confirms a purchase in `resources/js/Components/Rewards/RewardShop.vue`. Persist the unconfirmed request across a lost response. Require a fresh confirmation and ID for another intentional purchase.
- [ ] Extend `src/Application/Http/Controllers/Api/AccountProductController.php`. Inside the owner transaction, check for a previous receipt before looking up the current catalog item. If the ID matches the same reward, return the current wallet and original purchase. Otherwise validate owner and price, recompute available points, and commit a price snapshot. Preserve behavior for unkeyed requests from older clients.
- [ ] Exercise catalog deletion and repricing, simultaneous purchases near the balance limit, and later check-in undo. A person can still undo a check-in after spending. Show the actual earned and spent totals, with spendable balance floored at zero. Do not reverse an already completed redemption.

**Acceptance check**

With 20 points and a 10-point reward, three replays of one intent leave one receipt and 10 points. Two separately confirmed intents can spend all 20. A lost response followed by catalog deletion still resolves to the original receipt. Extend `HouseholdSundayRewardTest` and exercise overlapping PostgreSQL transactions, including a concurrent undo.

### 6. Enforce the partner-sharing promise

- [ ] Retain pending, accepted/connected and revoked states in `partner_connections`. Lock the invitation before accepting. Bind both subjects and any reciprocal row in the same transaction. A second distinct accepter gets a conflict. Support a valid one-row legacy pairing in either direction.
- [ ] In the partner API and household controller, authorize each read and return the partner's current status using their saved zone, falling back to UTC. Use an existence query against the partner's check-ins on that date. Resolve old date parameters to the current status. The response may include routing metadata needed for the confirmed connection. The activity projection contains only date and binary status.
- [ ] Update `resources/js/lib/partnerPairing.js` and `resources/js/Components/Household/HouseholdDayCard.vue` to tolerate null partner day type and empty shared anchors. Retain the caller's own selections. Invalidate cached partner activity on revoke, account switch and offline restore. Never synthesize status from a local partner preset.

**Acceptance check**

On opposite sides of midnight, both participants see status for the intended subject's day. Pending and revoked invites cannot read it. A past-date query cannot enumerate earlier statuses. Check both household and metrics responses for leaked names, times, points or reflections, including legacy pairs. Replace the old shared-field assertions in `HouseholdSundayRewardTest` and retain the consent cases in `ApiSecurityAndAccountDeletionTest`.

### 7. Complete account export and erasure

- [ ] Build a per-store ownership manifest from `HabitLedgerApiController::exportOwnedRows`, the deletion helpers and the Stage 0 inventory. Include account settings, check-ins, personal review, protocols, saved observations, reward items, redemptions and owned household records. Cover owned legacy domain rows where present. Present a pairing as the caller's relationship state without exporting someone else's account. Keep optional ledger data in its own section. Exclude internal retry digests and secrets.
- [ ] Add `account_erasure_requests` and an idempotent worker under the existing Laravel queue. Fence the verified subject before deleting data. Serialize that fence with account writes, including in-flight work. Commit app erasure and its step marker together. Retry the configured secondary erasure and Auth deletion independently, treating an already-completed step as success. A missing required credential leaves the job pending and visible to operations.
- [ ] Return a completed result for a finished synchronous deletion or 202 with a receipt for outstanding work. Show the result to the requesting device, then clear its session, reminders, queues and private caches. If the app offers a post-sign-out status poll, bind it to a random unguessable receipt token and expose status only. On other devices, an erased or fenced account gets a terminal result and clears stale state when it next connects.
- [ ] Strip the encrypted subject from the completed job. Set the fence expiry using the verified issuer's maximum accepted token lifetime plus clock skew, measured from confirmed identity removal. Reject tokens without a verifiable expiry on protected mutation paths before relying on this cleanup rule. Align operational retention and backup expiry with the actual deployment policy during release review.

**Acceptance check**

Export with the optional ledger enabled includes both stores and only the caller's data. Simulate failure after each deletion step, resume safely, and verify that another person's records survive. An old widget replay cannot recreate the erased account. Check `ApiSecurityAndAccountDeletionTest` and extend it with a durable partial-deletion case.

### 8. Roll out and verify

- [ ] Rehearse on a disposable PostgreSQL database populated with the Stage 0 fixtures. Restore a backup to a second isolated target. Compare owner counts, logical check-in counts, stored point totals, spent totals and deliberate empty lists before and after migration. Investigate differences per owner in the controlled test environment. Add an owner/date index for status or review only if the representative query plan shows it helps.
- [ ] Ship additive schema first, then backward-compatible server contracts, then web and Android clients. Enable the stricter legacy eligibility rule after supported callers are compatible. Suppress excess partner data at the server as soon as the compatibility shape is available. Preserve that boundary during rollback.
- [ ] Run the verification matrix below. Separate CI verification from deployment in the existing workflows so a failed check prevents release. Record a known-good server revision, asset build and APK. The present script deploys in place, so rehearse a previous compatible release and account for asset-cache versions and API compatibility.
- [ ] Monitor check-in accepts/rejections by client, transient queue backlog and oldest age, settings conflicts, import and purchase replays, partner denials and incomplete erasures. Use counts, timings, response classes and correlation IDs. Exclude names, invite codes, free text, token values and wellness observations. Capture a baseline before rollout and compare the same client versions after rollout.

**Acceptance check**

A previous supported APK and the new web client can share one account against the new server. During rollback, keep a server version that still recognizes issued operation and purchase IDs. Pause expansion on any duplicate charge, cross-account disclosure, historical point mismatch or erasure resurrection. Roll clients back to an API-compatible build. Keep additive columns and receipts so rollback preserves writes made after deployment. If a data invariant fails, reconcile the affected records against the verified backup before resuming writes to that path.

## Verification matrix

| Layer | Future verification | Release evidence |
| --- | --- | --- |
| PHP application | Run `php artisan test` in the testing environment. Use the named feature and unit suites for the relevant stage. | Existing contracts and the new failure cases pass. The default test configuration uses SQLite. |
| PostgreSQL | Run each concurrency case through two independent database connections against disposable PostgreSQL with the same indexes and locking behavior as deployment. Synchronize transaction starts and inspect final rows and totals. | Two keeps create one credit. Duplicate purchases debit once. Distinct simultaneous spends respect the balance. Erasure wins over stale writes. |
| Read performance | Measure Today, partner status, reward balance and Sunday Review on the same staging hardware before and after the release. Use empty, one-month and multi-year synthetic accounts. Inspect query plans and compare p95 latency and rows read per request. | The month and date filters use owner-scoped access paths. If Review grows with total history, fetch the selected week's slots separately and page backward for the streak until the first gap. Recheck exact parity with the existing summary fixtures. |
| Web and PWA | Run `npm run test:sync`, `npm run build`, and exercise clean profile, installed PWA, service-worker update, two tabs, offline restart and sign-out. | The next session restores the same list. Private pages never reappear for another account. Test keyboard navigation, visible focus, announced sync state and touch targets on the daily path. |
| Android | Build the bundled web assets with `npm run cap:sync`, then run `.\gradlew.bat assembleDebug` from `android` on Windows. Test the previous supported APK and candidate on a physical device. | Widget tap, account switch, rotated session, midnight rollover, denied reminder permission and reconnect match the website. |
| Deployment and recovery | On staging, verify the public shell, unauthenticated export rejection, a database-backed read/write using a synthetic account, worker execution and backup restoration. | A healthy HTTP response alone is insufficient evidence of a usable ledger. Restore and replay the golden journey before advancing. |

## Next milestone

Prioritize durable check-in operation receipts. Today a delayed retry of a successful keep can recreate a completion after a newer undo if the habit still exists. Rehearse keep, lost response, undo on a second device and retry of the original keep. The ledger must stay empty and the balance must reflect the undo. Stages 2 and 3 describe the server receipt and client queue changes.
