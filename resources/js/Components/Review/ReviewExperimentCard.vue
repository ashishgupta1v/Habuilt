<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { ChevronDown, FlaskConical, RotateCcw, Sparkles } from 'lucide-vue-next';
import {
  buildExperimentDraft,
  defaultRaiseTargetForExperiment,
  defaultStartTimeForExperiment,
  defaultTrimTargetForExperiment,
  defaultWeeklyTargetForExperiment,
  detectRevertConflicts,
} from '../../lib/weeklyExperiment.js';

const props = defineProps({
  activeExperiment: { type: Object, default: null },
  experimentHistory: { type: Array, default: () => [] },
  activeHabits: { type: Array, default: () => [] },
  allHabits: { type: Array, default: () => [] },
  weekHabits: { type: Array, default: () => [] },
  unknownScheduleDays: { type: Number, default: 0 },
  todayDate: { type: String, default: '' },
  weekStartDay: { type: String, default: 'mon' },
  experimentSaving: Boolean,
  saveDisabled: Boolean,
  experimentMessage: { type: String, default: '' },
  experimentError: Boolean,
  showAssistantCard: Boolean,
  reviewInsight: { type: Object, default: () => ({ kind: 'none' }) },
  suggestedExperiment: { type: Object, default: null },
});

const emit = defineEmits([
  'apply-experiment',
  'keep-experiment',
  'revert-experiment',
  'edit-habit',
  'use-suggested-draft',
  'playful-twist',
  'dismiss-assistant',
]);

const experimentHabitSelect = ref(null);
const experimentHabitId = ref('');
const experimentPreset = ref('shift_time');
const expStartTime = ref('09:00');
const expWeeklyTarget = ref(3);
const expTargetValue = ref(1);
const expFloorLabel = ref('2-minute version');
const expFloorPoints = ref(1);
const expSubMode = ref('trim');
const expRaiseTarget = ref(2);
const expRaiseNote = ref('');
const showRevertConfirm = ref(false);

const presetOptions = [
  { value: 'shift_time', label: 'Shift start time' },
  { value: 'weekly_frequency', label: 'Lower weekly frequency' },
  { value: 'trim_or_floor', label: 'Trim target / floor' },
  { value: 'raise_slightly', label: 'Raise slightly' },
  { value: 'pause_week', label: 'Pause 1 week' },
];

const selectedExperimentHabit = computed(() => (
  props.activeHabits.find((h) => String(h.id) === String(experimentHabitId.value)) || null
));

const selectedHabitIsQuant = computed(() => {
  const h = selectedExperimentHabit.value;
  if (!h) return false;
  const mode = String(h.trackingMode || 'binary').toLowerCase();
  return (mode === 'count' || mode === 'duration') && Number(h.targetValue) > 0;
});

const syncPresetDefaults = (habit) => {
  if (!habit) return;
  expStartTime.value = defaultStartTimeForExperiment(habit);
  expWeeklyTarget.value = defaultWeeklyTargetForExperiment(habit);
  const mode = String(habit.trackingMode || 'binary').toLowerCase();
  const isQuant = (mode === 'count' || mode === 'duration') && Number(habit.targetValue) > 0;
  expSubMode.value = isQuant ? 'trim' : 'floor';
  expTargetValue.value = isQuant ? defaultTrimTargetForExperiment(habit) : 1;
  expRaiseTarget.value = isQuant ? defaultRaiseTargetForExperiment(habit) : 2;
  expRaiseNote.value = habit.floorLabel || '';
  expFloorLabel.value = habit.floorLabel || '2-minute version';
  const maxPts = Math.max(1, Math.round(Number(habit.points) || 1));
  expFloorPoints.value = habit.floorPoints
    ? Math.min(maxPts, Number(habit.floorPoints))
    : (maxPts <= 1 ? 1 : Math.max(1, Math.ceil(maxPts / 2)));
};

watch(
  [() => props.activeHabits, () => props.weekHabits],
  ([list, stats]) => {
    if (list.some((h) => String(h.id) === String(experimentHabitId.value))) return;
    const missedId = (stats || []).find((entry) => entry.missed > 0 && list.some((h) => String(h.id) === String(entry.id)))?.id;
    const fallbackId = missedId || list[0]?.id || '';
    experimentHabitId.value = String(fallbackId);
    syncPresetDefaults(list.find((h) => String(h.id) === String(fallbackId)));
  },
  { immediate: true },
);

