<script setup>
import { ref, computed, onMounted, onUnmounted, useId, watch } from 'vue';
import {
  Sparkles,
  Zap,
  Compass,
  Heart,
  Droplets,
  Activity,
  Copy,
  Check,
  Download,
  Sun,
  Moon,
  Coffee,
  Play,
  Pause,
  Volume2,
  VolumeX,
  RefreshCw,
} from 'lucide-vue-next';
import { VOICE_PERSONAS, speechController } from '@/lib/geminiHabitCoach';
import { buildLedgerBriefing } from '@/lib/ledgerBriefing';

const props = defineProps({
  isAshish: { type: Boolean, default: false },
  isJyoti: { type: Boolean, default: false },
  displayName: { type: String, default: 'You' },
  partnerName: { type: String, default: 'Partner' },
  dayType: { type: String, default: 'home' },
  dayTypeLabel: { type: String, default: 'Home' },
  currentDay: { type: Number, default: 1 },
  todayPoints: { type: Number, default: 0 },
  todayCompletedCount: { type: Number, default: 0 },
  todayScheduledCount: { type: Number, default: 0 },
  todayHabits: { type: Array, default: () => [] },
  allHabits: { type: Array, default: () => [] },
  systemStreak: { type: Object, default: () => ({ current: 0, best: 0 }) },
  performanceGrade: { type: Object, default: () => ({ grade: 'A', class: 'grade-a', text: '' }) },
  hasCompletedDay: { type: Function, required: true },
  biomarkers: { type: Object, default: () => ({ stiffnessMin: 0, energyRating: 8, note: '' }) },
  hydrationMl: { type: Number, default: 0 },
  tierThresholds: { type: Object, default: () => ({ floor: 4, half: 8, full: 15, target: 15 }) },
  consistencyScore: { type: Number, default: 0 },
  adherenceRate: { type: Number, default: 0 },
  month: { type: Number, default: 1 },
  year: { type: Number, default: 2026 },
});

const emit = defineEmits([
  'update-biomarkers',
  'update-hydration',
  'open-data-backup',
  'toast',
]);

const toolTabs = [
  { id: 'briefing', label: 'Audio & export', icon: Sparkles },
  { id: 'biometrics', label: 'Hydration & notes', icon: Droplets },
];
const activeIntelligenceTab = ref('briefing');
const tabGroupId = useId();
const copySuccess = ref(false);

const localStiffness = ref(props.biomarkers?.stiffnessMin || 0);
const localEnergy = ref(props.biomarkers?.energyRating || 8);
const localBioNote = ref(props.biomarkers?.note || '');
const localHydration = ref(props.hydrationMl || 0);

watch(() => props.biomarkers, (next) => {
  if (!next) return;
  localStiffness.value = next.stiffnessMin || 0;
  localEnergy.value = next.energyRating || 8;
  localBioNote.value = next.note || '';
}, { deep: true });

watch(() => props.hydrationMl, (next) => {
  localHydration.value = Number(next) || 0;
});

const selectedPersonaKey = ref('executive');
const playbackSpeed = ref(1.0);
const isAudioPlaying = ref(false);
const isAudioPaused = ref(false);
const currentBriefing = ref(null);
const now = ref(new Date());

const updateClock = () => {
  now.value = new Date();
};

let clockTimer = null;

onMounted(() => {
  clockTimer = setInterval(updateClock, 60000);
  refreshAIBriefing();
});

onUnmounted(() => {
  if (clockTimer) clearInterval(clockTimer);
  speechController.stop();
});

function navigateTabs(event) {
  const buttons = Array.from(event.currentTarget.querySelectorAll('[role="tab"]'));
  const index = buttons.indexOf(event.target);
  if (index < 0) return;
  let next;
  if (event.key === 'ArrowRight') next = (index + 1) % toolTabs.length;
  else if (event.key === 'ArrowLeft') next = (index + toolTabs.length - 1) % toolTabs.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = toolTabs.length - 1;
  else return;
  event.preventDefault();
  activeIntelligenceTab.value = toolTabs[next].id;
  buttons[next].focus();
}

