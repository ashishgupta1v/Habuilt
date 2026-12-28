<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  ArrowRight,
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Moon,
  Plus,
  Sparkles,
  Sun,
  Sunrise,
} from 'lucide-vue-next';
import CheckInIndicator from './CheckInIndicator.vue';
import { prefersReducedMotion } from '@/lib/calmMotion';
import { getHabitCategory } from '@/Composables/useHabitsState';
import { resolveCategoryAppearance } from '@/lib/categoryAppearance';
import {
  buildTodayTierSteps,
  describeTodayGoalProgress,
  groupRemainingHabits,
} from '@/lib/todaySummary';
import {
  formatHabitTargetSummary,
  formatProgressValue,
  formatRowProgressText,
  habitFloorLabel,
  habitFloorPoints,
  habitFloorValue,
  habitHasFloor,
  habitStepValue,
  habitTargetValue,
  habitUnitLabel,
  isQuantitativeHabit,
} from '@/lib/habitTracking';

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
  habitPhase: { type: Function, required: true },
  weeklyProgress: { type: Function, default: null },
  categoryFor: { type: Function, default: null },
  categoryMetaFor: { type: Function, default: null },
  checkInRowFor: { type: Function, default: null },
  stackAnchorFor: { type: Function, default: null },
  stackHandoff: { type: Object, default: null },
  focusHabitIds: { type: Array, default: () => [] },
});

const emit = defineEmits(['toggle', 'add', 'schedule', 'open-reminders', 'step-progress', 'log-floor', 'log-full', 'dismiss-stack-handoff', 'start-stacked-habit']);
const surface = ref(null);
const keptOpen = ref(false);
const householdOpen = ref(false);
const activePhase = ref('all');
const burstingHabitId = ref(null);
let burstTimer = null;
let flipPlugin = null;
let gsapCore = null;
let flipLoading = false;

onMounted(() => {
  if (prefersReducedMotion() || typeof window === 'undefined' || flipLoading) return;
  flipLoading = true;
  Promise.all([import('gsap'), import('gsap/Flip')])
    .then(([gMod, fMod]) => {
      const g = gMod.gsap || gMod.default || gMod;
      const Flip = fMod.Flip || fMod.default || fMod;
      if (g && Flip) {
        g.registerPlugin(Flip);
        gsapCore = g;
        flipPlugin = Flip;
      }
    })
    .catch(() => {});
});

function captureFlipTargets() {
  if (!flipPlugin || !surface.value || prefersReducedMotion()) return null;
  const rows = [...surface.value.querySelectorAll('.today-plan__sections [data-habit-id]')];
  if (!rows.length || rows.length > 12) return null;
  return flipPlugin.getState(rows);
}

async function selectPhaseFilter(nextId) {
  const target = (activePhase.value === nextId && nextId !== 'all') ? 'all' : nextId;
  if (target === activePhase.value) return;
  const state = captureFlipTargets();
  activePhase.value = target;
  if (!state || !flipPlugin) return;
  await nextTick();
  flipPlugin.from(state, {
    duration: 0.24,
    ease: 'power3.out',
    simple: true,
    absolute: false,
    onEnter: (els) => gsapCore?.fromTo(els, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.2, ease: 'power2.out', clearProps: 'transform,opacity' }),
  });
}

const PHASE_ICON_MAP = {
  morning: Sunrise,
  midday: Sun,
  evening: Moon,
  anytime: Sparkles,
};

const dateLabel = computed(() => new Intl.DateTimeFormat(undefined, {
  weekday: 'long', month: 'short', day: 'numeric',
}).format(props.date));

const partnerDateLabel = computed(() => props.partnerDate
  ? new Date(`${props.partnerDate}T00:00:00Z`).toLocaleDateString(undefined, { dateStyle: 'medium', timeZone: 'UTC' })
  : '');

const total = computed(() => props.checklist.remaining.length + props.checklist.kept.length);

const phaseFilterOptions = computed(() => {
  const counts = { morning: 0, midday: 0, evening: 0, anytime: 0 };
  for (const row of props.checklist.remaining) {
    const phase = props.habitPhase(row.habit);
    counts[phase] = (counts[phase] || 0) + 1;
  }
  const activePhases = ['morning', 'midday', 'evening', 'anytime']
    .filter((id) => counts[id] > 0)
    .map((id) => ({
      id,
      label: id.charAt(0).toUpperCase() + id.slice(1),
      count: counts[id],
      icon: PHASE_ICON_MAP[id],
    }));
  if (activePhases.length <= 1) return [];
  return [
    { id: 'all', label: 'All', count: props.checklist.remaining.length, icon: null },
    ...activePhases,
  ];
});

const filteredRemaining = computed(() => {
  if (activePhase.value === 'all') return props.checklist.remaining;
  return props.checklist.remaining.filter(
    (row) => props.habitPhase(row.habit) === activePhase.value,
  );
});