watch(selectedExperimentHabit, (habit) => {
  if (habit) syncPresetDefaults(habit);
});

watch(() => props.activeExperiment, () => {
  showRevertConfirm.value = false;
});

const experimentPreview = computed(() => {
  const habit = selectedExperimentHabit.value;
  if (!habit) return null;
  const stats = (props.weekHabits || []).find((entry) => String(entry.id) === String(habit.id));
  const baseline = stats
    ? { kept: Number(stats.kept) || 0, scheduled: Number(stats.scheduled) || 0, missed: Number(stats.missed) || 0, scheduleKnown: true }
    : { kept: 0, scheduled: 0, missed: 0, scheduleKnown: props.unknownScheduleDays === 0 };
  return buildExperimentDraft({
    habit,
    preset: experimentPreset.value,
    today: props.todayDate,
    weekStartDay: props.weekStartDay,
    params: {
      startTime: expStartTime.value,
      weeklyTarget: expWeeklyTarget.value,
      mode: expSubMode.value,
      targetValue: experimentPreset.value === 'raise_slightly' ? expRaiseTarget.value : expTargetValue.value,
      floorLabel: experimentPreset.value === 'raise_slightly' ? expRaiseNote.value : expFloorLabel.value,
      floorPoints: expFloorPoints.value,
    },
    baseline,
  });
});

const activeExperimentCurrentStats = computed(() => {
  const exp = props.activeExperiment;
  if (!exp) return null;
  return (props.weekHabits || []).find((entry) => String(entry.id) === String(exp.habitId)) || null;
});

const activeExperimentHabit = computed(() => {
  const exp = props.activeExperiment;
  if (!exp) return null;
  return props.allHabits.find((h) => String(h?.id) === String(exp.habitId)) || null;
});

const revertConflict = computed(() => {
  const exp = props.activeExperiment;
  if (!exp) return { missingHabit: false, fields: [] };
  return detectRevertConflicts(activeExperimentHabit.value, exp);
});

const submitApplyExperiment = () => {
  if (!experimentPreview.value || props.experimentSaving) return;
  emit('apply-experiment', experimentPreview.value);
};

const requestRevertExperiment = () => {
  if (!props.activeExperiment || props.experimentSaving) return;
  if (!revertConflict.value.missingHabit && revertConflict.value.fields.length > 0 && !showRevertConfirm.value) {
    showRevertConfirm.value = true;
    return;
  }
  showRevertConfirm.value = false;
  emit('revert-experiment', { force: true });
};

const applyAssistantSuggestion = async () => {
  const rec = props.reviewInsight?.recommendation;
  if (!rec) return;
  const habit = props.activeHabits.find((h) => String(h.id) === String(rec.habitId));
  if (!habit) return;
  experimentHabitId.value = String(rec.habitId);
  experimentPreset.value = rec.preset;
  syncPresetDefaults(habit);
  await nextTick();
  experimentHabitSelect.value?.focus();
};

const prefillFromReentry = async ({ habitId, preset, floorLabel }) => {
  const habit = props.activeHabits.find((h) => String(h.id) === String(habitId));
  if (!habit) return;
  experimentHabitId.value = String(habitId);
  experimentPreset.value = preset;
  syncPresetDefaults(habit);
  if (floorLabel) {
    expSubMode.value = 'floor';
    expFloorLabel.value = floorLabel;
  }
  await nextTick();
  experimentHabitSelect.value?.focus();
};

const outcomeLabel = (outcome) => {
  if (outcome === 'kept') return 'Kept';
  if (outcome === 'reverted') return 'Reverted';
  return 'Habit deleted';
};

defineExpose({ prefillFromReentry });
</script>

