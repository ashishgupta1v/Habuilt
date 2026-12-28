<script setup>
import { ref, computed, onMounted, onUnmounted, useId, watch } from 'vue';
import {
  Sparkles,
  Zap,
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
  displayName: { type: String, default: 'You' },
  dayTypeLabel: { type: String, default: 'Home' },
  currentDay: { type: Number, default: 1 },
  todayPoints: { type: Number, default: 0 },
  todayHabits: { type: Array, default: () => [] },
  allHabits: { type: Array, default: () => [] },
  systemStreak: { type: Object, default: () => ({ current: 0, best: 0 }) },
  hasCompletedDay: { type: Function, required: true },
  biomarkers: { type: Object, default: () => ({ stiffnessMin: 0, energyRating: 8, note: '' }) },
  hydrationMl: { type: Number, default: 0 },
  tierThresholds: { type: Object, default: () => ({ floor: 4, half: 8, full: 15, target: 15 }) },
  weekCompletedCount: { type: Number, default: null },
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
  { id: 'biometrics', label: 'Water & notes', icon: Droplets },
];
const activeToolTab = ref('briefing');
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

const selectedPersonaKey = ref('clear');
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
  activeToolTab.value = toolTabs[next].id;
  buttons[next].focus();
}

const resolvedWeekCompletedCount = computed(() => {
  if (typeof props.weekCompletedCount === 'number' && Number.isFinite(props.weekCompletedCount)) {
    return Math.max(0, props.weekCompletedCount);
  }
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
    weekCompletedCount: resolvedWeekCompletedCount.value,
  });
};

