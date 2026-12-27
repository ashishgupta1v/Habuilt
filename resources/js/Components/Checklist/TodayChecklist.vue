<script setup>
import { computed } from 'vue';
import {
  Briefcase,
  ChevronLeft,
  ChevronRight,
  Moon,
  RotateCcw,
  Search,
  Sliders,
  Sparkles,
  Sunrise,
  X,
} from 'lucide-vue-next';
import TimeSlotAccordion from './TimeSlotAccordion.vue';
import HabitCard from './HabitCard.vue';
import { orderHabitsWithStacks } from '@/lib/habitStacking';

const props = defineProps({
  mobileDay: { type: Number, required: true },
  mobileDayLabel: { type: String, default: '' },
  mobileDayIsToday: { type: Boolean, default: true },
  mobileDayIsFuture: { type: Boolean, default: false },
  monthDays: { type: Number, default: 31 },
  month: { type: Number, required: true },
  year: { type: Number, required: true },
  isCurrentMonth: Boolean,
  activeTimeFilter: { type: String, default: 'all' },
  timeSlotCounts: { type: Object, required: true },
  timeSlotCompleted: { type: Object, required: true },
  timeSlotDefinitions: { type: Object, default: () => ({}) },
  getCurrentTimeBlock: { type: Function, required: true },
  visibleHabits: { type: Array, default: () => [] },
  missingDefaultHabits: { type: Array, default: () => [] },
  timelineGroupedHabits: { type: Array, default: () => [] },
  isSlotCollapsed: { type: Function, required: true },
  isHabitUpNext: { type: Function, required: true },
  upNextHabitInfo: { type: Object, default: null },
  hasCompletedDay: { type: Function, required: true },
  pendingCells: { type: Object, default: () => ({}) },
  keyFor: { type: Function, required: true },
  getHabitTier: { type: Function, required: true },
  getTierDescriptions: { type: Function, required: true },
  tierColorClass: { type: Function, required: true },
  getHabitCategory: { type: Function, required: true },
  getCategoryMeta: { type: Function, default: null },
  tierDetailHabitId: { type: String, default: null },
  habitNotesOpen: { type: String, default: null },
  getHabitNote: { type: Function, required: true },
  onTouchStart: { type: Function, required: true },
  onTouchEnd: { type: Function, required: true },
  scheduleFilterMode: { type: String, default: 'scheduled' },
  todayDate: { type: String, default: '' },
  weeklyProgress: { type: Function, default: null },
  checkInRowFor: { type: Function, default: null },
  stackAnchorFor: { type: Function, default: null },
  scheduledHabitsCount: { type: Number, default: 0 },
  totalMasterHabitsCount: { type: Number, default: 0 },
  currentDay: { type: Number, default: null },
});

const emit = defineEmits([
  'prev-day',
  'next-day',
  'go-today',
  'set-day',
  'update:activeTimeFilter',
  'restore-defaults',
  'toggle-slot-collapse',
  'toggle-habit',
  'toggle-tier-detail',
  'set-tier',
  'toggle-note',
  'set-note',
  'toggle-schedule-filter',
  'edit-habit',
  'batch-complete-slot',
  'open-protocol-wizard',
  'step-progress',
  'log-floor',
  'log-full',
]);

import { onMounted, ref, watch, nextTick } from 'vue';
import { gsap } from 'gsap';
import { prefersReducedMotion } from '@/lib/calmMotion';

const checklistRoot = ref(null);
const habitSearchQuery = ref('');
const habitSearchInput = ref(null);
const searchCollapsedSlots = ref([]);
const isSearching = computed(() => Boolean(habitSearchQuery.value.trim()));
watch(habitSearchQuery, () => { searchCollapsedSlots.value = []; });

function orderedGroupRows(habits) {
  return orderHabitsWithStacks((habits || []).map((habit) => ({ habit })));
}

const filteredTimelineGroups = computed(() => {
  const q = habitSearchQuery.value.trim().toLowerCase();
  if (!q) return props.timelineGroupedHabits;
  return props.timelineGroupedHabits
    .map((group) => ({
      ...group,
      habits: group.habits.filter((habit) => {
        const name = String(habit?.name || '').toLowerCase();
        const category = props.getHabitCategory(habit);
        const cat = String(category || '').toLowerCase();
        const categoryLabel = String(props.getCategoryMeta?.(category)?.label || '').toLowerCase();
        return name.includes(q) || cat.includes(q) || categoryLabel.includes(q);
      }),
    }))
    .filter((group) => group.habits.length > 0);
});
const matchCount = computed(() => filteredTimelineGroups.value.reduce((count, group) => count + group.habits.length, 0));

