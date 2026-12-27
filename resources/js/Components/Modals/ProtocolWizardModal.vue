<script setup>
import { computed, ref, useId, watch } from 'vue';
import {
  Activity,
  Briefcase,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Heart,
  Moon,
  Plus,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-vue-next';
import { PROTOCOL_ARCHETYPES } from '@/Composables/useDynamicProtocols';
import { useDialogFocus } from '@/Composables/useDialogFocus';
import { resolveCategoryAppearance } from '@/lib/categoryAppearance';

const props = defineProps({
  isOpen: { type: Boolean, default: false },
  currentProtocol: { type: Object, default: null },
  focusReturnTarget: { type: Object, default: null },
  isAshish: { type: Boolean, default: false },
  isJyoti: { type: Boolean, default: false },
});

const emit = defineEmits(['close', 'activate', 'toast']);

const titleId = useId();
const { dialog, initialFocus, keepTabInside } = useDialogFocus(
  () => props.isOpen,
  () => props.focusReturnTarget,
);

const STEP_LABELS = ['Starting list', 'Daily hours', 'Habit list', 'Review'];

const ARCHETYPE_OPTIONS = [
  {
    key: 'founder',
    badge: 'Focus',
    title: 'Focused work',
    description: 'Deep work blocks, calm mornings, steady hydration, and evening screen rest.',
    summaryKey: 'wake',
    icon: Briefcase,
    tone: 'work',
  },
  {
    key: 'longevity',
    badge: 'Well-being',
    title: 'Daily well-being',
    description: 'Gentle mobility, breathing, steady cardio, lighter meals, and evening quiet.',
    summaryKey: 'wake',
    icon: Activity,
    tone: 'fitness',
  },
  {
    key: 'postpartum',
    badge: 'Family',
    title: 'Family time',
    description: 'Protected morning rest, gentle recovery, daily hydration, and flexible family windows.',
    summaryKey: 'rest',
    icon: Heart,
    tone: 'family',
  },
  {
    key: 'athlete',
    badge: 'Training',
    title: 'Training & recovery',
    description: 'Structured workouts, aerobic recovery, whole-food fuel, and a steady sleep window.',
    summaryKey: 'wake',
    icon: ShieldCheck,
    tone: 'nutrition',
  },
  {
    key: 'blank',
    badge: 'Custom',
    title: 'Blank slate',
    description: 'Start clean. Set your own hours and build a small daily list from scratch.',
    summaryKey: 'custom',
    icon: Edit3,
    tone: 'rest',
  },
];

const ARCHETYPE_OPTION_BY_KEY = Object.fromEntries(
  ARCHETYPE_OPTIONS.map((option) => [option.key, option]),
);

const CATEGORY_OPTIONS = [
  { value: 'work', label: 'Focus & Work' },
  { value: 'fitness', label: 'Movement' },
  { value: 'nutrition', label: 'Food & Water' },
  { value: 'rest', label: 'Rest & Wind-down' },
  { value: 'family', label: 'Family' },
].map((item) => ({
  ...item,
  appearance: resolveCategoryAppearance(item.value, { label: item.label }),
}));

const SLOT_OPTIONS = [
  { value: 'morning', label: 'Morning', rangeLabel: 'Morning window' },
  { value: 'work', label: 'Midday', rangeLabel: 'Midday window' },
  { value: 'evening', label: 'Evening', rangeLabel: 'Evening window' },
];

const SLOT_LABELS = {
  morning: 'Morning',
  work: 'Midday',
  evening: 'Evening',
};

const SLOT_VAR_MAP = {
  morning: { accent: 'var(--phase-morning)', ink: 'var(--phase-morning-ink)' },
  work: { accent: 'var(--phase-midday)', ink: 'var(--phase-midday-ink)' },
  evening: { accent: 'var(--phase-evening)', ink: 'var(--phase-evening-ink)' },
};

const getHabitCategory = (categoryId) => resolveCategoryAppearance(categoryId);

const habitAppearanceStyle = (habit) => {
  const cat = getHabitCategory(habit?.category);
  const slotVars = SLOT_VAR_MAP[habit?.timeSlot] || {
    accent: 'var(--phase-anytime)',
    ink: 'var(--phase-anytime-ink)',
  };
  return {
    '--wiz-cat': cat.accentVar,
    '--wiz-cat-ink': cat.inkVar,
    '--wiz-slot': slotVars.accent,
    '--wiz-slot-ink': slotVars.ink,
  };
};

const currentStep = ref(1);
const selectedArchetypeKey = ref('founder');

const protocolName = ref('Focused work');
const protocolDescription = ref('');
const wakeTime = ref('05:30');
const workStart = ref('08:30');
const workEnd = ref('18:00');
const sleepTime = ref('22:30');
const habitsList = ref([]);

const isAddingCustomHabit = ref(false);
const newHabitName = ref('');
const newHabitPoints = ref(1);
const newHabitSlot = ref('morning');
const newHabitCategory = ref('work');

const syncFromArchetype = (key) => {
  const safeKey = PROTOCOL_ARCHETYPES[key] ? key : 'founder';
  const arch = PROTOCOL_ARCHETYPES[safeKey];
  const option = ARCHETYPE_OPTION_BY_KEY[safeKey];
  selectedArchetypeKey.value = safeKey;
  protocolName.value = option?.title || arch.name;
  protocolDescription.value = option?.description || arch.description || '';
  wakeTime.value = arch.wakeTime || '05:30';
  workStart.value = arch.workStart || '08:30';
  workEnd.value = arch.workEnd || '18:00';
  sleepTime.value = arch.sleepTime || '22:30';
  habitsList.value = (arch.habits || []).map((habit) => ({
    ...habit,
    enabled: true,
  }));
};

const formatCardMeta = (option) => {
  const arch = PROTOCOL_ARCHETYPES[option.key] || PROTOCOL_ARCHETYPES.founder;
  const count = (arch.habits || []).length;
  if (option.summaryKey === 'custom') {
    return `Custom hours · ${count} starter habits`;
  }
  if (option.summaryKey === 'rest') {
    return `${arch.wakeTime} rest start · ${count} habits`;
  }
  return `${arch.wakeTime} wake · ${count} habits`;
};

watch(() => props.isOpen, (open) => {
  if (!open) return;
  currentStep.value = 1;
  isAddingCustomHabit.value = false;
  if (props.currentProtocol?.key && PROTOCOL_ARCHETYPES[props.currentProtocol.key]) {
    syncFromArchetype(props.currentProtocol.key);
  } else {
    syncFromArchetype('founder');
  }
}, { immediate: true });

watch(currentStep, (step) => {
  if (step !== 3) {
    isAddingCustomHabit.value = false;
  }
});

const handleArchetypeSelect = (key) => {
  syncFromArchetype(key);
  currentStep.value = 2;
};

const calculatedMorningSlot = computed(() => `${wakeTime.value} to ${workStart.value}`);
const calculatedWorkSlot = computed(() => `${workStart.value} to ${workEnd.value}`);
const calculatedEveningSlot = computed(() => `${workEnd.value} to ${sleepTime.value}`);

const windowPreviewRows = computed(() => [
  { id: 'morning', label: 'Morning window', range: calculatedMorningSlot.value },
  { id: 'work', label: 'Midday window', range: calculatedWorkSlot.value },
  { id: 'evening', label: 'Evening window', range: calculatedEveningSlot.value },
]);

const enabledHabits = computed(() => habitsList.value.filter((habit) => habit.enabled));
const totalPointsPerDay = computed(() =>
  enabledHabits.value.reduce((total, habit) => total + (Number(habit.points) || 1), 0),
);

const toggleHabitEnabled = (index) => {
  habitsList.value[index].enabled = !habitsList.value[index].enabled;
};

const removeHabit = (index) => {
  habitsList.value.splice(index, 1);
};

const handleAddCustomHabit = () => {
  const trimmedName = newHabitName.value.trim();
  if (!trimmedName) return;
  habitsList.value.push({
    id: `custom-h-${Date.now()}`,
    name: trimmedName,
    points: Math.min(5, Math.max(1, Number(newHabitPoints.value) || 1)),
    timeSlot: newHabitSlot.value,
    category: newHabitCategory.value,
    hint: 'Added in your routine builder',
    enabled: true,
  });
  newHabitName.value = '';
  newHabitPoints.value = 1;
  isAddingCustomHabit.value = false;
  emit('toast', 'Added habit to this list.');
};

const handleActivateProtocol = () => {
  if (enabledHabits.value.length === 0) return;
  const trimmedName = protocolName.value.trim() || 'Daily routine';
  emit('activate', {
    id: `proto-${Date.now()}`,
    key: selectedArchetypeKey.value,
    name: trimmedName,
    description: protocolDescription.value,
    wakeTime: wakeTime.value,
    workStart: workStart.value,
    workEnd: workEnd.value,
    sleepTime: sleepTime.value,
    habits: enabledHabits.value,
  });
  emit('close');
};
</script>

<template>
  <div v-if="isOpen" class="modal-overlay calm-wizard-overlay" @click.self="emit('close')">
    <div
      ref="dialog"
      class="modal-card calm-wizard"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="titleId"
      @keydown.stop
      @keydown.tab="keepTabInside"
      @keydown.escape.prevent="emit('close')"
    >
      <header class="calm-wizard__head">
        <div class="calm-wizard__head-row">
          <div class="calm-wizard__brand">
            <div class="calm-wizard__mark" aria-hidden="true">
              <Sparkles class="icon-sm" />
            </div>
            <div>
              <span class="calm-wizard__eyebrow">Step {{ currentStep }} of 4 · {{ STEP_LABELS[currentStep - 1] }}</span>
              <h2 :id="titleId" class="calm-wizard__title">Build your daily routine</h2>
            </div>
          </div>

          <button
            ref="initialFocus"
            type="button"
            class="modal-close-btn calm-wizard__close"
            aria-label="Close routine builder"
            @click="emit('close')"
          >
            <X class="icon-sm" aria-hidden="true" />
          </button>
        </div>

        <div class="calm-wizard__progress" role="group" aria-label="Routine setup steps">
          <button
            v-for="step in 4"
            :key="step"
            type="button"
            class="calm-wizard__progress-seg"
            :class="{
              'is-done': step < currentStep,
              'is-current': step === currentStep,
            }"
            :disabled="step > currentStep"
            :aria-current="step === currentStep ? 'step' : undefined"
            @click="currentStep = step"
          >
            <span class="calm-wizard__step-num mono-num">{{ step }}</span>
            <span class="calm-wizard__step-label">{{ STEP_LABELS[step - 1] }}</span>
          </button>
        </div>
      </header>

      <div class="calm-wizard__body">
        <section v-if="currentStep === 1" class="calm-wizard__section" aria-label="Choose a starting routine">
          <p class="calm-wizard__lead">
            Pick a starting structure that fits your day. You can change hours or edit any habit in the next steps.
          </p>

          <div class="calm-wizard__archetypes">
            <button
              v-for="option in ARCHETYPE_OPTIONS"
              :key="option.key"
              type="button"
              :id="`wizard-archetype-${option.key}`"
              class="calm-wizard__arch-option"
              :class="[
                `calm-wizard__arch-option--${option.tone}`,
                { 'is-selected': selectedArchetypeKey === option.key },
              ]"
              :aria-pressed="selectedArchetypeKey === option.key ? 'true' : 'false'"
              @click="handleArchetypeSelect(option.key)"
            >
              <div class="calm-wizard__arch-top">
                <span class="calm-wizard__arch-icon" aria-hidden="true">
                  <component :is="option.icon" class="icon-sm" />
                </span>
                <span class="calm-wizard__arch-badge">{{ option.badge }}</span>
              </div>

              <h3 class="calm-wizard__arch-title">{{ option.title }}</h3>
              <p class="calm-wizard__arch-desc">{{ option.description }}</p>

              <div class="calm-wizard__arch-foot">
                <span class="calm-wizard__arch-meta">
                  <Clock class="icon-xs" aria-hidden="true" />
                  <span>{{ formatCardMeta(option) }}</span>
                </span>
                <span class="calm-wizard__arch-action">
                  <span>{{ selectedArchetypeKey === option.key ? 'Selected' : 'Choose' }}</span>
                  <ChevronRight class="icon-xs" aria-hidden="true" />
                </span>
              </div>
            </button>
          </div>
        </section>

        <section v-else-if="currentStep === 2" class="calm-wizard__section" aria-label="Set daily hours">
          <div class="calm-wizard__step-intro">
            <h3 class="calm-wizard__heading">Set your daily windows</h3>
            <p class="calm-wizard__sub">Name this list and set the times your morning, work, and evening blocks shift.</p>
          </div>

          <div class="calm-wizard__panel">
            <label for="wizard-protocol-name" class="calm-wizard__label">Routine name</label>
            <input
              id="wizard-protocol-name"
              v-model="protocolName"
              type="text"
              class="calm-wizard__input"
              placeholder="e.g. Focused weekday"
            />
          </div>

          <div class="calm-wizard__time-grid">
            <div class="calm-wizard__panel calm-wizard__panel--morning">
              <label for="wizard-wake-time" class="calm-wizard__label calm-wizard__label--row">
                <span class="calm-wizard__time-badge" aria-hidden="true"><Sun class="icon-xs" /></span>
                <span>Wake time</span>
              </label>
              <input id="wizard-wake-time" v-model="wakeTime" type="time" class="calm-wizard__input" />
              <p class="calm-wizard__hint">Starts your morning window.</p>
            </div>

            <div class="calm-wizard__panel calm-wizard__panel--midday">
              <label for="wizard-work-start" class="calm-wizard__label calm-wizard__label--row">
                <span class="calm-wizard__time-badge" aria-hidden="true"><Briefcase class="icon-xs" /></span>
                <span>Work start</span>
              </label>
              <input id="wizard-work-start" v-model="workStart" type="time" class="calm-wizard__input" />
              <p class="calm-wizard__hint">Starts your midday window.</p>
            </div>

            <div class="calm-wizard__panel calm-wizard__panel--evening">
              <label for="wizard-work-end" class="calm-wizard__label calm-wizard__label--row">
                <span class="calm-wizard__time-badge" aria-hidden="true"><Sliders class="icon-xs" /></span>
                <span>Work end</span>
              </label>
              <input id="wizard-work-end" v-model="workEnd" type="time" class="calm-wizard__input" />
              <p class="calm-wizard__hint">Starts your evening wind-down.</p>
            </div>

            <div class="calm-wizard__panel calm-wizard__panel--rest">
              <label for="wizard-sleep-time" class="calm-wizard__label calm-wizard__label--row">
                <span class="calm-wizard__time-badge" aria-hidden="true"><Moon class="icon-xs" /></span>
                <span>Bedtime</span>
              </label>
              <input id="wizard-sleep-time" v-model="sleepTime" type="time" class="calm-wizard__input" />
              <p class="calm-wizard__hint">Target end of your evening block.</p>
            </div>
          </div>

          <div class="calm-wizard__inset">
            <span class="calm-wizard__inset-title">Window schedule preview</span>
            <div class="calm-wizard__window-pills">
              <div
                v-for="slot in windowPreviewRows"
                :key="slot.id"
                class="calm-wizard__window-pill"
                :class="`calm-wizard__window-pill--${slot.id}`"
              >
                <span class="calm-wizard__window-name">{{ slot.label }}</span>
                <strong class="calm-wizard__window-range mono-num">{{ slot.range }}</strong>
              </div>
            </div>
          </div>
        </section>

        <section v-else-if="currentStep === 3" class="calm-wizard__section" aria-label="Customize habit list">
          <div class="calm-wizard__habits-head">
            <div>
              <h3 class="calm-wizard__heading">Choose which habits to keep</h3>
              <p class="calm-wizard__sub">
                {{ enabledHabits.length }} enabled · <span class="mono-num">{{ totalPointsPerDay }}</span> daily pts
              </p>
            </div>

            <button
              type="button"
              class="btn btn--secondary btn--sm"
              @click="isAddingCustomHabit = !isAddingCustomHabit"
            >
              <Plus class="icon-xs" aria-hidden="true" />
              <span>{{ isAddingCustomHabit ? 'Hide form' : 'Add habit' }}</span>
            </button>
          </div>

          <div v-if="isAddingCustomHabit" class="calm-wizard__panel calm-wizard__add-box">
            <div class="calm-wizard__add-grid">
              <div class="calm-wizard__add-field calm-wizard__add-field--wide">
                <label for="wizard-new-habit-name" class="calm-wizard__label">Habit name</label>
                <input
                  id="wizard-new-habit-name"
                  v-model="newHabitName"
                  type="text"
                  class="calm-wizard__input"
                  placeholder="e.g. 20 min afternoon walk"
                  @keydown.enter.prevent="handleAddCustomHabit"
                />
              </div>

              <div class="calm-wizard__add-field">
                <label for="wizard-new-habit-points" class="calm-wizard__label">Points (1 to 5)</label>
                <input
                  id="wizard-new-habit-points"
                  v-model.number="newHabitPoints"
                  type="number"
                  min="1"
                  max="5"
                  class="calm-wizard__input"
                />
              </div>

              <div class="calm-wizard__add-field">
                <label for="wizard-new-habit-slot" class="calm-wizard__label">Time window</label>
                <select id="wizard-new-habit-slot" v-model="newHabitSlot" class="calm-wizard__input">
                  <option v-for="slot in SLOT_OPTIONS" :key="slot.value" :value="slot.value">{{ slot.rangeLabel }}</option>
                </select>
              </div>
            </div>

            <div class="calm-wizard__add-field">
              <span id="wizard-new-habit-cat-label" class="calm-wizard__label">Category</span>
              <div class="calm-wizard__cat-picker" role="group" aria-labelledby="wizard-new-habit-cat-label">
                <button
                  v-for="cat in CATEGORY_OPTIONS"
                  :key="'chip-' + cat.value"
                  type="button"
                  class="calm-wizard__cat-chip"
                  :class="{ 'is-selected': newHabitCategory === cat.value }"
                  :style="{ '--wiz-cat': cat.appearance.accentVar, '--wiz-cat-ink': cat.appearance.inkVar }"
                  :aria-pressed="newHabitCategory === cat.value ? 'true' : 'false'"
                  @click="newHabitCategory = cat.value"
                >
                  <span class="calm-wizard__cat-dot" aria-hidden="true"></span>
                  <span>{{ cat.label }}</span>
                </button>
              </div>
            </div>

            <div class="calm-wizard__add-actions">
              <button type="button" class="btn btn--secondary btn--sm" @click="isAddingCustomHabit = false">
                Cancel
              </button>
              <button
                type="button"
                class="btn btn--primary-action btn--sm"
                :disabled="!newHabitName.trim()"
                @click="handleAddCustomHabit"
              >
                Add to list
              </button>
            </div>
          </div>

          <div v-if="habitsList.length === 0" class="calm-wizard__empty">
            No habits in this draft yet. Add one above or go back to pick a different starting list.
          </div>

          <div v-else class="calm-wizard__habit-list">
            <div
              v-for="(habit, idx) in habitsList"
              :key="habit.id"
              class="calm-wizard__habit-row"
              :class="{ 'is-disabled': !habit.enabled }"
              :style="habitAppearanceStyle(habit)"
            >
              <button
                type="button"
                class="calm-wizard__habit-toggle"
                :class="{ 'is-on': habit.enabled }"
                :aria-pressed="habit.enabled ? 'true' : 'false'"
                :aria-label="`${habit.enabled ? 'Disable' : 'Enable'} ${habit.name}`"
                @click="toggleHabitEnabled(idx)"
              >
                <span class="calm-wizard__check-box" aria-hidden="true">
                  <Check v-if="habit.enabled" class="icon-xs" />
                </span>
                <span class="calm-wizard__habit-info">
                  <span class="calm-wizard__habit-name">{{ habit.name }}</span>
                  <span class="calm-wizard__habit-meta">
                    <span class="calm-wizard__pill calm-wizard__pill--cat">
                      <span class="calm-wizard__cat-dot" aria-hidden="true"></span>
                      <span>{{ getHabitCategory(habit.category).label }}</span>
                    </span>
                    <span class="calm-wizard__pill calm-wizard__pill--slot">{{ SLOT_LABELS[habit.timeSlot] || habit.timeSlot }}</span>
                    <span class="calm-wizard__pill calm-wizard__pill--pts mono-num">+{{ habit.points }} pt</span>
                  </span>
                </span>
              </button>

              <button
                type="button"
                class="calm-wizard__habit-remove"
                :aria-label="`Remove ${habit.name}`"
                title="Remove habit"
                @click="removeHabit(idx)"
              >
                <Trash2 class="icon-xs" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>

        <section v-else class="calm-wizard__section calm-wizard__summary-wrap" aria-label="Review your routine">
          <div class="calm-wizard__summary">
            <div class="calm-wizard__summary-mark" aria-hidden="true">
              <Check class="icon-md" />
            </div>

            <h3 class="calm-wizard__heading">{{ protocolName.trim() || 'Daily routine' }}</h3>
            <p class="calm-wizard__sub">{{ protocolDescription }}</p>

            <div class="calm-wizard__stats">
              <div class="calm-wizard__stat calm-wizard__stat--kept">
                <span class="calm-wizard__stat-label">Habits kept</span>
                <strong class="calm-wizard__stat-val mono-num">{{ enabledHabits.length }}</strong>
              </div>
              <div class="calm-wizard__stat calm-wizard__stat--pts">
                <span class="calm-wizard__stat-label">Daily points</span>
                <strong class="calm-wizard__stat-val mono-num">{{ totalPointsPerDay }} pts</strong>
              </div>
              <div class="calm-wizard__stat calm-wizard__stat--hours">
                <span class="calm-wizard__stat-label">Hours</span>
                <strong class="calm-wizard__stat-val mono-num">{{ wakeTime }} to {{ sleepTime }}</strong>
              </div>
            </div>

            <p v-if="enabledHabits.length === 0" class="calm-wizard__warning" role="status">
              Enable or add at least one habit before saving this list.
            </p>
            <p v-else class="calm-wizard__footnote">
              Your check-ins and streaks stay untouched when switching routines.
            </p>
          </div>
        </section>
      </div>

      <footer class="calm-wizard__foot">
        <button
          v-if="currentStep > 1"
          id="wizard-step-back"
          type="button"
          class="btn btn--secondary"
          @click="currentStep--"
        >
          <ChevronLeft class="icon-xs" aria-hidden="true" />
          <span>Back</span>
        </button>
        <button v-else type="button" class="btn btn--secondary" @click="emit('close')">
          Cancel
        </button>

        <button
          v-if="currentStep < 4"
          id="wizard-step-next"
          type="button"
          class="btn btn--primary-action"
          @click="currentStep++"
        >
          <span>Next</span>
          <ChevronRight class="icon-xs" aria-hidden="true" />
        </button>

        <button
          v-else
          id="wizard-activate-btn"
          type="button"
          class="btn btn--primary-action"
          :disabled="enabledHabits.length === 0"
          @click="handleActivateProtocol"
        >
          <Check class="icon-xs" aria-hidden="true" />
          <span>Use this routine</span>
        </button>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.calm-wizard-overlay {
  --wiz-bg: var(--page-bg);
  --wiz-surface: color-mix(in srgb, var(--surface-card) 94%, var(--page-bg));
  --wiz-border: var(--surface-border);
  --wiz-border-strong: color-mix(in srgb, var(--text-primary) 24%, var(--surface-border));
  --wiz-ink: var(--text-primary);
  --wiz-muted: var(--text-secondary);
  --wiz-accent: var(--accent);
  --wiz-success: var(--semantic-success);
  --wiz-danger: var(--danger);
  --wiz-danger-bg: var(--danger-light);
  --wiz-danger-ink: color-mix(in srgb, var(--danger) 85%, var(--text-primary));
  --wiz-tone: var(--cat-work);
  --wiz-tone-ink: var(--cat-work-ink);
  --wiz-window-accent: var(--phase-morning);
  --wiz-window-ink: var(--phase-morning-ink);
  padding: max(12px, env(safe-area-inset-top)) 12px max(12px, env(safe-area-inset-bottom));
}