const remainingSections = computed(() => groupRemainingHabits({
  remaining: filteredRemaining.value,
  nextHabitId: props.checklist.nextHabitId,
  startTimeFor: props.habitStart,
  phaseForHabit: props.habitPhase,
}));

const goalSummary = computed(() => describeTodayGoalProgress({
  points: props.points,
  thresholds: props.thresholds,
}));

const goalTierSteps = computed(() => buildTodayTierSteps({
  points: props.points,
  thresholds: props.thresholds,
}));

const meterMax = computed(() => {
  const fullStep = goalTierSteps.value.find((s) => s.id === 'full');
  if (fullStep && fullStep.target > 0) return fullStep.target;
  return Math.max(1, total.value);
});

const meterValue = computed(() => {
  const fullStep = goalTierSteps.value.find((s) => s.id === 'full');
  if (fullStep && fullStep.target > 0) return Math.min(Math.max(0, props.points), fullStep.target);
  return props.checklist.kept.length;
});

const meterNotches = computed(() => {
  const fullStep = goalTierSteps.value.find((s) => s.id === 'full');
  if (!fullStep || fullStep.target <= 0) return [];
  return goalTierSteps.value
    .filter((step) => step.id !== 'full' && step.target > 0 && step.target < fullStep.target)
    .map((step) => ({
      id: step.id,
      pct: Math.round((step.target / fullStep.target) * 1000) / 10,
      reached: step.reached,
    }));
});

const statusLabel = {
  saving: 'Saving',
  queued: 'Waiting to sync',
  failed: 'Couldn’t save, tap to retry',
};

const isWaiting = (status) => status === 'saving' || status === 'queued';

function resolveHabitVisual(habit) {
  const catId = typeof props.categoryFor === 'function'
    ? props.categoryFor(habit)
    : getHabitCategory(habit);
  const meta = typeof props.categoryMetaFor === 'function'
    ? props.categoryMetaFor(catId)
    : null;
  return resolveCategoryAppearance(catId, meta);
}

function habitRowStyle(habit) {
  const visual = resolveHabitVisual(habit);
  return {
    '--row-accent': visual.accentVar,
    '--row-ink': visual.inkVar,
  };
}

function phaseIcon(sectionId) {
  return PHASE_ICON_MAP[sectionId] || Sparkles;
}

function handleToggleHabit(habit, currentStatus) {
  if (isWaiting(currentStatus)) return;
  if (currentStatus !== 'kept') {
    burstingHabitId.value = habit.id;
    if (burstTimer) clearTimeout(burstTimer);
    burstTimer = setTimeout(() => {
      burstingHabitId.value = null;
    }, 480);
  }
  emit('toggle', habit);
}

watch(phaseFilterOptions, (options) => {
  if (activePhase.value !== 'all' && !options.some((opt) => opt.id === activePhase.value)) {
    activePhase.value = 'all';
  }
});

watch(() => props.dateKey, () => {
  keptOpen.value = false;
  activePhase.value = 'all';
});

onBeforeUnmount(() => {
  if (burstTimer) clearTimeout(burstTimer);
});

function displayHabitName(habit) {
  const time = props.habitStart(habit);
  return time && habit.name?.startsWith(`${time} `)
    ? habit.name.slice(time.length).trimStart()
    : habit.name;
}

function habitRowFor(habit) {
  return typeof props.checkInRowFor === 'function' ? props.checkInRowFor(habit) : null;
}

function hasInlineControls(habit) {
  return isQuantitativeHabit(habit) || habitHasFloor(habit);
}

function rowIsPartial(habit) {
  const row = habitRowFor(habit);
  return Boolean(row && String(row.completion_tier || '').toLowerCase() === 'partial' && Number(row.progress_value) > 0);
}

function rowIsFloor(habit) {
  const row = habitRowFor(habit);
  return Boolean(row && String(row.completion_tier || '').toLowerCase() === 'floor');
}

function habitPointsLabel(habit) {
  const row = habitRowFor(habit);
  const tier = String(row?.completion_tier || '').toLowerCase();
  const pts = tier === 'floor'
    ? Math.max(1, Number(row?.points) || habitFloorPoints(habit))
    : Math.max(1, Number(habit?.points) || 1);
  return `+${pts} ${pts === 1 ? 'pt' : 'pts'}`;
}

function stepButtonLabel(habit) {
  return `+${formatProgressValue(habitStepValue(habit))} ${habitUnitLabel(habit)}`;
}

function floorButtonLabel(habit) {
  const floorVal = habitFloorValue(habit);
  if (floorVal !== null) return `Just start with: ${formatProgressValue(floorVal)} ${habitUnitLabel(habit)}`;
  const label = habitFloorLabel(habit);
  return label ? `Just start with: ${label}` : 'Just start small';
}

function floorButtonTitle(habit) {
  const label = habitFloorLabel(habit);
  const pts = habitFloorPoints(habit);
  const ptsText = `+${pts} ${pts === 1 ? 'pt' : 'pts'}`;
  return label ? `Just start with: ${label} (${ptsText})` : `Log smallest version (${ptsText})`;
}

