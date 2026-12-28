<script setup>
import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
import {
  Award,
  Check,
  Edit3,
  Gift,
  Plus,
  RotateCcw,
  Sparkles,
  Star,
  Trash2,
  ArrowUpRight,
  X,
} from 'lucide-vue-next';
import {
  ACTIVE_REWARD_CHIPS,
  STARTER_REWARD_CHIPS,
  countMonthlyRewardKinds,
  normalizeRewardKind,
  pickHeroTargetReward,
  sortRewardsFavoritesFirst,
} from '@/lib/rewardHelpers';

const props = defineProps({
  availableWallet: { type: Number, default: 0 },
  monthlyTotalEarned: { type: Number, default: 0 },
  totalEarned: { type: Number, default: 0 },
  totalSpent: { type: Number, default: 0 },
  rewardsEditing: { type: Boolean, default: false },
  rewardsDraft: { type: Array, default: () => [] },
  rewardsSaving: { type: Boolean, default: false },
  rewardSaveError: { type: String, default: '' },
  activeRewards: { type: Array, default: () => [] },
  rewardLedger: { type: Array, default: () => [] },
  isRedeeming: { type: Boolean, default: false },
  favoriteSavingId: { type: String, default: '' },
  lastClaimedReceipt: { type: Object, default: null },
  canAffordReward: { type: Function, required: true },
});

const emit = defineEmits([
  'start-editing',
  'cancel-editing',
  'save-rewards',
  'restore-default-rewards',
  'add-draft-reward',
  'remove-draft-reward',
  'redeem-reward',
  'toggle-favorite',
  'quick-add-reward',
  'dismiss-receipt',
]);

const filterMode = ref('all');
const lastRedeemedKey = ref('');
const pendingRedeemKey = ref('');
let redeemPulseTimer = null;

const rewardKey = (reward) => String(reward?.id || reward?.item || '');

const nextMilestoneReward = computed(() => (
  pickHeroTargetReward(props.activeRewards, props.availableWallet)
));

const affordableCount = computed(() => (
  (props.activeRewards || []).filter((r) => props.canAffordReward(r)).length
));

const monthlyKindCounts = computed(() => countMonthlyRewardKinds(props.rewardLedger, props.activeRewards));

const toggleDraftKind = (reward, nextKind) => {
  if (!reward) return;
  const current = normalizeRewardKind(reward.kind);
  reward.kind = current === nextKind ? null : nextKind;
};

const displayedRewards = computed(() => {
  const sorted = sortRewardsFavoritesFirst(props.activeRewards || []);
  if (filterMode.value !== 'ready') return sorted;
  return sorted.filter((r) => props.canAffordReward(r));
});

const safeTotalEarned = computed(() => Math.max(0, Number(props.totalEarned) || 0));
const safeTotalSpent = computed(() => Math.max(0, Number(props.totalSpent) || 0));

function rewardTierTone(reward) {
  if (props.canAffordReward(reward)) return 'ready';
  const cost = Number(reward?.cost) || 0;
  if (cost >= 80) return 'milestone';
  if (cost >= 35) return 'medium';
  return 'treat';
}

function rewardIcon(reward) {
  const tone = rewardTierTone(reward);
  if (tone === 'ready') return Gift;
  if (tone === 'milestone') return Award;
  return Sparkles;
}

function rewardClampedValue(reward) {
  const cost = Math.max(1, Number(reward?.cost) || 1);
  return Math.min(cost, Math.max(0, Number(props.availableWallet) || 0));
}

function rewardProgressPct(reward) {
  const cost = Math.max(1, Number(reward?.cost) || 1);
  return Math.round((rewardClampedValue(reward) / cost) * 100);
}

function requestRedeemConfirm(reward) {
  if (props.isRedeeming || !props.canAffordReward(reward)) return;
  pendingRedeemKey.value = rewardKey(reward);
  nextTick(() => {
    document.querySelector(`[data-reward-confirm-btn="${rewardKey(reward)}"]`)?.focus();
  });
}

function cancelRedeemConfirm(key = '') {
  const target = key || pendingRedeemKey.value;
  pendingRedeemKey.value = '';
  if (target) {
    nextTick(() => {
      document.querySelector(`[data-reward-redeem-btn="${target}"]`)?.focus();
    });
  }
}

function confirmRedeem(reward) {
  if (props.isRedeeming || !props.canAffordReward(reward)) return;
  const key = rewardKey(reward);
  pendingRedeemKey.value = '';
  lastRedeemedKey.value = key;
  if (redeemPulseTimer) clearTimeout(redeemPulseTimer);
  redeemPulseTimer = setTimeout(() => {
    lastRedeemedKey.value = '';
  }, 550);
  emit('redeem-reward', reward);
}

