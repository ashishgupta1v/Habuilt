<script setup>
import { computed, ref } from 'vue';
import { Check, ChevronDown, Compass, Heart, Sparkles, TrendingUp } from 'lucide-vue-next';

const props = defineProps({
  weeklyReview: { type: Object, required: true },
  saveMessage: { type: String, default: '' },
  saveError: Boolean,
  saveDisabled: Boolean,
  hasUnsavedChanges: Boolean,
  todayDate: { type: String, default: '' },
});

const emit = defineEmits(['save-review']);
const nextWeekField = ref(null);

const checklistItems = computed(() => (Array.isArray(props.weeklyReview?.checks) ? props.weeklyReview.checks : []));
const checkedCount = computed(() => checklistItems.value.filter((item) => Boolean(item?.done)).length);

const extraNotesCount = computed(() => [
  props.weeklyReview?.reflections?.wins,
  props.weeklyReview?.reflections?.misses,
  props.weeklyReview?.reflections?.healthCheck,
].filter((value) => String(value || '').trim().length > 0).length);

const isFirstWeekOfMonth = computed(() => {
  const match = String(props.todayDate || '').match(/^\d{4}-\d{2}-(\d{2})$/);
  return Boolean(match && Number(match[1]) <= 7);
});

const reflectionField = (key) => computed({
  get: () => String(props.weeklyReview?.reflections?.[key] || ''),
  set: (value) => {
    if (!props.weeklyReview) return;
    if (!props.weeklyReview.reflections || typeof props.weeklyReview.reflections !== 'object') {
      props.weeklyReview.reflections = {};
    }
    props.weeklyReview.reflections[key] = String(value || '');
  },
});

const proudMomentNote = reflectionField('proudMoment');
const whatHelpedNote = reflectionField('whatHelped');
const energyBalanceNote = reflectionField('energyBalance');
const weekendOpenBlockNote = reflectionField('weekendOpenBlock');
const monthlyAlignmentNote = reflectionField('monthlyAlignment');
const monthlyBalanceNote = reflectionField('monthlyBalance');

const statusText = computed(() => {
  if (props.saveError && props.saveMessage) return props.saveMessage;
  if (props.saveDisabled) return props.saveMessage || 'Saving review…';
  if (props.hasUnsavedChanges) return 'Unsaved changes';
  if (props.saveMessage) return props.saveMessage;
  return 'Stays private to your account';
});

const focusNextWeekField = () => nextWeekField.value?.focus();
defineExpose({ focusNextWeekField });
</script>

