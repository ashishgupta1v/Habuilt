<script setup>
import { Clock, Edit2 } from 'lucide-vue-next';

const props = defineProps({
  visibleHabits: { type: Array, default: () => [] },
  days: { type: Array, default: () => [] },
  currentDay: { type: Number, default: 1 },
  isCurrentMonth: { type: Boolean, default: true },
  isWeekendDay: { type: Function, required: true },
  isHabitUpNext: { type: Function, required: true },
  upNextHabitInfo: { type: Object, default: null },
  getHabitTier: { type: Function, required: true },
  getTierDescriptions: { type: Function, required: true },
  tierColorClass: { type: Function, required: true },
  hasCompletedDay: { type: Function, required: true },
  isFutureDay: { type: Function, required: true },
  isPending: { type: Function, required: true },
  cellAriaLabel: { type: Function, required: true },
  cellTooltip: { type: Function, required: true },
  getDayTotal: { type: Function, required: true },
  mobileViewMode: { type: String, default: 'daily' },
  isHabitScheduledForDay: { type: Function, default: () => true },
});

const emit = defineEmits(['toggle-cell', 'edit-habit']);

import { gsap } from 'gsap';

const onCellClick = (habit, day, e) => {
  emit('toggle-cell', habit, day);
  if (e?.currentTarget) {
    gsap.fromTo(e.currentTarget,
      { scale: 0.82 },
      { scale: 1, duration: 0.28, ease: 'back.out(2)' }
    );
  }
};
</script>

<template>
  <div class="habit-grid-wrap" :class="{ 'habit-grid-wrap--mobile-hidden': mobileViewMode === 'daily' }">
    <table class="habit-grid">
      <thead>
        <tr>
          <th class="habit-grid__sticky">Habit</th>
          <th class="habit-grid__pts">Pts</th>
          <th
            v-for="day in days"
            :key="`head-${day}`"
            class="habit-grid__day"
            :class="[
              isCurrentMonth && day === currentDay ? 'habit-grid__day--current' : '',
              isWeekendDay(day) ? 'habit-grid__day--weekend' : '',
            ]"
          >
            {{ day }}
          </th>
        </tr>
      </thead>

      <tbody>
        <tr
          v-for="habit in visibleHabits"
          :key="habit.id"
          class="habit-grid__row"
          :class="{ 'habit-grid__row--up-next': isCurrentMonth && isHabitUpNext(habit) }"
        >
          <td
            class="habit-grid__sticky habit-grid__name"
            :class="{
              'habit-grid__name--shared': habit.name.startsWith('★'),
              'habit-grid__name--up-next': isCurrentMonth && isHabitUpNext(habit)
            }"
          >
            <button
              type="button"
              class="habit-grid__edit"
              :aria-label="'Edit habit: ' + habit.name"
              :title="habit.hint || 'Edit habit'"
              @click="emit('edit-habit', habit)"
            >
              <span class="habit-grid__name-text">{{ habit.name }}</span>
              <Edit2 class="icon-xs" aria-hidden="true" />
            </button>
            <span v-if="habit.scheduleLabel" class="habit-grid__schedule-pill">
              {{ habit.scheduleLabel }}
            </span>
            <span
              v-if="isCurrentMonth && isHabitUpNext(habit)"
              class="habit-grid__up-next-pill"
              :class="{ 'habit-grid__up-next-pill--due': upNextHabitInfo?.status === 'due' }"
              :title="'Scheduled: ' + (upNextHabitInfo?.timeLabel || '')"
            >
              <Clock class="icon-xs" /> {{ upNextHabitInfo?.badgeText || 'UP NEXT' }}
            </span>
            <span
              class="tier-badge tier-badge--grid"
              :class="tierColorClass(getHabitTier(habit.id))"
              :title="getTierDescriptions(habit.id)[getHabitTier(habit.id) - 1]"
            >
              T{{ getHabitTier(habit.id) }}
            </span>
          </td>
          <td class="habit-grid__pts">{{ habit.points }}</td>

          <td
            v-for="day in days"
            :key="`${habit.id}-${day}`"
            class="habit-grid__cell"
            :class="[
              hasCompletedDay(habit, day) ? 'habit-grid__cell--done' : '',
              !isHabitScheduledForDay(habit, day) ? 'habit-grid__cell--off-schedule' : '',
              isCurrentMonth && day === currentDay ? 'habit-grid__cell--current' : '',
              isWeekendDay(day) ? 'habit-grid__cell--weekend' : '',
              isFutureDay(day) ? 'habit-grid__cell--future' : '',
              isPending(habit.id, day) ? 'habit-grid__cell--pending' : '',
            ]"
            :title="cellTooltip(habit, day)"
            :aria-label="cellAriaLabel(habit, day)"
            role="button"
            tabindex="0"
            @click="e => onCellClick(habit, day, e)"
            @keydown.enter.prevent="e => onCellClick(habit, day, e)"
            @keydown.space.prevent="e => onCellClick(habit, day, e)"
          >
            <span v-if="isPending(habit.id, day)" class="habit-grid__cell-spin">…</span>
            <span v-else-if="hasCompletedDay(habit, day)" class="habit-grid__cell-mark">✓</span>
            <span v-else-if="!isHabitScheduledForDay(habit, day)" class="habit-grid__cell-dot">·</span>
          </td>
        </tr>

        <!-- Daily Totals Row -->
        <tr class="habit-grid__row habit-grid__row--total">
          <td class="habit-grid__sticky habit-grid__name">Daily Total Points</td>
          <td class="habit-grid__pts"></td>
          <td
            v-for="day in days"
            :key="`total-${day}`"
            class="habit-grid__cell habit-grid__cell--total"
            :class="[
              isCurrentMonth && day === currentDay ? 'habit-grid__cell--current' : '',
              isWeekendDay(day) ? 'habit-grid__cell--weekend' : '',
              isFutureDay(day) ? 'habit-grid__cell--future' : '',
            ]"
          >
            {{ getDayTotal(day) }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.habit-grid__edit {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  min-height: 44px;
  background: transparent;
  border: 0;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.habit-grid__edit:hover .habit-grid__name-text { text-decoration: underline; }
</style>
