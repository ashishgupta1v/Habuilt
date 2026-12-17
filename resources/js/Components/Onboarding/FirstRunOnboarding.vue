<script setup>
import { onMounted, ref } from 'vue';
import HabuiltLogo from '@/Components/Brand/HabuiltLogo.vue';

const props = defineProps({
  saving: Boolean,
  saveError: { type: String, default: '' },
});

const emit = defineEmits(['complete']);
const heading = ref(null);
const habitName = ref('');
const starterExamples = [
  'Drink a glass of water',
  'Walk for 10 minutes',
  'Read 5 pages',
];

onMounted(() => heading.value?.focus());

function saveHabit() {
  const name = habitName.value.trim();
  if (!name || props.saving) return;
  const id = globalThis.crypto?.randomUUID?.() ?? `first-${Date.now()}`;
  emit('complete', [{ id, name, points: 1, timeSlot: 'anytime', scheduleType: 'daily' }]);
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
</style>