function progressPercentValue(habit) {
  const row = habitRowFor(habit);
  const val = Number(row?.progress_value) || 0;
  return Math.max(0, val);
}

function habitWeeklyBadge(habit) {
  const progress = typeof props.weeklyProgress === 'function' ? props.weeklyProgress(habit) : null;
  if (!progress) return '';
  if (progress.quotaMet) return `Goal met (${progress.keptThisWeek}/${progress.effectiveTarget})`;
  return `${progress.keptThisWeek}/${progress.effectiveTarget} this week`;
}

function habitHint(habit) {
  const raw = String(habit?.hint || '').trim();
  if (!raw || raw === 'Added in your routine builder') return '';
  return raw;
}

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

      <div
        v-if="total && !loading"
        class="today-plan__summary"
        :class="`today-plan__summary--${goalSummary.tone}`"
      >
        <div class="today-plan__summary-row">
          <span class="today-plan__kept-status" role="status">{{ checklist.kept.length }} of {{ total }} kept</span>
          <span class="today-plan__points">{{ goalSummary.pointsLabel }} earned</span>
        </div>
        <div class="today-plan__meter-wrap">
          <progress
            class="today-plan__meter"
            :max="meterMax"
            :value="meterValue"
            :aria-label="goalTierSteps.length > 0 ? 'Daily points progress' : 'Habits kept today'"
          />
          <span
            v-for="notch in meterNotches"
            :key="notch.id"
            class="today-plan__meter-notch"
            :class="{ 'is-reached': notch.reached }"
            :style="{ left: `${notch.pct}%` }"
            aria-hidden="true"
          />
        </div>
        <div v-if="goalTierSteps.length > 0" class="today-plan__tiers" role="group" aria-label="Daily point targets">
          <span class="today-plan__tiers-label">Point targets</span>
          <span
            v-for="step in goalTierSteps"
            :key="step.id"
            class="today-plan__tier-pill"
            :class="[`today-plan__tier-pill--${step.id}`, { 'is-reached': step.reached }]"
          >
            <Check v-if="step.reached" :size="13" :stroke-width="2.75" aria-hidden="true" />
            <span>{{ step.label }}</span>
            <span class="today-plan__tier-target">{{ step.target }} {{ step.target === 1 ? 'pt' : 'pts' }}</span>
            <span v-if="step.reached" class="sr-only">reached</span>
          </span>
        </div>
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

      <div
        v-if="stackHandoff && stackHandoff.childHabit"
        class="today-plan__stack-banner"
        role="status"
        aria-live="polite"
      >
        <div class="today-plan__stack-copy">
          <p class="today-plan__stack-title">
            Next up in stack: <strong>{{ displayHabitName(stackHandoff.childHabit) }}</strong>
            <span v-if="stackHandoff.moreCount > 0" class="today-plan__stack-more">+{{ stackHandoff.moreCount }} more stacked</span>
          </p>
          <p class="today-plan__stack-sub">After {{ stackHandoff.parentName }}</p>
        </div>
        <div class="today-plan__stack-actions">
          <button
            type="button"
            class="today-plan__stack-btn"
            @click="emit('start-stacked-habit', stackHandoff.childHabit)"
          >
            Do it now
          </button>
          <button
            type="button"
            class="today-plan__stack-dismiss"
            @click="emit('dismiss-stack-handoff')"
          >
            Dismiss
          </button>
        </div>
      </div>

      <div v-if="checklist.remaining.length > 0" class="today-plan__group">
        <div
          v-if="phaseFilterOptions.length > 1"
          class="today-plan__filters"
          role="group"
          aria-label="Filter remaining by time of day"
        >
          <button
            v-for="opt in phaseFilterOptions"
            :key="opt.id"
            type="button"
            class="today-plan__filter-chip"
            :class="[`today-plan__filter-chip--${opt.id}`, { 'is-active': activePhase === opt.id }]"
            :aria-pressed="activePhase === opt.id"
            @click="selectPhaseFilter(opt.id)"
          >
            <component :is="opt.icon" v-if="opt.icon" :size="15" aria-hidden="true" />
            <span>{{ opt.label }}</span>
            <span class="today-plan__filter-count">{{ opt.count }}</span>
          </button>
        </div>

        <div role="group" aria-label="Habits remaining today" class="today-plan__sections">
          <div v-for="section in remainingSections" :key="section.id">
            <div
              v-if="section.label"
              class="today-plan__phase-head"
              :class="`today-plan__phase-head--${section.id}`"
            >
              <h2 class="today-plan__phase-title">
                <span class="today-plan__phase-icon" aria-hidden="true">
                  <component :is="phaseIcon(section.id)" :size="14" />
                </span>
                <span>{{ section.label }}</span>
              </h2>
              <span class="today-plan__phase-count">{{ section.rows.length }} left</span>
            </div>
            <ul
              role="list"
              class="today-plan__list"
              :class="section.isNext ? 'today-plan__list--next' : 'today-plan__list--phase'"
              :aria-label="section.label || 'Next habit'"
            >
              <li
                v-for="{ habit, status, stackDepth } in section.rows"
                :key="habit.id"
                :data-habit-id="habit.id"
                :class="{
                  'today-plan__spotlight-item': section.isNext && filteredRemaining.length > 1,
                  'today-plan__stacked-item': stackDepth > 0,
                  'today-plan__stacked-highlight': stackHandoff?.childHabit?.id === habit.id,
                }"
              >
                <div :class="{ 'today-plan__habit-wrap': hasInlineControls(habit) }">
                  <button
                    type="button"
                    class="today-plan__habit"
                    :class="[
                      `is-cat-${resolveHabitVisual(habit).id}`,
                      {
                        'is-next': checklist.nextHabitId === habit.id,
                        'is-due': checklist.nextHabitId === habit.id && nextIsDue,
                        'is-partial': rowIsPartial(habit),
                        'is-failed': status === 'failed',
                        'is-bursting': burstingHabitId === habit.id,
                      },
                    ]"
                    :style="habitRowStyle(habit)"
                    :aria-pressed="status === 'kept'"
                    :aria-disabled="isWaiting(status) ? 'true' : undefined"
                    :data-today-open-check-in="!isWaiting(status) ? '' : undefined"
                    data-today-check-in
                    @click="handleToggleHabit(habit, status)"
                  >
                    <CheckInIndicator :kept="status === 'kept'">
                      <Clock3 v-if="isWaiting(status)" :size="15" />
                    </CheckInIndicator>
                    <span class="today-plan__habit-body">
                      <span class="today-plan__habit-head">
                        <span class="today-plan__habit-name">{{ displayHabitName(habit) }}</span>
                        <span class="today-plan__habit-meta">
                          <span class="today-plan__habit-cat">
                            <span class="today-plan__cat-dot" aria-hidden="true"></span>
                            <span>{{ resolveHabitVisual(habit).label }}</span>
                          </span>
                          <span v-if="habitStart(habit)" class="today-plan__habit-time">{{ habitStart(habit) }}</span>
                          <span v-if="habitWeeklyBadge(habit)" class="today-plan__habit-weekly">{{ habitWeeklyBadge(habit) }}</span>
                          <span v-if="focusHabitIds.includes(String(habit.id))" class="today-plan__habit-focus">Focus</span>
                          <span v-if="stackAnchorFor?.(habit)" class="today-plan__habit-stack">
                            After {{ stackAnchorFor(habit).parentName }}<template v-if="stackAnchorFor(habit).contextLabel"> ({{ stackAnchorFor(habit).contextLabel }})</template>
                          </span>
                          <span v-if="isQuantitativeHabit(habit) && !rowIsPartial(habit)" class="today-plan__habit-target">{{ formatHabitTargetSummary(habit) }}</span>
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
                      <span v-if="rowIsPartial(habit)" class="today-plan__progress-wrap">
                        <progress
                          class="today-plan__row-meter"
                          :max="habitTargetValue(habit) || 1"
                          :value="progressPercentValue(habit)"
                          :aria-label="`Progress for ${displayHabitName(habit)}`"
                        />
                        <span class="today-plan__progress-text mono-num">{{ formatRowProgressText(habit, habitRowFor(habit)) }}</span>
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
                  <div
                    v-if="hasInlineControls(habit)"
                    class="today-plan__quick-actions"
                    role="group"
                    :aria-label="`Quick actions for ${displayHabitName(habit)}`"
                  >
                    <template v-if="isQuantitativeHabit(habit)">
                      <button
                        type="button"
                        class="today-plan__action-chip today-plan__action-chip--step mono-num"
                        :disabled="isWaiting(status)"
                        @click="emit('step-progress', habit)"
                      >
                        {{ stepButtonLabel(habit) }}
                      </button>
                      <button
                        v-if="habitHasFloor(habit)"
                        type="button"
                        class="today-plan__action-chip today-plan__action-chip--floor"
                        :title="floorButtonTitle(habit)"
                        :disabled="isWaiting(status)"
                        @click="emit('log-floor', habit)"
                      >
                        {{ floorButtonLabel(habit) }}
                      </button>
                      <button
                        type="button"
                        class="today-plan__action-chip today-plan__action-chip--full"
                        :disabled="isWaiting(status)"
                        @click="emit('log-full', habit)"
                      >
                        Full
                      </button>
                    </template>
                    <button
                      v-else-if="habitHasFloor(habit)"
                      type="button"
                      class="today-plan__action-chip today-plan__action-chip--floor"
                      :title="floorButtonTitle(habit)"
                      :disabled="isWaiting(status)"
                      @click="emit('log-floor', habit)"
                    >
                      {{ habitFloorLabel(habit) ? `Just start with: ${habitFloorLabel(habit)}` : 'Just start small' }}
                    </button>
                  </div>
                </div>
              </li>
            </ul>
          </div>
        </div>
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
          role="list"
          aria-label="Kept habits"
          class="today-plan__list today-plan__list--phase"
        >
          <li v-for="{ habit, status } in checklist.kept" :key="habit.id">
            <div :class="{ 'today-plan__habit-wrap': rowIsFloor(habit) }">
              <button
                type="button"
                class="today-plan__habit is-kept"
                :class="{ 'is-floor': rowIsFloor(habit) }"
                :style="habitRowStyle(habit)"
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
                      <span class="today-plan__habit-cat">{{ resolveHabitVisual(habit).label }}</span>
                      <span v-if="habitStart(habit)" class="today-plan__habit-time">{{ habitStart(habit) }}</span>
                      <span v-if="rowIsFloor(habit)" class="today-plan__habit-floor">{{ formatRowProgressText(habit, habitRowFor(habit)) }}</span>
                      <span v-else-if="isQuantitativeHabit(habit) && formatRowProgressText(habit, habitRowFor(habit))" class="today-plan__habit-target">{{ formatRowProgressText(habit, habitRowFor(habit)) }}</span>
                      <span class="today-plan__habit-pts">{{ habitPointsLabel(habit) }}</span>
                    </span>
                  </span>
                  <span v-if="statusLabel[status]" class="today-plan__habit-note">{{ statusLabel[status] }}</span>
                </span>
              </button>
              <div
                v-if="rowIsFloor(habit)"
                class="today-plan__quick-actions"
                role="group"
                :aria-label="`Upgrade ${displayHabitName(habit)}`"
              >
                <button
                  type="button"
                  class="today-plan__action-chip today-plan__action-chip--full"
                  :disabled="isWaiting(status)"
                  @click="emit('log-full', habit)"
                >
                  Upgrade to full
                </button>
              </div>
            </div>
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
  gap: 0.72rem;
  padding: 1rem 1.15rem;
  border: 1px solid var(--hairline);
  border-radius: var(--radius-card, 18px);
  background: var(--surface-1);
  transition: background-color 180ms ease-out, border-color 180ms ease-out;
}

