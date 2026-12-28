<script setup>
import { computed, defineAsyncComponent, onMounted, ref, watch } from 'vue';
import {
  Calendar,
  Flame,
  Activity,
  FileSpreadsheet,
  ChevronDown,
} from 'lucide-vue-next';
import { callLocalApi } from '@/lib/apiClient';
import { biomarkerRowsToCsv, downloadCsv } from '@/lib/biomarkerExport';
import { buildPaceChartGeometry, buildRawConsistencyStrip } from '@/lib/focusPace';
import { buildFocusPatternSummary } from '@/lib/focusSessions';

const FocusGoalCard = defineAsyncComponent(() => import('@/Components/Focus/FocusGoalCard.vue'));

const props = defineProps({
  heatmapData: { type: Array, default: () => [] },
  hoveredHeatmapDay: { type: Number, default: null },
  hoveredHeatmapCell: { type: Object, default: null },
  habitStreaks: { type: Array, default: () => [] },
  biomarkers: { type: Object, default: () => ({ stiffnessMin: 0, energyRating: 8, note: '' }) },
  hydrationMl: { type: Number, default: 0 },
  monthScope: { type: String, default: () => new Date().toISOString().slice(0, 7) },
  month: { type: Number, default: () => new Date().getMonth() + 1 },
  year: { type: Number, default: () => new Date().getFullYear() },
  currentDay: { type: Number, default: () => new Date().getDate() },
  habits: { type: Array, default: () => [] },
  displayName: { type: String, default: 'You' },
  weekStart: { type: String, default: 'mon' },
  focusGoal: { type: Object, default: null },
  focusReadings: { type: Array, default: () => [] },
  todayDate: { type: String, default: '' },
  reviewsDone: { type: Number, default: 0 },
  tweaksKept: { type: Number, default: 0 },
  tweaksTotal: { type: Number, default: 0 },
  linkedHabitKept: { type: Number, default: 0 },
  linkedHabitScheduled: { type: Number, default: 0 },
  focusSessions: { type: Array, default: () => [] },
});

const focusPatternSummary = computed(() => buildFocusPatternSummary(props.focusSessions));
const showAllStreaks = ref(false);

const linkedConsistencyPct = computed(() => (
  props.linkedHabitScheduled > 0
    ? Math.round((props.linkedHabitKept / props.linkedHabitScheduled) * 100)
    : 0
));

const focusPaceSummary = computed(() => buildPaceChartGeometry({
  goal: props.focusGoal,
  readings: props.focusReadings,
  today: props.todayDate,
}));

const rawConsistencyRows = computed(() => buildRawConsistencyStrip({
  reviewsDone: props.reviewsDone,
  reviewsPossible: 4,
  tweaksKept: props.tweaksKept,
  tweaksTotal: props.tweaksTotal,
  linkedHabitKept: props.linkedHabitKept,
  linkedHabitScheduled: props.linkedHabitScheduled,
  focusLabel: focusPaceSummary.value?.statusLabel || (props.focusGoal ? 'Active' : 'No active focus'),
}));

const emit = defineEmits([
  'update:hoveredHeatmapDay',
  'select-heatmap-day',
  'open-habits',
  'open-review',
  'toast',
]);

const DAY_NAMES_SUN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS = computed(() => (
  props.weekStart === 'sun'
    ? DAY_NAMES_SUN
    : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
));
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const savedBiomarkers = ref([]);
const biomarkerLoadError = ref(false);
const selectedDay = ref(null);

watch(() => props.monthScope, () => {
  selectedDay.value = null;
  emit('update:hoveredHeatmapDay', null);
});

const activeDay = computed(() => props.hoveredHeatmapCell
  || props.heatmapData.find((cell) => cell.day === selectedDay.value && !cell.isFuture)
  || null);

const allActiveStreaks = computed(() => props.habitStreaks.filter((habit) => habit.current > 0));
const activeStreaks = computed(() => (
  showAllStreaks.value ? allActiveStreaks.value : allActiveStreaks.value.slice(0, 5)
));

