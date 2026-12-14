<script setup>
import { ref, computed, nextTick, watch } from 'vue';
import {
  Sparkles,
  Check,
  User,
  Target,
  Sun,
  Moon,
  Clock,
  Shield,
  Activity,
  Briefcase,
  Heart,
  Crown,
  Zap,
  Sliders,
  CheckCircle2,
  Compass,
  Flame
} from 'lucide-vue-next';
import { PROTOCOL_ARCHETYPES } from '@/Composables/useDynamicProtocols';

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

const goals = [
  {
    id: 'cognitive',
    title: 'Work',
    subtitle: 'Focus blocks and an evening stop',
    icon: Zap,
    color: 'from-amber-500/20 to-yellow-500/10 border-amber-500/30 text-amber-400'
  },
  {
    id: 'vitality',
    title: 'Movement',
    subtitle: 'A walk, mobility, and rest',
    icon: Activity,
    color: 'from-emerald-500/20 to-teal-500/10 border-emerald-500/30 text-emerald-400'
  },
  {
    id: 'harmony',
    title: 'Family',
    subtitle: 'Shared time and a quieter evening',
    icon: Heart,
    color: 'from-rose-500/20 to-pink-500/10 border-rose-500/30 text-rose-400'
  },
  {
    id: 'discipline',
    title: 'The whole list',
    subtitle: 'Movement, family, and work on one list',
    icon: Crown,
    color: 'from-[#D9F27A]/35 to-[#F7F8F2] border-[#E4E6DC] text-[#0C110D]'
  }
];

// Step 2: Routine Archetype Selection
const selectedArchetypeId = ref('archetype-founder');

const commercialArchetypes = [
  {
    id: 'archetype-founder',
    key: 'founder',
    name: 'Focused work',
    icon: Briefcase,
    colorClass: 'text-amber-400 border-amber-500/40 bg-amber-500/10',
    description: 'Make time for focused work, movement, and a clear end to the day.'
  },
  {
    id: 'archetype-longevity',
    key: 'longevity',
    name: 'Daily well-being',
    icon: Activity,
    colorClass: 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10',
    description: 'Start with habits for daylight, movement, and quiet breaks.'
  },
  {
    id: 'archetype-athlete',
    key: 'athlete',
    name: 'Training and recovery',
    icon: Flame,
    colorClass: 'text-orange-400 border-orange-500/40 bg-orange-500/10',
    description: 'Plan time for training, meals, and rest.'
  },
  {
    id: 'archetype-postpartum',
    key: 'postpartum',
    name: 'Family time',
    icon: Heart,
    colorClass: 'text-pink-400 border-pink-500/40 bg-pink-500/10',
    description: 'A starter routine for early parenting and family time.'
  }
];

const archetypeOptions = computed(() => commercialArchetypes);
const chosenArchetype = computed(() => archetypeOptions.value.find(option => option.id === selectedArchetypeId.value));
const startingHabits = computed(() => PROTOCOL_ARCHETYPES[chosenArchetype.value.key].habits);

// Step 3: Circadian Rhythm Tuning
const wakeTime = ref('05:30');
const workStart = ref('08:30');
const workEnd = ref('18:00');
const sleepTime = ref('22:30');

const morningWindow = computed(() => `${wakeTime.value} – ${workStart.value}`);
const workWindow = computed(() => `${workStart.value} – ${workEnd.value}`);
const eveningWindow = computed(() => `${workEnd.value} – ${sleepTime.value}`);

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

        <div class="onb-progress" aria-hidden="true">
          <span
            v-for="s in [1, 2, 3]"
            :key="s"
            :class="{ 'is-on': s <= currentStep }"
          ></span>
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
                :class="{ 'is-selected': selectedGoal === g.id }"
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
              :class="{ 'is-selected': selectedArchetypeId === arch.id }"
              :aria-pressed="selectedArchetypeId === arch.id ? 'true' : 'false'"
              @click="selectedArchetypeId = arch.id"
            >
              <span class="onb-card__icon" aria-hidden="true">
                <component :is="arch.icon" />
              </span>
              <span class="onb-card__copy">
                <span class="onb-arch__head">
                  <span class="onb-card__title">{{ arch.name }}</span>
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
              <li v-for="habit in startingHabits" :key="habit.id">{{ habit.name }}</li>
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
            <div class="onb-time">
              <div class="onb-time__label">
                <Sun aria-hidden="true" /> Morning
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

            <div class="onb-time">
              <div class="onb-time__label">
                <Moon aria-hidden="true" /> Evening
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

          <div class="onb-launch">
            <span class="onb-card__icon" aria-hidden="true">
              <Compass />
            </span>
            <span class="onb-card__copy">
              <span class="onb-card__title">
                {{ displayName }}’s list · {{ chosenArchetype.name }}
              </span>
              <span class="onb-card__sub">{{ startingHabits.length }} starter habits</span>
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
/* Hallmark · checked: 2026-11-13 · genre: modern-minimal (inferred)
 * floor: 0 FAIL · fixed: 48, 54, 67, 63 · structural: printed, not rebuilt
 * waive: 24b spacing stays, the polish keeps the layout
 * built: the project · redesign: polish · v2.0.0 */