.calm-wizard {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 680px;
  max-height: min(88vh, 760px);
  padding: 0;
  overflow: hidden;
  background: var(--wiz-bg);
  color: var(--wiz-ink);
  border: 1.5px solid var(--wiz-border-strong);
  border-radius: 24px;
  box-shadow: none;
}

.calm-wizard__head {
  flex: 0 0 auto;
  background: var(--wiz-surface);
  border-bottom: 1px solid var(--wiz-border);
  padding: 16px 20px;
}

.calm-wizard__head-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.calm-wizard__brand {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.calm-wizard__mark {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: linear-gradient(135deg, var(--wiz-accent), color-mix(in srgb, var(--cat-fitness) 22%, var(--wiz-accent)));
  border: 1px solid color-mix(in srgb, var(--wiz-ink) 16%, transparent);
  color: var(--wiz-ink);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.calm-wizard__eyebrow {
  display: block;
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--wiz-muted);
  letter-spacing: 0.01em;
}

.calm-wizard__title {
  margin: 4px 0 0;
  font-family: var(--font-display);
  font-size: 1.15rem;
  font-weight: 700;
  line-height: 1.2;
  color: var(--wiz-ink);
  text-wrap: balance;
}

.calm-wizard__close {
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: 12px;
  transition: background-color 0.15s ease, transform 0.12s var(--spring-smooth);
}

.calm-wizard__close:active:not(:disabled) {
  transform: scale(0.96);
}

.calm-wizard__progress {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin-top: 12px;
}

.calm-wizard__progress-seg {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 4px 8px;
  border-radius: 12px;
  border: 1px solid var(--wiz-border);
  background: var(--wiz-bg);
  color: var(--wiz-muted);
  font: inherit;
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.18s ease, border-color 0.18s ease, color 0.18s ease, transform 0.15s var(--spring-smooth);
}

.calm-wizard__progress-seg:disabled {
  background: var(--wiz-bg);
  border-color: var(--wiz-border);
  color: var(--wiz-muted);
  opacity: 0.65;
  cursor: not-allowed;
}

.calm-wizard__progress-seg.is-done {
  background: color-mix(in srgb, var(--wiz-success) 12%, var(--wiz-surface));
  border-color: color-mix(in srgb, var(--wiz-success) 32%, var(--wiz-border));
  color: var(--wiz-success);
}

.calm-wizard__progress-seg.is-current {
  background: var(--wiz-accent);
  border-color: color-mix(in srgb, var(--wiz-ink) 28%, var(--wiz-accent));
  color: var(--wiz-ink);
  font-weight: 700;
}

.calm-wizard__progress-seg:active:not(:disabled) {
  transform: scale(0.98);
}

.calm-wizard__step-num {
  width: 20px;
  height: 20px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--wiz-surface) 80%, transparent);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.7rem;
  font-weight: 750;
  flex-shrink: 0;
}

