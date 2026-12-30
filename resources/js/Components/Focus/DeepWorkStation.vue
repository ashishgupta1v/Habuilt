<script setup>
import { computed, onMounted, onUnmounted, ref, useId, watch } from 'vue';
import { gsap } from 'gsap';
import { prefersReducedMotion } from '@/lib/calmMotion';
import { playTimerChime } from '@/Composables/useDeepWorkTimer';
import {
  ATTENTION_OPTIONS,
  CHALLENGE_OPTIONS,
  DEFAULT_SETTLING_SCRIPT,
  FOCUS_MAX_VOICE_SECONDS,
  FOCUS_SETTLING_SCRIPT_KEY,
  SETTLING_PRESETS,
  describeFeelCheckFeedback,
} from '@/lib/focusSessions';
import {
  deleteVoiceClip,
  downloadVoiceClip,
  listVoiceClips,
  loadBedsideNote,
  saveBedsideNote,
  saveVoiceClip,
} from '@/lib/focusLocalStore';
import {
  Check,
  ChevronDown,
  Clock,
  CloudRain,
  Coffee,
  Download,
  Headphones,
  Mic,
  Pause,
  Play,
  Radio,
  Sparkles,
  Square,
  Timer,
  Trash2,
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
  timerGoalText: { type: String, default: '' },
  timerRitualLine: { type: String, default: '' },
  timerHideCountdown: { type: Boolean, default: false },
  lastCompletedSessionId: { type: String, default: '' },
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
  'update:timerGoalText',
  'update:timerRitualLine',
  'update:timerHideCountdown',
  'set-soundscape-type',
  'update-soundscape-volume',
  'toggle-soundscape-manual',
  'start-timer',
  'pause-timer',
  'resume-timer',
  'stop-timer',
  'start-break',
  'save-feel-check',
  'mark-linked-kept',
  'back-to-today',
]);

const stationRef = ref(null);
const ringGradientId = useId();
const toolTabGroupId = useId();
const activeToolTab = ref('settle');
let gsapCtx = null;
let pulseTween = null;

const PRESET_DURATIONS = [
  { minutes: 15, tag: 'Quick' },
  { minutes: 25, tag: 'Focus' },
  { minutes: 50, tag: 'Deep' },
  { minutes: 90, tag: 'Long' },
  { minutes: 120, tag: 'Full' },
];

const SOUNDSCAPES = [
  { id: 'off', name: 'Silent', desc: 'Quiet timer', icon: Radio },
  { id: 'binaural_40hz', name: 'Steady hum', desc: 'Low continuous tone', icon: Headphones },
  { id: 'brown_noise', name: 'Brown noise', desc: 'Warm low mask', icon: Waves },
  { id: 'rain', name: 'Soft rain', desc: 'Soft rainfall', icon: CloudRain },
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

const isClockHidden = computed(() => (
  Boolean(props.timerState?.running && !props.timerState?._autoCompleted && props.timerHideCountdown)
));

const linkedHabitAlreadyKept = computed(() => (
  Boolean(props.timerLinkedHabit && props.hasCompletedDay(props.timerLinkedHabit, props.currentDay))
));

function navigateToolTabs(event) {
  const buttons = Array.from(event.currentTarget.querySelectorAll('[role="tab"]'));
  const idx = buttons.indexOf(event.target);
  if (idx < 0) return;
  const order = ['settle', 'vault'];
  let next = -1;
  if (event.key === 'ArrowRight') next = (idx + 1) % order.length;
  else if (event.key === 'ArrowLeft') next = (idx + order.length - 1) % order.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = order.length - 1;
  if (next < 0) return;
  event.preventDefault();
  activeToolTab.value = order[next];
  buttons[next].focus();
}

// Feel Check (2-tap, skippable, zero numeric score)
const feelChallenge = ref('');
const feelAttention = ref('');
const feelSaved = ref(false);
const feelFeedbackText = computed(() => describeFeelCheckFeedback(feelChallenge.value, feelAttention.value));

watch(() => props.lastCompletedSessionId, () => {
  feelChallenge.value = '';
  feelAttention.value = '';
  feelSaved.value = false;
});

function pickFeelChallenge(id) {
  feelChallenge.value = feelChallenge.value === id ? '' : id;
  feelSaved.value = false;
  if (feelChallenge.value || feelAttention.value) {
    emit('save-feel-check', { challengeTag: feelChallenge.value || null, attentionTag: feelAttention.value || null });
    feelSaved.value = true;
  }
}

function pickFeelAttention(id) {
  feelAttention.value = feelAttention.value === id ? '' : id;
  feelSaved.value = false;
  if (feelChallenge.value || feelAttention.value) {
    emit('save-feel-check', { challengeTag: feelChallenge.value || null, attentionTag: feelAttention.value || null });
    feelSaved.value = true;
  }
}

// Settling Pause (60-90s visual ring + editable script + mute-aware end chime)
const settlePresetId = ref('25');
const settleRunning = ref(false);
const settleRemainingCount = ref(25);
const settleElapsedSec = ref(0);
const settleEndChime = ref(true);
const settleDone = ref(false);
const settlePreSelfCheck = ref(5);
const settlePostSelfCheck = ref(5);
let settleTimer = null;

function readSettlingScript() {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_SETTLING_SCRIPT };
  try {
    const raw = localStorage.getItem(FOCUS_SETTLING_SCRIPT_KEY);
    if (!raw) return { ...DEFAULT_SETTLING_SCRIPT };
    const parsed = JSON.parse(raw);
    return {
      start: typeof parsed?.start === 'string' && parsed.start.trim() ? parsed.start.trim().slice(0, 260) : DEFAULT_SETTLING_SCRIPT.start,
      exit: typeof parsed?.exit === 'string' && parsed.exit.trim() ? parsed.exit.trim().slice(0, 260) : DEFAULT_SETTLING_SCRIPT.exit,
    };
  } catch {
    return { ...DEFAULT_SETTLING_SCRIPT };
  }
}

const settleScript = ref(readSettlingScript());
const activeSettlePreset = computed(() => SETTLING_PRESETS.find((p) => p.id === settlePresetId.value) || SETTLING_PRESETS[2]);
const settleProgressPct = computed(() => (
  Math.min(100, Math.round((settleElapsedSec.value / Math.max(1, activeSettlePreset.value.seconds)) * 100))
));