const totals = computed(() => props.heatmapData.reduce((result, cell) => {
  if (!cell.isFuture) {
    result.kept += cell.completed;
    result.scheduledKept += cell.scheduledCompleted;
    result.scheduled += cell.total;
    if (cell.completed > 0) result.activeDays += 1;
  }
  return result;
}, { kept: 0, scheduledKept: 0, scheduled: 0, activeDays: 0 }));

const keptRate = computed(() => {
  if (!totals.value.scheduled) return 0;
  return Math.round((totals.value.scheduledKept / totals.value.scheduled) * 100);
});

const hasUnknownSchedules = computed(() => props.heatmapData.some((cell) => !cell.isFuture && !cell.scheduleKnown));

const leadingSpacers = computed(() => {
  const firstDow = new Date(props.year, props.month - 1, 1).getDay();
  return props.weekStart === 'sun' ? firstDow : (firstDow + 6) % 7;
});

function describeDay(cell) {
  if (!cell) return '';
  const dowIndex = new Date(props.year, props.month - 1, cell.day).getDay();
  const weekday = DAY_NAMES_SUN[dowIndex];
  const monthName = MONTH_NAMES[(props.month - 1) % 12] || '';
  const dateLabel = `${weekday}, ${cell.day} ${monthName}`;
  if (cell.isFuture) return `${dateLabel}, upcoming`;
  if (!cell.scheduleKnown) return `${dateLabel}: ${cell.completed} kept, schedule history unavailable`;
  if (!cell.total) return cell.completed ? `${dateLabel}: ${cell.completed} kept` : `${dateLabel}, nothing scheduled`;
  const extra = cell.completed - cell.scheduledCompleted;
  return `${dateLabel}: ${cell.scheduledCompleted} of ${cell.total} habits kept${extra > 0 ? `, ${extra} additional` : ''}`;
}

const exportSavedBiomarkers = () => {
  if (!savedBiomarkers.value.length) return;
  const filename = `habuilt_observations_${new Date().toISOString().slice(0, 10)}.csv`;
  downloadCsv(filename, biomarkerRowsToCsv(savedBiomarkers.value));
  emit('toast', 'Observations exported as CSV.');
};

onMounted(async () => {
  const data = await callLocalApi('/api/user-biomarkers', 'GET', null, { returnError: true });
  if (Array.isArray(data)) {
    savedBiomarkers.value = data;
  } else if (data && data.offline) {
    biomarkerLoadError.value = true;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('habuilt:read-failed'));
    }
  }
});
</script>