.calm-wizard__step-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.calm-wizard__body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 20px;
}

.calm-wizard__section {
  display: grid;
  gap: 16px;
  min-width: 0;
}

.calm-wizard__lead,
.calm-wizard__sub {
  margin: 0;
  font-size: 0.88rem;
  line-height: 1.45;
  color: var(--wiz-muted);
}

.calm-wizard__heading {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--wiz-ink);
  text-wrap: balance;
}

.calm-wizard__step-intro {
  display: grid;
  gap: 4px;
}

.calm-wizard__archetypes {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.calm-wizard__arch-option {
  appearance: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  min-height: 44px;
  padding: 16px;
  border: 1.5px solid color-mix(in srgb, var(--wiz-tone) 26%, var(--wiz-border));
  border-radius: 16px;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--wiz-tone) 8%, var(--wiz-surface)) 0%,
    var(--wiz-surface) 58%
  );
  color: var(--wiz-ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.16s ease, background 0.16s ease, transform 0.18s var(--spring-smooth);
}

.calm-wizard__arch-option--work {
  --wiz-tone: var(--cat-work);
  --wiz-tone-ink: var(--cat-work-ink);
}

.calm-wizard__arch-option--fitness {
  --wiz-tone: var(--cat-fitness);
  --wiz-tone-ink: var(--cat-fitness-ink);
}

