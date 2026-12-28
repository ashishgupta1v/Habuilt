import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildPrivateReviewInsight,
  detectDriftTip,
  detectReentryHabits,
} from '../../resources/js/lib/reviewAssistant.js';

test('buildPrivateReviewInsight ranks missed count and two-week drop and recommends trim_or_floor for quant habits', () => {
  const habits = [
    { id: 'read', name: 'Read 20 pages', trackingMode: 'count', targetValue: 20, scheduleType: 'daily', isTimed: true, startTime: '21:00' },
    { id: 'walk', name: 'Walk outside', trackingMode: 'binary', scheduleType: 'daily', isTimed: true, startTime: '07:00' },
  ];
  const insight = buildPrivateReviewInsight({
    completedSlots: 4,
    scheduledCompletedSlots: 4,
    openSlots: 1,
    missedSlots: 4,
    unknownScheduleDays: 0,
    habits,
    weekHabits: [
      { id: 'walk', name: 'Walk outside', kept: 2, missed: 2 },
      { id: 'read', name: 'Read 20 pages', kept: 2, missed: 2 },
    ],
    lastWeek: { completed_slots: 6, scheduled_completed_slots: 6, open_slots: 0, missed_slots: 2 },
    habitComparisons: {
      walk: { kept: 2, missed: 2, scheduleKnown: true },
      read: { kept: 4, missed: 0, scheduleKnown: true },
    },
  });

  assert.equal(insight.kind, 'suggest');
  assert.match(insight.headline, /^4 of 9 scheduled check-ins kept so far/);
  assert.match(insight.headline, /vs last week\)\.$/);
  assert.equal(insight.recommendation.habitId, 'read');
  assert.equal(insight.recommendation.preset, 'trim_or_floor');
  assert.match(insight.recommendation.reason, /Missed 2 times this week/);
  assert.match(insight.recommendation.reason, /down from 4 of 4 last week/);
});

test('buildPrivateReviewInsight covers weekly_frequency, shift_time, and pause_week presets', () => {
  const weeklyFreq = buildPrivateReviewInsight({
    scheduledCompletedSlots: 1,
    missedSlots: 3,
    habits: [{ id: 'stretch', name: 'Stretch', scheduleType: 'daily', isTimed: false }],
    weekHabits: [{ id: 'stretch', name: 'Stretch', kept: 1, missed: 3 }],
  });
  assert.equal(weeklyFreq.recommendation.preset, 'weekly_frequency');

  const shiftTime = buildPrivateReviewInsight({
    scheduledCompletedSlots: 2,
    missedSlots: 2,
    habits: [{ id: 'run', name: 'Morning run', scheduleType: 'custom', customDays: [1, 3, 5], isTimed: true, startTime: '06:00' }],
    weekHabits: [{ id: 'run', name: 'Morning run', kept: 2, missed: 2 }],
  });
  assert.equal(shiftTime.recommendation.preset, 'shift_time');

  const pauseWeek = buildPrivateReviewInsight({
    scheduledCompletedSlots: 0,
    missedSlots: 3,
    habits: [{ id: 'journal', name: 'Evening journal', scheduleType: 'daily', isTimed: true, startTime: '22:00' }],
    weekHabits: [{ id: 'journal', name: 'Evening journal', kept: 0, missed: 3 }],
    habitComparisons: {
      journal: { kept: 0, missed: 4, scheduleKnown: true },
    },
  });
  assert.equal(pauseWeek.recommendation.preset, 'pause_week');
});

test('buildPrivateReviewInsight returns steady card when kept >= 3 and missed === 0, empty otherwise, and ignores reflection notes', () => {
  const steady = buildPrivateReviewInsight({
    completedSlots: 4,
    scheduledCompletedSlots: 4,
    openSlots: 1,
    missedSlots: 0,
    habits: [{ id: 'walk', name: 'Walk', scheduleType: 'daily' }],
    weekHabits: [{ id: 'walk', name: 'Walk', kept: 4, missed: 0 }],
    // Private notes passed accidentally must never be read or reflected.
    reflections: { wins: 'SECRET_NOTE_ALPHA', misses: 'SECRET_NOTE_BETA', nextWeekFocus: 'SECRET_NOTE_GAMMA' },
  });
  assert.equal(steady.kind, 'steady');
  assert.equal(steady.recommendation, null);
  assert.match(steady.summary, /Nothing needs changing this week/);
  assert.doesNotMatch(JSON.stringify(steady), /SECRET_NOTE_/);

  const empty = buildPrivateReviewInsight({
    completedSlots: 1,
    scheduledCompletedSlots: 1,
    openSlots: 1,
    missedSlots: 0,
    habits: [{ id: 'walk', name: 'Walk', scheduleType: 'daily' }],
    weekHabits: [{ id: 'walk', name: 'Walk', kept: 1, missed: 0 }],
  });
  assert.equal(empty.kind, 'empty');
  assert.equal(empty.recommendation, null);
});