function saveSettleScript() {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(FOCUS_SETTLING_SCRIPT_KEY, JSON.stringify({
      start: String(settleScript.value.start || '').slice(0, 260),
      exit: String(settleScript.value.exit || '').slice(0, 260),
    }));
  } catch {
    // Ignore storage quota errors
  }
}

function stopSettlingPause() {
  if (settleTimer) {
    clearInterval(settleTimer);
    settleTimer = null;
  }
  settleRunning.value = false;
}

function startSettlingPause() {
  stopSettlingPause();
  const preset = activeSettlePreset.value;
  settleDone.value = false;
  settleElapsedSec.value = 0;
  settleRemainingCount.value = preset.count;
  settleRunning.value = true;
  const stepMs = (preset.seconds * 1000) / preset.count;
  const startedAt = Date.now();
  settleTimer = setInterval(() => {
    const elapsedSec = (Date.now() - startedAt) / 1000;
    settleElapsedSec.value = Math.min(preset.seconds, elapsedSec);
    const stepsDone = Math.floor((Date.now() - startedAt) / stepMs);
    const left = Math.max(0, preset.count - stepsDone);
    settleRemainingCount.value = left;
    if (elapsedSec >= preset.seconds || left <= 0) {
      stopSettlingPause();
      settleRemainingCount.value = 1;
      settleDone.value = true;
      if (settleEndChime.value) {
        playTimerChime('break');
      }
    }
  }, 200);
}

// Local-only Bedside Note & Own-Voice Clips (IndexedDB, never uploaded)
const bedsideNote = ref('');
const bedsideSaveMsg = ref('');
const voiceClips = ref([]);
const clipUrls = ref({});
const clipTitle = ref('');
const recording = ref(false);
const recordingSec = ref(0);
const micError = ref('');
let mediaRecorder = null;
let mediaStream = null;
let recordedChunks = [];
let recordInterval = null;

function syncClipUrl(clip) {
  if (!clip?.id || !clip?.blob || typeof URL === 'undefined') return '';
  if (clipUrls.value[clip.id]) return clipUrls.value[clip.id];
  const url = URL.createObjectURL(clip.blob);
  clipUrls.value = { ...clipUrls.value, [clip.id]: url };
  return url;
}

function revokeAllClipUrls() {
  if (typeof URL === 'undefined') return;
  for (const url of Object.values(clipUrls.value)) {
    try { URL.revokeObjectURL(url); } catch {}
  }
  clipUrls.value = {};
}

async function refreshLocalFocusVault() {
  bedsideNote.value = await loadBedsideNote();
  const clips = await listVoiceClips();
  voiceClips.value = clips;
  clips.forEach(syncClipUrl);
}

async function handleSaveBedsideNote() {
  bedsideSaveMsg.value = '';
  const res = await saveBedsideNote(bedsideNote.value);
  bedsideSaveMsg.value = res.ok ? 'Saved on this device.' : (res.error || 'Could not save note.');
}

function stopRecordingStream() {
  if (recordInterval) {
    clearInterval(recordInterval);
    recordInterval = null;
  }
  if (mediaStream) {
    mediaStream.getTracks().forEach((t) => t.stop());
    mediaStream = null;
  }
  recording.value = false;
}

async function startVoiceRecording() {
  micError.value = '';
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    micError.value = 'Voice recording is unavailable on this browser. You can still save a written note above.';
    return;
  }
  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const preferred = MediaRecorder.isTypeSupported?.('audio/webm')
      ? 'audio/webm'
      : (MediaRecorder.isTypeSupported?.('audio/mp4') ? 'audio/mp4' : '');
    mediaRecorder = preferred ? new MediaRecorder(mediaStream, { mimeType: preferred }) : new MediaRecorder(mediaStream);
    recordedChunks = [];
    const startedMs = Date.now();
    recordingSec.value = 0;
    recording.value = true;

    mediaRecorder.ondataavailable = (evt) => {
      if (evt.data && evt.data.size > 0) recordedChunks.push(evt.data);
    };
    mediaRecorder.onstop = async () => {
      const durationSec = Math.max(1, Math.min(FOCUS_MAX_VOICE_SECONDS, Math.round((Date.now() - startedMs) / 1000)));
      const mimeType = mediaRecorder?.mimeType || preferred || 'audio/webm';
      const blob = new Blob(recordedChunks, { type: mimeType });
      stopRecordingStream();
      const res = await saveVoiceClip({
        title: clipTitle.value || `Voice memo (${new Date().toLocaleDateString()})`,
        blob,
        mimeType,
        durationSec,
      });
      if (!res.ok) {
        micError.value = res.error || 'Could not save recording on this device.';
        return;
      }
      clipTitle.value = '';
      voiceClips.value = [res.clip, ...voiceClips.value];
      syncClipUrl(res.clip);
    };
    mediaRecorder.start();
    recordInterval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedMs) / 1000);
      recordingSec.value = Math.min(FOCUS_MAX_VOICE_SECONDS, elapsed);
      if (elapsed >= FOCUS_MAX_VOICE_SECONDS && mediaRecorder?.state === 'recording') {
        mediaRecorder.stop();
      }
    }, 250);
  } catch {
    stopRecordingStream();
    micError.value = 'Microphone access was denied or unavailable. Use the written bedside note instead.';
  }
}

function stopVoiceRecording() {
  if (mediaRecorder && mediaRecorder.state === 'recording') {
    mediaRecorder.stop();
  } else {
    stopRecordingStream();
  }
}

async function handleDeleteClip(id) {
  await deleteVoiceClip(id);
  const url = clipUrls.value[id];
  if (url && typeof URL !== 'undefined') {
    try { URL.revokeObjectURL(url); } catch {}
    const next = { ...clipUrls.value };
    delete next[id];
    clipUrls.value = next;
  }
  voiceClips.value = voiceClips.value.filter((c) => c.id !== id);
}

