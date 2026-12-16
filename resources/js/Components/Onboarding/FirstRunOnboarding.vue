<script setup>
import { ref, computed, nextTick, watch } from 'vue';
import {
  Sparkles,
  Check,
  User,
  Sun,
  Moon,
  Activity,
  Briefcase,
  Heart,
  Crown,
  Zap,
  Compass,
  Flame,
} from 'lucide-vue-next';
import { PROTOCOL_ARCHETYPES } from '@/Composables/useDynamicProtocols';
import { resolveCategoryAppearance } from '@/lib/categoryAppearance';

const props = defineProps({
  initialName: { type: String, default: '' },
  userEmail: { type: String, default: '' },
  userId: { type: String, default: 'guest' },
  saving: Boolean,
  saveError: { type: String, default: '' },
});

const emit = defineEmits(['complete', 'skip']);

const currentStep = ref(1);
const currentHeading = ref(null);
watch(currentStep, async () => {
  await nextTick();
  currentHeading.value?.focus();
});

// Step 1: Identity & Aspiration
const displayName = ref(props.initialName || (props.userEmail ? props.userEmail.split('@')[0] : 'Guest'));
const selectedGoal = ref('cognitive');

const STEP_LABELS = ['Focus', 'Starting list', 'Daily hours'];

const goals = [
  {
    id: 'cognitive',
    title: 'Work',
    subtitle: 'Focus blocks and an evening stop',
    icon: Zap,
    tone: 'work',
  },
  {
    id: 'vitality',
    title: 'Movement',
    subtitle: 'A walk, mobility, and rest',
    icon: Activity,
    tone: 'fitness',
  },
  {
    id: 'harmony',
    title: 'Family',
    subtitle: 'Shared time and a quieter evening',
    icon: Heart,
    tone: 'family',
  },
  {
    id: 'discipline',
    title: 'The whole list',
    subtitle: 'Movement, family, and work on one list',
    icon: Crown,
    tone: 'nutrition',
  },
];

// Step 2: Routine Archetype Selection
const selectedArchetypeId = ref('archetype-founder');

const commercialArchetypes = [
  {
    id: 'archetype-founder',
    key: 'founder',
    badge: 'Focus',
    name: 'Focused work',
    icon: Briefcase,
    tone: 'work',
    description: 'Make time for focused work, movement, and a clear end to the day.',
  },
  {
    id: 'archetype-longevity',
    key: 'longevity',
    badge: 'Well-being',
    name: 'Daily well-being',
    icon: Activity,
    tone: 'fitness',
    description: 'Start with habits for daylight, movement, and quiet breaks.',
  },
  {
    id: 'archetype-athlete',
    key: 'athlete',
    badge: 'Training',
    name: 'Training and recovery',
    icon: Flame,
    tone: 'nutrition',
    description: 'Plan time for training, meals, and rest.',
  },
  {
    id: 'archetype-postpartum',
    key: 'postpartum',
    badge: 'Family',
    name: 'Family time',
    icon: Heart,
    tone: 'family',
    description: 'A starter routine for early parenting and family time.',
  },
];

const archetypeOptions = computed(() => commercialArchetypes);
const chosenArchetype = computed(() => archetypeOptions.value.find(option => option.id === selectedArchetypeId.value) || commercialArchetypes[0]);
const startingHabits = computed(() => PROTOCOL_ARCHETYPES[chosenArchetype.value.key].habits);
const getHabitCategory = (categoryId) => resolveCategoryAppearance(categoryId);

// Step 3: Circadian Rhythm Tuning
const wakeTime = ref('05:30');
const workStart = ref('08:30');
const workEnd = ref('18:00');
const sleepTime = ref('22:30');

const morningWindow = computed(() => `${wakeTime.value} to ${workStart.value}`);
const workWindow = computed(() => `${workStart.value} to ${workEnd.value}`);
const eveningWindow = computed(() => `${workEnd.value} to ${sleepTime.value}`);

// Navigation
const handleNext = () => {
  if (currentStep.value < 3) {
    currentStep.value++;
  } else {
    handleFinish();
  }
};