onBeforeUnmount(() => {
  if (redeemPulseTimer) clearTimeout(redeemPulseTimer);
});

const REDEMPTIONS_PER_PAGE = 10;
const visibleRedemptionCount = ref(REDEMPTIONS_PER_PAGE);
const redemptionList = ref(null);
const redemptionDateFormat = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
const visibleRedemptions = computed(() => props.rewardLedger.slice(0, visibleRedemptionCount.value).map((entry) => {
  const storedTime = entry.claimed_at || '';
  const timestamp = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(storedTime)
    ? `${storedTime.replace(' ', 'T')}Z`
    : storedTime;
  const date = new Date(timestamp);
  const dateKnown = Number.isFinite(date.getTime());
  return {
    ...entry,
    dateTime: dateKnown ? date.toISOString() : '',
    dateLabel: dateKnown ? redemptionDateFormat.format(date) : 'Date unavailable',
  };
}));

const showOlderRedemptions = async () => {
  const firstOlderIndex = visibleRedemptionCount.value;
  visibleRedemptionCount.value += REDEMPTIONS_PER_PAGE;
  await nextTick();
  redemptionList.value?.children[firstOlderIndex]?.focus();
};

</script>

<template>
  <div class="reward-shop">
    <section class="reward-shop__balance" aria-label="Points balance">
      <div class="reward-shop__balance-main">
        <p class="reward-shop__eyebrow">Available to spend</p>
        <div class="reward-shop__value"><strong>{{ availableWallet }}</strong> <span>points</span></div>
        <span class="reward-shop__earned-pill">
          <Sparkles :size="14" aria-hidden="true" />
          <span>{{ monthlyTotalEarned }} earned this month</span>
        </span>
        <p v-if="monthlyKindCounts.total > 0" class="reward-shop__kind-caption mono-num">
          This month: {{ monthlyKindCounts.rest }} rest · {{ monthlyKindCounts.active }} active claimed.
        </p>
      </div>
      <div v-if="nextMilestoneReward" class="reward-shop__target">
        <span class="reward-shop__target-label">
          <Star v-if="nextMilestoneReward.is_favorite" :size="13" class="reward-shop__target-star" aria-hidden="true" />
          <span>{{ nextMilestoneReward.is_favorite ? 'Pinned target' : 'Next target' }}: {{ nextMilestoneReward.item }}</span>
        </span>
        <progress :value="Math.max(0, availableWallet)" :max="nextMilestoneReward.cost" :aria-label="'Points toward ' + nextMilestoneReward.item" />
        <small>{{ nextMilestoneReward.cost - availableWallet }} points to go</small>
      </div>
    </section>

    <div
      v-if="lastClaimedReceipt"
      class="reward-receipt"
      role="status"
      aria-live="polite"
      data-reward-receipt
    >
      <span class="reward-receipt__badge" aria-hidden="true">
        <svg class="reward-receipt__halo" viewBox="0 0 36 36" width="36" height="36">
          <circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" stroke-width="2" />
        </svg>
        <Check :size="18" />
      </span>
      <div class="reward-receipt__text">
        <strong>Claimed: {{ lastClaimedReceipt.name }}</strong>
        <span class="mono-num">
          {{ lastClaimedReceipt.remaining }} {{ lastClaimedReceipt.remaining === 1 ? 'pt' : 'pts' }} left
        </span>
      </div>
      <button
        type="button"
        class="reward-receipt__dismiss"
        aria-label="Dismiss claimed reward message"
        @click="emit('dismiss-receipt')"
      >
        <X :size="16" aria-hidden="true" />
      </button>
    </div>

    <div v-if="rewardsEditing" class="rewards-editor-card">
      <div class="rewards-editor-head">
        <h2 class="rewards-editor-title">Edit rewards</h2>
        <p class="rewards-editor-hint">Changes apply when you save.</p>
      </div>

      <div class="rewards-editor-list">
        <div
          v-for="(reward, index) in rewardsDraft"
          :key="reward.id || `reward-draft-${index}`"
          class="rewards-editor-row"
        >
          <input
            v-model="reward.item"
            :disabled="rewardsSaving"
            type="text"
            maxlength="100"
            placeholder="Reward name"
            class="rewards-editor-name-input"
            aria-label="Reward Name"
          />
          <div class="rewards-editor-row-meta">
            <div class="rewards-editor-kind-group" role="group" aria-label="Reward type">
              <button
                type="button"
                class="reward-kind-chip"
                :class="{ 'is-active': reward.kind === 'rest' }"
                :aria-pressed="reward.kind === 'rest'"
                :disabled="rewardsSaving"
                @click="toggleDraftKind(reward, 'rest')"
              >
                Rest
              </button>
              <button
                type="button"
                class="reward-kind-chip"
                :class="{ 'is-active': reward.kind === 'active' }"
                :aria-pressed="reward.kind === 'active'"
                :disabled="rewardsSaving"
                @click="toggleDraftKind(reward, 'active')"
              >
                Active
              </button>
            </div>
            <div class="rewards-editor-cost-wrap">
              <input
                v-model.number="reward.cost"
                :disabled="rewardsSaving"
                type="number"
                min="1"
                max="10000"
                placeholder="Pts"
                class="rewards-editor-cost-input mono-num"
                aria-label="Reward Points Cost"
              />
              <span class="rewards-editor-cost-unit">pts</span>
            </div>
            <button
              type="button"
              class="rewards-editor-delete-btn"
              :disabled="rewardsSaving"
              @click="emit('remove-draft-reward', index)"
              title="Delete reward"
              aria-label="Delete reward"
            >
              <Trash2 class="icon-xs" />
            </button>
          </div>
        </div>
      </div>

      <p v-if="rewardSaveError" class="rewards-editor-hint" role="alert">{{ rewardSaveError }}</p>
      <div class="rewards-editor-actions">
        <div class="rewards-editor-actions-left">
            <button type="button" class="btn btn--secondary btn--sm" :disabled="rewardsSaving" @click="emit('add-draft-reward')">
              <Plus class="icon-xs" aria-hidden="true" /> <span>Add reward</span>
            </button>
            <button type="button" class="btn btn--secondary btn--sm" :disabled="rewardsSaving" @click="emit('restore-default-rewards')">
              <RotateCcw class="icon-xs" aria-hidden="true" /> <span>Restore defaults</span>
            </button>
        </div>
        <div class="rewards-editor-actions-right">
          <button type="button" class="btn btn--secondary btn--sm" :disabled="rewardsSaving" @click="emit('cancel-editing')">Cancel</button>
          <button type="button" class="btn btn--primary-action btn--sm" :disabled="rewardsSaving" @click="emit('save-rewards')">
            <Check class="icon-xs" aria-hidden="true" /> <span>{{ rewardsSaving ? 'Saving…' : 'Save rewards' }}</span>
          </button>
        </div>
      </div>
    </div>

    <div v-else class="rewards-catalog-section">
      <div class="rewards-catalog-head">
        <h2 class="rewards-catalog-title">Your rewards</h2>
        <button
          type="button"
          class="reward-vault-edit-btn"
          @click="emit('start-editing')"
        >
          <Edit3 class="icon-xs" aria-hidden="true" />
          <span>{{ activeRewards.length ? 'Edit rewards' : 'Add rewards' }}</span>
        </button>
      </div>

      <div v-if="activeRewards.length > 0" class="reward-shop__filters" role="group" aria-label="Filter rewards">
        <button
          type="button"
          class="reward-filter-chip"
          :class="{ 'is-active': filterMode === 'all' }"
          :aria-pressed="filterMode === 'all'"
          @click="filterMode = 'all'"
        >
          <span>All rewards</span>
          <span class="reward-filter-chip__count">{{ activeRewards.length }}</span>
        </button>
        <button
          type="button"
          class="reward-filter-chip reward-filter-chip--ready"
          :class="{ 'is-active': filterMode === 'ready' }"
          :aria-pressed="filterMode === 'ready'"
          @click="filterMode = filterMode === 'ready' ? 'all' : 'ready'"
        >
          <Gift :size="14" aria-hidden="true" />
          <span>Ready to redeem</span>
          <span class="reward-filter-chip__count">{{ affordableCount }}</span>
        </button>
      </div>

      <div v-if="!activeRewards.length" class="reward-shop__empty-card">
        <p class="reward-shop__empty">Add a reward you’ll look forward to.</p>
        <div class="reward-shop__starters" role="group" aria-label="Suggested first rewards">
          <button
            v-for="starter in STARTER_REWARD_CHIPS"
            :key="starter.id"
            type="button"
            class="reward-starter-chip"
            :disabled="rewardsSaving"
            @click="emit('quick-add-reward', starter)"
          >
            <Plus :size="14" aria-hidden="true" />
            <span>{{ starter.item }}</span>
            <span class="reward-starter-chip__cost mono-num">{{ starter.cost }} pts</span>
          </button>
        </div>
        <p class="reward-shop__starter-sub">Active ideas</p>
        <div class="reward-shop__starters" role="group" aria-label="Active reward ideas">
          <button
            v-for="starter in ACTIVE_REWARD_CHIPS"
            :key="starter.id"
            type="button"
            class="reward-starter-chip"
            :disabled="rewardsSaving"
            @click="emit('quick-add-reward', starter)"
          >
            <Plus :size="14" aria-hidden="true" />
            <span>{{ starter.item }}</span>
            <span class="reward-starter-chip__cost mono-num">{{ starter.cost }} pts</span>
          </button>
        </div>
        <button type="button" class="btn btn--secondary btn--sm" @click="emit('start-editing')">
          Add a reward
        </button>
      </div>
      <div v-else-if="!displayedRewards.length" class="reward-shop__empty-filtered">
        <p>None ready right now. Earn more points toward your next reward.</p>
        <button type="button" class="btn btn--secondary" @click="filterMode = 'all'">Show all rewards</button>
      </div>
      <div v-else class="rewards-grid">
        <div
          v-for="reward in displayedRewards"
          :key="rewardKey(reward)"
          class="reward-catalog-card"
          :data-reward-card="rewardKey(reward)"
          :class="[
            `reward-catalog-card--${rewardTierTone(reward)}`,
            {
              'reward-catalog-card--affordable': canAffordReward(reward),
              'reward-catalog-card--favorite': Boolean(reward.is_favorite),
              'reward-catalog-card--pulsing': lastRedeemedKey === rewardKey(reward),
            },
          ]"
          @keydown.escape="pendingRedeemKey === rewardKey(reward) && cancelRedeemConfirm(rewardKey(reward))"
        >
          <div class="reward-catalog-card-body">
            <div class="reward-catalog-card-tag-row">
              <span class="reward-catalog-icon" aria-hidden="true">
                <component :is="rewardIcon(reward)" :size="16" />
              </span>
              <span v-if="reward.kind === 'rest' || reward.kind === 'active'" class="reward-kind-badge">
                {{ reward.kind === 'rest' ? 'Rest' : 'Active' }}
              </span>
              <span class="reward-catalog-cost-pill mono-num">{{ reward.cost }} pts</span>
              <span class="reward-catalog-status-pill" :class="{ 'is-ready': canAffordReward(reward) }">
                {{ canAffordReward(reward) ? 'Ready' : `${rewardProgressPct(reward)}%` }}
              </span>
              <button
                type="button"
                class="reward-favorite-btn"
                :class="{ 'is-favorite': Boolean(reward.is_favorite) }"
                :aria-pressed="Boolean(reward.is_favorite)"
                :aria-label="reward.is_favorite ? `Remove favorite ${reward.item}` : `Favorite ${reward.item}`"
                :disabled="favoriteSavingId === rewardKey(reward)"
                @click="emit('toggle-favorite', reward)"
              >
                <Star :size="16" :fill="reward.is_favorite ? 'currentColor' : 'none'" aria-hidden="true" />
              </button>
            </div>
            <h3 class="reward-catalog-item-name">{{ reward.item }}</h3>
            <progress
              class="reward-catalog-progress"
              :value="rewardClampedValue(reward)"
              :max="Math.max(1, Number(reward.cost) || 1)"
              :aria-label="'Progress toward ' + reward.item"
            />
          </div>

          <div class="reward-catalog-card-footer">
            <p v-if="canAffordReward(reward)" class="reward-catalog-balance mono-num">
              {{ availableWallet - reward.cost }} {{ availableWallet - reward.cost === 1 ? 'pt' : 'pts' }} left after redeeming
            </p>
            <div v-if="pendingRedeemKey === rewardKey(reward)" class="reward-confirm-box" role="group" :aria-label="`Confirm redeeming ${reward.item}`">
              <p class="reward-confirm-box__text">
                Redeem <strong>{{ reward.item }}</strong> for <span class="mono-num">{{ reward.cost }} pts</span>?
                <span class="mono-num">{{ availableWallet - reward.cost }} {{ availableWallet - reward.cost === 1 ? 'pt' : 'pts' }}</span> remaining.
              </p>
              <div class="reward-confirm-box__actions">
                <button
                  type="button"
                  class="btn btn--primary-action btn--sm reward-confirm-btn"
                  :data-reward-confirm-btn="rewardKey(reward)"
                  :disabled="isRedeeming"
                  @click="confirmRedeem(reward)"
                >
                  {{ isRedeeming ? 'Saving…' : 'Confirm redeem' }}
                </button>
                <button
                  type="button"
                  class="btn btn--secondary btn--sm reward-confirm-cancel"
                  :disabled="isRedeeming"
                  @click="cancelRedeemConfirm(rewardKey(reward))"
                >
                  Cancel
                </button>
              </div>
            </div>
            <button
              v-else
              type="button"
              class="btn reward-redeem-btn"
              :data-reward-redeem-btn="rewardKey(reward)"
              :class="{
                'reward-redeem-btn--affordable': canAffordReward(reward),
                'reward-redeem-btn--locked': !canAffordReward(reward),
              }"
              :disabled="isRedeeming || !canAffordReward(reward)"
              @click="requestRedeemConfirm(reward)"
            >
              <span v-if="isRedeeming && lastRedeemedKey === rewardKey(reward)">Saving…</span>
              <template v-else-if="canAffordReward(reward)">Redeem now <ArrowUpRight :size="15" aria-hidden="true" /></template>
              <span v-else>{{ reward.cost - availableWallet }} more points needed</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <details class="reward-shop__history" v-if="rewardLedger.length > 0">
      <summary>Redemption history ({{ rewardLedger.length }})</summary>

      <dl class="reward-ledger-summary" aria-label="Points summary">
        <div class="reward-ledger-summary__cell">
          <dt>Earned</dt>
          <dd class="mono-num">{{ safeTotalEarned }} pts</dd>
        </div>
        <div class="reward-ledger-summary__cell">
          <dt>Spent</dt>
          <dd class="mono-num">{{ safeTotalSpent }} pts</dd>
        </div>
        <div class="reward-ledger-summary__cell">
          <dt>Available</dt>
          <dd class="mono-num">{{ availableWallet }} pts</dd>
        </div>
      </dl>

      <ul id="reward-redemption-list" ref="redemptionList" class="reward-ledger-list" role="list">
        <li
          v-for="entry in visibleRedemptions"
          :key="entry.id"
          class="reward-ledger-row"
          tabindex="-1"
        >
          <div class="reward-ledger-row-left">
            <span class="reward-ledger-item-title">{{ entry.item || 'Reward name unavailable' }}</span>
            <time v-if="entry.dateTime" class="reward-ledger-date" :datetime="entry.dateTime">{{ entry.dateLabel }}</time>
            <span v-else class="reward-ledger-date">{{ entry.dateLabel }}</span>
          </div>
          <span class="reward-ledger-cost mono-num">-{{ entry.cost }} pts</span>
        </li>
      </ul>
      <button
        v-if="rewardLedger.length > visibleRedemptionCount"
        type="button"
        class="btn btn--secondary reward-shop__more"
        aria-controls="reward-redemption-list"
        @click="showOlderRedemptions"
      >
        Show older redemptions
      </button>
    </details>
  </div>