.calm-wizard__arch-option--family {
  --wiz-tone: var(--cat-family);
  --wiz-tone-ink: var(--cat-family-ink);
}

.calm-wizard__arch-option--nutrition {
  --wiz-tone: var(--cat-nutrition);
  --wiz-tone-ink: var(--cat-nutrition-ink);
}

.calm-wizard__arch-option--rest {
  --wiz-tone: var(--cat-rest);
  --wiz-tone-ink: var(--cat-rest-ink);
}

.calm-wizard__arch-option:hover {
  border-color: color-mix(in srgb, var(--wiz-tone) 68%, var(--wiz-ink));
  transform: translateY(-1px);
}

.calm-wizard__arch-option:active {
  transform: scale(0.98);
}

.calm-wizard__arch-option.is-selected {
  border-color: var(--wiz-ink);
  background: color-mix(in srgb, var(--wiz-tone) 12%, color-mix(in srgb, var(--wiz-accent) 42%, var(--wiz-surface)));
  box-shadow: 0 0 0 1px var(--wiz-ink);
}

.calm-wizard__arch-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.calm-wizard__arch-icon {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--wiz-tone) 16%, var(--wiz-surface));
  border: 1px solid color-mix(in srgb, var(--wiz-tone) 34%, transparent);
  color: var(--wiz-tone-ink);
  flex-shrink: 0;
}

