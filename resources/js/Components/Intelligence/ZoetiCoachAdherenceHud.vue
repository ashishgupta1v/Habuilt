<script setup>
import { ref, computed, onMounted, onUnmounted, useId, watch } from 'vue';
import {
  Activity,
  Flame,
  Award,
  ShieldCheck,
  CheckCircle2,
  ExternalLink,
  Layers,
  AlertCircle,
  MessageSquare,
} from 'lucide-vue-next';
import {
  fetchZoetiCoachAdherence,
  getZoetiCoachConnection,
  getZoetiCoachQueueCount,
  saveZoetiCoachConnection,
} from '@/lib/zoetiCoachBridge';

const props = defineProps({
  isAshish: { type: Boolean, default: false },
  isJyoti: { type: Boolean, default: false },
  userId: { type: String, default: '' },
  displayName: { type: String, default: 'Member' },
  currentDay: { type: Number, default: 1 },
  consistencyScore: { type: Number, default: 0 },
  systemStreak: { type: Object, default: () => ({ current: 0, longest: 0 }) },
  todayCompletedCount: { type: Number, default: 0 },
  todayScheduledCount: { type: Number, default: 0 },
  todayHabits: { type: Array, default: () => [] },
});

const rawTelemetry = ref(null);
const coachConnected = ref(false);
const lastSyncedAt = ref(null);
const tabs = [
  { id: 'overview', label: 'Today', icon: Activity },
  { id: 'clinical', label: 'Today’s list', icon: Layers },
  { id: 'milestones', label: 'Milestones', icon: Award },
];
const activeTab = ref(tabs[0].id);
const tabGroupId = useId();

function navigateTabs(event) {
  const buttons = Array.from(event.currentTarget.querySelectorAll('[role="tab"]'));
  const index = buttons.indexOf(event.target);
  if (index < 0) return;
  let next;
  if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
  else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = tabs.length - 1;
  else return;
  event.preventDefault();
  activeTab.value = tabs[next].id;
  buttons[next].focus();
}

const currentTime = ref(new Date());
const pendingQueueCount = ref(getZoetiCoachQueueCount());
const sharing = ref(null);
const sharingBusy = ref(false);
const sharingError = ref('');
let sharingRequest = 0;
let clockTimer = null;
let isRefreshing = false;
let refreshQueued = false;

const participantId = computed(() => {
  const id = String(props.userId || '').trim();
  if (!id || id === 'guest') return '';
  return id;
});

const participantName = computed(() => {
  if (rawTelemetry.value?.name) return rawTelemetry.value.name;
  return props.displayName || 'Member';
});

const isLiveConnected = computed(() => coachConnected.value);
const adherenceRate = computed(() => Math.min(100, Math.max(0, Math.round(Number(props.consistencyScore) || 0))));
const currentStreak = computed(() => Number(props.systemStreak?.current || 0));
const bestStreak = computed(() => Number(props.systemStreak?.longest || props.systemStreak?.current || 0));
const totalEventsInWindow = computed(() => Number(props.todayCompletedCount || 0));

const eventBreakdown = computed(() => {
  const completed = Number(props.todayCompletedCount) || 0;
  const scheduled = Number(props.todayScheduledCount) || 0;
  return {
    completed,
    unmarked: Math.max(0, scheduled - completed),
  };
});

const activeChannel = computed(() => {
  if (rawTelemetry.value?.channel) {
    return String(rawTelemetry.value.channel).toUpperCase();
  }
  return 'HABUILT CLOUD';
});

const dayUnit = (count) => (count === 1 ? 'day' : 'days');

const milestones = computed(() => {
  const achieved = rawTelemetry.value?.achieved_milestones || [];
  const hasMilestone = (key) => achieved.includes(key);
  const adherenceUnlocked = hasMilestone('high_adherence_club_80') || adherenceRate.value >= 80;
  const streakUnlocked = currentStreak.value >= 7;

  return [
    {
      id: 'high_adherence_80',
      title: '80% consistency',
      desc: adherenceUnlocked
        ? 'Kept at least 80% of days in this check-in window.'
        : `Currently ${adherenceRate.value}% of scheduled check-ins kept.`,
      icon: Award,
      unlocked: adherenceUnlocked,
    },
    {
      id: 'streak_7',
      title: '7-day streak',
      desc: streakUnlocked
        ? 'Kept at least one habit 7 days in a row.'
        : `${currentStreak.value} of 7 consecutive days kept so far.`,
      icon: Flame,
      unlocked: streakUnlocked,
    },
    {
      id: 'habit_cloud_verified',
      title: 'Coach forwarder',
      desc: 'Active when the optional ZoetiCoach forwarder accepts a check-in.',
      icon: ShieldCheck,
      unlocked: isLiveConnected.value,
    },
  ];
});