onMounted(() => {
  void refreshLocalFocusVault();
  if (prefersReducedMotion()) return;
  if (stationRef.value) {
    gsapCtx = gsap.context(() => {
      gsap.fromTo(
        stationRef.value,
        { y: 8 },
        { y: 0, duration: 0.32, ease: 'power3.out', clearProps: 'transform' },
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
      opacity: 0.65,
      duration: 1.8,
      repeat: -1,
      yoyo: true,
      ease: 'sine.inOut',
    });
  } else {
    gsap.to('.focus-deck__halo', { scale: 1, opacity: 0.2, duration: 0.3 });
  }
});

onUnmounted(() => {
  pulseTween?.kill();
  stopSettlingPause();
  stopRecordingStream();
  revokeAllClipUrls();
  if (gsapCtx) {
    try { gsapCtx.revert(); } catch {}
  }
});
</script>

<template>
  <div ref="stationRef" class="focus-shell">
    <!-- Single Inverted Charcoal-Obsidian Focus Wallet Hero Card -->
    <section
      class="focus-deck"
      :class="`focus-deck--${stationTone}`"
      aria-label="Focus session timer"
    >
      <header class="focus-deck__head">
        <div class="focus-deck__title-wrap">
          <div class="focus-deck__icon-box" aria-hidden="true">
            <span class="focus-deck__halo"></span>
            <Coffee v-if="timerState?.isBreak" :size="19" class="focus-deck__icon" />
            <Timer v-else :size="19" class="focus-deck__icon" />
          </div>
          <div class="focus-deck__copy">
            <div class="focus-deck__title-row">
              <h2 class="focus-deck__title">Focus</h2>
              <span v-if="timerState" class="focus-deck__state-pill" :class="`focus-deck__state-pill--${stationTone}`">
                {{ timerState.isBreak ? 'Break' : timerState.running ? 'In focus' : 'Paused' }}
              </span>
            </div>
            <p class="focus-deck__subtitle">Set a quiet block for what matters next.</p>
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

      <!-- ACTIVE SESSION -->
      <div v-if="timerState" class="focus-deck__active">
        <div class="focus-deck__ring-wrap">
          <svg viewBox="0 0 240 240" class="focus-deck__svg" aria-hidden="true">
            <defs>
              <linearGradient :id="ringGradientId" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color="var(--focus-ring-start)" />
                <stop offset="100%" stop-color="var(--focus-ring-end)" />
              </linearGradient>
            </defs>
            <circle cx="120" cy="120" r="100" class="focus-deck__ring-track" stroke-width="10" fill="none" />
            <circle
              cx="120"
              cy="120"
              r="100"
              class="focus-deck__ring-fill"
              :stroke="`url(#${ringGradientId})`"
              stroke-width="10"
              stroke-dasharray="628.32"
              :stroke-dashoffset="628.32 - (628.32 * timerProgressPct / 100)"
              transform="rotate(-90 120 120)"
              stroke-linecap="round"
              fill="none"
            />
          </svg>

          <div class="focus-deck__clock-face">
            <span v-if="isClockHidden" class="focus-deck__clock focus-deck__clock--quiet">In session</span>
            <span v-else class="focus-deck__clock mono-num" role="timer">{{ timerRemainingFormatted }}</span>
            <span class="focus-deck__target mono-num">{{ timerState.targetMin }} min session</span>
            <span v-if="!isClockHidden" class="focus-deck__pct mono-num">{{ progressRounded }}%</span>
            <button
              v-if="timerState.running && !timerState._autoCompleted"
              type="button"
              class="focus-deck__quiet-toggle"
              @click="emit('update:timerHideCountdown', !timerHideCountdown)"
            >
              {{ timerHideCountdown ? 'Show clock' : 'Hide clock' }}
            </button>
          </div>
        </div>

        <p v-if="timerState.goalText || timerState.ritualLine" class="focus-deck__session-meta">
          <strong v-if="timerState.goalText">{{ timerState.goalText }}</strong>
          <span v-if="timerState.ritualLine">{{ timerState.goalText ? ' — ' : '' }}{{ timerState.ritualLine }}</span>
        </p>

        <div class="focus-deck__linked">
          <div v-if="timerLinkedHabit" class="focus-deck__linked-pill">
            <Zap :size="14" aria-hidden="true" />
            <span>Linked: <strong>{{ timerLinkedHabit.name }}</strong> (+{{ timerLinkedHabit.points }}pt)</span>
          </div>
          <div v-else-if="timerState.isBreak" class="focus-deck__linked-pill">
            <Coffee :size="14" aria-hidden="true" />
            <span>Break</span>
          </div>
          <div v-else class="focus-deck__linked-pill">
            <Clock :size="14" aria-hidden="true" />
            <span>General focus session</span>
          </div>
        </div>

        <div v-if="timerState._autoCompleted" class="focus-deck__complete">
          <div class="focus-deck__complete-copy">
            <strong class="focus-deck__complete-title">Focus finished.</strong>
            <span class="focus-deck__complete-sub">
              {{ timerState.expiredOnReload ? 'Session finished while away. Review your check-in below before marking anything kept.' : 'Take a short rest before the next block.' }}
            </span>
          </div>

          <div v-if="!timerState.isBreak" class="focus-feel-check" role="group" aria-label="Optional session feel check">
            <span class="focus-feel-check__label">Quick Feel Check (optional, saved on this device)</span>
            <div class="focus-feel-check__row">
              <button
                v-for="opt in CHALLENGE_OPTIONS"
                :key="`fc-${opt.id}`"
                type="button"
                class="focus-hero-chip"
                :class="{ 'is-active': feelChallenge === opt.id }"
                :aria-pressed="feelChallenge === opt.id"
                @click="pickFeelChallenge(opt.id)"
              >
                {{ opt.label }}
              </button>
            </div>
            <div class="focus-feel-check__row">
              <button
                v-for="opt in ATTENTION_OPTIONS"
                :key="`fa-${opt.id}`"
                type="button"
                class="focus-hero-chip"
                :class="{ 'is-active': feelAttention === opt.id }"
                :aria-pressed="feelAttention === opt.id"
                @click="pickFeelAttention(opt.id)"
              >
                {{ opt.label }}
              </button>
            </div>
            <p v-if="feelFeedbackText" class="focus-feel-check__note">{{ feelFeedbackText }}</p>
            <p v-else-if="feelSaved" class="focus-feel-check__note">Saved on this device.</p>
          </div>

          <div class="focus-deck__btn-row">
            <button
              v-if="timerLinkedHabit && !timerState.isBreak && !linkedHabitAlreadyKept"
              id="focus-btn-mark-kept"
              type="button"
              class="focus-deck__btn focus-deck__btn--primary"
              @click="emit('mark-linked-kept', timerLinkedHabit.id)"
            >
              <Check :size="16" aria-hidden="true" />
              <span>Mark habit kept</span>
            </button>
            <button id="focus-btn-break-5" type="button" class="focus-deck__btn focus-deck__btn--inv" @click="emit('start-break', 5)">
              <Coffee :size="16" aria-hidden="true" />
              <span>5m Break</span>
            </button>
            <button id="focus-btn-break-15" type="button" class="focus-deck__btn focus-deck__btn--inv" @click="emit('start-break', 15)">
              <Coffee :size="16" aria-hidden="true" />
              <span>15m Break</span>
            </button>
            <button id="focus-btn-finish" type="button" class="focus-deck__btn focus-deck__btn--primary" @click="emit('stop-timer')">
              <Check :size="16" aria-hidden="true" />
              <span>Finish &amp; Log</span>
            </button>
            <button type="button" class="focus-deck__btn focus-deck__btn--inv" @click="emit('back-to-today')">
              Back to Today
            </button>
          </div>
        </div>

        <div v-else class="focus-deck__btn-row">
          <button id="focus-btn-resume" v-if="!timerState.running" type="button" class="focus-deck__btn focus-deck__btn--primary" @click="emit('resume-timer')">
            <Play :size="16" aria-hidden="true" />
            <span>Resume Session</span>
          </button>
          <button id="focus-btn-pause" v-if="timerState.running" type="button" class="focus-deck__btn focus-deck__btn--inv" @click="emit('pause-timer')">
            <Pause :size="16" aria-hidden="true" />
            <span>Pause</span>
          </button>
          <button id="focus-btn-stop" type="button" class="focus-deck__btn focus-deck__btn--inv-danger" @click="emit('stop-timer')">
            <X :size="16" aria-hidden="true" />
            <span>End Early</span>
          </button>
        </div>

        <div v-if="soundscapeType !== 'off'" class="focus-deck__sound-bar">
          <div class="focus-deck__sound-status">
            <component :is="activeSoundscape.icon" :size="16" class="focus-deck__sound-accent" aria-hidden="true" />
            <div class="focus-deck__sound-meta">
              <strong>{{ activeSoundscape.name }}</strong>
              <span>{{ isSoundscapePlaying ? 'Playing' : 'Paused' }}</span>
            </div>
          </div>
          <div class="focus-deck__sound-controls">
            <button
              type="button"
              class="focus-deck__preview-btn"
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

      <!-- IDLE LAUNCHER (Inverted Wallet Hero) -->
      <div v-else class="focus-deck__launcher">
        <div class="focus-deck__idle-display">
          <span class="focus-deck__idle-clock mono-num">{{ String(activeMinutes).padStart(2, '0') }}:00</span>
          <span class="focus-deck__idle-sub">{{ activeSoundscape.name }}</span>
        </div>

        <div class="focus-deck__presets focus-deck__quick-row" role="group" aria-label="Focus session duration">
          <button
            v-for="preset in PRESET_DURATIONS"
            :id="'focus-dur-btn-' + preset.minutes"
            :key="'focus-dur-' + preset.minutes"
            type="button"
            class="focus-deck__preset"
            :class="{ 'is-active': timerLauncherDuration === preset.minutes && !customTimerMin }"
            :aria-pressed="timerLauncherDuration === preset.minutes && !customTimerMin"
            @click="emit('update:timerLauncherDuration', preset.minutes); emit('update:customTimerMin', null)"
          >
            <strong class="mono-num">{{ preset.minutes }}m</strong>
            <span>{{ preset.tag }}</span>
          </button>
        </div>

        <div class="focus-deck__sounds" role="group" aria-label="Background soundscape">
          <button
            v-for="item in SOUNDSCAPES"
            :key="item.id"
            type="button"
            class="focus-deck__sound-chip"
            :class="{ 'is-active': soundscapeType === item.id }"
            :aria-pressed="soundscapeType === item.id"
            @click="emit('set-soundscape-type', item.id)"
          >
            <component :is="item.icon" :size="15" aria-hidden="true" />
            <span>{{ item.name }}</span>
          </button>
        </div>

        <div v-if="soundscapeType !== 'off'" class="focus-deck__sound-bar">
          <span class="focus-deck__sound-meta"><strong>{{ activeSoundscape.desc }}</strong></span>
          <div class="focus-deck__sound-controls">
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

        <button
          id="focus-btn-start"
          type="button"
          class="focus-deck__launch-btn"
          @click="emit('start-timer', activeMinutes, timerLauncherHabitId || null)"
        >
          <Play :size="17" aria-hidden="true" />
          <span>Start {{ activeMinutes }}-minute focus</span>
        </button>

        <details class="focus-deck__options">
          <summary>
            <span>Durations, soundscape &amp; habit ({{ activeMinutes }}m, {{ activeSoundscape.name }})</span>
            <ChevronDown :size="16" class="focus-deck__chevron" aria-hidden="true" />
          </summary>
          <div class="focus-deck__options-body">
            <div class="focus-deck__options-row">
              <label class="focus-deck__field focus-deck__field--inv" for="focus-custom-input">
                <span>Custom duration (minutes)</span>
                <input
                  id="focus-custom-input"
                  :value="customTimerMin"
                  type="number"
                  min="1"
                  max="300"
                  placeholder="e.g. 35"
                  class="focus-deck__input focus-deck__input--inv mono-num"
                  @input="emit('update:customTimerMin', $event.target.value ? Number($event.target.value) : null)"
                />
              </label>
              <div class="focus-deck__field focus-deck__field--inv">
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

            <label class="focus-deck__field focus-deck__field--inv" for="focus-goal-input">
              <span>One thing to finish in this block (optional)</span>
              <input
                id="focus-goal-input"
                :value="timerGoalText"
                type="text"
                maxlength="120"
                placeholder="e.g. Finish outline draft"
                class="focus-deck__input focus-deck__input--inv"
                @input="emit('update:timerGoalText', $event.target.value)"
              />
            </label>

            <label class="focus-deck__field focus-deck__field--inv" for="focus-ritual-input">
              <span>Pre-block ritual line (optional)</span>
              <input
                id="focus-ritual-input"
                :value="timerRitualLine"
                type="text"
                maxlength="120"
                placeholder="Water, desk clear, phone away"
                class="focus-deck__input focus-deck__input--inv"
                @input="emit('update:timerRitualLine', $event.target.value)"
              />
            </label>

            <label class="focus-check-row focus-check-row--inv">
              <span class="focus-check-box">
                <input
                  type="checkbox"
                  :checked="timerHideCountdown"
                  @change="emit('update:timerHideCountdown', $event.target.checked)"
                />
                <Check v-if="timerHideCountdown" :size="13" class="focus-check-box__tick" aria-hidden="true" />
              </span>
              <span>Hide countdown while running (quiet timer)</span>
            </label>

            <label class="focus-deck__field focus-deck__field--inv" for="focus-select-habit">
              <span class="focus-deck__label focus-deck__label--inv">
                <Sparkles :size="14" aria-hidden="true" />
                <span>Link habit (optional)</span>
              </span>
              <select
                id="focus-select-habit"
                :value="timerLauncherHabitId"
                class="focus-deck__select focus-deck__select--inv"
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

    <!-- Calm Secondary Surface Card: Segmented Tabs (Settle first | Bedside note & voice) -->
    <section class="focus-tools-card" aria-label="Focus preparation and local notes">
      <div class="focus-tool-tabs" role="tablist" aria-label="Focus tools" @keydown="navigateToolTabs">
        <button
          :id="toolTabGroupId + '-tab-settle'"
          type="button"
          role="tab"
          class="focus-tool-tab"
          :class="{ 'is-active': activeToolTab === 'settle' }"
          :aria-selected="activeToolTab === 'settle'"
          :aria-controls="toolTabGroupId + '-panel-settle'"
          :tabindex="activeToolTab === 'settle' ? 0 : -1"
          @click="activeToolTab = 'settle'"
        >
          Settle first
        </button>
        <button
          :id="toolTabGroupId + '-tab-vault'"
          type="button"
          role="tab"
          class="focus-tool-tab"
          :class="{ 'is-active': activeToolTab === 'vault' }"
          :aria-selected="activeToolTab === 'vault'"
          :aria-controls="toolTabGroupId + '-panel-vault'"
          :tabindex="activeToolTab === 'vault' ? 0 : -1"
          @click="activeToolTab = 'vault'"
        >
          Bedside note &amp; voice
        </button>
      </div>

      <div
        v-show="activeToolTab === 'settle'"
        :id="toolTabGroupId + '-panel-settle'"
        role="tabpanel"
        :aria-labelledby="toolTabGroupId + '-tab-settle'"
        class="focus-settle"
      >
        <p class="focus-tools-sub">60–90s countdown pause with editable cues and optional end chime.</p>

        <div class="focus-settle__presets" role="group" aria-label="Settling pause duration">
          <button
            v-for="preset in SETTLING_PRESETS"
            :key="preset.id"
            type="button"
            class="focus-feel-chip"
            :class="{ 'is-active': settlePresetId === preset.id }"
            :aria-pressed="settlePresetId === preset.id"
            :disabled="settleRunning"
            @click="settlePresetId = preset.id; settleRemainingCount = preset.count; settleDone = false"
          >
            {{ preset.label }} ({{ preset.hint }})
          </button>
        </div>

        <div class="focus-settle__ring-row">
          <svg viewBox="0 0 120 120" class="focus-settle__svg" aria-hidden="true">
            <circle cx="60" cy="60" r="50" class="focus-settle__ring-track" stroke-width="8" fill="none" />
            <circle
              cx="60"
              cy="60"
              r="50"
              class="focus-settle__ring-fill"
              stroke-width="8"
              stroke-dasharray="314.16"
              :stroke-dashoffset="314.16 - (314.16 * settleProgressPct / 100)"
              transform="rotate(-90 60 60)"
              stroke-linecap="round"
              fill="none"
            />
          </svg>
          <div class="focus-settle__meta">
            <strong class="focus-settle__count mono-num">{{ settleDone ? 'Ready' : settleRemainingCount }}</strong>
            <p class="focus-settle__script">{{ settleDone ? settleScript.exit : settleScript.start }}</p>
          </div>
        </div>

        <div class="focus-deck__btn-row focus-deck__btn-row--start">
          <button v-if="!settleRunning" type="button" class="focus-deck__btn focus-deck__btn--primary" @click="startSettlingPause">
            <Play :size="15" aria-hidden="true" />
            <span>Start settle pause</span>
          </button>
          <button v-else type="button" class="focus-deck__btn focus-deck__btn--surface" @click="stopSettlingPause">
            <Square :size="15" aria-hidden="true" />
            <span>Stop</span>
          </button>
          <label class="focus-check-row">
            <span class="focus-check-box focus-check-box--surface">
              <input v-model="settleEndChime" type="checkbox" />
              <Check v-if="settleEndChime" :size="13" class="focus-check-box__tick" aria-hidden="true" />
            </span>
            <span>Soft end chime (respects mute)</span>
          </label>
        </div>

        <div class="focus-settle__selfcheck">
          <span class="focus-deck__label">Optional 0–10 self-check (only for you — this isn’t a health score)</span>
          <div class="focus-settle__sliders">
            <label>
              <span>Before: <strong class="mono-num">{{ settlePreSelfCheck }}</strong></span>
              <input v-model.number="settlePreSelfCheck" type="range" min="0" max="10" step="1" />
            </label>
            <label>
              <span>After: <strong class="mono-num">{{ settlePostSelfCheck }}</strong></span>
              <input v-model.number="settlePostSelfCheck" type="range" min="0" max="10" step="1" />
            </label>
          </div>
        </div>

        <div class="focus-deck__options-row">
          <label class="focus-deck__field" for="focus-settle-start">
            <span>Custom start cue</span>
            <textarea id="focus-settle-start" v-model="settleScript.start" rows="3" maxlength="260" class="focus-deck__input" @change="saveSettleScript"></textarea>
          </label>
          <label class="focus-deck__field" for="focus-settle-exit">
            <span>Custom exit cue</span>
            <textarea id="focus-settle-exit" v-model="settleScript.exit" rows="3" maxlength="260" class="focus-deck__input" @change="saveSettleScript"></textarea>
          </label>
        </div>
      </div>

      <div
        v-show="activeToolTab === 'vault'"
        :id="toolTabGroupId + '-panel-vault'"
        role="tabpanel"
        :aria-labelledby="toolTabGroupId + '-tab-vault'"
        class="focus-vault"
      >
        <p class="focus-tools-sub">Stored only on this device — never uploaded.</p>

        <label class="focus-deck__field" for="focus-bedside-note">
          <span>Bedside note</span>
          <textarea
            id="focus-bedside-note"
            v-model="bedsideNote"
            rows="3"
            maxlength="2000"
            placeholder="Write down tomorrow’s thought so your mind can rest..."
            class="focus-deck__input"
          ></textarea>
        </label>
        <div class="focus-deck__btn-row focus-deck__btn-row--start">
          <button type="button" class="focus-deck__btn focus-deck__btn--surface" @click="handleSaveBedsideNote">
            Save note on device
          </button>
          <span v-if="bedsideSaveMsg" class="focus-vault__msg">{{ bedsideSaveMsg }}</span>
        </div>

        <div class="focus-vault__voice">
          <label class="focus-deck__field" for="focus-voice-title">
            <span>Own-voice clip (up to 90s)</span>
            <input
              id="focus-voice-title"
              v-model="clipTitle"
              type="text"
              maxlength="80"
              placeholder="e.g. Tomorrow morning reminder"
              class="focus-deck__input"
            />
          </label>
          <div class="focus-deck__btn-row focus-deck__btn-row--start">
            <button v-if="!recording" type="button" class="focus-deck__btn focus-deck__btn--surface" @click="startVoiceRecording">
              <Mic :size="15" aria-hidden="true" />
              <span>Record clip</span>
            </button>
            <button v-else type="button" class="focus-deck__btn focus-deck__btn--danger" @click="stopVoiceRecording">
              <Square :size="15" aria-hidden="true" />
              <span class="mono-num">Stop ({{ recordingSec }}s / 90s)</span>
            </button>
          </div>
          <p v-if="micError" class="focus-vault__error" role="alert">{{ micError }}</p>

          <ul v-if="voiceClips.length" class="focus-clip-list">
            <li v-for="clip in voiceClips" :key="clip.id" class="focus-clip-row">
              <div class="focus-clip-row__head">
                <strong>{{ clip.title }}</strong>
                <span class="focus-clip-row__meta mono-num">{{ clip.durationSec }}s, replay {{ clip.replayAfterDate }}</span>
              </div>
              <audio v-if="clipUrls[clip.id]" :src="clipUrls[clip.id]" controls class="focus-clip-audio"></audio>
              <div class="focus-deck__btn-row focus-deck__btn-row--start">
                <button type="button" class="focus-feel-chip" @click="downloadVoiceClip(clip)">
                  <Download :size="14" aria-hidden="true" />
                  <span>Download</span>
                </button>
                <button type="button" class="focus-feel-chip" @click="handleDeleteClip(clip.id)">
                  <Trash2 :size="14" aria-hidden="true" />
                  <span>Delete</span>
                </button>
              </div>
            </li>
          </ul>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.focus-shell {
  display: grid;
  gap: 1rem;
}

/* Single Inverted Charcoal-Obsidian Wallet Hero Card */
.focus-deck {
  --focus-ring-start: var(--accent-lime);
  --focus-ring-end: var(--accent-olive);
  display: grid;
  gap: 18px;
  padding: clamp(18px, 3vw, 26px);
  border: 1px solid var(--hairline-inverted);
  border-radius: var(--radius-hero);
  background: var(--surface-inverted);
  color: var(--ink-on-inverted);
  box-shadow: var(--card-elev-2);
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
  width: 38px;
  height: 38px;
  border-radius: 11px;
  border: 1px solid var(--hairline-inverted);
  background: rgba(244, 246, 238, 0.06);
  color: var(--accent-lime);
  flex-shrink: 0;
}

.focus-deck__halo {
  position: absolute;
  inset: -4px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--accent-lime) 24%, transparent);
  opacity: 0.2;
  pointer-events: none;
}

