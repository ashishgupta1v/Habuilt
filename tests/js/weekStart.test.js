import test from 'node:test';
import assert from 'node:assert/strict';
import { habitWeeklyProgress, isHabitDueOnDate, weekDateKeysForDate } from '../../resources/js/lib/habitSchedule.js';
import { summarizeSundayReview, summarizeWeekByHabit } from '../../resources/js/lib/sundayReview.js';

test('weekDateKeysForDate splits Monday-first vs Sunday-first boundaries accurately', () => {
  // Sunday 2026-12-06
  assert.deepEqual(weekDateKeysForDate('2026-12-06', 'mon'), [
    '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06',
  ]);
  assert.deepEqual(weekDateKeysForDate('2026-12-06', 'sun'), [
    '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12',
  ]);
  // Monday 2026-12-07 stays inside Sun Dec 6..Sat Dec 12 when weekStart is 'sun'
  assert.equal(weekDateKeysForDate('2026-12-07', 'sun')[0], '2026-12-06');
  assert.equal(weekDateKeysForDate('2026-12-07', 'mon')[0], '2026-12-07');
});

test('weekly quotas and Sunday Review respect Mon vs Sun week boundaries', () => {
  const gym = { id: 'gym', name: 'Gym', scheduleType: 'weekly', weeklyTarget: 2 };
  const done = new Set(['2026-12-06', '2026-12-07']);

  // On Monday 2026-12-07:
  // - mon-first: only Mon counts (1/2, still due on Tue Dec 8)
  // - sun-first: Sun Dec 6 + Mon Dec 7 both count (2/2, met -> rest on Tue Dec 8!)
  assert.equal(habitWeeklyProgress(gym, '2026-12-08', done, 'mon').keptThisWeek, 1);
  assert.equal(isHabitDueOnDate(gym, '2026-12-08', done, 'mon'), true);

  assert.equal(habitWeeklyProgress(gym, '2026-12-08', done, 'sun').keptThisWeek, 2);
  assert.equal(habitWeeklyProgress(gym, '2026-12-08', done, 'sun').quotaMet, true);
  assert.equal(isHabitDueOnDate(gym, '2026-12-08', done, 'sun'), false);

  const checkIns = [
    { habit_id: 'gym', completed_on: '2026-12-06' },
    { habit_id: 'gym', completed_on: '2026-12-07' },
  ];
  const history = [{ from: '2026-11-30', habits: [gym] }];
  const monSummary = summarizeSundayReview({ checkIns, habits: [gym], today: '2026-12-08', history, weekStart: 'mon' });
  const sunSummary = summarizeSundayReview({ checkIns, habits: [gym], today: '2026-12-08', history, weekStart: 'sun' });

  assert.equal(monSummary.week_start, '2026-12-07');
  assert.equal(monSummary.weekly_goals[0].kept, 1);
  assert.equal(sunSummary.week_start, '2026-12-06');
  assert.equal(sunSummary.weekly_goals[0].kept, 2);

  const monByHabit = summarizeWeekByHabit({ checkIns, habits: [gym], today: '2026-12-08', history, weekStart: 'mon' });
  const sunByHabit = summarizeWeekByHabit({ checkIns, habits: [gym], today: '2026-12-08', history, weekStart: 'sun' });
  assert.equal(monByHabit[0].kept, 1);
  assert.equal(sunByHabit[0].kept, 2);
});