const checkInRows = computed(() => {
  const day = Number(props.currentDay) || 0;
  return (props.todayHabits || []).map((habit) => {
    const days = Array.isArray(habit?.completed_days) ? habit.completed_days.map(Number) : [];
    const name = String(habit?.name || 'Habit').replace(/^\d{1,2}:\d{2}\s*/, '').trim() || 'Habit';
    return {
      id: String(habit?.id || name),
      name,
      kept: day > 0 && days.includes(day),
    };
  });
});

const syncAdherence = async () => {
  if (isRefreshing) {
    refreshQueued = true;
    return;
  }
  isRefreshing = true;
  const owner = participantId.value;
  const request = sharingRequest;

  try {
    const data = await fetchZoetiCoachAdherence(owner, 30);
    if (owner !== participantId.value || request !== sharingRequest) return;
    if (data && data.skipped !== true) {
      coachConnected.value = true;
      rawTelemetry.value = data;
      lastSyncedAt.value = new Date();
    } else {
      coachConnected.value = false;
      rawTelemetry.value = {
        name: participantName.value,
        external_participant_id: participantId.value,
        channel: 'habuilt_local',
        evaluation_window_days: 30,
        adherence_rate_pct: props.consistencyScore,
        current_streak: props.systemStreak?.current || 0,
        best_streak: props.systemStreak?.longest || props.systemStreak?.current || 0,
        total_events_in_window: props.todayCompletedCount,
        breakdown_by_event: { habit_completed: props.todayCompletedCount, habit_unmarked: 0 },
        achieved_milestones: props.consistencyScore >= 80 ? ['high_adherence_club_80'] : [],
        regulatory_notice: 'Counted from your check-ins on this device.',
        isFallback: true,
      };
      lastSyncedAt.value = null;
    }
  } catch (err) {
    console.debug('[ZoetiCoach HUD] Telemetry sync note:', err);
  } finally {
    isRefreshing = false;
    if (refreshQueued) {
      refreshQueued = false;
      void syncAdherence();
    }
  }
};

const loadSharing = async () => {
  const owner = participantId.value;
  if (!owner || sharingBusy.value) return;
  sharingBusy.value = true;
  sharingError.value = '';
  try {
    const result = await getZoetiCoachConnection(owner);
    if (owner === participantId.value) sharing.value = result;
  } catch {
    if (owner === participantId.value) sharingError.value = 'Couldn’t check sharing. Try again.';
  } finally {
    if (owner === participantId.value) sharingBusy.value = false;
  }
};

const updateSharing = async () => {
  const owner = participantId.value;
  if (!owner || !sharing.value || sharingBusy.value) return;
  sharingBusy.value = true;
  sharingError.value = '';
  try {
    const result = await saveZoetiCoachConnection(owner, !sharing.value.enabled);
    if (owner !== participantId.value) return;
    sharingRequest++;
    sharing.value = result;
    pendingQueueCount.value = getZoetiCoachQueueCount();
    if (!result.enabled) {
      rawTelemetry.value = null;
      coachConnected.value = false;
      lastSyncedAt.value = null;
    }
    void syncAdherence();
  } catch {
    if (owner === participantId.value) sharingError.value = 'Couldn’t update sharing. Try again.';
  } finally {
    if (owner === participantId.value) sharingBusy.value = false;
  }
};

const openZoetiCoachPortal = () => {
  window.open('https://zoeticoach.com', '_blank', 'noopener,noreferrer');
};

