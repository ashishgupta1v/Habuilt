<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import gsap from 'gsap';
import {
  ArrowUpRight,
  Award,
  Check,
  Edit3,
  Gift,
  Plus,
  RotateCcw,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-vue-next';
import { prefersReducedMotion } from '@/lib/calmMotion';
import {
  ACTIVE_REWARD_CHIPS,
  CALM_DEFAULT_REWARDS,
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
  'quick-add-starter-set',
  'dismiss-receipt',
]);

const shopRef = ref(null);
const receiptRef = ref(null);
const filterMode = ref('all');
const lastRedeemedKey = ref('');
const pendingRedeemKey = ref('');
let redeemPulseTimer = null;
let gsapCtx = null;
let balanceTween = null;

const displayedBalance = ref(Math.max(0, Math.round(Number(props.availableWallet) || 0)));
const tweenProxy = { val: displayedBalance.value };

function animateBalanceTo(targetRaw) {
  const target = Math.max(0, Math.round(Number(targetRaw) || 0));
  if (balanceTween) {
    balanceTween.kill();
    balanceTween = null;
  }
  if (prefersReducedMotion() || target === displayedBalance.value) {
    tweenProxy.val = target;
    displayedBalance.value = target;
    return;
  }
  balanceTween = gsap.to(tweenProxy, {
    val: target,
    duration: 0.35,
    ease: 'power2.out',
    onUpdate: () => {
      displayedBalance.value = Math.round(tweenProxy.val);
    },
    onComplete: () => {
      tweenProxy.val = target;
      displayedBalance.value = target;
      balanceTween = null;
    },
  });
}

function animateReceiptStamp() {
  if (prefersReducedMotion()) return;
  nextTick(() => {
    const el = receiptRef.value;
    if (!el) return;
    gsap.fromTo(
      el,
      { scale: 1.04, opacity: 0.4 },
      { scale: 1, opacity: 1, duration: 0.28, ease: 'back.out(1.8)', clearProps: 'transform,opacity' },
    );
  });
}

watch(() => props.availableWallet, (nextVal) => {
  animateBalanceTo(nextVal);
});

watch(() => props.lastClaimedReceipt, (nextReceipt) => {
  if (nextReceipt) animateReceiptStamp();
});

onMounted(() => {
  gsapCtx = gsap.context(() => {}, shopRef.value || undefined);
});

const rewardKey = (reward) => String(reward?.id || reward?.item || '');

const nextMilestoneReward = computed(() => (
  pickHeroTargetReward(props.activeRewards, props.availableWallet)
));

const affordableCount = computed(() => (
  (props.activeRewards || []).filter((r) => props.canAffordReward(r)).length
));

const hasRestRewards = computed(() => (
  (props.activeRewards || []).some((r) => normalizeRewardKind(r.kind) === 'rest')
));

const hasActiveRewards = computed(() => (
  (props.activeRewards || []).some((r) => normalizeRewardKind(r.kind) === 'active')
));

const restRewardsCount = computed(() => (
  (props.activeRewards || []).filter((r) => normalizeRewardKind(r.kind) === 'rest').length
));

const activeKindRewardsCount = computed(() => (
  (props.activeRewards || []).filter((r) => normalizeRewardKind(r.kind) === 'active').length
));

const monthlyKindCounts = computed(() => countMonthlyRewardKinds(props.rewardLedger, props.activeRewards));

const monthlyClaimedCount = computed(() => {
  const now = new Date();
  const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return (props.rewardLedger || []).filter((entry) => (
    String(entry?.claimed_at || entry?.redeemed_at || '').trim().startsWith(monthKey)
  )).length;
});

const toggleDraftKind = (reward, nextKind) => {
  if (!reward) return;
  const current = normalizeRewardKind(reward.kind);
  reward.kind = current === nextKind ? null : nextKind;
};

const displayedRewards = computed(() => {
  const sorted = sortRewardsFavoritesFirst(props.activeRewards || []);
  if (filterMode.value === 'ready') return sorted.filter((r) => props.canAffordReward(r));
  if (filterMode.value === 'rest') return sorted.filter((r) => normalizeRewardKind(r.kind) === 'rest');
  if (filterMode.value === 'active') return sorted.filter((r) => normalizeRewardKind(r.kind) === 'active');
  return sorted;
});

const safeTotalEarned = computed(() => Math.max(0, Number(props.totalEarned) || 0));
const safeTotalSpent = computed(() => Math.max(0, Number(props.totalSpent) || 0));