<template>
  <div class="pa-root">
    <section class="pa-card" aria-labelledby="pa-calendar-title">
      <div class="pa-card__head">
        <div class="pa-card__title-group">
          <Calendar :size="18" class="pa-card__icon" aria-hidden="true" />
          <h2 id="pa-calendar-title">Daily check-ins</h2>
        </div>
        <div class="pa-legend" aria-hidden="true">
          <span class="pa-legend__label">Less</span>
          <span class="pa-legend__swatch pa-lvl-0"></span>
          <span class="pa-legend__swatch pa-lvl-1"></span>
          <span class="pa-legend__swatch pa-lvl-2"></span>
          <span class="pa-legend__swatch pa-lvl-3"></span>
          <span class="pa-legend__swatch pa-lvl-4"></span>
          <span class="pa-legend__label">More</span>
        </div>
      </div>

      <dl class="pa-metrics">
        <div class="pa-metric pa-metric--rate">
          <dt>Kept rate</dt>
          <dd class="mono-num">{{ totals.scheduled ? `${keptRate}%` : '—' }}</dd>
        </div>
        <div class="pa-metric pa-metric--kept">
          <dt>Kept</dt>
          <dd class="mono-num">{{ totals.kept }}</dd>
        </div>
        <div class="pa-metric pa-metric--scheduled">
          <dt>Scheduled</dt>
          <dd class="mono-num">{{ totals.scheduled }}</dd>
        </div>
        <div class="pa-metric pa-metric--days">
          <dt>Active days</dt>
          <dd class="mono-num">{{ totals.activeDays }}</dd>
        </div>
      </dl>
      <p v-if="hasUnknownSchedules" class="pa-detail__hint">Kept rate uses days with a saved schedule.</p>

      <div class="pa-calendar">
        <div class="pa-calendar__weekdays" aria-hidden="true">
          <span v-for="dayName in WEEKDAYS" :key="dayName" class="pa-calendar__weekday">{{ dayName }}</span>
        </div>

        <div class="pa-calendar__grid" role="group" aria-label="Check-ins by day">
          <span
            v-for="spacer in leadingSpacers"
            :key="'spacer-' + spacer"
            class="pa-calendar__spacer"
            aria-hidden="true"
          ></span>
          <button
            v-for="cell in heatmapData"
            :key="'hm-cell-' + cell.day"
            type="button"
            class="pa-day-btn"
            :class="[
              `pa-lvl-${cell.level}`,
              {
                'pa-day-btn--today': cell.isToday,
                'pa-day-btn--future': cell.isFuture,
                'pa-day-btn--unscheduled': !cell.total && !cell.isFuture,
              },
            ]"
            :aria-label="describeDay(cell)"
            :aria-pressed="selectedDay === cell.day"
            :aria-current="cell.isToday ? 'date' : undefined"
            :disabled="cell.isFuture"
            @mouseenter="emit('update:hoveredHeatmapDay', cell.day)"
            @mouseleave="emit('update:hoveredHeatmapDay', null)"
            @focus="emit('update:hoveredHeatmapDay', cell.day)"
            @blur="emit('update:hoveredHeatmapDay', null)"
            @click="selectedDay = selectedDay === cell.day ? null : cell.day"
          >
            <span class="pa-day-btn__num mono-num">{{ cell.day }}</span>
          </button>
        </div>
      </div>

      <div class="pa-detail" :class="{ 'pa-detail--selected': Boolean(activeDay && !activeDay.isFuture) }">
        <span v-if="activeDay && !activeDay.isFuture" class="pa-detail__text" role="status">{{ describeDay(activeDay) }}</span>
        <span v-else class="pa-detail__hint">Select a day to see its check-ins.</span>
        <div class="pa-detail__actions">
          <button v-if="selectedDay !== null" type="button" class="pa-detail__action" @click="emit('select-heatmap-day', selectedDay)">Open day</button>
          <button v-else type="button" class="pa-detail__action" @click="emit('open-habits')">Open Habits</button>
          <button type="button" class="pa-detail__action" @click="emit('open-review')">Open Review</button>
        </div>
      </div>
    </section>

    <FocusGoalCard
      v-if="focusGoal"
      :goal="focusGoal"
      :readings="focusReadings"
      :habits="habits"
      :today-date="todayDate"
      :linked-consistency-pct="linkedConsistencyPct"
      :readonly="true"
    />

    <section v-if="focusGoal || tweaksTotal > 0 || reviewsDone > 0" class="pa-card" aria-labelledby="pa-consistency-title">
      <div class="pa-card__head">
        <div class="pa-card__title-group">
          <h2 id="pa-consistency-title">Consistency summary</h2>
        </div>
      </div>
      <dl class="pa-strip">
        <div v-for="row in rawConsistencyRows" :key="row.id" class="pa-strip__row">
          <dt>{{ row.label }}</dt>
          <dd class="mono-num">{{ row.value }}</dd>
        </div>
      </dl>
    </section>

    <section v-if="focusPatternSummary.ready" class="pa-card" aria-labelledby="pa-focus-sessions-title">
      <div class="pa-card__head">
        <div class="pa-card__title-group">
          <h2 id="pa-focus-sessions-title">Focus sessions logged</h2>
        </div>
        <button type="button" class="pa-detail__action" @click="emit('open-review')">Open Review</button>
      </div>
      <dl class="pa-strip">
        <div class="pa-strip__row">
          <dt>Logged with Feel Check</dt>
          <dd class="mono-num">{{ focusPatternSummary.count }}</dd>
        </div>
        <div class="pa-strip__row">
          <dt>Time of day</dt>
          <dd class="mono-num">
            AM {{ focusPatternSummary.byTimeOfDay.morning }} · Mid {{ focusPatternSummary.byTimeOfDay.midday }} · Eve {{ focusPatternSummary.byTimeOfDay.evening }} · Night {{ focusPatternSummary.byTimeOfDay.night }}
          </dd>
        </div>
        <div v-if="focusPatternSummary.topChallenge" class="pa-strip__row">
          <dt>Most common challenge</dt>
          <dd>{{ focusPatternSummary.topChallenge }}</dd>
        </div>
        <div v-if="focusPatternSummary.topAttention" class="pa-strip__row">
          <dt>Most common attention</dt>
          <dd>{{ focusPatternSummary.topAttention }}</dd>
        </div>
      </dl>
      <p class="pa-biomarkers__copy">{{ focusPatternSummary.disclaimer }}</p>
    </section>

    <section v-if="allActiveStreaks.length" class="pa-card pa-card--streaks" aria-labelledby="pa-streaks-title">
      <div class="pa-card__head">
        <div class="pa-card__title-group">
          <span class="pa-card__badge pa-card__badge--amber" aria-hidden="true">
            <Flame :size="16" />
          </span>
          <h2 id="pa-streaks-title">Habit streaks</h2>
        </div>
        <button
          v-if="allActiveStreaks.length > 5"
          type="button"
          class="pa-detail__action"
          :aria-expanded="showAllStreaks"
          @click="showAllStreaks = !showAllStreaks"
        >
          {{ showAllStreaks ? 'Show fewer' : `Show all (${allActiveStreaks.length})` }}
        </button>
      </div>

      <ul class="pa-streaks">
        <li v-for="streak in activeStreaks" :key="'streak-' + streak.id" class="pa-streaks__row">
          <div class="pa-streaks__info">
            <span class="pa-streaks__name">{{ streak.name }}</span>
            <progress
              class="pa-streaks__meter"
              :value="Math.min(14, streak.current)"
              max="14"
              aria-hidden="true"
            />
          </div>
          <span
            class="pa-streaks__pill mono-num"
            :class="{ 'pa-streaks__pill--strong': streak.current >= 7 }"
          >
            {{ streak.current }} {{ streak.current === 1 ? 'day' : 'days' }}
          </span>
        </li>
      </ul>
    </section>

    <details class="pa-card pa-biomarkers">
      <summary class="pa-biomarkers__summary">
        <span class="pa-card__title-group">
          <span class="pa-card__badge pa-card__badge--ops" aria-hidden="true">
            <Activity :size="16" />
          </span>
          <span>Saved observations</span>
        </span>
        <span class="pa-biomarkers__meta">
          <span class="pa-biomarkers__count mono-num">
            {{ savedBiomarkers.length }} {{ savedBiomarkers.length === 1 ? 'entry' : 'entries' }}
          </span>
          <ChevronDown :size="18" class="pa-biomarkers__chevron" aria-hidden="true" />
        </span>
      </summary>

      <div class="pa-biomarkers__body">
        <div class="pa-biomarkers__bar">
          <p class="pa-biomarkers__copy">
            Download the dates and details of your saved observations.
          </p>
          <button type="button" class="pa-export-btn" :disabled="!savedBiomarkers.length" @click="exportSavedBiomarkers">
            <FileSpreadsheet :size="16" aria-hidden="true" />
            <span>Export observations (CSV)</span>
          </button>
        </div>

        <p v-if="biomarkerLoadError" class="pa-biomarkers__empty" role="alert">
          Saved observations could not be loaded.
        </p>
        <p v-else-if="savedBiomarkers.length === 0" class="pa-biomarkers__empty">
          No saved observations yet.
        </p>
        <ul v-else class="pa-biomarkers__list">
          <li
            v-for="row in savedBiomarkers"
            :key="row.id || row.log_date"
            class="pa-biomarkers__row"
          >
            <div class="pa-biomarkers__row-main">
              <strong class="pa-biomarkers__date mono-num">{{ row.log_date }}</strong>
              <span class="pa-biomarkers__stats mono-num">
                <span class="pa-stat-chip pa-stat-chip--amber">Stiffness {{ row.stiffness_minutes ?? 0 }} min</span>
                <span class="pa-stat-chip pa-stat-chip--violet">Energy {{ row.energy_level ?? '—' }}/10</span>
                <span class="pa-stat-chip pa-stat-chip--ops">Water {{ row.hydration_ml ?? 0 }} ml</span>
              </span>
            </div>
            <p v-if="row.notes" class="pa-biomarkers__note">{{ row.notes }}</p>
          </li>
        </ul>
      </div>
    </details>
  </div>
