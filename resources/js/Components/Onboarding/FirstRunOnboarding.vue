<script setup>
import { onMounted, ref } from 'vue';
import { ChevronDown } from 'lucide-vue-next';
import HabuiltLogo from '@/Components/Brand/HabuiltLogo.vue';
import { parseNaturalHabit } from '@/lib/naturalHabitParser';

const props = defineProps({
  saving: Boolean,
  saveError: { type: String, default: '' },
});

const emit = defineEmits(['complete', 'update-week-start']);
const heading = ref(null);
const habitName = ref('');
const naturalPhrase = ref('');
const timeSlot = ref('anytime');
const scheduleType = ref('daily');
const floorLabel = ref('');
const weekStart = ref('mon');
const naturalChips = ref([]);
const starterExamples = [
  'Drink a glass of water',
  'Walk for 10 minutes',
  'Read 5 pages',
];

const slotOptions = [
  { value: 'anytime', label: 'Anytime', start: '' },
  { value: 'morning', label: 'Morning', start: '07:30' },
  { value: 'work', label: 'Midday', start: '13:00' },
  { value: 'evening', label: 'Evening', start: '20:00' },
];

const scheduleOptions = [
  { value: 'daily', label: 'Every day' },
  { value: 'weekdays', label: 'Weekdays' },
  { value: 'weekends', label: 'Weekends' },
];

onMounted(() => heading.value?.focus());

function applyNaturalPhrase() {
  const raw = naturalPhrase.value.trim();
  if (!raw) return;
  const parsed = parseNaturalHabit(raw);
  if (!parsed?.draft) return;
  habitName.value = parsed.draft.name || raw;
  timeSlot.value = parsed.draft.timeSlot || 'anytime';
  if (['daily', 'weekdays', 'weekends'].includes(parsed.draft.scheduleType)) {
    scheduleType.value = parsed.draft.scheduleType;
  }
  if (parsed.draft.floorLabel) floorLabel.value = parsed.draft.floorLabel;
  naturalChips.value = Array.isArray(parsed.chips) ? parsed.chips : [];
}

function chooseWeekStart(next) {
  const val = next === 'sun' ? 'sun' : 'mon';
  weekStart.value = val;
  emit('update-week-start', val);
}

function saveHabit() {
  const name = habitName.value.trim();
  if (!name || props.saving) return;
  const id = globalThis.crypto?.randomUUID?.() ?? `first-${Date.now()}`;
  const slotMeta = slotOptions.find((opt) => opt.value === timeSlot.value) || slotOptions[0];
  const entry = {
    id,
    name,
    points: 1,
    timeSlot: slotMeta.value,
    scheduleType: scheduleType.value,
    ...(slotMeta.start ? { isTimed: true, startTime: slotMeta.start, time: slotMeta.start } : {}),
    ...(floorLabel.value.trim() ? { floorLabel: floorLabel.value.trim().slice(0, 80), floorPoints: 1 } : {}),
  };
  emit('complete', [entry]);
}
</script>

<template>
  <main class="onb" aria-labelledby="first-habit-heading">
    <form class="onb-card" @submit.prevent="saveHabit">
      <HabuiltLogo size="md" :with-text="true" />
      <div class="onb-intro">
        <h1 id="first-habit-heading" ref="heading" tabindex="-1">Start with one habit</h1>
        <p>Pick something small you’d like to do each day.</p>
      </div>

      <div class="onb-field">
        <label for="onboarding-habit-name">Habit name</label>
        <input
          id="onboarding-habit-name"
          v-model="habitName"
          type="text"
          maxlength="120"
          placeholder="Drink a glass of water"
          :disabled="saving"
          required
        />
      </div>

      <div class="onb-starters" role="group" aria-label="Starter habit examples">
        <span class="onb-starters__label">Quick examples</span>
        <div class="onb-starters__chips">
          <button
            v-for="example in starterExamples"
            :key="example"
            type="button"
            class="onb-starter-chip"
            :class="{ 'is-selected': habitName.trim() === example }"
            :aria-pressed="habitName.trim() === example"
            :disabled="saving"
            @click="habitName = example"
          >
            {{ example }}
          </button>
        </div>
      </div>

      <details class="onb-more">
        <summary class="onb-more__summary">
          <span>More options</span>
          <ChevronDown :size="18" class="onb-more__chevron" aria-hidden="true" />
        </summary>
        <div class="onb-more__body">
          <div class="onb-field">
            <label for="onboarding-natural-phrase">Describe it in a sentence (optional)</label>
            <div class="onb-phrase-row">
              <input
                id="onboarding-natural-phrase"
                v-model="naturalPhrase"
                type="text"
                maxlength="140"
                placeholder="Walk 10 min after lunch"
                :disabled="saving"
                @keydown.enter.prevent="applyNaturalPhrase"
              />
              <button type="button" class="onb-starter-chip" :disabled="saving || !naturalPhrase.trim()" @click="applyNaturalPhrase">
                Fill
              </button>
            </div>
            <div v-if="naturalChips.length" class="onb-starters__chips">
              <span v-for="chip in naturalChips" :key="chip.label" class="onb-meta-chip">{{ chip.label }}</span>
            </div>
          </div>

          <div class="onb-starters" role="group" aria-label="Preferred time of day">
            <span class="onb-starters__label">Time of day</span>
            <div class="onb-starters__chips">
              <button
                v-for="opt in slotOptions"
                :key="opt.value"
                type="button"
                class="onb-starter-chip"
                :class="{ 'is-selected': timeSlot === opt.value }"
                :aria-pressed="timeSlot === opt.value"
                :disabled="saving"
                @click="timeSlot = opt.value"
              >
                {{ opt.label }}
              </button>
            </div>
          </div>

          <div class="onb-starters" role="group" aria-label="Schedule">
            <span class="onb-starters__label">Schedule</span>
            <div class="onb-starters__chips">
              <button
                v-for="opt in scheduleOptions"
                :key="opt.value"
                type="button"
                class="onb-starter-chip"
                :class="{ 'is-selected': scheduleType === opt.value }"
                :aria-pressed="scheduleType === opt.value"
                :disabled="saving"
                @click="scheduleType = opt.value"
              >
                {{ opt.label }}
              </button>
            </div>
          </div>

          <div class="onb-field">
            <label for="onboarding-floor-label">Smallest version on busy days (optional)</label>
            <input
              id="onboarding-floor-label"
              v-model="floorLabel"
              type="text"
              maxlength="80"
              placeholder="e.g. 2-minute version"
              :disabled="saving"
            />
          </div>

          <div class="onb-starters" role="group" aria-label="Week starts on">
            <span class="onb-starters__label">Week starts on</span>
            <div class="onb-starters__chips">
              <button
                type="button"
                class="onb-starter-chip"
                :class="{ 'is-selected': weekStart === 'mon' }"
                :aria-pressed="weekStart === 'mon'"
                :disabled="saving"
                @click="chooseWeekStart('mon')"
              >
                Monday
              </button>
              <button
                type="button"
                class="onb-starter-chip"
                :class="{ 'is-selected': weekStart === 'sun' }"
                :aria-pressed="weekStart === 'sun'"
                :disabled="saving"
                @click="chooseWeekStart('sun')"
              >
                Sunday
              </button>
            </div>
          </div>
        </div>
      </details>

      <p v-if="habitName.trim()" class="onb-preview">
        Saves "{{ habitName.trim() }}" as 1 daily habit (+1 pt). Edit details anytime in Habits.
      </p>

      <p v-if="saveError" class="onb-error" role="alert">{{ saveError }}</p>

      <div class="onb-actions">
        <button type="submit" class="btn btn--primary-action" :disabled="saving || !habitName.trim()">
          {{ saving ? 'Saving…' : 'Save and open Today' }}
        </button>
        <button type="button" class="btn btn--secondary" :disabled="saving" @click="emit('complete', [])">
          Start with an empty list
        </button>
      </div>
    </form>
  </main>