const weekCompletedCount = computed(() => {
  const today = new Date(props.year, props.month - 1, props.currentDay);
  let count = 0;
  for (let offset = 0; offset < 7; offset += 1) {
    const date = new Date(today);
    date.setDate(today.getDate() - offset);
    if (date.getFullYear() !== props.year || date.getMonth() !== props.month - 1) continue;
    const dayNumber = date.getDate();
    for (const habit of props.allHabits || []) {
      const days = Array.isArray(habit.completed_days) ? habit.completed_days.map(Number) : [];
      if (days.includes(dayNumber)) count += 1;
    }
  }
  return count;
});

const refreshAIBriefing = () => {
  const scheduleFor = (habit) => {
    if (!habit) return null;
    if (habit.startTime) return { start: habit.startTime, end: habit.endTime || '' };
    const match = String(habit.name || '').match(/(\d{1,2}:\d{2})/);
    return match ? { start: match[1] } : null;
  };
  currentBriefing.value = buildLedgerBriefing({
    habits: props.todayHabits || [],
    isCompleted: (habit, day) => props.hasCompletedDay(habit, day),
    scheduleFor,
    currentDay: props.currentDay,
    now: now.value,
    weekCompletedCount: weekCompletedCount.value,
  });
};

watch(
  () => [props.todayHabits, props.allHabits, props.currentDay, now.value],
  () => refreshAIBriefing(),
  { deep: true },
);

const toggleAudioBriefing = () => {
  if (isAudioPlaying.value && !isAudioPaused.value) {
    speechController.pause();
    isAudioPaused.value = true;
    return;
  }
  if (isAudioPlaying.value && isAudioPaused.value) {
    speechController.resume();
    isAudioPaused.value = false;
    return;
  }

  const textToSpeak = currentBriefing.value?.fullSpeechText || summaryBriefing.value.directive || 'This week: 0 completed.';
  speechController.speak(textToSpeak, {
    personaKey: selectedPersonaKey.value,
    speed: playbackSpeed.value,
    onStart: () => {
      isAudioPlaying.value = true;
      isAudioPaused.value = false;
    },
    onEnd: () => {
      isAudioPlaying.value = false;
      isAudioPaused.value = false;
    },
    onError: () => {
      isAudioPlaying.value = false;
      isAudioPaused.value = false;
    },
  });
};

const stopAudioBriefing = () => {
  speechController.stop();
  isAudioPlaying.value = false;
  isAudioPaused.value = false;
};

const setSpeed = (spd) => {
  playbackSpeed.value = spd;
  if (isAudioPlaying.value) {
    speechController.stop();
    isAudioPlaying.value = false;
    isAudioPaused.value = false;
    setTimeout(() => toggleAudioBriefing(), 80);
  }
};

const dayPartWindow = computed(() => {
  const h = now.value.getHours();
  const m = now.value.getMinutes();
  const timeNum = h * 60 + m;

  if (timeNum >= 285 && timeNum < 510) {
    return {
      title: 'Morning',
      tone: 'amber',
      time: '04:45 – 08:30',
      icon: Sun,
      advice: 'Start with the first habit on today’s list.',
    };
  }
  if (timeNum >= 510 && timeNum < 780) {
    return {
      title: 'Day block',
      tone: 'sky',
      time: '08:30 – 13:00',
      icon: Zap,
      advice: 'Take the next habit on today’s list.',
    };
  }
  if (timeNum >= 780 && timeNum < 870) {
    return {
      title: 'Midday pause',
      tone: 'amber',
      time: '13:00 – 14:30',
      icon: Coffee,
      advice: 'Take a midday pause, then move to the next habit.',
    };
  }
  if (timeNum >= 870 && timeNum < 1110) {
    return {
      title: 'Afternoon',
      tone: 'sky',
      time: '14:30 – 18:30',
      icon: Zap,
      advice: 'Work through the habits still open this afternoon.',
    };
  }
  if (timeNum >= 1110 && timeNum < 1290) {
    return {
      title: 'Evening',
      tone: 'violet',
      time: '18:30 – 21:30',
      icon: Heart,
      advice: 'Wrap up any habits still open today.',
    };
  }
  return {
    title: 'Rest',
    tone: 'violet',
    time: '21:30 – 04:45',
    icon: Moon,
    advice: 'Rest until tomorrow’s first habit.',
  };
});

