<script setup>
import { computed, nextTick, ref } from 'vue';
import {
  Edit3,
  Trash2,
  RotateCcw,
  Check,
  Plus,
  ArrowUpRight,
} from 'lucide-vue-next';

const props = defineProps({
  availableWallet: { type: Number, default: 0 },
  monthlyTotalEarned: { type: Number, default: 0 },
  rewardsEditing: { type: Boolean, default: false },
  rewardsDraft: { type: Array, default: () => [] },
  rewardsSaving: { type: Boolean, default: false },
  rewardSaveError: { type: String, default: '' },
  activeRewards: { type: Array, default: () => [] },
  rewardLedger: { type: Array, default: () => [] },
  isRedeeming: { type: Boolean, default: false },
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
]);

const nextMilestoneReward = computed(() => {
  const higherRewards = (props.activeRewards || [])
    .filter((r) => (Number(r.cost) || 0) > props.availableWallet)
    .sort((a, b) => (Number(a.cost) || 0) - (Number(b.cost) || 0));

  return higherRewards[0] || null;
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
      <div>
        <p>Available to spend</p>
        <div class="reward-shop__value"><strong>{{ availableWallet }}</strong> <span>points</span></div>
        <p>{{ monthlyTotalEarned }} earned this month</p>
      </div>
      <div v-if="nextMilestoneReward" class="reward-shop__target">
        <span>{{ nextMilestoneReward.item }}</span>
        <progress :value="Math.max(0, availableWallet)" :max="nextMilestoneReward.cost" :aria-label="'Points toward ' + nextMilestoneReward.item" />
        <small>{{ nextMilestoneReward.cost - availableWallet }} points to go</small>
      </div>
    </section>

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

      <p v-if="!activeRewards.length" class="reward-shop__empty">Add a reward you’ll look forward to.</p>
      <div v-else class="rewards-grid">
        <div
          v-for="reward in activeRewards"
          :key="reward.id || reward.item"
          class="reward-catalog-card"
          :class="{ 'reward-catalog-card--affordable': canAffordReward(reward) }"
        >
          <div class="reward-catalog-card-body">
            <div class="reward-catalog-card-tag-row">
              <span class="reward-catalog-cost-pill mono-num">{{ reward.cost }} points</span>
            </div>
            <h3 class="reward-catalog-item-name">{{ reward.item }}</h3>
          </div>

          <div class="reward-catalog-card-footer">
            <button
              type="button"
              class="btn reward-redeem-btn"
              :class="{
                'reward-redeem-btn--affordable': canAffordReward(reward),
                'reward-redeem-btn--locked': !canAffordReward(reward),
              }"
              :disabled="isRedeeming || !canAffordReward(reward)"
              @click="emit('redeem-reward', reward)"
            >
              <span v-if="isRedeeming">Saving…</span>
              <template v-else-if="canAffordReward(reward)">Redeem <ArrowUpRight :size="15" aria-hidden="true" /></template>
              <span v-else>{{ reward.cost - availableWallet }} more points needed</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <details class="reward-shop__history" v-if="rewardLedger.length > 0">
      <summary>Redemption history · {{ rewardLedger.length }}</summary>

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
.reward-shop { color: #0c110d; }
.reward-ledger-list { margin: 0; padding: 0; list-style: none; }
.reward-ledger-row-left { min-width: 0; overflow-wrap: anywhere; }
.reward-ledger-cost { flex-shrink: 0; white-space: nowrap; }
.reward-shop__balance { display: flex; align-items: end; justify-content: space-between; flex-wrap: wrap; gap: 1.25rem 2rem; padding: clamp(1.15rem, 4vw, 2rem); border: 1px solid #d5dec3; border-radius: 18px; background: #edf2e4; }
.reward-shop__balance p, .reward-shop__target small, .reward-shop__empty { margin: 0; color: #50594b; }
.reward-shop__value { display: flex; align-items: baseline; gap: .45rem; margin: .2rem 0; }
.reward-shop__value strong { font: 800 clamp(2.5rem, 7vw, 4.25rem)/1 var(--font-display, Urbanist, sans-serif); letter-spacing: -.035em; }
.reward-shop__value span, .reward-shop__target > span { font-weight: 650; }
.reward-shop__target { display: grid; gap: .35rem; flex: 0 1 13rem; min-width: min(100%, 10rem); overflow-wrap: anywhere; }
.reward-shop__target progress { width: 100%; height: .55rem; accent-color: #607630; }
.reward-shop .rewards-catalog-section, .rewards-editor-card { margin-top: 1.5rem; }
.reward-shop .rewards-catalog-title { margin: 0; font: 750 1.45rem/1.1 var(--font-display, Urbanist, sans-serif); letter-spacing: -.025em; }
.reward-shop .rewards-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr)); }
.reward-shop .reward-catalog-card { border: 1px solid #dce1d3; border-radius: 14px; background: #fff; box-shadow: none; }
.reward-shop .reward-catalog-item-name { color: #0c110d; overflow-wrap: anywhere; }
.reward-shop .reward-redeem-btn { min-height: 44px; }
.reward-shop .reward-redeem-btn--affordable { background: #d9f27a; color: #0c110d; }
.reward-shop .reward-redeem-btn--locked { color: #50594b; opacity: 1; }
.reward-shop .reward-vault-edit-btn { min-height: 44px; }
.reward-shop__history { margin-top: 1.5rem; border-top: 1px solid #dce1d3; }
.reward-shop__history summary { min-height: 44px; padding: .8rem 0; color: #354427; font-weight: 650; cursor: pointer; }
.reward-shop__more { margin-block-start: 12px; min-height: 44px; }
.reward-shop :is(button, input, summary, .reward-ledger-row):focus-visible { outline: 2px solid #435a1e; outline-offset: 2px; }
</style>