const starterPackCount = CALM_DEFAULT_REWARDS.length;

const targetProgressPct = computed(() => {
  const target = nextMilestoneReward.value;
  if (!target) return 0;
  const cost = Math.max(1, Number(target.cost) || 1);
  return Math.min(100, Math.round((Math.max(0, Number(props.availableWallet) || 0) / cost) * 100));
});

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
  if (balanceTween) {
    balanceTween.kill();
    balanceTween = null;
  }
  if (gsapCtx) {
    try { gsapCtx.revert(); } catch {}
    gsapCtx = null;
  }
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

const emptyFilterCopy = computed(() => {
  if (filterMode.value === 'ready') return 'None ready right now. Earn more points toward your next reward.';
  if (filterMode.value === 'rest') return 'No rest rewards tagged yet.';
  if (filterMode.value === 'active') return 'No active rewards tagged yet.';
  return 'No rewards match this filter.';
});
</script>

<template>
  <div ref="shopRef" class="reward-shop">
    <!-- Inverted Charcoal-Obsidian Apple Wallet Pass -->
    <section class="reward-shop__balance reward-pass" aria-label="Points balance">
      <div class="reward-pass__sheen" aria-hidden="true"></div>
      <div class="reward-pass__main">
        <div class="reward-shop__balance-main">
          <div class="reward-pass__brand-row">
            <span class="reward-pass__mark" aria-hidden="true">
              <Gift :size="16" />
            </span>
            <p class="reward-shop__label">Available to spend</p>
          </div>
          <div class="reward-shop__value">
            <strong class="mono-num">{{ displayedBalance }}</strong>
            <span>{{ displayedBalance === 1 ? 'point' : 'points' }}</span>
          </div>
          <span class="reward-shop__earned-pill">
            <Sparkles :size="14" aria-hidden="true" />
            <span class="mono-num">{{ monthlyTotalEarned }}</span>
            <span>earned this month</span>
          </span>
        </div>

        <dl class="reward-pass__ledger" aria-label="Monthly points summary">
          <div class="reward-pass__metric">
            <dt>Earned</dt>
            <dd class="mono-num">{{ safeTotalEarned }}</dd>
          </div>
          <div class="reward-pass__metric">
            <dt>Spent</dt>
            <dd class="mono-num">{{ safeTotalSpent }}</dd>
          </div>
          <div class="reward-pass__metric">
            <dt>Claimed</dt>
            <dd class="mono-num">{{ monthlyClaimedCount }}</dd>
          </div>
          <div v-if="monthlyKindCounts.total > 0" class="reward-pass__split mono-num">
            <span>{{ monthlyKindCounts.rest }} rest</span>
            <span>{{ monthlyKindCounts.active }} active</span>
          </div>
        </dl>
      </div>

      <div v-if="nextMilestoneReward" class="reward-shop__target">
        <div class="reward-shop__target-row">
          <span class="reward-shop__target-label">
            <Star v-if="nextMilestoneReward.is_favorite" :size="13" class="reward-shop__target-star" aria-hidden="true" />
            <span>{{ nextMilestoneReward.is_favorite ? 'Pinned target' : 'Next target' }}: {{ nextMilestoneReward.item }}</span>
          </span>
          <small class="mono-num">{{ nextMilestoneReward.cost - availableWallet }} points to go</small>
        </div>
        <div class="reward-pass__bar" aria-hidden="true">
          <span class="reward-pass__bar-fill" :style="{ transform: `scaleX(${targetProgressPct / 100})` }"></span>
        </div>
        <progress class="sr-only" :value="Math.max(0, availableWallet)" :max="nextMilestoneReward.cost" :aria-label="'Points toward ' + nextMilestoneReward.item" />
      </div>
    </section>

    <div
      v-if="lastClaimedReceipt"
      ref="receiptRef"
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
          <span class="reward-filter-chip__count mono-num">{{ activeRewards.length }}</span>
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
          <span class="reward-filter-chip__count mono-num">{{ affordableCount }}</span>
        </button>
        <button
          v-if="hasRestRewards"
          type="button"
          class="reward-filter-chip"
          :class="{ 'is-active': filterMode === 'rest' }"
          :aria-pressed="filterMode === 'rest'"
          @click="filterMode = filterMode === 'rest' ? 'all' : 'rest'"
        >
          <span>Rest</span>
          <span class="reward-filter-chip__count mono-num">{{ restRewardsCount }}</span>
        </button>
        <button
          v-if="hasActiveRewards"
          type="button"
          class="reward-filter-chip"
          :class="{ 'is-active': filterMode === 'active' }"
          :aria-pressed="filterMode === 'active'"
          @click="filterMode = filterMode === 'active' ? 'all' : 'active'"
        >
          <span>Active</span>
          <span class="reward-filter-chip__count mono-num">{{ activeKindRewardsCount }}</span>
        </button>
      </div>

      <div v-if="!activeRewards.length" class="reward-shop__empty-card">
        <div class="reward-shop__empty-head">
          <p class="reward-shop__empty">Add a reward you’ll look forward to.</p>
          <div class="reward-shop__empty-actions">
            <button
              type="button"
              class="btn btn--primary-action btn--sm reward-starter-pack-btn"
              :disabled="rewardsSaving"
              @click="emit('quick-add-starter-set')"
            >
              <Sparkles :size="14" aria-hidden="true" />
              <span>Add starter set ({{ starterPackCount }})</span>
            </button>
            <button type="button" class="btn btn--secondary btn--sm" @click="emit('start-editing')">
              Add a reward
            </button>
          </div>
        </div>
        <p class="reward-shop__starter-sub">Calm &amp; rest</p>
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
      </div>

      <div v-else-if="!displayedRewards.length" class="reward-shop__empty-filtered">
        <p>{{ emptyFilterCopy }}</p>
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
            <!-- Goal-Gradient restraint: progress bar renders strictly on locked rewards -->
            <progress
              v-if="!canAffordReward(reward)"
              class="reward-catalog-progress"
              :value="rewardClampedValue(reward)"
              :max="Math.max(1, Number(reward.cost) || 1)"
              :aria-label="'Progress toward ' + reward.item"
            />
          </div>

          <div class="reward-catalog-card-footer">
            <p v-if="canAffordReward(reward) && pendingRedeemKey !== rewardKey(reward)" class="reward-catalog-balance mono-num">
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

    <details v-if="rewardLedger.length > 0" class="reward-shop__history">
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
  color: var(--ink-1);
}