const handleBack = () => {
  if (currentStep.value > 1) {
    currentStep.value--;
  }
};

const handleFinish = (startBlank = false) => {
  if (props.saving) return;
  emit('complete', {
    displayName: displayName.value.trim() || 'Guest',
    goal: selectedGoal.value,
    archetypeId: selectedArchetypeId.value,
    startingHabits: startBlank ? [] : startingHabits.value,
    circadian: startBlank ? null : {
      wakeTime: wakeTime.value,
      workStart: workStart.value,
      workEnd: workEnd.value,
      sleepTime: sleepTime.value,
    }
  });
};

const handleSkip = () => {
  emit('skip');
};
</script>

<template>
  <div class="onb first-run-overlay">
    <div class="onb-modal first-run-modal">
      
      <div class="onb-top">
        <div class="onb-top__row">
          <div class="onb-brand">
            <div class="onb-brand__mark" aria-hidden="true">
              <Sparkles />
            </div>
            <div>
              <h1>Your list</h1>
            </div>
          </div>
          <button
            type="button"
            id="onboarding-skip-btn"
            class="onb-skip"
            @click="handleSkip"
            :disabled="saving"
          >
            Skip
          </button>
        </div>

        <div class="onb-progress" role="group" aria-label="Setup steps">
          <button
            v-for="s in [1, 2, 3]"
            :key="s"
            type="button"
            class="onb-progress__step"
            :class="{
              'is-done': s < currentStep,
              'is-on': s === currentStep,
            }"
            :disabled="saving || s > currentStep"
            :aria-current="s === currentStep ? 'step' : undefined"
            @click="currentStep = s"
          >
            <span class="onb-progress__num mono-num">{{ s }}</span>
            <span class="onb-progress__label">{{ STEP_LABELS[s - 1] }}</span>
          </button>
        </div>
      </div>

      <div class="onb-body">
        
        <!-- ══ STEP 1: IDENTITY & CORE GOAL ══ -->
        <div v-if="currentStep === 1" class="onb-step onboarding-step-1">
          <div class="onb-intro">
            <span class="onb-step__count">Step 1 of 3</span>
            <h2 ref="currentHeading" tabindex="-1">What should we call you?</h2>
            <p>Set the name on this list.</p>
          </div>

          <div class="onb-field">
            <label for="onboarding-display-name">Name</label>
            <div class="onb-field__control">
              <User aria-hidden="true" />
              <input
                type="text"
                v-model="displayName"
                id="onboarding-display-name"
                placeholder="Your name"
              />
            </div>
          </div>

          <div class="onb-field">
            <span class="onb-field__legend" id="onboarding-aspiration-label">What matters to you?</span>
            <div class="onb-grid" role="group" aria-labelledby="onboarding-aspiration-label">
              <button
                v-for="g in goals"
                :key="g.id"
                type="button"
                class="onb-card"
                :class="[
                  `onb-tone--${g.tone}`,
                  { 'is-selected': selectedGoal === g.id },
                ]"
                :aria-pressed="selectedGoal === g.id ? 'true' : 'false'"
                @click="selectedGoal = g.id"
              >
                <span class="onb-card__icon" aria-hidden="true">
                  <component :is="g.icon" />
                </span>
                <span class="onb-card__copy">
                  <span class="onb-card__title">{{ g.title }}</span>
                  <span class="onb-card__sub">{{ g.subtitle }}</span>
                </span>
                <span v-if="selectedGoal === g.id" class="onb-card__check" aria-hidden="true">
                  <Check />
                </span>
              </button>
            </div>
          </div>
        </div>

        <!-- ══ STEP 2: ROUTINE ARCHETYPE ══ -->
        <div v-else-if="currentStep === 2" class="onb-step onboarding-step-2">
          <div class="onb-intro">
            <span class="onb-step__count">Step 2 of 3</span>
            <h2 ref="currentHeading" tabindex="-1">Choose a starting list</h2>
            <p>Pick a routine that fits your day. You can edit every habit later.</p>
          </div>

          <div class="onb-stack">
            <button
              v-for="arch in archetypeOptions"
              :key="arch.id"
              type="button"
              :disabled="saving"
              :id="`onboarding-archetype-${arch.key}`"
              class="onb-arch onboarding-archetype-card"
              :class="[
                `onb-tone--${arch.tone}`,
                { 'is-selected': selectedArchetypeId === arch.id },
              ]"
              :aria-pressed="selectedArchetypeId === arch.id ? 'true' : 'false'"
              @click="selectedArchetypeId = arch.id"
            >
              <span class="onb-card__icon" aria-hidden="true">
                <component :is="arch.icon" />
              </span>
              <span class="onb-card__copy">
                <span class="onb-arch__head">
                  <span class="onb-card__title">{{ arch.name }}</span>
                  <span class="onb-badge">{{ arch.badge }}</span>
                </span>
                <span class="onb-card__sub">{{ arch.description }}</span>
              </span>
              <span class="onb-card__check" :class="{ 'is-on': selectedArchetypeId === arch.id }" aria-hidden="true">
                <Check />
              </span>
            </button>
          </div>
          <details class="onb-starter-preview">
            <summary>Preview starter habits · {{ startingHabits.length }}</summary>
            <ul>
              <li v-for="habit in startingHabits" :key="habit.id" :style="{ '--onb-cat': getHabitCategory(habit.category).accentVar, '--onb-cat-ink': getHabitCategory(habit.category).inkVar }">
                <span class="onb-starter-dot" aria-hidden="true"></span>
                <span class="onb-starter-name">{{ habit.name }}</span>
                <span class="onb-starter-cat">{{ getHabitCategory(habit.category).label }}</span>
              </li>
            </ul>
          </details>
          <button type="button" class="onb-back" :disabled="saving" @click="handleFinish(true)">Start with one habit</button>
        </div>

        <!-- ══ STEP 3: CIRCADIAN SCHEDULE & LAUNCH ══ -->
        <div v-else-if="currentStep === 3" class="onb-step onboarding-step-3">
          <div class="onb-intro">
            <span class="onb-step__count">Step 3 of 3</span>
            <h2 ref="currentHeading" tabindex="-1">Set your usual hours</h2>
            <p>Choose when your day usually starts and ends.</p>
          </div>

          <div class="onb-grid">
            <div class="onb-time onb-time--morning">
              <div class="onb-time__label">
                <span class="onb-time__icon" aria-hidden="true"><Sun /></span>
                <span>Morning</span>
              </div>
              <label for="onboarding-wake-time">Wake time</label>
              <input
                type="time"
                :disabled="saving"
                v-model="wakeTime"
                id="onboarding-wake-time"
              />
              <p class="onb-time__window">
                <span>Morning window</span>
                <strong>{{ morningWindow }}</strong>
              </p>
            </div>

            <div class="onb-time onb-time--evening">
              <div class="onb-time__label">
                <span class="onb-time__icon" aria-hidden="true"><Moon /></span>
                <span>Evening</span>
              </div>
              <label for="onboarding-sleep-time">Bedtime</label>
              <input
                type="time"
                :disabled="saving"
                v-model="sleepTime"
                id="onboarding-sleep-time"
              />
              <p class="onb-time__window">
                <span>Evening window</span>
                <strong>{{ eveningWindow }}</strong>
              </p>
            </div>
          </div>

          <div class="onb-launch" :class="`onb-tone--${chosenArchetype.tone}`">
            <span class="onb-card__icon" aria-hidden="true">
              <Compass />
            </span>
            <span class="onb-card__copy">
              <span class="onb-launch__head">
                <span class="onb-card__title">{{ displayName.trim() || 'Guest' }}’s list</span>
                <span class="onb-badge">{{ chosenArchetype.name }}</span>
              </span>
              <span class="onb-launch__chips">
                <span class="onb-launch__chip">{{ startingHabits.length }} starter habits</span>
                <span class="onb-launch__chip mono-num">{{ workWindow }} midday</span>
              </span>
            </span>
          </div>
        </div>

      </div>

      <div class="onb-footer">
        <p v-if="saveError" class="onb-save-error" role="alert">{{ saveError }}</p>
        <button
          v-if="currentStep > 1"
          type="button"
          class="onb-back"
          :disabled="saving"
          @click="handleBack"
        >
          Back
        </button>
        <span v-else></span>

        <button
          type="button"
          id="onboarding-next-btn"
          class="onb-next"
          :disabled="saving"
          @click="handleNext"
        >
          <span>{{ saving ? 'Saving list…' : currentStep === 3 ? 'Open the list' : 'Continue' }}</span>
        </button>
      </div>

    </div>
  </div>
