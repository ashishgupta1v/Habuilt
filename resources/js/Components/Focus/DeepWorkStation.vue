<script setup>
import { computed, onMounted, onUnmounted, ref, useId, watch } from 'vue';
import { gsap } from 'gsap';
import { prefersReducedMotion } from '@/lib/calmMotion';
import {
  Check,
  ChevronDown,
  Clock,
  CloudRain,
  Coffee,
  Headphones,
  Pause,
  Play,
  Radio,
  Sparkles,
  Timer,
  Volume2,
  VolumeX,
  Waves,
  X,
  Zap,
} from 'lucide-vue-next';

const props = defineProps({
  timerState: { type: Object, default: null },
  timerLauncherDuration: { type: Number, default: 25 },
  customTimerMin: { type: Number, default: null },
  timerLauncherHabitId: { type: String, default: '' },
  timerSoundEnabled: { type: Boolean, default: true },
  timerProgressPct: { type: Number, default: 0 },
  timerElapsedFormatted: { type: String, default: '00:00' },
  timerRemainingFormatted: { type: String, default: '00:00' },
  timerLinkedHabit: { type: Object, default: null },
  timerHabitOptions: { type: Array, default: () => [] },
  currentDay: { type: Number, default: 1 },
  hasCompletedDay: { type: Function, required: true },
  soundscapeType: { type: String, default: 'off' },
  soundscapeVolume: { type: Number, default: 0.35 },
  isSoundscapePlaying: { type: Boolean, default: false },
});

const emit = defineEmits([
  'update:customTimerMin',
  'update:timerLauncherDuration',
  'update:timerLauncherHabitId',
  'update:timerSoundEnabled',
  'set-soundscape-type',
  'update-soundscape-volume',
  'toggle-soundscape-manual',
  'start-timer',
  'pause-timer',
  'resume-timer',
  'stop-timer',
  'start-break',
]);

const stationRef = ref(null);
const ringGradientId = useId();
let gsapCtx = null;
let pulseTween = null;

const PRESET_DURATIONS = [
  { minutes: 15, tag: 'Quick', tone: 'amber' },
  { minutes: 25, tag: 'Focus', tone: 'sky' },
  { minutes: 50, tag: 'Deep', tone: 'sky' },
  { minutes: 90, tag: 'Long', tone: 'violet' },
  { minutes: 120, tag: 'Full', tone: 'violet' },
];

const SOUNDSCAPES = [
  { id: 'off', name: 'Silent', desc: 'Quiet timer', tone: 'neutral', icon: Radio },
  { id: 'binaural_40hz', name: '40Hz Binaural', desc: 'Steady focus tone', tone: 'violet', icon: Headphones },
  { id: 'brown_noise', name: 'Brown Noise', desc: 'Warm low mask', tone: 'amber', icon: Waves },
  { id: 'rain', name: 'Gentle Rain', desc: 'Soft rainfall', tone: 'sky', icon: CloudRain },
];

const SOUNDSCAPE_MAP = Object.fromEntries(SOUNDSCAPES.map((item) => [item.id, item]));

const activeSoundscape = computed(() => SOUNDSCAPE_MAP[props.soundscapeType] || SOUNDSCAPES[0]);
const activeMinutes = computed(() => props.customTimerMin || props.timerLauncherDuration || 25);
const progressRounded = computed(() => Math.min(100, Math.max(0, Math.round(Number(props.timerProgressPct) || 0))));
const stationTone = computed(() => {
  if (props.timerState?.isBreak) return 'break';
  if (props.timerState?.running) return 'running';
  if (props.timerState) return 'paused';
  return 'idle';
});

onMounted(() => {
  if (prefersReducedMotion()) return;
  if (stationRef.value) {
    gsapCtx = gsap.context(() => {
      gsap.fromTo(
        stationRef.value,
        { y: 8 },
        { y: 0, duration: 0.34, ease: 'power3.out', clearProps: 'transform' },
      );
    }, stationRef.value);
  }
});