.calm-wizard__arch-badge {
  padding: 4px 12px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--wiz-tone) 14%, var(--wiz-surface));
  border: 1px solid color-mix(in srgb, var(--wiz-tone) 30%, var(--wiz-border));
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--wiz-tone-ink);
}

.calm-wizard__arch-title {
  margin: 0;
  font-size: 0.96rem;
  font-weight: 700;
  line-height: 1.25;
  color: var(--wiz-ink);
  text-wrap: balance;
}

.calm-wizard__arch-desc {
  margin: 0;
  flex: 1 1 auto;
  font-size: 0.82rem;
  line-height: 1.4;
  color: var(--wiz-muted);
}

.calm-wizard__arch-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 12px;
  border-top: 1px solid color-mix(in srgb, var(--wiz-tone) 16%, var(--wiz-border));
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--wiz-muted);
}

.calm-wizard__arch-meta,
.calm-wizard__arch-action {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.calm-wizard__arch-action {
  font-weight: 700;
  color: var(--wiz-tone-ink);
}

.calm-wizard__panel {
  display: grid;
  gap: 8px;
  min-width: 0;
  padding: 16px;
  border: 1px solid var(--wiz-border);
  border-radius: 16px;
  background: var(--wiz-surface);
}

.calm-wizard__panel--morning {
  --wiz-tone: var(--phase-morning);
  --wiz-tone-ink: var(--phase-morning-ink);
  border-color: color-mix(in srgb, var(--wiz-tone) 32%, var(--wiz-border));
}

.calm-wizard__panel--midday {
  --wiz-tone: var(--phase-midday);
  --wiz-tone-ink: var(--phase-midday-ink);
  border-color: color-mix(in srgb, var(--wiz-tone) 32%, var(--wiz-border));
}

.calm-wizard__panel--evening {
  --wiz-tone: var(--phase-evening);
  --wiz-tone-ink: var(--phase-evening-ink);
  border-color: color-mix(in srgb, var(--wiz-tone) 32%, var(--wiz-border));
}

.calm-wizard__panel--rest {
  --wiz-tone: var(--cat-rest);
  --wiz-tone-ink: var(--cat-rest-ink);
  border-color: color-mix(in srgb, var(--wiz-tone) 32%, var(--wiz-border));
}

.calm-wizard__time-grid,
.calm-wizard__add-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.calm-wizard__add-field {
  display: grid;
  gap: 8px;
  min-width: 0;
}

.calm-wizard__add-field--wide {
  grid-column: 1 / -1;
}

.calm-wizard__label {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--wiz-muted);
}

