import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  PARTNER_NUDGE_PRESET,
  PARTNER_REACTION_PRESETS,
  PARTNER_WEEKLY_CHECK_IN_PRESET,
  REDACTED_HIDDEN_FIELDS,
  formatInviteExpiry,
} from '../../resources/js/lib/partnerRefinements.js';

test('partner presets stay neutral and redacted fields match privacy boundary', () => {
  assert.equal(PARTNER_REACTION_PRESETS.length, 3);
  assert.equal(PARTNER_NUDGE_PRESET.code, 'check_in');
  assert.deepEqual(REDACTED_HIDDEN_FIELDS, [
    'Habit names',
    'Private notes',
    'Points & rewards',
    'Past history',
  ]);
});

test('formatInviteExpiry formats future, today, expired, and missing dates cleanly', () => {
  const now = Date.parse('2026-12-27T10:00:00Z');
  assert.equal(formatInviteExpiry(null, now), '');
  assert.equal(formatInviteExpiry('2026-12-26T09:00:00Z', now), 'Expired');
  assert.equal(formatInviteExpiry('2026-12-27T20:00:00Z', now), 'Expires today');
  assert.equal(formatInviteExpiry('2027-01-03T10:00:00Z', now), 'Expires in 7 days');
  assert.equal(formatInviteExpiry('2026-12-28T11:00:00Z', now), 'Expires in 2 days');
});

test('Partner modals and HouseholdDayCard drop legacy styles, browser confirm(), and Sovereign copy', () => {
  const pairSrc = fs.readFileSync('resources/js/Components/Modals/UniversalPartnerPairModal.vue', 'utf8');
  const syncSrc = fs.readFileSync('resources/js/Components/Modals/PartnerSyncModal.vue', 'utf8');
  const cardSrc = fs.readFileSync('resources/js/Components/Household/HouseholdDayCard.vue', 'utf8');

  assert.doesNotMatch(pairSrc, /\bconfirm\s*\(/);
  assert.doesNotMatch(pairSrc, /Sovereign|text-rose-500|fill-rose-100|icon-emerald/);
  assert.doesNotMatch(pairSrc, /#(?:fff|ffffff)\b/i);
  assert.doesNotMatch(pairSrc, /transition\s*:\s*(?:all|width)\b/i);
  assert.match(pairSrc, /prefers-reduced-motion:\s*reduce/);
  assert.match(pairSrc, /What your partner sees/);

  assert.doesNotMatch(syncSrc, /icon-teal/);

  assert.doesNotMatch(cardSrc, /#(?:fff|ffffff)\b/i);
  assert.doesNotMatch(cardSrc, /transition\s*:\s*(?:all|width)\b/i);
  assert.match(cardSrc, /aria-live="polite"/);
  assert.equal(PARTNER_WEEKLY_CHECK_IN_PRESET.kind, 'weekly');
  assert.equal(PARTNER_WEEKLY_CHECK_IN_PRESET.code, 'weekly_check_in');
  assert.match(cardSrc, /Checked in for the week/);
  assert.match(cardSrc, /Shared hour/);

  const analyticsSrc = fs.readFileSync('resources/js/Components/Analytics/PerformanceAnalytics.vue', 'utf8');
  assert.match(analyticsSrc, /Focus sessions logged/);
  assert.match(analyticsSrc, /Show all/);
});
