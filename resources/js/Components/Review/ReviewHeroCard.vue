<script setup>
import { computed, ref } from 'vue';
import { Award, Flame, Sparkles } from 'lucide-vue-next';

const props = defineProps({
  reviewTitle: { type: String, required: true },
  summaryCaption: { type: String, default: '' },
  completedSlots: { type: Number, default: 0 },
  scheduledCompletedSlots: { type: Number, default: 0 },
  openSlots: { type: Number, default: 0 },
  missedSlots: { type: Number, default: 0 },
  totalSlots: { type: Number, default: 0 },
  keptPercent: { type: Number, default: 0 },
  streakDays: { type: Number, default: 0 },
  weekStatus: { type: Object, default: () => ({ label: 'Fresh week', tone: 'neutral' }) },
  weekComparison: { type: Object, default: null },
  comparisonHeadline: { type: String, default: '' },
  keepDoingHabit: { type: Object, default: null },
  normalizedDays: { type: Array, default: () => [] },
  unknownScheduleDays: { type: Number, default: 0 },
});

const selectedDayKey = ref('');

const showPercent = computed(() => {
  if (props.totalSlots <= 0 || props.scheduledCompletedSlots <= 0) return false;
  const elapsedDays = props.weekComparison?.elapsedDays
    ?? props.normalizedDays.filter((d) => !d.isFuture).length;
  return elapsedDays >= 2;
});

const heroPrimaryText = computed(() => {
  if (props.totalSlots > 0) return `${props.scheduledCompletedSlots}/${props.totalSlots}`;
  return String(props.completedSlots);
});

const heroPrimaryLabel = computed(() => {
  if (props.totalSlots > 0) return 'scheduled kept';
  return props.completedSlots === 1 ? 'check-in kept' : 'check-ins kept';
});

const heroSubStatus = computed(() => {
  if (showPercent.value) return `${props.keptPercent}% kept`;
  if (props.scheduledCompletedSlots > 0) return 'Day 1 in motion';
  return 'Fresh week';
});

const streakLabel = computed(() => `${props.streakDays} ${props.streakDays === 1 ? 'day' : 'days'}`);

const selectedDay = computed(() => (
  props.normalizedDays.find((day) => day.date === selectedDayKey.value && !day.isFuture) || null
));

const toggleDaySelection = (day) => {
  if (!day || day.isFuture) return;
  selectedDayKey.value = selectedDayKey.value === day.date ? '' : day.date;
};

const dayFillPercent = (day) => {
  if (!day || day.isFuture || !day.scheduled) return 0;
  return Math.round((day.scheduledCompleted / day.scheduled) * 100);
};

const dayIntensityTone = (day) => {
  if (!day || day.isFuture) return 'future';
  if (!day.scheduled || !day.scheduledCompleted) return 'none';
  const ratio = day.scheduledCompleted / day.scheduled;
  if (ratio >= 0.8) return 'high';
  if (ratio >= 0.4) return 'mid';
  return 'low';
};

const dayAriaLabel = (day) => {
  if (!day) return '';
  if (day.isFuture) return `${day.label} ${day.day}: upcoming`;
  if (!day.scheduleKnown) return `${day.label} ${day.day}: ${day.completed} kept, schedule history unavailable`;
  if (!day.scheduled) return `${day.label} ${day.day}: ${day.completed} kept`;
  const extra = day.completed - day.scheduledCompleted;
  const kept = `${day.label} ${day.day}: ${day.scheduledCompleted} of ${day.scheduled} kept${extra > 0 ? `, ${extra} additional` : ''}`;
  const open = day.scheduled - day.scheduledCompleted;
  return day.isToday && open > 0 ? `${kept}, ${open} open` : kept;
};
</script>