</template>

<style scoped>
.reward-shop {
  color: var(--text-primary);
}

.reward-ledger-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.reward-ledger-row-left {
  min-width: 0;
  overflow-wrap: anywhere;
}

.reward-ledger-cost {
  flex-shrink: 0;
  white-space: nowrap;
}

.reward-shop__balance {
  display: flex;
  align-items: end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 1.25rem 2rem;
  padding: clamp(1.2rem, 4vw, 2rem);
  border: 1px solid color-mix(in srgb, var(--reward-warm) 32%, var(--surface-line));
  border-radius: 20px;
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--brand-amber) 45%, var(--surface-card)),
    color-mix(in srgb, var(--accent) 40%, var(--surface-card))
  );
}

.reward-shop__balance-main {
  display: grid;
  gap: 0.35rem;
}

.reward-shop__eyebrow {
  margin: 0;
  color: var(--reward-warm-ink);
  font-size: 0.84rem;
  font-weight: 700;
}

.reward-shop__target small,
.reward-shop__empty,
.reward-shop__empty-filtered p {
  margin: 0;
  color: var(--text-secondary);
}

.reward-shop__value {
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
}

.reward-shop__value strong {
  font-family: var(--font-display);
  font-size: clamp(2.5rem, 7vw, 4.25rem);
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.035em;
  font-variant-numeric: tabular-nums;
}