.focus-deck__icon {
  position: relative;
  z-index: 1;
}

.focus-deck__copy {
  display: grid;
  gap: 2px;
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
  font-size: 1.2rem;
  font-weight: 700;
  letter-spacing: -0.025em;
  color: var(--ink-on-inverted);
}

.focus-deck__state-pill {
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid var(--hairline-inverted);
  color: var(--ink-on-inverted);
  font-size: 0.75rem;
  font-weight: 600;
}

.focus-deck__state-pill--running {
  background: var(--accent-lime);
  border-color: var(--accent-lime);
  color: var(--accent-ink);
}

.focus-deck__subtitle {
  margin: 0;
  font-size: 0.85rem;
  color: var(--ink-muted-inverted);
}

.focus-deck__chime-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid var(--hairline-inverted);
  border-radius: 999px;
  background: rgba(244, 246, 238, 0.06);
  color: var(--ink-on-inverted);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
}

.focus-deck__chime-btn--wide {
  width: 100%;
  justify-content: flex-start;
  border-radius: var(--radius-row);
}

.focus-deck__chime-btn.is-muted {
  color: var(--ink-muted-inverted);
}

.focus-deck__active,
.focus-deck__launcher {
  display: grid;
  gap: 14px;
}

.focus-deck__active {
  justify-items: center;
}