<template>
  <section class="week-summary week-hero" aria-labelledby="week-summary-title">
    <div class="week-hero__head">
      <div class="week-hero__title-group">
        <h2 id="week-summary-title" class="week-hero__title">{{ reviewTitle }}</h2>
        <p class="week-hero__caption">{{ summaryCaption }}</p>
      </div>
      <span class="week-hero__badge" :class="`week-hero__badge--${weekStatus.tone}`">
        <Award :size="14" aria-hidden="true" />
        <span>{{ weekStatus.label }}</span>
      </span>
    </div>

    <div class="week-hero__score-row">
      <div class="week-hero__score">
        <span class="week-hero__number mono-num">{{ heroPrimaryText }}</span>
        <span class="week-hero__unit">{{ heroPrimaryLabel }}</span>
      </div>
      <span class="week-hero__pct mono-num">{{ heroSubStatus }}</span>
    </div>

    <progress
      v-if="totalSlots > 0"
      class="week-summary__bar"
      :value="keptPercent"
      max="100"
      :aria-label="`${scheduledCompletedSlots} kept, ${openSlots} open today, ${missedSlots} missed out of ${totalSlots} scheduled habits`"
    />

    <dl v-if="totalSlots > 0 || completedSlots > 0" class="week-hero__metrics">
      <div class="week-hero__metric">
        <dt>Kept</dt>
        <dd class="mono-num">{{ completedSlots }}</dd>
      </div>
      <div class="week-hero__metric">
        <dt>Open today</dt>
        <dd class="mono-num">{{ openSlots }}</dd>
      </div>
      <div class="week-hero__metric">
        <dt>Missed</dt>
        <dd class="mono-num">{{ missedSlots }}</dd>
      </div>
      <div class="week-hero__metric">
        <dt>Streak</dt>
        <dd class="mono-num">
          <Flame v-if="streakDays > 0" :size="16" class="week-hero__streak-icon" aria-hidden="true" />
          <span>{{ streakLabel }}</span>
        </dd>
      </div>
    </dl>

    <p v-if="totalSlots > 0 || completedSlots > 0" class="week-hero__hint">
      Streak counts consecutive days with at least one kept habit.
    </p>
    <p v-if="unknownScheduleDays > 0" class="week-hero__hint">
      Earlier check-ins are included. Misses only count on days with a saved schedule.
    </p>

    <p v-if="weekComparison" class="week-hero__delta" aria-live="polite">
      <span class="week-hero__delta-main">{{ comparisonHeadline }}</span>
      <span v-if="weekComparison.elapsedDays < 7" class="week-hero__delta-sub mono-num">
        Last week full: {{ weekComparison.fullWeekKept }} kept
      </span>
      <span v-if="weekComparison.unknownScheduleDays > 0" class="week-hero__delta-sub">
        Rate % hidden while schedule history is incomplete.
      </span>
    </p>

    <div v-if="keepDoingHabit" class="week-hero__keep-doing" role="status" aria-label="Keep doing highlight">
      <Sparkles :size="15" class="week-hero__keep-icon" aria-hidden="true" />
      <p class="week-hero__keep-copy">
        <strong>Keep doing:</strong> {{ keepDoingHabit.name }}
        <span class="mono-num">
          ({{ keepDoingHabit.kept }}/{{ keepDoingHabit.scheduled }} {{ keepDoingHabit.isWeeklyQuota ? 'this week' : 'kept' }})
        </span>
      </p>
    </div>

    <ul
      v-if="normalizedDays.length"
      class="week-summary__days"
      aria-label="Daily check-in breakdown for this week"
    >
      <li v-for="day in normalizedDays" :key="day.date" class="week-summary__day-item">
        <button
          type="button"
          class="week-summary__day"
          :class="[
            `week-summary__day--${dayIntensityTone(day)}`,
            {
              'week-summary__day--today': day.isToday,
              'week-summary__day--future': day.isFuture,
            },
          ]"
          :disabled="day.isFuture"
          :aria-pressed="selectedDayKey === day.date"
          :aria-label="dayAriaLabel(day)"
          @click="toggleDaySelection(day)"
        >
          <span class="week-summary__day-name">{{ day.label }}</span>
          <span class="week-summary__day-date mono-num">{{ day.day }}</span>
          <span class="week-summary__day-bar-track" aria-hidden="true">
            <progress
              class="week-summary__day-meter"
              :value="dayFillPercent(day)"
              max="100"
              aria-hidden="true"
            />
          </span>
          <span class="week-summary__day-ratio mono-num">
            {{ day.isFuture ? '—' : day.scheduled && day.completed === day.scheduledCompleted ? `${day.scheduledCompleted}/${day.scheduled}` : `${day.completed}` }}
          </span>
        </button>
      </li>
    </ul>

    <p v-if="selectedDay" class="week-summary__day-callout" aria-live="polite">
      {{ dayAriaLabel(selectedDay) }}
    </p>
  </section>