.today-plan__summary--light {
  border-color: color-mix(in srgb, var(--tier-light) 34%, var(--hairline));
}

.today-plan__summary--solid {
  border-color: color-mix(in srgb, var(--tier-solid) 34%, var(--hairline));
}

.today-plan__summary--full {
  border-color: var(--accent-olive-border);
  background: color-mix(in srgb, var(--accent) 16%, var(--surface-1));
}

.today-plan__summary-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem 1rem;
}

.today-plan__kept-status {
  font-size: 0.96rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.today-plan__points {
  color: var(--ink-2);
  font-family: var(--font-mono);
  font-size: 0.8125rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.today-plan__meter-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.today-plan__meter {
  appearance: none;
  display: block;
  width: 100%;
  height: 0.5rem;
  overflow: hidden;
  border: 0;
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--tier-full);
}

.today-plan__meter::-webkit-progress-bar {
  border-radius: inherit;
  background: var(--surface-2);
}

.today-plan__meter::-webkit-progress-value {
  border-radius: inherit;
  background: var(--accent-olive);
}

.today-plan__meter::-moz-progress-bar {
  border-radius: inherit;
  background: var(--accent-olive);
}

.today-plan__meter-notch {
  position: absolute;
  top: -2px;
  bottom: -2px;
  width: 2px;
  border-radius: 1px;
  background: var(--surface-1);
  pointer-events: none;
  transform: translateX(-50%);
  box-shadow: 0 0 0 1px var(--hairline-strong);
}

.today-plan__meter-notch.is-reached {
  background: var(--accent);
}

.today-plan__tiers {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.45rem;
}

.today-plan__tiers-label {
  grid-column: 1 / -1;
  color: var(--tp-muted);
  font-size: 0.75rem;
  font-weight: 650;
}

.today-plan__tier-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.3rem;
  min-height: 30px;
  padding: 0.2rem 0.5rem;
  border: 1px solid var(--tp-border);
  border-radius: 10px;
  background: color-mix(in srgb, var(--surface-card) 75%, var(--page-bg));
  color: var(--tp-muted);
  font-size: 0.75rem;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  transition: transform 140ms var(--spring-smooth), background-color 160ms ease-out, border-color 160ms ease-out;
}

