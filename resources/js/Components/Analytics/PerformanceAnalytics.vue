<script setup>
import { computed, ref } from 'vue';
import {
  Calendar,
  Flame,
  Activity,
  FileSpreadsheet,
} from 'lucide-vue-next';
import { callLocalApi } from '@/lib/apiClient';
import { biomarkerRowsToCsv, downloadCsv } from '@/lib/biomarkerExport';

const props = defineProps({
  heatmapData: { type: Array, default: () => [] },
  hoveredHeatmapDay: { type: Number, default: null },
  hoveredHeatmapCell: { type: Object, default: null },
  habitStreaks: { type: Array, default: () => [] },
  // Biomarkers & Recovery Props
  biomarkers: { type: Object, default: () => ({ stiffnessMin: 0, energyRating: 8, note: '' }) },
  hydrationMl: { type: Number, default: 0 },
  monthScope: { type: String, default: () => new Date().toISOString().slice(0, 7) },
  month: { type: Number, default: () => new Date().getMonth() + 1 },
  year: { type: Number, default: () => new Date().getFullYear() },
  currentDay: { type: Number, default: () => new Date().getDate() },
  habits: { type: Array, default: () => [] },
  displayName: { type: String, default: 'You' },
});

const emit = defineEmits([
  'update:hoveredHeatmapDay',
  'select-heatmap-day',
  'toast',
]);

const savedBiomarkers = ref([]);
const biomarkerLoadError = ref(false);
const selectedDay = ref(null);
const activeDay = computed(() => props.hoveredHeatmapCell
  || props.heatmapData.find((cell) => cell.day === selectedDay.value && !cell.isFuture));
const activeStreaks = computed(() => props.habitStreaks.filter((habit) => habit.current > 0).slice(0, 5));
const totals = computed(() => props.heatmapData.reduce((result, cell) => {
  if (!cell.isFuture) {
    result.kept += cell.completed;
    result.scheduled += cell.total;
  }
  return result;
}, { kept: 0, scheduled: 0 }));

function describeDay(cell) {
  if (cell.isFuture) return `Day ${cell.day}, upcoming`;
  if (!cell.total) return `Day ${cell.day}, nothing scheduled`;
  return `Day ${cell.day}, ${cell.completed} of ${cell.total} habits kept`;
}

const exportSavedBiomarkers = () => {
  if (biomarkerLoadError.value) {
    emit('toast', 'Saved biomarkers could not be loaded.');
    return;
  }
  const filename = `habuilt_biomarkers_${new Date().toISOString().slice(0, 10)}.csv`;
  downloadCsv(filename, biomarkerRowsToCsv(savedBiomarkers.value));
  emit('toast', savedBiomarkers.value.length
    ? `Saved biomarkers exported (${savedBiomarkers.value.length} rows)`
    : 'No saved biomarker rows to export');
};

import { onMounted, onUnmounted } from 'vue';
import { gsap } from 'gsap';
import { prefersReducedMotion } from '@/lib/calmMotion';

const analyticsRef = ref(null);
let gsapCtx = null;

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

  if (analyticsRef.value && !prefersReducedMotion()) {
    gsapCtx = gsap.context(() => {
      gsap.from('.analytics-glass-card', {
        y: 16,
        opacity: 0,
        stagger: 0.07,
        duration: 0.5,
        ease: 'power3.out'
      });
      gsap.from('.heatmap-card', {
        y: 14,
        opacity: 0,
        duration: 0.45,
        ease: 'power2.out',
        delay: 0.15
      });
    }, analyticsRef.value);
  }
});

onUnmounted(() => {
  if (gsapCtx) {
    try { gsapCtx.revert(); } catch {}
  }
});
</script>