</template>

<style scoped>
/* Multi-accent onboarding flow calibrated on Calm Ivory surface tokens */
.onb {
  --onb-surface: color-mix(in srgb, var(--surface-card) 94%, var(--page-bg));
  --onb-tone: var(--cat-work);
  --onb-tone-ink: var(--cat-work-ink);
  --onb-phase: var(--phase-morning);
  --onb-phase-ink: var(--phase-morning-ink);
  position: fixed;
  inset: 0;
  z-index: 80;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  box-sizing: border-box;
  overflow: auto;
  padding: calc(16px + env(safe-area-inset-top, 0px)) max(16px, env(safe-area-inset-right, 0px)) calc(16px + env(safe-area-inset-bottom, 0px)) max(16px, env(safe-area-inset-left, 0px));
  background: var(--page-bg);
  color: var(--text-primary);
  font-family: var(--font-base);
}

.onb-tone--work {
  --onb-tone: var(--cat-work);
  --onb-tone-ink: var(--cat-work-ink);
}

.onb-tone--fitness {
  --onb-tone: var(--cat-fitness);
  --onb-tone-ink: var(--cat-fitness-ink);
}

.onb-tone--family {
  --onb-tone: var(--cat-family);
  --onb-tone-ink: var(--cat-family-ink);
}