.today-plan__tier-pill--light.is-reached {
  border-color: color-mix(in srgb, var(--tier-light) 45%, var(--surface-border));
  background: color-mix(in srgb, var(--tier-light) 18%, var(--surface-card));
  color: var(--tier-light-ink);
}

.today-plan__tier-pill--solid.is-reached {
  border-color: color-mix(in srgb, var(--tier-solid) 45%, var(--surface-border));
  background: color-mix(in srgb, var(--tier-solid) 15%, var(--surface-card));
  color: var(--tier-solid-ink);
}

.today-plan__tier-pill--full.is-reached {
  border-color: color-mix(in srgb, var(--tier-full) 45%, var(--accent));
  background: color-mix(in srgb, var(--tier-full) 18%, var(--accent));
  color: var(--tier-full-ink);
}

.today-plan__tier-target {
  opacity: 0.78;
}

.today-plan__filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  margin-bottom: 0.85rem;
  padding: 0.1rem 0 0.2rem;
}

.today-plan__filter-chip {
  --chip-accent: var(--text-primary);
  --chip-ink: var(--text-primary);
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  flex-shrink: 0;
  min-height: 44px;
  padding: 0 0.8rem;
  border: 1px solid var(--tp-border);
  border-radius: 999px;
  background: var(--tp-surface);
  color: var(--tp-muted);
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 650;
  cursor: pointer;
  transition: background-color 140ms ease-out, border-color 140ms ease-out, transform 120ms var(--spring-smooth), color 140ms ease-out;
}