watch(() => props.timerState?.running, (isRunning) => {
  pulseTween?.kill();
  pulseTween = null;
  if (prefersReducedMotion()) return;
  if (isRunning) {
    pulseTween = gsap.to('.focus-deck__halo', {
      scale: 1.24,
      opacity: 0.72,
      duration: 1.8,
      repeat: -1,
      yoyo: true,
      ease: 'sine.inOut',
    });
  } else {
    gsap.to('.focus-deck__halo', { scale: 1, opacity: 0.28, duration: 0.35 });
  }
});

onUnmounted(() => {
  pulseTween?.kill();
  if (gsapCtx) {
    try { gsapCtx.revert(); } catch {}
  }
});
</script>

<template>
  <section
    ref="stationRef"
    class="focus-deck calm-tool"
    :class="`focus-deck--${stationTone}`"
    aria-label="Focus session timer"
  >
    <header class="focus-deck__head">
      <div class="focus-deck__title-wrap">
        <div class="focus-deck__icon-box" aria-hidden="true">
          <span class="focus-deck__halo"></span>
          <Coffee v-if="timerState?.isBreak" :size="20" class="focus-deck__icon" />
          <Timer v-else :size="20" class="focus-deck__icon" />
        </div>
        <div class="focus-deck__copy">
          <div class="focus-deck__title-row">
            <h2 class="focus-deck__title">Focus</h2>
            <span v-if="timerState" class="focus-deck__state-pill" :class="`focus-deck__state-pill--${stationTone}`">
              {{ timerState.isBreak ? 'Break' : timerState.running ? 'In focus' : 'Paused' }}
            </span>
          </div>
          <p class="focus-deck__subtitle">Set a timer for what you’re doing next.</p>
        </div>
      </div>

      <button
        v-if="timerState"
        id="focus-btn-sound"
        type="button"
        class="focus-deck__chime-btn"
        :class="{ 'is-muted': !timerSoundEnabled }"
        :aria-pressed="timerSoundEnabled"
        aria-label="Timer chime"
        @click="emit('update:timerSoundEnabled', !timerSoundEnabled)"
      >
        <Volume2 v-if="timerSoundEnabled" :size="16" aria-hidden="true" />
        <VolumeX v-else :size="16" aria-hidden="true" />
        <span>{{ timerSoundEnabled ? 'Chime' : 'Muted' }}</span>
      </button>
    </header>

    <div v-if="timerState" class="focus-deck__active">
      <div class="focus-deck__ring-wrap">
        <svg viewBox="0 0 240 240" class="focus-deck__svg" aria-hidden="true">
          <defs>
            <linearGradient :id="ringGradientId" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="var(--focus-ring-start)" />
              <stop offset="100%" stop-color="var(--focus-ring-end)" />
            </linearGradient>
          </defs>
          <circle cx="120" cy="120" r="100" class="focus-deck__ring-track" stroke-width="12" fill="none" />
          <circle
            cx="120"
            cy="120"
            r="100"
            class="focus-deck__ring-fill"
            :stroke="`url(#${ringGradientId})`"
            stroke-width="12"
            stroke-dasharray="628.32"
            :stroke-dashoffset="628.32 - (628.32 * timerProgressPct / 100)"
            transform="rotate(-90 120 120)"
            stroke-linecap="round"
            fill="none"
          />
        </svg>

        <div class="focus-deck__clock-face">
          <span class="focus-deck__clock mono-num" role="timer">{{ timerRemainingFormatted }}</span>
          <span class="focus-deck__target mono-num">{{ timerState.targetMin }} minute session</span>
          <span class="focus-deck__pct mono-num">{{ progressRounded }}% complete</span>
        </div>
      </div>

      <div class="focus-deck__linked">
        <div v-if="timerLinkedHabit" class="focus-deck__linked-pill focus-deck__linked-pill--habit">
          <Zap :size="14" aria-hidden="true" />
          <span>Linked: <strong>{{ timerLinkedHabit.name }}</strong> (+{{ timerLinkedHabit.points }}pt)</span>
        </div>
        <div v-else-if="timerState.isBreak" class="focus-deck__linked-pill focus-deck__linked-pill--break">
          <Coffee :size="14" aria-hidden="true" />
          <span>Break</span>
        </div>
        <div v-else class="focus-deck__linked-pill focus-deck__linked-pill--general">
          <Clock :size="14" aria-hidden="true" />
          <span>General focus session</span>
        </div>
      </div>

      <div v-if="timerState._autoCompleted" class="focus-deck__complete">
        <div class="focus-deck__complete-copy">
          <strong class="focus-deck__complete-title">Focus finished.</strong>
          <span class="focus-deck__complete-sub">Take a short rest before the next block.</span>
        </div>
        <div class="focus-deck__btn-row">
          <button id="focus-btn-break-5" type="button" class="focus-deck__btn focus-deck__btn--secondary" @click="emit('start-break', 5)">
            <Coffee :size="16" aria-hidden="true" />
            <span>5m Break</span>
          </button>
          <button id="focus-btn-break-15" type="button" class="focus-deck__btn focus-deck__btn--secondary" @click="emit('start-break', 15)">
            <Coffee :size="16" aria-hidden="true" />
            <span>15m Break</span>
          </button>
          <button id="focus-btn-finish" type="button" class="focus-deck__btn focus-deck__btn--primary" @click="emit('stop-timer')">
            <Check :size="16" aria-hidden="true" />
            <span>Finish &amp; Log</span>
          </button>
        </div>
      </div>

      <div v-else class="focus-deck__btn-row">
        <button id="focus-btn-resume" v-if="!timerState.running" type="button" class="focus-deck__btn focus-deck__btn--primary" @click="emit('resume-timer')">
          <Play :size="16" aria-hidden="true" />
          <span>Resume Session</span>
        </button>
        <button id="focus-btn-pause" v-if="timerState.running" type="button" class="focus-deck__btn focus-deck__btn--secondary" @click="emit('pause-timer')">
          <Pause :size="16" aria-hidden="true" />
          <span>Pause</span>
        </button>
        <button id="focus-btn-stop" type="button" class="focus-deck__btn focus-deck__btn--danger" @click="emit('stop-timer')">
          <X :size="16" aria-hidden="true" />
          <span>End Early</span>
        </button>
      </div>

      <div
        v-if="soundscapeType !== 'off'"
        class="focus-deck__sound-bar"
        :class="`focus-deck__sound-bar--${activeSoundscape.tone}`"
      >
        <div class="focus-deck__sound-status">
          <span class="focus-deck__sound-icon" :class="{ 'is-playing': isSoundscapePlaying }" aria-hidden="true">
            <component :is="activeSoundscape.icon" :size="16" />
          </span>
          <div class="focus-deck__sound-meta">
            <strong>{{ activeSoundscape.name }}</strong>
            <span>{{ isSoundscapePlaying ? 'Playing' : 'Paused' }}</span>
          </div>
        </div>
        <div class="focus-deck__sound-controls">
          <button
            type="button"
            class="focus-deck__sound-toggle"
            :class="{ 'is-active': isSoundscapePlaying }"
            @click="emit('toggle-soundscape-manual')"
          >
            {{ isSoundscapePlaying ? 'Pause' : 'Play' }}
          </button>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            :value="soundscapeVolume"
            class="focus-deck__slider"
            aria-label="Background sound volume"
            @input="emit('update-soundscape-volume', $event.target.value)"
          />
          <span class="focus-deck__vol mono-num">{{ Math.round(soundscapeVolume * 100) }}%</span>
        </div>
      </div>
    </div>

    <div v-else class="focus-deck__launcher">
      <div class="focus-deck__hero">
        <button
          id="focus-btn-start"
          type="button"
          class="focus-deck__launch-btn"
          @click="emit('start-timer', activeMinutes, timerLauncherHabitId || null)"
        >
          <Play :size="17" aria-hidden="true" />
          <span>Start {{ activeMinutes }}-minute focus</span>
        </button>

        <div class="focus-deck__quick-row" role="group" aria-label="Quick focus durations">
          <button
            v-for="quickMin in [25, 50]"
            :key="'focus-quick-' + quickMin"
            type="button"
            class="focus-deck__quick-btn"
            :class="{ 'is-active': timerLauncherDuration === quickMin && !customTimerMin }"
            :aria-pressed="timerLauncherDuration === quickMin && !customTimerMin"
            @click="emit('update:timerLauncherDuration', quickMin); emit('update:customTimerMin', null)"
          >
            <strong class="mono-num">{{ quickMin }}m</strong>
            <span>{{ quickMin === 25 ? 'Sprint' : 'Deep block' }}</span>
          </button>
        </div>
      </div>

      <details class="focus-deck__options">
        <summary>
          <span>Durations, soundscape &amp; habit ({{ activeMinutes }}m, {{ activeSoundscape.name }})</span>
          <ChevronDown :size="16" class="focus-deck__chevron" aria-hidden="true" />
        </summary>
        <div class="focus-deck__options-body">
          <div class="focus-deck__group">
        <span class="focus-deck__label">
          <Clock :size="14" aria-hidden="true" />
          <span>Duration</span>
        </span>
        <div class="focus-deck__presets" role="group" aria-label="Focus session duration">
          <button
            v-for="preset in PRESET_DURATIONS"
            :id="'focus-dur-btn-' + preset.minutes"
            :key="'focus-dur-' + preset.minutes"
            type="button"
            class="focus-deck__preset"
            :class="[
              `focus-deck__preset--${preset.tone}`,
              { 'is-active': timerLauncherDuration === preset.minutes && !customTimerMin },
            ]"
            :aria-pressed="timerLauncherDuration === preset.minutes && !customTimerMin"
            @click="emit('update:timerLauncherDuration', preset.minutes); emit('update:customTimerMin', null)"
          >
            <strong class="mono-num">{{ preset.minutes }}m</strong>
            <span>{{ preset.tag }}</span>
          </button>
        </div>
      </div>

      <div class="focus-deck__group">
        <div class="focus-deck__label-row">
          <span class="focus-deck__label">
            <Headphones :size="14" aria-hidden="true" />
            <span>Background sound</span>
          </span>
          <div v-if="soundscapeType !== 'off'" class="focus-deck__sound-inline">
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              :value="soundscapeVolume"
              class="focus-deck__slider"
              aria-label="Background sound volume"
              @input="emit('update-soundscape-volume', $event.target.value)"
            />
            <span class="focus-deck__vol mono-num">{{ Math.round(soundscapeVolume * 100) }}%</span>
            <button
              type="button"
              class="focus-deck__preview-btn"
              :class="{ 'is-active': isSoundscapePlaying }"
              @click="emit('toggle-soundscape-manual')"
            >
              {{ isSoundscapePlaying ? 'Stop' : 'Test' }}
            </button>
          </div>
        </div>

        <div class="focus-deck__sounds" role="group" aria-label="Background soundscape">
          <button
            v-for="item in SOUNDSCAPES"
            :key="item.id"
            type="button"
            class="focus-deck__sound-chip"
            :class="[
              `focus-deck__sound-chip--${item.tone}`,
              { 'is-active': soundscapeType === item.id },
            ]"
            :aria-pressed="soundscapeType === item.id"
            @click="emit('set-soundscape-type', item.id)"
          >
            <component :is="item.icon" :size="15" class="focus-deck__sound-chip-icon" aria-hidden="true" />
            <span class="focus-deck__sound-chip-text">
              <strong>{{ item.name }}</strong>
              <small>{{ item.desc }}</small>
            </span>
          </button>
        </div>
      </div>

      <div class="focus-deck__options-row">
            <label class="focus-deck__field" for="focus-custom-input">
              <span>Custom duration (minutes)</span>
              <input
                id="focus-custom-input"
                :value="customTimerMin"
                type="number"
                min="1"
                max="300"
                placeholder="e.g. 35"
                class="focus-deck__input mono-num"
                @input="emit('update:customTimerMin', $event.target.value ? Number($event.target.value) : null)"
              />
            </label>
            <div class="focus-deck__field">
              <span>Completion alert</span>
              <button
                type="button"
                class="focus-deck__chime-btn focus-deck__chime-btn--wide"
                :class="{ 'is-muted': !timerSoundEnabled }"
                :aria-pressed="timerSoundEnabled"
                aria-label="Timer chime"
                @click="emit('update:timerSoundEnabled', !timerSoundEnabled)"
              >
                <Volume2 v-if="timerSoundEnabled" :size="16" aria-hidden="true" />
                <VolumeX v-else :size="16" aria-hidden="true" />
                <span>{{ timerSoundEnabled ? 'Chime on' : 'Chime off' }}</span>
              </button>
            </div>
          </div>

          <label class="focus-deck__field" for="focus-select-habit">
            <span class="focus-deck__label">
              <Sparkles :size="14" aria-hidden="true" />
              <span>Link habit (auto-completes when session finishes)</span>
            </span>
            <select
              id="focus-select-habit"
              :value="timerLauncherHabitId"
              class="focus-deck__select"
              @change="emit('update:timerLauncherHabitId', $event.target.value)"
            >
              <option value="">General focus session (no habit linked)</option>
              <option v-for="h in timerHabitOptions" :key="'focus-opt-' + h.id" :value="h.id">
                {{ hasCompletedDay(h, currentDay) ? 'Kept: ' : 'Open: ' }}{{ h.name }} (+{{ h.points }} pt{{ h.points !== 1 ? 's' : '' }})
              </option>
            </select>
          </label>
        </div>
      </details>
    </div>
  </section>
