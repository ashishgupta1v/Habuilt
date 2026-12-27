import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import {
  buildPaceChartGeometry,
  buildRawConsistencyStrip,
  expectedPaceFraction,
  filterActiveMilestones,
  isFocusStalled,
} from '../../resources/js/lib/focusPace.js';

test('expectedPaceFraction softens first 3 weeks when rampUp is enabled', () => {
  const linear = expectedPaceFraction(14, 70, false);
  const ramped = expectedPaceFraction(14, 70, true);
  assert.ok(ramped < linear, `Expected ramped (${ramped}) < linear (${linear})`);
  assert.equal(expectedPaceFraction(70, 70, true), 1);
});

test('buildPaceChartGeometry emits SVG paths and accurate ahead/behind/achieved status', () => {
  const goal = {
    kind: 'numeric',
    from_value: 0,
    to_value: 10,
    current_value: 2,
    started_on: '2026-12-01',
    target_date: '2027-01-30',
    ramp_up: false,
  };
  const behind = buildPaceChartGeometry({
    goal,
    readings: [{ recorded_on: '2026-12-01', value: 0 }, { recorded_on: '2026-12-31', value: 2 }],
    today: '2026-12-31',
  });
  assert.equal(behind.status, 'behind');
  assert.match(behind.statusLabel, /behind pace/);
  assert.match(behind.pacePath, /^M/);
  assert.match(behind.actualPath, /^M/);

  const reached = buildPaceChartGeometry({
    goal: { ...goal, current_value: 10 },
    readings: [{ recorded_on: '2026-12-27', value: 10 }],
    today: '2026-12-27',
  });
  assert.equal(reached.status, 'achieved');
});

test('filterActiveMilestones hides completed items and flags overdue dates', () => {
  const active = filterActiveMilestones([
    { id: '1', label: 'Done', due_date: '2026-12-01', done: true },
    { id: '2', label: 'Overdue', due_date: '2026-12-10', done: false },
    { id: '3', label: 'Upcoming', due_date: '2027-01-15', done: false },
  ], '2026-12-27');
  assert.deepEqual(active.map((m) => m.id), ['2', '3']);
  assert.equal(active[0].overdue, true);
  assert.equal(active[1].overdue, false);
});

test('isFocusStalled triggers only when >=80% lead consistency, 21+ days, and flat readings', () => {
  const goal = { status: 'active', kind: 'numeric', from_value: 0, to_value: 100, started_on: '2026-12-01' };
  const flatReadings = [
    { recorded_on: '2026-12-08', value: 10 },
    { recorded_on: '2026-12-26', value: 12 },
  ];
  assert.equal(isFocusStalled({ goal, readings: flatReadings, linkedConsistencyPct: 85, today: '2026-12-27' }), true);
  assert.equal(isFocusStalled({ goal, readings: flatReadings, linkedConsistencyPct: 60, today: '2026-12-27' }), false);
  assert.equal(isFocusStalled({ goal, readings: [{ recorded_on: '2026-12-08', value: 10 }, { recorded_on: '2026-12-26', value: 40 }], linkedConsistencyPct: 90, today: '2026-12-27' }), false);
});

test('buildRawConsistencyStrip emits raw fractions only and FocusGoalCard obeys calm tokens', () => {
  const strip = buildRawConsistencyStrip({
    reviewsDone: 3,
    reviewsPossible: 4,
    tweaksKept: 2,
    tweaksTotal: 3,
    linkedHabitKept: 5,
    linkedHabitScheduled: 6,
    focusLabel: 'On pace',
  });
  assert.equal(strip.length, 4);
  assert.equal(strip[0].value, '3/4');
  assert.doesNotMatch(JSON.stringify(strip), /\bxps\b|0-4/i);

  const vue = fs.readFileSync('resources/js/Components/Focus/FocusGoalCard.vue', 'utf8');
  assert.doesNotMatch(vue, /#(?:fff|ffffff)\b/i);
  assert.doesNotMatch(vue, /transition\s*:\s*(?:all|width)\b/i);
  assert.match(vue, /prefers-reduced-motion:\s*reduce/);
});