.today-plan__filter-chip--morning {
  --chip-accent: var(--phase-morning);
  --chip-ink: var(--phase-morning-ink);
}

.today-plan__filter-chip--midday {
  --chip-accent: var(--phase-midday);
  --chip-ink: var(--phase-midday-ink);
}

.today-plan__filter-chip--evening {
  --chip-accent: var(--phase-evening);
  --chip-ink: var(--phase-evening-ink);
}

.today-plan__filter-chip--anytime {
  --chip-accent: var(--phase-anytime);
  --chip-ink: var(--phase-anytime-ink);
}

.today-plan__filter-chip:hover {
  border-color: color-mix(in srgb, var(--chip-accent) 48%, var(--surface-border));
  background: color-mix(in srgb, var(--chip-accent) 10%, var(--surface-card));
  color: var(--tp-ink);
}

.today-plan__filter-chip:active {
  transform: scale(0.96);
}

.today-plan__filter-chip.is-active {
  border-color: color-mix(in srgb, var(--chip-accent) 55%, var(--text-primary));
  background: color-mix(in srgb, var(--chip-accent) 18%, var(--surface-card));
  color: var(--chip-ink);
}

.today-plan__filter-chip--all.is-active {
  border-color: var(--tp-lime-border);
  background: var(--tp-lime);
  color: var(--accent-ink);
}

.today-plan__filter-count {
  padding: 0.08rem 0.42rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--surface-card) 75%, var(--page-bg));
  color: var(--text-primary);
  font-size: 0.74rem;
  font-variant-numeric: tabular-nums;
}

.today-plan__group + .today-plan__group {
  margin-top: 1.25rem;
}

.today-plan__sections {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1rem;
  margin: 0;
  padding: 0;
}

.today-plan__list {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.today-plan__list--phase {
  border: 1px solid var(--hairline);
  border-radius: var(--radius-card, 18px);
  background: var(--surface-1);
  overflow: hidden;
}

.today-plan__list--phase > li + li {
  border-top: 1px solid var(--hairline);
}

.today-plan__list--next > li {
  border: 1px solid var(--accent-olive-border);
  border-radius: var(--radius-card, 18px);
  background: color-mix(in srgb, var(--accent) 14%, var(--surface-1));
  overflow: hidden;
}

.today-plan__phase-head {
  --phase-accent: var(--phase-anytime);
  --phase-ink: var(--phase-anytime-ink);
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 0.2rem;
  margin-bottom: 0.45rem;
  padding: 0 0.2rem;
  color: var(--ink-2);
  font-size: 0.8125rem;
  font-weight: 650;
}

.today-plan__phase-head--morning {
  --phase-accent: var(--phase-morning);
  --phase-ink: var(--phase-morning-ink);
}

.today-plan__phase-head--midday {
  --phase-accent: var(--phase-midday);
  --phase-ink: var(--phase-midday-ink);
}

.today-plan__phase-head--evening {
  --phase-accent: var(--phase-evening);
  --phase-ink: var(--phase-evening-ink);
}

.today-plan__phase-head--anytime {
  --phase-accent: var(--phase-anytime);
  --phase-ink: var(--phase-anytime-ink);
}

.today-plan__phase-title {
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  margin: 0;
  font: inherit;
}

.today-plan__phase-icon {
  display: inline-grid;
  place-items: center;
  width: 1.45rem;
  height: 1.45rem;
  border-radius: 7px;
  background: color-mix(in srgb, var(--phase-accent) 16%, var(--surface-card));
  color: var(--phase-ink);
}

.today-plan__phase-count {
  color: var(--ink-3);
  font-family: var(--font-mono);
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
}

.today-plan__spotlight-item {
  margin-bottom: 0;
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
  padding: 0.82rem 1rem;
  border: 0;
  border-radius: 0;
  background: transparent;
  text-align: left;
  transition: background-color 140ms ease-out, opacity 140ms ease-out, transform 120ms var(--spring-smooth);
}

.today-plan__habit:hover:not([aria-disabled='true']) {
  background: var(--surface-2);
}

.today-plan__habit:hover:not([aria-disabled='true']) :deep(.check-in-indicator) {
  border-color: var(--ink-2);
}

.today-plan__habit:active:not([aria-disabled='true']) {
  transform: scale(0.992);
}

.today-plan__habit.is-next {
  background: transparent;
}

.today-plan__habit.is-next:hover:not([aria-disabled='true']) {
  background: color-mix(in srgb, var(--accent) 22%, var(--surface-1));
}

.today-plan__habit.is-bursting {
  animation: today-row-burst 380ms cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes today-row-burst {
  0% {
    transform: scale(0.98);
  }
  45% {
    transform: scale(1.015);
  }
  100% {
    transform: scale(1);
  }
}

.today-plan__habit.is-partial {
  background: color-mix(in srgb, var(--tier-solid) 6%, var(--surface-1));
}

.today-plan__habit.is-kept.is-floor {
  background: color-mix(in srgb, var(--tier-light) 8%, var(--surface-1));
}

.today-plan__habit.is-failed {
  background: var(--tp-danger-bg);
}

.today-plan__habit.is-kept {
  background: transparent;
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
  overflow-wrap: anywhere;
}

.today-plan__habit-meta {
  display: inline-flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 0.4rem;
}

.today-plan__habit-cat {
  display: inline-flex;
  align-items: center;
  gap: 0.36rem;
  color: var(--ink-2);
  font-size: 0.75rem;
  font-weight: 500;
  white-space: nowrap;
}

.today-plan__cat-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--row-accent, var(--cat-ops));
  flex-shrink: 0;
}

