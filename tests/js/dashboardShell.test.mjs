import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const vue = readFileSync(new URL('../../resources/js/Pages/Dashboard.vue', import.meta.url), 'utf8');
const plan = readFileSync(new URL('../../resources/js/Components/Checklist/TodayPlan.vue', import.meta.url), 'utf8');
const compactBar = readFileSync(new URL('../../resources/js/Components/Navigation/MobileCompactBar.vue', import.meta.url), 'utf8');
const syncEngine = readFileSync(new URL('../../resources/js/lib/syncEngine.js', import.meta.url), 'utf8');
const offlineNotice = vue.split('<!-- Offline State & Background Sync Indicator Pill -->')[1]?.split('<!-- Global Floating Toast')[0] || '';

test('dashboard uses the summary and the four tabs', () => {
  assert.match(vue, /buildTodayChecklist/);
  assert.match(vue, /Today/);
  assert.match(vue, /Habits/);
  assert.match(vue, /Rewards/);
  assert.match(vue, /Review/);
  assert.doesNotMatch(vue, /Vitality|HRV|7h 42m/);
  assert.match(vue, /<TodayPlan\b/);
  assert.match(plan, /<progress\b/);
  assert.match(plan, /Waiting to sync/);
  assert.doesNotMatch(vue, /#0d9488|#00B4A0|#07111D|#090d16/i);
});

test('sync runs automatically without a healthy-state manual sync control', () => {
  assert.doesNotMatch(offlineNotice, /btn-offline-sync-now|Sync Now|lastSyncSuccessAt/);
  assert.doesNotMatch(vue, /const handleManualOfflineSync/);
  assert.doesNotMatch(vue, /Back online\. Saving queued changes\.|Saved\. Nothing is waiting\.|Offline\. Changes stay on this device until you reconnect\./);
  assert.doesNotMatch(compactBar, /Sync Cloud|reload-app/);
  assert.match(vue, /btn-retry-dead-letters/);
  assert.match(offlineNotice, /v-if="deadLetterCount > 0" class="offline-pill__actions"/);
  assert.match(syncEngine, /window\.addEventListener\('online'/);
  assert.match(syncEngine, /SYNC_HEARTBEAT_MS/);
  assert.match(syncEngine, /pending > 0[\s\S]*?this\.flushQueue\(\)/);
});
