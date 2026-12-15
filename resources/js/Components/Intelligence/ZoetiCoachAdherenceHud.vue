<script setup>
import { ref, computed, onMounted, onUnmounted, useId, watch } from 'vue';
import {
  Activity,
  Flame,
  Award,
  TrendingUp,
  ShieldCheck,
  CheckCircle2,
  ExternalLink,
  Heart,
  Clock,
  Sparkles,
  Zap,
  Radio,
  Layers,
  Wifi,
  WifiOff,
  AlertCircle,
  Brain,
  Compass,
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
  displayName: { type: String, default: 'Warrior' },
  currentDay: { type: Number, default: 1 },
  consistencyScore: { type: Number, default: 0 },
  systemStreak: { type: Object, default: () => ({ current: 0, longest: 0 }) },
  todayCompletedCount: { type: Number, default: 0 },
  todayScheduledCount: { type: Number, default: 0 },
  todayHabits: { type: Array, default: () => [] },
});

// ── State ──
const rawTelemetry = ref(null);
const coachConnected = ref(false);
const lastSyncedAt = ref(null);
const tabs = [
  { id: 'overview', label: 'Today', icon: Activity },
  { id: 'clinical', label: 'Your check-ins', icon: Brain },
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

// ── Participant ID Resolution ──
const participantId = computed(() => {
  const id = String(props.userId || '').trim();
  if (!id || id === 'guest') return '';
  return id;
});

const participantName = computed(() => {
  if (rawTelemetry.value?.name) return rawTelemetry.value.name;
  return props.displayName || 'Member';
});

// ── Live Telemetry Metrics ──
const isLiveConnected = computed(() => coachConnected.value);

const adherenceRate = computed(() => Math.round(Number(props.consistencyScore) || 0));

const adherenceStatusGrade = computed(() => ({
  label: 'Your check-ins',
  color: 'teal',
  class: 'grade-teal',
}));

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

const regulatoryNotice = computed(() => 'Counted from your check-ins.');

// ── Milestone Badges ──
const milestones = computed(() => {
  const achieved = rawTelemetry.value?.achieved_milestones || [];
  const list = [];

  const hasMilestone = (key) => achieved.includes(key);

  if (hasMilestone('high_adherence_club_80') || adherenceRate.value >= 80) {
    list.push({
      id: 'high_adherence_80',
      title: 'High Adherence Club (80%+)',
      desc: 'Kept at least 80% of the days in this check-in window',
      icon: Award,
      unlocked: true,
      color: 'gold',
    });
  } else {
    list.push({
      id: 'high_adherence_80',
      title: 'High Adherence Club (80%+)',
      desc: `Currently ${adherenceRate.value}% of check-ins kept`,
      icon: Award,
      unlocked: false,
      color: 'slate',
    });
  }

  if (currentStreak.value >= 7) {
    list.push({
      id: 'streak_7',
      title: '7-Day Streak Keeper',
      desc: 'Kept a habit 7 days in a row',
      icon: Flame,
      unlocked: true,
      color: 'emerald',
    });
  } else {
    list.push({
      id: 'streak_7',
      title: '7-Day Streak Keeper',
      desc: `${currentStreak.value}/7 days consecutive streak progress`,
      icon: Flame,
      unlocked: false,
      color: 'slate',
    });
  }

  list.push({
    id: 'habit_cloud_verified',
    title: 'Coach forwarder',
    desc: 'Shown when the optional ZoetiCoach forwarder accepts a check-in',
    icon: ShieldCheck,
    unlocked: isLiveConnected.value,
    color: isLiveConnected.value ? 'teal' : 'slate',
  });

  return list;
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

// Real-time AI Nudge based on current hour
const immediateCoachNudge = computed(() => {
  const hour = currentTime.value.getHours();

  if (hour >= 5 && hour < 9) {
    return {
      window: 'Morning Priming Window (05:00 - 09:00)',
      headline: 'Sunlight Anchor & Hydration Ignition',
      text: 'Get morning light, drink water, and complete the first movement block before deep work.',
      priority: 'High Impact',
      icon: Zap,
    };
  }

  if (hour >= 9 && hour < 13) {
    return {
      window: 'Executive Deep Work Window (09:00 - 13:00)',
      headline: 'Posture Elevation & Cognitive Endurance',
      text: 'Keep the next focus block single-tasked and take a short posture break each hour.',
      priority: 'Focused Flow',
      icon: Brain,
    };
  }

  if (hour >= 13 && hour < 17) {
    return {
      window: 'Midday Metabolic Window (13:00 - 17:00)',
      headline: 'Post-Lunch Movement & Hydration Push',
      text: 'Take a short walk after lunch and keep water nearby through the afternoon.',
      priority: 'Metabolic Base',
      icon: Activity,
    };
  }

  if (hour >= 17 && hour < 21) {
    return {
      window: 'Physical Training & Transition (17:00 - 21:00)',
      headline: 'Zone 2 / Strength Session Execution',
      text: 'Finish the planned training or walk, then start winding work down.',
      priority: 'High Performance',
      icon: Flame,
    };
  }

  return {
    window: 'Evening Circadian Wind-down (21:00 - 05:00)',
    headline: 'Blue Light Cutoff & Deep Sleep Architecture',
    text: 'Dim screens and keep the bedroom dark and cool before lights out.',
    priority: 'Cellular Restoration',
    icon: Compass,
  };
});

// ── Sync Logic ──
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

// ── Event Listeners & Watchers ──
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
  <section class="zoeticoach-hud" aria-label="Your check-ins">
    <header class="hud-header">
      <h2 class="hud-title">Your check-ins</h2>
    </header>

    <!-- ── HUD Body ── -->
    <div class="hud-content">
      <!-- ── Subnav Tabs ── -->
      <div class="hud-tabs" role="tablist" aria-label="Check-in views" @keydown="navigateTabs">
        <button v-for="tab in tabs" :id="tabGroupId + '-tab-' + tab.id" :key="tab.id"
          type="button" role="tab" class="hud-tab"
          :class="{ 'hud-tab--active': activeTab === tab.id }"
          :aria-label="tab.label" :aria-controls="tabGroupId + '-panel-' + tab.id"
          :aria-selected="activeTab === tab.id" :tabindex="activeTab === tab.id ? 0 : -1"
          @click="activeTab = tab.id">
          <component :is="tab.icon" class="w-3.5 h-3.5" aria-hidden="true" />
          <span>{{ tab.label }}</span>
          <span v-if="tab.id === 'overview'" class="hud-tab-pill mono-num" aria-hidden="true">{{ adherenceRate }}%</span>
          <span v-else-if="tab.id === 'milestones'" class="hud-tab-pill mono-num" aria-hidden="true">{{ milestones.filter(m => m.unlocked).length }}/{{ milestones.length }}</span>
        </button>
      </div>

      <!-- ── TAB 1: Today ── -->
      <div v-show="activeTab === 'overview'" class="hud-pane hud-pane--overview" role="tabpanel"
        :id="tabGroupId + '-panel-overview'" :aria-labelledby="tabGroupId + '-tab-overview'" tabindex="0">
        <div class="hud-metric-grid">
          <!-- Card 1: 30-Day Adherence Rate -->
          <div class="metric-card metric-card--adherence">
            <div class="metric-header">
              <span class="metric-label">30-Day Adherence</span>
              <span class="metric-pill" :class="adherenceStatusGrade.class">
                {{ adherenceStatusGrade.label }}
              </span>
            </div>
            <div class="metric-body">
              <div class="metric-val-wrap">
                <span class="metric-val mono-num">{{ adherenceRate }}</span>
                <span class="metric-unit">%</span>
              </div>
              <div class="metric-bar-track">
                <div
                  class="metric-bar-fill"
                  :style="{ width: `${Math.min(100, Math.max(0, adherenceRate))}%` }"
                  :class="adherenceStatusGrade.class"
                ></div>
              </div>
              <div class="metric-footer">
                <span>Kept {{ todayCompletedCount }} of {{ todayScheduledCount }} today</span>
                <span class="metric-benchmark mono-num">{{ adherenceRate >= 80 ? 'Target Met ✓' : `${80 - adherenceRate}% to Goal` }}</span>
              </div>
            </div>
          </div>

          <!-- Card 2: Streak Velocity -->
          <div class="metric-card metric-card--streak">
            <div class="metric-header">
              <span class="metric-label">Streak Velocity</span>
              <Flame class="w-4 h-4 text-amber-400" />
            </div>
            <div class="metric-body">
              <div class="metric-val-wrap">
                <span class="metric-val mono-num">{{ currentStreak }}</span>
                <span class="metric-unit">Days</span>
              </div>
              <p class="metric-subtext">
                Consecutive protocol adherence. All-time verified record:
                <strong class="text-amber-300 mono-num">{{ bestStreak }} days</strong>.
              </p>
              <div class="metric-tag-row">
                <span class="metric-micro-tag">
                  <ShieldCheck class="w-3 h-3 text-emerald-400 inline mr-1" />
                  Chain Protected
                </span>
              </div>
            </div>
          </div>

          <!-- Card 3: Habit Cloud Events -->
          <div class="metric-card metric-card--events">
            <div class="metric-header">
              <span class="metric-label">Habit Cloud Ledger</span>
              <Layers class="w-4 h-4 text-sky-400" />
            </div>
            <div class="metric-body">
              <div class="metric-val-wrap">
                <span class="metric-val mono-num">{{ totalEventsInWindow }}</span>
                <span class="metric-unit">Events</span>
              </div>
              <div class="metric-events-breakdown">
                <span class="breakdown-tag breakdown-tag--completed mono-num">
                  +{{ eventBreakdown.completed }} Completed
                </span>
                <span v-if="eventBreakdown.unmarked > 0" class="breakdown-tag breakdown-tag--unmarked mono-num">
                  -{{ eventBreakdown.unmarked }} Unmarked
                </span>
              </div>
              <p class="metric-subtext">
                From your check-ins today.
              </p>
            </div>
          </div>

        </div>

        <!-- ── Real-time Immediate Coach Nudge Banner ── -->
        <aside class="hud-nudge-banner">
          <div class="nudge-icon-wrap">
            <component :is="immediateCoachNudge.icon" class="w-5 h-5 text-amber-300" />
          </div>
          <div class="nudge-body">
            <div class="nudge-header-row">
              <span class="nudge-window">{{ immediateCoachNudge.window }}</span>
              <span class="nudge-badge">{{ immediateCoachNudge.priority }}</span>
            </div>
            <h4 class="nudge-headline">{{ immediateCoachNudge.headline }}</h4>
            <p class="nudge-text">{{ immediateCoachNudge.text }}</p>
          </div>
        </aside>
      </div>

      <!-- ── TAB 2: Today's check-ins ── -->
      <div v-show="activeTab === 'clinical'" class="hud-pane hud-pane--clinical" role="tabpanel"
        :id="tabGroupId + '-panel-clinical'" :aria-labelledby="tabGroupId + '-tab-clinical'" tabindex="0">
        <div class="clinical-intro">
          <div class="clinical-intro-title">
            <CheckCircle2 class="w-4 h-4 text-emerald-400" />
            <span>Today's check-ins</span>
          </div>
          <p class="clinical-intro-desc">
            Kept or not yet, from the habits on today's list.
          </p>
        </div>

        <p v-if="checkInRows.length === 0" class="clinical-intro-desc">No habits are scheduled for today.</p>
        <div v-else class="clinical-cards-grid">
          <article
            v-for="row in checkInRows"
            :key="row.id"
            class="clinical-card"
            :class="row.kept ? 'clinical-card--emerald' : 'clinical-card--violet'"
          >
            <div class="clinical-card-header">
              <div class="clinical-card-meta">
                <h4 class="clinical-card-title">{{ row.name }}</h4>
                <span class="clinical-status-pill mono-num">{{ row.kept ? 'Kept' : 'Not yet' }}</span>
              </div>
            </div>
          </article>
        </div>
      </div>

      <!-- ── TAB 3: Milestones & Badges ── -->
      <div v-show="activeTab === 'milestones'" class="hud-pane hud-pane--milestones" role="tabpanel"
        :id="tabGroupId + '-panel-milestones'" :aria-labelledby="tabGroupId + '-tab-milestones'" tabindex="0">
        <div class="milestones-grid">
          <article
            v-for="milestone in milestones"
            :key="milestone.id"
            class="milestone-card"
            :class="{ 'milestone-card--unlocked': milestone.unlocked, 'milestone-card--locked': !milestone.unlocked }"
          >
            <div class="milestone-icon-wrap" :class="`icon-wrap--${milestone.color}`">
              <component :is="milestone.icon" class="w-5 h-5" />
            </div>
            <div class="milestone-content">
              <div class="milestone-title-row">
                <h4 class="milestone-title">{{ milestone.title }}</h4>
                <span v-if="milestone.unlocked" class="milestone-status-badge unlocked">
                  <CheckCircle2 class="w-3 h-3 inline mr-1" />
                  Unlocked
                </span>
                <span v-else class="milestone-status-badge locked">In Progress</span>
              </div>
              <p class="milestone-desc">{{ milestone.desc }}</p>
            </div>
          </article>
        </div>
      </div>

      <!-- ── HUD Footer: Regulatory Accountability Disclaimer ── -->
      <footer class="hud-footer">
        <div class="regulatory-content">
          <AlertCircle class="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
          <span class="regulatory-text">{{ regulatoryNotice }}</span>
        </div>
      </footer>

      <details :key="participantId" class="hud-coach-details" @toggle="$event.target.open && loadSharing()">
        <summary>Coach connection</summary>
        <div v-if="participantId" class="hud-sharing">
          <p role="status">
            {{ sharingBusy ? 'Checking sharing…' : sharing?.enabled ? 'Sharing with ZoetiCoach is on.' : sharing?.available ? 'Sharing with ZoetiCoach is off.' : sharing ? 'ZoetiCoach sharing is unavailable.' : '' }}
          </p>
          <p v-if="sharing?.available || sharing?.enabled">
            When you connect, ZoetiCoach receives your account ID, habit name and ID, check-in or undo, check-in date, app source, and points when included. Disconnecting stops future sharing. ZoetiCoach may retain information already sent.
          </p>
          <button
            v-if="sharing?.available || sharing?.enabled"
            type="button"
            class="hud-btn"
            :aria-disabled="sharingBusy"
            @click="updateSharing"
          >
            {{ sharing.enabled ? 'Disconnect ZoetiCoach' : 'Connect ZoetiCoach' }}
          </button>
          <p v-if="sharingError" role="alert">{{ sharingError }}</p>
          <button v-if="sharingError && !sharing" type="button" class="hud-btn" @click="loadSharing">Retry</button>
        </div>
        <p v-if="lastSyncedAt">Last updated {{ formatRelativeTime(lastSyncedAt) }}</p>
          <div class="hud-actions-group">
            <a
              href="https://zoeticoach.com/join/vikas"
              target="_blank"
              rel="noopener noreferrer"
              class="hud-btn zc-btn-wa"
              title="Open a coach chat"
            >
              <MessageSquare class="w-3.5 h-3.5" />
              <span class="hud-btn-text">Ask Coach</span>
            </a>

            <button
              type="button"
              class="hud-btn hud-btn--portal"
              title="Open ZoetiCoach Coach Portal (zoeticoach.com)"
              @click="openZoetiCoachPortal"
            >
              <ExternalLink class="w-3.5 h-3.5 text-amber-400" />
              <span class="hud-btn-text">ZoetiCoach Hub</span>
            </button>
          </div>

        <details class="hud-coach-details">
          <summary>Connection details</summary>
          <dl class="sync-details">
            <div class="sync-row"><dt>Channel</dt><dd class="sync-row-val mono-num">{{ activeChannel }}</dd></div>
            <div class="sync-row"><dt>Participant</dt><dd class="sync-row-val mono-num">@{{ participantId }}</dd></div>
            <div v-if="pendingQueueCount > 0" class="sync-row"><dt>Waiting to send</dt><dd class="sync-row-val mono-num">{{ pendingQueueCount }}</dd></div>
          </dl>
        </details>
      </details>
    </div>
  </section>
</template>

<style scoped>
.hud-coach-details { margin-top: 16px; }
.hud-coach-details > summary { min-height: 44px; padding: 10px 0; font-weight: 650; cursor: pointer; }
.hud-coach-details :is(p, dd) { margin: 0; }
.hud-coach-details dd { overflow-wrap: anywhere; }
.hud-sharing { display: grid; justify-items: start; gap: 8px; margin-bottom: 12px; }
/* ── Container (Pure Light Theme) ── */
.zoeticoach-hud {
  margin-top: 0.65rem;
  margin-bottom: 0.85rem;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 14px;
  box-shadow: 0 4px 20px -2px rgba(15, 23, 42, 0.05), 0 1px 3px rgba(15, 23, 42, 0.03);
  overflow: hidden;
  transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
  color: #0C110D;
}

.zoeticoach-hud:hover {
  border-color: rgba(217, 242, 122, 0.35);
  box-shadow: 0 10px 30px -4px rgba(15, 23, 42, 0.08), 0 0 20px -4px rgba(217, 242, 122, 0.15);
}

/* ── Header ── */
.hud-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem;
  padding: 0.55rem 1rem;
  background: #f8fafc;
  border-bottom: 1px solid #e2e8f0;
  flex-wrap: wrap;
}

.hud-brand-group {
  display: flex;
  align-items: center;
  gap: 0.85rem;
}

.hud-beacon {
  position: relative;
  width: 14px;
  height: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.beacon-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #D9F27A;
}

.beacon-ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 2px solid #0C110D;
  animation: beacon-pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
}

.hud-beacon--standby .beacon-dot {
  background: #FBEA86;
}

.hud-beacon--standby .beacon-ring {
  border-color: #FBEA86;
}

@keyframes beacon-pulse {
  0% {
    transform: scale(0.9);
    opacity: 0.8;
  }
  70% {
    transform: scale(2.2);
    opacity: 0;
  }
  100% {
    transform: scale(2.4);
    opacity: 0;
  }
}

.hud-title-col {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.hud-headline-row {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.hud-title {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 800;
  letter-spacing: -0.01em;
  color: #0C110D;
}

.hud-badge--channel {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.15rem 0.55rem;
  border-radius: 9999px;
  font-size: 0.68rem;
  font-weight: 700;
  background: rgba(217, 242, 122, 0.1);
  border: 1px solid rgba(217, 242, 122, 0.3);
  color: #0C110D;
}

.hud-submeta {
  font-size: 0.72rem;
  color: #475569;
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.hud-participant {
  font-weight: 700;
  color: #0C110D;
}

.hud-sep {
  opacity: 0.5;
  color: #94a3b8;
}

.hud-actions-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.hud-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.3rem 0.65rem;
  font-size: 0.72rem;
  font-weight: 600;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.2s ease;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  color: #334155;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
}

.hud-btn:hover {
  background: #f1f5f9;
  color: #0C110D;
  border-color: #94a3b8;
}

.hud-btn--portal:hover {
  border-color: #FBEA86;
  color: #ea580c;
  background: rgba(255, 107, 53, 0.08);
}

/* ── Content & Tabs ── */
.hud-content {
  padding: 0.65rem 1rem 0.75rem;
  background: #ffffff;
}

.hud-tabs {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  border-bottom: 1px solid #e2e8f0;
  padding-bottom: 0.4rem;
  margin-bottom: 0.65rem;
  overflow-x: auto;
}

.hud-tab {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.35rem 0.7rem;
  font-size: 0.74rem;
  font-weight: 600;
  border-radius: 8px;
  background: transparent;
  border: 1px solid transparent;
  color: #64748b;
  cursor: pointer;
  transition: all 0.2s ease;
  white-space: nowrap;
}

.hud-tab:hover {
  color: #0C110D;
  background: #f1f5f9;
}

.hud-tab--active {
  color: #0C110D;
  background: rgba(217, 242, 122, 0.08);
  border-color: rgba(217, 242, 122, 0.35);
  font-weight: 700;
}

.hud-tab-pill {
  font-size: 0.68rem;
  padding: 0.1rem 0.4rem;
  border-radius: 9999px;
  background: #f1f5f9;
  color: #475569;
  border: 1px solid #e2e8f0;
}

.hud-tab-badge {
  font-size: 0.62rem;
  padding: 0.1rem 0.4rem;
  border-radius: 4px;
  background: rgba(217, 242, 122, 0.12);
  color: #0C110D;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  font-weight: 700;
}

/* ── Metric Grid ── */
.hud-metric-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 0.65rem;
  margin-bottom: 0.65rem;
}

@media (max-width: 900px) {
  .hud-metric-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 540px) {
  .hud-metric-grid {
    grid-template-columns: 1fr;
  }
}

.metric-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 0.65rem 0.85rem;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 0.35rem;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.03);
  transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
}