const energyTone = computed(() => {
  const energy = Number(localEnergy.value) || 0;
  if (energy >= 8) return 'high';
  if (energy >= 5) return 'steady';
  return 'low';
});

const summaryBriefing = computed(() => {
  const briefing = currentBriefing.value || {
    headline: 'Today is clear',
    directive: `This week: ${weekCompletedCount.value} completed.`,
    focusName: '',
    focusKind: '',
  };
  return {
    headline: briefing.headline,
    directive: briefing.directive,
    focusName: briefing.focusName,
    focusKind: briefing.focusKind,
  };
});

const hydrationPercent = computed(() => Math.min(100, Math.round((localHydration.value / 3000) * 100)));

const addHydration = (amount) => {
  localHydration.value = Math.min(4000, Math.max(0, localHydration.value + amount));
  emit('update-hydration', localHydration.value);
  if (localHydration.value >= 3000 && localHydration.value - amount < 3000) {
    emit('toast', 'Water goal for today is reached.');
  }
};

const saveBiomarkers = () => {
  emit('update-biomarkers', {
    stiffnessMin: Number(localStiffness.value) || 0,
    energyRating: Number(localEnergy.value) || 8,
    note: localBioNote.value,
  });
  emit('toast', 'Observations saved.');
};

const copyAIPrompt = () => {
  const tFloor = props.tierThresholds?.floor ?? 4;
  const tHalf = props.tierThresholds?.half ?? 8;
  const tFull = props.tierThresholds?.full ?? 15;
  const text = `### Habuilt daily check-in (${now.value.toLocaleDateString()})
- User: ${props.displayName}
- Day Type: ${props.dayTypeLabel}
- Daily Points: ${props.todayPoints}/${tFull} pts (Floor ${tFloor}, Steady ${tHalf})
- Streak: ${props.systemStreak.current} days (Best: ${props.systemStreak.best})
- Kept rate: ${props.performanceGrade.grade || 'your check-ins'}
- Window: ${dayPartWindow.value.title} (${dayPartWindow.value.time})
- Notes: Stiffness ${localStiffness.value} minutes, Energy ${localEnergy.value}/10, Water ${localHydration.value} ml
- Completed Habits: ${props.todayHabits.filter((h) => props.hasCompletedDay(h, props.currentDay)).map((h) => h.name).join(', ') || 'None yet'}
- Pending Habits: ${props.todayHabits.filter((h) => !props.hasCompletedDay(h, props.currentDay)).map((h) => h.name).join(', ') || 'None'}

Please describe the habits I kept and the ones still open. Suggest three small changes for tomorrow.`;

  navigator.clipboard.writeText(text).then(() => {
    copySuccess.value = true;
    setTimeout(() => { copySuccess.value = false; }, 2500);
    emit('toast', 'Prompt copied to clipboard.');
  });
};

defineExpose({
  toggleAudioBriefing,
  refreshAIBriefing,
  speechController,
});
</script>

