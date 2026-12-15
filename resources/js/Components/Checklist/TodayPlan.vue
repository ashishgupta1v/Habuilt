<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { ArrowRight, Bell, BellOff, CheckCircle2, ChevronDown, Clock3, Plus } from 'lucide-vue-next';
import CheckInIndicator from './CheckInIndicator.vue';
import { describeTodayGoalProgress, groupRemainingHabits } from '@/lib/todaySummary';

const props = defineProps({
  checklist: { type: Object, required: true },
  date: { type: Date, required: true },
  dateKey: { type: String, required: true },
  loading: Boolean,
  nextIsDue: Boolean,
  reminder: { type: String, default: '' },
  partnerStatus: { type: String, default: '' },
  partnerDate: { type: String, default: '' },
  points: { type: Number, default: 0 },
  thresholds: { type: Object, default: null },
  habitStart: { type: Function, required: true },
});

const emit = defineEmits(['toggle', 'add', 'schedule', 'open-reminders']);
const surface = ref(null);
const keptOpen = ref(false);
const householdOpen = ref(false);

const dateLabel = computed(() => new Intl.DateTimeFormat(undefined, {
  weekday: 'long', month: 'short', day: 'numeric',
}).format(props.date));

const partnerDateLabel = computed(() => props.partnerDate
  ? new Date(`${props.partnerDate}T00:00:00Z`).toLocaleDateString(undefined, { dateStyle: 'medium', timeZone: 'UTC' })
  : '');

const total = computed(() => props.checklist.remaining.length + props.checklist.kept.length);
const remainingSections = computed(() => groupRemainingHabits({
  remaining: props.checklist.remaining,
  nextHabitId: props.checklist.nextHabitId,
  startTimeFor: props.habitStart,
}));
const goalSummary = computed(() => describeTodayGoalProgress({
  points: props.points,
  thresholds: props.thresholds,
}));

const statusLabel = {
  saving: 'Saving',
  queued: 'Waiting to sync',
  failed: 'Couldn’t save, tap to retry',
};

const isWaiting = (status) => status === 'saving' || status === 'queued';

function displayHabitName(habit) {
  const time = props.habitStart(habit);
  return time && habit.name?.startsWith(`${time} `)
    ? habit.name.slice(time.length).trimStart()
    : habit.name;
}

function habitPointsLabel(habit) {
  const pts = Math.max(1, Number(habit?.points) || 1);
  return `+${pts} ${pts === 1 ? 'pt' : 'pts'}`;
}

function habitHint(habit) {
  const raw = String(habit?.hint || '').trim();
  if (!raw || raw === 'Added in your routine builder') return '';
  return raw;
}

watch(() => props.dateKey, () => { keptOpen.value = false; });

watch(() => [props.checklist.remaining, props.checklist.kept], async () => {
  const before = typeof document !== 'undefined' && document.activeElement;
  if (!before?.matches('[data-today-check-in]:focus-visible') || !surface.value?.contains(before)) return;
  await nextTick();
  if (before.isConnected && before.getClientRects().length > 0) return;
  surface.value?.querySelector('[data-today-open-check-in], [data-today-kept-toggle]')?.focus();
});
</script>