</template>

<style scoped>
.pa-root {
  --pa-surface: var(--page-bg);
  --pa-card: color-mix(in srgb, var(--surface-card) 94%, var(--page-bg));
  --pa-ink: var(--text-primary);
  --pa-muted: var(--text-secondary);
  --pa-line: var(--surface-border);
  --pa-line-strong: color-mix(in srgb, var(--text-primary) 26%, var(--surface-border));
  --pa-focus: var(--semantic-success);
  --pa-accent: var(--accent);
  --pa-accent-border: color-mix(in srgb, var(--text-primary) 24%, var(--accent));
  --pa-lvl-0-bg: var(--surface-card);
  --pa-lvl-1-bg: color-mix(in srgb, var(--phase-morning) 22%, var(--surface-card));
  --pa-lvl-2-bg: color-mix(in srgb, var(--tier-solid) 20%, var(--accent));
  --pa-lvl-3-bg: color-mix(in srgb, var(--accent) 70%, var(--tier-full));
  --pa-lvl-4-bg: color-mix(in srgb, var(--tier-full) 28%, var(--accent));
  --pa-hover-bg: color-mix(in srgb, var(--accent) 18%, var(--pa-card));
  --pa-active-bg: color-mix(in srgb, var(--accent) 32%, var(--pa-card));
  --pa-font-display: var(--font-display);
  --pa-font-base: var(--font-base);
  --pa-radius-card: 18px;
  --pa-radius-control: 10px;
  display: grid;
  gap: 1rem;
  color: var(--pa-ink);
  font-family: var(--pa-font-base);
}