<template>
  <section class="week-card week-exp-card" aria-labelledby="week-exp-title">
    <div class="week-card__head">
      <div class="week-exp-card__heading">
        <FlaskConical :size="17" aria-hidden="true" />
        <h2 id="week-exp-title">Weekly experiment</h2>
      </div>
      <p class="week-review__muted">Test one reversible change at a time. Past check-in points stay untouched.</p>
    </div>

    <div v-if="activeExperiment" class="week-exp-active">
      <div class="week-exp-active__head">
        <span class="week-exp-active__badge">Active</span>
        <strong class="week-exp-active__habit">{{ activeExperiment.habitName }}</strong>
      </div>
      <p class="week-exp-active__summary">{{ activeExperiment.summary }}</p>
      <p class="week-exp-active__dates mono-num">
        <span>Started {{ activeExperiment.startedOn }}</span>
        <span>Baseline {{ activeExperiment.baseline?.kept || 0 }}/{{ activeExperiment.baseline?.scheduled || 0 }} kept</span>
        <span v-if="activeExperimentCurrentStats">
          Now {{ activeExperimentCurrentStats.kept }}/{{ activeExperimentCurrentStats.scheduled }}
        </span>
        <span v-else-if="revertConflict.missingHabit">Habit removed from your list</span>
      </p>

      <p v-if="showRevertConfirm" class="week-exp-warning" role="alert">
        You edited {{ revertConflict.fields.join(', ') }} after starting this experiment. Revert will restore the prior value for those fields only.
      </p>

      <div class="week-exp-active__actions">
        <button
          type="button"
          class="week-review__button week-review__button--primary"
          :disabled="experimentSaving"
          @click="emit('keep-experiment')"
        >
          Keep change
        </button>
        <button
          type="button"
          class="week-review__button"
          :disabled="experimentSaving"
          @click="requestRevertExperiment"
        >
          <RotateCcw :size="15" aria-hidden="true" />
          <span>{{ showRevertConfirm ? 'Confirm revert' : (revertConflict.missingHabit ? 'Close experiment' : 'Revert') }}</span>
        </button>
        <button
          v-if="showRevertConfirm"
          type="button"
          class="week-habit-row__btn"
          :disabled="experimentSaving"
          @click="showRevertConfirm = false"
        >
          Cancel
        </button>
      </div>
    </div>

    <div v-else-if="activeHabits.length" class="week-exp-builder">
      <aside
        v-if="showAssistantCard"
        class="week-assistant"
        :class="`week-assistant--${reviewInsight.kind}`"
        aria-labelledby="week-assistant-title"
      >
        <div class="week-assistant__head">
          <span class="week-assistant__badge">
            <Sparkles :size="13" aria-hidden="true" />
            <span id="week-assistant-title">Private review assistant</span>
          </span>
        </div>
        <p class="week-assistant__headline">{{ reviewInsight.headline }}</p>
        <p class="week-assistant__summary">{{ reviewInsight.summary }}</p>
        <p v-if="reviewInsight.recommendation?.reason" class="week-assistant__reason">
          {{ reviewInsight.recommendation.reason }}
          <span class="week-assistant__preset">Suggested change: {{ reviewInsight.recommendation.presetLabel }}.</span>
        </p>
        <p class="week-assistant__privacy">
          Based on check-in totals only. Your private notes are never read.
        </p>
        <div class="week-assistant__actions">
          <button
            v-if="reviewInsight.kind === 'suggest' && reviewInsight.recommendation"
            type="button"
            class="week-review__button week-review__button--primary"
            :disabled="experimentSaving"
            @click="applyAssistantSuggestion"
          >
            Use suggestion
          </button>
          <button
            type="button"
            class="week-habit-row__btn"
            @click="emit('dismiss-assistant')"
          >
            Dismiss for this week
          </button>
        </div>
      </aside>

      <div v-if="suggestedExperiment && !saveDisabled" class="week-experiment">
        <p class="week-experiment__copy">
          Consider making <strong>{{ suggestedExperiment.name }}</strong> easier ({{ suggestedExperiment.missed }} missed this week).
        </p>
        <div class="week-experiment__actions">
          <button type="button" class="week-habit-row__btn" @click="emit('use-suggested-draft')">
            Use as draft
          </button>
          <button type="button" class="week-habit-row__btn" @click="emit('edit-habit', suggestedExperiment.id)">
            Adjust habit
          </button>
        </div>
      </div>

      <div class="week-exp-controls">
        <label class="week-exp-field" for="week-exp-habit">
          <span>Habit</span>
          <select id="week-exp-habit" ref="experimentHabitSelect" v-model="experimentHabitId" :disabled="experimentSaving">
            <option v-for="habit in activeHabits" :key="habit.id" :value="String(habit.id)">
              {{ habit.name }}
            </option>
          </select>
        </label>

        <fieldset class="week-exp-presets" :disabled="experimentSaving">
          <legend>One change to try</legend>
          <button
            v-for="opt in presetOptions"
            :key="opt.value"
            type="button"
            class="week-exp-preset"
            :class="{ 'is-selected': experimentPreset === opt.value }"
            :aria-pressed="experimentPreset === opt.value"
            @click="experimentPreset = opt.value"
          >
            {{ opt.label }}
          </button>
        </fieldset>

        <div v-if="experimentPreset === 'shift_time'" class="week-exp-param">
          <label for="week-exp-time">New start time</label>
          <input id="week-exp-time" v-model="expStartTime" type="time" class="mono-num" :disabled="experimentSaving" />
        </div>
        <div v-else-if="experimentPreset === 'weekly_frequency'" class="week-exp-param">
          <label for="week-exp-freq">Times per week (1–6)</label>
          <input id="week-exp-freq" v-model.number="expWeeklyTarget" type="number" min="1" max="6" class="mono-num" :disabled="experimentSaving" />
        </div>
        <div v-else-if="experimentPreset === 'trim_or_floor'" class="week-exp-param week-exp-param--stack">
          <div v-if="selectedHabitIsQuant" class="week-exp-submodes" role="group" aria-label="Target or floor choice">
            <button type="button" class="week-exp-preset" :class="{ 'is-selected': expSubMode === 'trim' }" :aria-pressed="expSubMode === 'trim'" @click="expSubMode = 'trim'">Trim target</button>
            <button type="button" class="week-exp-preset" :class="{ 'is-selected': expSubMode === 'floor' }" :aria-pressed="expSubMode === 'floor'" @click="expSubMode = 'floor'">Add floor version</button>
          </div>
          <label v-if="selectedHabitIsQuant && expSubMode === 'trim'" for="week-exp-target">
            New target ({{ selectedExperimentHabit?.unit || (selectedExperimentHabit?.trackingMode === 'duration' ? 'min' : 'times') }})
            <input id="week-exp-target" v-model.number="expTargetValue" type="number" min="1" step="any" class="mono-num" :disabled="experimentSaving" />
          </label>
          <template v-else>
            <label for="week-exp-floor-label">Smallest version</label>
            <input id="week-exp-floor-label" v-model="expFloorLabel" type="text" maxlength="80" placeholder="2-minute version" :disabled="experimentSaving" />
            <label for="week-exp-floor-pts">Floor points</label>
            <input id="week-exp-floor-pts" v-model.number="expFloorPoints" type="number" min="1" :max="Math.max(1, Number(selectedExperimentHabit?.points) || 1)" class="mono-num" :disabled="experimentSaving" />
          </template>
        </div>
        <div v-else-if="experimentPreset === 'raise_slightly'" class="week-exp-param week-exp-param--stack">
          <label v-if="selectedHabitIsQuant" for="week-exp-raise-target">
            Slightly higher target ({{ selectedExperimentHabit?.unit || (selectedExperimentHabit?.trackingMode === 'duration' ? 'min' : 'times') }})
            <input id="week-exp-raise-target" v-model.number="expRaiseTarget" type="number" min="1" step="any" class="mono-num" :disabled="experimentSaving" />
          </label>
          <label v-else for="week-exp-raise-note">
            One small extra detail (optional)
            <input id="week-exp-raise-note" v-model="expRaiseNote" type="text" maxlength="80" placeholder="e.g. pause 10 seconds before starting" :disabled="experimentSaving" />
          </label>
        </div>
        <p v-else class="week-exp-note">
          Skips the next 7 days starting tomorrow. Today stays open on your list, and Revert removes only those 7 skipped dates.
        </p>
      </div>

      <div v-if="experimentPreview" class="week-exp-preview">
        <p class="week-exp-preview__text">
          <strong>Preview:</strong> {{ experimentPreview.experiment.summary }}
        </p>
        <div class="week-exp-preview__btns">
          <button
            type="button"
            class="week-habit-row__btn"
            :disabled="saveDisabled"
            @click="emit('playful-twist', selectedExperimentHabit?.name || 'one habit')"
          >
            Try a playful twist
          </button>
          <button
            type="button"
            class="week-review__button week-review__button--primary"
            :disabled="experimentSaving"
            @click="submitApplyExperiment"
          >
            {{ experimentSaving ? 'Applying…' : 'Apply experiment' }}
          </button>
        </div>
      </div>
    </div>

    <p v-else class="week-review__muted">Add a habit to start a weekly experiment.</p>

    <p
      v-if="experimentMessage"
      class="week-save-status"
      :class="experimentError ? 'week-save-status--error' : 'week-save-status--saved'"
      :role="experimentError ? 'alert' : 'status'"
      aria-live="polite"
    >
      {{ experimentMessage }}
    </p>

    <details v-if="experimentHistory.length" class="week-checklist-disclosure week-exp-history">
      <summary class="week-checklist-disclosure__trigger">
        <span class="week-checklist-disclosure__title">Past experiments</span>
        <span class="week-checklist-disclosure__meta">
          <span class="week-checklist-disclosure__count mono-num">{{ experimentHistory.length }}</span>
          <ChevronDown :size="18" class="week-checklist-disclosure__chevron" aria-hidden="true" />
        </span>
      </summary>
      <ul class="week-habit-list">
        <li v-for="item in experimentHistory" :key="item.id" class="week-habit-row">
          <div class="week-habit-row__meta">
            <span class="week-habit-row__name">{{ item.habitName }} — {{ item.summary }}</span>
            <span class="week-habit-row__count mono-num">{{ item.startedOn }} to {{ item.closedOn }}</span>
          </div>
          <span class="week-exp-outcome" :class="`is-${item.outcome}`">{{ outcomeLabel(item.outcome) }}</span>
        </li>
      </ul>
    </details>
  </section>