.today-plan__habit-time {
  color: var(--ink-3);
  font-family: var(--font-mono);
  font-size: 0.78rem;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.today-plan__habit-weekly,
.today-plan__habit-pts {
  color: var(--ink-2);
  font-size: 0.78rem;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.today-plan__habit-weekly {
  padding: 0.14rem 0.5rem;
  border: 1px solid color-mix(in srgb, var(--tier-solid) 42%, var(--tp-border));
  border-radius: 999px;
  background: color-mix(in srgb, var(--tier-solid) 12%, var(--tp-surface));
  color: var(--tp-ink);
  font-weight: 600;
}

.today-plan__habit-focus {
  padding: 0.12rem 0.48rem;
  border: 1px solid var(--tp-border);
  border-radius: 999px;
  background: color-mix(in srgb, var(--accent) 28%, var(--tp-surface));
  color: var(--tp-ink);
  font-size: 0.72rem;
  font-weight: 600;
}

.today-plan__habit-wrap {
  display: grid;
  gap: 0.38rem;
}

.today-plan__habit.is-partial {
  border-color: color-mix(in srgb, var(--tier-solid) 48%, var(--surface-border));
  background: color-mix(in srgb, var(--tier-solid) 8%, var(--surface-card));
}

.today-plan__habit.is-kept.is-floor {
  border-color: color-mix(in srgb, var(--tier-light) 48%, var(--surface-border));
  background: color-mix(in srgb, var(--tier-light) 10%, var(--surface-card));
}

.today-plan__habit-target,
.today-plan__habit-floor {
  padding: 0.14rem 0.5rem;
  border-radius: 999px;
  font-size: 0.76rem;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.today-plan__habit-target {
  border: 1px solid var(--tp-border);
  background: var(--tp-surface);
  color: var(--tp-muted);
}

.today-plan__habit-floor {
  border: 1px solid color-mix(in srgb, var(--tier-light) 46%, var(--tp-border));
  background: color-mix(in srgb, var(--tier-light) 18%, var(--surface-card));
  color: var(--tier-light-ink);
}

.today-plan__progress-wrap {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  margin-top: 0.15rem;
}

.today-plan__row-meter {
  appearance: none;
  flex: 1 1 auto;
  height: 0.38rem;
  overflow: hidden;
  border: 0;
  border-radius: 999px;
  background: var(--tp-track);
}

.today-plan__row-meter::-webkit-progress-bar {
  border-radius: inherit;
  background: var(--tp-track);
}

.today-plan__row-meter::-webkit-progress-value {
  border-radius: inherit;
  background: linear-gradient(90deg, var(--tier-light), var(--tier-solid));
}

.today-plan__row-meter::-moz-progress-bar {
  border-radius: inherit;
  background: linear-gradient(90deg, var(--tier-light), var(--tier-solid));
}

.today-plan__progress-text {
  flex: 0 0 auto;
  color: var(--tp-ink);
  font-size: 0.78rem;
  font-weight: 650;
  white-space: nowrap;
}

.today-plan__quick-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  padding: 0 1rem 0.82rem 3.45rem;
}

@media (max-width: 480px) {
  .today-plan__quick-actions {
    padding: 0 0.85rem 0.75rem 0.85rem;
  }
}

.today-plan__action-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 0.85rem;
  border: 1px solid var(--tp-border);
  border-radius: 999px;
  background: var(--tp-surface);
  color: var(--tp-ink);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 650;
  cursor: pointer;
  transition: background-color 140ms ease-out, border-color 140ms ease-out, transform 120ms var(--spring-smooth);
}

.today-plan__action-chip:hover:not(:disabled) {
  border-color: var(--tp-border-strong);
  background: var(--tp-surface-soft);
}

.today-plan__action-chip:active:not(:disabled) {
  transform: scale(0.97);
}

.today-plan__action-chip--step {
  border-color: color-mix(in srgb, var(--tier-solid) 48%, var(--tp-border));
  background: color-mix(in srgb, var(--tier-solid) 12%, var(--surface-card));
  color: var(--tier-solid-ink);
}

.today-plan__action-chip--floor {
  border-color: color-mix(in srgb, var(--tier-light) 52%, var(--tp-border));
  background: color-mix(in srgb, var(--tier-light) 14%, var(--surface-card));
  color: var(--tier-light-ink);
}

.today-plan__action-chip--full {
  border-color: color-mix(in srgb, var(--tier-full) 44%, var(--tp-border));
  background: color-mix(in srgb, var(--accent) 42%, var(--surface-card));
  color: var(--tp-ink);
}

.today-plan__action-chip:disabled {
  opacity: 0.55;
  cursor: not-allowed;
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
  border: 1px solid color-mix(in srgb, var(--tier-light) 48%, var(--surface-border));
  border-radius: 999px;
  background: color-mix(in srgb, var(--tier-light) 18%, var(--surface-card));
  color: var(--tier-light-ink);
  font-size: 0.76rem;
  font-weight: 750;
  white-space: nowrap;
}

.today-plan__next.is-due {
  border-color: var(--tp-lime-border);
  background: var(--tp-lime);
  color: var(--accent-ink);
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

.today-plan__habit-stack {
  display: inline-flex;
  align-items: center;
  padding: 0.14rem 0.48rem;
  border: 1px solid color-mix(in srgb, var(--cat-rest) 34%, var(--tp-line));
  border-radius: 999px;
  background: color-mix(in srgb, var(--cat-rest) 12%, var(--surface-card));
  color: var(--tp-ink);
  font-size: 0.74rem;
  font-weight: 600;
  max-width: 100%;
  overflow-wrap: anywhere;
}

.today-plan__stacked-item {
  padding-inline-start: 0.9rem;
  border-inline-start: 2px solid color-mix(in srgb, var(--cat-rest) 38%, var(--tp-line));
  min-width: 0;
}

.today-plan__stacked-highlight .today-plan__habit {
  border-color: var(--tp-lime-border);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 60%, transparent);
}

.today-plan__stack-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem 1rem;
  margin-bottom: 0.9rem;
  padding: 0.75rem 0.9rem;
  border: 1px solid var(--tp-lime-border);
  border-radius: 14px;
  background: color-mix(in srgb, var(--accent) 20%, var(--surface-card));
  color: var(--tp-ink);
  min-width: 0;
}

