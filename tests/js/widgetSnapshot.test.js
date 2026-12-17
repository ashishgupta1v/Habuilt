import test from 'node:test';
import assert from 'node:assert/strict';
import { widgetConfirmedDays, mergeGuestWidgetDays } from '../../resources/js/lib/widgetSnapshot.js';

test('signed-in widget snapshot contains confirmed check-ins from the matching month only', () => {
  const habit = { id: 'walk', completed_days: [1, 2, 3] };
  const rows = [
    { habit_id: 'walk', month_key: '2026-11', day: 1 },
    { habit_id: 'WALK', month_key: '2026-12', day: 2 },
    { habit_id: 'walk', month_key: '2026-12', day: 3, pending: true },
    { habit_id: 'read', month_key: '2026-12', day: 4 },
  ];
  assert.deepEqual(widgetConfirmedDays(habit, '2026-12', rows), [2]);
  assert.deepEqual(widgetConfirmedDays(habit, '2026-12', []), []);
});

test('guest widget data is merged only for the same owner and month', () => {
  const habits = [{ id: 'walk', completed_days: [2] }];
  const snapshot = { userId: 'guest', snapshotDate: '2026-12-07', habitsJson: JSON.stringify([{ id: 'walk', completed_days: [2, 7] }]) };
  assert.equal(mergeGuestWidgetDays(habits, snapshot, 'other-owner', '2026-12'), false);
  assert.equal(mergeGuestWidgetDays(habits, snapshot, 'guest', '2026-11'), false);
  assert.equal(mergeGuestWidgetDays(habits, snapshot, 'guest', '2026-12'), true);
  assert.deepEqual(habits[0].completed_days, [2, 7]);
});
