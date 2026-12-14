<script setup>
import { ref, onMounted, onUnmounted, watch } from 'vue';
import { gsap } from 'gsap';
import { prefersReducedMotion } from '@/lib/calmMotion';
import {
  Timer,
  Play,
  Pause,
  X,
  Check,
  Coffee,
  Volume2,
  VolumeX,
  Sparkles,
  Zap,
  Clock,
  Waves,
  Headphones,
  CloudRain,
  ChevronDown,
  Radio,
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
let gsapCtx = null;
let pulseTween = null;

onMounted(() => {
  if (prefersReducedMotion()) return;
  if (stationRef.value) {
    gsapCtx = gsap.context(() => {
      gsap.fromTo(
        stationRef.value,
        { y: 8 },
        { y: 0, duration: 0.34, ease: 'power3.out', clearProps: 'transform' }
      );
    }, stationRef.value);
  }
});

watch(() => props.timerState?.running, (isRunning) => {
  if (isRunning) {
    pulseTween = gsap.to('.focus-station-icon-halo', {
      scale: 1.25,
      opacity: 0.75,
      duration: 1.8,
      repeat: -1,
      yoyo: true,
      ease: 'sine.inOut'
    });
  } else {
    pulseTween?.kill();
    gsap.to('.focus-station-icon-halo', { scale: 1, opacity: 0.3, duration: 0.4 });
  }
});

onUnmounted(() => {
  if (pulseTween) pulseTween.kill();
  if (gsapCtx) {
    try { gsapCtx.revert(); } catch {}
  }
});
</script>

<template>
  <section class="card card--focus-station calm-tool" ref="stationRef">
    <!-- Header Bar -->
    <div class="focus-station-header">
      <div class="focus-station-header__left">
        <div class="focus-station-brand-icon">
          <div class="focus-station-icon-halo"></div>
          <Timer class="icon-md icon-focus-gold focus-station-pulse-icon" />
        </div>
        <div class="focus-station-heading">
          <div class="focus-station-title-row">
            <h2 class="focus-station-title">Focus</h2>
          </div>
          <p class="focus-station-subtitle">Set a timer for what you’re doing next.</p>
        </div>
      </div>
      <button
        v-if="timerState"
        id="focus-btn-sound"
        type="button"
        class="focus-station-sound-toggle"
        :class="{ 'focus-station-sound-toggle--muted': !timerSoundEnabled }"
        @click="emit('update:timerSoundEnabled', !timerSoundEnabled)"
        :aria-pressed="timerSoundEnabled"
        aria-label="Timer chime"
      >
        <Volume2 v-if="timerSoundEnabled" class="icon-xs" />
        <VolumeX v-else class="icon-xs" />
        <span>{{ timerSoundEnabled ? 'Chime' : 'Muted' }}</span>
      </button>
    </div>

    <!-- Active Timer View -->
    <div v-if="timerState" class="focus-station-active-view">
      <!-- Grand Circular Ring -->
      <div class="focus-station-ring-container">
        <svg viewBox="0 0 240 240" class="focus-station-svg" aria-hidden="true">
          <!-- Background track -->
          <circle cx="120" cy="120" r="100" class="focus-ring-track" stroke-width="12" fill="none" />
          <!-- Animated Progress track -->
          <circle
            cx="120"
            cy="120"
            r="100"
            class="focus-ring-fill"
            stroke="#607630"
            stroke-width="12"
            stroke-dasharray="628.32"
            :stroke-dashoffset="628.32 - (628.32 * timerProgressPct / 100)"
            transform="rotate(-90 120 120)"
            stroke-linecap="round"
            fill="none"
          />
        </svg>

        <!-- Center Clock Face -->
        <div class="focus-station-center-content">
          <span class="focus-station-clock mono-num" role="timer">{{ timerRemainingFormatted }}</span>
          <span class="focus-station-target mono-num">{{ timerState.targetMin }} minute session</span>
        </div>
      </div>

      <!-- Linked Habit Info Badge -->
      <div class="focus-station-linked-info">
        <div v-if="timerLinkedHabit" class="focus-station-linked-chip">
          <Zap class="icon-xs icon-focus-gold" />
          <span>Linked: <strong>{{ timerLinkedHabit.name }}</strong> (+{{ timerLinkedHabit.points }}pt)</span>
        </div>
        <div v-else-if="timerState.isBreak" class="focus-station-linked-chip focus-station-linked-chip--break">
          <Coffee class="icon-xs" />
          <span>Break</span>
        </div>
        <div v-else class="focus-station-linked-chip focus-station-linked-chip--general">
          <Clock class="icon-xs" />
          <span>No habit linked</span>
        </div>
      </div>

      <!-- Controls Row -->
      <div v-if="timerState._autoCompleted" class="focus-station-actions-bar focus-station-actions-bar--complete">
        <div class="focus-station-complete-msg">
          <span class="focus-station-complete-title">Focus finished.</span>
          <span class="focus-station-complete-sub">Take a short rest before the next block.</span>
        </div>
        <div class="focus-station-btn-group">
          <button id="focus-btn-break-5" type="button" class="btn btn--secondary focus-station-btn" @click="emit('start-break', 5)">
            <Coffee class="icon-sm" /> 5m Break
          </button>
          <button id="focus-btn-break-15" type="button" class="btn btn--secondary focus-station-btn" @click="emit('start-break', 15)">
            <Coffee class="icon-sm" /> 15m Break
          </button>
          <button id="focus-btn-finish" type="button" class="btn btn--primary-action focus-station-btn focus-station-btn--finish" @click="emit('stop-timer')">
            <Check class="icon-sm" /> Finish &amp; Log
          </button>
        </div>
      </div>

      <div v-else class="focus-station-actions-bar">
        <button id="focus-btn-resume" v-if="!timerState.running" type="button" class="btn btn--primary-action focus-station-btn" @click="emit('resume-timer')">
          <Play class="icon-sm" /> Resume Session
        </button>
        <button id="focus-btn-pause" v-if="timerState.running" type="button" class="btn btn--secondary focus-station-btn" @click="emit('pause-timer')">
          <Pause class="icon-sm" /> Pause
        </button>
        <button id="focus-btn-stop" type="button" class="btn btn--danger focus-station-btn" @click="emit('stop-timer')">
          <X class="icon-sm" /> End Early
        </button>
      </div>

      <!-- Active Ambient Soundscape Bar -->
      <div v-if="soundscapeType !== 'off'" class="focus-station-soundscape-bar">
        <div class="focus-soundscape-status">
          <div class="focus-soundscape-icon-wrap" :class="{ 'focus-soundscape-icon-wrap--active': isSoundscapePlaying }">
            <Waves v-if="soundscapeType === 'brown_noise'" class="icon-xs" />
            <Headphones v-else-if="soundscapeType === 'binaural_40hz'" class="icon-xs" />
            <CloudRain v-else-if="soundscapeType === 'rain'" class="icon-xs" />
            <Radio v-else class="icon-xs" />
            <div v-if="isSoundscapePlaying" class="focus-soundscape-waves">
              <span></span><span></span><span></span>
            </div>
          </div>
          <div class="focus-soundscape-info">
            <span class="focus-soundscape-title">
              {{ soundscapeType === 'binaural_40hz' ? '40Hz Gamma Binaural Beats' : soundscapeType === 'brown_noise' ? 'Deep Brown Noise Mask' : soundscapeType === 'rain' ? 'Gentle Rainfall' : 'Soundscape Muted' }}
            </span>
            <span class="focus-soundscape-sub">
              {{ isSoundscapePlaying ? 'Playing' : 'Paused' }}
            </span>
          </div>
        </div>
        <div class="focus-soundscape-controls">
          <button
            type="button"
            class="focus-soundscape-toggle-btn"
            :class="{ 'focus-soundscape-toggle-btn--active': isSoundscapePlaying }"
            @click="emit('toggle-soundscape-manual')"
            :title="isSoundscapePlaying ? 'Pause soundscape' : 'Play soundscape'"
          >
            {{ isSoundscapePlaying ? 'Pause' : 'Play' }}
          </button>
          <div class="focus-soundscape-vol-group">
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              :value="soundscapeVolume"
              @input="emit('update-soundscape-volume', $event.target.value)"
              class="focus-soundscape-slider"
              aria-label="Background sound volume"
            />
            <span class="focus-soundscape-vol-val mono-num">{{ Math.round(soundscapeVolume * 100) }}%</span>
          </div>
        </div>
      </div>
    </div>

    <!-- Launcher Setup View -->
    <div v-else class="focus-station-launcher">
      <!-- Launch Action Button -->
      <button
        id="focus-btn-start"
        type="button"
        class="btn btn--primary-action focus-station-launch-btn"
        @click="emit('start-timer', customTimerMin || timerLauncherDuration, timerLauncherHabitId || null)"
      >
        <Play class="icon-sm" />
        <span>Start {{ customTimerMin || timerLauncherDuration }}-minute focus</span>
      </button>

      <details class="focus-station-options">
        <summary>Timer options</summary>
        <button type="button" class="focus-station-sound-toggle" :aria-pressed="timerSoundEnabled"
          aria-label="Timer chime" @click="emit('update:timerSoundEnabled', !timerSoundEnabled)">
          <Volume2 v-if="timerSoundEnabled" class="icon-xs" aria-hidden="true" />
          <VolumeX v-else class="icon-xs" aria-hidden="true" />
          {{ timerSoundEnabled ? 'Chime on' : 'Chime off' }}
        </button>
        <!-- Duration Selection -->
        <div class="focus-station-section">
          <label class="focus-station-section-label">
            <Clock class="icon-xs" />
            <span>Duration</span>
          </label>
          <div class="focus-station-presets-grid">
            <button
              v-for="min in [15, 25, 50, 90, 120]"
              :key="'focus-dur-' + min"
              :id="'focus-dur-btn-' + min"
              type="button"
              class="focus-preset-chip"
              :aria-pressed="timerLauncherDuration === min && !customTimerMin"
              :class="{ 'focus-preset-chip--active': timerLauncherDuration === min && !customTimerMin }"
              @click="emit('update:timerLauncherDuration', min); emit('update:customTimerMin', null)"
            >
              <span class="focus-preset-num">{{ min }}</span>
              <span class="focus-preset-label">min</span>
            </button>
            <div class="focus-custom-chip" :class="{ 'focus-custom-chip--active': !!customTimerMin }">
              <input
                id="focus-custom-input"
                :value="customTimerMin"
                @input="emit('update:customTimerMin', $event.target.value ? Number($event.target.value) : null)"
                type="number"
                min="1"
                max="300"
                placeholder="Custom"
                aria-label="Custom duration in minutes"
                class="focus-custom-input"
              />
              <span class="focus-custom-unit">min</span>
            </div>
          </div>
        </div>

        <!-- Ambient Focus Soundscape Selection -->
        <div class="focus-station-section">
          <div class="focus-station-soundscape-header">
            <label class="focus-station-section-label">
              <Headphones class="icon-xs" />
              <span>Background sound</span>
            </label>
            <div v-if="soundscapeType !== 'off'" class="focus-soundscape-vol-inline">
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                :value="soundscapeVolume"
                @input="emit('update-soundscape-volume', $event.target.value)"
                class="focus-soundscape-slider"
                aria-label="Background sound volume"
              />
              <span class="focus-soundscape-vol-val mono-num">{{ Math.round(soundscapeVolume * 100) }}%</span>
              <button
                type="button"
                class="focus-soundscape-preview-btn"
                :class="{ 'focus-soundscape-preview-btn--active': isSoundscapePlaying }"
                @click="emit('toggle-soundscape-manual')"
              >
                {{ isSoundscapePlaying ? 'Stop' : 'Test' }}
              </button>
            </div>
          </div>
          <div class="focus-soundscape-grid">
            <button
              type="button"
              class="focus-soundscape-card"
              :class="{ 'focus-soundscape-card--active': soundscapeType === 'off' }"
              @click="emit('set-soundscape-type', 'off')"
            >
              <Radio class="icon-xs" />
              <div class="focus-soundscape-card-text">
                <span class="focus-soundscape-card-name">Silent</span>
                <span class="focus-soundscape-card-desc">Standard timer</span>
              </div>
            </button>
            <button
              type="button"
              class="focus-soundscape-card"
              :class="{ 'focus-soundscape-card--active': soundscapeType === 'binaural_40hz' }"
              @click="emit('set-soundscape-type', 'binaural_40hz')"
            >
              <Headphones class="icon-xs" />
              <div class="focus-soundscape-card-text">
                <span class="focus-soundscape-card-name">40Hz Binaural</span>
                <span class="focus-soundscape-card-desc">Gamma sync beats</span>
              </div>
            </button>
            <button
              type="button"
              class="focus-soundscape-card"
              :class="{ 'focus-soundscape-card--active': soundscapeType === 'brown_noise' }"
              @click="emit('set-soundscape-type', 'brown_noise')"
            >
              <Waves class="icon-xs" />
              <div class="focus-soundscape-card-text">
                <span class="focus-soundscape-card-name">Brown Noise</span>
                <span class="focus-soundscape-card-desc">Deep waterfall mask</span>
              </div>
            </button>
            <button
              type="button"
              class="focus-soundscape-card"
              :class="{ 'focus-soundscape-card--active': soundscapeType === 'rain' }"
              @click="emit('set-soundscape-type', 'rain')"
            >
              <CloudRain class="icon-xs" />
              <div class="focus-soundscape-card-text">
                <span class="focus-soundscape-card-name">Gentle Rain</span>
                <span class="focus-soundscape-card-desc">Organic showers</span>
              </div>
            </button>
          </div>
        </div>

        <!-- Linked Habit Selector -->
        <div class="focus-station-section">
          <label for="focus-select-habit" class="focus-station-section-label">
            <Sparkles class="icon-xs" />
            <span>Link Habit (Auto-Completes Upon Finish)</span>
          </label>
          <div class="focus-station-select-wrap">
            <select
              id="focus-select-habit"
              :value="timerLauncherHabitId"
              @change="emit('update:timerLauncherHabitId', $event.target.value)"
              class="focus-station-select"
            >
              <option value="">— General Focus Session (No habit linked) —</option>
              <option v-for="h in timerHabitOptions" :key="'focus-opt-' + h.id" :value="h.id">
                {{ hasCompletedDay(h, currentDay) ? '✓ ' : '○ ' }}{{ h.name }} (+{{ h.points }} pt{{ h.points !== 1 ? 's' : '' }})
              </option>
            </select>
            <ChevronDown class="icon-sm focus-station-select-arrow" />
          </div>
        </div>
      </details>
    </div>
  </section>
</template>

<style scoped>
.focus-station-options summary { min-height: 44px; padding: 10px 0; font-weight: 650; cursor: pointer; }
.focus-station-options .focus-station-section { margin-block-start: 12px; }
</style>
