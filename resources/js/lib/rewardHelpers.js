/**
 * Pure helpers for Phase 5D-1 (Reward refinements).
 * Zero dependencies so both RewardShop.vue and Node unit tests share one source of truth.
 */

export const CALM_DEFAULT_REWARDS = Object.freeze([
  { id: 'rew-coffee-outside', item: 'Coffee or tea outside', cost: 4, kind: 'rest' },
  { id: 'rew-unhurried-reading', item: '30 min unhurried reading', cost: 5, kind: 'active' },
  { id: 'rew-favorite-meal', item: 'Favorite meal or takeout', cost: 12, kind: 'rest' },
  { id: 'rew-movie-night', item: 'Movie or night out', cost: 20, kind: 'rest' },
  { id: 'rew-weekend-day-out', item: 'Relaxed weekend day out', cost: 60, kind: 'active' },
]);

export const STARTER_REWARD_CHIPS = Object.freeze(CALM_DEFAULT_REWARDS.slice(0, 4));

export const ACTIVE_REWARD_CHIPS = Object.freeze([
  { id: 'rew-active-reading', item: '30 min uninterrupted reading', cost: 5, kind: 'active' },
  { id: 'rew-active-recipe', item: 'Cook a new recipe', cost: 8, kind: 'active' },
  { id: 'rew-active-walk', item: 'Solo walk, no podcasts', cost: 4, kind: 'active' },
]);

export function normalizeRewardKind(raw) {
  const clean = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return clean === 'rest' || clean === 'active' ? clean : null;
}

export function normalizeRewardItem(reward, fallbackId = '') {
  return {
    id: String(reward?.id || fallbackId || ''),
    item: String(reward?.item ?? reward?.name ?? '').trim(),
    cost: Math.max(1, Number(reward?.cost ?? reward?.cost_points) || 1),
    is_favorite: Boolean(reward?.is_favorite),
    kind: normalizeRewardKind(reward?.kind),
  };
}

/**
 * Count claimed rest vs. active rewards for a YYYY-MM month using current catalog tags.
 */
export function countMonthlyRewardKinds(redemptions = [], rewards = [], monthKey = '') {
  const kindById = new Map();
  for (const item of Array.isArray(rewards) ? rewards : []) {
    if (!item?.id) continue;
    const kind = normalizeRewardKind(item.kind);
    if (kind) kindById.set(String(item.id), kind);
  }
  const targetMonth = /^\d{4}-\d{2}$/.test(String(monthKey || ''))
    ? String(monthKey)
    : `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  let rest = 0;
  let active = 0;
  for (const entry of Array.isArray(redemptions) ? redemptions : []) {
    if (!entry) continue;
    const rawTime = String(entry.claimed_at || entry.redeemed_at || '').trim();
    if (!rawTime.startsWith(targetMonth)) continue;
    const kind = normalizeRewardKind(entry.kind) || kindById.get(String(entry.reward_id || ''));
    if (kind === 'rest') rest += 1;
    else if (kind === 'active') active += 1;
  }
  return { rest, active, total: rest + active, monthKey: targetMonth };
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