.onb {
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

.onb-modal {
  display: flex;
  flex-direction: column;
  width: min(760px, 100%);
  max-height: calc(100dvh - 32px);
  margin: auto;
  overflow: hidden;
  box-sizing: border-box;
  background: var(--surface-card);
  color: var(--text-primary);
  border: 1px solid var(--surface-border);
  border-radius: 24px;
}

.onb-top,
.onb-body,
.onb-starter-preview summary {
  min-height: 44px;
  align-content: center;
  cursor: pointer;
}

.onb-starter-preview li {
  margin-block: .4rem;
  overflow-wrap: anywhere;
}

.onb-save-error {
  flex-basis: 100%;
  margin: 0;
}

.onb-footer {
  box-sizing: border-box;
  min-width: 0;
}

.onb-top {
  flex: 0 0 auto;
  padding: 18px 20px 14px;
  border-bottom: 1px solid var(--surface-border);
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
  align-items: flex-start;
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
  background: var(--accent);
  color: var(--text-primary);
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
  margin: 6px 0 0;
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
  padding: 10px 14px;
  border: 1px solid var(--surface-border);
  border-radius: 999px;
  background: var(--surface-card);
  color: var(--text-primary);
}

.onb-progress {
  display: flex;
  gap: 8px;
  margin-top: 14px;
}

.onb-progress span {
  flex: 1 1 0;
  height: 4px;
  border-radius: 4px;
  background: var(--surface-border);
}

.onb-progress span.is-on {
  background: var(--accent);
}

.onb-body {
  flex: 1 1 auto;
  overflow: auto;
  padding: 18px 20px 22px;
}

.onb-step {
  display: grid;
  gap: 18px;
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
  box-sizing: border-box;
  margin: 0;
  padding: 12px 14px;
  border: 1px solid var(--surface-border);
  border-radius: 12px;
  background: var(--surface-card);
  color: var(--text-primary);
  font: inherit;
  font-size: 16px;
}

.onb-field__control input {
  padding-left: 38px;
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
  height: 100%;
  padding: 14px;
  border: 1px solid var(--surface-border);
  border-radius: 16px;
  background: var(--surface-card);
  color: var(--text-primary);
}

.onb-card.is-selected,
.onb-arch.is-selected,
.onb-launch {
  background: var(--accent);
  border-color: var(--text-primary);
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
  width: 22px;
  height: 22px;
  margin-top: 1px;
  border: 1px solid var(--surface-border);
  border-radius: 999px;
  background: var(--surface-card);
  color: transparent;
}

.onb-card.is-selected .onb-card__check,
.onb-card__check.is-on {
  border-color: var(--text-primary);
  background: var(--surface-card);
  color: var(--text-primary);
}

.onb-arch__tag {
  margin-top: 4px;
  font-weight: 650;
}

.onb-badge {
  flex: 0 0 auto;
  padding: 3px 8px;
  border-radius: 999px;
  background: var(--page-bg);
  color: var(--text-primary);
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
}

.onb-time {
  display: grid;
  gap: 8px;
  min-width: 0;
  padding: 14px;
  border: 1px solid var(--surface-border);
  border-radius: 16px;
  background: var(--surface-card);
}

.onb-time__label {
  justify-content: flex-start;
  gap: 8px;
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 700;
}

.onb-time__window {
  margin: 0;
  gap: 8px;
}

.onb-time__window strong {
  font-variant-numeric: tabular-nums;
}

.onb-launch {
  align-items: flex-start;
  gap: 12px;
  padding: 14px;
  border-radius: 16px;
}

.onb-footer {
  flex: 0 0 auto;
  flex-wrap: wrap;
  padding: 14px 20px;
  border-top: 1px solid var(--surface-border);
  background: var(--surface-card);
}

.onb-next {
  gap: 6px;
  margin-left: auto;
  min-height: 44px;
  min-width: 44px;
  justify-content: center;
  padding: 11px 18px;
  border: 0;
  border-radius: 999px;
  background: var(--accent);
  color: var(--text-primary);
  font-weight: 700;
}

.onb-back {
  gap: 4px;
}

.onb h1,
.onb h2 {
  text-wrap: balance;
}
.onb button:focus-visible,
.onb input:focus-visible {
  outline: 2px solid var(--text-primary);
  outline-offset: 3px;
}
.onb button:active {
  transform: scale(0.98);
}
.onb button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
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
  .onb button:active {
    transform: none;
  }
}
</style>