.pa-card {
  padding: clamp(1.1rem, 3vw, 1.5rem);
  border: 1px solid var(--pa-line);
  border-radius: var(--pa-radius-card);
  background: var(--pa-card);
}

.pa-card--streaks {
  border-color: color-mix(in srgb, var(--phase-morning) 28%, var(--pa-line));
  background: linear-gradient(
    145deg,
    var(--surface-card),
    color-mix(in srgb, var(--brand-amber) 14%, var(--surface-card))
  );
}

.pa-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem 1rem;
}

.pa-card__title-group {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
}

.pa-card__icon {
  color: var(--cat-work);
  flex-shrink: 0;
}

.pa-card__badge {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  flex-shrink: 0;
}

.pa-card__badge--amber {
  background: color-mix(in srgb, var(--phase-morning) 18%, var(--surface-card));
  color: var(--phase-morning-ink);
}

.pa-card__badge--ops {
  background: color-mix(in srgb, var(--cat-ops) 16%, var(--surface-card));
  color: var(--cat-ops-ink);
}

.pa-root h2 {
  margin: 0;
  font-family: var(--pa-font-display);
  font-size: clamp(1.2rem, 2.8vw, 1.45rem);
  font-weight: 750;
  line-height: 1.15;
  letter-spacing: -0.02em;
  text-wrap: balance;
  overflow-wrap: break-word;
  min-width: 0;
}