<template>
  <section ref="surface" class="today-plan" data-calm-panel aria-labelledby="today-plan-title">
    <header class="today-plan__header">
      <div class="today-plan__top">
        <div class="today-plan__title-wrap">
          <h1 id="today-plan-title">Today</h1>
          <time class="today-plan__date" :datetime="dateKey">{{ dateLabel }}</time>
        </div>
        <button
          v-if="!loading && checklist.state !== 'empty'"
          type="button"
          class="today-plan__add-btn"
          @click="emit('add')"
        >
          <Plus :size="17" aria-hidden="true" />
          <span>Add habit</span>
        </button>
      </div>

      <div v-if="total && !loading" class="today-plan__summary">
        <div class="today-plan__summary-row">
          <span class="today-plan__kept-status" role="status">{{ checklist.kept.length }} of {{ total }} kept</span>
          <div class="today-plan__summary-metrics">
            <span class="today-plan__points">{{ goalSummary.pointsLabel }}</span>
            <span
              v-if="goalSummary.badgeText"
              class="today-plan__goal-chip"
              :class="`today-plan__goal-chip--${goalSummary.tone}`"
            >
              {{ goalSummary.badgeText }}
            </span>
          </div>
        </div>
        <progress
          class="today-plan__meter"
          :max="total"
          :value="checklist.kept.length"
          aria-label="Habits kept today"
        />
      </div>
    </header>

    <p v-if="loading" class="today-plan__notice" role="status">Loading today’s list…</p>
    <div v-else-if="checklist.state === 'empty' || checklist.state === 'rest'" class="today-plan__notice">
      <h2>{{ checklist.state === 'empty' ? 'Start with one habit' : 'Nothing scheduled today' }}</h2>
      <p v-if="checklist.state === 'empty'">Pick something you’d like to do regularly.</p>
      <button v-if="checklist.state === 'empty'" type="button" class="today-plan__primary" @click="emit('add')">
        <Plus :size="18" aria-hidden="true" /> Add a habit
      </button>
      <button v-else type="button" class="today-plan__link" @click="emit('schedule')">
        View your habits <ArrowRight :size="16" aria-hidden="true" />
      </button>
    </div>

    <template v-else>
      <div v-if="checklist.state === 'complete'" class="today-plan__complete">
        <CheckCircle2 :size="20" aria-hidden="true" />
        <div class="today-plan__complete-copy">
          <p class="today-plan__complete-title">All habits kept today.</p>
          <p class="today-plan__complete-sub">{{ goalSummary.pointsLabel }} earned on your daily list.</p>
        </div>
      </div>

      <div v-if="checklist.remaining.length > 0" class="today-plan__group">
        <ul aria-label="Habits remaining today" class="today-plan__list">
          <template v-for="section in remainingSections" :key="section.id">
            <li
              v-if="section.label"
              role="presentation"
              class="today-plan__phase-head"
            >
              <span>{{ section.label }}</span>
              <span class="today-plan__phase-count">{{ section.rows.length }}</span>
            </li>
            <li
              v-for="{ habit, status } in section.rows"
              :key="habit.id"
              :class="{ 'today-plan__spotlight-item': section.isNext && checklist.remaining.length > 1 }"
            >
              <button
                type="button"
                class="today-plan__habit"
                :class="{
                  'is-next': checklist.nextHabitId === habit.id,
                  'is-due': checklist.nextHabitId === habit.id && nextIsDue,
                  'is-failed': status === 'failed',
                }"
                :aria-pressed="status === 'kept'"
                :aria-disabled="isWaiting(status) ? 'true' : undefined"
                :data-today-open-check-in="!isWaiting(status) ? '' : undefined"
                data-today-check-in
                @click="!isWaiting(status) && emit('toggle', habit)"
              >
                <CheckInIndicator :kept="status === 'kept'">
                  <Clock3 v-if="isWaiting(status)" :size="15" />
                </CheckInIndicator>
                <span class="today-plan__habit-body">
                  <span class="today-plan__habit-head">
                    <span class="today-plan__habit-name">{{ displayHabitName(habit) }}</span>
                    <span class="today-plan__habit-meta">
                      <span v-if="habitStart(habit)" class="today-plan__habit-time">{{ habitStart(habit) }}</span>
                      <span class="today-plan__habit-pts">{{ habitPointsLabel(habit) }}</span>
                      <span
                        v-if="checklist.nextHabitId === habit.id"
                        class="today-plan__next"
                        :class="{ 'is-due': nextIsDue }"
                      >
                        {{ nextIsDue ? 'Due now' : 'Up next' }}
                      </span>
                    </span>
                  </span>
                  <span
                    v-if="statusLabel[status]"
                    class="today-plan__habit-note"
                    :class="{ 'is-error': status === 'failed' }"
                  >
                    {{ statusLabel[status] }}
                  </span>
                  <span
                    v-else-if="checklist.nextHabitId === habit.id && habitHint(habit)"
                    class="today-plan__habit-hint"
                  >
                    {{ habitHint(habit) }}
                  </span>
                </span>
              </button>
            </li>
          </template>
        </ul>
      </div>

      <div v-if="checklist.kept.length > 0" class="today-plan__group">
        <button
          type="button"
          class="today-plan__kept-toggle"
          data-today-kept-toggle
          :aria-expanded="keptOpen"
          aria-controls="today-kept-list"
          @click="keptOpen = !keptOpen"
        >
          <span>Kept today</span>
          <span class="today-plan__kept-badge">{{ checklist.kept.length }}</span>
          <ChevronDown :size="17" aria-hidden="true" />
        </button>
        <ul
          v-show="keptOpen"
          id="today-kept-list"
          aria-label="Kept habits"
          class="today-plan__list"
        >
          <li v-for="{ habit, status } in checklist.kept" :key="habit.id">
            <button
              type="button"
              class="today-plan__habit is-kept"
              :aria-pressed="true"
              :aria-disabled="isWaiting(status) ? 'true' : undefined"
              data-today-check-in
              @click="!isWaiting(status) && emit('toggle', habit)"
            >
              <CheckInIndicator :kept="true">
                <Clock3 v-if="isWaiting(status)" :size="15" />
              </CheckInIndicator>
              <span class="today-plan__habit-body">
                <span class="today-plan__habit-head">
                  <span class="today-plan__habit-name">{{ displayHabitName(habit) }}</span>
                  <span class="today-plan__habit-meta">
                    <span v-if="habitStart(habit)" class="today-plan__habit-time">{{ habitStart(habit) }}</span>
                    <span class="today-plan__habit-pts">{{ habitPointsLabel(habit) }}</span>
                  </span>
                </span>
                <span v-if="statusLabel[status]" class="today-plan__habit-note">{{ statusLabel[status] }}</span>
              </span>
            </button>
          </li>
        </ul>
      </div>
    </template>

    <footer v-if="!loading && (reminder || partnerStatus || total > 0)" class="today-plan__details">
      <p v-if="reminder" class="today-plan__reminder">
        <Bell :size="16" aria-hidden="true" />
        <span>{{ reminder }}</span>
      </p>
      <button
        v-else-if="checklist.state !== 'empty' && total > 0"
        type="button"
        class="today-plan__link today-plan__reminder-btn"
        @click="emit('open-reminders')"
      >
        <BellOff :size="16" aria-hidden="true" />
        <span>Reminders are off. Turn on in Settings</span>
      </button>

      <details
        v-if="partnerStatus"
        class="today-plan__household"
        @toggle="householdOpen = $event.currentTarget.open"
      >
        <summary class="today-plan__link today-plan__partner-toggle">
          <span class="today-plan__partner-label">
            <span>Partner</span>
            <span class="today-plan__partner-status">{{ partnerStatus }}</span>
          </span>
          <ChevronDown :size="16" aria-hidden="true" />
        </summary>
        <p v-if="householdOpen && partnerDate" class="today-plan__partner-date">
          Partner’s local day: <time :datetime="partnerDate">{{ partnerDateLabel }}</time>
        </p>
        <slot v-if="householdOpen" name="partner" />
      </details>
    </footer>
  </section>
