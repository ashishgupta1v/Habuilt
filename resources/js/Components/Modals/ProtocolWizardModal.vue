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
    tone: 'lime',
  },
  {
    key: 'longevity',
    badge: 'Well-being',
    title: 'Daily well-being',
    description: 'Gentle mobility, breathing, steady cardio, lighter meals, and evening quiet.',
    summaryKey: 'wake',
    icon: Activity,
    tone: 'sage',
  },
  {
    key: 'postpartum',
    badge: 'Family',
    title: 'Family time',
    description: 'Protected morning rest, gentle recovery, daily hydration, and flexible family windows.',
    summaryKey: 'rest',
    icon: Heart,
    tone: 'warm',
  },
  {
    key: 'athlete',
    badge: 'Training',
    title: 'Training & recovery',
    description: 'Structured workouts, aerobic recovery, whole-food fuel, and a steady sleep window.',
    summaryKey: 'wake',
    icon: ShieldCheck,
    tone: 'amber',
  },
  {
    key: 'blank',
    badge: 'Custom',
    title: 'Blank slate',
    description: 'Start clean. Set your own hours and build a small daily list from scratch.',
    summaryKey: 'custom',
    icon: Edit3,
    tone: 'neutral',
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
];

const SLOT_OPTIONS = [
  { value: 'morning', label: 'Morning window' },
  { value: 'work', label: 'Midday window' },
  { value: 'evening', label: 'Evening window' },
];

const SLOT_LABELS = {
  morning: 'Morning',
  work: 'Midday',
  evening: 'Evening',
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
});

watch(currentStep, (step) => {
  if (step !== 3) {
    isAddingCustomHabit.value = false;
  }
});

const handleArchetypeSelect = (key) => {
  syncFromArchetype(key);
  currentStep.value = 2;
};