<template>
  <section class="tools-card calm-tool" aria-label="Tools and saved observations">
    <header class="tools-head">
      <div>
        <h2 class="tools-title">Tools &amp; saved observations</h2>
        <p class="tools-sub">Audio summary, optional hydration or comfort logs, and account backup.</p>
      </div>
      <div class="tools-tabs" role="tablist" aria-label="Tool views" @keydown="navigateTabs">
        <button
          v-for="tab in toolTabs"
          :id="tabGroupId + '-tab-' + tab.id"
          :key="tab.id"
          type="button"
          role="tab"
          class="tools-tab"
          :class="[`tools-tab--${tab.id}`, { 'tools-tab--active': activeIntelligenceTab === tab.id }]"
          :aria-selected="activeIntelligenceTab === tab.id"
          :aria-controls="tabGroupId + '-panel-' + tab.id"
          :tabindex="activeIntelligenceTab === tab.id ? 0 : -1"
          @click="activeIntelligenceTab = tab.id"
        >
          <component :is="tab.icon" :size="15" class="tools-tab__icon" aria-hidden="true" />
          <span>{{ tab.label }}</span>
        </button>
      </div>
    </header>

    <div
      v-if="activeIntelligenceTab === 'briefing'"
      :id="tabGroupId + '-panel-briefing'"
      class="tools-pane"
      role="tabpanel"
      :aria-labelledby="tabGroupId + '-tab-briefing'"
      tabindex="0"
    >
      <div id="circadian-phase-card" class="tools-window" :class="`tools-window--${dayPartWindow.tone}`">
        <div class="tools-window__title">
          <span class="tools-window__icon-wrap" aria-hidden="true">
            <component :is="dayPartWindow.icon" :size="16" class="tools-accent-icon" />
          </span>
          <strong>{{ dayPartWindow.title }}</strong>
          <span class="tools-window__time mono-num">{{ dayPartWindow.time }}</span>
        </div>
        <p class="tools-window__advice">{{ dayPartWindow.advice }}</p>
      </div>

      <div id="warrior-audio-card" class="tools-audio">
        <div class="tools-audio__head">
          <div>
            <h3 id="warrior-audio-title" class="tools-subhead">Today’s audio briefing</h3>
            <p class="tools-sub">Spoken summary from your checked-in habits.</p>
          </div>
          <div class="tools-audio__controls">
            <select
              id="warrior-persona-select"
              v-model="selectedPersonaKey"
              class="tools-select"
              aria-label="Voice style"
              @change="refreshAIBriefing"
            >
              <option
                v-for="(persona, key) in VOICE_PERSONAS"
                :key="key"
                :value="key"
              >
                {{ persona.badge }} {{ persona.label }}
              </option>
            </select>
            <button
              id="warrior-audio-regenerate-btn"
              type="button"
              class="tools-btn tools-btn--icon"
              aria-label="Refresh summary"
              title="Refresh summary"
              @click="refreshAIBriefing"
            >
              <RefreshCw :size="16" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div class="tools-player">
          <div class="tools-player__primary">
            <button
              id="warrior-audio-play-btn"
              type="button"
              class="tools-btn tools-btn--primary"
              @click="toggleAudioBriefing"
            >
              <Pause v-if="isAudioPlaying && !isAudioPaused" :size="16" aria-hidden="true" />
              <Play v-else :size="16" aria-hidden="true" />
              <span>
                {{ isAudioPlaying && !isAudioPaused ? 'Pause briefing' : isAudioPlaying && isAudioPaused ? 'Resume briefing' : 'Play audio briefing' }}
              </span>
            </button>
            <button
              v-if="isAudioPlaying"
              id="warrior-audio-stop-btn"
              type="button"
              class="tools-btn tools-btn--icon"
              aria-label="Stop briefing"
              title="Stop briefing"
              @click="stopAudioBriefing"
            >
              <VolumeX :size="16" aria-hidden="true" />
            </button>
          </div>

          <div class="tools-speeds" role="group" aria-label="Playback speed">
            <button
              v-for="spd in [1.0, 1.25, 1.5]"
              :key="spd"
              type="button"
              class="tools-speed-btn"
              :class="{ 'tools-speed-btn--active': playbackSpeed === spd }"
              :aria-pressed="playbackSpeed === spd"
              @click="setSpeed(spd)"
            >
              {{ spd }}x
            </button>
          </div>
        </div>

        <div id="warrior-audio-transcript" class="tools-transcript">
          <div class="tools-transcript__head">
            <Volume2 :size="15" class="tools-accent-icon" aria-hidden="true" />
            <strong id="warrior-transcript-headline">{{ summaryBriefing.headline }}</strong>
          </div>
          <p id="warrior-transcript-text" class="tools-transcript__body">{{ summaryBriefing.directive }}</p>
          <p v-if="summaryBriefing.focusName" class="tools-transcript__focus">
            {{ summaryBriefing.focusKind === 'missed' ? 'Missed earlier' : 'Next up' }}: {{ summaryBriefing.focusName }}
          </p>
        </div>
      </div>

      <div class="tools-footer-actions">
        <button type="button" class="tools-btn" @click="copyAIPrompt">
          <Check v-if="copySuccess" :size="16" aria-hidden="true" />
          <Copy v-else :size="16" aria-hidden="true" />
          <span>{{ copySuccess ? 'Prompt copied' : 'Copy coaching prompt' }}</span>
        </button>
        <button type="button" class="tools-btn" @click="emit('open-data-backup')">
          <Download :size="16" aria-hidden="true" />
          <span>Backup &amp; export data</span>
        </button>
      </div>
    </div>

    <div
      v-else
      :id="tabGroupId + '-panel-biometrics'"
      class="tools-pane"
      role="tabpanel"
      :aria-labelledby="tabGroupId + '-tab-biometrics'"
      tabindex="0"
    >
      <div class="tools-logs-grid">
        <div id="card-bio-hydration" class="tools-log-panel tools-log-panel--hydration">
          <div class="tools-log-panel__head">
            <span class="tools-log-panel__title">
              <span class="tools-log-panel__icon-wrap tools-log-panel__icon-wrap--ops" aria-hidden="true">
                <Droplets :size="16" />
              </span>
              <span>Water intake</span>
            </span>
            <span
              class="tools-log-panel__target mono-num"
              :class="{ 'is-goal-met': hydrationPercent >= 100 }"
            >
              {{ hydrationPercent >= 100 ? 'Goal met' : 'Target 3,000 ml' }}
            </span>
          </div>

          <progress
            id="hydration-track-bar"
            class="tools-track"
            :value="hydrationPercent"
            max="100"
            aria-label="Daily water intake progress"
          />

          <div class="tools-log-stats">
            <strong id="hydration-current-val" class="mono-num">{{ localHydration }} ml</strong>
            <span id="hydration-pct-val" class="mono-num">{{ hydrationPercent }}%</span>
          </div>

          <div class="tools-hydration-actions">
            <button id="btn-hydration-add-250" type="button" class="tools-btn tools-btn--water" @click="addHydration(250)">
              +250 ml
            </button>
            <button id="btn-hydration-add-500" type="button" class="tools-btn tools-btn--water" @click="addHydration(500)">
              +500 ml
            </button>
            <button
              id="btn-hydration-undo"
              type="button"
              class="tools-btn"
              :disabled="localHydration <= 0"
              @click="addHydration(-250)"
            >
              Undo
            </button>
          </div>
        </div>

        <div id="card-bio-stiffness" class="tools-log-panel tools-log-panel--notes">
          <div class="tools-log-panel__head">
            <span class="tools-log-panel__title">
              <span class="tools-log-panel__icon-wrap tools-log-panel__icon-wrap--violet" aria-hidden="true">
                <Activity :size="16" />
              </span>
              <span>Physical notes</span>
            </span>
            <span id="badge-bio-stiffness-status" class="tools-log-panel__target mono-num">
              {{ localStiffness }} min
            </span>
          </div>

          <div class="tools-inputs-row">
            <label class="tools-field" for="input-bio-stiffness">
              <span>Stiffness (minutes)</span>
              <input
                id="input-bio-stiffness"
                v-model.number="localStiffness"
                type="number"
                min="0"
                max="180"
                step="5"
                class="tools-input mono-num"
              />
            </label>

            <label class="tools-field" for="slider-bio-energy">
              <span class="tools-field__label-row">
                <span>Energy</span>
                <span class="tools-energy-pill mono-num" :class="`tools-energy-pill--${energyTone}`">
                  {{ localEnergy }}/10
                </span>
              </span>
              <input
                id="slider-bio-energy"
                v-model.number="localEnergy"
                type="range"
                min="1"
                max="10"
                class="tools-slider"
              />
            </label>
          </div>

          <label class="tools-field" for="input-bio-note">
            <span>Note (optional)</span>
            <input
              id="input-bio-note"
              v-model="localBioNote"
              type="text"
              class="tools-input"
              placeholder="e.g. steady walk, mild stiffness after desk work"
            />
          </label>

          <button
            id="btn-save-biomarkers"
            type="button"
            class="tools-btn tools-btn--primary tools-save-btn"
            @click="saveBiomarkers"
          >
            <Check :size="16" aria-hidden="true" />
            <span>Save observations</span>
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.tools-card {
  --tl-surface: var(--page-bg);
  --tl-card: color-mix(in srgb, var(--surface-card) 94%, var(--page-bg));
  --tl-ink: var(--text-primary);
  --tl-muted: var(--text-secondary);
  --tl-line: var(--surface-border);
  --tl-line-strong: color-mix(in srgb, var(--text-primary) 26%, var(--surface-border));
  --tl-track: color-mix(in srgb, var(--text-primary) 12%, var(--page-bg));
  --tl-focus: var(--semantic-success);
  --tl-accent: var(--accent);
  --tl-accent-hover: color-mix(in srgb, var(--accent) 82%, var(--surface-card));
  --tl-accent-border: color-mix(in srgb, var(--text-primary) 24%, var(--accent));
  --tl-hover: color-mix(in srgb, var(--accent) 16%, var(--tl-card));
  --tl-active: color-mix(in srgb, var(--accent) 28%, var(--tl-card));
  --tl-font-display: var(--font-display);
  --tl-font-base: var(--font-base);
  --tl-radius: 18px;
  --tl-radius-sm: 12px;
  display: grid;
  gap: 1.15rem;
  margin-top: 0.75rem;
  padding: clamp(1.1rem, 3vw, 1.5rem);
  border: 1px solid var(--tl-line);
  border-radius: var(--tl-radius);
  background: var(--tl-card);
  color: var(--tl-ink);
  font-family: var(--tl-font-base);
}

