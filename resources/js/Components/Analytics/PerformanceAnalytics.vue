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
import {
  buildFocusPatternSummary,
  formatTimeOfDaySummary,
  labelForAttention,
  labelForChallenge,
} from '@/lib/focusSessions';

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

const showConsistencyCard = computed(() => (
  Boolean(props.focusGoal) || props.tweaksTotal > 0 || props.reviewsDone > 0
));

const hasBentoRow = computed(() => (
  Boolean(props.focusGoal) || showConsistencyCard.value || focusPatternSummary.value.ready
));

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

// Pure-SVG weekday consistency sparkline (0-100% kept rate per weekday)
const weekdayBars = computed(() => {
  const order = props.weekStart === 'sun' ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 0];
  const buckets = new Map(order.map((dow) => [dow, { kept: 0, total: 0 }]));
  for (const cell of props.heatmapData) {
    if (cell.isFuture || !cell.scheduleKnown || !cell.total) continue;
    const dow = new Date(props.year, props.month - 1, cell.day).getDay();
    const bucket = buckets.get(dow);
    if (!bucket) continue;
    bucket.kept += Number(cell.scheduledCompleted) || 0;
    bucket.total += Number(cell.total) || 0;
  }
  const maxBarH = 38;
  return order.map((dow, index) => {
    const b = buckets.get(dow);
    const pct = b && b.total > 0 ? Math.round((b.kept / b.total) * 100) : null;
    const barH = pct === null ? 2 : Math.max(4, Math.round((pct / 100) * maxBarH));
    return {
      dow,
      label: DAY_NAMES_SUN[dow],
      pct,
      x: index * 48 + 10,
      barH,
      y: 54 - barH,
    };
  });
});

const hasWeekdaySparkData = computed(() => weekdayBars.value.some((b) => b.pct !== null));

const weekdaySparkSummary = computed(() => (
  `Weekday consistency: ${weekdayBars.value.map((b) => `${b.label} ${b.pct === null ? 'no data' : `${b.pct}%`}`).join(', ')}`
));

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

      <!-- Pure-SVG weekday consistency sparkline (zero chart library) -->
      <div v-if="hasWeekdaySparkData" class="pa-spark">
        <div class="pa-spark__head">
          <span class="pa-spark__title">Rhythm by weekday</span>
          <span class="pa-spark__sub">Kept share across this month</span>
        </div>
        <svg
          class="pa-spark__svg"
          viewBox="0 0 336 74"
          role="img"
          :aria-label="weekdaySparkSummary"
          preserveAspectRatio="xMidYMid meet"
        >
          <line x1="6" y1="54" x2="330" y2="54" class="pa-spark__baseline" />
          <g v-for="bar in weekdayBars" :key="`wbar-${bar.dow}`">
            <text
              :x="bar.x + 14"
              :y="Math.max(11, bar.y - 4)"
              text-anchor="middle"
              class="pa-spark__pct"
            >
              {{ bar.pct === null ? '—' : `${bar.pct}%` }}
            </text>
            <rect
              :x="bar.x"
              :y="bar.y"
              width="28"
              :height="bar.barH"
              rx="4"
              :class="[
                'pa-spark__bar',
                bar.pct !== null && bar.pct >= 80 ? 'pa-spark__bar--high' : '',
                bar.pct === null ? 'pa-spark__bar--empty' : '',
              ]"
            />
            <text
              :x="bar.x + 14"
              y="69"
              text-anchor="middle"
              class="pa-spark__day"
            >
              {{ bar.label }}
            </text>
          </g>
        </svg>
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

    <!-- 2-Column Desktop Bento Grid -->
    <div v-if="hasBentoRow" class="pa-bento">
      <div v-if="focusGoal" class="pa-bento__full">
        <FocusGoalCard
          :goal="focusGoal"
          :readings="focusReadings"
          :habits="habits"
          :today-date="todayDate"
          :linked-consistency-pct="linkedConsistencyPct"
          :readonly="true"
        />
      </div>

      <section
        v-if="showConsistencyCard"
        class="pa-card"
        :class="{ 'pa-bento__full': !focusPatternSummary.ready }"
        aria-labelledby="pa-consistency-title"
      >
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

      <section
        v-if="focusPatternSummary.ready"
        class="pa-card"
        :class="{ 'pa-bento__full': !showConsistencyCard }"
        aria-labelledby="pa-focus-sessions-title"
      >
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
            <dd class="mono-num">{{ formatTimeOfDaySummary(focusPatternSummary.byTimeOfDay) }}</dd>
          </div>
          <div v-if="focusPatternSummary.topChallenge" class="pa-strip__row">
            <dt>Most common challenge</dt>
            <dd>{{ labelForChallenge(focusPatternSummary.topChallenge) }}</dd>
          </div>
          <div v-if="focusPatternSummary.topAttention" class="pa-strip__row">
            <dt>Most common attention</dt>
            <dd>{{ labelForAttention(focusPatternSummary.topAttention) }}</dd>
          </div>
        </dl>
        <p class="pa-biomarkers__copy">{{ focusPatternSummary.disclaimer }}</p>
      </section>
    </div>

    <section v-if="allActiveStreaks.length" class="pa-card pa-card--streaks" aria-labelledby="pa-streaks-title">
      <div class="pa-card__head">
        <div class="pa-card__title-group">
          <Flame :size="17" class="pa-card__streak-icon" aria-hidden="true" />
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
          <Activity :size="17" class="pa-card__icon" aria-hidden="true" />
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
                <span class="pa-stat-chip">Stiffness {{ row.stiffness_minutes ?? 0 }} min</span>
                <span class="pa-stat-chip">Energy {{ row.energy_level ?? '—' }}/10</span>
                <span class="pa-stat-chip">Water {{ row.hydration_ml ?? 0 }} ml</span>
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
  display: grid;
  gap: 1rem;
  color: var(--ink-1);
  font-family: var(--font-base);
}