const formatRelativeTime = (date) => {
  const diffSec = Math.floor((currentTime.value - date) / 1000);
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const handleQueueChange = (event) => {
  pendingQueueCount.value = event?.detail?.queueCount ?? event?.detail?.pendingCount ?? getZoetiCoachQueueCount();
};

watch([participantId, () => props.todayCompletedCount], syncAdherence);
watch(participantId, () => {
  sharingRequest++;
  sharing.value = null;
  sharingBusy.value = false;
  sharingError.value = '';
  rawTelemetry.value = null;
  coachConnected.value = false;
  lastSyncedAt.value = null;
  pendingQueueCount.value = getZoetiCoachQueueCount();
});

onMounted(() => {
  clockTimer = setInterval(() => {
    currentTime.value = new Date();
  }, 60000);

  if (typeof window !== 'undefined') {
    window.addEventListener('online', syncAdherence);
    window.addEventListener('zoeticoach:event-synced', syncAdherence);
    window.addEventListener('zoeticoach:event-queued', handleQueueChange);
    window.addEventListener('zoeticoach:queue-flushed', handleQueueChange);
  }

  syncAdherence();
});

onUnmounted(() => {
  refreshQueued = false;
  if (clockTimer) clearInterval(clockTimer);
  if (typeof window !== 'undefined') {
    window.removeEventListener('online', syncAdherence);
    window.removeEventListener('zoeticoach:event-synced', syncAdherence);
    window.removeEventListener('zoeticoach:event-queued', handleQueueChange);
    window.removeEventListener('zoeticoach:queue-flushed', handleQueueChange);
  }
});
</script>

<template>
  <section class="consistency-card" aria-label="Your check-ins">
    <header class="consistency-head">
      <div>
        <h2 class="consistency-title">Your check-ins</h2>
        <p class="consistency-sub">Counted from the habits saved on your account.</p>
      </div>
      <div class="consistency-tabs" role="tablist" aria-label="Check-in views" @keydown="navigateTabs">
        <button
          v-for="tab in tabs"
          :id="tabGroupId + '-tab-' + tab.id"
          :key="tab.id"
          type="button"
          role="tab"
          class="consistency-tab"
          :class="[`consistency-tab--${tab.id}`, { 'consistency-tab--active': activeTab === tab.id }]"
          :aria-label="tab.label"
          :aria-controls="tabGroupId + '-panel-' + tab.id"
          :aria-selected="activeTab === tab.id"
          :tabindex="activeTab === tab.id ? 0 : -1"
          @click="activeTab = tab.id"
        >
          <component :is="tab.icon" :size="15" class="consistency-tab__icon" aria-hidden="true" />
          <span>{{ tab.label }}</span>
          <span v-if="tab.id === 'overview'" class="consistency-tab__count mono-num" aria-hidden="true">
            {{ adherenceRate }}%
          </span>
          <span v-else-if="tab.id === 'milestones'" class="consistency-tab__count mono-num" aria-hidden="true">
            {{ milestones.filter((m) => m.unlocked).length }}/{{ milestones.length }}
          </span>
        </button>
      </div>
    </header>

    <div
      v-show="activeTab === 'overview'"
      :id="tabGroupId + '-panel-overview'"
      class="consistency-pane"
      role="tabpanel"
      :aria-labelledby="tabGroupId + '-tab-overview'"
      tabindex="0"
    >
      <dl class="consistency-metrics">
        <div class="consistency-metric consistency-metric--adherence">
          <dt>Recent adherence</dt>
          <dd class="consistency-metric__value mono-num">{{ adherenceRate }}%</dd>
          <dd class="consistency-metric__detail">
            <progress
              class="consistency-track"
              :value="adherenceRate"
              max="100"
              aria-label="Recent adherence percentage"
            />
            <span>Kept {{ todayCompletedCount }} of {{ todayScheduledCount }} today</span>
          </dd>
        </div>

        <div class="consistency-metric consistency-metric--streak">
          <dt>Current streak</dt>
          <dd class="consistency-metric__value mono-num">{{ currentStreak }} {{ dayUnit(currentStreak) }}</dd>
          <dd class="consistency-metric__detail">Best record: {{ bestStreak }} {{ dayUnit(bestStreak) }}</dd>
        </div>

        <div class="consistency-metric consistency-metric--events">
          <dt>Today’s check-ins</dt>
          <dd class="consistency-metric__value mono-num">{{ totalEventsInWindow }}</dd>
          <dd class="consistency-metric__detail mono-num">
            {{ eventBreakdown.completed }} kept, {{ eventBreakdown.unmarked }} open
          </dd>
        </div>
      </dl>
    </div>

    <div
      v-show="activeTab === 'clinical'"
      :id="tabGroupId + '-panel-clinical'"
      class="consistency-pane"
      role="tabpanel"
      :aria-labelledby="tabGroupId + '-tab-clinical'"
      tabindex="0"
    >
      <p v-if="checkInRows.length === 0" class="consistency-empty">No habits are scheduled for today.</p>
      <ul v-else class="consistency-list">
        <li v-for="row in checkInRows" :key="row.id" class="consistency-list__row">
          <span class="consistency-list__name">{{ row.name }}</span>
          <span
            class="consistency-status-badge"
            :class="{ 'consistency-status-badge--kept': row.kept }"
          >
            {{ row.kept ? 'Kept' : 'Not yet' }}
          </span>
        </li>
      </ul>
    </div>

    <div
      v-show="activeTab === 'milestones'"
      :id="tabGroupId + '-panel-milestones'"
      class="consistency-pane"
      role="tabpanel"
      :aria-labelledby="tabGroupId + '-tab-milestones'"
      tabindex="0"
    >
      <ul class="consistency-list">
        <li
          v-for="milestone in milestones"
          :key="milestone.id"
          class="consistency-milestone"
          :class="[`consistency-milestone--${milestone.id}`, { 'is-unlocked': milestone.unlocked }]"
        >
          <div class="consistency-milestone__left">
            <span class="consistency-milestone__icon-wrap" aria-hidden="true">
              <component :is="milestone.icon" :size="17" class="consistency-milestone__icon" />
            </span>
            <div class="consistency-milestone__text">
              <strong class="consistency-milestone__title">{{ milestone.title }}</strong>
              <p class="consistency-milestone__desc">{{ milestone.desc }}</p>
            </div>
          </div>
          <span
            class="consistency-status-badge"
            :class="{ 'consistency-status-badge--kept': milestone.unlocked }"
          >
            {{ milestone.unlocked ? 'Unlocked' : 'In progress' }}
          </span>
        </li>
      </ul>
    </div>

    <details :key="participantId" class="consistency-disclosure" @toggle="$event.target.open && loadSharing()">
      <summary class="consistency-disclosure__summary">Coach connection</summary>

      <div class="consistency-disclosure__body">
        <div v-if="participantId" class="consistency-sharing">
          <p class="consistency-sharing__status" role="status">
            {{ sharingBusy ? 'Checking sharing…' : sharing?.enabled ? 'Sharing with ZoetiCoach is on.' : sharing?.available ? 'Sharing with ZoetiCoach is off.' : sharing ? 'ZoetiCoach sharing is unavailable.' : '' }}
          </p>
          <p v-if="sharing?.available || sharing?.enabled" class="consistency-sharing__copy">
            When you connect, ZoetiCoach receives your account ID, habit name and ID, check-in or undo, check-in date, app source, and points when included. Disconnecting stops future sharing. ZoetiCoach may retain information already sent.
          </p>
          <div class="consistency-sharing__controls">
            <button
              v-if="sharing?.available || sharing?.enabled"
              type="button"
              class="consistency-btn consistency-btn--primary"
              :disabled="sharingBusy"
              @click="updateSharing"
            >
              {{ sharing.enabled ? 'Disconnect ZoetiCoach' : 'Connect ZoetiCoach' }}
            </button>
            <button v-if="sharingError && !sharing" type="button" class="consistency-btn" @click="loadSharing">
              Retry
            </button>
          </div>
          <p v-if="sharingError" class="consistency-sharing__error" role="alert">{{ sharingError }}</p>
        </div>

        <p v-if="lastSyncedAt" class="consistency-synced">Last updated {{ formatRelativeTime(lastSyncedAt) }}</p>

        <div class="consistency-actions">
          <a
            href="https://zoeticoach.com/join/vikas"
            target="_blank"
            rel="noopener noreferrer"
            class="consistency-btn"
          >
            <MessageSquare :size="15" aria-hidden="true" />
            <span>Ask Coach</span>
          </a>
          <button
            type="button"
            class="consistency-btn"
            @click="openZoetiCoachPortal"
          >
            <ExternalLink :size="15" aria-hidden="true" />
            <span>ZoetiCoach Hub</span>
          </button>
        </div>

        <details class="consistency-subdisclosure">
          <summary class="consistency-subdisclosure__summary">Connection details</summary>
          <dl class="consistency-details">
            <div class="consistency-details__row">
              <dt>Channel</dt>
              <dd class="mono-num">{{ activeChannel }}</dd>
            </div>
            <div v-if="participantId" class="consistency-details__row">
              <dt>Participant</dt>
              <dd class="mono-num">{{ participantId }}</dd>
            </div>
            <div v-if="pendingQueueCount > 0" class="consistency-details__row">
              <dt>Waiting to send</dt>
              <dd class="mono-num">{{ pendingQueueCount }}</dd>
            </div>
          </dl>
        </details>
      </div>
    </details>

    <footer class="consistency-footer">
      <CheckCircle2 v-if="isLiveConnected" :size="15" aria-hidden="true" />
      <AlertCircle v-else :size="15" aria-hidden="true" />
      <span>Counted from your check-ins.</span>
    </footer>
  </section>
</template>

<style scoped>
.consistency-card {
  --zc-surface: var(--page-bg);
  --zc-card: color-mix(in srgb, var(--surface-card) 94%, var(--page-bg));
  --zc-ink: var(--text-primary);
  --zc-muted: var(--text-secondary);
  --zc-line: var(--surface-border);
  --zc-line-strong: color-mix(in srgb, var(--text-primary) 26%, var(--surface-border));
  --zc-track: color-mix(in srgb, var(--text-primary) 12%, var(--page-bg));
  --zc-focus: var(--semantic-success);
  --zc-accent: var(--accent);
  --zc-accent-hover: color-mix(in srgb, var(--accent) 82%, var(--surface-card));
  --zc-accent-border: color-mix(in srgb, var(--text-primary) 24%, var(--accent));
  --zc-hover: color-mix(in srgb, var(--accent) 16%, var(--zc-card));
  --zc-active: color-mix(in srgb, var(--accent) 28%, var(--zc-card));
  --zc-danger: var(--danger);
  --zc-font-display: var(--font-display);
  --zc-font-base: var(--font-base);
  --zc-radius: 18px;
  --zc-radius-sm: 10px;
  display: grid;
  gap: 1.15rem;
  margin-top: 0.75rem;
  padding: clamp(1.1rem, 3vw, 1.5rem);
  border: 1px solid var(--zc-line);
  border-radius: var(--zc-radius);
  background: var(--zc-card);
  color: var(--zc-ink);
  font-family: var(--zc-font-base);
}

.consistency-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem 1rem;
}

