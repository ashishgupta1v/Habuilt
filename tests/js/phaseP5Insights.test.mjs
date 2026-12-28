import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');

test('PerformanceAnalytics renders 2-column Bento grid, pure-SVG weekday sparkline, and calm hairline rows', () => {
  const src = read('resources/js/Components/Analytics/PerformanceAnalytics.vue');
  assert.match(src, /class="pa-bento"/);
  assert.match(src, /min-width:\s*900px/);
  assert.match(src, /weekdayBars/);
  assert.match(src, /Rhythm by weekday/);
  assert.match(src, /class="pa-spark__svg"/);
  assert.match(src, /\.pa-streaks__pill--strong\s*\{[\s\S]*color:\s*var\(--accent-ink\)/);
  assert.doesNotMatch(src, /#[0-9a-f]{3,6}\b|transition:\s*(?:all|width|height)\b/i);
  assert.match(src, /prefers-reduced-motion:\s*reduce/);
});

test('Insights disclosure renamed to Audio summary & backups with unified calm flat chrome', () => {
  const dash = read('resources/js/Pages/Dashboard.vue');
  const tools = read('resources/js/Components/Intelligence/InsightsToolsCard.vue');
  const hud = read('resources/js/Components/Intelligence/ZoetiCoachAdherenceHud.vue');

  assert.match(dash, /<summary>Audio summary &amp; backups<\/summary>/);
  assert.doesNotMatch(dash, /Tools and saved observations/);
  assert.match(dash, /#analytics,\s*\n\.dashboard-flow > \.calm-advanced\s*\{[\s\S]*max-width:\s*64rem/);
  assert.match(tools, /aria-label="Audio summary & backups"/);
  assert.match(tools, /\.tools-btn--primary[\s\S]*color:\s*var\(--accent-ink\)/);
  assert.match(hud, /\.consistency-btn--primary\s*\{[\s\S]*color:\s*var\(--accent-ink\)/);
  assert.match(hud, /\.consistency-status-badge--kept\s*\{[\s\S]*color:\s*var\(--accent-ink\)/);

  for (const [label, src] of [['InsightsToolsCard', tools], ['ZoetiCoachAdherenceHud', hud]]) {
    assert.doesNotMatch(src, /#[0-9a-f]{3,6}\b|transition:\s*(?:all|width|height)\b/i, label);
    assert.match(src, /prefers-reduced-motion:\s*reduce/, label);
  }
});