.calm-wizard__label--row {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--wiz-ink);
}

.calm-wizard__time-badge {
  width: 24px;
  height: 24px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--wiz-tone) 18%, var(--wiz-surface));
  color: var(--wiz-tone-ink);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.calm-wizard__input {
  width: 100%;
  min-height: 44px;
  box-sizing: border-box;
  padding: 12px;
  border: 1px solid var(--surface-line);
  border-radius: 10px;
  background: var(--wiz-bg);
  color: var(--wiz-ink);
  font: inherit;
  font-size: 16px;
}

.calm-wizard__input:focus {
  outline: none;
  border-color: var(--wiz-ink);
  background: var(--wiz-surface);
}

.calm-wizard__hint {
  margin: 0;
  font-size: 0.74rem;
  color: var(--wiz-muted);
}

.calm-wizard__inset {
  display: grid;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--wiz-border);
  border-radius: 16px;
  background: var(--wiz-surface);
}

.calm-wizard__inset-title {
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--wiz-muted);
}

.calm-wizard__window-pills {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.calm-wizard__window-pill {
  display: grid;
  gap: 4px;
  padding: 12px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--wiz-window-accent) 12%, var(--wiz-bg));
  border: 1px solid color-mix(in srgb, var(--wiz-window-accent) 28%, var(--wiz-border));
}