const calculatedMorningSlot = computed(() => `${wakeTime.value} – ${workStart.value}`);
const calculatedWorkSlot = computed(() => `${workStart.value} – ${workEnd.value}`);
const calculatedEveningSlot = computed(() => `${workEnd.value} – ${sleepTime.value}`);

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

        <div class="calm-wizard__progress" aria-hidden="true">
          <span
            v-for="step in 4"
            :key="step"
            class="calm-wizard__progress-seg"
            :class="{ 'is-active': step <= currentStep }"
          ></span>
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
              class="calm-wizard__arch-card"
              :class="[
                `calm-wizard__arch-card--${option.tone}`,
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
            <div class="calm-wizard__panel">
              <label for="wizard-wake-time" class="calm-wizard__label calm-wizard__label--row">
                <Sun class="icon-xs" aria-hidden="true" />
                <span>Wake time</span>
              </label>
              <input id="wizard-wake-time" v-model="wakeTime" type="time" class="calm-wizard__input" />
              <p class="calm-wizard__hint">Starts your morning window.</p>
            </div>

            <div class="calm-wizard__panel">
              <label for="wizard-work-start" class="calm-wizard__label calm-wizard__label--row">
                <Briefcase class="icon-xs" aria-hidden="true" />
                <span>Work start</span>
              </label>
              <input id="wizard-work-start" v-model="workStart" type="time" class="calm-wizard__input" />
              <p class="calm-wizard__hint">Starts your midday window.</p>
            </div>

            <div class="calm-wizard__panel">
              <label for="wizard-work-end" class="calm-wizard__label calm-wizard__label--row">
                <Sliders class="icon-xs" aria-hidden="true" />
                <span>Work end</span>
              </label>
              <input id="wizard-work-end" v-model="workEnd" type="time" class="calm-wizard__input" />
              <p class="calm-wizard__hint">Starts your evening wind-down.</p>
            </div>

            <div class="calm-wizard__panel">
              <label for="wizard-sleep-time" class="calm-wizard__label calm-wizard__label--row">
                <Moon class="icon-xs" aria-hidden="true" />
                <span>Bedtime</span>
              </label>
              <input id="wizard-sleep-time" v-model="sleepTime" type="time" class="calm-wizard__input" />
              <p class="calm-wizard__hint">Target end of your evening block.</p>
            </div>
          </div>

          <div class="calm-wizard__inset">
            <span class="calm-wizard__inset-title">Window schedule preview</span>
            <div class="calm-wizard__window-pills">
              <div v-for="slot in windowPreviewRows" :key="slot.id" class="calm-wizard__window-pill">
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
              <div>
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

              <div>
                <label for="wizard-new-habit-points" class="calm-wizard__label">Points (1–5)</label>
                <input
                  id="wizard-new-habit-points"
                  v-model.number="newHabitPoints"
                  type="number"
                  min="1"
                  max="5"
                  class="calm-wizard__input"
                />
              </div>

              <div>
                <label for="wizard-new-habit-slot" class="calm-wizard__label">Time window</label>
                <select id="wizard-new-habit-slot" v-model="newHabitSlot" class="calm-wizard__input">
                  <option v-for="slot in SLOT_OPTIONS" :key="slot.value" :value="slot.value">{{ slot.label }}</option>
                </select>
              </div>

              <div>
                <label for="wizard-new-habit-category" class="calm-wizard__label">Category</label>
                <select id="wizard-new-habit-category" v-model="newHabitCategory" class="calm-wizard__input">
                  <option v-for="cat in CATEGORY_OPTIONS" :key="cat.value" :value="cat.value">{{ cat.label }}</option>
                </select>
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
                    <span class="calm-wizard__pill mono-num">+{{ habit.points }} pt</span>
                    <span class="calm-wizard__pill">{{ SLOT_LABELS[habit.timeSlot] || habit.timeSlot }}</span>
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
          <div class="calm-wizard__summary-card">
            <div class="calm-wizard__summary-mark" aria-hidden="true">
              <Check class="icon-md" />
            </div>

            <h3 class="calm-wizard__heading">{{ protocolName.trim() || 'Daily routine' }}</h3>
            <p class="calm-wizard__sub">{{ protocolDescription }}</p>

            <div class="calm-wizard__stats">
              <div class="calm-wizard__stat">
                <span class="calm-wizard__stat-label">Habits kept</span>
                <strong class="calm-wizard__stat-val mono-num">{{ enabledHabits.length }}</strong>
              </div>
              <div class="calm-wizard__stat">
                <span class="calm-wizard__stat-label">Daily points</span>
                <strong class="calm-wizard__stat-val mono-num">{{ totalPointsPerDay }} pts</strong>
              </div>
              <div class="calm-wizard__stat">
                <span class="calm-wizard__stat-label">Hours</span>
                <strong class="calm-wizard__stat-val mono-num">{{ wakeTime }} – {{ sleepTime }}</strong>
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
  background: #F7F8F2;
  color: #0C110D;
  border: 1px solid #E4E6DC;
  border-radius: 24px;
  box-shadow: 0 24px 60px rgba(12, 17, 13, 0.22);
}

.calm-wizard__head {
  flex: 0 0 auto;
  background: #ffffff;
  border-bottom: 1px solid #E4E6DC;
  padding: 18px 20px 14px;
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
  width: 38px;
  height: 38px;
  border-radius: 11px;
  background: #D9F27A;
  color: #0C110D;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.calm-wizard__eyebrow {
  display: block;
  font-size: 0.72rem;
  font-weight: 700;
  color: #3A4338;
  letter-spacing: 0.01em;
}

.calm-wizard__title {
  margin: 2px 0 0;
  font-family: var(--font-display);
  font-size: 1.15rem;
  font-weight: 700;
  line-height: 1.2;
  color: #0C110D;
}

.calm-wizard__close {
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: 12px;
}

.calm-wizard__progress {
  display: flex;
  gap: 8px;
  margin-top: 14px;
}

.calm-wizard__progress-seg {
  flex: 1 1 0;
  height: 4px;
  border-radius: 999px;
  background: #E4E6DC;
  transition: background 0.18s ease;
}