.pa-legend {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}

.pa-legend__label {
  font-size: 0.78rem;
  color: var(--pa-muted);
}

.pa-legend__swatch {
  width: 12px;
  height: 12px;
  border-radius: 3px;
  border: 1px solid var(--pa-line);
}

.pa-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.65rem;
  margin: 1rem 0 0;
  padding: 0.85rem 0;
  border-top: 1px solid var(--pa-line);
  border-bottom: 1px solid var(--pa-line);
}

.pa-metric {
  --metric-accent: var(--semantic-success);
  --metric-ink: var(--text-primary);
  display: grid;
  gap: 0.2rem;
  min-width: 0;
  padding: 0.65rem 0.75rem;
  border: 1px solid color-mix(in srgb, var(--metric-accent) 26%, var(--pa-line));
  border-radius: 12px;
  background: color-mix(in srgb, var(--metric-accent) 7%, var(--surface-card));
}

.pa-metric--rate {
  --metric-accent: var(--tier-solid);
  --metric-ink: var(--tier-solid-ink);
}

.pa-metric--kept {
  --metric-accent: var(--tier-full);
  --metric-ink: var(--tier-full-ink);
}

.pa-metric--scheduled {
  --metric-accent: var(--cat-rest);
  --metric-ink: var(--cat-rest-ink);
}

.pa-metric--days {
  --metric-accent: var(--phase-morning);
  --metric-ink: var(--phase-morning-ink);
}

.pa-metric dt {
  color: var(--metric-ink);
  font-size: 0.78rem;
  font-weight: 700;
}

.pa-metric dd {
  margin: 0;
  color: var(--pa-ink);
  font-size: 1.35rem;
  font-weight: 750;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}

.pa-calendar {
  margin-top: 1rem;
}

.pa-calendar__weekdays {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 0.35rem;
  margin-bottom: 0.4rem;
}

.pa-calendar__weekday {
  text-align: center;
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--pa-muted);
}

.pa-calendar__grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 0.35rem;
}

.pa-calendar__spacer {
  min-height: 44px;
}

.pa-day-btn {
  display: grid;
  place-items: center;
  min-height: 44px;
  width: 100%;
  border: 1px solid var(--pa-line);
  border-radius: var(--pa-radius-control);
  background: var(--pa-lvl-0-bg);
  color: var(--pa-ink);
  font-family: var(--pa-font-base);
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease, transform 0.1s ease;
}

.pa-lvl-0 { background: var(--pa-lvl-0-bg); }
.pa-lvl-1 {
  background: var(--pa-lvl-1-bg);
  border-color: color-mix(in srgb, var(--phase-morning) 40%, var(--pa-line));
}
.pa-lvl-2 {
  background: var(--pa-lvl-2-bg);
  border-color: color-mix(in srgb, var(--tier-solid) 40%, var(--pa-line));
}
.pa-lvl-3 {
  background: var(--pa-lvl-3-bg);
  border-color: color-mix(in srgb, var(--tier-full) 38%, var(--accent));
}
.pa-lvl-4 {
  background: var(--pa-lvl-4-bg);
  border-color: color-mix(in srgb, var(--tier-full) 52%, var(--pa-line));
}

.pa-day-btn--unscheduled {
  background: var(--pa-card);
  border-style: dashed;
}

.pa-day-btn--today {
  box-shadow: inset 0 0 0 2px var(--cat-work);
  font-weight: 750;
}

.pa-day-btn[aria-pressed='true'] {
  outline: 2px solid var(--pa-ink);
  outline-offset: -2px;
}

.pa-day-btn:hover:not(:disabled) {
  transform: translateY(-1px);
  border-color: var(--pa-ink);
}