<template>
  <div class="analytics-dashboard calm-tool" ref="analyticsRef">
    <!-- 31-Day Activity Matrix Heatmap -->
    <div class="analytics-panel analytics-panel--heatmap">
      <div class="analytics-panel-head">
        <div class="analytics-panel-title">
          <Calendar class="icon-sm icon-panel-gold" />
          <span>Daily check-ins</span>
        </div>
        <div class="analytics-heatmap-legend">
          <span class="legend-text">None kept</span>
          <span class="heatmap-legend-box hm-lvl-0"></span>
          <span class="heatmap-legend-box hm-lvl-1"></span>
          <span class="heatmap-legend-box hm-lvl-2"></span>
          <span class="heatmap-legend-box hm-lvl-3"></span>
          <span class="heatmap-legend-box hm-lvl-4"></span>
          <span class="legend-text">All kept</span>
        </div>
      </div>

      <p v-if="totals.scheduled" class="check-in-summary">{{ totals.kept }} of {{ totals.scheduled }} scheduled habits kept so far.</p>
      <p v-else class="check-in-summary">No habits scheduled for elapsed days this month.</p>
      <div class="analytics-heatmap-grid" role="group" aria-label="Check-ins by day">
        <button
          type="button"
          v-for="cell in heatmapData"
          :key="'hm-cell-' + cell.day"
          class="analytics-heatmap-square"
          :class="[
            `hm-lvl-${cell.level}`,
            cell.isToday ? 'analytics-heatmap-square--today' : '',
            cell.isFuture ? 'analytics-heatmap-square--future' : '',
            hoveredHeatmapDay === cell.day ? 'analytics-heatmap-square--hovered' : '',
            !cell.total ? 'heatmap-no-schedule' : '',
          ]"
          @mouseenter="emit('update:hoveredHeatmapDay', cell.day)"
          @mouseleave="emit('update:hoveredHeatmapDay', null)"
          @focus="emit('update:hoveredHeatmapDay', cell.day)"
          @blur="emit('update:hoveredHeatmapDay', null)"
          @click="selectedDay = cell.day"
          :aria-label="describeDay(cell)"
          :aria-pressed="selectedDay === cell.day"
          :aria-current="cell.isToday ? 'date' : undefined"
          :disabled="cell.isFuture"
        >
          <span class="analytics-heatmap-day-num mono-num">{{ cell.day }}</span>
        </button>
      </div>

      <!-- Live Hover / Tap Tooltip Details -->
      <div v-if="activeDay && !activeDay.isFuture" class="analytics-heatmap-detail-card">
        <span>{{ describeDay(activeDay) }}</span>
        <button v-if="selectedDay === activeDay.day" type="button" class="analytics-view-day" @click="emit('select-heatmap-day', activeDay.day)">View day</button>
      </div>
    </div>

    <!-- 2-Column Row: Top Streaks & Milestones -->
    <div class="analytics-two-col">
      <!-- Top Streaks Leaderboard -->
      <div v-if="activeStreaks.length" class="analytics-panel analytics-panel--streaks">
        <div class="analytics-panel-head">
          <div class="analytics-panel-title">
            <Flame class="icon-sm icon-flame-gold" />
            <span>Current streaks</span>
          </div>
        </div>
        <div class="analytics-streaks-list">
          <div
            v-for="s in activeStreaks"
            :key="'streak-' + s.id"
            class="analytics-streak-row"
          >
            <span class="analytics-streak-name">{{ s.name }}</span>
            <span class="analytics-streak-pill mono-num" :class="{ 'analytics-streak-pill--hot': s.current >= 7 }">
              {{ s.current }} {{ s.current === 1 ? 'day' : 'days' }}
            </span>
          </div>
        </div>
      </div>

    </div>

    <div class="card card--clinical-rheumatology mt-6">
      <div class="clinical-head">
        <div class="clinical-head__title-wrap">
          <div class="clinical-head__icon-badge">
            <Activity class="icon-md icon-emerald" />
          </div>
          <div>
            <div class="clinical-head__pill">Saved biomarkers</div>
            <h3 class="clinical-head__title">Rows saved for this account</h3>
            <p class="clinical-head__sub">Only dates you logged. Nothing is filled in for the other days.</p>
          </div>
        </div>
        <div class="clinical-head__actions">
          <button type="button" class="btn btn--secondary btn-clinical-csv" @click="exportSavedBiomarkers">
            <FileSpreadsheet class="icon-xs" />
            <span>Export saved rows</span>
          </button>
        </div>
      </div>
      <p v-if="biomarkerLoadError" class="clinical-head__sub">Saved biomarkers could not be loaded.</p>
      <p v-else-if="savedBiomarkers.length === 0" class="clinical-head__sub">No saved biomarker rows yet.</p>
      <ul v-else class="clinical-kpi-grid">
        <li v-for="row in savedBiomarkers" :key="row.id || row.log_date" class="clinical-kpi-card">
          <span class="clinical-kpi-card__label">{{ row.log_date }}</span>
          <div class="clinical-kpi-card__value mono-num">{{ row.stiffness_minutes ?? 0 }} <span class="clinical-kpi-card__unit">min</span></div>
          <span class="clinical-kpi-card__subtext">Energy {{ row.energy_level ?? '—' }} · Water {{ row.hydration_ml ?? 0 }} ml</span>
          <span v-if="row.notes" class="clinical-kpi-card__subtext">{{ row.notes }}</span>
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.analytics-dashboard { display: grid; gap: 1rem; }
.analytics-panel--heatmap { background: #fff; border: 1px solid #dce1d3; border-radius: 16px; box-shadow: none; }
.analytics-panel--heatmap .analytics-panel-head { flex-wrap: wrap; gap: .5rem 1rem; }
.check-in-summary { margin: .25rem 0 .9rem; color: #50594b; line-height: 1.5; }
.analytics-heatmap-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
.analytics-heatmap-square {
  display: grid; place-items: center; min-height: 44px; width: 100%; aspect-ratio: auto;
  border: 1px solid #dae0d1; border-radius: 7px; color: #0c110d; font: inherit; cursor: pointer;
}
.hm-lvl-0 { background: #f3f5ef; }
.hm-lvl-1 { background: #eaf1d8; }
.hm-lvl-2 { background: #e1ecc0; }
.hm-lvl-3 { background: #d3e5a0; }
.hm-lvl-4 { background: #c3db83; }
.heatmap-legend-box { width: 12px; height: 12px; border: 1px solid #afb99f; }
.analytics-heatmap-square:disabled { opacity: .58; cursor: default; }
.analytics-heatmap-square.heatmap-no-schedule { border-style: dashed; background: #fff; }
.analytics-heatmap-square[aria-pressed='true'] { box-shadow: inset 0 0 0 2px #4c6027; }
.analytics-heatmap-day-num { color: inherit; font-size: .875rem; }
.analytics-heatmap-detail-card { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .45rem 1rem; }
.analytics-view-day { padding: .45rem .65rem; min-height: 44px; border: 1px solid #c9d1be; border-radius: 8px; background: #fff; color: #0c110d; font: inherit; font-weight: 650; cursor: pointer; }
.analytics-dashboard button:focus-visible { outline: 2px solid #435a1e; outline-offset: 2px; }
.mt-6 { margin-top: 1.5rem; }
@media (max-width: 359px) { .analytics-heatmap-grid { grid-template-columns: repeat(6, minmax(0, 1fr)); } }
</style>