</template>

<style scoped>
.week-hero {
  padding: clamp(1.25rem, 3.2vw, 1.75rem);
  border: 1px solid var(--hairline-inverted);
  border-radius: var(--radius-hero);
  background: var(--surface-inverted);
  color: var(--ink-on-inverted);
  box-shadow: var(--card-elev-2);
}

.week-hero__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem 1rem;
}

.week-hero__title-group {
  min-width: 0;
}

.week-hero__title {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(1.375rem, 3vw, 1.625rem);
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: -0.03em;
  color: var(--ink-on-inverted);
  overflow-wrap: break-word;
  min-width: 0;
}

.week-hero__caption {
  margin: 0.3rem 0 0;
  font-size: 0.875rem;
  line-height: 1.45;
  color: var(--ink-muted-inverted);
}

.week-hero__badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid var(--hairline-inverted);
  background: transparent;
  color: var(--ink-on-inverted);
  font-size: 0.78rem;
  font-weight: 600;
  white-space: nowrap;
}

.week-hero__badge--high {
  border-color: var(--accent-lime);
  background: var(--accent-lime);
  color: var(--accent-ink);
}

.week-hero__score-row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px 16px;
  margin-top: 1.25rem;
}

.week-hero__score {
  display: inline-flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
}

.week-hero__number {
  font-family: var(--font-mono);
  font-size: clamp(2.25rem, 5vw, 3rem);
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.04em;
  color: var(--ink-on-inverted);
  font-variant-numeric: tabular-nums;
}

.week-hero__unit {
  font-size: 0.9375rem;
  color: var(--ink-muted-inverted);
  font-weight: 500;
}

.week-hero__pct {
  font-family: var(--font-mono);
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--accent-lime);
  font-variant-numeric: tabular-nums;
}

.week-summary__bar {
  appearance: none;
  display: block;
  width: 100%;
  height: 6px;
  margin-top: 0.95rem;
  border: 0;
  border-radius: 999px;
  background: var(--hairline-inverted);
  overflow: hidden;
}

.week-summary__bar::-webkit-progress-bar {
  border-radius: 999px;
  background: var(--hairline-inverted);
}

.week-summary__bar::-webkit-progress-value {
  border-radius: 999px;
  background: var(--accent-lime);
}

.week-summary__bar::-moz-progress-bar {
  border-radius: 999px;
  background: var(--accent-lime);
}

.week-hero__metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.75rem 1rem;
  margin: 1.1rem 0 0;
  padding-top: 1rem;
  border-top: 1px solid var(--hairline-inverted);
}

.week-hero__metric {
  display: grid;
  gap: 0.25rem;
  min-width: 0;
}

.week-hero__metric dt {
  color: var(--ink-muted-inverted);
  font-size: 0.78rem;
  font-weight: 500;
}

.week-hero__metric dd {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  font-family: var(--font-mono);
  color: var(--ink-on-inverted);
  font-size: 1.25rem;
  font-weight: 600;
  line-height: 1.15;
  font-variant-numeric: tabular-nums;
}

.week-hero__streak-icon {
  color: var(--accent-lime);
  flex-shrink: 0;
}

.week-hero__hint {
  margin: 0.65rem 0 0;
  font-size: 0.78rem;
  line-height: 1.4;
  color: var(--ink-muted-inverted);
}

.week-hero__delta {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
  margin: 0.75rem 0 0;
  padding-top: 0.75rem;
  border-top: 1px solid var(--hairline-inverted);
  font-size: 0.84rem;
  color: var(--ink-on-inverted);
  overflow-wrap: anywhere;
}

.week-hero__delta-main {
  font-weight: 550;
}

.week-hero__delta-sub {
  font-family: var(--font-mono);
  font-size: 0.76rem;
  color: var(--ink-muted-inverted);
}