.metric-card:hover {
  transform: translateY(-2px);
  border-color: rgba(217, 242, 122, 0.35);
  box-shadow: 0 6px 16px -2px rgba(15, 23, 42, 0.06);
}

.metric-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.metric-label {
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: #475569;
}

.metric-pill {
  font-size: 0.64rem;
  font-weight: 700;
  padding: 0.15rem 0.45rem;
  border-radius: 6px;
  text-transform: uppercase;
  letter-spacing: 0.02em;
}

.grade-emerald {
  background: rgba(217, 242, 122, 0.1);
  border: 1px solid rgba(217, 242, 122, 0.35);
  color: #0C110D;
}

.grade-gold {
  background: rgba(255, 107, 53, 0.1);
  border: 1px solid rgba(255, 107, 53, 0.35);
  color: #ea580c;
}

.grade-teal {
  background: rgba(2, 132, 199, 0.1);
  border: 1px solid rgba(2, 132, 199, 0.35);
  color: #0284c7;
}

.grade-amber {
  background: rgba(245, 158, 11, 0.12);
  border: 1px solid rgba(245, 158, 11, 0.35);
  color: #d97706;
}

.grade-slate {
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  color: #475569;
}

.metric-body {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.metric-val-wrap {
  display: flex;
  align-items: baseline;
  gap: 0.25rem;
}

.metric-val {
  font-size: 1.55rem;
  font-weight: 800;
  line-height: 1;
  color: #0C110D;
  font-family: 'JetBrains Mono', monospace;
}

.metric-unit {
  font-size: 0.85rem;
  font-weight: 600;
  color: #64748b;
}

.metric-bar-track {
  width: 100%;
  height: 6px;
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  border-radius: 9999px;
  overflow: hidden;
  margin-top: 0.2rem;
}

.metric-bar-fill {
  height: 100%;
  border-radius: 9999px;
  transition: width 0.6s cubic-bezier(0.16, 1, 0.3, 1);
}

.metric-bar-fill.grade-emerald {
  background: linear-gradient(90deg, #D9F27A, #E7F7A8);
}

.metric-bar-fill.grade-gold {
  background: linear-gradient(90deg, #FBEA86, #f59e0b);
}

.metric-bar-fill.grade-teal {
  background: linear-gradient(90deg, #0284c7, #38bdf8);
}

.metric-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.68rem;
  color: #64748b;
  margin-top: 0.2rem;
}

.metric-benchmark {
  font-weight: 700;
  color: #334155;
}

.metric-subtext {
  font-size: 0.72rem;
  color: #475569;
  line-height: 1.35;
  margin: 0;
}

.metric-tag-row {
  margin-top: 0.25rem;
}

.metric-micro-tag {
  display: inline-flex;
  align-items: center;
  font-size: 0.65rem;
  font-weight: 700;
  color: #0C110D;
  background: rgba(217, 242, 122, 0.1);
  padding: 0.1rem 0.4rem;
  border-radius: 4px;
}

.metric-events-breakdown {
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
  margin-top: 0.15rem;
}

.breakdown-tag {
  font-size: 0.68rem;
  font-weight: 700;
  padding: 0.15rem 0.45rem;
  border-radius: 4px;
}

.breakdown-tag--completed {
  background: rgba(217, 242, 122, 0.1);
  color: #0C110D;
  border: 1px solid rgba(217, 242, 122, 0.25);
}

.breakdown-tag--unmarked {
  background: #fef2f2;
  color: #ef4444;
  border: 1px solid rgba(239, 68, 68, 0.2);
}

.sync-status-row {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin-bottom: 0.25rem;
}

.status-indicator {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #FBEA86;
}

.status-indicator--live {
  background: #D9F27A;
}

.status-text {
  font-size: 0.78rem;
  font-weight: 700;
  color: #0C110D;
}

.sync-details {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  font-size: 0.7rem;
}

.sync-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.sync-row-key {
  color: #64748b;
}

.sync-row-val {
  color: #1e293b;
  font-weight: 600;
}

/* ── Nudge Banner ── */
.hud-nudge-banner {
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
  background: linear-gradient(135deg, rgba(255, 107, 53, 0.08) 0%, rgba(248, 250, 252, 0.95) 100%);
  border: 1px solid rgba(255, 107, 53, 0.25);
  border-radius: 10px;
  padding: 0.55rem 0.85rem;
}

.nudge-icon-wrap {
  width: 30px;
  height: 30px;
  border-radius: 6px;
  background: rgba(255, 107, 53, 0.12);
  border: 1px solid rgba(255, 107, 53, 0.3);
  color: #ea580c;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.nudge-body {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.nudge-header-row {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.nudge-window {
  font-size: 0.7rem;
  font-weight: 750;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #ea580c;
}

.nudge-badge {
  font-size: 0.62rem;
  font-weight: 700;
  padding: 0.08rem 0.4rem;
  border-radius: 4px;
  background: rgba(255, 107, 53, 0.15);
  color: #c2410c;
}

.nudge-headline {
  margin: 0;
  font-size: 0.88rem;
  font-weight: 750;
  color: #0C110D;
}

.nudge-text {
  margin: 0;
  font-size: 0.78rem;
  color: #334155;
  line-height: 1.45;
}

/* ── Clinical Tab ── */
.clinical-intro {
  margin-bottom: 0.85rem;
}

.clinical-intro-title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.84rem;
  font-weight: 750;
  color: #0C110D;
}

.clinical-intro-desc {
  font-size: 0.74rem;
  color: #475569;
  margin: 0.2rem 0 0;
}

.clinical-cards-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 0.85rem;
}

@media (max-width: 680px) {
  .clinical-cards-grid {
    grid-template-columns: 1fr;
  }
}

.clinical-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 0.95rem 1.1rem;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.03);
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}