.consistency-title {
  margin: 0;
  font-family: var(--zc-font-display);
  font-size: clamp(1.18rem, 2.6vw, 1.4rem);
  font-weight: 750;
  line-height: 1.15;
  letter-spacing: -0.02em;
  text-wrap: balance;
  min-width: 0;
}

.consistency-sub,
.consistency-empty,
.consistency-milestone__desc,
.consistency-sharing__copy,
.consistency-synced {
  margin: 0.25rem 0 0;
  color: var(--zc-muted);
  font-size: 0.875rem;
  line-height: 1.45;
}

.consistency-tabs {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  padding: 0.25rem;
  border: 1px solid var(--zc-line);
  border-radius: 12px;
  background: var(--zc-surface);
}

.consistency-tab {
  --ct-accent: var(--semantic-success);
  --ct-ink: var(--text-primary);
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 44px;
  padding: 0.4rem 0.75rem;
  border: 1px solid transparent;
  border-radius: 9px;
  background: transparent;
  color: var(--zc-muted);
  font-family: var(--zc-font-base);
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease, transform 0.12s var(--spring-smooth);
}

.consistency-tab--overview {
  --ct-accent: var(--tier-full);
  --ct-ink: var(--tier-full-ink);
}

.consistency-tab--clinical {
  --ct-accent: var(--tier-solid);
  --ct-ink: var(--tier-solid-ink);
}

