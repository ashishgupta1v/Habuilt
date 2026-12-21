import assert from 'node:assert/strict';
import test from 'node:test';

import { summarizeSundayReview } from '../../resources/js/lib/sundayReview.js';
import {
  appendExperimentHistory,
  applyExperimentRevert,
  buildExperimentDraft,
  compareWeekCounts,
  detectRevertConflicts,
  pickKeepDoingHabit,
  sanitizeExperimentHistory,
} from '../../resources/js/lib/weeklyExperiment.js';

test('shift_time preserves duration and reverts cleanly including unset fields', () => {
  const habit = { id: 'walk', name: 'Walk', isTimed: true, startTime: '07:00', endTime: '07:45', time: '07:00', timeSlot: 'morning', points: 2, scheduleType: 'daily' };
  const draft = buildExperimentDraft({ habit, preset: 'shift_time', today: '2026-12-09', params: { startTime: '08:00' } });
  assert.equal(draft.nextHabit.startTime, '08:00');
  assert.equal(draft.nextHabit.endTime, '08:45');
  assert.equal(draft.nextHabit.timeSlot, 'morning');
  assert.deepEqual(detectRevertConflicts(draft.nextHabit, draft.experiment).fields, []);

  // Unrelated name edit must survive Revert and not flag a conflict.
  const edited = { ...draft.nextHabit, name: 'Morning walk' };
  assert.deepEqual(detectRevertConflicts(edited, draft.experiment).fields, []);
  const reverted = applyExperimentRevert([edited], draft.experiment);
  assert.equal(reverted.outcome, 'reverted');
  assert.equal(reverted.habits[0].startTime, '07:00');
  assert.equal(reverted.habits[0].endTime, '07:45');
  assert.equal(reverted.habits[0].name, 'Morning walk');
});

test('weekly_frequency snapshots and restores exact prior customDays and removes weeklyTarget', () => {
  const habit = { id: 'run', name: 'Run', schedule: 'custom', scheduleType: 'custom', customDays: [1, 3, 5], days: [1, 3, 5], points: 2 };
  const draft = buildExperimentDraft({ habit, preset: 'weekly_frequency', today: '2026-12-09', params: { weeklyTarget: 2 } });
  assert.equal(draft.nextHabit.scheduleType, 'weekly');
  assert.equal(draft.nextHabit.weeklyTarget, 2);
  assert.equal(Object.hasOwn(draft.nextHabit, 'customDays'), false);

  const reverted = applyExperimentRevert([draft.nextHabit], draft.experiment);
  assert.equal(reverted.habits[0].scheduleType, 'custom');
  assert.deepEqual(reverted.habits[0].customDays, [1, 3, 5]);
  assert.equal(Object.hasOwn(reverted.habits[0], 'weeklyTarget'), false);
});

test('trim_or_floor supports quantitative trim and binary floor version', () => {
  const quant = { id: 'read', name: 'Read', trackingMode: 'duration', targetValue: 40, unit: 'min', points: 2 };
  const trimmed = buildExperimentDraft({ habit: quant, preset: 'trim_or_floor', today: '2026-12-09' });
  assert.equal(trimmed.nextHabit.targetValue, 30);

  const binary = { id: 'stretch', name: 'Stretch', points: 3 };
  const floored = buildExperimentDraft({ habit: binary, preset: 'trim_or_floor', today: '2026-12-09', params: { floorLabel: '2-minute stretch', floorPoints: 1 } });
  assert.equal(floored.nextHabit.floorLabel, '2-minute stretch');
  assert.equal(floored.nextHabit.floorPoints, 1);

  const reverted = applyExperimentRevert([floored.nextHabit], floored.experiment);
  assert.equal(Object.hasOwn(reverted.habits[0], 'floorLabel'), false);
  assert.equal(Object.hasOwn(reverted.habits[0], 'floorPoints'), false);
});