watch(
  () => [props.todayHabits, props.allHabits, props.currentDay, resolvedWeekCompletedCount.value, now.value],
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
  if (h >= 5 && h < 12) {
    return {
      title: 'Morning',
      tone: 'amber',
      time: '05:00 – 12:00',
      icon: Sun,
      advice: 'Start with the first habit on today’s list.',
    };
  }
  if (h >= 12 && h < 14) {
    return {
      title: 'Midday pause',
      tone: 'amber',
      time: '12:00 – 14:00',
      icon: Coffee,
      advice: 'Take a short midday pause, then continue with the next habit.',
    };
  }
  if (h >= 14 && h < 18) {
    return {
      title: 'Afternoon',
      tone: 'sky',
      time: '14:00 – 18:00',
      icon: Zap,
      advice: 'Work through any habits still open this afternoon.',
    };
  }
  if (h >= 18 && h < 22) {
    return {
      title: 'Evening',
      tone: 'violet',
      time: '18:00 – 22:00',
      icon: Heart,
      advice: 'Wrap up the habits you want to keep today.',
    };
  }
  return {
    title: 'Quiet hours',
    tone: 'violet',
    time: '22:00 – 05:00',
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
    directive: `This week: ${resolvedWeekCompletedCount.value} completed.`,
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

const hydrationPercent = computed(() => Math.min(100, Math.round((localHydration.value / 2000) * 100)));

const addHydration = (amount) => {
  localHydration.value = Math.max(0, localHydration.value + amount);
  emit('update-hydration', localHydration.value);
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
  const tLight = props.tierThresholds?.floor ?? 4;
  const tSolid = props.tierThresholds?.half ?? 8;
  const tFull = props.tierThresholds?.full ?? 15;
  const text = `### Habuilt daily check-in (${now.value.toLocaleDateString()})
- User: ${props.displayName}
- Day type: ${props.dayTypeLabel}
- Daily points: ${props.todayPoints}/${tFull} pts (Light ${tLight}, Solid ${tSolid})
- Streak: ${props.systemStreak.current} days (Best: ${props.systemStreak.best})
- Window: ${dayPartWindow.value.title} (${dayPartWindow.value.time})
- Optional notes: Rest/discomfort ${localStiffness.value} min, Self-reported energy ${localEnergy.value}/10, Water ${localHydration.value} ml
- Kept habits: ${props.todayHabits.filter((h) => props.hasCompletedDay(h, props.currentDay)).map((h) => h.name).join(', ') || 'None yet'}
- Open habits: ${props.todayHabits.filter((h) => !props.hasCompletedDay(h, props.currentDay)).map((h) => h.name).join(', ') || 'None'}

Please summarize the habits I kept and the ones still open. Suggest three small adjustments for tomorrow.`;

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
  <section class="tools-card calm-tool" aria-label="Audio summary & backups">
    <header class="tools-head">
      <div>
        <h2 class="tools-title">Tools &amp; audio</h2>
        <p class="tools-sub">Audio summary, optional water or comfort notes, and account backup.</p>
      </div>
      <div class="tools-tabs" role="tablist" aria-label="Tool views" @keydown="navigateTabs">
        <button
          v-for="tab in toolTabs"
          :id="tabGroupId + '-tab-' + tab.id"
          :key="tab.id"
          type="button"
          role="tab"
          class="tools-tab"
          :class="[`tools-tab--${tab.id}`, { 'tools-tab--active': activeToolTab === tab.id }]"
          :aria-selected="activeToolTab === tab.id"
          :aria-controls="tabGroupId + '-panel-' + tab.id"
          :tabindex="activeToolTab === tab.id ? 0 : -1"
          @click="activeToolTab = tab.id"
        >
          <component :is="tab.icon" :size="15" class="tools-tab__icon" aria-hidden="true" />
          <span>{{ tab.label }}</span>
        </button>
      </div>
    </header>

    <div
      v-if="activeToolTab === 'briefing'"
      :id="tabGroupId + '-panel-briefing'"
      class="tools-pane"
      role="tabpanel"
      :aria-labelledby="tabGroupId + '-tab-briefing'"
      tabindex="0"
    >
      <div class="tools-window" :class="`tools-window--${dayPartWindow.tone}`">
        <div class="tools-window__title">
          <span class="tools-window__icon-wrap" aria-hidden="true">
            <component :is="dayPartWindow.icon" :size="16" class="tools-accent-icon" />
          </span>
          <strong>{{ dayPartWindow.title }}</strong>
          <span class="tools-window__time mono-num">{{ dayPartWindow.time }}</span>
        </div>
        <p class="tools-window__advice">{{ dayPartWindow.advice }}</p>
      </div>

      <div id="insights-audio-card" class="tools-audio">
        <div class="tools-audio__head">
          <div>
            <h3 class="tools-subhead">Today’s audio summary</h3>
            <p class="tools-sub">Spoken summary from your checked-in habits.</p>
          </div>
          <div class="tools-audio__controls">
            <select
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
              type="button"
              class="tools-btn tools-btn--primary"
              @click="toggleAudioBriefing"
            >
              <Pause v-if="isAudioPlaying && !isAudioPaused" :size="16" aria-hidden="true" />
              <Play v-else :size="16" aria-hidden="true" />
              <span>
                {{ isAudioPlaying && !isAudioPaused ? 'Pause summary' : isAudioPlaying && isAudioPaused ? 'Resume summary' : 'Play audio summary' }}
              </span>
            </button>
            <button
              v-if="isAudioPlaying"
              type="button"
              class="tools-btn tools-btn--icon"
              aria-label="Stop summary"
              title="Stop summary"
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

        <div class="tools-transcript">
          <div class="tools-transcript__head">
            <Volume2 :size="15" class="tools-accent-icon" aria-hidden="true" />
            <strong>{{ summaryBriefing.headline }}</strong>
          </div>
          <p class="tools-transcript__body">{{ summaryBriefing.directive }}</p>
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
        <div class="tools-log-panel tools-log-panel--hydration">
          <div class="tools-log-panel__head">
            <span class="tools-log-panel__title">
              <span class="tools-log-panel__icon-wrap tools-log-panel__icon-wrap--ops" aria-hidden="true">
                <Droplets :size="16" />
              </span>
              <span>Optional water log</span>
            </span>
            <span class="tools-log-panel__target mono-num">
              Reference 2,000 ml
            </span>
          </div>

          <progress
            id="hydration-track-bar"
            class="tools-track"
            :value="hydrationPercent"
            max="100"
            aria-label="Optional daily water log"
          />

          <div class="tools-log-stats">
            <strong class="mono-num">{{ localHydration }} ml</strong>
            <span class="mono-num">{{ hydrationPercent }}%</span>
          </div>

          <div class="tools-hydration-actions">
            <button type="button" class="tools-btn tools-btn--water" @click="addHydration(250)">
              +250 ml
            </button>
            <button type="button" class="tools-btn tools-btn--water" @click="addHydration(500)">
              +500 ml
            </button>
            <button
              type="button"
              class="tools-btn"
              :disabled="localHydration <= 0"
              @click="addHydration(-250)"
            >
              Undo
            </button>
          </div>
        </div>

        <div class="tools-log-panel tools-log-panel--notes">
          <div class="tools-log-panel__head">
            <span class="tools-log-panel__title">
              <span class="tools-log-panel__icon-wrap tools-log-panel__icon-wrap--violet" aria-hidden="true">
                <Activity :size="16" />
              </span>
              <span>Optional notes</span>
            </span>
            <span class="tools-log-panel__target mono-num">
              Only for you
            </span>
          </div>

          <div class="tools-inputs-row">
            <label class="tools-field" for="input-bio-stiffness">
              <span>Discomfort / stiffness (min)</span>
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
                <span>Self-reported energy</span>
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
              placeholder="e.g. steady walk, felt rested after lunch"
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
  display: grid;
  gap: 1.1rem;
  margin-top: 0.25rem;
  padding: 1rem 0 0;
  border: 0;
  border-top: 1px solid var(--hairline);
  border-radius: 0;
  background: transparent;
  color: var(--ink-1);
  font-family: var(--font-base);
}

.tools-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 1rem;
}

.tools-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.125rem;
  font-weight: 650;
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: var(--ink-1);
  min-width: 0;
}

.tools-subhead {
  margin: 0;
  font-family: var(--font-display);
  font-size: 0.98rem;
  font-weight: 650;
  line-height: 1.25;
  color: var(--ink-1);
}