.calm-wizard__window-pill--morning {
  --wiz-window-accent: var(--phase-morning);
  --wiz-window-ink: var(--phase-morning-ink);
}

.calm-wizard__window-pill--work {
  --wiz-window-accent: var(--phase-midday);
  --wiz-window-ink: var(--phase-midday-ink);
}

.calm-wizard__window-pill--evening {
  --wiz-window-accent: var(--phase-evening);
  --wiz-window-ink: var(--phase-evening-ink);
}

.calm-wizard__window-name {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--wiz-window-ink);
}

.calm-wizard__window-range {
  font-size: 0.86rem;
  color: var(--wiz-ink);
}

.calm-wizard__habits-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.calm-wizard__add-box {
  gap: 12px;
}

.calm-wizard__cat-picker {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.calm-wizard__cat-chip {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 8px 12px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--wiz-cat) 28%, var(--wiz-border));
  background: color-mix(in srgb, var(--wiz-cat) 8%, var(--wiz-bg));
  color: var(--wiz-muted);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease, transform 0.15s var(--spring-smooth);
}

.calm-wizard__cat-chip.is-selected {
  border-color: var(--wiz-cat);
  background: color-mix(in srgb, var(--wiz-cat) 18%, var(--wiz-surface));
  color: var(--wiz-cat-ink);
  font-weight: 700;
}

.calm-wizard__cat-chip:active {
  transform: scale(0.97);
}

.calm-wizard__cat-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: var(--wiz-cat);
  flex-shrink: 0;
}

.calm-wizard__add-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

.calm-wizard__habit-list {
  display: grid;
  gap: 8px;
}

.calm-wizard__habit-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border: 1px solid color-mix(in srgb, var(--wiz-cat) 24%, var(--wiz-border));
  border-radius: 14px;
  background: color-mix(in srgb, var(--wiz-cat) 5%, var(--wiz-surface));
  transition: opacity 0.15s ease, border-color 0.15s ease, background-color 0.15s ease;
}

.calm-wizard__habit-row.is-disabled {
  opacity: 0.58;
  background: var(--wiz-surface);
  border-color: var(--wiz-border);
}

