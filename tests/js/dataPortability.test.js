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
      { habit_id: 'walk', completed_on: '2026-12-08', points: 2 },
      { habit_id: 'water', completed_on: '2026-12-07', points: 1 },
    ],
  });

  const lines = csv.split('\r\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[0], 'Date,HabitID,HabitName,Points,Status,Progress,Target,Unit,Tier');
  assert.equal(lines[1], '"2026-12-07","water","Drink ""cold"" water","1","kept","","","","full"');
  assert.equal(lines[2], '"2026-12-08","walk","Walk outside","2","kept","","","","full"');
});

test('history exports stored names and points, leaves unknown points blank, and omits pending ticks', () => {
  const habits = [{ id: 'walk', name: 'New name', points: 10, completed_days: [2, 7] }];
  const csv = buildHabitHistoryCsv({ habits, checkIns: [
    { habit_id: 'walk', habit_name: 'Old name', completed_on: '2026-12-07', points: 3 },
    { habit_id: 'removed', habit_name: 'Archived habit', completed_on: '2026-12-08', points: 0 },
    { habit_id: 'walk', completed_on: '2026-12-09' },
    { habit_id: 'walk', completed_on: '2026-12-10', points: 2, pending: true },
  ] });
  assert.match(csv, /"walk","Old name","3"/);
  assert.match(csv, /"removed","Archived habit","0"/);
  assert.match(csv, /"walk","New name",,"kept"/);
  assert.equal(csv.includes('2026-12-10'), false);
  assert.equal(buildHabitHistoryCsv({ habits, checkIns: [], fallbackMonthScope: '2026-12' }).split('\r\n').length, 1);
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

test('CSV import preserves quoted fields and allocates IDs without collisions', () => {
  const existing = [{ id: 'csv-1', name: 'Already saved' }];
  const preview = parseBackupPreview('HabitID,HabitName,Points\r\n,"Walk\nslowly",2\r\n"csv-2","Read",1', existing, 'habits.csv');
  assert.equal(preview.newCount, 2);
  assert.equal(preview.checkInCount, 0);
  assert.equal(preview.habits[0].name, 'Walk\nslowly');
  assert.deepEqual(preview.habits.map(h => h.id), ['csv-3', 'csv-2']);
  assert.throws(() => parseBackupPreview('HabitName,Points\n"Unfinished,2', [], 'habits.csv'), /unfinished quoted field/);
  assert.throws(() => parseBackupPreview('HabitName,Points\nRead', [], 'habits.csv'), /header columns/);
  assert.throws(() => parseBackupPreview('{"habits":[{"id":"A","name":"Walk"},{"id":"a","name":"Read"}]}', []), /duplicate habit IDs/);
});

test('import rejects definitions with names or point values outside habit editor limits', () => {
  const preview = habit => parseBackupPreview(JSON.stringify({ habits: [{ id: 'walk', name: 'Walk', ...habit }] }), [], 'backup.json');
  assert.throws(() => preview({ name: 'X'.repeat(121) }), /names at most 120 characters/);
  assert.throws(() => preview({ id: 'x'.repeat(256) }), /IDs must be at most 255 characters/);
  assert.throws(() => preview({ points: 101 }), /whole numbers from 1 to 100/);
  assert.throws(() => preview({ points: 2.5 }), /whole numbers from 1 to 100/);
  assert.equal(preview({ points: '2' }).habits[0].points, 2);
});