</template>

<style scoped>
.today-plan {
  --tp-ink: var(--text-primary);
  --tp-muted: var(--text-secondary);
  --tp-ground: var(--page-bg);
  --tp-surface: color-mix(in srgb, var(--surface-card) 72%, var(--page-bg));
  --tp-surface-soft: color-mix(in srgb, var(--surface-card) 52%, var(--page-bg));
  --tp-border: color-mix(in srgb, var(--text-primary) 13%, var(--page-bg));
  --tp-border-strong: color-mix(in srgb, var(--text-primary) 26%, var(--page-bg));
  --tp-lime: var(--accent);
  --tp-lime-border: color-mix(in srgb, var(--text-primary) 26%, var(--accent));
  --tp-lime-hover: color-mix(in srgb, var(--text-primary) 6%, var(--accent));
  --tp-next-bg: color-mix(in srgb, var(--accent) 24%, var(--surface-card));
  --tp-next-border: color-mix(in srgb, var(--semantic-success) 34%, var(--page-bg));
  --tp-next-badge-bg: color-mix(in srgb, var(--accent) 62%, var(--surface-card));
  --tp-fill: color-mix(in srgb, var(--text-primary) 72%, var(--semantic-success));
  --tp-track: color-mix(in srgb, var(--surface-border) 78%, var(--page-bg));
  --tp-focus: color-mix(in srgb, var(--text-primary) 82%, var(--semantic-success));
  --tp-danger: color-mix(in srgb, var(--text-primary) 25%, var(--danger));
  --tp-danger-bg: color-mix(in srgb, var(--danger) 8%, var(--surface-card));
  --tp-danger-border: color-mix(in srgb, var(--danger) 36%, var(--page-bg));
  --tp-display: var(--font-display);
  --tp-font: var(--font-base);
  width: min(100%, 48rem);
  margin: clamp(1.5rem, 4vw, 3rem) auto 0;
  color: var(--tp-ink);
  font-family: var(--tp-font);
}