.onb-tone--nutrition {
  --onb-tone: var(--cat-nutrition);
  --onb-tone-ink: var(--cat-nutrition-ink);
}

.onb-modal {
  display: flex;
  flex-direction: column;
  width: min(760px, 100%);
  max-height: calc(100dvh - 32px);
  margin: auto;
  overflow: hidden;
  box-sizing: border-box;
  background: var(--onb-surface);
  color: var(--text-primary);
  border: 1.5px solid color-mix(in srgb, var(--text-primary) 16%, var(--surface-border));
  border-radius: 24px;
}

.onb-top,
.onb-body {
  min-height: 44px;
}

.onb-starter-preview {
  border: 1px solid var(--surface-border);
  border-radius: 16px;
  background: var(--page-bg);
  padding: 0 16px;
}

.onb-starter-preview summary {
  min-height: 44px;
  display: flex;
  align-items: center;
  font-weight: 650;
  font-size: 14px;
  color: var(--text-primary);
  cursor: pointer;
}

.onb-starter-preview ul {
  margin: 0;
  padding: 0 0 12px;
  list-style: none;
  display: grid;
  gap: 8px;
}

.onb-starter-preview li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  border-radius: 10px;
  background: var(--onb-surface);
  border: 1px solid color-mix(in srgb, var(--onb-cat, var(--cat-work)) 22%, var(--surface-border));
  font-size: 13px;
  overflow-wrap: anywhere;
}

.onb-starter-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: var(--onb-cat, var(--cat-work));
  flex: 0 0 auto;
}

.onb-starter-name {
  flex: 1 1 auto;
  min-width: 0;
  font-weight: 600;
  color: var(--text-primary);
}

.onb-starter-cat {
  flex: 0 0 auto;
  padding: 4px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--onb-cat, var(--cat-work)) 14%, var(--onb-surface));
  color: var(--onb-cat-ink, var(--cat-work-ink));
  font-size: 11px;
  font-weight: 700;
}

