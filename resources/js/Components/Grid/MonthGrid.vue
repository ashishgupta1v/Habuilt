<script setup>
import { computed, ref, watch } from 'vue';
import { ChevronLeft, ChevronRight } from 'lucide-vue-next';

const props = defineProps({
  days: { type: Array, required: true },
  month: { type: Number, required: true },
  year: { type: Number, required: true },
  selectedDay: { type: Number, required: true },
  canGoBack: Boolean,
  canGoForward: Boolean,
  weekStart: { type: String, default: 'mon' },
});
const emit = defineEmits(['previous-month', 'next-month', 'select-day']);
const calendar = ref(null);
const focusedDay = ref(null);
const daysOfWeek = computed(() => (
  props.weekStart === 'sun'
    ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
));
const start = computed(() => new Date(props.year, props.month - 1, 1));
const leadingDays = computed(() => (
  props.weekStart === 'sun' ? start.value.getDay() : (start.value.getDay() + 6) % 7
));
const monthLabel = computed(() => start.value.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }));
const usableDays = computed(() => props.days.filter(day => !day.isFuture));
const tabDay = computed(() => {
  const preferred = focusedDay.value ?? props.selectedDay;
  return usableDays.value.find(day => day.day === preferred)?.day ?? usableDays.value.at(-1)?.day;
});

watch([() => props.month, () => props.year, () => props.selectedDay], () => { focusedDay.value = null; });

function dayLabel(day) {
  const date = new Date(props.year, props.month - 1, day.day);
  const label = date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  if (day.isFuture) return label;
  if (!day.scheduleKnown) return `${label}, ${day.completed} kept, schedule history unavailable`;
  if (!day.total) return day.completed ? `${label}, ${day.completed} kept` : `${label}, no habits scheduled`;
  const extra = day.completed - day.scheduledCompleted;
  return `${label}, ${day.scheduledCompleted} of ${day.total} kept${extra > 0 ? `, ${extra} additional` : ''}`;
}

function dayTone(day) {
  if (day.isFuture || !day.total || !day.scheduledCompleted) return 'none';
  const ratio = day.scheduledCompleted / day.total;
  if (ratio >= 0.8) return 'high';
  if (ratio >= 0.4) return 'mid';
  return 'low';
}

function moveDayFocus(event, day) {
  const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
  if (!offset) return;
  event.preventDefault();
  calendar.value?.querySelector('[data-day="' + (day + offset) + '"]:not(:disabled)')?.focus();
}
</script>

<template>
  <section ref="calendar" class="habit-calendar" aria-label="Habit calendar">
    <div class="habit-calendar__header">
      <button type="button" class="btn btn--secondary" aria-label="Previous month" :disabled="!canGoBack" @click="emit('previous-month')">
        <ChevronLeft :size="18" aria-hidden="true" />
      </button>
      <h2 aria-live="polite">{{ monthLabel }}</h2>
      <button type="button" class="btn btn--secondary" aria-label="Next month" :disabled="!canGoForward" @click="emit('next-month')">
        <ChevronRight :size="18" aria-hidden="true" />
      </button>
    </div>

    <div class="habit-calendar__legend" aria-hidden="true">
      <span>Less</span>
      <span class="habit-calendar__swatch habit-calendar__swatch--none"></span>
      <span class="habit-calendar__swatch habit-calendar__swatch--low"></span>
      <span class="habit-calendar__swatch habit-calendar__swatch--mid"></span>
      <span class="habit-calendar__swatch habit-calendar__swatch--high"></span>
      <span>More</span>
    </div>

    <div class="habit-calendar__days">
      <span v-for="weekday in daysOfWeek" :key="weekday" class="habit-calendar__weekday" aria-hidden="true">{{ weekday }}</span>
      <span v-for="blank in leadingDays" :key="'blank-' + blank" aria-hidden="true"></span>
      <button
        v-for="day in days"
        :key="day.day"
        type="button"
        class="habit-calendar__day"
        :class="[
          `habit-calendar__day--${dayTone(day)}`,
          { 'has-check-ins': day.completed > 0 && !day.isFuture }
        ]"
        :data-day="day.day"
        :tabindex="day.day === tabDay ? 0 : -1"
        :disabled="day.isFuture"
        :aria-current="day.isToday ? 'date' : undefined"
        :aria-pressed="day.day === selectedDay"
        :aria-label="dayLabel(day)"
        @focus="focusedDay = day.day"
        @keydown="moveDayFocus($event, day.day)"
        @click="emit('select-day', day.day)"
      >
        <span>{{ day.day }}</span>
        <small v-if="!day.isFuture && (day.total || day.completed)">
          {{ day.total && day.completed === day.scheduledCompleted ? `${day.scheduledCompleted}/${day.total}` : `${day.completed} kept` }}
        </small>
      </button>
    </div>
  </section>