.today-plan__header {
  display: grid;
  gap: 1.05rem;
  margin-bottom: 1.5rem;
}

.today-plan__top {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 0.75rem 1.25rem;
}

.today-plan__title-wrap {
  min-width: 0;
}

.today-plan h1 {
  margin: 0 0 0.25rem;
  font-family: var(--tp-display);
  font-size: clamp(2.5rem, 6.5vw, 3.9rem);
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.03em;
  text-wrap: balance;
  overflow-wrap: break-word;
  min-width: 0;
}

.today-plan__date {
  display: inline-block;
  color: var(--tp-muted);
  font-size: 0.95rem;
}

.today-plan__add-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 44px;
  padding: 0.55rem 0.95rem;
  border: 1px solid var(--tp-border);
  border-radius: 12px;
  background: var(--tp-surface);
  color: var(--tp-ink);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 140ms ease-out, border-color 140ms ease-out, transform 120ms ease-out;
}

.today-plan__add-btn:hover {
  border-color: var(--tp-border-strong);
  background: var(--tp-surface-soft);
}

.today-plan__add-btn:active {
  transform: translateY(1px);
  background: var(--tp-ground);
}

.today-plan__summary {
  display: grid;
  gap: 0.65rem;
  padding: 0.95rem 1.05rem;
  border: 1px solid var(--tp-border);
  border-radius: 16px;
  background: var(--tp-surface-soft);
}

.today-plan__summary-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem 1rem;
}

