import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildPaceChartGeometry } from '../../resources/js/lib/focusPace.js';

const read = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');

test('focusPace.buildPaceChartGeometry provides gridlines, ramp area, milestone diamonds, and scrubber points', () => {
  const geom = buildPaceChartGeometry({
    goal: {
      kind: 'numeric',
      from_value: 0,
      to_value: 100,
      current_value: 30,
      started_on: '2026-12-01',
      target_date: '2027-01-31',
      ramp_up: true,
      milestones: [{ id: 'm1', label: 'Quarter mark', due_date: '2026-12-20', done: false }],
    },
    readings: [{ recorded_on: '2026-12-15', value: 30 }],
    today: '2026-12-28',
    width: 380,
    height: 152,
    padding: 20,
  });
  assert.equal(geom.gridLines.length, 3);
  assert.ok(geom.rampAreaPath.startsWith('M'));
  assert.equal(geom.actualPoints.length, 2);
  assert.equal(geom.milestonePoints.length, 1);
  assert.equal(geom.milestonePoints[0].overdue, true);
});

test('DeepWorkStation uses inverted Focus Wallet Hero, segmented secondary tool tabs, and clean tokens', () => {
  const src = read('resources/js/Components/Focus/DeepWorkStation.vue');
  assert.match(src, /background:\s*var\(--surface-inverted\)/);
  assert.match(src, /color:\s*var\(--ink-on-inverted\)/);
  assert.doesNotMatch(src, /class="focus-deck\s+calm-tool"/);
  const appCss = read('resources/css/app.css');
  assert.match(appCss, /body \.calm-tool:not\(\.focus-deck\)/);
  assert.match(src, /focus-deck__presets/);
  assert.match(src, /focus-deck__sounds/);
  assert.match(src, /role="tablist"/);
  assert.match(src, /Settle first/);
  assert.match(src, /Bedside note &amp; voice/);
  assert.doesNotMatch(src, /--surface-panel|--focus-border|--focus-tint-strong/);
  assert.doesNotMatch(src, /%230C110D|·|#[0-9a-f]{3,6}\b|transition:\s*(?:all|width|height)\b/i);
  assert.match(src, /prefers-reduced-motion:\s*reduce/);
});

test('FocusGoalCard upgrades SVG pace chart with gsap.quickTo scrubber and clean tokens', () => {
  const src = read('resources/js/Components/Focus/FocusGoalCard.vue');
  assert.match(src, /gsap\.quickTo/);
  assert.match(src, /aria-live="polite"/);
  assert.match(src, /fg-chart__grid/);
  assert.match(src, /fg-chart__ramp/);
  assert.match(src, /fg-chart__milestone/);
  assert.doesNotMatch(src, /·|#[0-9a-f]{3,6}\b|transition:\s*(?:all|width|height)\b/i);
  assert.match(src, /prefers-reduced-motion:\s*reduce/);
});
