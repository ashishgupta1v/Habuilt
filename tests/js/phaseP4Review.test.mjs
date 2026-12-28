import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const reviewFiles = [
  'SundayReview.vue',
  'ReviewHeroCard.vue',
  'ReviewExperimentCard.vue',
  'ReviewNotesCard.vue',
];

const read = (file) => readFileSync(new URL(`../../resources/js/Components/Review/${file}`, import.meta.url), 'utf8');

test('ReviewHeroCard renders inverted Wallet Hero with tabular mono count and hides % on Day 1', () => {
  const hero = read('ReviewHeroCard.vue');
  assert.match(hero, /background:\s*var\(--surface-inverted\)/);
  assert.match(hero, /color:\s*var\(--ink-on-inverted\)/);
  assert.match(hero, /var\(--font-mono\)/);
  assert.match(hero, /elapsedDays >= 2/);
  assert.match(hero, /Day 1 in motion/);
  assert.match(hero, /Fresh week/);
  assert.match(hero, /week-summary__days/);
});

test('SundayReview orchestrates hero, sticky step rail, Quiet Week CalmModalShell, and 2-col Step 3', () => {
  const sr = read('SundayReview.vue');
  assert.match(sr, /ReviewHeroCard/);
  assert.match(sr, /ReviewExperimentCard/);
  assert.match(sr, /ReviewNotesCard/);
  assert.match(sr, /CalmModalShell/);
  assert.match(sr, /class="week-rail"/);
  assert.match(sr, /min-width:\s*960px/);
  assert.match(sr, /Quiet week \/ Bare minimum/);

  const heroIdx = sr.indexOf('<ReviewHeroCard');
  const railIdx = sr.indexOf('class="week-rail"');
  const step1Idx = sr.indexOf('id="review-step-1"');
  assert.ok(heroIdx > -1 && railIdx > heroIdx && step1Idx > railIdx, 'Hero sits above step rail and Step 1');
});

test('ReviewExperimentCard fixes dark-mode active badge ink contrast', () => {
  const exp = read('ReviewExperimentCard.vue');
  assert.match(exp, /\.week-exp-active__badge\s*\{[\s\S]*background:\s*var\(--accent-lime\);[\s\S]*color:\s*var\(--accent-ink\);/);
});

test('All 4 Review SFCs obey Hallmark Floor rules (no tracked caps, no middle dots, no raw hex, reduced motion)', () => {
  for (const file of reviewFiles) {
    const src = read(file);
    assert.doesNotMatch(src, /text-transform:\s*uppercase/i, file);
    assert.doesNotMatch(src, /·/, file);
    assert.doesNotMatch(src, /#[0-9a-f]{3,6}\b/i, file);
    assert.doesNotMatch(src, /transition:\s*(?:all|width|height)\b/i, file);
    assert.match(src, /prefers-reduced-motion:\s*reduce/, file);
  }
});