.focus-deck__idle-display {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px 16px;
  padding: 6px 0 12px;
  border-bottom: 1px solid var(--hairline-inverted);
}

.focus-deck__idle-clock {
  font-family: var(--font-mono);
  font-size: clamp(2.5rem, 6vw, 3.25rem);
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.04em;
  color: var(--ink-on-inverted);
  font-variant-numeric: tabular-nums;
}

.focus-deck__idle-sub {
  font-size: 0.875rem;
  color: var(--ink-muted-inverted);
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
  stroke: var(--hairline-inverted);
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
  font-family: var(--font-mono);
  font-size: 2.25rem;
  font-weight: 600;
  letter-spacing: -0.03em;
  line-height: 1;
  color: var(--ink-on-inverted);
}

.focus-deck__clock--quiet {
  font-family: var(--font-display);
  font-size: 1.45rem;
}

.focus-deck__target {
  color: var(--ink-muted-inverted);
  font-family: var(--font-mono);
  font-size: 0.78rem;
}

.focus-deck__pct {
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: var(--accent-lime);
}

.focus-deck__quiet-toggle {
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--hairline-inverted);
  border-radius: 999px;
  background: transparent;
  color: var(--ink-muted-inverted);
  font: inherit;
  font-size: 0.78rem;
  cursor: pointer;
}