.tools-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem 1rem;
}

.tools-title {
  margin: 0;
  font-family: var(--tl-font-display);
  font-size: clamp(1.18rem, 2.6vw, 1.4rem);
  font-weight: 750;
  line-height: 1.15;
  letter-spacing: -0.02em;
  text-wrap: balance;
  min-width: 0;
}

.tools-subhead {
  margin: 0;
  font-family: var(--tl-font-display);
  font-size: 1.05rem;
  font-weight: 700;
  line-height: 1.2;
  text-wrap: balance;
}

.tools-sub,
.tools-window__advice,
.tools-transcript__body,
.tools-transcript__focus {
  margin: 0.25rem 0 0;
  color: var(--tl-muted);
  font-size: 0.875rem;
  line-height: 1.45;
}

.tools-tabs {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  padding: 0.25rem;
  border: 1px solid var(--tl-line);
  border-radius: 12px;
  background: var(--tl-surface);
}

.tools-tab {
  --tab-color: var(--cat-rest);
  --tab-ink: var(--cat-rest-ink);
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 44px;
  padding: 0.4rem 0.8rem;
  border: 1px solid transparent;
  border-radius: 9px;
  background: transparent;
  color: var(--tl-muted);
  font-family: var(--tl-font-base);
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease, transform 0.12s var(--spring-smooth);
}