/* Inverted Charcoal-Obsidian Apple Wallet Pass */
.reward-pass {
  position: relative;
  display: grid;
  gap: 1.25rem;
  padding: clamp(1.35rem, 3.6vw, 2rem);
  border: 1px solid var(--hairline-inverted);
  border-radius: var(--radius-hero);
  background: var(--surface-inverted);
  color: var(--ink-on-inverted);
  box-shadow: var(--card-elev-2);
  overflow: hidden;
}

.reward-pass__sheen {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    125deg,
    color-mix(in srgb, var(--accent-lime) 10%, transparent) 0%,
    transparent 42%,
    color-mix(in srgb, var(--accent-olive) 14%, transparent) 100%
  );
  pointer-events: none;
}

.reward-pass__main {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1.25rem;
  align-items: end;
}

@media (min-width: 720px) {
  .reward-pass__main {
    grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
    gap: 2rem;
  }
}

.reward-shop__balance-main {
  display: grid;
  gap: 0.45rem;
  min-width: 0;
}

.reward-pass__brand-row {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
}

.reward-pass__mark {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: var(--accent-lime);
  color: var(--accent-ink);
  flex-shrink: 0;
}

.reward-shop__label {
  margin: 0;
  color: var(--ink-muted-inverted);
  font-size: 0.875rem;
  font-weight: 550;
}

.reward-shop__value {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
}

.reward-shop__value strong {
  font-family: var(--font-mono);
  font-size: clamp(2.5rem, 6vw, 3.75rem);
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.04em;
  color: var(--ink-on-inverted);
  font-variant-numeric: tabular-nums;
}

.reward-shop__value span {
  font-size: 1rem;
  font-weight: 550;
  color: var(--ink-muted-inverted);
}

.reward-shop__earned-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  width: fit-content;
  padding: 0.28rem 0.7rem;
  border-radius: 999px;
  border: 1px solid var(--hairline-inverted);
  background: color-mix(in srgb, var(--ink-on-inverted) 7%, transparent);
  color: var(--ink-on-inverted);
  font-size: 0.8rem;
  font-weight: 550;
}

/* Right-aligned single-axis ledger summary */
.reward-pass__ledger {
  margin: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.75rem 1rem;
  padding-top: 1rem;
  border-top: 1px solid var(--hairline-inverted);
}