.focus-deck__session-meta {
  margin: 0;
  text-align: center;
  font-size: 0.88rem;
  color: var(--ink-muted-inverted);
}

.focus-deck__linked {
  display: flex;
  justify-content: center;
}

.focus-deck__linked-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border: 1px solid var(--hairline-inverted);
  border-radius: 999px;
  color: var(--ink-on-inverted);
  font-size: 0.8125rem;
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
  color: var(--accent-lime);
  font-size: 1.05rem;
}

.focus-deck__complete-sub {
  color: var(--ink-muted-inverted);
  font-size: 0.85rem;
}

.focus-deck__presets {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}

.focus-deck__preset {
  display: grid;
  place-items: center;
  gap: 2px;
  min-height: 52px;
  padding: 6px 4px;
  border: 1px solid var(--hairline-inverted);
  border-radius: var(--radius-row);
  background: rgba(244, 246, 238, 0.04);
  color: var(--ink-on-inverted);
  font: inherit;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease, transform 0.12s ease;
}

.focus-deck__preset strong {
  font-family: var(--font-mono);
  font-size: 0.94rem;
  font-weight: 600;
}

.focus-deck__preset span {
  font-size: 0.72rem;
  color: var(--ink-muted-inverted);
}

.focus-deck__preset.is-active {
  background: var(--accent-lime);
  border-color: var(--accent-lime);
  color: var(--accent-ink);
}