.reward-shop__value span,
.reward-shop__target-label {
  font-weight: 650;
}

.reward-shop__earned-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  width: fit-content;
  padding: 0.25rem 0.65rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--surface-card) 78%, var(--brand-amber));
  color: var(--reward-warm-ink);
  font-size: 0.8rem;
  font-weight: 650;
}

.reward-shop__target {
  display: grid;
  gap: 0.4rem;
  flex: 0 1 15rem;
  min-width: min(100%, 11rem);
  overflow-wrap: anywhere;
  padding: 0.75rem 0.9rem;
  border: 1px solid color-mix(in srgb, var(--surface-line) 75%, var(--surface-card));
  border-radius: 14px;
  background: color-mix(in srgb, var(--surface-card) 82%, var(--page-bg));
}

.reward-shop__target progress {
  width: 100%;
  height: 0.55rem;
  accent-color: var(--semantic-success);
}

.reward-shop .rewards-catalog-section,
.rewards-editor-card {
  margin-top: 1.5rem;
}

.reward-shop .rewards-catalog-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.reward-shop .rewards-catalog-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.45rem;
  font-weight: 750;
  line-height: 1.1;
  letter-spacing: -0.025em;
  color: var(--text-primary);
  text-wrap: balance;
}

.reward-shop__filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.85rem;
  margin-bottom: 1rem;
}

