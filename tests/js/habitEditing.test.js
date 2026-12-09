import test from 'node:test';
import assert from 'node:assert/strict';
import { editDefinitions, rebaseHabitEdits, readHabitSchedule, sameEditDefinitions } from '../../resources/js/lib/habitEditing.js';

test('reads old schedule aliases using the same dates as the checklist', () => {
  assert.deepEqual(readHabitSchedule({ schedule: 'weekends' }), { type: 'weekends', days: [6, 7] });
  assert.deepEqual(readHabitSchedule({ scheduleType: 'all', daysOfWeek: [0, 2] }), { type: 'custom', days: [2, 7] });
});

test('edit drafts are independent and exclude ledger data', () => {
  const source = [{ id: 'walk', name: 'Walk', customDays: [2, 7], completed_days: [3] }];
  const draft = editDefinitions(source);
  draft[0].customDays.pop();
  assert.deepEqual(source[0].customDays, [2, 7]);
  assert.equal('completed_days' in draft[0], false);
  assert.equal(sameEditDefinitions(source, [{ ...source[0], completed_days: [5] }]), true);
});

test('reloading an equivalent definition does not cause a save conflict', () => {
  const account = [{ id: 'walk', name: 'Walk', startTime: '08:30', scheduleType: 'weekdays' }];
  const draft = editDefinitions(account);
  assert.equal(sameEditDefinitions(draft, account), true);
  assert.equal(sameEditDefinitions(draft, editDefinitions(draft)), true);
});

test('reviewing a draft against a newer list keeps unrelated account changes', () => {
  const a = { id: 'walk', name: 'Walk', points: 1, schedule: 'weekends' };
  const b = { id: 'read', name: 'Read', points: 3 };
  const c = { id: 'yoga', name: 'Yoga', points: 2 };
  const rebased = rebaseHabitEdits([a, b], [b, { ...a, name: 'Park walk' }], [{ ...a, points: 4 }, b, c]);
  assert.deepEqual(rebased.map(habit => habit.id), ['read', 'walk', 'yoga']);
  assert.deepEqual(rebased[1], { ...a, points: 4, name: 'Park walk' });
});

test('a reviewed replacement preserves habits added on the other device', () => {
  const old = { id: 'old', name: 'Old' };
  const starter = { id: 'starter', name: 'Starter' };
  const added = { id: 'added', name: 'Added elsewhere' };
  assert.deepEqual(rebaseHabitEdits([old], [starter], [old, added]).map(h => h.id), ['added', 'starter']);
});