.onb-save-error {
  flex-basis: 100%;
  margin: 0;
  padding: 8px 12px;
  border-radius: 10px;
  background: var(--danger-light);
  border: 1px solid color-mix(in srgb, var(--danger) 30%, transparent);
  color: color-mix(in srgb, var(--danger) 85%, var(--text-primary));
  font-size: 13px;
  font-weight: 600;
}

.onb-footer {
  box-sizing: border-box;
  min-width: 0;
}

.onb-top {
  flex: 0 0 auto;
  padding: 16px 20px;
  border-bottom: 1px solid var(--surface-border);
  background: var(--onb-surface);
}

.onb-top__row,
.onb-brand,
.onb-footer,
.onb-arch,
.onb-card,
.onb-launch,
.onb-time__label,
.onb-time__window,
.onb-arch__head,
.onb-next,
.onb-back {
  display: flex;
  align-items: center;
  min-width: 0;
}

.onb-top__row,
.onb-arch__head,
.onb-time__window,
.onb-footer {
  justify-content: space-between;
  gap: 12px;
}

.onb-top__row,
.onb-arch__head,
.onb-footer {
  flex-wrap: wrap;
  align-items: flex-start;
}

.onb-brand {
  align-items: center;
  gap: 12px;
}

.onb-brand__mark,
.onb-card__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 36px;
  height: 36px;
  border-radius: 12px;
  background: linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--cat-fitness) 22%, var(--accent)));
  border: 1px solid color-mix(in srgb, var(--text-primary) 16%, transparent);
  color: var(--text-primary);
}

.onb-card .onb-card__icon,
.onb-arch .onb-card__icon,
.onb-launch .onb-card__icon {
  background: color-mix(in srgb, var(--onb-tone) 16%, var(--onb-surface));
  border-color: color-mix(in srgb, var(--onb-tone) 34%, transparent);
  color: var(--onb-tone-ink);
}

.onb-step__count {
  display: block;
  margin: 0 0 4px;
  color: var(--text-secondary);
  font-size: 13px;
  font-weight: 650;
}

.onb h1,
.onb h2,
.onb-card__title {
  margin: 0;
  color: var(--text-primary);
  font-family: var(--font-display);
  font-weight: 700;
  letter-spacing: -0.03em;
  overflow-wrap: break-word;
}

.onb h1 {
  font-size: clamp(1.25rem, 2vw, 1.55rem);
  line-height: 1.15;
}

.onb h2 {
  margin-top: 4px;
  font-size: clamp(1.35rem, 2.4vw, 1.85rem);
  line-height: 1.15;
}

.onb p,
.onb-card__sub,
.onb-arch__tag {
  margin: 4px 0 0;
  color: var(--text-secondary);
  font-size: 14px;
  line-height: 1.45;
  overflow-wrap: break-word;
}

.onb-skip,
.onb-back,
.onb-next,
.onb-card,
.onb-arch {
  appearance: none;
  -webkit-appearance: none;
  box-sizing: border-box;
  height: auto;
  margin: 0;
  font: inherit;
  line-height: 1.35;
  text-align: left;
  white-space: normal;
  cursor: pointer;
}

.onb-skip,
.onb-back {
  flex: 0 0 auto;
  min-height: 44px;
  min-width: 44px;
  justify-content: center;
  padding: 12px 16px;
  border: 1px solid var(--surface-border);
  border-radius: 999px;
  background: var(--onb-surface);
  color: var(--text-primary);
  font-weight: 600;
  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.14s var(--spring-smooth);
}

.onb-skip:hover:not(:disabled),
.onb-back:hover:not(:disabled) {
  background: var(--page-bg);
  border-color: var(--text-primary);
}

.onb-progress {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-top: 12px;
}

.onb-progress__step {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 4px 8px;
  border-radius: 12px;
  border: 1px solid var(--surface-border);
  background: var(--page-bg);
  color: var(--text-secondary);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.18s ease, border-color 0.18s ease, color 0.18s ease, transform 0.14s var(--spring-smooth);
}

.onb-progress__step:disabled {
  background: var(--page-bg);
  border-color: var(--surface-border);
  color: var(--text-secondary);
  opacity: 0.65;
  cursor: not-allowed;
}