.reward-filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 44px;
  padding: 0 0.9rem;
  border: 1px solid var(--surface-line);
  border-radius: 999px;
  background: var(--surface-card);
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 650;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease, transform 0.12s var(--spring-smooth);
}

.reward-filter-chip:hover {
  border-color: var(--text-primary);
  color: var(--text-primary);
}

.reward-filter-chip:active {
  transform: scale(0.96);
}

.reward-filter-chip.is-active {
  border-color: color-mix(in srgb, var(--semantic-success) 45%, var(--surface-line));
  background: var(--accent);
  color: var(--accent-ink);
}

.reward-filter-chip--ready.is-active {
  border-color: color-mix(in srgb, var(--semantic-success) 38%, var(--surface-border));
  background: color-mix(in srgb, var(--tier-full) 20%, var(--accent));
  color: var(--accent-ink);
}

.reward-filter-chip__count {
  padding: 0.1rem 0.42rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--surface-card) 80%, var(--page-bg));
  color: var(--text-primary);
  font-size: 0.74rem;
  font-variant-numeric: tabular-nums;
}

.reward-shop__empty-card,
.reward-shop__empty-filtered {
  display: grid;
  justify-items: start;
  gap: 0.75rem;
  padding: 1.25rem;
  border: 1px dashed var(--surface-line);
  border-radius: 16px;
  background: var(--surface-card);
}