.tools-tab--briefing {
  --tab-color: var(--cat-rest);
  --tab-ink: var(--cat-rest-ink);
}

.tools-tab--biometrics {
  --tab-color: var(--cat-ops);
  --tab-ink: var(--cat-ops-ink);
}

.tools-tab__icon {
  color: var(--tab-color);
}

.tools-tab:hover:not(.tools-tab--active) {
  background: color-mix(in srgb, var(--tab-color) 11%, var(--surface-card));
  color: var(--tl-ink);
}

.tools-tab:active {
  transform: scale(0.97);
}

.tools-tab--active {
  background: color-mix(in srgb, var(--tab-color) 18%, var(--tl-accent));
  border-color: color-mix(in srgb, var(--tab-color) 40%, var(--tl-line));
  color: var(--tl-ink);
  font-weight: 700;
}

.tools-tab--active .tools-tab__icon {
  color: var(--tab-ink);
}

.tools-pane {
  display: grid;
  gap: 1rem;
}

.tools-window,
.tools-transcript {
  --win-accent: var(--phase-midday);
  --win-ink: var(--phase-midday-ink);
  padding: 0.85rem 1rem;
  border: 1px solid color-mix(in srgb, var(--win-accent) 24%, var(--tl-line));
  border-radius: var(--tl-radius-sm);
  background: color-mix(in srgb, var(--win-accent) 7%, var(--surface-card));
}