<template>
  <section class="week-card week-notes-card" aria-labelledby="week-notes-title">
    <div class="week-card__head">
      <h2 id="week-notes-title">Private notes</h2>
      <p class="week-review__muted">Use what you noticed to plan next week.</p>
    </div>

    <div class="week-review__notes week-review__notes--primary">
      <label class="week-field week-field--next">
        <span class="week-field__label">
          <TrendingUp :size="15" aria-hidden="true" />
          <span>What will you try next week?</span>
        </span>
        <textarea
          ref="nextWeekField"
          v-model="weeklyReview.reflections.nextWeekFocus"
          rows="3"
          placeholder="One small adjustment to test on Monday..."
          :readonly="saveDisabled"
        ></textarea>
      </label>
    </div>

    <details class="week-checklist-disclosure week-notes-disclosure">
      <summary class="week-checklist-disclosure__trigger">
        <span class="week-checklist-disclosure__title">More reflection notes</span>
        <span class="week-checklist-disclosure__meta">
          <span
            class="week-checklist-disclosure__count mono-num"
            :class="{ 'is-complete': extraNotesCount === 3 }"
          >
            {{ extraNotesCount }}/3 noted
          </span>
          <ChevronDown :size="18" class="week-checklist-disclosure__chevron" aria-hidden="true" />
        </span>
      </summary>
      <div class="week-review__notes week-notes-disclosure__body">
        <label class="week-field week-field--wins">
          <span class="week-field__label">
            <Sparkles :size="15" aria-hidden="true" />
            <span>What went well?</span>
          </span>
          <textarea
            v-model="weeklyReview.reflections.wins"
            rows="3"
            placeholder="A win, streak, or routine that felt easy..."
            :readonly="saveDisabled"
          ></textarea>
        </label>
        <label class="week-field week-field--misses">
          <span class="week-field__label">
            <Compass :size="15" aria-hidden="true" />
            <span>What got in the way?</span>
          </span>
          <textarea
            v-model="weeklyReview.reflections.misses"
            rows="3"
            placeholder="Time, energy, or an unexpected schedule shift..."
            :readonly="saveDisabled"
          ></textarea>
        </label>
        <label class="week-field week-field--feel">
          <span class="week-field__label">
            <Heart :size="15" aria-hidden="true" />
            <span>How did the week feel?</span>
          </span>
          <textarea
            v-model="weeklyReview.reflections.healthCheck"
            rows="3"
            placeholder="Pace, sleep quality, stress, or focus..."
            :readonly="saveDisabled"
          ></textarea>
        </label>
        <label class="week-field">
          <span class="week-field__label"><span>One small win I want to remember</span></span>
          <textarea v-model="proudMomentNote" rows="2" placeholder="Optional private reflection..." :readonly="saveDisabled"></textarea>
        </label>
        <label class="week-field">
          <span class="week-field__label"><span>What made a habit easier this week?</span></span>
          <textarea v-model="whatHelpedNote" rows="2" placeholder="A cue, place, or smaller step that helped..." :readonly="saveDisabled"></textarea>
        </label>
        <label class="week-field">
          <span class="week-field__label"><span>What gave energy vs. drained it?</span></span>
          <textarea v-model="energyBalanceNote" rows="2" placeholder="Notice without judging..." :readonly="saveDisabled"></textarea>
        </label>
        <label class="week-field">
          <span class="week-field__label"><span>Optional unstructured hour this weekend</span></span>
          <input v-model="weekendOpenBlockNote" type="text" maxlength="120" placeholder="e.g. Saturday morning walk with no agenda" :readonly="saveDisabled" />
        </label>
      </div>
    </details>

    <details class="week-checklist-disclosure week-monthly-disclosure" :open="isFirstWeekOfMonth">
      <summary class="week-checklist-disclosure__trigger">
        <span class="week-checklist-disclosure__title">Monthly alignment &amp; balance check</span>
        <span class="week-checklist-disclosure__meta">
          <span class="week-checklist-disclosure__count">{{ isFirstWeekOfMonth ? 'First week' : 'Optional' }}</span>
          <ChevronDown :size="18" class="week-checklist-disclosure__chevron" aria-hidden="true" />
        </span>
      </summary>
      <div class="week-review__notes week-notes-disclosure__body">
        <label class="week-field">
          <span class="week-field__label"><span>Does this list still reflect what you chose?</span></span>
          <textarea v-model="monthlyAlignmentNote" rows="2" placeholder="Keep what fits, set down what doesn't..." :readonly="saveDisabled"></textarea>
        </label>
        <label class="week-field">
          <span class="week-field__label"><span>Is any habit taking energy from sleep, rest, or people you care about?</span></span>
          <textarea v-model="monthlyBalanceNote" rows="2" placeholder="Protect recovery and relationships first..." :readonly="saveDisabled"></textarea>
        </label>
      </div>
    </details>

    <details v-if="checklistItems.length" class="week-checklist-disclosure">
      <summary class="week-checklist-disclosure__trigger">
        <span class="week-checklist-disclosure__title">Reflection checklist</span>
        <span class="week-checklist-disclosure__meta">
          <span
            class="week-checklist-disclosure__count mono-num"
            :class="{ 'is-complete': checkedCount === checklistItems.length }"
          >
            {{ checkedCount }}/{{ checklistItems.length }} done
          </span>
          <ChevronDown :size="18" class="week-checklist-disclosure__chevron" aria-hidden="true" />
        </span>
      </summary>

      <ul class="week-checklist">
        <li v-for="(check, index) in checklistItems" :key="index" class="week-checklist__row">
          <label class="week-checklist__label">
            <span class="week-checklist__control">
              <input
                v-model="check.done"
                type="checkbox"
                class="week-checklist__checkbox"
                :disabled="saveDisabled"
              />
              <Check v-if="check.done" :size="13" class="week-checklist__tick" aria-hidden="true" />
            </span>
            <span class="week-checklist__text" :class="{ 'week-checklist__text--done': check.done }">
              {{ check.text }}
            </span>
          </label>
        </li>
      </ul>
    </details>

    <div class="week-card__footer">
      <p
        class="week-save-status"
        :class="{
          'week-save-status--error': saveError,
          'week-save-status--dirty': !saveError && hasUnsavedChanges,
          'week-save-status--saved': !saveError && !hasUnsavedChanges && Boolean(saveMessage),
        }"
        :role="saveError ? 'alert' : 'status'"
        aria-live="polite"
      >
        {{ statusText }}
      </p>
      <button
        type="button"
        class="week-review__button week-review__button--primary"
        :disabled="saveDisabled || !hasUnsavedChanges"
        @click="emit('save-review')"
      >
        {{ saveDisabled ? 'Saving…' : 'Save review' }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.week-notes-card {
  padding: clamp(1.15rem, 2.8vw, 1.5rem);
  border: 1px solid var(--hairline);
  border-radius: var(--radius-card);
  background: var(--surface-1);
}

.week-card__head {
  display: grid;
  gap: 0.3rem;
}

.week-notes-card h2 {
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
  color: var(--ink-2);
}

.week-review__notes {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1rem;
  margin-top: 1rem;
}

.week-review__notes--primary {
  grid-template-columns: minmax(0, 1fr);
}

.week-field {
  display: grid;
  gap: 6px;
  min-width: 0;
}

.week-field__label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--ink-1);
}