</template>

<style scoped>
.focus-deck {
  --focus-accent: var(--cat-work);
  --focus-ink: var(--cat-work-ink);
  --focus-ring-start: var(--cat-work);
  --focus-ring-end: var(--tier-full);
  display: grid;
  gap: 20px;
  padding: clamp(16px, 3vw, 24px);
  border: 1px solid color-mix(in srgb, var(--focus-accent) 24%, var(--surface-border));
  border-radius: 20px;
  background: linear-gradient(
    145deg,
    var(--surface-card),
    color-mix(in srgb, var(--focus-accent) 7%, var(--surface-card)) 55%,
    color-mix(in srgb, var(--accent) 14%, var(--surface-card))
  );
  color: var(--text-primary);
}

.focus-deck--break {
  --focus-accent: var(--tier-full);
  --focus-ink: var(--tier-full-ink);
  --focus-ring-start: var(--phase-morning);
  --focus-ring-end: var(--tier-full);
}

.focus-deck__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.focus-deck__title-wrap {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.focus-deck__icon-box {
  position: relative;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--focus-accent) 16%, var(--surface-card));
  color: var(--focus-ink);
  flex-shrink: 0;
}

.focus-deck__halo {
  position: absolute;
  inset: -4px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--focus-accent) 28%, transparent);
  opacity: 0.25;
  pointer-events: none;
}