.pa-day-btn:active:not(:disabled) {
  transform: scale(0.95);
}

.pa-day-btn:disabled {
  background: var(--pa-surface);
  border-color: var(--pa-line);
  color: var(--pa-muted);
  cursor: not-allowed;
  opacity: 0.56;
}

.pa-day-btn__num {
  font-variant-numeric: tabular-nums;
}

.pa-detail {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 1rem;
  margin-top: 0.9rem;
  padding: 0.65rem 0.85rem;
  border: 1px solid var(--pa-line);
  border-radius: var(--pa-radius-control);
  background: var(--pa-surface);
  min-height: 44px;
  transition: background-color 0.16s ease, border-color 0.16s ease;
}

.pa-detail--selected {
  border-color: color-mix(in srgb, var(--tier-solid) 38%, var(--pa-line));
  background: color-mix(in srgb, var(--tier-solid) 9%, var(--surface-card));
}

.pa-detail__text {
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--pa-ink);
}

.pa-detail__hint {
  font-size: 0.875rem;
  color: var(--pa-muted);
}

.pa-detail__actions {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}

.pa-detail__action,
.pa-export-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  min-height: 44px;
  padding: 0.5rem 0.95rem;
  border: 1px solid var(--pa-line);
  border-radius: 999px;
  background: var(--pa-card);
  color: var(--pa-ink);
  font-family: var(--pa-font-base);
  font-size: 0.875rem;
  font-weight: 650;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
}

.pa-detail__action:hover:not(:disabled),
.pa-export-btn:hover:not(:disabled) {
  background: var(--pa-hover-bg);
  border-color: var(--pa-line-strong);
}

.pa-detail__action:active:not(:disabled),
.pa-export-btn:active:not(:disabled) {
  background: var(--pa-active-bg);
  transform: translateY(1px);
}

.pa-detail__action:disabled,
.pa-export-btn:disabled {
  background: var(--pa-surface);
  border-color: var(--pa-line);
  color: var(--pa-muted);
  cursor: not-allowed;
}

.pa-streaks {
  list-style: none;
  margin: 0.85rem 0 0;
  padding: 0;
}

.pa-streaks__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  min-height: 44px;
  padding: 0.45rem 0;
}

.pa-streaks__row + .pa-streaks__row {
  border-top: 1px solid color-mix(in srgb, var(--phase-morning) 20%, var(--pa-line));
}

.pa-streaks__info {
  display: grid;
  flex: 1 1 auto;
  min-width: 0;
  gap: 0.35rem;
}

.pa-streaks__name {
  font-size: 0.9375rem;
  font-weight: 650;
  min-width: 0;
  overflow-wrap: break-word;
}

.pa-streaks__meter {
  appearance: none;
  display: block;
  width: min(100%, 14rem);
  height: 4px;
  border: 0;
  border-radius: 999px;
  background: color-mix(in srgb, var(--phase-morning) 14%, var(--surface-wash));
  overflow: hidden;
}

.pa-streaks__meter::-webkit-progress-bar {
  border-radius: 999px;
  background: color-mix(in srgb, var(--phase-morning) 14%, var(--surface-wash));
}

.pa-streaks__meter::-webkit-progress-value {
  border-radius: 999px;
  background: linear-gradient(90deg, var(--phase-morning), var(--tier-full));
}

.pa-streaks__meter::-moz-progress-bar {
  border-radius: 999px;
  background: linear-gradient(90deg, var(--phase-morning), var(--tier-full));
}

.pa-streaks__pill {
  flex-shrink: 0;
  padding: 0.25rem 0.65rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--phase-morning) 34%, var(--pa-line));
  background: color-mix(in srgb, var(--phase-morning) 14%, var(--surface-card));
  color: var(--phase-morning-ink);
  font-size: 0.8125rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.pa-streaks__pill--strong {
  background: color-mix(in srgb, var(--tier-full) 20%, var(--accent));
  border-color: color-mix(in srgb, var(--tier-full) 45%, var(--pa-line));
  color: var(--tier-full-ink);
}