.tools-sub,
.tools-window__advice,
.tools-transcript__body,
.tools-transcript__focus {
  margin: 0.25rem 0 0;
  color: var(--ink-2);
  font-size: 0.85rem;
  line-height: 1.45;
}

.tools-tabs {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 3px;
  border: 1px solid var(--hairline);
  border-radius: 12px;
  background: var(--surface-2);
}

.tools-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid transparent;
  border-radius: 9px;
  background: transparent;
  color: var(--ink-2);
  font: inherit;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease;
}

.tools-tab__icon {
  color: currentColor;
}

.tools-tab:hover:not(.tools-tab--active) {
  color: var(--ink-1);
}

.tools-tab--active {
  background: var(--accent-lime);
  border-color: var(--accent-olive-border);
  color: var(--accent-ink);
  font-weight: 650;
}

.tools-pane {
  display: grid;
  gap: 1rem;
}

.tools-window,
.tools-transcript {
  padding: 0.85rem 0;
  border: 0;
  border-top: 1px solid var(--hairline);
  border-radius: 0;
  background: transparent;
}

.tools-window__icon-wrap {
  display: inline-grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: var(--surface-2);
  color: var(--accent-olive);
}

.tools-window__title,
.tools-transcript__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  color: var(--ink-1);
}

.tools-window__time,
.tools-log-panel__target {
  color: var(--ink-3);
  font-family: var(--font-mono);
  font-size: 0.78rem;
  font-weight: 550;
  font-variant-numeric: tabular-nums;
}

.tools-accent-icon {
  color: var(--accent-olive);
  flex-shrink: 0;
}

.tools-audio {
  display: grid;
  gap: 0.85rem;
  padding-top: 0.85rem;
  border-top: 1px solid var(--hairline);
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
  gap: 8px;
}

.tools-select,
.tools-input {
  box-sizing: border-box;
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid var(--hairline-strong);
  border-radius: var(--radius-row);
  background: var(--canvas);
  color: var(--ink-1);
  font: inherit;
  font-size: 0.9rem;
  transition: border-color 0.14s ease;
}

.tools-input::placeholder {
  color: var(--ink-3);
}

.tools-btn,
.tools-speed-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid var(--hairline-strong);
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--ink-1);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease;
}

.tools-btn--icon {
  min-width: 44px;
  padding: 0;
}

.tools-btn:hover:not(:disabled),
.tools-speed-btn:hover:not(:disabled) {
  background: var(--canvas);
}

.tools-btn:disabled,
.tools-speed-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.tools-btn--primary,
.tools-speed-btn--active {
  background: var(--accent-lime);
  border-color: var(--accent-olive-border);
  color: var(--accent-ink);
  font-weight: 650;
}

.tools-logs-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.5rem;
  padding-top: 0.85rem;
  border-top: 1px solid var(--hairline);
}

.tools-log-panel {
  display: grid;
  align-content: start;
  gap: 0.85rem;
  padding: 0;
  border: 0;
  background: transparent;
  min-width: 0;
}

.tools-log-panel__icon-wrap {
  display: inline-grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: var(--surface-2);
  color: var(--accent-olive);
}

.tools-btn--water {
  background: var(--surface-2);
  border-color: var(--hairline-strong);
  color: var(--ink-1);
}

.tools-field__label-row {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.tools-energy-pill {
  padding: 2px 8px;
  border-radius: 999px;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  font-weight: 650;
}

.tools-energy-pill--high {
  background: var(--accent-lime);
  color: var(--accent-ink);
}

.tools-energy-pill--steady {
  background: var(--surface-2);
  color: var(--ink-1);
}

.tools-energy-pill--low {
  background: var(--surface-2);
  color: var(--ink-2);
}

.tools-log-panel__head,
.tools-log-stats {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px 12px;
}

.tools-log-panel__title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-weight: 650;
  font-size: 0.94rem;
  color: var(--ink-1);
}

.tools-log-stats {
  font-family: var(--font-mono);
  font-size: 0.85rem;
  color: var(--ink-3);
}

.tools-log-stats strong {
  color: var(--ink-1);
  font-size: 1.2rem;
  font-variant-numeric: tabular-nums;
}

.tools-track {
  appearance: none;
  display: block;
  width: 100%;
  height: 6px;
  border: 0;
  border-radius: 999px;
  background: var(--hairline);
  overflow: hidden;
}

.tools-track::-webkit-progress-bar {
  border-radius: 999px;
  background: var(--hairline);
}

.tools-track::-webkit-progress-value {
  border-radius: 999px;
  background: var(--accent-olive);
}

.tools-track::-moz-progress-bar {
  border-radius: 999px;
  background: var(--accent-olive);
}

.tools-inputs-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.tools-field {
  display: grid;
  gap: 6px;
  min-width: 0;
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--ink-1);
}

.tools-slider {
  width: 100%;
  min-height: 44px;
  accent-color: var(--accent-olive);
  cursor: pointer;
}

.tools-save-btn {
  justify-self: start;
}

.tools-card :is(button, input, select):focus-visible {
  outline: 2px solid var(--ink-1);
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