.focus-deck__icon {
  position: relative;
  z-index: 1;
}

.focus-deck__copy {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.focus-deck__title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.focus-deck__title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.25rem;
  font-weight: 800;
  letter-spacing: -0.02em;
  text-wrap: balance;
}

.focus-deck__state-pill {
  padding: 4px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--focus-accent) 16%, var(--surface-card));
  color: var(--focus-ink);
  font-size: 0.75rem;
  font-weight: 700;
}

.focus-deck__state-pill--running {
  background: color-mix(in srgb, var(--tier-full) 20%, var(--accent));
  color: var(--tier-full-ink);
}

.focus-deck__state-pill--paused {
  background: color-mix(in srgb, var(--phase-morning) 20%, var(--surface-card));
  color: var(--phase-morning-ink);
}

.focus-deck__subtitle {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.focus-deck__chime-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--surface-line);
  border-radius: 999px;
  background: var(--surface-card);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.85rem;
  font-weight: 650;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.12s var(--spring-smooth);
}

.focus-deck__chime-btn--wide {
  width: 100%;
  justify-content: flex-start;
  border-radius: 12px;
}

.focus-deck__chime-btn:hover {
  border-color: var(--text-primary);
  background: var(--page-bg);
}

.focus-deck__chime-btn:active {
  transform: scale(0.97);
}