</template>

<style scoped>
.week-exp-card {
  display: grid;
  align-content: start;
  gap: 1rem;
  min-width: 0;
  padding: clamp(1.15rem, 2.8vw, 1.5rem);
  border: 1px solid var(--hairline);
  border-radius: var(--radius-card);
  background: var(--surface-1);
}

.week-card__head {
  display: grid;
  gap: 0.3rem;
  min-width: 0;
}

.week-exp-card__heading {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--ink-1);
}

.week-exp-card h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.0625rem;
  font-weight: 650;
  letter-spacing: -0.02em;
  color: var(--ink-1);
}

.week-review__muted {
  margin: 0;
  font-size: 0.875rem;
  line-height: 1.45;
  color: var(--ink-2);
}

.week-exp-builder,
.week-exp-active {
  display: grid;
  gap: 0.9rem;
  min-width: 0;
}

.week-exp-active {
  padding-top: 0.9rem;
  border-top: 1px solid var(--hairline);
}

.week-exp-active__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.week-exp-active__badge {
  display: inline-flex;
  align-items: center;
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--accent-lime);
  color: var(--accent-ink);
  font-size: 0.75rem;
  font-weight: 650;
}

.week-exp-active__habit {
  color: var(--ink-1);
  overflow-wrap: anywhere;
}