.calm-wizard__habit-toggle {
  appearance: none;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 44px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 4px;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.calm-wizard__check-box {
  width: 24px;
  height: 24px;
  border-radius: 8px;
  border: 1.5px solid var(--surface-line);
  background: var(--wiz-surface);
  color: var(--wiz-ink);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.18s var(--spring-smooth);
}

.calm-wizard__habit-toggle.is-on .calm-wizard__check-box {
  border-color: var(--wiz-ink);
  background: var(--wiz-accent);
  transform: scale(1.04);
}

.calm-wizard__habit-info {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.calm-wizard__habit-name {
  font-size: 0.88rem;
  font-weight: 600;
  color: var(--wiz-ink);
  overflow-wrap: break-word;
}

.calm-wizard__habit-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.calm-wizard__pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border-radius: 999px;
  background: var(--wiz-bg);
  border: 1px solid var(--wiz-border);
  font-size: 0.72rem;
  font-weight: 650;
  color: var(--wiz-muted);
}

.calm-wizard__pill--cat {
  background: color-mix(in srgb, var(--wiz-cat) 14%, var(--wiz-surface));
  border-color: color-mix(in srgb, var(--wiz-cat) 28%, var(--wiz-border));
  color: var(--wiz-cat-ink);
}

.calm-wizard__pill--slot {
  background: color-mix(in srgb, var(--wiz-slot) 14%, var(--wiz-surface));
  border-color: color-mix(in srgb, var(--wiz-slot) 28%, var(--wiz-border));
  color: var(--wiz-slot-ink);
}

.calm-wizard__pill--pts {
  background: color-mix(in srgb, var(--reward-warm) 18%, var(--wiz-surface));
  border-color: color-mix(in srgb, var(--reward-warm) 36%, var(--wiz-border));
  color: var(--reward-warm-ink);
}

.calm-wizard__habit-remove {
  appearance: none;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border: 1px solid transparent;
  border-radius: 10px;
  background: transparent;
  color: var(--wiz-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: color 0.15s ease, background-color 0.15s ease, transform 0.12s var(--spring-smooth);
}

.calm-wizard__habit-remove:hover {
  background: var(--wiz-danger-bg);
  color: var(--wiz-danger-ink);
}

.calm-wizard__habit-remove:active {
  transform: scale(0.95);
}

.calm-wizard__empty {
  padding: 20px;
  border: 1px dashed var(--surface-line);
  border-radius: 16px;
  background: var(--wiz-surface);
  text-align: center;
  font-size: 0.86rem;
  color: var(--wiz-muted);
}

.calm-wizard__summary-wrap {
  padding: 4px 0;
}

.calm-wizard__summary {
  display: grid;
  justify-items: center;
  gap: 12px;
  padding: 24px 20px;
  border: 1px solid color-mix(in srgb, var(--wiz-success) 24%, var(--wiz-border));
  border-radius: 18px;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--wiz-accent) 18%, var(--wiz-surface)) 0%,
    var(--wiz-surface) 48%
  );
  text-align: center;
}

.calm-wizard__summary-mark {
  width: 48px;
  height: 48px;
  border-radius: 999px;
  background: linear-gradient(135deg, var(--wiz-accent), color-mix(in srgb, var(--cat-fitness) 24%, var(--wiz-accent)));
  border: 1.5px solid color-mix(in srgb, var(--wiz-ink) 22%, transparent);
  color: var(--wiz-ink);
  display: flex;
  align-items: center;
  justify-content: center;
}

.calm-wizard__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  width: 100%;
  margin-top: 4px;
}

.calm-wizard__stat {
  display: grid;
  gap: 4px;
  padding: 12px;
  border: 1px solid color-mix(in srgb, var(--wiz-tone) 26%, var(--wiz-border));
  border-radius: 12px;
  background: color-mix(in srgb, var(--wiz-tone) 10%, var(--wiz-bg));
}

.calm-wizard__stat--kept {
  --wiz-tone: var(--cat-fitness);
  --wiz-tone-ink: var(--cat-fitness-ink);
}

.calm-wizard__stat--pts {
  --wiz-tone: var(--reward-warm);
  --wiz-tone-ink: var(--reward-warm-ink);
}

.calm-wizard__stat--hours {
  --wiz-tone: var(--cat-rest);
  --wiz-tone-ink: var(--cat-rest-ink);
}

.calm-wizard__stat-label {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--wiz-tone-ink);
}

.calm-wizard__stat-val {
  font-size: 0.96rem;
  font-weight: 750;
  color: var(--wiz-ink);
}

.calm-wizard__footnote {
  margin: 0;
  font-size: 0.8rem;
  color: var(--wiz-muted);
}

.calm-wizard__warning {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--wiz-danger-ink);
}

.calm-wizard__foot {
  flex: 0 0 auto;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 20px;
  background: var(--wiz-surface);
  border-top: 1px solid var(--wiz-border);
}

.calm-wizard__foot .btn {
  min-height: 44px;
}

.calm-wizard :is(button, input, select):focus-visible {
  outline: 2px solid var(--wiz-success);
  outline-offset: 2px;
}

.calm-wizard .btn:disabled {
  background: var(--surface-wash);
  border-color: var(--wiz-border);
  color: var(--wiz-muted);
  cursor: not-allowed;
}

@media (max-width: 639px) {
  .calm-wizard {
    max-height: 92vh;
    border-radius: 20px;
  }

  .calm-wizard__head {
    padding: 16px;
  }

  .calm-wizard__step-label {
    display: none;
  }

  .calm-wizard__body {
    padding: 16px;
  }

  .calm-wizard__foot {
    padding: 12px 16px;
  }

  .calm-wizard__archetypes,
  .calm-wizard__time-grid,
  .calm-wizard__add-grid,
  .calm-wizard__window-pills,
  .calm-wizard__stats {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .calm-wizard__close,
  .calm-wizard__progress-seg,
  .calm-wizard__arch-option,
  .calm-wizard__cat-chip,
  .calm-wizard__habit-row,
  .calm-wizard__check-box,
  .calm-wizard__habit-remove {
    transition: none;
    transform: none;
  }
}
</style>