.focus-deck__preset.is-active span {
  color: var(--accent-ink);
}

.focus-deck__sounds {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}

.focus-deck__sound-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 10px;
  border: 1px solid var(--hairline-inverted);
  border-radius: var(--radius-row);
  background: rgba(244, 246, 238, 0.04);
  color: var(--ink-on-inverted);
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 550;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease;
}

.focus-deck__sound-chip.is-active {
  background: var(--accent-lime);
  border-color: var(--accent-lime);
  color: var(--accent-ink);
  font-weight: 650;
}

.focus-deck__sound-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  padding-top: 10px;
  border-top: 1px solid var(--hairline-inverted);
}

.focus-deck__sound-status,
.focus-deck__sound-controls {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.focus-deck__sound-accent {
  color: var(--accent-lime);
}

.focus-deck__sound-meta {
  display: grid;
  font-size: 0.82rem;
  color: var(--ink-on-inverted);
}

.focus-deck__sound-meta span {
  color: var(--ink-muted-inverted);
  font-size: 0.75rem;
}

.focus-deck__slider {
  width: 96px;
  min-height: 36px;
  accent-color: var(--accent-lime);
  cursor: pointer;
}

.focus-deck__vol {
  font-family: var(--font-mono);
  font-size: 0.78rem;
  color: var(--ink-muted-inverted);
}

.focus-deck__preview-btn {
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--hairline-inverted);
  border-radius: 999px;
  background: transparent;
  color: var(--ink-on-inverted);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

.focus-deck__preview-btn.is-active {
  background: var(--accent-lime);
  border-color: var(--accent-lime);
  color: var(--accent-ink);
}

.focus-deck__launch-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  min-height: 48px;
  padding: 0 20px;
  border: 0;
  border-radius: 999px;
  background: var(--accent-lime);
  color: var(--accent-ink);
  font: inherit;
  font-size: 0.95rem;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.14s var(--spring-smooth), opacity 0.14s ease;
}

.focus-deck__launch-btn:active {
  transform: scale(0.985);
}

.focus-deck__btn-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  width: 100%;
}

.focus-deck__btn-row--start {
  justify-content: flex-start;
}

.focus-deck__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid var(--hairline-strong);
  border-radius: 999px;
  font: inherit;
  font-size: 0.85rem;
  font-weight: 650;
  cursor: pointer;
}

.focus-deck__btn--primary {
  background: var(--accent-lime);
  border-color: var(--accent-lime);
  color: var(--accent-ink);
}

.focus-deck__btn--inv {
  background: rgba(244, 246, 238, 0.08);
  border-color: var(--hairline-inverted);
  color: var(--ink-on-inverted);
}

.focus-deck__btn--inv-danger {
  background: transparent;
  border-color: var(--danger-border);
  color: var(--danger);
}

.focus-deck__btn--surface {
  background: var(--surface-2);
  border-color: var(--hairline-strong);
  color: var(--ink-1);
}

.focus-deck__btn--danger {
  background: var(--danger-light);
  border-color: var(--danger-border);
  color: var(--danger);
}

.focus-deck__options {
  border-top: 1px solid var(--hairline-inverted);
  padding-top: 4px;
}

.focus-deck__options summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 44px;
  color: var(--ink-muted-inverted);
  font-size: 0.85rem;
  font-weight: 550;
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
  padding-top: 10px;
}

.focus-deck__options-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.focus-deck__field {
  display: grid;
  gap: 6px;
  min-width: 0;
  color: var(--ink-1);
  font-size: 0.84rem;
  font-weight: 600;
}

.focus-deck__field--inv {
  color: var(--ink-on-inverted);
}

.focus-deck__label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--ink-2);
  font-size: 0.82rem;
  font-weight: 600;
}

.focus-deck__label--inv {
  color: var(--ink-muted-inverted);
}