.week-exp-active__summary {
  margin: 0;
  font-size: 0.88rem;
  color: var(--ink-1);
  overflow-wrap: anywhere;
}

.week-exp-active__dates {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin: 0;
  font-family: var(--font-mono);
  font-size: 0.78rem;
  color: var(--ink-3);
}

.week-exp-warning {
  margin: 0;
  padding: 10px 12px;
  border: 1px solid var(--danger-border);
  border-radius: var(--radius-row);
  background: var(--danger-light);
  color: var(--ink-1);
  font-size: 0.84rem;
}

.week-exp-active__actions,
.week-assistant__actions,
.week-experiment__actions,
.week-exp-preview__btns,
.week-exp-submodes {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.week-assistant,
.week-experiment {
  display: grid;
  gap: 0.45rem;
  padding-top: 0.85rem;
  border-top: 1px solid var(--hairline);
}

.week-assistant__badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.78rem;
  font-weight: 650;
  color: var(--accent-olive);
}

.week-assistant__headline {
  margin: 0;
  font-size: 0.9375rem;
  font-weight: 650;
  color: var(--ink-1);
}

.week-assistant__summary,
.week-assistant__reason,
.week-assistant__privacy,
.week-experiment__copy,
.week-exp-note {
  margin: 0;
  font-size: 0.84rem;
  line-height: 1.45;
  color: var(--ink-2);
  overflow-wrap: anywhere;
}

