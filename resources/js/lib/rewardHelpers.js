/**
 * Pure helpers for Phase 5D-1 (Reward refinements).
 * Zero dependencies so both RewardShop.vue and Node unit tests share one source of truth.
 */

export const CALM_DEFAULT_REWARDS = Object.freeze([
  { id: 'rew-coffee-outside', item: 'Coffee or tea outside', cost: 4 },
  { id: 'rew-unhurried-reading', item: '30 min unhurried reading', cost: 5 },
  { id: 'rew-favorite-meal', item: 'Favorite meal or takeout', cost: 12 },
  { id: 'rew-movie-night', item: 'Movie or night out', cost: 20 },
  { id: 'rew-weekend-day-out', item: 'Relaxed weekend day out', cost: 60 },
]);

export const STARTER_REWARD_CHIPS = Object.freeze(CALM_DEFAULT_REWARDS.slice(0, 4));

export function normalizeRewardItem(reward, fallbackId = '') {
  return {
    id: String(reward?.id || fallbackId || ''),
    item: String(reward?.item ?? reward?.name ?? '').trim(),
    cost: Math.max(1, Number(reward?.cost ?? reward?.cost_points) || 1),
    is_favorite: Boolean(reward?.is_favorite),
  };
}

/**
 * Favorites appear first; within each group sort by ascending cost then name.
 */
export function sortRewardsFavoritesFirst(rewards) {
  const list = Array.isArray(rewards) ? [...rewards] : [];
  return list.sort((a, b) => {
    const favDiff = Number(Boolean(b?.is_favorite)) - Number(Boolean(a?.is_favorite));
    if (favDiff !== 0) return favDiff;
    const costDiff = (Number(a?.cost) || 0) - (Number(b?.cost) || 0);
    if (costDiff !== 0) return costDiff;
    return String(a?.item || '').localeCompare(String(b?.item || ''));
  });
}

/**
 * Hero "Next target" prefers the lowest-cost unaffordable favorite reward;
 * otherwise falls back to the lowest-cost unaffordable reward overall.
 */
export function pickHeroTargetReward(rewards, availableWallet) {
  const wallet = Math.max(0, Number(availableWallet) || 0);
  const unaffordable = (Array.isArray(rewards) ? rewards : [])
    .filter((r) => (Number(r?.cost) || 0) > wallet)
    .sort((a, b) => (Number(a?.cost) || 0) - (Number(b?.cost) || 0));
  if (!unaffordable.length) return null;
  const favTarget = unaffordable.find((r) => Boolean(r?.is_favorite));
  return favTarget || unaffordable[0];
}

/**
 * Quiet dot nudge on the Rewards nav item:
 * - hidden while viewing the Rewards tab
 * - hidden when zero rewards are affordable
 * - clears after visiting Rewards until balance rises strictly above seenBalance
 */
export function shouldShowRewardReadyNudge({
  affordableCount = 0,
  availableWallet = 0,
  seenBalance = null,
  isOnRewardsTab = false,
} = {}) {
  if (isOnRewardsTab) return false;
  if ((Number(affordableCount) || 0) < 1) return false;
  if (seenBalance === null || seenBalance === undefined) return true;
  const wallet = Number(availableWallet) || 0;
  return wallet > Number(seenBalance);
}