@media (min-width: 720px) {
  .reward-pass__ledger {
    padding-top: 0;
    padding-left: 1.5rem;
    border-top: 0;
    border-left: 1px solid var(--hairline-inverted);
  }
}

.reward-pass__metric {
  min-width: 0;
}

.reward-pass__metric dt {
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--ink-muted-inverted);
}

.reward-pass__metric dd {
  margin: 0.2rem 0 0;
  font-family: var(--font-mono);
  font-size: 1.2rem;
  font-weight: 600;
  color: var(--ink-on-inverted);
  font-variant-numeric: tabular-nums;
}

.reward-pass__split {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  gap: 0.9rem;
  padding-top: 0.65rem;
  border-top: 1px solid var(--hairline-inverted);
  font-size: 0.78rem;
  color: var(--ink-muted-inverted);
}

/* Slim footer strip for Pinned / Next target */
.reward-shop__target {
  position: relative;
  z-index: 1;
  display: grid;
  gap: 0.5rem;
  padding-top: 0.95rem;
  border-top: 1px solid var(--hairline-inverted);
  min-width: 0;
}

.reward-shop__target-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.35rem 1rem;
}

.reward-shop__target-label {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--ink-on-inverted);
  overflow-wrap: anywhere;
}

.reward-shop__target-star {
  color: var(--accent-lime);
  fill: currentColor;
  flex-shrink: 0;
}

.reward-shop__target small {
  margin: 0;
  font-size: 0.8rem;
  color: var(--ink-muted-inverted);
}

.reward-pass__bar {
  width: 100%;
  height: 5px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ink-on-inverted) 14%, transparent);
  overflow: hidden;
}

.reward-pass__bar-fill {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: 999px;
  background: var(--accent-lime);
  transform-origin: left center;
  transition: transform 0.32s ease-out;
}

/* Receipt confirmation banner */
.reward-receipt {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-top: 1rem;
  padding: 0.85rem 1rem;
  border: 1px solid var(--hairline-strong);
  border-radius: var(--radius-card);
  background: var(--surface-1);
  color: var(--ink-1);
  box-shadow: var(--card-elev-1);
}

.reward-receipt__badge {
  position: relative;
  display: inline-grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 999px;
  background: var(--accent-lime);
  color: var(--accent-ink);
  flex-shrink: 0;
}

.reward-receipt__halo {
  position: absolute;
  inset: 0;
  color: var(--accent-olive);
  opacity: 0;
  animation: reward-halo-pulse 900ms ease-out 1;
}

@keyframes reward-halo-pulse {
  0% {
    transform: scale(0.86);
    opacity: 0.8;
  }
  100% {
    transform: scale(1.42);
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
  color: var(--ink-2);
  font-weight: 550;
}

.reward-receipt__dismiss {
  display: inline-grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ink-2);
  cursor: pointer;
  flex-shrink: 0;
}

.reward-receipt__dismiss:hover {
  background: var(--surface-2);
  color: var(--ink-1);
}

/* Catalog header & filters */
.reward-shop .rewards-catalog-section,
.rewards-editor-card {
  margin-top: 1.75rem;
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
  font-size: 1.375rem;
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: -0.025em;
  color: var(--ink-1);
  overflow-wrap: break-word;
  min-width: 0;
}

.reward-shop .reward-vault-edit-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 44px;
  padding: 0 0.95rem;
  border: 1px solid var(--hairline-strong);
  border-radius: var(--radius-row);
  background: var(--surface-1);
  color: var(--ink-1);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.12s ease;
}

.reward-shop .reward-vault-edit-btn:hover {
  background: var(--surface-2);
  border-color: var(--ink-1);
}

.reward-shop .reward-vault-edit-btn:active {
  transform: scale(0.98);
}

.reward-shop__filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.9rem;
  margin-bottom: 1.1rem;
}

.reward-filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  min-height: 44px;
  padding: 0 0.95rem;
  border: 1px solid var(--hairline);
  border-radius: 999px;
  background: var(--surface-1);
  color: var(--ink-2);
  font: inherit;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease, transform 0.12s ease;
}

.reward-filter-chip:hover {
  border-color: var(--hairline-strong);
  color: var(--ink-1);
}

.reward-filter-chip:active {
  transform: scale(0.97);
}

.reward-filter-chip.is-active {
  border-color: var(--accent-olive);
  background: var(--accent-lime);
  color: var(--accent-ink);
}