.pa-biomarkers {
  padding-top: 0.4rem;
  padding-bottom: 0.4rem;
}

.pa-biomarkers[open] {
  padding-bottom: clamp(1.1rem, 3vw, 1.45rem);
}

.pa-biomarkers__summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  min-height: 44px;
  padding: 0.55rem 0;
  font-weight: 650;
  font-size: 0.95rem;
  list-style: none;
  cursor: pointer;
}

.pa-biomarkers__summary::-webkit-details-marker {
  display: none;
}

.pa-biomarkers__meta {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  color: var(--pa-muted);
  font-size: 0.85rem;
  font-weight: 600;
}

.pa-biomarkers__count {
  padding: 0.2rem 0.6rem;
  border-radius: 999px;
  background: var(--pa-surface);
  border: 1px solid var(--pa-line);
  font-variant-numeric: tabular-nums;
}

.pa-biomarkers__chevron {
  transition: transform 0.18s ease;
}

.pa-biomarkers[open] .pa-biomarkers__chevron {
  transform: rotate(180deg);
}

.pa-biomarkers__body {
  margin-top: 0.6rem;
  padding-top: 0.9rem;
  border-top: 1px solid var(--pa-line);
  display: grid;
  gap: 0.85rem;
}

.pa-biomarkers__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 1rem;
}

.pa-biomarkers__copy,
.pa-biomarkers__empty {
  margin: 0;
  font-size: 0.9rem;
  color: var(--pa-muted);
  line-height: 1.45;
}

.pa-biomarkers__list {
  list-style: none;
  margin: 0;
  padding: 0;
  border-top: 1px solid var(--pa-line);
}

.pa-biomarkers__row {
  display: grid;
  gap: 0.25rem;
  padding: 0.75rem 0;
}

.pa-biomarkers__row + .pa-biomarkers__row {
  border-top: 1px solid var(--pa-line);
}

.pa-biomarkers__row-main {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.35rem 1rem;
}

.pa-biomarkers__date {
  font-size: 0.9375rem;
  font-variant-numeric: tabular-nums;
}

.pa-biomarkers__stats {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
}

.pa-strip {
  display: grid;
  gap: 0.45rem;
  margin: 0;
}

.pa-strip__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.5rem 0.65rem;
  border: 1px solid var(--pa-line);
  border-radius: 12px;
  background: var(--page-bg);
}

.pa-strip__row dt {
  font-size: 0.86rem;
  color: var(--text-secondary);
}

.pa-strip__row dd {
  margin: 0;
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--text-primary);
}

.pa-stat-chip {
  padding: 0.16rem 0.55rem;
  border-radius: 999px;
  font-weight: 650;
}

.pa-stat-chip--amber {
  background: color-mix(in srgb, var(--phase-morning) 14%, var(--surface-card));
  color: var(--phase-morning-ink);
}

.pa-stat-chip--violet {
  background: color-mix(in srgb, var(--cat-rest) 14%, var(--surface-card));
  color: var(--cat-rest-ink);
}

.pa-stat-chip--ops {
  background: color-mix(in srgb, var(--cat-ops) 14%, var(--surface-card));
  color: var(--cat-ops-ink);
}

.pa-biomarkers__note {
  margin: 0;
  font-size: 0.875rem;
  color: var(--pa-ink);
}

.pa-root :is(button, summary):focus-visible {
  outline: 2px solid var(--pa-focus);
  outline-offset: 2px;
}

@media (max-width: 560px) {
  .pa-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .pa-calendar__grid,
  .pa-calendar__weekdays {
    gap: 0.25rem;
  }

  .pa-biomarkers__bar {
    flex-direction: column;
    align-items: stretch;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pa-day-btn,
  .pa-detail,
  .pa-detail__action,
  .pa-export-btn,
  .pa-biomarkers__chevron {
    transition: none;
  }
}
</style>
