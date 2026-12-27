import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  ACTIVE_REWARD_CHIPS,
  CALM_DEFAULT_REWARDS,
  STARTER_REWARD_CHIPS,
  countMonthlyRewardKinds,
  normalizeRewardKind,
  pickHeroTargetReward,
  shouldShowRewardReadyNudge,
  sortRewardsFavoritesFirst,
} from '../../resources/js/lib/rewardHelpers.js';

test('CALM_DEFAULT_REWARDS replaces legacy copy with calm attainable rewards', () => {
  assert.equal(CALM_DEFAULT_REWARDS.length, 5);
  assert.equal(STARTER_REWARD_CHIPS.length, 4);
  for (const reward of CALM_DEFAULT_REWARDS) {
    assert.ok(reward.cost >= 1 && reward.cost <= 100, `Unexpected cost for ${reward.item}: ${reward.cost}`);
    assert.doesNotMatch(reward.item, /cheat meal|social media|under 500|international vacation/i);
  }
});

test('sortRewardsFavoritesFirst pins favorites first then sorts by ascending cost and name', () => {
  const input = [
    { id: 'c', item: 'Cinema', cost: 20, is_favorite: false },
    { id: 'b', item: 'Day trip', cost: 60, is_favorite: true },
    { id: 'a', item: 'Coffee', cost: 4, is_favorite: false },
    { id: 'd', item: 'Book', cost: 10, is_favorite: true },
  ];
  const sorted = sortRewardsFavoritesFirst(input);
  assert.deepEqual(sorted.map((r) => r.id), ['d', 'b', 'a', 'c']);
  assert.equal(input[0].id, 'c', 'must not mutate source array');
});

test('pickHeroTargetReward prefers lowest unaffordable favorite over cheaper non-favorite', () => {
  const list = [
    { id: 'tea', item: 'Tea', cost: 2, is_favorite: true },
    { id: 'meal', item: 'Meal', cost: 8, is_favorite: false },
    { id: 'hike', item: 'Hike', cost: 15, is_favorite: true },
    { id: 'trip', item: 'Trip', cost: 60, is_favorite: true },
  ];
  assert.equal(pickHeroTargetReward(list, 5)?.id, 'hike');
  assert.equal(pickHeroTargetReward(list.filter((r) => r.id !== 'hike' && r.id !== 'trip'), 5)?.id, 'meal');
  assert.equal(pickHeroTargetReward([{ id: 'tea', item: 'Tea', cost: 2, is_favorite: true }], 5), null);
});

test('shouldShowRewardReadyNudge stays quiet on Rewards tab and clears until balance grows', () => {
  assert.equal(shouldShowRewardReadyNudge({ affordableCount: 0, availableWallet: 10, seenBalance: null, isOnRewardsTab: false }), false);
  assert.equal(shouldShowRewardReadyNudge({ affordableCount: 1, availableWallet: 5, seenBalance: null, isOnRewardsTab: true }), false);
  assert.equal(shouldShowRewardReadyNudge({ affordableCount: 1, availableWallet: 5, seenBalance: null, isOnRewardsTab: false }), true);
  assert.equal(shouldShowRewardReadyNudge({ affordableCount: 1, availableWallet: 5, seenBalance: 5, isOnRewardsTab: false }), false);
  assert.equal(shouldShowRewardReadyNudge({ affordableCount: 1, availableWallet: 4, seenBalance: 5, isOnRewardsTab: false }), false);
  assert.equal(shouldShowRewardReadyNudge({ affordableCount: 1, availableWallet: 6, seenBalance: 5, isOnRewardsTab: false }), true);
});

test('RewardShop uses calm tokens, reduced-motion overrides, and accessible controls', () => {
  const source = fs.readFileSync('resources/js/Components/Rewards/RewardShop.vue', 'utf8');
  assert.doesNotMatch(source, /#(?:fff|ffffff)\b/i);
  assert.doesNotMatch(source, /transition\s*:\s*(?:all|width)\b/i);
  assert.match(source, /aria-pressed="Boolean\(reward\.is_favorite\)"/);
  assert.match(source, /aria-live="polite"/);
  assert.match(source, /prefers-reduced-motion:\s*reduce/);
  assert.match(source, /reward-receipt__halo/);
});

test('global stylesheet defines .sr-only so visually hidden labels do not overflow layout', () => {
  const css = fs.readFileSync('resources/css/app.css', 'utf8');
  const match = css.match(/\.sr-only\s*\{([^}]*)\}/);
  assert.ok(match, 'Expected global .sr-only rule in resources/css/app.css');
  assert.match(match[1], /position:\s*absolute/);
  assert.match(match[1], /width:\s*1px/);
  assert.match(match[1], /height:\s*1px/);
  assert.match(match[1], /overflow:\s*hidden/);
  assert.match(match[1], /clip-path:\s*inset\(50%\)/);
});

test('reward kind helpers count monthly rest and active redemptions cleanly', () => {
  assert.equal(ACTIVE_REWARD_CHIPS.length, 3);
  assert.equal(normalizeRewardKind('rest'), 'rest');
  assert.equal(normalizeRewardKind('ACTIVE'), 'active');
  assert.equal(normalizeRewardKind('invalid'), null);
  const counts = countMonthlyRewardKinds(
    [
      { reward_id: 'r1', claimed_at: '2026-12-03T10:00:00Z' },
      { reward_id: 'r2', claimed_at: '2026-12-10T10:00:00Z' },
      { reward_id: 'r1', claimed_at: '2026-12-20T10:00:00Z' },
      { reward_id: 'r1', claimed_at: '2026-11-28T10:00:00Z' }, // prior month ignored
      { reward_id: 'deleted', claimed_at: '2026-12-21T10:00:00Z' }, // untagged ignored
    ],
    [
      { id: 'r1', kind: 'rest' },
      { id: 'r2', kind: 'active' },
    ],
    '2026-12',
  );
  assert.deepEqual(counts, { rest: 2, active: 1, total: 3, monthKey: '2026-12' });
});