test('buildPrivateReviewInsight hides week-over-week delta when schedule history is unknown', () => {
  const insight = buildPrivateReviewInsight({
    scheduledCompletedSlots: 2,
    missedSlots: 2,
    unknownScheduleDays: 1,
    habits: [{ id: 'walk', name: 'Walk', scheduleType: 'daily' }],
    weekHabits: [{ id: 'walk', name: 'Walk', kept: 2, missed: 2 }],
    lastWeek: { completed_slots: 4, scheduled_completed_slots: 4, open_slots: 0, missed_slots: 0 },
  });
  assert.doesNotMatch(insight.headline, /vs last week/);
});

test('SundayReview wires Private review assistant with privacy note and calm tokens', () => {
  const src = [
    'SundayReview.vue',
    'ReviewHeroCard.vue',
    'ReviewExperimentCard.vue',
    'ReviewNotesCard.vue',
  ].map((file) => fs.readFileSync(`resources/js/Components/Review/${file}`, 'utf8')).join('\n');
  assert.match(src, /buildPrivateReviewInsight/);
  assert.match(src, /Private review assistant/);
  assert.match(src, /Use suggestion/);
  assert.match(src, /Dismiss for this week/);
  assert.match(src, /Based on check-in totals only\. Your private notes are never read\./);
  const insightCall = src.match(/buildPrivateReviewInsight\(\{[\s\S]*?\}\)/);
  assert.ok(insightCall, 'expected buildPrivateReviewInsight({...}) call');
  assert.doesNotMatch(insightCall[0], /reflections|weeklyReview|currentSeason/i);
  assert.match(src, /Current season/);
  assert.match(src, /Quiet week \/ Bare minimum/);
  assert.match(src, /Raise slightly/);
  assert.match(src, /Monthly alignment &amp; balance check/);
  assert.match(src, /Step 1/);
  assert.match(src, /Step 2/);
  assert.match(src, /Step 3/);
  assert.doesNotMatch(src, /#(?:fff|ffffff)\b/i);
  assert.doesNotMatch(src, /transition\s*:\s*(?:all|width)\b/i);
});

test('detectDriftTip flags 4+ recent habits under 50% kept rate and stays quiet otherwise', () => {
  const habits = [
    { id: 'h1', name: 'A', startsOn: '2026-12-20' },
    { id: 'h2', name: 'B', startsOn: '2026-12-21' },
    { id: 'h3', name: 'C', startsOn: '2026-12-22' },
    { id: 'h4', name: 'D', startsOn: '2026-12-23' },
  ];
  const flagged = detectDriftTip({
    habits,
    weekHabits: [{ kept: 1, missed: 5 }],
    today: '2026-12-27',
  });
  assert.equal(flagged?.kind, 'drift');
  assert.equal(detectDriftTip({ habits, weekHabits: [{ kept: 4, missed: 2 }], today: '2026-12-27' }), null);
});

test('detectReentryHabits finds 14+ quiet habits while skipping paused or skipped ones', () => {
  const items = detectReentryHabits({
    habits: [
      { id: 'quiet', name: 'Stretch', startsOn: '2026-11-01' },
      { id: 'paused', name: 'Swim', startsOn: '2026-11-01', pausedUntil: '2026-12-30' },
      { id: 'skipped', name: 'Yoga', startsOn: '2026-11-01', skippedDates: ['2026-12-27'] },
      { id: 'recent', name: 'Walk', startsOn: '2026-11-01' },
    ],
    checkIns: [
      { habit_id: 'quiet', completed_on: '2026-12-10', completion_tier: 'full' },
      { habit_id: 'recent', completed_on: '2026-12-25', completion_tier: 'full' },
    ],
    today: '2026-12-27',
  });
  assert.deepEqual(items.map((x) => x.id), ['quiet']);
  assert.equal(items[0].quietDays, 17);
});