.reward-shop .rewards-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 15.5rem), 1fr));
  gap: 0.85rem;
}

.reward-shop .reward-catalog-card {
  --card-accent: var(--reward-warm);
  --card-ink: var(--reward-warm-ink);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 0.9rem;
  padding: 1rem;
  border: 1.5px solid color-mix(in srgb, var(--card-accent) 30%, var(--surface-line));
  border-radius: 16px;
  background: color-mix(in srgb, var(--card-accent) 6%, var(--surface-card));
  transition: transform 0.16s var(--spring-smooth), border-color 0.16s ease, box-shadow 0.16s ease;
}

.reward-shop .reward-catalog-card--medium {
  --card-accent: var(--tier-solid);
  --card-ink: var(--tier-solid-ink);
}

.reward-shop .reward-catalog-card--milestone {
  --card-accent: var(--cat-rest);
  --card-ink: var(--cat-rest-ink);
}

.reward-shop .reward-catalog-card--affordable {
  --card-accent: var(--tier-full);
  --card-ink: var(--tier-full-ink);
  background: linear-gradient(
    155deg,
    color-mix(in srgb, var(--tier-full) 10%, var(--surface-card)),
    color-mix(in srgb, var(--accent) 28%, var(--surface-card))
  );
  border-color: color-mix(in srgb, var(--semantic-success) 38%, var(--surface-border));
}

.reward-catalog-card:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--card-accent) 62%, var(--surface-line));
  box-shadow: var(--card-elev-1);
}

.reward-catalog-card--pulsing {
  animation: reward-redeem-pop 420ms cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes reward-redeem-pop {
  0% {
    transform: scale(0.97);
  }
  50% {
    transform: scale(1.02);
  }
  100% {
    transform: scale(1);
  }
}

.reward-catalog-card-body {
  display: grid;
  gap: 0.6rem;
}

.reward-catalog-card-tag-row {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.reward-catalog-icon {
  display: inline-grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  border-radius: 9px;
  background: color-mix(in srgb, var(--card-accent) 16%, var(--surface-card));
  color: var(--card-ink);
}

.reward-catalog-cost-pill {
  padding: 0.18rem 0.55rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--surface-card) 82%, var(--page-bg));
  border: 1px solid var(--surface-line);
  color: var(--text-primary);
  font-size: 0.78rem;
  font-weight: 700;
}

