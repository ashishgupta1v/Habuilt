<script setup>
import { computed } from 'vue';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  RotateCcw,
  Sliders,
} from 'lucide-vue-next';
import TimeSlotAccordion from './TimeSlotAccordion.vue';
import HabitCard from './HabitCard.vue';

const props = defineProps({
  mobileDay: { type: Number, required: true },
  mobileDayLabel: { type: String, default: '' },
  mobileDayIsToday: { type: Boolean, default: true },
  mobileDayIsFuture: { type: Boolean, default: false },
  isWeekend: { type: Boolean, default: false },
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
  tierDetailHabitId: { type: String, default: null },
  habitNotesOpen: { type: String, default: null },
  getHabitNote: { type: Function, required: true },
  onTouchStart: { type: Function, required: true },
  onTouchEnd: { type: Function, required: true },
  scheduleFilterMode: { type: String, default: 'scheduled' },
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
  'add-habit',
  'edit-habit',
  'batch-complete-slot',
  'open-protocol-wizard',
]);

import { onMounted, ref, watch, nextTick } from 'vue';
import { gsap } from 'gsap';
import { prefersReducedMotion } from '@/lib/calmMotion';

const checklistRoot = ref(null);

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

const availableTimeSlots = computed(() => {
  const defs = props.timeSlotDefinitions || {};
  return Object.keys(defs)
    .filter(key => (props.timeSlotCounts[key] || 0) > 0)
    .map(key => ({
      key,
      label: key === 'work' && props.isWeekend ? 'Weekend' : (defs[key]?.label || key),
      emoji: defs[key]?.emoji || '⚡',
      color: defs[key]?.color || '#D4A03E',
    }));
});
</script>

<template>
  <div
    class="mobile-daily"
    ref="checklistRoot"
    @touchstart="onTouchStart"
    @touchend="onTouchEnd"
  >
    <!-- ── Apple/Fitflow 7-Day Horizontal Week Strip ── -->
    <div class="mobile-week-strip" role="group" aria-label="Choose a day">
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
        <span v-if="day.isToday" class="mobile-week-strip__dot"></span>
      </button>
    </div>

    <!-- Consolidated Day Navigator & Schedule Mode -->
    <div class="mobile-daily__nav">
      <button
        class="mobile-daily__nav-btn"
        :disabled="mobileDay <= 1"
        @click="emit('prev-day')"
        aria-label="Previous Day"
      >
        <ChevronLeft class="icon-sm" />
      </button>
      <div class="mobile-daily__nav-center">
        <div class="mobile-daily__nav-title-row">
          <span class="mobile-daily__nav-label" :class="{ 'mobile-daily__nav-label--today': mobileDayIsToday }">
            {{ mobileDayLabel }}
          </span>
          <span v-if="mobileDayIsToday" class="mobile-daily__today-badge">Today</span>
          <button v-else class="mobile-daily__today-link" @click="emit('go-today')">
            Jump to today
          </button>
        </div>
        <!-- Compact Inline Schedule Mode Chip -->
        <button
          type="button"
          class="mobile-daily__schedule-chip"
          :class="{ 'mobile-daily__schedule-chip--active': scheduleFilterMode === 'scheduled' }"
          @click="emit('toggle-schedule-filter')"
          :aria-pressed="scheduleFilterMode === 'all'"
          aria-label="Show all habits"
        >
          <span v-if="scheduleFilterMode === 'scheduled'">{{ scheduledHabitsCount }} scheduled</span>
          <span v-else>All habits ({{ totalMasterHabitsCount }})</span>
        </button>
      </div>
      <button
        class="mobile-daily__nav-btn"
        :disabled="mobileDay >= monthDays || mobileDayIsFuture"
        @click="emit('next-day')"
        aria-label="Next Day"
      >
        <ChevronRight class="icon-sm" />
      </button>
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
        :class="{
          'time-filter-pill--active': activeTimeFilter === slot.key,
          'time-filter-pill--current': getCurrentTimeBlock() === slot.key && activeTimeFilter === 'all'
        }"
        @click="emit('update:activeTimeFilter', activeTimeFilter === slot.key ? 'all' : slot.key)"
      >
        <span class="time-filter-pill__label">{{ slot.label }}</span>
        <span class="time-filter-pill__count mono-num">{{ timeSlotCompleted[slot.key] || 0 }}/{{ timeSlotCounts[slot.key] || 0 }}</span>
      </button>
    </div>

    <!-- Timeline-Grouped Habit Cards -->
    <div class="mobile-daily__list">
      <!-- Empty state -->
      <div v-if="visibleHabits.length === 0" class="checklist-empty" data-calm-empty>
        <h2 class="checklist-empty__title">Your list is empty</h2>
        <p class="checklist-empty__body">Start with a habit you want to keep, or choose a starter routine.</p>
        <div class="checklist-empty__actions">
          <button class="btn btn--primary-action" @click="emit('add-habit')">
            <Plus class="icon-sm" aria-hidden="true" /> <span>Add a habit</span>
          </button>
          <button class="btn btn--secondary" @click="emit('open-protocol-wizard')">
            <Sliders class="icon-sm" aria-hidden="true" /> <span>Browse routines</span>
          </button>
          <button v-if="missingDefaultHabits.length > 0" class="btn btn--secondary" @click="emit('restore-defaults')">
            <RotateCcw class="icon-sm" aria-hidden="true" /> <span>Restore starter habits</span>
          </button>
        </div>
      </div>
      <p v-else-if="!timelineGroupedHabits.length" class="checklist-empty__body">No habits scheduled for this day.</p>

      <!-- Accordion Slot Groups -->
      <template v-for="group in timelineGroupedHabits" :key="'tg-' + group.slot">
        <TimeSlotAccordion
          :group="group"
          :disabled="mobileDayIsFuture"
          :is-collapsed="isSlotCollapsed(group.slot, group.habits, mobileDay)"
          :completed-count="group.habits.filter(h => hasCompletedDay(h, mobileDay)).length"
          @toggle-collapse="emit('toggle-slot-collapse', group.slot, group.habits, mobileDay)"
          @batch-complete-slot="g => emit('batch-complete-slot', g)"
        />

        <!-- Render habits in slot when not collapsed -->
        <div :id="'habit-slot-' + group.slot" v-show="!isSlotCollapsed(group.slot, group.habits, mobileDay)" class="mobile-daily__slot">
          <HabitCard
            v-if="!isSlotCollapsed(group.slot, group.habits, mobileDay)"
            v-for="habit in group.habits"
            :key="'m-' + habit.id"
            :habit="habit"
            :mobile-day="mobileDay"
            :mobile-day-is-today="mobileDayIsToday"
            :mobile-day-is-future="mobileDayIsFuture"
            :is-up-next="isHabitUpNext(habit)"
            :up-next-info="upNextHabitInfo"
            :is-done="hasCompletedDay(habit, mobileDay)"
            :is-pending="!!pendingCells[keyFor(habit.id, mobileDay)]"
            :tier="getHabitTier(habit.id)"
            :tier-descriptions="getTierDescriptions(habit.id)"
            :tier-color-class="tierColorClass"
            :get-habit-category="getHabitCategory"
            :tier-detail-expanded="tierDetailHabitId === habit.id"
            :note-open="habitNotesOpen === habit.id + ':' + mobileDay"
            :note-value="getHabitNote(habit.id, mobileDay)"
            :schedule-filter-mode="scheduleFilterMode"
            @toggle-check="emit('toggle-habit', habit, mobileDay)"
            @toggle-tier-detail="emit('toggle-tier-detail', habit.id)"
            @set-tier="(t) => emit('set-tier', habit.id, t)"
            @toggle-note="emit('toggle-note', habit.id, mobileDay)"
            @update-note="(val) => emit('set-note', habit.id, mobileDay, val)"
            @edit-habit="(h) => emit('edit-habit', h)"
          />
        </div>
      </template>

    </div>
  </div>