.calm-wizard__progress-seg.is-active {
  background: #D9F27A;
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
  gap: 14px;
  min-width: 0;
}

.calm-wizard__lead,
.calm-wizard__sub {
  margin: 0;
  font-size: 0.88rem;
  line-height: 1.45;
  color: #3A4338;
}

.calm-wizard__heading {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.05rem;
  font-weight: 700;
  color: #0C110D;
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

.calm-wizard__arch-card {
  appearance: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  min-height: 44px;
  padding: 14px;
  border: 1px solid #E4E6DC;
  border-radius: 16px;
  background: #ffffff;
  color: #0C110D;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.16s ease, box-shadow 0.16s ease, background 0.16s ease;
}

.calm-wizard__arch-card:hover {
  border-color: #0C110D;
  box-shadow: 0 4px 14px rgba(12, 17, 13, 0.06);
}

.calm-wizard__arch-card.is-selected {
  border-color: #0C110D;
  background: #F4FAE0;
  box-shadow: 0 0 0 1px #0C110D;
}

.calm-wizard__arch-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.calm-wizard__arch-icon {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #F7F8F2;
  border: 1px solid #E4E6DC;
  color: #0C110D;
  flex-shrink: 0;
}

.calm-wizard__arch-card--lime .calm-wizard__arch-icon {
  background: #D9F27A;
  border-color: transparent;
}

.calm-wizard__arch-card--amber .calm-wizard__arch-icon {
  background: #FBEA86;
  border-color: transparent;
}

.calm-wizard__arch-card--warm .calm-wizard__arch-icon {
  background: #FCE8E6;
  color: #7A271A;
  border-color: transparent;
}

.calm-wizard__arch-card--sage .calm-wizard__arch-icon {
  background: #E8F3E8;
  color: #214B29;
  border-color: transparent;
}

.calm-wizard__arch-badge {
  padding: 3px 9px;
  border-radius: 999px;
  background: #F7F8F2;
  border: 1px solid #E4E6DC;
  font-size: 0.7rem;
  font-weight: 700;
  color: #3A4338;
}

.calm-wizard__arch-title {
  margin: 0;
  font-size: 0.96rem;
  font-weight: 700;
  line-height: 1.25;
  color: #0C110D;
}

.calm-wizard__arch-desc {
  margin: 0;
  flex: 1 1 auto;
  font-size: 0.82rem;
  line-height: 1.4;
  color: #3A4338;
}

.calm-wizard__arch-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid #E4E6DC;
  font-size: 0.76rem;
  font-weight: 600;
  color: #3A4338;
}

