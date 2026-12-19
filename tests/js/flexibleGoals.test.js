import test from 'node:test';
import assert from 'node:assert/strict';
import {
  habitWeeklyProgress,
  isHabitDueOnDate,
  isHabitScheduledOnDate,
  weekDateKeysForDate,
} from '../../resources/js/lib/habitSchedule.js';
import { readHabitSchedule } from '../../resources/js/lib/habitEditing.js';
import { summarizeSundayReview, summarizeWeekByHabit } from '../../resources/js/lib/sundayReview.js';
import { buildCalendarBlocks, habitRrule } from '../../resources/js/lib/calendarExport.js';

test('startsOn and endsOn bound habit activity cleanly alongside pause and skip', () => {
  const habit = {
    id: 'run',
    scheduleType: 'all',
    startsOn: '2026-12-10',
    endsOn: '2026-12-20',
    skippedDates: ['2026-12-12'],
  };
  assert.equal(isHabitScheduledOnDate(habit, new Date(2026, 11, 9)), false);
  assert.equal(isHabitScheduledOnDate(habit, new Date(2026, 11, 10)), true);
  assert.equal(isHabitScheduledOnDate(habit, new Date(2026, 11, 12)), false);
  assert.equal(isHabitScheduledOnDate(habit, new Date(2026, 11, 20)), true);
  assert.equal(isHabitScheduledOnDate(habit, new Date(2026, 11, 21)), false);
});

test('readHabitSchedule recognizes weekly quotas and ignores date bounds on fixed schedules', () => {
  assert.deepEqual(
    readHabitSchedule({ scheduleType: 'weekly', weeklyTarget: 4 }),
    { type: 'weekly', days: [], weeklyTarget: 4 },
  );
  assert.deepEqual(
    readHabitSchedule({ scheduleType: 'weekdays', startsOn: '2026-12-25', endsOn: '2026-12-31' }),
    { type: 'weekdays', days: [1, 2, 3, 4, 5] },
  );
});

test('weekly quota counts across month boundaries, stays visible on completion day, and pauses rest of week', () => {
  const gym = { id: 'gym', name: 'Gym', scheduleType: 'weekly', weeklyTarget: 3 };
  // Mon 2026-11-30 .. Sun 2026-12-06
  assert.deepEqual(weekDateKeysForDate('2026-12-02'), [
    '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06',
  ]);
  const kept = new Set(['2026-11-30', '2026-12-02', '2026-12-04']);
  const progressFri = habitWeeklyProgress(gym, '2026-12-04', kept);
  assert.equal(progressFri.keptThisWeek, 3);
  assert.equal(progressFri.quotaMet, true);
  assert.equal(isHabitDueOnDate(gym, new Date(2026, 11, 4), kept), true); // kept today
  assert.equal(isHabitDueOnDate(gym, new Date(2026, 11, 5), kept), false); // Sat rest
  assert.equal(isHabitDueOnDate(gym, new Date(2026, 11, 6), kept), false); // Sun rest
  assert.equal(isHabitDueOnDate(gym, new Date(2026, 11, 7), kept), true); // next Mon resets
});

test('Sunday review handles mid-week open quota, unrecoverable shortfall, skipped day cap, and bonus check-ins', () => {
  const gym = { id: 'gym', name: 'Gym', scheduleType: 'weekly', weeklyTarget: 3 };
  // Mid-week Wednesday: 1/3 kept, 4 active days left (Wed..Sun) -> 2 open, 0 missed
  const wed = summarizeSundayReview({
    today: '2026-12-09',
    habits: [gym],
    history: [{ from: '2026-12-07', habits: [gym] }],
    checkIns: [{ habit_id: 'gym', completed_on: '2026-12-07' }],
  });
  assert.equal(wed.completed_slots, 1);
  assert.equal(wed.open_slots, 2);
  assert.equal(wed.missed_slots, 0);
  assert.equal(wed.weekly_goals[0].effective_target, 3);

  // Saturday with 0 kept: only Sat+Sun (2 days) remain -> 2 open, 1 missed
  const sat = summarizeSundayReview({
    today: '2026-12-12',
    habits: [gym],
    history: [{ from: '2026-12-07', habits: [gym] }],
    checkIns: [],
  });
  assert.equal(sat.open_slots, 2);
  assert.equal(sat.missed_slots, 1);

  // Skipped 5 days leaving only 2 active days in week -> effective target capped at 2
  const capped = { ...gym, skippedDates: ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'] };
  const capReview = summarizeSundayReview({
    today: '2026-12-13',
    habits: [capped],
    history: [{ from: '2026-12-07', habits: [capped] }],
    checkIns: [{ habit_id: 'gym', completed_on: '2026-12-12' }, { habit_id: 'gym', completed_on: '2026-12-13' }],
  });
  assert.equal(capReview.weekly_goals[0].effective_target, 2);
  assert.equal(capReview.weekly_goals[0].met, true);
  assert.equal(capReview.missed_slots, 0);

  // Bonus 4th check-in on 3x/week
  const byHabit = summarizeWeekByHabit({
    today: '2026-12-13',
    habits: [gym],
    history: [{ from: '2026-12-07', habits: [gym] }],
    checkIns: [
      { habit_id: 'gym', completed_on: '2026-12-07' },
      { habit_id: 'gym', completed_on: '2026-12-09' },
      { habit_id: 'gym', completed_on: '2026-12-11' },
      { habit_id: 'gym', completed_on: '2026-12-13' },
    ],
  });
  assert.equal(byHabit[0].kept, 4);
  assert.equal(byHabit[0].scheduled, 3);
  assert.equal(byHabit[0].missed, 0);
  assert.equal(byHabit[0].isWeeklyQuota, true);
});

test('calendarExport applies startsOn/endsOn UNTIL and excludes flexible weekly quota habits', () => {
  const rrule = habitRrule({ scheduleType: 'weekdays', endsOn: '2026-12-31' });
  assert.equal(rrule, 'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;UNTIL=20261231T235959Z');
  assert.equal(habitRrule({ scheduleType: 'weekly', weeklyTarget: 3 }), '');

  const blocks = buildCalendarBlocks({
    todayKey: '2026-12-07',
    habits: [
      { id: 'bounded', name: 'Stretch', startTime: '07:00', endTime: '07:20', scheduleType: 'all', startsOn: '2026-12-15', endsOn: '2026-12-31' },
      { id: 'ended', name: 'Old Sprint', startTime: '08:00', endTime: '08:30', scheduleType: 'all', endsOn: '2026-12-06' },
      { id: 'flex', name: 'Gym', startTime: '18:00', endTime: '19:00', scheduleType: 'weekly', weeklyTarget: 3 },
    ],
  });
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].id, 'bounded');
  assert.equal(blocks[0].startDateKey, '2026-12-15');
  assert.equal(blocks[0].endsOn, '2026-12-31');
  assert.equal(blocks[0].rrule, 'RRULE:FREQ=DAILY;UNTIL=20261231T235959Z');
});
