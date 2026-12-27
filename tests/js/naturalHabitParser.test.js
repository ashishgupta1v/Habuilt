import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseNaturalHabit } from '../../resources/js/lib/naturalHabitParser.js';

test('parseNaturalHabit parses combined sentence with duration, stack match, weekday schedule, and floor', () => {
  const existingHabits = [
    { id: 'h-walk', name: '07:00 Morning walk', category: 'fitness', archived: false },
  ];
  const result = parseNaturalHabit(
    'Stretch for 20 minutes after Morning walk on weekdays, or at least 5 minutes',
    { existingHabits },
  );
  assert.equal(result.matchedAny, true);
  assert.equal(result.draft.name, 'Stretch');
  assert.equal(result.draft.category, 'fitness');
  assert.equal(result.draft.trackingMode, 'duration');
  assert.equal(result.draft.targetValue, 20);
  assert.equal(result.draft.unit, 'min');
  assert.equal(result.draft.scheduleType, 'weekdays');
  assert.deepEqual(result.draft.customDays, [1, 2, 3, 4, 5]);
  assert.equal(result.draft.afterHabitId, 'h-walk');
  assert.equal(result.draft.floorValue, 5);
  assert.equal(result.draft.floorLabel, 'At least 5 min');
  assert.ok(result.chips.some((c) => c.kind === 'target' && c.label === '20 min'));
  assert.ok(result.chips.some((c) => c.kind === 'schedule' && c.label === 'Weekdays'));
  assert.ok(result.chips.some((c) => c.kind === 'stack' && c.label === 'After Morning walk'));
  assert.ok(result.chips.some((c) => c.kind === 'floor' && c.label === 'Floor: 5 min'));
});

test('parseNaturalHabit handles explicit 12h/24h clocks, weekly quotas, custom days, and counts', () => {
  const pages = parseNaturalHabit('Read 10 pages at 9:30 pm Mon/Wed/Fri, min 1 page');
  assert.equal(pages.draft.category, 'rest');
  assert.equal(pages.draft.isTimed, true);
  assert.equal(pages.draft.startTime, '21:30');
  assert.equal(pages.draft.endTime, '22:00');
  assert.equal(pages.draft.timeSlot, 'evening');
  assert.equal(pages.draft.trackingMode, 'count');
  assert.equal(pages.draft.targetValue, 10);
  assert.equal(pages.draft.unit, 'pages');
  assert.equal(pages.draft.scheduleType, 'custom');
  assert.deepEqual(pages.draft.customDays, [1, 3, 5]);
  assert.equal(pages.draft.floorValue, 1);

  const weekly = parseNaturalHabit('Run 3 times a week in the morning');
  assert.equal(weekly.draft.scheduleType, 'weekly');
  assert.equal(weekly.draft.weeklyTarget, 3);
  assert.equal(weekly.draft.startTime, '07:30');
  assert.equal(weekly.draft.category, 'fitness');

  const water = parseNaturalHabit('Drink 3 glasses of water anytime daily');
  assert.equal(water.draft.trackingMode, 'count');
  assert.equal(water.draft.targetValue, 3);
  assert.equal(water.draft.unit, 'glasses');
  assert.equal(water.draft.isTimed, false);
  assert.equal(water.draft.scheduleType, 'all');
  assert.equal(water.draft.category, 'nutrition');

  const cue = parseNaturalHabit('Walk 20 minutes after lunch on weekends');
  assert.equal(cue.draft.afterHabitId, '');
  assert.equal(cue.draft.hint, 'After lunch');
  assert.equal(cue.draft.startTime, '13:30');
  assert.equal(cue.draft.endTime, '13:50');
  assert.equal(cue.draft.scheduleType, 'weekends');
});

test('parseNaturalHabit handles empty input and plain titles cleanly', () => {
  assert.deepEqual(parseNaturalHabit('   '), { draft: null, chips: [], matchedAny: false });
  const plain = parseNaturalHabit('Journal');
  assert.equal(plain.matchedAny, false);
  assert.equal(plain.draft.name, 'Journal');
  assert.equal(plain.draft.category, 'rest');
});

test('HabitFormModal wires Describe a habit only in add mode with calm tokens and Undo fill', () => {
  const src = fs.readFileSync('resources/js/Components/Modals/HabitFormModal.vue', 'utf8');
  assert.match(src, /parseNaturalHabit/);
  assert.match(src, /Describe a habit/);
  assert.match(src, /Fill draft/);
  assert.match(src, /Undo fill/);
  assert.match(src, /@keydown\.enter\.prevent="applyNaturalDraft"/);
  assert.match(src, /aria-live="polite"/);
  assert.doesNotMatch(src, /#(?:fff|ffffff)\b/i);
  assert.doesNotMatch(src, /transition\s*:\s*(?:all|width)\b/i);
});