.today-plan__stack-copy {
  min-width: 0;
  overflow-wrap: anywhere;
}

.today-plan__stack-title,
.today-plan__stack-sub {
  margin: 0;
}

.today-plan__stack-title {
  font-size: 0.92rem;
}

.today-plan__stack-more {
  display: inline-block;
  margin-inline-start: 0.45rem;
  font-size: 0.78rem;
  color: var(--tp-muted);
}

.today-plan__stack-sub {
  margin-top: 0.15rem;
  font-size: 0.8rem;
  color: var(--tp-muted);
}

.today-plan__stack-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.today-plan__stack-btn,
.today-plan__stack-dismiss {
  min-height: 44px;
  padding: 0 0.85rem;
  border-radius: 999px;
  font: inherit;
  font-size: 0.84rem;
  font-weight: 650;
  cursor: pointer;
}

.today-plan__stack-btn {
  border: 1px solid var(--tp-lime-border);
  background: var(--tp-lime);
  color: var(--accent-ink);
}

.today-plan__stack-dismiss {
  border: 1px solid var(--tp-line);
  background: var(--surface-card);
  color: var(--tp-muted);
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
  gap: 0.8rem;
  margin-bottom: 1rem;
  padding: 1rem 1.1rem;
  border: 1px solid color-mix(in srgb, var(--tier-full) 44%, var(--accent));
  border-radius: 16px;
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--tier-full) 16%, var(--surface-card)),
    color-mix(in srgb, var(--accent) 42%, var(--surface-card))
  );
  color: var(--tier-full-ink);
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
  color: var(--accent-ink);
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
  .today-plan__summary,
  .today-plan__tier-pill,
  .today-plan__filter-chip,
  .today-plan__add-btn,
  .today-plan__habit,
  .today-plan__habit.is-bursting,
  .today-plan__kept-toggle,
  .today-plan__kept-toggle svg,
  .today-plan__link,
  .today-plan__primary {
    transition: none;
    animation: none;
  }
}
</style>