.consistency-tab--milestones {
  --ct-accent: var(--phase-morning);
  --ct-ink: var(--phase-morning-ink);
}

.consistency-tab__icon {
  color: var(--ct-accent);
}

.consistency-tab:hover:not(.consistency-tab--active) {
  background: color-mix(in srgb, var(--ct-accent) 11%, var(--surface-card));
  color: var(--zc-ink);
}

.consistency-tab:active {
  transform: scale(0.97);
}

.consistency-tab--active {
  background: color-mix(in srgb, var(--ct-accent) 18%, var(--accent));
  border-color: color-mix(in srgb, var(--ct-accent) 42%, var(--zc-line));
  color: var(--zc-ink);
  font-weight: 700;
}

.consistency-tab--active .consistency-tab__icon {
  color: var(--ct-ink);
}

.consistency-tab__count {
  font-size: 0.8125rem;
  font-variant-numeric: tabular-nums;
}

.consistency-pane {
  padding-top: 0.25rem;
}

.consistency-metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.75rem;
  margin: 0;
  padding: 0;
}

.consistency-metric {
  --metric-accent: var(--semantic-success);
  --metric-ink: var(--text-primary);
  display: grid;
  align-content: start;
  gap: 0.3rem;
  min-width: 0;
  padding: 0.85rem 0.95rem;
  border: 1px solid color-mix(in srgb, var(--metric-accent) 26%, var(--zc-line));
  border-radius: 14px;
  background: color-mix(in srgb, var(--metric-accent) 7%, var(--surface-card));
}