.pa-bento {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1rem;
}

@media (min-width: 900px) {
  .pa-bento {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
  }

  .pa-bento__full {
    grid-column: 1 / -1;
  }
}

.pa-card {
  padding: clamp(1.1rem, 2.8vw, 1.5rem);
  border: 1px solid var(--hairline);
  border-radius: var(--radius-card);
  background: var(--surface-1);
  min-width: 0;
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
  gap: 8px;
  min-width: 0;
}

.pa-card__icon,
.pa-card__streak-icon {
  color: var(--accent-olive);
  flex-shrink: 0;
}

.pa-root h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.125rem;
  font-weight: 650;
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: var(--ink-1);
  overflow-wrap: break-word;
  min-width: 0;
}

.pa-legend {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.pa-legend__label {
  font-size: 0.75rem;
  color: var(--ink-3);
}

.pa-legend__swatch {
  width: 12px;
  height: 12px;
  border-radius: 3px;
  border: 1px solid var(--hairline);
}

.pa-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.75rem 1rem;
  margin: 1rem 0 0;
  padding: 0.9rem 0;
  border-top: 1px solid var(--hairline);
  border-bottom: 1px solid var(--hairline);
}

.pa-metric {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.pa-metric dt {
  color: var(--ink-3);
  font-size: 0.78rem;
  font-weight: 550;
}

.pa-metric dd {
  margin: 0;
  font-family: var(--font-mono);
  color: var(--ink-1);
  font-size: 1.35rem;
  font-weight: 600;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}

.pa-calendar {
  margin-top: 1rem;
}

.pa-calendar__weekdays {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
  margin-bottom: 6px;
}

.pa-calendar__weekday {
  text-align: center;
  font-size: 0.75rem;
  font-weight: 550;
  color: var(--ink-3);
}

.pa-calendar__grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
}

.pa-calendar__spacer {
  min-height: 44px;
}

.pa-day-btn {
  display: grid;
  place-items: center;
  min-height: 44px;
  width: 100%;
  border: 1px solid var(--hairline);
  border-radius: var(--radius-chip);
  background: var(--canvas);
  color: var(--ink-1);
  font-family: var(--font-mono);
  font-size: 0.84rem;
  font-weight: 550;
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease, transform 0.12s ease;
}