.calm-wizard__arch-meta,
.calm-wizard__arch-action {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.calm-wizard__arch-action {
  font-weight: 700;
  color: #0C110D;
}

.calm-wizard__panel {
  display: grid;
  gap: 6px;
  min-width: 0;
  padding: 14px;
  border: 1px solid #E4E6DC;
  border-radius: 16px;
  background: #ffffff;
}

.calm-wizard__time-grid,
.calm-wizard__add-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.calm-wizard__label {
  font-size: 0.78rem;
  font-weight: 700;
  color: #3A4338;
}

.calm-wizard__label--row {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #0C110D;
}

.calm-wizard__input {
  width: 100%;
  min-height: 44px;
  box-sizing: border-box;
  padding: 10px 12px;
  border: 1px solid #D3D7C9;
  border-radius: 10px;
  background: #F7F8F2;
  color: #0C110D;
  font: inherit;
  font-size: 16px;
}

.calm-wizard__input:focus {
  outline: none;
  border-color: #0C110D;
  background: #ffffff;
}

.calm-wizard__hint {
  margin: 0;
  font-size: 0.74rem;
  color: #3A4338;
}

.calm-wizard__inset {
  display: grid;
  gap: 10px;
  padding: 14px;
  border: 1px solid #E4E6DC;
  border-radius: 16px;
  background: #ffffff;
}

.calm-wizard__inset-title {
  font-size: 0.76rem;
  font-weight: 700;
  color: #3A4338;
}

.calm-wizard__window-pills {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.calm-wizard__window-pill {
  display: grid;
  gap: 2px;
  padding: 10px 12px;
  border-radius: 12px;
  background: #F7F8F2;
  border: 1px solid #E4E6DC;
}

.calm-wizard__window-name {
  font-size: 0.72rem;
  color: #3A4338;
}

.calm-wizard__window-range {
  font-size: 0.86rem;
  color: #0C110D;
}

.calm-wizard__habits-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.calm-wizard__add-box {
  gap: 12px;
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
  padding: 8px 10px;
  border: 1px solid #E4E6DC;
  border-radius: 14px;
  background: #ffffff;
  transition: opacity 0.15s ease, border-color 0.15s ease;
}

.calm-wizard__habit-row.is-disabled {
  opacity: 0.6;
}

.calm-wizard__habit-toggle {
  appearance: none;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 44px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.calm-wizard__check-box {
  width: 22px;
  height: 22px;
  border-radius: 7px;
  border: 1.5px solid #B6BCB0;
  background: #ffffff;
  color: #0C110D;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.calm-wizard__habit-toggle.is-on .calm-wizard__check-box {
  border-color: #0C110D;
  background: #D9F27A;
}

.calm-wizard__habit-info {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.calm-wizard__habit-name {
  font-size: 0.88rem;
  font-weight: 600;
  color: #0C110D;
  overflow-wrap: break-word;
}

.calm-wizard__habit-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.calm-wizard__pill {
  padding: 2px 8px;
  border-radius: 999px;
  background: #F7F8F2;
  border: 1px solid #E4E6DC;
  font-size: 0.72rem;
  font-weight: 600;
  color: #3A4338;
}

.calm-wizard__habit-remove {
  appearance: none;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border: 1px solid transparent;
  border-radius: 10px;
  background: transparent;
  color: #6B7280;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: color 0.15s ease, background 0.15s ease;
}

.calm-wizard__habit-remove:hover {
  background: #FEF2F2;
  color: #B91C1C;
}

.calm-wizard__empty {
  padding: 20px;
  border: 1px dashed #D3D7C9;
  border-radius: 14px;
  background: #ffffff;
  text-align: center;
  font-size: 0.86rem;
  color: #3A4338;
}

.calm-wizard__summary-wrap {
  padding: 6px 0;
}

.calm-wizard__summary-card {
  display: grid;
  justify-items: center;
  gap: 12px;
  padding: 22px 18px;
  border: 1px solid #E4E6DC;
  border-radius: 18px;
  background: #ffffff;
  text-align: center;
}

.calm-wizard__summary-mark {
  width: 48px;
  height: 48px;
  border-radius: 999px;
  background: #D9F27A;
  color: #0C110D;
  display: flex;
  align-items: center;
  justify-content: center;
}

.calm-wizard__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  width: 100%;
  margin-top: 4px;
}

.calm-wizard__stat {
  display: grid;
  gap: 3px;
  padding: 12px 10px;
  border: 1px solid #E4E6DC;
  border-radius: 12px;
  background: #F7F8F2;
}

.calm-wizard__stat-label {
  font-size: 0.72rem;
  font-weight: 600;
  color: #3A4338;
}

.calm-wizard__stat-val {
  font-size: 0.96rem;
  font-weight: 700;
  color: #0C110D;
}

.calm-wizard__footnote {
  margin: 0;
  font-size: 0.8rem;
  color: #3A4338;
}

.calm-wizard__warning {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 600;
  color: #B91C1C;
}

.calm-wizard__foot {
  flex: 0 0 auto;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 14px 20px;
  background: #ffffff;
  border-top: 1px solid #E4E6DC;
}

.calm-wizard__foot .btn {
  min-height: 44px;
}

@media (max-width: 639px) {
  .calm-wizard {
    max-height: 92vh;
    border-radius: 20px;
  }

  .calm-wizard__head {
    padding: 14px 16px 12px;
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
</style>