</template>

<style scoped>
.onb {
  display: grid;
  min-block-size: 100dvh;
  place-items: center;
  padding: clamp(1rem, 4vw, 2rem);
  background: var(--page-bg);
  color: var(--text-primary);
}

.onb-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1.5rem;
  width: min(100%, 31rem);
  padding: clamp(1.25rem, 5vw, 2.25rem);
  border: 1px solid var(--surface-border);
  border-radius: 24px;
  background: var(--surface-card);
}

.onb-intro h1 {
  margin: 0;
  font-size: clamp(1.75rem, 4vw, 2.5rem);
  line-height: 1.12;
  letter-spacing: -0.035em;
}

.onb-intro p {
  margin: 0.6rem 0 0;
  color: var(--text-muted);
  line-height: 1.5;
}

.onb-field,
.onb-actions {
  display: grid;
  gap: 0.55rem;
  min-width: 0;
}

.onb-field label {
  font-weight: 650;
}

.onb-field input {
  width: 100%;
  min-height: 3rem;
  padding: 0.65rem 0.8rem;
  border: 1px solid var(--surface-border);
  border-radius: 12px;
  background: var(--surface-input, var(--page-bg));
  color: var(--text-primary);
  font: inherit;
}

.onb-starters {
  display: grid;
  gap: 0.5rem;
}

.onb-starters__label {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--text-muted);
}

.onb-starters__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.onb-starter-chip {
  min-height: 44px;
  padding: 0.45rem 0.85rem;
  border: 1px solid var(--surface-border);
  border-radius: 999px;
  background: var(--page-bg);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.88rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.onb-starter-chip:hover:not(:disabled),
.onb-starter-chip.is-selected {
  background: color-mix(in srgb, var(--accent) 48%, var(--surface-card));
  border-color: var(--semantic-success);
}

.onb-preview {
  margin: 0;
  font-size: 0.9rem;
  color: var(--text-muted);
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.onb-actions button {
  min-height: 44px;
  white-space: normal;
}

.onb-error {
  margin: 0;
  color: color-mix(in srgb, var(--danger) 85%, var(--text-primary));
}

.onb :is(input, button):focus-visible {
  outline: 2px solid var(--semantic-success);
  outline-offset: 3px;
}

@media (prefers-reduced-motion: reduce) {
  .onb-starter-chip,
  .onb-actions button {
    transition: none;
  }
}

.onb-more {
  border-top: 1px solid var(--surface-border);
  padding-top: 0.75rem;
}

.onb-more__summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  min-height: 44px;
  cursor: pointer;
  list-style: none;
  font-weight: 600;
  color: var(--text-primary);
}

.onb-more__summary::-webkit-details-marker {
  display: none;
}

.onb-more__chevron {
  flex-shrink: 0;
  color: var(--text-muted);
  transition: transform 0.18s ease;
}

.onb-more[open] .onb-more__chevron {
  transform: rotate(180deg);
}

@media (prefers-reduced-motion: reduce) {
  .onb-more__chevron {
    transition: none;
  }
}

.onb-more__body {
  display: grid;
  gap: 1rem;
  margin-top: 0.75rem;
}

.onb-phrase-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.5rem;
}

.onb-meta-chip {
  padding: 0.25rem 0.65rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--accent) 26%, var(--surface-card));
  font-size: 0.8rem;
  color: var(--text-primary);
}
</style>