.pa-lvl-0 {
  background: var(--canvas);
}

.pa-lvl-1 {
  background: color-mix(in srgb, var(--accent-olive) 14%, var(--surface-1));
  border-color: color-mix(in srgb, var(--accent-olive) 26%, var(--hairline));
}

.pa-lvl-2 {
  background: color-mix(in srgb, var(--accent-olive) 30%, var(--surface-1));
  border-color: color-mix(in srgb, var(--accent-olive) 44%, var(--hairline));
}

.pa-lvl-3 {
  background: color-mix(in srgb, var(--accent-lime) 68%, var(--surface-1));
  border-color: var(--accent-olive-border);
  color: var(--accent-ink);
}

.pa-lvl-4 {
  background: var(--accent-lime);
  border-color: var(--accent-olive-border);
  color: var(--accent-ink);
}

.pa-day-btn--unscheduled {
  background: var(--surface-1);
  border-style: dashed;
}

.pa-day-btn--today {
  box-shadow: inset 0 0 0 2px var(--accent-olive);
  font-weight: 650;
}

.pa-day-btn[aria-pressed='true'] {
  outline: 2px solid var(--ink-1);
  outline-offset: -2px;
}

.pa-day-btn:hover:not(:disabled) {
  border-color: var(--ink-1);
}

.pa-day-btn:active:not(:disabled) {
  transform: scale(0.96);
}

.pa-day-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.pa-day-btn__num {
  font-variant-numeric: tabular-nums;
}

/* Pure-SVG Mon-Sun Weekday Sparkline */
.pa-spark {
  margin-top: 1.1rem;
  padding-top: 1rem;
  border-top: 1px solid var(--hairline);
}

.pa-spark__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 12px;
  margin-bottom: 8px;
}

.pa-spark__title {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--ink-1);
}

.pa-spark__sub {
  font-size: 0.78rem;
  color: var(--ink-3);
}

.pa-spark__svg {
  display: block;
  width: 100%;
  max-width: 34rem;
  height: auto;
}

.pa-spark__baseline {
  stroke: var(--hairline-strong);
  stroke-width: 1;
}

.pa-spark__bar {
  fill: color-mix(in srgb, var(--accent-olive) 48%, var(--surface-2));
}

.pa-spark__bar--high {
  fill: var(--accent-lime);
  stroke: var(--accent-olive-border);
  stroke-width: 0.75;
}

.pa-spark__bar--empty {
  fill: var(--hairline);
}

.pa-spark__pct {
  fill: var(--ink-2);
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 600;
}

.pa-spark__day {
  fill: var(--ink-3);
  font-family: var(--font-base);
  font-size: 10px;
  font-weight: 500;
}

.pa-detail {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 14px;
  margin-top: 1rem;
  padding-top: 0.9rem;
  border-top: 1px solid var(--hairline);
  min-height: 44px;
}

.pa-detail__text {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--ink-1);
}

.pa-detail__hint {
  margin: 0.5rem 0 0;
  font-size: 0.84rem;
  color: var(--ink-3);
}

.pa-detail .pa-detail__hint {
  margin: 0;
}

.pa-detail__actions {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.pa-detail__action,
.pa-export-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid var(--hairline-strong);
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--ink-1);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease;
}

.pa-detail__action:hover:not(:disabled),
.pa-export-btn:hover:not(:disabled) {
  background: var(--canvas);
}

.pa-detail__action:disabled,
.pa-export-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.pa-strip {
  display: grid;
  margin: 0.85rem 0 0;
  padding: 0;
}

.pa-strip__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 0;
  border-top: 1px solid var(--hairline);
}

.pa-strip__row dt {
  font-size: 0.85rem;
  color: var(--ink-2);
}

.pa-strip__row dd {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--ink-1);
  text-align: right;
}

