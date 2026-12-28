import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');

test('HabitCard uses calm hairline rows, 6px botanical dot, mono time, and plain metaPillLabel', () => {
  const src = read('resources/js/Components/Checklist/HabitCard.vue');
  assert.match(src, /habit-category-dot/);
  assert.match(src, /var\(--font-mono\)/);
  assert.match(src, /metaPillLabel/);
  assert.match(src, /compactScheduleLabel/);
  assert.doesNotMatch(src, />T\{\{\s*tier\s*\}\}</);
  assert.match(src, /width:\s*44px\s*!important;\s*height:\s*44px\s*!important;/);
});

test('MonthGrid uses calm mineral swatches, mono numerals, and accessible --accent-ink on active cells', () => {
  const src = read('resources/js/Components/Grid/MonthGrid.vue');
  assert.match(src, /var\(--accent-olive\)/);
  assert.match(src, /var\(--font-mono\)/);
  assert.match(src, /\.habit-calendar__day--high\s*\{[\s\S]*color:\s*var\(--accent-ink\)/);
  assert.match(src, /\.habit-calendar__day\[aria-pressed='true'\]\s*\{[\s\S]*color:\s*var\(--accent-ink\)/);
});

test('HabitEditorModal uses calm surface tokens and drops legacy hex colors', () => {
  const src = read('resources/js/Components/Modals/HabitEditorModal.vue');
  assert.match(src, /var\(--surface-1\)/);
  assert.match(src, /var\(--hairline\)/);
  assert.match(src, /var\(--canvas\)/);
  assert.doesNotMatch(src, /#50594b|#e0e4d7|#f6f7ef|Urbanist/i);
});

test('TodayChecklist uses single-axis hairline rows and --accent-ink on selected pills', () => {
  const src = read('resources/js/Components/Checklist/TodayChecklist.vue');
  assert.match(src, /var\(--hairline\)/);
  assert.match(src, /var\(--accent-ink\)/);
  assert.match(src, /var\(--surface-1\)/);
});

test('HabitFormModal migrates into CalmModalShell with 3 accessible tabs and pinned error banner', () => {
  const src = read('resources/js/Components/Modals/HabitFormModal.vue');
  assert.match(src, /CalmModalShell/);
  assert.match(src, /role="tablist"/);
  assert.match(src, /label:\s*'Basics'/);
  assert.match(src, /label:\s*'Schedule'/);
  assert.match(src, /label:\s*'Helpers'/);
  assert.match(src, /FIELD_TAB_MAP/);
  assert.match(src, /initial-focus-selector="#habit-name"/);
  assert.match(src, /form="habit-modal-form"/);
  assert.doesNotMatch(src, /details class="habit-form-options"/);
  assert.doesNotMatch(src, /#(?:fff|ffffff)\b|transition:\s*(?:all|width)\b/i);

  const errIdx = src.indexOf('id="habit-form-error"');
  const tabIdx = src.indexOf('role="tablist"');
  assert.ok(errIdx > -1 && tabIdx > -1 && errIdx < tabIdx, 'Error banner must appear above the tablist');
});

test('tokens.css extends high-contrast border rule to .calm-modal__surface', () => {
  const tokens = read('resources/css/design-system/tokens.css');
  assert.match(tokens, /html\[data-contrast='high'\][\s\S]*\.calm-modal__surface/);
});

test('Dashboard Habits List/Calendar toggle pairs lime active fill with --accent-ink', () => {
  const dash = read('resources/js/Pages/Dashboard.vue');
  assert.match(dash, /\.habits-views \[aria-pressed='true'\]\s*\{[\s\S]*color:\s*var\(--accent-ink\)/);
});