.tools-window--amber {
  --win-accent: var(--phase-morning);
  --win-ink: var(--phase-morning-ink);
}

.tools-window--sky {
  --win-accent: var(--phase-midday);
  --win-ink: var(--phase-midday-ink);
}

.tools-window--violet {
  --win-accent: var(--phase-evening);
  --win-ink: var(--phase-evening-ink);
}

.tools-window__icon-wrap {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--win-accent) 16%, var(--surface-card));
  color: var(--win-ink);
}

.tools-transcript {
  --win-accent: var(--cat-rest);
  --win-ink: var(--cat-rest-ink);
}

.tools-window__title,
.tools-transcript__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}

.tools-window__time,
.tools-log-panel__target {
  color: var(--tl-muted);
  font-size: 0.8125rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.tools-log-panel__target.is-goal-met {
  padding: 0.15rem 0.55rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--tier-full) 20%, var(--accent));
  color: var(--tier-full-ink);
}

.tools-accent-icon {
  color: var(--win-ink);
  flex-shrink: 0;
}

.tools-audio {
  display: grid;
  gap: 0.9rem;
  padding-top: 0.85rem;
  border-top: 1px solid var(--tl-line);
}

.tools-audio__head,
.tools-player {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 1rem;
}

.tools-audio__controls,
.tools-player__primary,
.tools-speeds,
.tools-footer-actions,
.tools-hydration-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.tools-select,
.tools-input {
  box-sizing: border-box;
  min-height: 44px;
  padding: 0.5rem 0.8rem;
  border: 1px solid var(--tl-line);
  border-radius: var(--tl-radius-sm);
  background: var(--tl-surface);
  color: var(--tl-ink);
  font-family: var(--tl-font-base);
  font-size: 0.9375rem;
  transition: border-color 0.15s ease;
}

.tools-select:hover,
.tools-input:hover {
  border-color: var(--tl-line-strong);
}

.tools-input::placeholder {
  color: var(--tl-muted);
  opacity: 0.78;
}

.tools-btn,
.tools-speed-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  min-height: 44px;
  padding: 0.5rem 0.95rem;
  border: 1px solid var(--tl-line);
  border-radius: 999px;
  background: var(--tl-surface);
  color: var(--tl-ink);
  font-family: var(--tl-font-base);
  font-size: 0.875rem;
  font-weight: 650;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
}

.tools-btn--icon {
  min-width: 44px;
  padding: 0.5rem;
}

.tools-btn:hover:not(:disabled),
.tools-speed-btn:hover:not(:disabled) {
  background: var(--tl-hover);
  border-color: var(--tl-line-strong);
}

.tools-btn:active:not(:disabled),
.tools-speed-btn:active:not(:disabled) {
  background: var(--tl-active);
  transform: translateY(1px);
}

.tools-btn:disabled,
.tools-speed-btn:disabled {
  background: var(--tl-surface);
  border-color: var(--tl-line);
  color: var(--tl-muted);
  cursor: not-allowed;
}

.tools-btn--primary,
.tools-speed-btn--active {
  background: var(--tl-accent);
  border-color: var(--tl-accent-border);
}

.tools-btn--primary:hover:not(:disabled),
.tools-speed-btn--active:hover:not(:disabled) {
  background: var(--tl-accent-hover);
  border-color: var(--tl-accent-border);
}

.tools-logs-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.25rem;
}

