import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeSundayReview } from '../../resources/js/lib/sundayReview.js';

test('sunday summary counts real check-ins and leaves future days out', () => {
  const summary = summarizeSundayReview({
    today: '2026-11-04',
    habitIds: ['a', 'b'],
    checkIns: [
      { habit_id: 'a', completed_on: '2026-11-01' },
      { habit_id: 'a', completed_on: '2026-11-02' },
      { habit_id: 'a', completed_on: '2026-11-03' },
      { habit_id: 'b', completed_on: '2026-11-04' },
    ],
  });

  assert.equal(summary.completed_slots, 3);
  assert.equal(summary.missed_slots, 2);
  assert.equal(summary.open_slots, 1);
  assert.equal(summary.streak, 4);
  assert.equal(summary.title, 'Week of 2-4 Nov');
  assert.equal(summary.share_text, 'Week of 2-4 Nov\nCompleted: 3\nOpen today: 1\nMissed: 2\nStreak: 4 days');
});

test('today stays open until the next local day, for timed and anytime habits', () => {
  const habits = [
    { id: 'water', startTime: '07:30' },
    { id: 'read', startTime: '19:00' },
    { id: 'walk' },
  ];
  const checkIns = [{ habit_id: 'water', completed_on: '2026-12-07' }];

  const monday = summarizeSundayReview({ today: '2026-12-07', habits, checkIns });
  assert.equal(monday.completed_slots, 1);
  assert.equal(monday.open_slots, 2);
  assert.equal(monday.missed_slots, 0);

  const tuesday = summarizeSundayReview({ today: '2026-12-08', habits, checkIns });
  assert.equal(tuesday.open_slots, 3);
  assert.equal(tuesday.missed_slots, 2);
});

test('a miss counts only on a scheduled day and an archived habit leaves the week', () => {
  const summary = summarizeSundayReview({
    today: '2026-11-07',
    habits: [
      { id: 'weekday', name: 'Desk', schedule: 'weekdays' },
      { id: 'paused', name: 'Old stretch', schedule: 'weekdays', archived: true },
    ],
    checkIns: [
      { habit_id: 'weekday', completed_on: '2026-11-07' },
      { habit_id: 'paused', completed_on: '2026-11-02' },
    ],
  });
  assert.equal(summary.missed_slots, 5);
  assert.equal(summary.open_slots, 0);
  assert.equal(summary.completed_slots, 0);
  assert.equal(summary.title, 'Week of 2-7 Nov');
  assert.equal(summary.share_text.includes('Desk'), false);
  assert.equal(summary.share_text.includes('Old stretch'), false);
});

test('without a schedule, missed slots are not invented', () => {
  const summary = summarizeSundayReview({
    today: '2026-11-04',
    habitIds: [],
    checkIns: [
      { habit_id: 'a', completed_on: '2026-11-03' },
      { habit_id: 'a', completed_on: '2026-11-03' },
    ],
  });
  assert.equal(summary.completed_slots, 1);
  assert.equal(summary.missed_slots, 0);
  assert.equal(summary.streak, 1);
  assert.equal(summary.days.length, 7);
});

test('sunday summary builds seven Mon-Sun day buckets with future flags', () => {
  const summary = summarizeSundayReview({
    today: '2026-11-04',
    habits: [
      { id: 'a', name: 'Walk', schedule: 'daily' },
      { id: 'b', name: 'Read', schedule: 'weekdays' },
    ],
    checkIns: [
      { habit_id: 'a', completed_on: '2026-11-02' },
      { habit_id: 'b', completed_on: '2026-11-02' },
      { habit_id: 'a', completed_on: '2026-11-04' },
    ],
  });

  assert.equal(summary.days.length, 7);
  assert.deepEqual(summary.days[0], {
    date: '2026-11-02',
    label: 'Mon',
    day: 2,
    scheduled: 2,
    completed: 2,
    isToday: false,
    isFuture: false,
  });
  assert.deepEqual(summary.days[2], {
    date: '2026-11-04',
    label: 'Wed',
    day: 4,
    scheduled: 2,
    completed: 1,
    isToday: true,
    isFuture: false,
  });
  assert.deepEqual(summary.days[5], {
    date: '2026-11-07',
    label: 'Sat',
    day: 7,
    scheduled: 1,
    completed: 0,
    isToday: false,
    isFuture: true,
  });
});
