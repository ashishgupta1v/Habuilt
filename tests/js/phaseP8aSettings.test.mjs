import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');

const TAB_FILES = [
  'RemindersTab.vue',
  'SoundTab.vue',
  'AppearanceTab.vue',
  'DailyGoalsTab.vue',
  'ScheduleTab.vue',
  'StartersTab.vue',
  'CategoriesTab.vue',
  'AccountTab.vue',
];

test('ProtocolSettingsModal is decomposed into 8 Settings tab SFCs inside CalmModalShell', () => {
  const modal = read('resources/js/Components/Modals/ProtocolSettingsModal.vue');
  const lines = modal.splitlines ? modal.splitlines() : modal.split(/\r?\n/);
  assert.ok(lines.length < 2000, `Expected <2000 lines, got ${lines.length}`);
  assert.match(modal, /<CalmModalShell/);
  assert.match(modal, /aria-label="Settings"/);
  assert.match(modal, /flush-body/);
  assert.match(modal, /SETTINGS_CTX_KEY/);
  assert.doesNotMatch(modal, /@keydown\.stop/);
  for (const tab of TAB_FILES) {
    assert.match(modal, new RegExp(tab.replace('.vue', '')));
    const src = read(`resources/js/Components/Settings/${tab}`);
    assert.match(src, /inject\(SETTINGS_CTX_KEY\)/, tab);
    assert.doesNotMatch(src, /·/, `${tab} contains middle dot`);
    assert.doesNotMatch(src, /#[0-9a-f]{3,6}\b/i, `${tab} contains raw hex`);
  }
});

test('settingsPanels.css uses clean 3-tier tokens without raw hex or transition: all', () => {
  const css = read('resources/js/Components/Settings/settingsPanels.css');
  assert.doesNotMatch(css, /#[0-9a-f]{3,6}\b/i);
  assert.doesNotMatch(css, /transition:\s*(?:all|width|height)\b/i);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /safe-area-inset-top/);
  assert.match(css, /--surface-1/);
  assert.match(css, /--hairline/);
  assert.match(css, /\.pset-shell,\s*\.pset-footer-wrap\s*\{/);
  assert.match(css, /\.pset-nav-btn--active\s*\{[\s\S]*?color:\s*var\(--accent-ink\)/);
  assert.match(css, /\.pset-pill-tab--active\s*\{[\s\S]*?color:\s*var\(--accent-ink\)/);
  assert.match(css, /\.pset-choice-btn\.is-selected[\s\S]*?color:\s*var\(--accent-ink\)/);
});