.focus-deck__input,
.focus-deck__select {
  box-sizing: border-box;
  width: 100%;
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid var(--hairline-strong);
  border-radius: var(--radius-row);
  background: var(--canvas);
  color: var(--ink-1);
  font: inherit;
  font-size: 0.9rem;
}

.focus-deck__input--inv,
.focus-deck__select--inv {
  background: rgba(244, 246, 238, 0.06);
  border-color: var(--hairline-inverted);
  color: var(--ink-on-inverted);
}

.focus-deck__select--inv option {
  background: var(--surface-inverted);
  color: var(--ink-on-inverted);
}

.focus-feel-check {
  display: grid;
  gap: 8px;
  width: 100%;
  padding-top: 10px;
  border-top: 1px solid var(--hairline-inverted);
}

.focus-feel-check__label {
  font-size: 0.82rem;
  color: var(--ink-muted-inverted);
}

.focus-feel-check__row,
.focus-settle__presets {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.focus-hero-chip {
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--hairline-inverted);
  border-radius: 999px;
  background: rgba(244, 246, 238, 0.05);
  color: var(--ink-on-inverted);
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 550;
  cursor: pointer;
}

.focus-hero-chip.is-active {
  background: var(--accent-lime);
  border-color: var(--accent-lime);
  color: var(--accent-ink);
  font-weight: 650;
}

.focus-feel-check__note {
  margin: 0;
  font-size: 0.84rem;
  color: var(--ink-on-inverted);
}

/* Calm Secondary Tools Card (Settle first | Bedside note & voice) */
.focus-tools-card {
  display: grid;
  gap: 1rem;
  padding: clamp(1.1rem, 2.8vw, 1.5rem);
  border: 1px solid var(--hairline);
  border-radius: var(--radius-card);
  background: var(--surface-1);
  color: var(--ink-1);
}

.focus-tool-tabs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--hairline);
  border-radius: 14px;
  background: var(--surface-2);
}

.focus-tool-tab {
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: transparent;
  color: var(--ink-2);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
}

.focus-tool-tab.is-active {
  background: var(--surface-1);
  border-color: var(--hairline);
  color: var(--ink-1);
  box-shadow: var(--card-elev-1);
}

.focus-tools-sub {
  margin: 0;
  font-size: 0.85rem;
  color: var(--ink-2);
}

.focus-settle,
.focus-vault,
.focus-vault__voice {
  display: grid;
  gap: 12px;
}

.focus-vault__voice {
  padding-top: 12px;
  border-top: 1px solid var(--hairline);
}

.focus-feel-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--hairline-strong);
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--ink-1);
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 550;
  cursor: pointer;
}

.focus-feel-chip.is-active {
  background: var(--accent-lime);
  border-color: var(--accent-olive-border);
  color: var(--accent-ink);
  font-weight: 650;
}

.focus-settle__ring-row {
  display: flex;
  align-items: center;
  gap: 16px;
}

.focus-settle__svg {
  width: 80px;
  height: 80px;
  flex-shrink: 0;
}

.focus-settle__ring-track {
  stroke: var(--hairline);
}

.focus-settle__ring-fill {
  stroke: var(--accent-olive);
  transition: stroke-dashoffset 0.2s linear;
}

.focus-settle__meta {
  display: grid;
  gap: 4px;
}

.focus-settle__count {
  font-family: var(--font-mono);
  font-size: 1.5rem;
  font-weight: 600;
  color: var(--ink-1);
}

.focus-settle__script {
  margin: 0;
  font-size: 0.875rem;
  color: var(--ink-2);
  line-height: 1.45;
}

.focus-settle__selfcheck {
  display: grid;
  gap: 8px;
}

.focus-settle__sliders {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.focus-settle__sliders label {
  display: grid;
  gap: 4px;
  font-size: 0.84rem;
}

.focus-settle__sliders input[type='range'] {
  width: 100%;
  min-height: 44px;
  accent-color: var(--accent-olive);
  cursor: pointer;
}

.focus-check-row {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  font-size: 0.85rem;
  color: var(--ink-1);
  cursor: pointer;
}

.focus-check-row--inv {
  color: var(--ink-on-inverted);
}

.focus-check-box {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  flex-shrink: 0;
}

.focus-check-box input[type='checkbox'] {
  appearance: none;
  width: 20px;
  height: 20px;
  margin: 0;
  border: 1.5px solid color-mix(in srgb, var(--ink-on-inverted) 46%, transparent);
  border-radius: 6px;
  background: transparent;
  cursor: pointer;
}

.focus-check-box--surface input[type='checkbox'] {
  border-color: var(--hairline-strong);
  background: var(--canvas);
}

.focus-check-box input[type='checkbox']:checked {
  background: var(--accent-lime);
  border-color: var(--accent-lime);
}

.focus-check-box__tick {
  position: absolute;
  color: var(--accent-ink);
  pointer-events: none;
}

.focus-vault__msg {
  font-size: 0.84rem;
  color: var(--accent-olive);
  font-weight: 600;
}

.focus-vault__error {
  margin: 0;
  font-size: 0.84rem;
  color: var(--danger);
  font-weight: 600;
}

.focus-clip-list {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.focus-clip-row {
  display: grid;
  gap: 8px;
  padding: 10px 0;
  border-top: 1px solid var(--hairline);
}

.focus-clip-row__head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 6px;
}

.focus-clip-row__meta {
  font-family: var(--font-mono);
  font-size: 0.76rem;
  color: var(--ink-3);
}

.focus-clip-audio {
  width: 100%;
}

.focus-deck :is(button, summary, input, select, textarea):focus-visible {
  outline: 2px solid var(--accent-lime);
  outline-offset: 2px;
}

.focus-tools-card :is(button, input, textarea):focus-visible {
  outline: 2px solid var(--ink-1);
  outline-offset: 2px;
}

@media (max-width: 640px) {
  .focus-deck__presets {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .focus-deck__sounds {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .focus-deck__options-row,
  .focus-settle__sliders {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .focus-deck__ring-fill,
  .focus-deck__preset,
  .focus-deck__sound-chip,
  .focus-deck__launch-btn,
  .focus-deck__chevron,
  .focus-settle__ring-fill {
    transition: none;
    transform: none;
  }
}
</style>