function groupCollapsed(group) {
  return isSearching.value
    ? searchCollapsedSlots.value.includes(group.slot)
    : props.isSlotCollapsed(group.slot, group.habits, props.mobileDay);
}

function toggleGroup(group) {
  if (!isSearching.value) {
    emit('toggle-slot-collapse', group.slot, group.habits, props.mobileDay);
    return;
  }
  const slots = searchCollapsedSlots.value;
  searchCollapsedSlots.value = slots.includes(group.slot) ? slots.filter(slot => slot !== group.slot) : [...slots, group.slot];
}

async function clearHabitSearch() {
  habitSearchQuery.value = '';
  await nextTick();
  const target = habitSearchInput.value || checklistRoot.value?.querySelector('[aria-label="Show all habits"]');
  target?.focus();
}

// ── Apple/Fitflow 7-Day Horizontal Week Strip ──
const weekStripDays = computed(() => {
  const total = props.monthDays || 31;
  const currentSelected = props.mobileDay || 1;
  const actualToday = props.currentDay || new Date().getDate();

  let start = Math.max(1, currentSelected - 3);
  let end = Math.min(total, start + 6);
  if (end - start < 6 && start > 1) {
    start = Math.max(1, end - 6);
  }

  const daysArr = [];
  const briefDay = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
  const fullDay = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

  for (let d = start; d <= end; d++) {
    const dateObj = new Date(props.year, props.month - 1, d);

    daysArr.push({
      dayNum: d,
      label: fullDay.format(dateObj),
      dowLetter: briefDay.format(dateObj),
      isToday: d === actualToday && props.isCurrentMonth,
      isSelected: d === props.mobileDay,
      isFuture: props.isCurrentMonth && d > actualToday,
    });
  }
  return daysArr;
});

const handleSelectWeekDay = (dayNum) => {
  emit('set-day', dayNum);
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate(10);
  }
};

const animateCardsEntrance = () => {
  if (typeof window === 'undefined' || !checklistRoot.value || prefersReducedMotion()) return;
  nextTick(() => {
    const cards = checklistRoot.value.querySelectorAll('.mobile-daily__card');
    if (cards.length > 0) {
      gsap.fromTo(
        cards,
        { y: 12, opacity: 0.6 },
        { y: 0, opacity: 1, stagger: 0.03, duration: 0.28, ease: 'power2.out' }
      );
    }
  });
};

watch(() => props.mobileDay, () => {
  animateCardsEntrance();
});

onMounted(() => {
  animateCardsEntrance();
});

const SLOT_ICON_MAP = {
  morning: Sunrise,
  work: Briefcase,
  midday: Briefcase,
  evening: Moon,
};

const availableTimeSlots = computed(() => {
  const defs = props.timeSlotDefinitions || {};
  return Object.keys(defs)
    .filter(key => (props.timeSlotCounts[key] || 0) > 0)
    .map(key => ({
      key,
      label: defs[key]?.label || key,
      icon: SLOT_ICON_MAP[key] || Sparkles,
    }));
});

const dayProgressDone = computed(() => Math.max(0, Number(props.timeSlotCompleted?.all) || 0));
const dayProgressTotal = computed(() => Math.max(1, Number(props.timeSlotCounts?.all) || 0));
</script>