</template>

<style scoped>
.mobile-daily { gap: 10px; }
.mobile-daily .mobile-week-strip {
  border: 1px solid #dce1d3; background: #fff; box-shadow: none; border-radius: 13px;
}
.mobile-daily .mobile-daily__nav { background: transparent; border: 0; box-shadow: none; padding: 0; }
.mobile-daily .mobile-daily__nav-center { gap: .1rem; }
.mobile-daily .mobile-week-strip__pill { min-height: 48px; color: #50594b; border-radius: 8px; }
.mobile-daily .mobile-week-strip__pill--selected { background: #d9f27a; color: #0c110d; box-shadow: none; }
.mobile-daily .mobile-daily__nav-btn { border-radius: 10px; color: #354427; }
.mobile-daily .mobile-daily__schedule-chip, .mobile-daily .time-filter-pill {
  background: #fff; border: 1px solid #dce1d3; color: #354427; min-height: 44px; box-shadow: none;
}
.mobile-daily .time-filter-pill--active { background: #eaf1d8; border-color: #aab98a; color: #0c110d; }
.mobile-daily .time-filter-bar { flex-wrap: nowrap; overflow-x: auto; }
.mobile-daily .time-filter-pill { flex: 0 0 auto; }
.mobile-daily__slot { display: grid; gap: .45rem; }
.mobile-daily__slot :deep(.mobile-daily__card) { border: 1px solid #dce1d3 !important; box-shadow: none; border-radius: 12px; }
.mobile-daily__slot :deep(.mobile-daily__card--up-next) { background: #edf2e4; }
.mobile-daily__slot :deep(.mobile-daily__card-body) { min-width: 0; }
.mobile-daily__slot :deep(.mobile-daily__card-name) { overflow-wrap: anywhere; }
.mobile-daily button:focus-visible, .mobile-daily :deep(button:focus-visible) { outline: 2px solid #435a1e; outline-offset: 2px; }
</style>