.onb-progress__step.is-done {
  background: color-mix(in srgb, var(--semantic-success) 12%, var(--onb-surface));
  border-color: color-mix(in srgb, var(--semantic-success) 32%, var(--surface-border));
  color: var(--semantic-success);
}

.onb-progress__step.is-on {
  background: var(--accent);
  border-color: color-mix(in srgb, var(--text-primary) 26%, var(--accent));
  color: var(--text-primary);
  font-weight: 700;
}

.onb-progress__num {
  width: 20px;
  height: 20px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--onb-surface) 84%, transparent);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 750;
  flex: 0 0 auto;
}

.onb-progress__label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.onb-body {
  flex: 1 1 auto;
  overflow: auto;
  padding: 20px;
}

.onb-step {
  display: grid;
  gap: 16px;
  min-width: 0;
}

.onb-field {
  display: grid;
  gap: 8px;
  min-width: 0;
}

.onb-field label,
.onb-field__legend,
.onb-time label {
  color: var(--text-secondary);
  font-size: 13px;
  font-weight: 650;
}

.onb-field__control {
  position: relative;
  min-width: 0;
}

.onb-field__control svg {
  position: absolute;
  left: 12px;
  top: 50%;
  width: 16px;
  height: 16px;
  transform: translateY(-50%);
  color: var(--text-secondary);
  pointer-events: none;
}

.onb input {
  width: 100%;
  min-height: 44px;
  box-sizing: border-box;
  margin: 0;
  padding: 12px 16px;
  border: 1px solid var(--surface-border);
  border-radius: 12px;
  background: var(--onb-surface);
  color: var(--text-primary);
  font: inherit;
  font-size: 16px;
}

.onb-field__control input {
  padding-left: 40px;
}

.onb-grid,
.onb-stack {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  width: 100%;
  min-width: 0;
}

.onb-card,
.onb-arch {
  align-items: flex-start;
  gap: 12px;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  min-height: 44px;
  height: 100%;
  padding: 16px;
  border: 1.5px solid color-mix(in srgb, var(--onb-tone) 24%, var(--surface-border));
  border-radius: 16px;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--onb-tone) 8%, var(--onb-surface)) 0%,
    var(--onb-surface) 60%
  );
  color: var(--text-primary);
  transition: border-color 0.16s ease, background 0.16s ease, transform 0.16s var(--spring-smooth);
}

.onb-card:hover:not(:disabled),
.onb-arch:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--onb-tone) 66%, var(--text-primary));
  transform: translateY(-1px);
}

.onb-card.is-selected,
.onb-arch.is-selected {
  background: color-mix(in srgb, var(--onb-tone) 12%, color-mix(in srgb, var(--accent) 44%, var(--onb-surface)));
  border-color: var(--text-primary);
  box-shadow: 0 0 0 1px var(--text-primary);
}

.onb-launch {
  align-items: flex-start;
  gap: 12px;
  padding: 16px;
  border: 1px solid color-mix(in srgb, var(--onb-tone) 32%, var(--surface-border));
  border-radius: 16px;
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--accent) 42%, var(--onb-surface)) 0%,
    color-mix(in srgb, var(--onb-tone) 14%, var(--onb-surface)) 100%
  );
}

.onb-launch__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.onb-launch__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}

.onb-launch__chip {
  padding: 4px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--onb-surface) 84%, transparent);
  border: 1px solid color-mix(in srgb, var(--onb-tone) 24%, var(--surface-border));
  color: var(--text-primary);
  font-size: 12px;
  font-weight: 650;
}

.onb-card__copy {
  display: block;
  flex: 1 1 auto;
  min-width: 0;
}

.onb-card__title,
.onb-card__sub,
.onb-arch__tag {
  display: block;
}

.onb-card__title {
  font-size: 15px;
  line-height: 1.25;
}

.onb-arch__head .onb-card__title {
  flex: 1 1 12rem;
}

.onb-card__sub {
  margin-top: 4px;
  font-size: 13px;
}