.week-field textarea,
.week-field input {
  box-sizing: border-box;
  width: 100%;
  border: 1px solid var(--hairline-strong);
  border-radius: var(--radius-row);
  padding: 10px 12px;
  background: var(--canvas);
  color: var(--ink-1);
  font: inherit;
  font-size: 0.9375rem;
  line-height: 1.5;
  resize: vertical;
  transition: border-color 0.14s ease;
}

.week-field input {
  min-height: 44px;
}

.week-field textarea::placeholder,
.week-field input::placeholder {
  color: var(--ink-3);
}

.week-field textarea:read-only,
.week-field input:read-only {
  opacity: 0.65;
  cursor: not-allowed;
}

.week-checklist-disclosure {
  margin-top: 1rem;
  border-top: 1px solid var(--hairline);
}

.week-notes-disclosure__body {
  padding-bottom: 0.5rem;
}

.week-checklist-disclosure__trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 44px;
  padding: 10px 0;
  color: var(--ink-1);
  font-size: 0.92rem;
  font-weight: 600;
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

.week-checklist-disclosure__count.is-complete {
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--accent-lime);
  color: var(--accent-ink);
  font-weight: 650;
}

.week-checklist-disclosure__chevron {
  transition: transform 0.18s ease;
}

.week-checklist-disclosure[open] .week-checklist-disclosure__chevron {
  transform: rotate(180deg);
}

.week-checklist {
  list-style: none;
  margin: 0;
  padding: 0;
}

.week-checklist__row + .week-checklist__row {
  border-top: 1px solid var(--hairline);
}

.week-checklist__label {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  padding: 6px 4px;
  cursor: pointer;
}

.week-checklist__control {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  flex-shrink: 0;
}

.week-checklist__checkbox {
  appearance: none;
  width: 20px;
  height: 20px;
  margin: 0;
  border: 1.5px solid var(--hairline-strong);
  border-radius: 6px;
  background: var(--canvas);
  cursor: pointer;
}

.week-checklist__checkbox:checked {
  background: var(--accent-lime);
  border-color: var(--accent-olive-border);
}

.week-checklist__tick {
  position: absolute;
  color: var(--accent-ink);
  pointer-events: none;
}

.week-checklist__text {
  font-size: 0.92rem;
  line-height: 1.45;
  color: var(--ink-1);
}

.week-checklist__text--done {
  color: var(--ink-3);
  text-decoration: line-through;
}

.week-card__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  margin-top: 1rem;
  padding-top: 1rem;
  border-top: 1px solid var(--hairline);
}

.week-save-status {
  margin: 0;
  font-size: 0.85rem;
  color: var(--ink-2);
}

.week-save-status--dirty {
  color: var(--ink-1);
  font-weight: 600;
}

.week-save-status--saved {
  color: var(--accent-olive);
  font-weight: 600;
}

.week-save-status--error {
  color: var(--danger);
  font-weight: 600;
}

.week-review__button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 18px;
  border: 1px solid var(--accent-olive-border);
  border-radius: 999px;
  background: var(--accent-lime);
  color: var(--accent-ink);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 650;
  cursor: pointer;
}

.week-review__button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.week-notes-card :is(button, textarea, input, summary):focus-visible {
  outline: 2px solid var(--ink-1);
  outline-offset: 2px;
}

@media (max-width: 640px) {
  .week-review__notes {
    grid-template-columns: minmax(0, 1fr);
  }

  .week-card__footer {
    flex-direction: column;
    align-items: stretch;
  }
}

@media (prefers-reduced-motion: reduce) {
  .week-field textarea,
  .week-field input,
  .week-checklist-disclosure__chevron {
    transition: none;
    transform: none;
  }
}
</style>