.reward-filter-chip__count {
  padding: 0.08rem 0.44rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ink-1) 8%, transparent);
  color: currentColor;
  font-size: 0.74rem;
  font-variant-numeric: tabular-nums;
}

/* Empty & filtered states */
.reward-shop__empty-card,
.reward-shop__empty-filtered {
  display: grid;
  justify-items: start;
  gap: 0.85rem;
  padding: 1.25rem;
  border: 1px solid var(--hairline);
  border-radius: var(--radius-card);
  background: var(--surface-1);
}

.reward-shop__empty-head {
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 1rem;
}

.reward-shop__empty,
.reward-shop__empty-filtered p {
  margin: 0;
  color: var(--ink-2);
}

.reward-shop__empty-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.reward-starter-pack-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 44px;
  background: var(--accent-lime);
  color: var(--accent-ink);
  border: 1px solid var(--accent-olive);
}

.reward-shop__starter-sub {
  margin: 0.25rem 0 0;
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--ink-3);
}

.reward-shop__starters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.reward-starter-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.38rem;
  min-height: 44px;
  padding: 0 0.9rem;
  border: 1px solid var(--hairline);
  border-radius: 999px;
  background: var(--canvas);
  color: var(--ink-1);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 550;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.reward-starter-chip:hover:not(:disabled) {
  background: var(--surface-2);
  border-color: var(--hairline-strong);
}

.reward-starter-chip:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.reward-starter-chip__cost {
  color: var(--ink-3);
  font-size: 0.78rem;
}

/* Flat Hairline Catalog Grid */
.reward-shop .rewards-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.9rem;
}

@media (min-width: 640px) {
  .reward-shop .rewards-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.reward-shop .reward-catalog-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 1rem;
  padding: 1.1rem;
  border: 1px solid var(--hairline);
  border-radius: var(--radius-card);
  background: var(--surface-1);
  color: var(--ink-1);
  transition: transform 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease;
}

.reward-shop .reward-catalog-card:hover {
  transform: translateY(-1px);
  border-color: var(--hairline-strong);
  box-shadow: var(--card-elev-1);
}

.reward-catalog-card--pulsing {
  animation: reward-redeem-pop 380ms cubic-bezier(0.16, 1, 0.3, 1);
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
  gap: 0.7rem;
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
  background: var(--surface-2);
  color: var(--ink-2);
  flex-shrink: 0;
}

.reward-catalog-card--affordable .reward-catalog-icon {
  background: color-mix(in srgb, var(--accent-lime) 30%, var(--surface-2));
  color: var(--accent-ink);
}

.reward-kind-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.18rem 0.52rem;
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--ink-2);
  font-size: 0.74rem;
  font-weight: 550;
}

.reward-catalog-cost-pill {
  padding: 0.18rem 0.52rem;
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--ink-1);
  font-size: 0.76rem;
  font-weight: 600;
}

.reward-catalog-status-pill {
  margin-left: auto;
  padding: 0.18rem 0.55rem;
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--ink-2);
  font-size: 0.74rem;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}

.reward-catalog-status-pill.is-ready {
  background: var(--accent-lime);
  color: var(--accent-ink);
}

.reward-favorite-btn {
  display: inline-grid;
  place-items: center;
  width: 44px;
  height: 44px;
  margin: -0.5rem -0.5rem -0.5rem 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ink-3);
  cursor: pointer;
  flex-shrink: 0;
  transition: color 0.15s ease, background-color 0.15s ease, transform 0.12s ease;
}

.reward-favorite-btn:hover:not(:disabled) {
  background: var(--surface-2);
  color: var(--cat-nutrition-ink);
}

.reward-favorite-btn.is-favorite {
  color: var(--cat-nutrition-ink);
}

.reward-favorite-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.reward-shop .reward-catalog-item-name {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.05rem;
  font-weight: 650;
  line-height: 1.3;
  color: var(--ink-1);
  overflow-wrap: anywhere;
}

/* Goal-Gradient progress bar (locked rewards only) */
.reward-catalog-progress {
  appearance: none;
  display: block;
  width: 100%;
  height: 5px;
  border: 0;
  border-radius: 999px;
  background: var(--surface-2);
  overflow: hidden;
}

.reward-catalog-progress::-webkit-progress-bar {
  border-radius: 999px;
  background: var(--surface-2);
}

.reward-catalog-progress::-webkit-progress-value {
  border-radius: 999px;
  background: var(--accent-olive);
}