.onb-card__icon svg,
.onb-brand__mark svg,
.onb-next svg,
.onb-back svg,
.onb-time__label svg,
.onb-card__check svg {
  display: block;
  width: 18px;
  height: 18px;
  flex: 0 0 auto;
}

.onb-card__check {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 24px;
  height: 24px;
  margin-top: 0;
  border: 1.5px solid var(--surface-line);
  border-radius: 999px;
  background: var(--onb-surface);
  color: transparent;
}

.onb-card.is-selected .onb-card__check,
.onb-card__check.is-on {
  border-color: var(--text-primary);
  background: var(--accent);
  color: var(--text-primary);
}

.onb-arch__tag {
  margin-top: 4px;
  font-weight: 650;
}

.onb-badge {
  flex: 0 0 auto;
  padding: 4px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--onb-tone) 14%, var(--onb-surface));
  border: 1px solid color-mix(in srgb, var(--onb-tone) 28%, var(--surface-border));
  color: var(--onb-tone-ink);
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
}

.onb-time {
  display: grid;
  gap: 8px;
  min-width: 0;
  padding: 16px;
  border: 1px solid color-mix(in srgb, var(--onb-phase) 30%, var(--surface-border));
  border-radius: 16px;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--onb-phase) 9%, var(--onb-surface)) 0%,
    var(--onb-surface) 60%
  );
}

.onb-time--morning {
  --onb-phase: var(--phase-morning);
  --onb-phase-ink: var(--phase-morning-ink);
}

.onb-time--evening {
  --onb-phase: var(--phase-evening);
  --onb-phase-ink: var(--phase-evening-ink);
}

.onb-time__label {
  justify-content: flex-start;
  gap: 8px;
  color: var(--onb-phase-ink);
  font-size: 13px;
  font-weight: 700;
}

.onb-time__icon {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--onb-phase) 18%, var(--onb-surface));
  color: var(--onb-phase-ink);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.onb-time__window {
  margin: 0;
  gap: 8px;
  padding: 8px 12px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--onb-phase) 12%, var(--page-bg));
  border: 1px solid color-mix(in srgb, var(--onb-phase) 24%, var(--surface-border));
}

.onb-time__window span {
  font-size: 12px;
  font-weight: 600;
  color: var(--onb-phase-ink);
}

.onb-time__window strong {
  color: var(--text-primary);
  font-variant-numeric: tabular-nums;
}

.onb-footer {
  flex: 0 0 auto;
  flex-wrap: wrap;
  padding: 16px 20px;
  border-top: 1px solid var(--surface-border);
  background: var(--onb-surface);
}

.onb-next {
  gap: 8px;
  margin-left: auto;
  min-height: 44px;
  min-width: 44px;
  justify-content: center;
  padding: 12px 20px;
  border: 1.5px solid color-mix(in srgb, var(--text-primary) 24%, var(--accent));
  border-radius: 999px;
  background: var(--accent);
  color: var(--text-primary);
  font-weight: 700;
  transition: background-color 0.15s ease, transform 0.14s var(--spring-smooth);
}

.onb-next:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent) 88%, var(--text-primary));
}

.onb-back {
  gap: 4px;
}

.onb h1,
.onb h2 {
  text-wrap: balance;
}
.onb button:focus-visible,
.onb input:focus-visible,
.onb summary:focus-visible {
  outline: 2px solid var(--semantic-success);
  outline-offset: 2px;
}
.onb button:active:not(:disabled) {
  transform: scale(0.98);
}
.onb button:disabled {
  background: var(--surface-wash);
  border-color: var(--surface-border);
  color: var(--text-secondary);
  opacity: 0.55;
  cursor: not-allowed;
}

@media (max-width: 639px) {
  .onb-progress__label {
    display: none;
  }
}

@media (min-width: 768px) {
  .onb {
    padding: 28px;
  }

  .onb-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .onb-top,
  .onb-body,
  .onb-footer {
    padding-left: 28px;
    padding-right: 28px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .onb button,
  .onb-card,
  .onb-arch,
  .onb-progress__step {
    transition: none;
    transform: none;
  }
}
</style>
