import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');

const SHELL_MODALS = [
  'AppInstallModal.vue',
  'CalendarSyncModal.vue',
  'DataBackupModal.vue',
  'HabitFormModal.vue',
  'ProtocolSettingsModal.vue',
  'ProtocolWizardModal.vue',
  'RoutineShareModal.vue',
  'ShareScorecardModal.vue',
  'SpotlightCommandModal.vue',
  'UniversalPartnerPairModal.vue',
];

test('All 10 dialog modals mount inside CalmModalShell with clean tokens and reduced motion', () => {
  for (const name of SHELL_MODALS) {
    const src = read(`resources/js/Components/Modals/${name}`);
    assert.match(src, /<CalmModalShell/, `${name} missing CalmModalShell`);
    assert.doesNotMatch(src, /transition:\s*(?:all|width|height)\b/i, `${name} uses banned transition`);
    assert.doesNotMatch(src, /·/, `${name} contains middle dot`);
    if (name === 'ProtocolSettingsModal.vue') {
      assert.match(read('resources/js/Components/Settings/settingsPanels.css'), /prefers-reduced-motion:\s*reduce/);
    } else {
      assert.match(src, /prefers-reduced-motion:\s*reduce/, `${name} missing reduced-motion block`);
    }
    if (!['HabitFormModal.vue', 'ProtocolSettingsModal.vue'].includes(name)) {
      assert.doesNotMatch(src, /\b(useDialogFocus|initialFocus|keepTabInside|dialogRef|closeBtnRef)\b/, `${name} has stale focus-trap ref`);
    }
  }
});

test('SpotlightCommandModal scrubs legacy warrior/tactical labels and imports Zap', () => {
  const src = read('resources/js/Components/Modals/SpotlightCommandModal.vue');
  assert.doesNotMatch(src, /Tactical Audio Briefing|Victory Confetti Cannon|Dynamic Protocol Builder/i);
  assert.match(src, /\bZap,\s*[\r\n]+\}\s*from\s*'lucide-vue-next'/);
});

test('Deferred polish items are applied cleanly', () => {
  const focus = read('resources/js/Components/Focus/DeepWorkStation.vue');
  assert.match(focus, /color-mix\(in srgb, var\(--ink-on-inverted\) 46%, transparent\)/);
  const review = read('resources/js/Components/Review/SundayReview.vue');
  assert.match(review, /placeholder="e\.g\. Shoes by the door"/);
});