.focus-deck__chime-btn.is-muted {
  background: var(--surface-wash);
  color: var(--text-secondary);
}

.focus-deck__active,
.focus-deck__launcher {
  display: grid;
  gap: 16px;
}

.focus-deck__active {
  justify-items: center;
}

.focus-deck__ring-wrap {
  position: relative;
  width: 212px;
  height: 212px;
  display: grid;
  place-items: center;
}

.focus-deck__svg {
  width: 100%;
  height: 100%;
}

.focus-deck__ring-track {
  stroke: color-mix(in srgb, var(--surface-line) 78%, var(--page-bg));
}

.focus-deck__ring-fill {
  transition: stroke-dashoffset 0.3s ease-out;
}

.focus-deck__clock-face {
  position: absolute;
  display: grid;
  justify-items: center;
  gap: 4px;
  text-align: center;
}

.focus-deck__clock {
  font-family: var(--font-display);
  font-size: 2.35rem;
  font-weight: 800;
  letter-spacing: -0.03em;
  line-height: 1;
}

.focus-deck__target {
  color: var(--text-secondary);
  font-size: 0.78rem;
  font-weight: 600;
}

.focus-deck__pct {
  padding: 4px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--focus-accent) 14%, var(--surface-card));
  color: var(--focus-ink);
  font-size: 0.74rem;
  font-weight: 700;
}