<template>
  <div
    class="mobile-daily"
    ref="checklistRoot"
    @touchstart="onTouchStart"
    @touchend="onTouchEnd"
  >
    <div class="habits-day-card">
      <div class="habits-day-card__top">
        <div class="habits-day-card__nav">
          <button
            type="button"
            class="habits-day-card__arrow"
            :disabled="mobileDay <= 1"
            @click="emit('prev-day')"
            aria-label="Previous Day"
          >
            <ChevronLeft class="icon-sm" aria-hidden="true" />
          </button>

          <div class="habits-day-card__date-wrap">
            <span class="habits-day-card__date">{{ mobileDayLabel }}</span>
            <span v-if="mobileDayIsToday" class="habits-day-card__today">Today</span>
            <button v-else type="button" class="habits-day-card__jump" @click="emit('go-today')">
              Jump to today
            </button>
          </div>

          <button
            type="button"
            class="habits-day-card__arrow"
            :disabled="mobileDay >= monthDays || mobileDayIsFuture"
            @click="emit('next-day')"
            aria-label="Next Day"
          >
            <ChevronRight class="icon-sm" aria-hidden="true" />
          </button>
        </div>

        <div class="habits-day-card__meta">
          <span class="habits-day-card__count mono-num">
            <strong>{{ timeSlotCompleted.all || 0 }}/{{ timeSlotCounts.all || 0 }}</strong> kept
          </span>
          <button
            type="button"
            class="habits-day-card__mode"
            :class="{ 'is-filtered': scheduleFilterMode === 'scheduled' }"
            @click="emit('toggle-schedule-filter')"
            :aria-pressed="scheduleFilterMode === 'all'"
            aria-label="Show all habits"
          >
            <span v-if="scheduleFilterMode === 'scheduled'">{{ scheduledHabitsCount }} scheduled</span>
            <span v-else>All habits ({{ totalMasterHabitsCount }})</span>
          </button>
        </div>
      </div>

      <progress
        class="habits-day-card__meter"
        :value="dayProgressDone"
        :max="dayProgressTotal"
        aria-label="Daily habits kept"
      />

      <!-- 7-Day Horizontal Week Strip -->
      <div class="mobile-week-strip habits-day-card__strip" role="group" aria-label="Choose a day">
        <button
          v-for="day in weekStripDays"
          :key="day.dayNum"
          type="button"
          class="mobile-week-strip__pill"
          :class="{
            'mobile-week-strip__pill--selected': day.isSelected,
            'mobile-week-strip__pill--today': day.isToday,
            'mobile-week-strip__pill--future': day.isFuture
          }"
          @click="handleSelectWeekDay(day.dayNum)"
          :aria-pressed="day.isSelected"
          :aria-current="day.isToday ? 'date' : undefined"
          :aria-label="day.label"
        >
          <span class="mobile-week-strip__dow">{{ day.dowLetter }}</span>
          <span class="mobile-week-strip__num">{{ day.dayNum }}</span>
          <span v-if="day.isToday" class="mobile-week-strip__dot" aria-hidden="true"></span>
        </button>
      </div>
    </div>

    <!-- Future Day Interactive Alert Banner -->
    <div v-if="mobileDayIsFuture" class="future-day-alert-banner">
      <span>Check-ins open on the scheduled day.</span>
      <button type="button" class="btn-jump-today" @click="emit('go-today')">Jump to today</button>
    </div>

    <!-- Time-Slot Filter Carousel Pills (Dynamic & Smooth) -->
    <div v-if="availableTimeSlots.length > 1" class="time-filter-bar" role="group" aria-label="Filter by time of day">
      <button
        class="time-filter-pill"
        :class="{ 'time-filter-pill--active': activeTimeFilter === 'all' }"
        :aria-pressed="activeTimeFilter === 'all'"
        @click="emit('update:activeTimeFilter', 'all')"
      >
        <span class="time-filter-pill__label">All</span>
        <span class="time-filter-pill__count mono-num">{{ timeSlotCompleted.all || 0 }}/{{ timeSlotCounts.all || 0 }}</span>
      </button>
      <button
        v-for="slot in availableTimeSlots"
        :key="slot.key"
        class="time-filter-pill"
        :aria-pressed="activeTimeFilter === slot.key"
        :class="[
          `time-filter-pill--${slot.key}`,
          {
            'time-filter-pill--active': activeTimeFilter === slot.key,
            'time-filter-pill--current': getCurrentTimeBlock() === slot.key && activeTimeFilter === 'all'
          }
        ]"
        @click="emit('update:activeTimeFilter', activeTimeFilter === slot.key ? 'all' : slot.key)"
      >
        <component :is="slot.icon" class="time-filter-pill__icon" :size="15" aria-hidden="true" />
        <span class="time-filter-pill__label">{{ slot.label }}</span>
        <span class="time-filter-pill__count mono-num">{{ timeSlotCompleted[slot.key] || 0 }}/{{ timeSlotCounts[slot.key] || 0 }}</span>
      </button>
    </div>

    <!-- Habit Search (when list has 4+ habits) -->
    <div v-if="totalMasterHabitsCount >= 4 || habitSearchQuery" class="habits-search-row">
      <Search class="habits-search-icon icon-xs" aria-hidden="true" />
      <input
        v-model="habitSearchQuery"
        ref="habitSearchInput"
        type="search"
        class="habits-search-input"
        placeholder="Search habits..."
        aria-label="Search habits"
        @keydown.esc.stop.prevent="clearHabitSearch"
      />
      <button
        v-if="habitSearchQuery"
        type="button"
        class="habits-search-clear"
        aria-label="Clear habit search"
        @click="clearHabitSearch"
      >
        <X class="icon-xs" aria-hidden="true" />
      </button>
    </div>
    <p v-if="isSearching && matchCount" role="status" class="habits-search-count">{{ matchCount }} {{ matchCount === 1 ? 'match' : 'matches' }}</p>

    <!-- Timeline-Grouped Habit Cards -->
    <div class="mobile-daily__list">
      <!-- Empty state -->
      <div v-if="visibleHabits.length === 0" class="checklist-empty" data-calm-empty>
        <h2 class="checklist-empty__title">Your list is empty</h2>
        <p class="checklist-empty__body">Start with a habit you want to keep, or choose a starter routine.</p>
        <div class="checklist-empty__actions">
          <button class="btn btn--secondary" @click="emit('open-protocol-wizard')">
            <Sliders class="icon-sm" aria-hidden="true" /> <span>Browse routines</span>
          </button>
          <button v-if="missingDefaultHabits.length > 0" class="btn btn--secondary" @click="emit('restore-defaults')">
            <RotateCcw class="icon-sm" aria-hidden="true" /> <span>Restore starter habits</span>
          </button>
        </div>
      </div>
      <div v-else-if="habitSearchQuery.trim() && !filteredTimelineGroups.length" class="habits-search-empty">
        <p class="checklist-empty__body" role="status">No habits matching "{{ habitSearchQuery.trim() }}" in this view.</p>
        <button type="button" class="btn btn--secondary btn--sm" @click="clearHabitSearch">Clear search</button>
      </div>
      <p v-else-if="!filteredTimelineGroups.length" class="checklist-empty__body">No habits scheduled for this day.</p>

      <!-- Accordion Slot Groups -->
      <template v-for="group in filteredTimelineGroups" :key="'tg-' + group.slot">
        <TimeSlotAccordion
          :group="group"
          :disabled="mobileDayIsFuture || scheduleFilterMode === 'all'"
          :filtered="isSearching"
          :is-collapsed="groupCollapsed(group)"
          :completed-count="group.habits.filter(h => hasCompletedDay(h, mobileDay)).length"
          @toggle-collapse="toggleGroup(group)"
          @batch-complete-slot="g => emit('batch-complete-slot', g)"
        />

        <!-- Render habits in slot when not collapsed -->
        <div :id="'habit-slot-' + group.slot" v-show="!groupCollapsed(group)" class="mobile-daily__slot">
          <HabitCard
            v-if="!groupCollapsed(group)"
            v-for="row in orderedGroupRows(group.habits)"
            :key="'m-' + row.habit.id"
            :habit="row.habit"
            :mobile-day="mobileDay"
            :mobile-day-is-today="mobileDayIsToday"
            :mobile-day-is-future="mobileDayIsFuture"
            :is-up-next="isHabitUpNext(row.habit)"
            :up-next-info="upNextHabitInfo"
            :is-done="hasCompletedDay(row.habit, mobileDay)"
            :is-pending="!!pendingCells[keyFor(row.habit.id, mobileDay)]"
            :tier="getHabitTier(row.habit.id)"
            :tier-descriptions="getTierDescriptions(row.habit.id)"
            :tier-color-class="tierColorClass"
            :get-habit-category="getHabitCategory"
            :get-category-meta="getCategoryMeta"
            :tier-detail-expanded="tierDetailHabitId === row.habit.id"
            :note-open="habitNotesOpen === row.habit.id + ':' + mobileDay"
            :note-value="getHabitNote(row.habit.id, mobileDay)"
            :schedule-filter-mode="scheduleFilterMode"
            :today-date="todayDate"
            :weekly-progress="weeklyProgress"
            :check-in-row="checkInRowFor ? checkInRowFor(row.habit, mobileDay) : null"
            :stack-anchor="stackAnchorFor ? stackAnchorFor(row.habit, mobileDay) : null"
            :stack-depth="row.stackDepth"
            @toggle-check="emit('toggle-habit', row.habit, mobileDay)"
            @step-progress="emit('step-progress', row.habit, mobileDay)"
            @log-floor="emit('log-floor', row.habit, mobileDay)"
            @log-full="emit('log-full', row.habit, mobileDay)"
            @toggle-tier-detail="emit('toggle-tier-detail', row.habit.id)"
            @set-tier="(t) => emit('set-tier', row.habit.id, t)"
            @toggle-note="emit('toggle-note', row.habit.id, mobileDay)"
            @update-note="(val) => emit('set-note', row.habit.id, mobileDay, val)"
            @edit-habit="(h) => emit('edit-habit', h)"
          />
        </div>
      </template>

    </div>
  </div>