.consistency-metric--adherence {
  --metric-accent: var(--tier-solid);
  --metric-ink: var(--tier-solid-ink);
}

.consistency-metric--streak {
  --metric-accent: var(--phase-morning);
  --metric-ink: var(--phase-morning-ink);
}

.consistency-metric--events {
  --metric-accent: var(--tier-full);
  --metric-ink: var(--tier-full-ink);
}

.consistency-metric dt {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--metric-ink);
}

.consistency-metric__value {
  margin: 0;
  color: var(--zc-ink);
  font-size: 1.45rem;
  font-weight: 750;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}

.consistency-metric__detail {
  margin: 0.15rem 0 0;
  display: grid;
  gap: 0.35rem;
  font-size: 0.8125rem;
  color: var(--zc-muted);
}

.consistency-track {
  appearance: none;
  display: block;
  width: 100%;
  height: 8px;
  border: 0;
  border-radius: 999px;
  background: var(--zc-track);
  overflow: hidden;
}

.consistency-track::-webkit-progress-bar {
  border-radius: 999px;
  background: var(--zc-track);
}

.consistency-track::-webkit-progress-value {
  border-radius: 999px;
  background: linear-gradient(90deg, var(--tier-light), var(--tier-solid), var(--tier-full));
}

.consistency-track::-moz-progress-bar {
  border-radius: 999px;
  background: linear-gradient(90deg, var(--tier-light), var(--tier-solid), var(--tier-full));
}

.consistency-list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.consistency-list__row,
.consistency-milestone {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem 1rem;
  min-height: 44px;
  padding: 0.65rem 0;
}

.consistency-list__row + .consistency-list__row,
.consistency-milestone + .consistency-milestone {
  border-top: 1px solid var(--zc-line);
}

.consistency-list__name {
  font-size: 0.9375rem;
  font-weight: 600;
}

.consistency-milestone {
  --ms-accent: var(--tier-solid);
  --ms-ink: var(--tier-solid-ink);
}

.consistency-milestone--high_adherence_80 {
  --ms-accent: var(--reward-warm);
  --ms-ink: var(--reward-warm-ink);
}

.consistency-milestone--streak_7 {
  --ms-accent: var(--cat-family);
  --ms-ink: var(--cat-family-ink);
}

.consistency-milestone--habit_cloud_verified {
  --ms-accent: var(--tier-solid);
  --ms-ink: var(--tier-solid-ink);
}

.consistency-milestone__left {
  display: flex;
  align-items: flex-start;
  gap: 0.7rem;
  min-width: 0;
  flex: 1 1 14rem;
}

