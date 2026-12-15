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
});
const emit = defineEmits(['previous-month', 'next-month', 'select-day']);
const calendar = ref(null);
const focusedDay = ref(null);
const daysOfWeek = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const start = computed(() => new Date(props.year, props.month - 1, 1));
const leadingDays = computed(() => (start.value.getDay() + 6) % 7);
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
  return label + (day.total ? ', ' + day.completed + ' of ' + day.total + ' kept' : ', no habits scheduled');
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

    <div class="habit-calendar__days">
      <span v-for="weekday in daysOfWeek" :key="weekday" class="habit-calendar__weekday" aria-hidden="true">{{ weekday }}</span>
      <span v-for="blank in leadingDays" :key="'blank-' + blank" aria-hidden="true"></span>
      <button
        v-for="day in days"
        :key="day.day"
        type="button"
        class="habit-calendar__day"
        :class="{ 'has-check-ins': day.completed > 0 && !day.isFuture }"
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
        <small v-if="day.total && !day.isFuture">{{ day.completed }}/{{ day.total }}</small>
      </button>
    </div>
  </section>
</template>

<style scoped>
.habit-calendar { width: min(100%, 52rem); margin-inline: auto; color: #0c110d; }
.habit-calendar__header { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 8px; margin-bottom: 12px; text-align: center; }
.habit-calendar__header h2 { margin: 0; font-size: clamp(1.125rem, 4vw, 1.5rem); overflow-wrap: anywhere; }
.habit-calendar__header .btn { min-width: 44px; min-height: 44px; margin: 0; padding: 0; }
.habit-calendar__days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: clamp(3px, 1vw, 8px); }
.habit-calendar__weekday { text-align: center; color: #50594b; font-size: .75rem; }
.habit-calendar__day {
  display: grid;
  place-content: center;
  gap: 2px;
  min-width: 0;
  min-height: 48px;
  padding: 3px 0;
  background: #fff;
  border: 1px solid #dce1d3;
  border-radius: 8px;
  font-weight: 650;
  line-height: 1.15;
}
.habit-calendar__day small { color: #465638; font-size: .7rem; font-variant-numeric: tabular-nums; }
.habit-calendar__day.has-check-ins { background: #eaf1d8; }
.habit-calendar__day[aria-pressed='true'] { background: #d9f27a; border-color: #73894a; }
.habit-calendar__day[aria-current='date'] > span { text-decoration: underline; text-underline-offset: 2px; }
.habit-calendar__day:disabled { background: transparent; opacity: .56; }
.habit-calendar button:focus-visible { outline: 2px solid #435a1e; outline-offset: -2px; }
@media (min-width: 768px) {
  .habit-calendar__day { min-height: 58px; }
}
</style>