</template>

<style scoped>
.habit-calendar {
  width: min(100%, 52rem);
  margin-inline: auto;
  color: var(--text-primary);
}

.habit-calendar__header {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  text-align: center;
}

.habit-calendar__header h2 {
  margin: 0;
  font-size: clamp(1.125rem, 4vw, 1.5rem);
  overflow-wrap: anywhere;
  text-wrap: balance;
}

.habit-calendar__header .btn {
  min-width: 44px;
  min-height: 44px;
  margin: 0;
  padding: 0;
}

.habit-calendar__legend {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin-bottom: 12px;
  color: var(--text-secondary);
  font-size: 0.74rem;
  font-weight: 600;
}

.habit-calendar__swatch {
  width: 12px;
  height: 12px;
  border-radius: 4px;
  border: 1px solid var(--surface-line);
}

.habit-calendar__swatch--none {
  background: var(--surface-card);
}

.habit-calendar__swatch--low {
  background: color-mix(in srgb, var(--accent-olive) 18%, var(--surface-1));
  border-color: color-mix(in srgb, var(--accent-olive) 32%, var(--hairline));
}

.habit-calendar__swatch--mid {
  background: color-mix(in srgb, var(--accent-olive) 40%, var(--surface-1));
  border-color: color-mix(in srgb, var(--accent-olive) 50%, var(--hairline));
}

.habit-calendar__swatch--high {
  background: var(--accent);
  border-color: var(--accent-olive-border);
}

.habit-calendar__days {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: clamp(4px, 1vw, 8px);
}

.habit-calendar__weekday {
  text-align: center;
  color: var(--ink-3);
  font-size: 0.75rem;
  font-weight: 600;
}

.habit-calendar__day {
  display: grid;
  place-content: center;
  gap: 2px;
  min-width: 0;
  min-height: 48px;
  padding: 4px 0;
  background: var(--surface-1);
  border: 1px solid var(--hairline);
  border-radius: var(--radius-row, 12px);
  color: var(--ink-1);
  font-family: var(--font-mono);
  font-size: 0.875rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.15;
  cursor: pointer;
  transition: transform 0.12s var(--spring-smooth), background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.habit-calendar__day:hover:not(:disabled) {
  transform: translateY(-1px);
  border-color: var(--hairline-strong);
}

.habit-calendar__day:active:not(:disabled) {
  transform: scale(0.96);
}

.habit-calendar__day small {
  color: var(--ink-2);
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  font-variant-numeric: tabular-nums;
}

.habit-calendar__day--low {
  background: color-mix(in srgb, var(--accent-olive) 14%, var(--surface-1));
  border-color: color-mix(in srgb, var(--accent-olive) 26%, var(--hairline));
}

.habit-calendar__day--mid {
  background: color-mix(in srgb, var(--accent-olive) 32%, var(--surface-1));
  border-color: color-mix(in srgb, var(--accent-olive) 44%, var(--hairline));
}

.habit-calendar__day--high {
  background: color-mix(in srgb, var(--accent) 68%, var(--surface-1));
  border-color: var(--accent-olive-border);
  color: var(--accent-ink);
}

.habit-calendar__day--high small {
  color: var(--accent-ink);
}

.habit-calendar__day[aria-pressed='true'] {
  background: var(--accent);
  border-color: var(--accent-olive-border);
  color: var(--accent-ink);
  box-shadow: var(--card-elev-1);
}

.habit-calendar__day[aria-pressed='true'] small {
  color: var(--accent-ink);
}

.habit-calendar__day[aria-current='date'] {
  box-shadow: inset 0 0 0 2px var(--accent-olive);
}

.habit-calendar__day[aria-current='date'] > span {
  text-decoration: underline;
  text-underline-offset: 2px;
}

.habit-calendar__day:disabled {
  background: transparent;
  opacity: 0.56;
  cursor: default;
}

.habit-calendar button:focus-visible {
  outline: 2px solid var(--semantic-success);
  outline-offset: -2px;
}

@media (min-width: 768px) {
  .habit-calendar__day {
    min-height: 58px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .habit-calendar__day {
    transition: none;
  }
}
</style>