.focus-deck__linked {
  display: flex;
  justify-content: center;
  width: 100%;
}

.focus-deck__linked-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border: 1px solid var(--surface-line);
  border-radius: 999px;
  background: var(--surface-card);
  color: var(--text-primary);
  font-size: 0.84rem;
}

.focus-deck__linked-pill--habit {
  border-color: color-mix(in srgb, var(--cat-work) 40%, var(--surface-line));
  background: color-mix(in srgb, var(--cat-work) 10%, var(--surface-card));
  color: var(--cat-work-ink);
}

.focus-deck__linked-pill--break {
  border-color: color-mix(in srgb, var(--tier-full) 40%, var(--surface-line));
  background: color-mix(in srgb, var(--tier-full) 14%, var(--surface-card));
  color: var(--tier-full-ink);
}

.focus-deck__complete {
  display: grid;
  justify-items: center;
  gap: 12px;
  width: 100%;
}

.focus-deck__complete-copy {
  display: grid;
  gap: 4px;
  text-align: center;
}

.focus-deck__complete-title {
  color: var(--tier-full-ink);
  font-size: 1.05rem;
}

.focus-deck__complete-sub {
  color: var(--text-secondary);
  font-size: 0.85rem;
}

.focus-deck__btn-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  width: 100%;
}

.focus-deck__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid var(--surface-line);
  border-radius: 999px;
  background: var(--surface-card);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 700;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.12s var(--spring-smooth);
}

.focus-deck__btn:hover:not(:disabled) {
  border-color: var(--text-primary);
  background: var(--page-bg);
}

.focus-deck__btn:active:not(:disabled) {
  transform: scale(0.96);
}

.focus-deck__btn:disabled {
  background: var(--surface-wash);
  border-color: var(--surface-border);
  color: color-mix(in srgb, var(--text-secondary) 55%, var(--page-bg));
  cursor: not-allowed;
}

.focus-deck__btn--primary {
  background: var(--accent);
  border-color: color-mix(in srgb, var(--semantic-success) 42%, var(--surface-line));
  color: var(--text-primary);
}

.focus-deck__btn--primary:hover:not(:disabled) {
  background: color-mix(in srgb, var(--tier-full) 18%, var(--accent));
}

.focus-deck__btn--danger {
  background: color-mix(in srgb, var(--danger) 10%, var(--surface-card));
  border-color: color-mix(in srgb, var(--danger) 35%, var(--surface-line));
  color: color-mix(in srgb, var(--text-primary) 28%, var(--danger));
}

.focus-deck__btn--danger:hover:not(:disabled) {
  background: color-mix(in srgb, var(--danger) 16%, var(--surface-card));
  border-color: var(--danger);
}

.focus-deck__group {
  display: grid;
  gap: 8px;
}

.focus-deck__label-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.focus-deck__label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--text-secondary);
  font-size: 0.8125rem;
  font-weight: 700;
}

.focus-deck__presets {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}

.focus-deck__preset {
  --preset-accent: var(--cat-work);
  --preset-ink: var(--cat-work-ink);
  display: grid;
  place-items: center;
  gap: 4px;
  min-height: 52px;
  padding: 8px 4px;
  border: 1px solid var(--surface-line);
  border-radius: 12px;
  background: var(--surface-card);
  color: var(--text-primary);
  font: inherit;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.12s var(--spring-smooth);
}

.focus-deck__preset--amber {
  --preset-accent: var(--phase-morning);
  --preset-ink: var(--phase-morning-ink);
}

.focus-deck__preset--sky {
  --preset-accent: var(--cat-work);
  --preset-ink: var(--cat-work-ink);
}

