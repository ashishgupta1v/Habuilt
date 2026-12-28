import assert from 'node:assert/strict';
import test from 'node:test';

import {
  availableAnchorHabits,
  clearStackReferences,
  eligibleFollowUpChildren,
  orderHabitsWithStacks,
  resolveStackAnchorMeta,
  wouldCreateStackCycle,
} from '../../resources/js/lib/habitStacking.js';
import { habitDefinition } from '../../resources/js/lib/savedHabitList.js';
import { groupRemainingHabits } from '../../resources/js/lib/todaySummary.js';

test('stack cycle detection and available anchor filtering prevent self-links and loops', () => {
  const habits = [
    { id: 'a', name: 'Wake up' },
    { id: 'b', name: 'Hydrate', afterHabitId: 'a' },
    { id: 'c', name: 'Stretch', afterHabitId: 'b' },
    { id: 'arch', name: 'Old habit', archived: true },
  ];
  assert.equal(wouldCreateStackCycle(habits, 'a', 'a'), true);
  assert.equal(wouldCreateStackCycle(habits, 'a', 'b'), true);
  assert.equal(wouldCreateStackCycle(habits, 'a', 'c'), true);
  assert.equal(wouldCreateStackCycle(habits, 'c', 'a'), false);

  const optionsForA = availableAnchorHabits(habits, 'a').map((h) => h.id);
  assert.deepEqual(optionsForA, []);

  const optionsForD = availableAnchorHabits([...habits, { id: 'd', name: 'Walk' }], 'd').map((h) => h.id);
  assert.deepEqual(optionsForD, ['a', 'b', 'c']);
});

test('clearStackReferences removes afterHabitId and followUpDelayMinutes for deleted/archived parents', () => {
  const habits = [
    { id: 'coffee', name: 'Coffee' },
    { id: 'water', name: 'Water', afterHabitId: 'coffee', followUpDelayMinutes: 5 },
    { id: 'read', name: 'Read', afterHabitId: 'water' },
  ];
  const cleaned = clearStackReferences(habits, 'coffee');
  assert.equal(Object.hasOwn(cleaned[1], 'afterHabitId'), false);
  assert.equal(Object.hasOwn(cleaned[1], 'followUpDelayMinutes'), false);
  assert.equal(cleaned[2].afterHabitId, 'water');
});

test('savedHabitList preserves afterHabitId and followUpDelayMinutes in habitDefinition', () => {
  const def = habitDefinition({
    id: 'water',
    name: 'Drink water',
    points: 1,
    afterHabitId: 'coffee',
    followUpDelayMinutes: 5,
  });
  assert.equal(def.afterHabitId, 'coffee');
  assert.equal(def.followUpDelayMinutes, 5);
});

test('orderHabitsWithStacks groups branching children right after parent and caps indent at 1 level', () => {
  const rows = [
    { habit: { id: 'c', name: 'Stretch', afterHabitId: 'b' } },
    { habit: { id: 'walk', name: 'Walk' } },
    { habit: { id: 'a', name: 'Coffee' } },
    { habit: { id: 'b', name: 'Hydrate', afterHabitId: 'a' } },
    { habit: { id: 'b2', name: 'Vitamins', afterHabitId: 'a' } },
  ];
  const ordered = orderHabitsWithStacks(rows);
  assert.deepEqual(ordered.map((r) => [r.habit.id, r.stackDepth]), [
    ['walk', 0],
    ['a', 0],
    ['b', 1],
    ['c', 1], // capped at 1 level even for 3-step chain
    ['b2', 1],
  ]);
});

test('groupRemainingHabits lets Anytime stacked children join their open parent phase', () => {
  const sections = groupRemainingHabits({
    nextHabitId: 'other',
    remaining: [
      { habit: { id: 'other', name: 'Top', startTime: '06:00' }, status: 'open' },
      { habit: { id: 'coffee', name: 'Coffee', startTime: '07:00' }, status: 'open' },
      { habit: { id: 'vitamins', name: 'Vitamins', afterHabitId: 'coffee' }, status: 'open' },
      { habit: { id: 'journal', name: 'Journal', startTime: '21:00' }, status: 'open' },
      { habit: { id: 'tea', name: 'Herbal tea', afterHabitId: 'coffee', startTime: '20:30' }, status: 'open' },
    ],
  });
  const morning = sections.find((s) => s.id === 'morning');
  const evening = sections.find((s) => s.id === 'evening');
  assert.deepEqual(morning.rows.map((r) => [r.habit.id, r.stackDepth]), [
    ['coffee', 0],
    ['vitamins', 1],
  ]);
  assert.deepEqual(evening.rows.map((r) => [r.habit.id, r.stackDepth]), [
    ['tea', 0], // cross-phase timed child stays in Evening, sorted chronologically (20:30 < 21:00)
    ['journal', 0],
  ]);
});

test('resolveStackAnchorMeta and eligibleFollowUpChildren respect soft anchors, pauses, skips, and kept status', () => {
  const habits = [
    { id: 'coffee', name: '07:00 Morning coffee', pausedUntil: '2026-12-30' },
    { id: 'water', name: '07:15 Water', afterHabitId: 'coffee' },
    { id: 'vitamins', name: '07:05 Vitamins', afterHabitId: 'coffee', followUpDelayMinutes: 0 },
    { id: 'paused_child', name: '07:02 Paused', afterHabitId: 'coffee', pausedUntil: '2026-12-30' },
    { id: 'skipped_child', name: '07:03 Skipped', afterHabitId: 'coffee', skippedDates: ['2026-12-27'] },
    { id: 'kept_child', name: '07:01 Kept', afterHabitId: 'coffee' },
  ];
  const map = new Map(habits.map((h) => [h.id, h]));
  const meta = resolveStackAnchorMeta(habits[1], map, {
    dateKey: '2026-12-27',
    isParentKept: () => false,
    isParentDue: () => false,
  });
  assert.deepEqual(meta, { parentId: 'coffee', parentName: 'Morning coffee', contextLabel: 'paused' });

  const eligible = eligibleFollowUpChildren({
    habits,
    parentHabitId: 'coffee',
    dateKey: '2026-12-27',
    isDue: () => true,
    isKept: (h) => h.id === 'kept_child',
  });
  assert.deepEqual(eligible.map((h) => h.id), ['vitamins', 'water']);
});