.today-plan__kept-status {
  font-size: 0.9375rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.today-plan__summary-metrics {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.today-plan__points {
  color: var(--tp-muted);
  font-size: 0.875rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.today-plan__goal-chip {
  padding: 0.22rem 0.6rem;
  border: 1px solid var(--tp-border);
  border-radius: 999px;
  background: var(--tp-surface);
  color: var(--tp-ink);
  font-size: 0.78rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.today-plan__goal-chip--light,
.today-plan__goal-chip--solid {
  border-color: var(--tp-next-border);
  background: var(--tp-next-bg);
}

.today-plan__goal-chip--full {
  border-color: var(--tp-lime-border);
  background: var(--tp-lime);
}

.today-plan__meter {
  appearance: none;
  display: block;
  width: 100%;
  height: 0.5rem;
  overflow: hidden;
  border: 0;
  border-radius: 999px;
  background: var(--tp-track);
  color: var(--tp-fill);
}

.today-plan__meter::-webkit-progress-bar {
  border-radius: inherit;
  background: var(--tp-track);
}

.today-plan__meter::-webkit-progress-value {
  border-radius: inherit;
  background: var(--tp-fill);
}

.today-plan__meter::-moz-progress-bar {
  border-radius: inherit;
  background: var(--tp-fill);
}

.today-plan__group + .today-plan__group {
  margin-top: 1.25rem;
}

.today-plan__list {
  display: grid;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.today-plan__phase-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 0.65rem;
  padding: 0.2rem 0.25rem 0.1rem;
  color: var(--tp-muted);
  font-size: 0.8125rem;
  font-weight: 700;
}

.today-plan__phase-count {
  font-variant-numeric: tabular-nums;
}

.today-plan__spotlight-item {
  margin-bottom: 0.25rem;
}

.today-plan__habit,
.today-plan__kept-toggle,
.today-plan__primary,
.today-plan__link {
  min-height: 44px;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.today-plan__habit {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 0.85rem;
  padding: 0.82rem 0.95rem;
  border: 1px solid var(--tp-border);
  border-radius: 14px;
  background: var(--tp-surface);
  text-align: left;
  transition: background-color 140ms ease-out, border-color 140ms ease-out, transform 110ms ease-out;
}

.today-plan__habit:hover:not([aria-disabled='true']) {
  border-color: var(--tp-border-strong);
  background: var(--tp-ground);
}

.today-plan__habit:active:not([aria-disabled='true']) {
  transform: scale(0.994);
}

.today-plan__habit.is-next {
  border-color: var(--tp-next-border);
  background: var(--tp-next-bg);
}

.today-plan__habit.is-next:hover:not([aria-disabled='true']) {
  border-color: var(--tp-fill);
}

.today-plan__habit.is-failed {
  border-color: var(--tp-danger-border);
  background: var(--tp-danger-bg);
}

.today-plan__habit.is-kept {
  background: var(--tp-surface-soft);
}

.today-plan__habit.is-kept .today-plan__habit-name {
  color: var(--tp-muted);
}

.today-plan__habit[aria-disabled='true'] {
  cursor: default;
  opacity: 0.78;
}

.today-plan__habit-body {
  display: grid;
  flex: 1 1 auto;
  min-width: 0;
  gap: 0.28rem;
}

.today-plan__habit-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 0.85rem;
}

.today-plan__habit-name {
  flex: 1 1 auto;
  min-width: 0;
  font-weight: 600;
  line-height: 1.35;
  overflow-wrap: break-word;
}

.today-plan__habit-meta {
  display: inline-flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 0.4rem;
}

.today-plan__habit-time,
.today-plan__habit-pts {
  color: var(--tp-muted);
  font-size: 0.8125rem;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.today-plan__habit-pts {
  min-width: 3.45rem;
  padding: 0.14rem 0.45rem;
  border: 1px solid var(--tp-border);
  border-radius: 999px;
  background: var(--tp-ground);
  font-weight: 600;
  text-align: center;
}

.today-plan__next {
  padding: 0.18rem 0.58rem;
  border: 1px solid var(--tp-next-border);
  border-radius: 999px;
  background: var(--tp-next-badge-bg);
  color: var(--tp-ink);
  font-size: 0.78rem;
  font-weight: 700;
  white-space: nowrap;
}

.today-plan__next.is-due {
  border-color: var(--tp-lime-border);
  background: var(--tp-lime);
}

.today-plan__habit-note,
.today-plan__habit-hint {
  font-size: 0.8125rem;
  line-height: 1.4;
  color: var(--tp-muted);
}

.today-plan__habit-hint {
  display: -webkit-box;
  overflow: hidden;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.today-plan__habit-note.is-error {
  color: var(--tp-danger);
  font-weight: 600;
}

.today-plan__kept-toggle,
.today-plan__link {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.4rem 0.2rem;
  border: 0;
  border-radius: 8px;
  background: none;
  color: var(--tp-muted);
  font-weight: 600;
  text-align: left;
  transition: color 140ms ease-out;
}

.today-plan__kept-toggle {
  margin-bottom: 0.3rem;
  color: var(--tp-ink);
}

.today-plan__kept-toggle:hover > span:first-child,
.today-plan__link:hover {
  color: var(--tp-ink);
  text-decoration: underline;
  text-underline-offset: 0.2em;
}

.today-plan__kept-toggle:active,
.today-plan__link:active {
  transform: translateY(1px);
}

.today-plan__kept-toggle svg {
  transition: transform 150ms ease-out;
}

.today-plan__kept-toggle[aria-expanded='true'] svg {
  transform: rotate(180deg);
}

.today-plan__kept-badge {
  padding: 0.12rem 0.5rem;
  border: 1px solid var(--tp-border);
  border-radius: 999px;
  background: var(--tp-surface);
  color: var(--tp-muted);
  font-size: 0.8125rem;
  font-variant-numeric: tabular-nums;
}

.today-plan__notice {
  padding: 1.35rem 0;
  border-block: 1px solid var(--tp-border);
}

.today-plan__notice h2 {
  margin: 0 0 0.4rem;
  font-family: var(--tp-display);
  font-size: 1.35rem;
  font-weight: 700;
  line-height: 1.2;
  text-wrap: balance;
}

.today-plan__notice p {
  margin: 0;
  color: var(--tp-muted);
}

.today-plan__complete {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-bottom: 1rem;
  padding: 0.95rem 1.05rem;
  border: 1px solid var(--tp-next-border);
  border-radius: 14px;
  background: var(--tp-next-bg);
}

.today-plan__complete-copy {
  display: grid;
  gap: 0.15rem;
}

.today-plan__complete-title {
  margin: 0;
  font-weight: 700;
}

.today-plan__complete-sub {
  margin: 0;
  color: var(--tp-muted);
  font-size: 0.875rem;
}

.today-plan__primary {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  margin-top: 1rem;
  padding: 0.6rem 1.05rem;
  border: 1px solid var(--tp-lime-border);
  border-radius: 12px;
  background: var(--tp-lime);
  color: var(--tp-ink);
  font-weight: 700;
  transition: background-color 140ms ease-out, transform 110ms ease-out;
}

.today-plan__primary:hover {
  background: var(--tp-lime-hover);
}

.today-plan__primary:active {
  transform: translateY(1px);
}

.today-plan__details {
  display: grid;
  gap: 0.2rem;
  margin-top: 1.5rem;
  padding-top: 0.55rem;
  border-top: 1px solid var(--tp-border);
}

.today-plan__reminder {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 44px;
  margin: 0;
  color: var(--tp-muted);
  font-size: 0.875rem;
  font-variant-numeric: tabular-nums;
}

.today-plan__reminder-btn {
  font-size: 0.875rem;
}

.today-plan__partner-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
}

.today-plan__partner-label {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  min-width: 0;
}

.today-plan__partner-status {
  color: var(--tp-muted);
  font-size: 0.875rem;
}

.today-plan__details svg {
  flex: none;
}

.today-plan__household summary::-webkit-details-marker {
  display: none;
}

.today-plan__household[open] summary svg {
  transform: rotate(180deg);
}

.today-plan__partner-date {
  margin: 0 0 0.75rem;
  color: var(--tp-muted);
  font-size: 0.875rem;
}

.today-plan button:focus-visible,
.today-plan summary:focus-visible {
  outline: 2px solid var(--tp-focus);
  outline-offset: 2px;
  transition: none;
}

@media (max-width: 560px) {
  .today-plan__habit {
    align-items: flex-start;
    gap: 0.7rem;
    padding: 0.78rem 0.8rem;
  }

  .today-plan__habit-head {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.35rem;
  }

  .today-plan__habit-meta {
    justify-content: flex-start;
  }
}

@media (prefers-reduced-motion: reduce) {
  .today-plan__add-btn,
  .today-plan__habit,
  .today-plan__kept-toggle,
  .today-plan__kept-toggle svg,
  .today-plan__link,
  .today-plan__primary {
    transition: none;
  }
}
</style>