test('pause_week adds 7 skippedDates starting tomorrow, keeps today active, and reverts only added dates', () => {
  const habit = { id: 'gym', name: 'Gym', points: 2, skippedDates: ['2026-12-01'] };
  const draft = buildExperimentDraft({ habit, preset: 'pause_week', today: '2026-12-09' });
  assert.equal(draft.nextHabit.skippedDates.includes('2026-12-09'), false);
  assert.equal(draft.nextHabit.skippedDates.includes('2026-12-10'), true);
  assert.equal(draft.nextHabit.skippedDates.includes('2026-12-16'), true);
  assert.equal(draft.nextHabit.skippedDates.includes('2026-12-17'), false);
  assert.equal(draft.experiment.addedSkippedDates.length, 7);

  // Manual edit removing one added skipped date flags a conflict.
  const modified = { ...draft.nextHabit, skippedDates: draft.nextHabit.skippedDates.filter((d) => d !== '2026-12-12') };
  assert.deepEqual(detectRevertConflicts(modified, draft.experiment).fields, ['skippedDates']);

  const reverted = applyExperimentRevert([draft.nextHabit], draft.experiment);
  assert.deepEqual(reverted.habits[0].skippedDates, ['2026-12-01']);

  const missing = applyExperimentRevert([], draft.experiment);
  assert.equal(missing.outcome, 'deleted');
});

test('history caps at 10 newest entries and pickKeepDoingHabit enforces minimum sample size', () => {
  let history = [];
  for (let i = 1; i <= 12; i += 1) {
    const exp = { id: `e-${i}`, habitId: 'h', habitName: 'Habit', preset: 'pause_week', summary: `Run ${i}`, startedOn: '2026-12-01', weekStartDay: 'mon' };
    history = appendExperimentHistory(history, exp, 'kept', '2026-12-08');
  }
  assert.equal(history.length, 10);
  assert.equal(history[0].id, 'e-12');
  assert.equal(sanitizeExperimentHistory(history).length, 10);

  assert.equal(pickKeepDoingHabit([{ id: 'a', name: 'A', scheduled: 2, kept: 2, missed: 0, ratio: 1 }]), null);
  const winner = pickKeepDoingHabit([
    { id: 'b', name: 'Beta', scheduled: 4, kept: 3, missed: 1, ratio: 0.75 },
    { id: 'w', name: 'Walk', isWeeklyQuota: true, scheduled: 3, kept: 2, missed: 0, ratio: 1 },
    { id: 'r', name: 'Read', scheduled: 4, kept: 4, missed: 0, ratio: 1 },
  ]);
  assert.equal(winner.id, 'r');
});

test('sundayReview mirrors last_week same-elapsed-days across month boundary and guards unknown schedule rates', () => {
  const habits = [{ id: 'walk', name: 'Walk', scheduleType: 'daily', points: 1 }];
  const history = [{ from: '2026-11-23', habits }];
  const checkIns = [
    { habit_id: 'walk', completed_on: '2026-11-23', completion_tier: 'full' }, // Mon last week
    { habit_id: 'walk', completed_on: '2026-11-25', completion_tier: 'full' }, // Wed last week
    { habit_id: 'walk', completed_on: '2026-11-29', completion_tier: 'full' }, // Sun last week (full week = 3)
    { habit_id: 'walk', completed_on: '2026-11-30', completion_tier: 'full' }, // Mon this week
    { habit_id: 'walk', completed_on: '2026-12-01', completion_tier: 'full' }, // Tue this week
    { habit_id: 'walk', completed_on: '2026-12-02', completion_tier: 'partial' }, // partial excluded
  ];
  const summary = summarizeSundayReview({
    today: '2026-12-02', // Wed (elapsed 3 days: Mon Nov 30 - Wed Dec 2)
    habits,
    history,
    currentDate: '2026-12-02',
    checkIns,
    weekStart: 'mon',
  });
  assert.equal(summary.last_week.week_start, '2026-11-23');
  assert.equal(summary.last_week.week_end, '2026-11-25');
  assert.equal(summary.last_week.elapsed_days, 3);
  assert.equal(summary.last_week.completed_slots, 2);
  assert.equal(summary.last_week.full_week_completed_slots, 3);
  assert.deepEqual(summary.habit_comparisons.walk, { kept: 2, scheduled: 3, missed: 1, scheduleKnown: true });

  const cmp = compareWeekCounts(summary, summary.last_week);
  assert.equal(cmp.ratesComparable, true);
  assert.equal(cmp.keptDelta, 0);
  assert.equal(cmp.fullWeekKept, 3);

  const unknownCmp = compareWeekCounts({ ...summary, unknown_schedule_days: 1 }, summary.last_week);
  assert.equal(unknownCmp.ratesComparable, false);
  assert.equal(unknownCmp.rateDelta, null);
});