.reward-catalog-status-pill {
  margin-left: auto;
  padding: 0.16rem 0.52rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--card-accent) 14%, var(--surface-card));
  color: var(--card-ink);
  font-size: 0.74rem;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
}

.reward-catalog-status-pill.is-ready {
  background: var(--accent);
  color: var(--accent-ink);
}

.reward-shop .reward-catalog-item-name {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.06rem;
  font-weight: 750;
  line-height: 1.25;
  color: var(--text-primary);
  overflow-wrap: anywhere;
  text-wrap: balance;
}

.reward-catalog-progress {
  appearance: none;
  display: block;
  width: 100%;
  height: 6px;
  border: 0;
  border-radius: 999px;
  background: color-mix(in srgb, var(--surface-wash) 85%, var(--surface-card));
  overflow: hidden;
}

.reward-catalog-progress::-webkit-progress-bar {
  border-radius: 999px;
  background: color-mix(in srgb, var(--surface-wash) 85%, var(--surface-card));
}

.reward-catalog-progress::-webkit-progress-value {
  border-radius: 999px;
  background: var(--card-accent);
}

.reward-catalog-progress::-moz-progress-bar {
  border-radius: 999px;
  background: var(--card-accent);
}

.reward-catalog-card-footer {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.reward-catalog-balance {
  margin: 0;
  color: var(--tier-full-ink);
  font-size: 0.78rem;
  font-weight: 650;
}

.reward-shop .reward-redeem-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  width: 100%;
  min-height: 44px;
  border-radius: 12px;
  font-weight: 700;
  transition: background-color 0.15s ease, transform 0.12s var(--spring-smooth);
}

.reward-shop .reward-redeem-btn--affordable {
  background: var(--accent);
  border: 1px solid color-mix(in srgb, var(--tier-full) 45%, var(--surface-line));
  color: var(--accent-ink);
}

.reward-shop .reward-redeem-btn--affordable:hover:not(:disabled) {
  background: color-mix(in srgb, var(--tier-full) 18%, var(--accent));
}

.reward-shop .reward-redeem-btn--affordable:active:not(:disabled) {
  transform: scale(0.97);
}

.reward-shop .reward-redeem-btn--locked {
  background: color-mix(in srgb, var(--surface-wash) 75%, var(--surface-card));
  border: 1px solid var(--surface-line);
  color: var(--text-secondary);
  opacity: 1;
}

.reward-shop .reward-vault-edit-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 44px;
  padding: 0 0.85rem;
  border: 1px solid var(--surface-line);
  border-radius: 12px;
  background: var(--surface-card);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.85rem;
  font-weight: 650;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.12s var(--spring-smooth);
}

.reward-shop .reward-vault-edit-btn:hover {
  background: var(--page-bg);
  border-color: var(--text-primary);
}

.reward-shop .reward-vault-edit-btn:active {
  transform: scale(0.96);
}

.rewards-editor-delete-btn {
  min-width: 44px;
  min-height: 44px;
}

.reward-shop__history {
  margin-top: 1.5rem;
  border-top: 1px solid var(--surface-line);
}

.reward-shop__history summary {
  min-height: 44px;
  padding: 0.8rem 0;
  color: var(--semantic-success);
  font-weight: 650;
  cursor: pointer;
}

.reward-shop__more {
  margin-block-start: 12px;
  min-height: 44px;
}

.reward-shop :is(button, input, summary, .reward-ledger-row):focus-visible {
  outline: 2px solid var(--semantic-success);
  outline-offset: 2px;
}