.consistency-milestone__icon-wrap {
  display: inline-grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 9px;
  background: color-mix(in srgb, var(--ms-accent) 16%, var(--surface-card));
  color: var(--ms-ink);
  flex-shrink: 0;
}

.consistency-milestone__icon {
  color: var(--ms-ink);
  flex-shrink: 0;
}

.consistency-milestone__text {
  min-width: 0;
}

.consistency-milestone__title {
  font-size: 0.9375rem;
  font-weight: 650;
}

.consistency-status-badge {
  flex-shrink: 0;
  padding: 0.2rem 0.65rem;
  border-radius: 999px;
  border: 1px solid var(--zc-line);
  background: var(--zc-surface);
  color: var(--zc-muted);
  font-size: 0.8125rem;
  font-weight: 650;
}

.consistency-status-badge--kept {
  background: color-mix(in srgb, var(--tier-full) 20%, var(--accent));
  border-color: color-mix(in srgb, var(--tier-full) 45%, var(--zc-line));
  color: var(--tier-full-ink);
}

.consistency-disclosure {
  border-top: 1px solid var(--zc-line);
  padding-top: 0.25rem;
}

.consistency-disclosure__summary,
.consistency-subdisclosure__summary {
  display: flex;
  align-items: center;
  min-height: 44px;
  padding: 0.5rem 0;
  font-size: 0.9375rem;
  font-weight: 650;
  color: var(--zc-ink);
  cursor: pointer;
}

.consistency-disclosure__body {
  display: grid;
  gap: 0.9rem;
  padding-bottom: 0.5rem;
}

.consistency-sharing {
  display: grid;
  gap: 0.6rem;
  justify-items: start;
}

.consistency-sharing__status {
  margin: 0;
  font-size: 0.9375rem;
  font-weight: 650;
}

.consistency-sharing__error {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--zc-danger);
}

.consistency-sharing__controls,
.consistency-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
}

.consistency-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  min-height: 44px;
  padding: 0.5rem 0.95rem;
  border: 1px solid var(--zc-line);
  border-radius: 999px;
  background: var(--zc-surface);
  color: var(--zc-ink);
  font-family: var(--zc-font-base);
  font-size: 0.875rem;
  font-weight: 650;
  text-decoration: none;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
}

.consistency-btn:hover:not(:disabled) {
  background: var(--zc-hover);
  border-color: var(--zc-line-strong);
}

.consistency-btn:active:not(:disabled) {
  background: var(--zc-active);
  transform: translateY(1px);
}

.consistency-btn:disabled {
  background: var(--zc-surface);
  border-color: var(--zc-line);
  color: var(--zc-muted);
  cursor: not-allowed;
}

.consistency-btn--primary {
  background: var(--zc-accent);
  border-color: var(--zc-accent-border);
}

.consistency-btn--primary:hover:not(:disabled) {
  background: var(--zc-accent-hover);
  border-color: var(--zc-accent-border);
}

.consistency-subdisclosure {
  border-top: 1px solid var(--zc-line);
}

.consistency-details {
  display: grid;
  gap: 0.45rem;
  margin: 0.25rem 0 0;
  padding: 0.75rem 0.9rem;
  border-radius: var(--zc-radius-sm);
  background: var(--zc-surface);
}

.consistency-details__row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.25rem 1rem;
  font-size: 0.85rem;
}

.consistency-details__row dt {
  color: var(--zc-muted);
  font-weight: 600;
}

.consistency-details__row dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.consistency-footer {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding-top: 0.85rem;
  border-top: 1px solid var(--zc-line);
  font-size: 0.8125rem;
  color: var(--zc-muted);
}

.consistency-card :is(button, a, summary, .consistency-pane):focus-visible {
  outline: 2px solid var(--zc-focus);
  outline-offset: 2px;
}

@media (max-width: 640px) {
  .consistency-metrics {
    grid-template-columns: minmax(0, 1fr);
  }

  .consistency-tabs {
    width: 100%;
  }

  .consistency-tab {
    flex: 1 1 auto;
    justify-content: center;
  }

  .consistency-actions,
  .consistency-sharing__controls {
    flex-direction: column;
    align-items: stretch;
  }
}

@media (prefers-reduced-motion: reduce) {
  .consistency-tab,
  .consistency-btn {
    transition: none;
  }
}
</style>
