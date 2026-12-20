import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatHabitTargetSummary,
  formatRowProgressText,
  habitFloorPoints,
  habitStepValue,
  isKeptCheckInRow,
  isQuantitativeHabit,
  normalizeTrackingMode,
  resolveFloorCheckIn,
  resolveFullCheckIn,
  resolveSteppedCheckIn,
} from '../../resources/js/lib/habitTracking.js';
import { overlayCheckIns } from '../../resources/js/lib/savedHabitList.js';
import { summarizeSundayReview } from '../../resources/js/lib/sundayReview.js';
import { widgetConfirmedDays } from '../../resources/js/lib/widgetSnapshot.js';
import { buildHabitHistoryCsv, parseBackupPreview } from '../../resources/js/lib/dataPortability.js';

test('habitTracking normalizes modes, defaults, stepping, floor, and full progression', () => {
  assert.equal(normalizeTrackingMode({ trackingMode: 'count', targetValue: 0 }), 'binary');
  assert.equal(normalizeTrackingMode({ trackingMode: 'count', targetValue: 2000 }), 'count');
  assert.equal(isQuantitativeHabit({ trackingMode: 'duration', targetValue: 20 }), true);

  const water = {
    id: 'water',
    name: 'Hydrate',
    points: 4,
    trackingMode: 'count',
    targetValue: 2000,
    unit: 'ml',
    stepValue: 500,
    floorValue: 1000,
    floorLabel: 'Two glasses',
  };
  assert.equal(formatHabitTargetSummary(water), '2000 ml');
  assert.equal(habitStepValue(water), 500);
  assert.equal(habitFloorPoints(water), 2);

  // 0 -> 500 (partial, 0 pts)
  const step1 = resolveSteppedCheckIn(water, null);
  assert.deepEqual(step1, { progressValue: 500, completionTier: 'partial', points: 0 });
  // 500 -> 1000 (floor, 2 pts)
  const step2 = resolveSteppedCheckIn(water, { progress_value: 500, completion_tier: 'partial' });
  assert.deepEqual(step2, { progressValue: 1000, completionTier: 'floor', points: 2 });
  assert.equal(formatRowProgressText(water, { progress_value: 1000, completion_tier: 'floor' }), 'Floor · 1000 / 2000 ml');
  // 1500 -> 2000 (full, 4 pts)
  const step4 = resolveSteppedCheckIn(water, { progress_value: 1500, completion_tier: 'floor' });
  assert.deepEqual(step4, { progressValue: 2000, completionTier: 'full', points: 4 });

  // Binary + floor habit
  const stretch = { id: 'stretch', name: 'Stretch', points: 3, floorLabel: '2 min neck roll', floorPoints: 1 };
  assert.deepEqual(resolveFloorCheckIn(stretch), { progressValue: null, completionTier: 'floor', points: 1 });
  assert.deepEqual(resolveFullCheckIn(stretch), { progressValue: null, completionTier: 'full', points: 3 });
  assert.equal(formatRowProgressText(stretch, { completion_tier: 'floor' }), 'Floor · 2 min neck roll');
});

test('partial rows stay excluded from overlayCheckIns, Sunday Review, and Android widget snapshots', () => {
  const habits = [{ id: 'water', name: 'Hydrate', points: 4, trackingMode: 'count', targetValue: 2000, unit: 'ml' }];
  const rows = [
    { habit_id: 'water', month_key: '2026-12', day: 7, completed_on: '2026-12-07', points: 0, progress_value: 500, completion_tier: 'partial' },
    { habit_id: 'water', month_key: '2026-12', day: 8, completed_on: '2026-12-08', points: 2, progress_value: 1000, completion_tier: 'floor' },
  ];

  assert.equal(isKeptCheckInRow(rows[0]), false);
  assert.equal(isKeptCheckInRow(rows[1]), true);

  const overlaid = overlayCheckIns(habits, rows);
  assert.deepEqual(overlaid[0].completed_days, [8]);

  const review = summarizeSundayReview({ checkIns: rows, habits, today: '2026-12-08', history: [{ from: '2026-12-07', habits }] });
  assert.equal(review.completed_slots, 1);

  assert.deepEqual(widgetConfirmedDays(habits[0], '2026-12', rows), [8]);
});

test('CSV export includes quantitative/tier columns and import remains compatible with 5-col and 9-col CSV', () => {
  const habits = [{ id: 'water', name: 'Hydrate', points: 4, trackingMode: 'count', targetValue: 2000, unit: 'ml' }];
  const csv = buildHabitHistoryCsv({
    habits,
    checkIns: [
      { habit_id: 'water', completed_on: '2026-12-07', points: 0, progress_value: 500, target_value: 2000, unit: 'ml', completion_tier: 'partial' },
      { habit_id: 'water', completed_on: '2026-12-08', points: 2, progress_value: 1000, target_value: 2000, unit: 'ml', completion_tier: 'floor' },
    ],
  });
  const lines = csv.split('\r\n');
  assert.equal(lines[0], 'Date,HabitID,HabitName,Points,Status,Progress,Target,Unit,Tier');
  assert.equal(lines[1], '"2026-12-07","water","Hydrate","0","partial","500","2000","ml","partial"');
  assert.equal(lines[2], '"2026-12-08","water","Hydrate","2","kept","1000","2000","ml","floor"');

  // 9-column round-trip import
  const imported9 = parseBackupPreview(csv, [], 'export.csv');
  assert.equal(imported9.format, 'csv');
  assert.equal(imported9.habits[0].trackingMode, 'count');
  assert.equal(imported9.habits[0].targetValue, 2000);
  assert.equal(imported9.habits[0].unit, 'ml');

  // Legacy 5-column import stays valid
  const imported5 = parseBackupPreview('Date,HabitID,HabitName,Points,Status\n"2026-12-01","walk","Walk","1","kept"', [], 'legacy.csv');
  assert.equal(imported5.format, 'csv');
  assert.equal(imported5.totalHabits, 1);
});
