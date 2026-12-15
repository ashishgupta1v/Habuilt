<script setup>
import { computed } from 'vue';
import {
  ChevronLeft,
  ChevronRight,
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

const dayProgressPct = computed(() => {
  const total = Number(props.timeSlotCounts?.all) || 0;
  const done = Number(props.timeSlotCompleted?.all) || 0;
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((done / total) * 100)));
});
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

      <div class="habits-day-card__meter" aria-hidden="true">
        <span class="habits-day-card__meter-fill" :style="{ width: dayProgressPct + '%' }"></span>
      </div>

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
.mobile-daily {
  display: block;
  max-width: 100%;
  margin: 0;
}

.habits-day-card {
  background: #ffffff;
  border: 1px solid #dce1d3;
  border-radius: 18px;
  padding: 12px 14px 10px;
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
  gap: 6px;
  min-width: 0;
}

.habits-day-card__arrow {
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: 10px;
  border: 1px solid #e4e6dc;
  background: #f7f8f2;
  color: #0c110d;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease;
}

.habits-day-card__arrow:hover:not(:disabled) {
  background: #eaf1d8;
  border-color: #aab98a;
}

.habits-day-card__arrow:disabled {
  opacity: 0.35;
  cursor: default;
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
  color: #0c110d;
  letter-spacing: -0.015em;
}

.habits-day-card__today {
  padding: 2px 8px;
  border-radius: 999px;
  background: #d9f27a;
  color: #0c110d;
  font-size: 0.72rem;
  font-weight: 700;
}

.habits-day-card__jump {
  min-height: 44px;
  padding: 0 6px;
  border: 0;
  background: transparent;
  color: #354427;
  font: inherit;
  font-size: 0.8rem;
  font-weight: 650;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.habits-day-card__meta {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.habits-day-card__count {
  font-size: 0.84rem;
  color: #50594b;
}

.habits-day-card__count strong {
  color: #0c110d;
  font-weight: 750;
}

.habits-day-card__mode {
  min-height: 44px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid #dce1d3;
  background: #f7f8f2;
  color: #354427;
  font: inherit;
  font-size: 0.8rem;
  font-weight: 650;
  cursor: pointer;
  transition: border-color 0.16s ease, background-color 0.16s ease;
}

.habits-day-card__mode:hover {
  border-color: #0c110d;
  background: #ffffff;
}

.habits-day-card__meter {
  height: 4px;
  border-radius: 999px;
  background: #eef1e6;
  overflow: hidden;
  margin: 10px 0 8px;
}

.habits-day-card__meter-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: #9ec23e;
  transition: width 0.25s ease-out;
}

.mobile-daily .habits-day-card__strip {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  padding: 2px 0 0;
  margin: 0;
}

.mobile-daily .mobile-week-strip__pill {
  min-height: 46px;
  padding: 5px 2px;
  color: #50594b;
  border-radius: 10px;
  border: 1px solid transparent;
  box-shadow: none;
}

.mobile-daily .mobile-week-strip__pill:hover:not(.mobile-week-strip__pill--selected) {
  background: #f7f8f2;
  color: #0c110d;
}

.mobile-daily .mobile-week-strip__pill--selected {
  background: #d9f27a !important;
  color: #0c110d !important;
  border-color: #88a43b;
  box-shadow: none !important;
  transform: none;
}

.mobile-daily .mobile-week-strip__pill--selected .mobile-week-strip__dow,
.mobile-daily .mobile-week-strip__pill--selected .mobile-week-strip__num {
  color: #0c110d;
}

.mobile-daily .mobile-week-strip__dot {
  background: #435a1e;
}

.mobile-daily .time-filter-bar {
  position: static;
  display: flex;
  flex-wrap: nowrap;
  gap: 6px;
  overflow-x: auto;
  background: transparent !important;
  padding: 2px 0 6px;
  margin: 0 0 8px;
}

.mobile-daily .time-filter-pill {
  flex: 0 0 auto;
  min-height: 44px;
  padding: 0 14px;
  background: #ffffff;
  border: 1px solid #dce1d3;
  color: #354427;
  box-shadow: none;
}

.mobile-daily .time-filter-pill--active {
  background: #eaf1d8 !important;
  border-color: #7c973e !important;
  color: #0c110d !important;
}

.mobile-daily__slot {
  display: grid;
  gap: 6px;
}

.mobile-daily button:focus-visible,
.mobile-daily :deep(button:focus-visible) {
  outline: 2px solid #435a1e;
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .habits-day-card__meter-fill {
    transition: none;
  }
}
</style>