.reward-catalog-progress::-moz-progress-bar {
  border-radius: 999px;
  background: var(--accent-olive);
}

.reward-catalog-card-footer {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.reward-catalog-balance {
  margin: 0;
  color: var(--ink-3);
  font-size: 0.78rem;
  font-weight: 500;
}

.reward-shop .reward-redeem-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  width: 100%;
  min-height: 44px;
  border-radius: var(--radius-row);
  font-size: 0.875rem;
  font-weight: 650;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.12s ease;
}

.reward-shop .reward-redeem-btn--affordable {
  background: var(--accent-lime);
  border: 1px solid var(--accent-olive);
  color: var(--accent-ink);
}

.reward-shop .reward-redeem-btn--affordable:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent-lime) 85%, var(--accent-olive));
}

.reward-shop .reward-redeem-btn--affordable:active:not(:disabled) {
  transform: scale(0.98);
}

.reward-shop .reward-redeem-btn--locked {
  background: var(--surface-2);
  border: 1px solid var(--hairline);
  color: var(--ink-3);
  cursor: not-allowed;
  opacity: 1;
}

/* Inline 2-step confirmation */
.reward-confirm-box {
  display: grid;
  gap: 0.55rem;
  padding-top: 0.65rem;
  border-top: 1px solid var(--hairline);
}

.reward-confirm-box__text {
  margin: 0;
  font-size: 0.84rem;
  line-height: 1.4;
  color: var(--ink-1);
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

.reward-confirm-btn {
  background: var(--accent-lime);
  color: var(--accent-ink);
  border: 1px solid var(--accent-olive);
}

/* Editor */
.rewards-editor-card {
  padding: clamp(1.1rem, 3vw, 1.5rem);
  border: 1px solid var(--hairline);
  border-radius: var(--radius-card);
  background: var(--surface-1);
}

.rewards-editor-delete-btn {
  min-width: 44px;
  min-height: 44px;
}

.rewards-editor-kind-group {
  display: inline-flex;
  gap: 0.35rem;
}

.reward-kind-chip {
  min-height: 44px;
  padding: 0 0.8rem;
  border: 1px solid var(--hairline);
  border-radius: 999px;
  background: var(--canvas);
  color: var(--ink-2);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
}

.reward-kind-chip.is-active {
  border-color: var(--accent-olive);
  background: var(--accent-lime);
  color: var(--accent-ink);
}

/* Single-axis Redemption History */
.reward-shop__history {
  margin-top: 1.75rem;
  border-top: 1px solid var(--hairline);
}

.reward-shop__history summary {
  min-height: 44px;
  padding: 0.85rem 0;
  color: var(--ink-1);
  font-weight: 650;
  cursor: pointer;
}

.reward-ledger-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.75rem 1rem;
  margin: 0.25rem 0 0.9rem;
  padding: 0.85rem 0;
  border-top: 1px solid var(--hairline);
  border-bottom: 1px solid var(--hairline);
}

.reward-ledger-summary__cell {
  min-width: 0;
}

.reward-ledger-summary__cell dt {
  font-size: 0.76rem;
  color: var(--ink-3);
  font-weight: 550;
}

.reward-ledger-summary__cell dd {
  margin: 0.15rem 0 0;
  font-family: var(--font-mono);
  font-size: 1rem;
  font-weight: 650;
  color: var(--ink-1);
}

.reward-ledger-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.reward-ledger-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.75rem 0;
  border-bottom: 1px solid var(--hairline);
}

.reward-ledger-row-left {
  display: grid;
  gap: 0.12rem;
  min-width: 0;
  overflow-wrap: anywhere;
}

.reward-ledger-item-title {
  font-size: 0.92rem;
  font-weight: 550;
  color: var(--ink-1);
}

.reward-ledger-date {
  font-size: 0.78rem;
  color: var(--ink-3);
}

.reward-ledger-cost {
  flex-shrink: 0;
  white-space: nowrap;
  font-family: var(--font-mono);
  font-size: 0.88rem;
  font-weight: 600;
  color: var(--ink-2);
}

.reward-shop__more {
  margin-block-start: 12px;
  min-height: 44px;
}

.reward-shop :is(button, input, summary, .reward-ledger-row):focus-visible {
  outline: 2px solid var(--ink-1);
  outline-offset: 2px;
}

.reward-pass :is(button, a):focus-visible {
  outline: 2px solid var(--accent-lime);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .reward-pass__bar-fill,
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