.week-assistant__privacy {
  font-size: 0.78rem;
  color: var(--ink-3);
}

.week-assistant__preset {
  font-weight: 600;
  color: var(--ink-1);
}

.week-exp-controls {
  display: grid;
  gap: 0.75rem;
  min-width: 0;
  padding-top: 0.85rem;
  border-top: 1px solid var(--hairline);
}

.week-exp-field,
.week-exp-param {
  display: grid;
  gap: 6px;
  min-width: 0;
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--ink-1);
}

.week-exp-field select,
.week-exp-param input {
  width: 100%;
  min-height: 44px;
  box-sizing: border-box;
  padding: 8px 12px;
  border: 1px solid var(--hairline-strong);
  border-radius: var(--radius-row);
  background: var(--canvas);
  color: var(--ink-1);
  font: inherit;
  font-weight: 500;
}

.week-exp-param input.mono-num {
  font-family: var(--font-mono);
}

.week-exp-param--stack {
  gap: 8px;
}

.week-exp-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  border: 0;
  min-inline-size: 0;
}

.week-exp-presets legend {
  width: 100%;
  margin-bottom: 6px;
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--ink-1);
}

.week-exp-preset {
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--hairline);
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--ink-1);
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 550;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease;
}

.week-exp-preset.is-selected {
  background: var(--accent-lime);
  border-color: var(--accent-olive-border);
  color: var(--accent-ink);
  font-weight: 650;
}

.week-exp-preview {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 14px;
  padding-top: 0.85rem;
  border-top: 1px solid var(--hairline);
}

.week-exp-preview__text {
  margin: 0;
  font-size: 0.86rem;
  color: var(--ink-1);
  overflow-wrap: anywhere;
}

.week-review__button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid var(--hairline-strong);
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--ink-1);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease, transform 0.12s ease;
}

.week-review__button--primary {
  background: var(--accent-lime);
  border-color: var(--accent-olive-border);
  color: var(--accent-ink);
  font-weight: 650;
}

.week-review__button:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.week-habit-row__btn {
  flex-shrink: 0;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--hairline-strong);
  border-radius: 999px;
  background: var(--surface-1);
  color: var(--ink-1);
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 600;
  cursor: pointer;
}

.week-habit-row__btn:hover:not(:disabled) {
  background: var(--surface-2);
}

.week-save-status {
  margin: 0;
  font-size: 0.84rem;
  color: var(--ink-2);
}

.week-save-status--saved {
  color: var(--accent-olive);
  font-weight: 600;
}

.week-save-status--error {
  color: var(--danger);
  font-weight: 600;
}

.week-checklist-disclosure {
  border-top: 1px solid var(--hairline);
}

.week-checklist-disclosure__trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 44px;
  padding: 8px 0;
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--ink-1);
  list-style: none;
  cursor: pointer;
}

.week-checklist-disclosure__trigger::-webkit-details-marker {
  display: none;
}

.week-checklist-disclosure__meta {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--ink-3);
  font-size: 0.82rem;
}

.week-checklist-disclosure__count {
  font-family: var(--font-mono);
}

.week-checklist-disclosure__chevron {
  transition: transform 0.18s ease;
}

.week-checklist-disclosure[open] .week-checklist-disclosure__chevron {
  transform: rotate(180deg);
}

.week-habit-list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.week-habit-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 0;
  border-top: 1px solid var(--hairline);
}

.week-habit-row__meta {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.week-habit-row__name {
  font-size: 0.875rem;
  font-weight: 550;
  color: var(--ink-1);
  overflow-wrap: anywhere;
}

.week-habit-row__count {
  font-family: var(--font-mono);
  font-size: 0.76rem;
  color: var(--ink-3);
}

.week-exp-outcome {
  flex-shrink: 0;
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid var(--hairline);
  background: var(--surface-2);
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--ink-1);
}

.week-exp-card :is(button, select, input, summary):focus-visible {
  outline: 2px solid var(--ink-1);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .week-exp-preset,
  .week-review__button,
  .week-checklist-disclosure__chevron {
    transition: none;
    transform: none;
  }
}
</style>