.tools-log-panel {
  --panel-accent: var(--cat-ops);
  --panel-ink: var(--cat-ops-ink);
  display: grid;
  align-content: start;
  gap: 0.85rem;
  padding: 1rem;
  border: 1px solid color-mix(in srgb, var(--panel-accent) 26%, var(--tl-line));
  border-radius: var(--tl-radius-sm);
  background: color-mix(in srgb, var(--panel-accent) 6%, var(--surface-card));
  min-width: 0;
}

.tools-log-panel--notes {
  --panel-accent: var(--cat-rest);
  --panel-ink: var(--cat-rest-ink);
}

.tools-log-panel__icon-wrap {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
}

.tools-log-panel__icon-wrap--ops {
  background: color-mix(in srgb, var(--cat-ops) 16%, var(--surface-card));
  color: var(--cat-ops-ink);
}

.tools-log-panel__icon-wrap--violet {
  background: color-mix(in srgb, var(--cat-rest) 16%, var(--surface-card));
  color: var(--cat-rest-ink);
}

.tools-btn--water {
  border-color: color-mix(in srgb, var(--cat-ops) 35%, var(--tl-line));
  background: color-mix(in srgb, var(--cat-ops) 12%, var(--surface-card));
  color: var(--cat-ops-ink);
}

.tools-btn--water:hover:not(:disabled) {
  background: color-mix(in srgb, var(--cat-ops) 20%, var(--surface-card));
  border-color: color-mix(in srgb, var(--cat-ops) 55%, var(--tl-line));
}

.tools-field__label-row {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
}

.tools-energy-pill {
  padding: 0.12rem 0.5rem;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 700;
}

.tools-energy-pill--high {
  background: color-mix(in srgb, var(--tier-full) 20%, var(--accent));
  color: var(--tier-full-ink);
}

.tools-energy-pill--steady {
  background: color-mix(in srgb, var(--tier-solid) 18%, var(--surface-card));
  color: var(--tier-solid-ink);
}

.tools-energy-pill--low {
  background: color-mix(in srgb, var(--phase-morning) 20%, var(--surface-card));
  color: var(--phase-morning-ink);
}

.tools-log-panel__head,
.tools-log-stats {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.35rem 0.75rem;
}

.tools-log-panel__title {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-weight: 650;
  font-size: 0.95rem;
}

.tools-log-stats {
  font-size: 0.9rem;
  color: var(--tl-muted);
}

.tools-log-stats strong {
  color: var(--tl-ink);
  font-size: 1.2rem;
  font-variant-numeric: tabular-nums;
}

.tools-track {
  appearance: none;
  display: block;
  width: 100%;
  height: 10px;
  border: 0;
  border-radius: 999px;
  background: var(--tl-track);
  overflow: hidden;
}

.tools-track::-webkit-progress-bar {
  border-radius: 999px;
  background: var(--tl-track);
}

.tools-track::-webkit-progress-value {
  border-radius: 999px;
  background: linear-gradient(90deg, var(--cat-ops), var(--tier-full));
}

.tools-track::-moz-progress-bar {
  border-radius: 999px;
  background: linear-gradient(90deg, var(--cat-ops), var(--tier-full));
}

.tools-inputs-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
}

.tools-field {
  display: grid;
  gap: 0.35rem;
  min-width: 0;
  font-size: 0.85rem;
  font-weight: 600;
}

.tools-slider {
  width: 100%;
  min-height: 44px;
  accent-color: var(--tl-focus);
  cursor: pointer;
}

.tools-save-btn {
  justify-self: start;
}

.tools-card :is(button, input, select):focus-visible {
  outline: 2px solid var(--tl-focus);
  outline-offset: 2px;
}

@media (max-width: 680px) {
  .tools-logs-grid,
  .tools-inputs-row {
    grid-template-columns: minmax(0, 1fr);
  }

  .tools-tabs {
    width: 100%;
  }

  .tools-tab {
    flex: 1 1 auto;
    justify-content: center;
  }

  .tools-footer-actions,
  .tools-save-btn {
    width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .tools-tab,
  .tools-select,
  .tools-input,
  .tools-btn,
  .tools-speed-btn {
    transition: none;
  }
}
</style>
