import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeSundayReview, summarizeWeekByHabit } from '../../resources/js/lib/sundayReview.js';

test('sunday summary counts real check-ins and leaves future days out', () => {
  const summary = summarizeSundayReview({
    today: '2026-11-04',
    habitIds: ['a', 'b'],
    history: [{ from: '2026-11-02', habits: ['a', 'b'] }],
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

  const history = [{ from: '2026-12-07', habits }];
  const tuesday = summarizeSundayReview({ today: '2026-12-08', habits, checkIns, history });
  assert.equal(tuesday.open_slots, 3);
  assert.equal(tuesday.missed_slots, 2);
});

test('archive and schedule edits apply to future dates and preserve earlier kept and missed slots', () => {
  const summary = summarizeSundayReview({
    today: '2026-11-07',
    history: [
      { from: '2026-11-02', habits: [{ id: 'weekday', schedule: 'weekdays' }, { id: 'paused', schedule: 'weekdays' }] },
      { from: '2026-11-04', habits: [{ id: 'weekday', schedule: 'weekends' }] },
    ],
    habits: [
      { id: 'weekday', name: 'Desk', schedule: 'weekends' },
      { id: 'paused', name: 'Old stretch', schedule: 'weekdays', archived: true },
    ],
    checkIns: [
      { habit_id: 'weekday', completed_on: '2026-11-07' },
      { habit_id: 'paused', completed_on: '2026-11-02' },
    ],
  });
  assert.equal(summary.missed_slots, 3);
  assert.equal(summary.open_slots, 0);
  assert.equal(summary.completed_slots, 2);
  assert.equal(summary.scheduled_completed_slots, 2);
  assert.equal(summary.days[2].scheduled, 0);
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
  assert.equal(summary.unknown_schedule_days, 2);
  assert.equal(summary.days[1].scheduleKnown, false);
  assert.equal(summary.days[1].completed, 1);
  assert.equal(summary.streak, 1);
  assert.equal(summary.days.length, 7);
});

test('sunday summary builds seven Mon-Sun day buckets with future flags', () => {
  const habits = [
    { id: 'a', name: 'Walk', schedule: 'daily' },
    { id: 'b', name: 'Read', schedule: 'weekdays' },
  ];
  const summary = summarizeSundayReview({
    today: '2026-11-04',
    habits,
    history: [{ from: '2026-11-02', habits }],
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
    scheduledCompleted: 2,
    scheduleKnown: true,
    isToday: false,
    isFuture: false,
  });
  assert.deepEqual(summary.days[2], {
    date: '2026-11-04',
    label: 'Wed',
    day: 4,
    scheduled: 2,
    completed: 1,
    scheduledCompleted: 1,
    scheduleKnown: true,
    isToday: true,
    isFuture: false,
  });
  assert.deepEqual(summary.days[5], {
    date: '2026-11-07',
    label: 'Sat',
    day: 7,
    scheduled: 1,
    completed: 0,
    scheduledCompleted: 0,
    scheduleKnown: true,
    isToday: false,
    isFuture: true,
  });
});

test('pausedUntil and skippedDates suppress scheduled slots until auto-resume without rewriting earlier days', () => {
  const history = [
    { from: '2026-11-02', habits: [{ id: 'walk', schedule: 'all' }] },
    { from: '2026-11-04', habits: [{ id: 'walk', schedule: 'all', pausedUntil: '2026-11-06', skippedDates: ['2026-11-03'] }] },
  ];
  const habits = [{ id: 'walk', name: 'Walk', schedule: 'all', pausedUntil: '2026-11-06', skippedDates: ['2026-11-03'] }];
  const checkIns = [{ habit_id: 'walk', completed_on: '2026-11-02' }];

  const friday = summarizeSundayReview({ today: '2026-11-06', habits, history, checkIns });
  assert.equal(friday.days[0].scheduled, 1);
  assert.equal(friday.days[1].scheduled, 1);
  assert.equal(friday.days[2].scheduled, 0);
  assert.equal(friday.days[3].scheduled, 0);
  assert.equal(friday.days[4].scheduled, 1);
  assert.equal(friday.missed_slots, 1);
  assert.equal(friday.open_slots, 1);

  const byHabit = summarizeWeekByHabit({ today: '2026-11-06', habits, history, checkIns });
  assert.deepEqual(byHabit.map(({ id, kept, scheduled, missed, openToday }) => ({ id, kept, scheduled, missed, openToday })), [
    { id: 'walk', kept: 1, scheduled: 3, missed: 1, openToday: 1 },
  ]);
});

test('week by habit ranks known missed slots ahead of habits that are simply open today', () => {
  const habits = [{ id: 'daily', name: 'Daily' }, { id: 'new', name: 'New habit' }];
  const history = [{ from: '2026-11-02', habits: [habits[0]] }];
  const byHabit = summarizeWeekByHabit({ today: '2026-11-03', habits, history });
  assert.deepEqual(byHabit.map(({ id, missed, openToday, ratio }) => ({ id, missed, openToday, ratio })), [
    { id: 'daily', missed: 1, openToday: 1, ratio: 0 },
    { id: 'new', missed: 0, openToday: 1, ratio: 1 },
  ]);
});