.focus-deck__preset--violet {
  --preset-accent: var(--cat-rest);
  --preset-ink: var(--cat-rest-ink);
}

.focus-deck__preset strong {
  font-size: 0.98rem;
  font-weight: 800;
  line-height: 1;
}

.focus-deck__preset span {
  font-size: 0.72rem;
  color: var(--text-secondary);
  font-weight: 600;
}

.focus-deck__preset:hover {
  border-color: color-mix(in srgb, var(--preset-accent) 55%, var(--surface-line));
  background: color-mix(in srgb, var(--preset-accent) 10%, var(--surface-card));
}

.focus-deck__preset:active {
  transform: scale(0.96);
}

.focus-deck__preset.is-active {
  border-color: color-mix(in srgb, var(--preset-accent) 62%, var(--surface-line));
  background: color-mix(in srgb, var(--preset-accent) 18%, var(--surface-card));
  color: var(--preset-ink);
}

.focus-deck__preset.is-active span {
  color: var(--preset-ink);
}

.focus-deck__sounds {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.focus-deck__sound-chip {
  --sc-accent: var(--semantic-success);
  --sc-ink: var(--text-primary);
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 48px;
  padding: 8px 12px;
  border: 1px solid var(--surface-line);
  border-radius: 12px;
  background: var(--surface-card);
  color: var(--text-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.12s var(--spring-smooth);
}

.focus-deck__sound-chip--neutral {
  --sc-accent: var(--semantic-success);
  --sc-ink: var(--text-primary);
}

.focus-deck__sound-chip--violet {
  --sc-accent: var(--cat-rest);
  --sc-ink: var(--cat-rest-ink);
}

.focus-deck__sound-chip--amber {
  --sc-accent: var(--phase-morning);
  --sc-ink: var(--phase-morning-ink);
}

.focus-deck__sound-chip--sky {
  --sc-accent: var(--cat-ops);
  --sc-ink: var(--cat-ops-ink);
}

.focus-deck__sound-chip-icon {
  color: var(--sc-ink);
  flex-shrink: 0;
}

.focus-deck__sound-chip-text {
  display: grid;
  min-width: 0;
}

.focus-deck__sound-chip-text strong {
  font-size: 0.85rem;
  font-weight: 700;
  line-height: 1.2;
}

.focus-deck__sound-chip-text small {
  color: var(--text-secondary);
  font-size: 0.74rem;
}

.focus-deck__sound-chip:hover {
  border-color: color-mix(in srgb, var(--sc-accent) 50%, var(--surface-line));
  background: color-mix(in srgb, var(--sc-accent) 9%, var(--surface-card));
}

.focus-deck__sound-chip:active {
  transform: scale(0.97);
}

.focus-deck__sound-chip.is-active {
  border-color: color-mix(in srgb, var(--sc-accent) 58%, var(--surface-line));
  background: color-mix(in srgb, var(--sc-accent) 18%, var(--surface-card));
  color: var(--sc-ink);
}

.focus-deck__sound-inline,
.focus-deck__sound-controls {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.focus-deck__slider {
  width: 96px;
  min-height: 32px;
  accent-color: var(--focus-accent);
  cursor: pointer;
}

.focus-deck__vol {
  color: var(--text-secondary);
  font-size: 0.78rem;
  font-weight: 650;
}

.focus-deck__preview-btn,
.focus-deck__sound-toggle {
  min-height: 36px;
  padding: 0 12px;
  border: 1px solid var(--surface-line);
  border-radius: 999px;
  background: var(--surface-card);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
  transition: background-color 0.15s ease, transform 0.12s var(--spring-smooth);
}

.focus-deck__preview-btn.is-active,
.focus-deck__sound-toggle.is-active {
  background: var(--accent);
  border-color: color-mix(in srgb, var(--semantic-success) 45%, var(--surface-line));
}

.focus-deck__preview-btn:active,
.focus-deck__sound-toggle:active {
  transform: scale(0.95);
}

.focus-deck__sound-bar {
  --bar-accent: var(--cat-ops);
  --bar-ink: var(--cat-ops-ink);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  padding: 12px;
  border: 1px solid color-mix(in srgb, var(--bar-accent) 34%, var(--surface-line));
  border-radius: 14px;
  background: color-mix(in srgb, var(--bar-accent) 10%, var(--surface-card));
  box-sizing: border-box;
}

.focus-deck__sound-bar--violet {
  --bar-accent: var(--cat-rest);
  --bar-ink: var(--cat-rest-ink);
}

.focus-deck__sound-bar--amber {
  --bar-accent: var(--phase-morning);
  --bar-ink: var(--phase-morning-ink);
}

.focus-deck__sound-status {
  display: flex;
  align-items: center;
  gap: 8px;
}

.focus-deck__sound-icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--bar-accent) 18%, var(--surface-card));
  color: var(--bar-ink);
}

