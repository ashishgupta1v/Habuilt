<script setup>
import { computed } from 'vue';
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
  activeRewards: { type: Array, default: () => [] },
  rewardLedger: { type: Array, default: () => [] },
  isRedeeming: { type: Boolean, default: false },
  isClaimedThisMonth: { type: Function, required: true },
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
        <p class="rewards-editor-hint">Choose a name and point cost for each reward.</p>
      </div>

      <div class="rewards-editor-list">
        <div
          v-for="(reward, index) in rewardsDraft"
          :key="reward.id || `reward-draft-${index}`"
          class="rewards-editor-row"
        >
          <div class="rewards-editor-row-meta">
            <input
              v-model="reward.type"
              type="text"
              maxlength="24"
              placeholder="Tier (Daily, Weekly...)"
              class="rewards-editor-type-input"
              aria-label="Reward Tier"
            />
            <div class="rewards-editor-cost-wrap">
              <input
                v-model.number="reward.cost"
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
              @click="emit('remove-draft-reward', index)"
              title="Delete reward"
              aria-label="Delete reward"
            >
              <Trash2 class="icon-xs" />
            </button>
          </div>
          <div class="rewards-editor-row-main">
            <input
              v-model="reward.item"
              type="text"
              maxlength="100"
              placeholder="Reward name"
              class="rewards-editor-name-input"
              aria-label="Reward Name"
            />
          </div>
        </div>
      </div>

      <div class="rewards-editor-actions">
        <div class="rewards-editor-actions-left">
            <button type="button" class="btn btn--secondary btn--sm" @click="emit('add-draft-reward')">
              <Plus class="icon-xs" aria-hidden="true" /> <span>Add reward</span>
            </button>
            <button type="button" class="btn btn--secondary btn--sm" @click="emit('restore-default-rewards')">
              <RotateCcw class="icon-xs" aria-hidden="true" /> <span>Restore defaults</span>
            </button>
        </div>
        <div class="rewards-editor-actions-right">
          <button type="button" class="btn btn--secondary btn--sm" @click="emit('cancel-editing')">Cancel</button>
          <button type="button" class="btn btn--primary-action btn--sm" @click="emit('save-rewards')">
            <Check class="icon-xs" aria-hidden="true" /> <span>Save rewards</span>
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
          :class="{
            'reward-catalog-card--claimed': isClaimedThisMonth(reward.id),
            'reward-catalog-card--affordable': canAffordReward(reward) && !isClaimedThisMonth(reward.id),
          }"
        >
          <div class="reward-catalog-card-body">
            <div class="reward-catalog-card-tag-row">
              <span class="reward-shop__kind">{{ reward.type }}</span>
              <span class="reward-catalog-cost-pill mono-num">{{ reward.cost }} points</span>
            </div>
            <h3 class="reward-catalog-item-name">{{ reward.item }}</h3>
          </div>

          <div class="reward-catalog-card-footer">
            <button
              type="button"
              class="btn reward-redeem-btn"
              :class="{
                'reward-redeem-btn--claimed': isClaimedThisMonth(reward.id),
                'reward-redeem-btn--affordable': canAffordReward(reward) && !isClaimedThisMonth(reward.id),
                'reward-redeem-btn--locked': !canAffordReward(reward) && !isClaimedThisMonth(reward.id),
              }"
              :disabled="isRedeeming || isClaimedThisMonth(reward.id) || !canAffordReward(reward)"
              @click="emit('redeem-reward', reward)"
            >
              <Check v-if="isClaimedThisMonth(reward.id)" class="icon-xs" />
              <span v-if="isClaimedThisMonth(reward.id)">Claimed</span>
              <span v-else-if="isRedeeming">Saving…</span>
              <template v-else-if="canAffordReward(reward)">Redeem <ArrowUpRight :size="15" aria-hidden="true" /></template>
              <span v-else>{{ reward.cost - availableWallet }} more points needed</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <details class="reward-shop__history" v-if="rewardLedger.length > 0">
      <summary>Redemption history · {{ rewardLedger.length }}</summary>

      <div class="reward-ledger-list">
        <div
          v-for="entry in rewardLedger.slice(0, 10)"
          :key="entry.id"
          class="reward-ledger-row"
        >
          <div class="reward-ledger-row-left">
            <span class="reward-ledger-item-title">{{ entry.item }}</span>
            <span class="reward-ledger-date">{{ entry.claimed_at }}</span>
          </div>
          <span class="reward-ledger-cost mono-num">-{{ entry.cost }} pts</span>
        </div>
      </div>
    </details>
  </div>
</template>

<style scoped>
.reward-shop { color: #0c110d; }
.reward-shop__balance { display: flex; align-items: end; justify-content: space-between; flex-wrap: wrap; gap: 1.25rem 2rem; padding: clamp(1.15rem, 4vw, 2rem); border: 1px solid #d5dec3; border-radius: 18px; background: #edf2e4; }
.reward-shop__balance p, .reward-shop__target small, .reward-shop__empty, .reward-shop__kind { margin: 0; color: #50594b; }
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
.reward-shop :is(button, input, summary):focus-visible { outline: 2px solid #435a1e; outline-offset: 2px; }
</style>