.clinical-card:hover {
  border-color: rgba(217, 242, 122, 0.35);
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.05);
}

.clinical-card--gold {
  border-left: 3px solid #FBEA86;
}

.clinical-card--emerald {
  border-left: 3px solid #0C110D;
}

.clinical-card--teal {
  border-left: 3px solid #0284c7;
}

.clinical-card--violet {
  border-left: 3px solid #7c3aed;
}

.clinical-card-header {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}

.clinical-card-icon {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  background: #f1f5f9;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: #334155;
}

.clinical-card-meta {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.clinical-card-title {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 750;
  color: #0C110D;
}

.clinical-status-pill {
  font-size: 0.62rem;
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.clinical-card-directive {
  margin: 0;
  font-size: 0.74rem;
  color: #334155;
  line-height: 1.45;
}

/* ── Milestones Tab ── */
.milestones-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.85rem;
}

@media (max-width: 800px) {
  .milestones-grid {
    grid-template-columns: 1fr;
  }
}

.milestone-card {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  padding: 0.95rem;
  border-radius: 12px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.03);
}

.milestone-card--unlocked {
  border-color: rgba(217, 242, 122, 0.35);
  background: linear-gradient(135deg, rgba(217, 242, 122, 0.05) 0%, #ffffff 100%);
}

.milestone-card--locked {
  opacity: 0.75;
}

.milestone-icon-wrap {
  width: 36px;
  height: 36px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.icon-wrap--gold {
  background: rgba(255, 107, 53, 0.12);
  color: #ea580c;
}

.icon-wrap--emerald {
  background: rgba(217, 242, 122, 0.12);
  color: #0C110D;
}

.icon-wrap--teal {
  background: rgba(2, 132, 199, 0.12);
  color: #0284c7;
}

.icon-wrap--slate {
  background: #f1f5f9;
  color: #64748b;
}

.milestone-content {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.milestone-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.milestone-title {
  margin: 0;
  font-size: 0.8rem;
  font-weight: 750;
  color: #0C110D;
}

.milestone-status-badge {
  font-size: 0.62rem;
  font-weight: 700;
  padding: 0.1rem 0.35rem;
  border-radius: 4px;
}

.milestone-status-badge.unlocked {
  background: rgba(217, 242, 122, 0.12);
  color: #0C110D;
  border: 1px solid rgba(217, 242, 122, 0.25);
}

.milestone-status-badge.locked {
  background: #f1f5f9;
  color: #64748b;
  border: 1px solid #e2e8f0;
}

.milestone-desc {
  margin: 0;
  font-size: 0.7rem;
  color: #475569;
  line-height: 1.35;
}

/* ── Footer ── */
.hud-footer {
  margin-top: 0.5rem;
  padding-top: 0.4rem;
  border-top: 1px solid #e2e8f0;
}

.regulatory-content {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.regulatory-text {
  font-size: 0.66rem;
  color: #64748b;
  line-height: 1.35;
}

.mono-num {
  font-variant-numeric: tabular-nums;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}

.w-3 { width: 12px; }
.h-3 { height: 12px; }
.w-3\.5 { width: 14px; }
.h-3\.5 { height: 14px; }
.w-4 { width: 16px; }
.h-4 { height: 16px; }
.w-5 { width: 20px; }
.h-5 { height: 20px; }
.flex-shrink-0 { flex-shrink: 0; }
.inline { display: inline-block; vertical-align: -0.15em; }
.mr-1 { margin-right: 0.25rem; }
.text-amber-300 { color: #b45309; }
.text-amber-400 { color: #d97706; }
.text-emerald-400 { color: #2F6B3A; }
.text-sky-400 { color: #0369a1; }
.text-slate-400 { color: #64748b; }
</style>