.week-hero__keep-doing {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 0.7rem;
  font-size: 0.84rem;
  color: var(--ink-on-inverted);
}

.week-hero__keep-icon {
  color: var(--accent-lime);
  flex-shrink: 0;
}

.week-hero__keep-copy {
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
}

.week-summary__days {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
  list-style: none;
  margin: 1rem 0 0;
  padding: 0.95rem 0 0;
  border-top: 1px solid var(--hairline-inverted);
}

.week-summary__day-item {
  min-width: 0;
}

.week-summary__day {
  display: grid;
  width: 100%;
  min-height: 68px;
  justify-items: center;
  align-content: center;
  gap: 4px;
  padding: 8px 4px;
  border: 1px solid var(--hairline-inverted);
  border-radius: var(--radius-row);
  background: transparent;
  color: var(--ink-on-inverted);
  font: inherit;
  text-align: center;
  cursor: pointer;
  transition: transform 0.14s var(--spring-smooth), border-color 0.14s ease, background-color 0.14s ease;
}

.week-summary__day:hover:not(:disabled) {
  border-color: var(--ink-muted-inverted);
  background: rgba(244, 246, 238, 0.06);
}

.week-summary__day:active:not(:disabled) {
  transform: scale(0.97);
}

.week-summary__day--low {
  background: color-mix(in srgb, var(--accent-lime) 10%, transparent);
}

.week-summary__day--mid {
  background: color-mix(in srgb, var(--accent-lime) 20%, transparent);
}

.week-summary__day--high {
  background: color-mix(in srgb, var(--accent-lime) 32%, transparent);
  border-color: color-mix(in srgb, var(--accent-lime) 55%, transparent);
}

.week-summary__day--today {
  border-color: var(--accent-lime);
}

.week-summary__day[aria-pressed='true'] {
  background: var(--accent-lime);
  border-color: var(--accent-lime);
  color: var(--accent-ink);
}

.week-summary__day[aria-pressed='true'] .week-summary__day-name,
.week-summary__day[aria-pressed='true'] .week-summary__day-ratio {
  color: var(--accent-ink);
}

.week-summary__day--future,
.week-summary__day:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.week-summary__day-name {
  font-size: 0.72rem;
  font-weight: 500;
  color: var(--ink-muted-inverted);
}

.week-summary__day-date {
  font-family: var(--font-mono);
  font-size: 0.875rem;
  font-weight: 600;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}

.week-summary__day-bar-track {
  display: block;
  width: 68%;
}

.week-summary__day-meter {
  appearance: none;
  display: block;
  width: 100%;
  height: 4px;
  border: 0;
  border-radius: 999px;
  background: var(--hairline-inverted);
  overflow: hidden;
}

.week-summary__day-meter::-webkit-progress-bar {
  border-radius: 999px;
  background: var(--hairline-inverted);
}

.week-summary__day-meter::-webkit-progress-value {
  border-radius: 999px;
  background: var(--accent-lime);
}

.week-summary__day-meter::-moz-progress-bar {
  border-radius: 999px;
  background: var(--accent-lime);
}

.week-summary__day[aria-pressed='true'] .week-summary__day-meter::-webkit-progress-value {
  background: var(--accent-ink);
}

.week-summary__day[aria-pressed='true'] .week-summary__day-meter::-moz-progress-bar {
  background: var(--accent-ink);
}

.week-summary__day-ratio {
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  color: var(--ink-muted-inverted);
  font-variant-numeric: tabular-nums;
}

.week-summary__day-callout {
  margin: 0.75rem 0 0;
  padding: 0.55rem 0.8rem;
  border-top: 1px solid var(--hairline-inverted);
  font-size: 0.84rem;
  font-weight: 550;
  color: var(--ink-on-inverted);
}

.week-summary__day:focus-visible {
  outline: 2px solid var(--accent-lime);
  outline-offset: 2px;
}

@media (max-width: 640px) {
  .week-hero__metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .week-summary__days {
    gap: 4px;
  }

  .week-summary__day {
    padding: 6px 2px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .week-summary__day {
    transition: none;
    transform: none;
  }
}
</style>