.reward-shop__target-label {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.reward-shop__target-star {
  color: var(--reward-warm-ink);
  fill: currentColor;
  flex-shrink: 0;
}

.reward-receipt {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-top: 1rem;
  padding: 0.85rem 1rem;
  border: 1px solid color-mix(in srgb, var(--tier-full) 45%, var(--surface-line));
  border-radius: 16px;
  background: color-mix(in srgb, var(--accent) 42%, var(--surface-card));
  color: var(--text-primary);
}

.reward-receipt__badge {
  position: relative;
  display: inline-grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 999px;
  background: var(--accent);
  color: var(--accent-ink);
  flex-shrink: 0;
}

.reward-receipt__halo {
  position: absolute;
  inset: 0;
  color: var(--tier-full);
  opacity: 0;
  animation: reward-halo-pulse 1100ms ease-out 1;
}

@keyframes reward-halo-pulse {
  0% {
    transform: scale(0.85);
    opacity: 0.85;
  }
  100% {
    transform: scale(1.45);
    opacity: 0;
  }
}

.reward-receipt__text {
  display: grid;
  gap: 0.1rem;
  min-width: 0;
  flex: 1 1 auto;
  overflow-wrap: anywhere;
}

.reward-receipt__text span {
  font-size: 0.84rem;
  color: var(--tier-full-ink);
  font-weight: 650;
}

.reward-receipt__dismiss {
  display: inline-grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: transparent;
  color: var(--text-primary);
  cursor: pointer;
  flex-shrink: 0;
}

.reward-receipt__dismiss:hover {
  background: color-mix(in srgb, var(--surface-card) 72%, var(--page-bg));
}

.reward-shop__starters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.reward-starter-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 44px;
  padding: 0 0.85rem;
  border: 1px solid var(--surface-line);
  border-radius: 999px;
  background: var(--page-bg);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.reward-starter-chip:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent) 32%, var(--surface-card));
  border-color: color-mix(in srgb, var(--tier-full) 45%, var(--surface-line));
}

.reward-starter-chip:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.reward-starter-chip__cost {
  color: var(--text-secondary);
  font-size: 0.78rem;
}

.reward-favorite-btn {
  display: inline-grid;
  place-items: center;
  width: 44px;
  height: 44px;
  margin: -0.45rem -0.45rem -0.45rem 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  flex-shrink: 0;
  transition: color 0.15s ease, background-color 0.15s ease, transform 0.12s var(--spring-smooth);
}

.reward-favorite-btn:hover:not(:disabled) {
  background: color-mix(in srgb, var(--reward-warm) 14%, var(--surface-card));
  color: var(--reward-warm-ink);
}

.reward-favorite-btn.is-favorite {
  color: var(--reward-warm-ink);
}

.reward-favorite-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.reward-confirm-box {
  display: grid;
  gap: 0.55rem;
  padding: 0.7rem 0.75rem;
  border: 1px solid color-mix(in srgb, var(--tier-full) 48%, var(--surface-line));
  border-radius: 12px;
  background: color-mix(in srgb, var(--surface-card) 88%, var(--accent));
}

.reward-confirm-box__text {
  margin: 0;
  font-size: 0.82rem;
  line-height: 1.4;
  color: var(--text-primary);
  overflow-wrap: anywhere;
}

.reward-confirm-box__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.reward-confirm-btn,
.reward-confirm-cancel {
  min-height: 44px;
  flex: 1 1 auto;
}

.reward-ledger-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.55rem;
  margin: 0.4rem 0 0.9rem;
}

.reward-ledger-summary__cell {
  padding: 0.65rem 0.75rem;
  border: 1px solid var(--surface-line);
  border-radius: 12px;
  background: var(--surface-card);
}

.reward-ledger-summary__cell dt {
  font-size: 0.76rem;
  color: var(--text-secondary);
  font-weight: 600;
}

.reward-ledger-summary__cell dd {
  margin: 0.15rem 0 0;
  font-size: 1rem;
  font-weight: 750;
  color: var(--text-primary);
}

.reward-shop__kind-caption,
.reward-shop__starter-sub {
  margin: 0.45rem 0 0;
  font-size: 0.82rem;
  color: var(--text-secondary);
}

.reward-shop__starter-sub {
  font-weight: 600;
}

.rewards-editor-kind-group {
  display: inline-flex;
  gap: 0.35rem;
}

.reward-kind-chip {
  min-height: 2.75rem;
  padding: 0.3rem 0.7rem;
  border: 1px solid var(--surface-line);
  border-radius: 999px;
  background: var(--surface-card);
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
}

.reward-kind-chip.is-active {
  border-color: var(--text-primary);
  background: var(--accent);
  color: var(--accent-ink);
}

.reward-kind-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.15rem 0.5rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--accent) 22%, var(--surface-card));
  color: var(--text-primary);
  font-size: 0.74rem;
  font-weight: 600;
}

@media (prefers-reduced-motion: reduce) {
  .reward-filter-chip,
  .reward-catalog-card,
  .reward-starter-chip,
  .reward-favorite-btn,
  .reward-receipt__halo,
  .reward-shop .reward-redeem-btn,
  .reward-shop .reward-vault-edit-btn {
    transition: none;
    animation: none;
  }
}
</style>