</template>

<style scoped>
.mobile-daily {
  display: block;
  max-width: 100%;
  margin: 0;
}

.habits-day-card {
  background: linear-gradient(
    145deg,
    var(--surface-card),
    color-mix(in srgb, var(--accent) 11%, var(--surface-card))
  );
  border: 1px solid var(--surface-line);
  border-radius: 18px;
  padding: 12px 16px;
  margin-bottom: 12px;
}

.habits-day-card__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
}

.habits-day-card__nav {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.habits-day-card__arrow {
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: 10px;
  border: 1px solid var(--surface-border);
  background: var(--page-bg);
  color: var(--text-primary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease, transform 0.12s var(--spring-smooth);
}

.habits-day-card__arrow:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent) 42%, var(--surface-card));
  border-color: color-mix(in srgb, var(--semantic-success) 38%, var(--surface-border));
}

.habits-day-card__arrow:active:not(:disabled) {
  transform: scale(0.95);
}

.habits-day-card__arrow:disabled {
  background: var(--surface-wash);
  border-color: var(--surface-border);
  color: color-mix(in srgb, var(--text-secondary) 52%, var(--page-bg));
  cursor: not-allowed;
}

.habits-day-card__date-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding-inline: 4px;
}

.habits-day-card__date {
  font-size: 0.96rem;
  font-weight: 750;
  color: var(--text-primary);
  letter-spacing: -0.015em;
}

