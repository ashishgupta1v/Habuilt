import test from 'node:test';
import assert from 'node:assert/strict';
import { applyBackupImport, buildHabitHistoryCsv, parseBackupPreview } from '../../resources/js/lib/dataPortability.js';

test('buildHabitHistoryCsv outputs recorded dates chronologically without inventing unlogged rows', () => {
  const csv = buildHabitHistoryCsv({
    habits: [
      { id: 'water', name: 'Drink "cold" water', points: 1 },
      { id: 'walk', name: 'Walk outside', points: 2 },
    ],
    checkIns: [
      { habit_id: 'walk', completed_on: '2026-12-08' },
      { habit_id: 'water', completed_on: '2026-12-07' },
    ],
  });

  const lines = csv.split('\r\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[0], 'Date,HabitID,HabitName,Points,Status');
  assert.equal(lines[1], '"2026-12-07","water","Drink ""cold"" water","1","kept"');
  assert.equal(lines[2], '"2026-12-08","walk","Walk outside","2","kept"');
});

test('parseBackupPreview parses JSON and CSV exports accurately without mutating existing habits', () => {
  const existing = [
    { id: 'water', name: 'Drink water', points: 1, schedule: 'all' },
  ];

  const jsonPreview = parseBackupPreview(JSON.stringify({
    habits: [
      { id: 'water', name: 'Drink water', points: 1 },
      { id: 'read', name: 'Read 10 pages', points: 2 },
    ],
    weeklyReview: { reflections: { nextWeekFocus: 'Sleep before 10:30pm' } },
  }), existing, 'habuilt.json');

  assert.equal(jsonPreview.format, 'backup-json');
  assert.equal(jsonPreview.totalHabits, 2);
  assert.equal(jsonPreview.newCount, 1);
  assert.equal(jsonPreview.duplicateCount, 1);
  assert.equal(jsonPreview.hasWeeklyReview, true);

  const merged = applyBackupImport({ existingHabits: existing, preview: jsonPreview, mode: 'merge' });
  assert.deepEqual(merged.map((h) => h.id), ['water', 'read']);

  const accountJsonPreview = parseBackupPreview(JSON.stringify({
    user_id: 'u1',
    app: {
      user_settings: {
        custom_habits: JSON.stringify([
          { id: 'h-new', name: 'Stretch daily', points: 2 },
        ]),
      },
      habit_check_ins: [{ habit_id: 'h-new', day: 5, month_key: '2026-12' }],
    },
  }), existing, 'habuilt-data-export.json');

  assert.equal(accountJsonPreview.format, 'account-json');
  assert.equal(accountJsonPreview.newCount, 1);
  assert.equal(accountJsonPreview.checkInCount, 1);

  const csvPreview = parseBackupPreview(
    'Date,HabitID,HabitName,Points,Status\n"2026-12-01","water","Drink water","1","kept"\n"2026-12-02","walk","Walk 10m","2","kept"',
    existing,
    'checkins.csv',
  );
  assert.equal(csvPreview.format, 'csv');
  assert.equal(csvPreview.totalHabits, 2);
  assert.equal(csvPreview.newCount, 1);
  assert.equal(csvPreview.duplicateCount, 1);
  assert.equal(csvPreview.checkInCount, 2);

  assert.throws(() => parseBackupPreview('{"habits":[]}', existing, 'empty.json'), /No valid habit definitions/);
});