.pa-strip__row dd.mono-num {
  font-family: var(--font-mono);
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
  gap: 12px;
  min-height: 44px;
  padding: 10px 0;
  border-top: 1px solid var(--hairline);
}

.pa-streaks__info {
  display: grid;
  flex: 1 1 auto;
  min-width: 0;
  gap: 6px;
}

.pa-streaks__name {
  font-size: 0.9rem;
  font-weight: 550;
  color: var(--ink-1);
  overflow-wrap: break-word;
}

.pa-streaks__meter {
  appearance: none;
  display: block;
  width: min(100%, 14rem);
  height: 4px;
  border: 0;
  border-radius: 999px;
  background: var(--hairline);
  overflow: hidden;
}

.pa-streaks__meter::-webkit-progress-bar {
  border-radius: 999px;
  background: var(--hairline);
}

.pa-streaks__meter::-webkit-progress-value {
  border-radius: 999px;
  background: var(--accent-olive);
}

.pa-streaks__meter::-moz-progress-bar {
  border-radius: 999px;
  background: var(--accent-olive);
}

.pa-streaks__pill {
  flex-shrink: 0;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--hairline);
  background: var(--surface-2);
  color: var(--ink-1);
  font-family: var(--font-mono);
  font-size: 0.78rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.pa-streaks__pill--strong {
  background: var(--accent-lime);
  border-color: var(--accent-olive-border);
  color: var(--accent-ink);
}

.pa-biomarkers {
  padding-top: 0.4rem;
  padding-bottom: 0.4rem;
}

.pa-biomarkers[open] {
  padding-bottom: clamp(1.1rem, 2.8vw, 1.45rem);
}

.pa-biomarkers__summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 44px;
  padding: 8px 0;
  font-weight: 650;
  font-size: 0.95rem;
  color: var(--ink-1);
  list-style: none;
  cursor: pointer;
}

.pa-biomarkers__summary::-webkit-details-marker {
  display: none;
}

.pa-biomarkers__meta {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--ink-3);
  font-size: 0.82rem;
  font-weight: 600;
}

.pa-biomarkers__count {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
}

.pa-biomarkers__chevron {
  transition: transform 0.18s ease;
}

.pa-biomarkers[open] .pa-biomarkers__chevron {
  transform: rotate(180deg);
}

.pa-biomarkers__body {
  margin-top: 8px;
  padding-top: 12px;
  border-top: 1px solid var(--hairline);
  display: grid;
  gap: 12px;
}

.pa-biomarkers__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 14px;
}

.pa-biomarkers__copy,
.pa-biomarkers__empty {
  margin: 0.65rem 0 0;
  font-size: 0.85rem;
  color: var(--ink-2);
  line-height: 1.45;
}

.pa-biomarkers__bar .pa-biomarkers__copy,
.pa-biomarkers__empty {
  margin-top: 0;
}

.pa-biomarkers__list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.pa-biomarkers__row {
  display: grid;
  gap: 4px;
  padding: 10px 0;
  border-top: 1px solid var(--hairline);
}

.pa-biomarkers__row-main {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px 12px;
}

.pa-biomarkers__date {
  font-family: var(--font-mono);
  font-size: 0.875rem;
  font-variant-numeric: tabular-nums;
}

.pa-biomarkers__stats {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
  font-family: var(--font-mono);
  font-size: 0.78rem;
}

.pa-stat-chip {
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--ink-2);
  font-weight: 550;
}

.pa-biomarkers__note {
  margin: 0;
  font-size: 0.875rem;
  color: var(--ink-1);
}

.pa-root :is(button, summary):focus-visible {
  outline: 2px solid var(--ink-1);
  outline-offset: 2px;
}

@media (max-width: 560px) {
  .pa-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .pa-calendar__grid,
  .pa-calendar__weekdays {
    gap: 4px;
  }

  .pa-biomarkers__bar {
    flex-direction: column;
    align-items: stretch;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pa-day-btn,
  .pa-detail__action,
  .pa-export-btn,
  .pa-biomarkers__chevron {
    transition: none;
    transform: none;
  }
}
</style>
