import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');

test('RewardShop uses inverted Apple Wallet Pass, GSAP integer tween, and clean tokens', () => {
  const src = read('resources/js/Components/Rewards/RewardShop.vue');
  assert.match(src, /background:\s*var\(--surface-inverted\)/);
  assert.match(src, /color:\s*var\(--ink-on-inverted\)/);
  assert.match(src, /reward-pass__sheen/);
  assert.match(src, /gsap\.to\(tweenProxy/);
  assert.match(src, /duration:\s*0\.35/);
  assert.match(src, /ease:\s*'power2\.out'/);
  assert.match(src, /prefersReducedMotion/);
  assert.match(src, /v-if="!canAffordReward\(reward\)"[\s\S]{0,120}reward-catalog-progress/);
  assert.match(src, /hasRestRewards/);
  assert.match(src, /hasActiveRewards/);
  assert.match(src, /quick-add-starter-set/);
  assert.doesNotMatch(src, /·|#[0-9a-f]{3,6}\b|transition:\s*(?:all|width|height)\b/i);
  assert.match(src, /prefers-reduced-motion:\s*reduce/);
});

test('app.css drops legacy reward-catalog-card gold overrides that conflicted with RewardShop', () => {
  const css = read('resources/css/app.css');
  assert.doesNotMatch(css, /\.reward-redeem-btn--affordable\s*\{[\s\S]*?#C8A456/i);
  assert.doesNotMatch(css, /\.reward-catalog-card--affordable\s*\{[\s\S]*?var\(--accent/);
});