.focus-deck__sound-meta {
  display: grid;
}

.focus-deck__sound-meta strong {
  font-size: 0.86rem;
}

.focus-deck__sound-meta span {
  color: var(--text-secondary);
  font-size: 0.74rem;
}

.focus-deck__launch-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  min-height: 48px;
  padding: 0 20px;
  border: 1px solid color-mix(in srgb, var(--semantic-success) 42%, var(--surface-line));
  border-radius: 14px;
  background: linear-gradient(
    135deg,
    var(--accent),
    color-mix(in srgb, var(--tier-full) 24%, var(--accent))
  );
  color: var(--text-primary);
  font: inherit;
  font-size: 0.96rem;
  font-weight: 800;
  cursor: pointer;
  transition: transform 0.14s var(--spring-smooth), box-shadow 0.16s ease;
}

.focus-deck__launch-btn:hover {
  transform: translateY(-1px);
  box-shadow: var(--card-elev-1);
}

.focus-deck__launch-btn:active {
  transform: scale(0.985);
}

.focus-deck__options {
  border-top: 1px solid var(--surface-line);
  padding-top: 4px;
}

.focus-deck__options summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 44px;
  padding: 8px 0;
  color: var(--text-secondary);
  font-size: 0.875rem;
  font-weight: 650;
  list-style: none;
  cursor: pointer;
}

.focus-deck__options summary::-webkit-details-marker {
  display: none;
}

.focus-deck__chevron {
  transition: transform 0.16s ease;
}

.focus-deck__options[open] .focus-deck__chevron {
  transform: rotate(180deg);
}

.focus-deck__options-body {
  display: grid;
  gap: 12px;
  padding-top: 8px;
}

.focus-deck__options-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.focus-deck__field {
  display: grid;
  gap: 8px;
  min-width: 0;
  color: var(--text-primary);
  font-size: 0.82rem;
  font-weight: 650;
}

.focus-deck__input,
.focus-deck__select {
  box-sizing: border-box;
  width: 100%;
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid var(--surface-line);
  border-radius: 12px;
  background: var(--surface-card);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.9rem;
}

.focus-deck__hero {
  display: grid;
  gap: 10px;
}

.focus-deck__quick-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.focus-deck__quick-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid var(--surface-line);
  border-radius: 12px;
  background: var(--surface-panel);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease, transform 0.12s ease;
}

.focus-deck__quick-btn:hover {
  border-color: var(--focus-border);
  background: var(--focus-tint-strong);
}

.focus-deck__quick-btn:active {
  transform: scale(0.985);
}

.focus-deck__quick-btn.is-active {
  border-color: var(--focus-border);
  background: var(--focus-tint-strong);
  box-shadow: inset 0 0 0 1px var(--focus-border);
}

.focus-deck__quick-btn strong {
  font-weight: 700;
}

.focus-deck__quick-btn span {
  color: var(--text-secondary);
  font-size: 0.8rem;
}

.focus-deck :is(button, summary, input, select):focus-visible {
  outline: 2px solid var(--semantic-success);
  outline-offset: 2px;
}

@media (max-width: 560px) {
  .focus-deck__presets {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .focus-deck__sounds,
  .focus-deck__options-row {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .focus-deck__chime-btn,
  .focus-deck__ring-fill,
  .focus-deck__btn,
  .focus-deck__preset,
  .focus-deck__sound-chip,
  .focus-deck__preview-btn,
  .focus-deck__sound-toggle,
  .focus-deck__launch-btn,
  .focus-deck__quick-btn,
  .focus-deck__chevron {
    transition: none;
  }
}
</style>