.habits-day-card__today {
  padding: 4px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--accent) 75%, var(--tier-full));
  color: var(--text-primary);
  font-size: 0.72rem;
  font-weight: 750;
}

.habits-day-card__jump {
  min-height: 44px;
  padding: 0 8px;
  border: 0;
  background: transparent;
  color: var(--semantic-success);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 650;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.habits-day-card__jump:active {
  transform: scale(0.97);
}

.habits-day-card__meta {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.habits-day-card__count {
  font-size: 0.84rem;
  color: var(--text-secondary);
}

.habits-day-card__count strong {
  color: var(--text-primary);
  font-weight: 750;
}

.habits-day-card__mode {
  min-height: 44px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--surface-line);
  background: var(--page-bg);
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 650;
  cursor: pointer;
  transition: border-color 0.16s ease, background-color 0.16s ease, transform 0.12s var(--spring-smooth);
}

.habits-day-card__mode:hover {
  border-color: var(--text-primary);
  background: var(--surface-card);
  color: var(--text-primary);
}

.habits-day-card__mode:active {
  transform: scale(0.97);
}

.habits-day-card__meter {
  appearance: none;
  display: block;
  width: 100%;
  height: 6px;
  border: 0;
  border-radius: 999px;
  background: var(--surface-wash);
  overflow: hidden;
  margin: 12px 0 8px;
}

.habits-day-card__meter::-webkit-progress-bar {
  border-radius: 999px;
  background: var(--surface-wash);
}

.habits-day-card__meter::-webkit-progress-value {
  border-radius: 999px;
  background: linear-gradient(90deg, var(--tier-light), var(--tier-solid), var(--tier-full));
}

.habits-day-card__meter::-moz-progress-bar {
  border-radius: 999px;
  background: linear-gradient(90deg, var(--tier-light), var(--tier-solid), var(--tier-full));
}

.mobile-daily .habits-day-card__strip {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  padding: 4px 0 0;
  margin: 0;
}

.mobile-daily .mobile-week-strip__pill {
  min-height: 46px;
  padding: 4px;
  color: var(--text-secondary);
  border-radius: 10px;
  border: 1px solid transparent;
  box-shadow: none;
  transition: background-color 0.14s ease, border-color 0.14s ease, transform 0.12s var(--spring-smooth);
}

.mobile-daily .mobile-week-strip__pill:hover:not(.mobile-week-strip__pill--selected) {
  background: color-mix(in srgb, var(--accent) 18%, var(--page-bg));
  color: var(--text-primary);
}

.mobile-daily .mobile-week-strip__pill:active {
  transform: scale(0.95);
}

.mobile-daily .mobile-week-strip__pill--today:not(.mobile-week-strip__pill--selected) {
  border-color: color-mix(in srgb, var(--semantic-success) 38%, var(--surface-border));
}

.mobile-daily .mobile-week-strip__pill--selected {
  background: linear-gradient(
    145deg,
    var(--accent),
    color-mix(in srgb, var(--tier-full) 24%, var(--accent))
  ) !important;
  color: var(--text-primary) !important;
  border-color: color-mix(in srgb, var(--semantic-success) 52%, var(--surface-border));
  box-shadow: none !important;
}

.mobile-daily .mobile-week-strip__pill--selected .mobile-week-strip__dow,
.mobile-daily .mobile-week-strip__pill--selected .mobile-week-strip__num {
  color: var(--text-primary);
}

.mobile-daily .mobile-week-strip__dot {
  background: var(--semantic-success);
}

.mobile-daily .time-filter-bar {
  position: static;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  overflow: visible;
  background: transparent !important;
  padding: 4px 0 8px;
  margin: 0 0 8px;
}

.mobile-daily .time-filter-pill {
  --slot-accent: var(--semantic-success);
  --slot-ink: var(--text-primary);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex: 0 0 auto;
  min-height: 44px;
  padding: 0 16px;
  background: var(--surface-card);
  border: 1px solid var(--surface-line);
  border-radius: 999px;
  color: var(--text-secondary);
  box-shadow: none;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease, transform 0.12s var(--spring-smooth);
}

.mobile-daily .time-filter-pill--morning {
  --slot-accent: var(--phase-morning);
  --slot-ink: var(--phase-morning-ink);
}

.mobile-daily .time-filter-pill--work,
.mobile-daily .time-filter-pill--midday {
  --slot-accent: var(--phase-midday);
  --slot-ink: var(--phase-midday-ink);
}

.mobile-daily .time-filter-pill--evening {
  --slot-accent: var(--phase-evening);
  --slot-ink: var(--phase-evening-ink);
}

.mobile-daily .time-filter-pill__icon {
  color: var(--slot-accent);
  flex-shrink: 0;
}

.mobile-daily .time-filter-pill:hover {
  border-color: color-mix(in srgb, var(--slot-accent) 48%, var(--surface-border));
  background: color-mix(in srgb, var(--slot-accent) 10%, var(--surface-card));
  color: var(--text-primary);
}

.mobile-daily .time-filter-pill:active {
  transform: scale(0.96);
}

.mobile-daily .time-filter-pill--active {
  background: color-mix(in srgb, var(--slot-accent) 22%, var(--surface-card)) !important;
  border-color: color-mix(in srgb, var(--slot-accent) 60%, var(--surface-border)) !important;
  color: var(--slot-ink) !important;
}

.mobile-daily .time-filter-pill--active .time-filter-pill__icon {
  color: var(--slot-ink);
}

.mobile-daily__slot {
  display: grid;
  gap: 8px;
}

.habits-search-row {
  position: relative;
  display: flex;
  align-items: center;
  margin-bottom: 12px;
}

.habits-search-icon {
  position: absolute;
  left: 14px;
  color: var(--text-secondary);
  pointer-events: none;
}

.habits-search-input {
  width: 100%;
  min-height: 44px;
  padding: 8px 44px 8px 38px;
  border: 1px solid var(--surface-line);
  border-radius: 14px;
  background: var(--surface-card);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.92rem;
}

.habits-search-input:focus-visible {
  outline: 2px solid var(--semantic-success);
  outline-offset: 2px;
}
.habits-search-input::-webkit-search-cancel-button {
  display: none;
}

.habits-search-count {
  margin: 0 0 0.5rem;
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.habits-search-clear {
  position: absolute;
  right: 4px;
  display: inline-grid;
  place-items: center;
  min-width: 44px;
  min-height: 44px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
}

.habits-search-empty {
  display: grid;
  justify-items: start;
  gap: 8px;
  padding: 12px 0;
}
.habits-search-empty p {
  min-width: 0;
  max-width: 100%;
  overflow-wrap: anywhere;
}

.mobile-daily button:focus-visible,
.mobile-daily :deep(button:focus-visible) {
  outline: 2px solid var(--semantic-success);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .habits-day-card__arrow,
  .habits-day-card__mode,
  .mobile-daily .mobile-week-strip__pill,
  .mobile-daily .time-filter-pill {
    transition: none;
  }
}
</style>
