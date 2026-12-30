<script setup>
import { inject } from 'vue';
import {
  Play,
  Volume2,
  VolumeX,
} from 'lucide-vue-next';
import { SETTINGS_CTX_KEY } from './settingsContext';

const {
  auditionCue,
  handleSetProfile,
  handleToggleSound,
  handleVolumeChange,
  soundEnabled,
  soundProfile,
  soundVolume,
} = inject(SETTINGS_CTX_KEY);
</script>

<template>
<section class="pset-pane" aria-labelledby="pset-sound-title">
  <div class="pset-panel">
    <div class="pset-panel__head">
      <div>
        <h4 id="pset-sound-title" class="pset-h4">Check-in chime</h4>
        <p class="pset-muted">Play a gentle offline Web Audio chime when you mark a habit kept.</p>
      </div>
      <button
        id="proto-audio-toggle-btn"
        type="button"
        class="pset-btn"
        :class="soundEnabled ? 'pset-btn--primary' : 'pset-btn--secondary'"
        :aria-pressed="soundEnabled"
        @click="handleToggleSound"
      >
        <Volume2 v-if="soundEnabled" :size="16" aria-hidden="true" />
        <VolumeX v-else :size="16" aria-hidden="true" />
        <span>{{ soundEnabled ? 'Sound on' : 'Muted' }}</span>
      </button>
    </div>
  </div>

  <div class="pset-panel">
    <div class="pset-panel__head">
      <label for="proto-audio-volume-slider" class="pset-label">Volume</label>
      <span class="pset-value mono-num">{{ soundVolume }}%</span>
    </div>
    <input
      id="proto-audio-volume-slider"
      v-model.number="soundVolume"
      type="range"
      min="0"
      max="100"
      step="5"
      :disabled="!soundEnabled"
      class="pset-slider"
      @input="handleVolumeChange"
    />
  </div>

  <div class="pset-panel">
    <span class="pset-label">Chime style</span>
    <div class="pset-choice-grid pset-choice-grid--3">
      <button
        type="button"
        class="pset-choice-btn"
        :class="{ 'pset-choice-btn--active': soundProfile === 'epic' }"
        :disabled="!soundEnabled"
        @click="handleSetProfile('epic')"
      >
        <strong>Bright</strong>
        <span>A fuller chime.</span>
      </button>
      <button
        type="button"
        class="pset-choice-btn"
        :class="{ 'pset-choice-btn--active': soundProfile === 'zen' }"
        :disabled="!soundEnabled"
        @click="handleSetProfile('zen')"
      >
        <strong>Quiet</strong>
        <span>A softer chime.</span>
      </button>
      <button
        type="button"
        class="pset-choice-btn"
        :class="{ 'pset-choice-btn--active': soundProfile === 'minimal' }"
        :disabled="!soundEnabled"
        @click="handleSetProfile('minimal')"
      >
        <strong>Short</strong>
        <span>A brief click.</span>
      </button>
    </div>
  </div>

  <div class="pset-panel">
    <span class="pset-label">Preview sounds</span>
    <div class="pset-actions-start">
      <button
        id="proto-audition-anchor-btn"
        type="button"
        class="pset-btn pset-btn--secondary"
        :disabled="!soundEnabled"
        @click="auditionCue('anchor')"
      >
        <Play :size="15" aria-hidden="true" />
        <span>Check-in chime</span>
      </button>
      <button
        id="proto-audition-gong-btn"
        type="button"
        class="pset-btn pset-btn--secondary"
        :disabled="!soundEnabled"
        @click="auditionCue('highfive')"
      >
        <Play :size="15" aria-hidden="true" />
        <span>Milestone chime</span>
      </button>
      <button
        id="proto-audition-emote-btn"
        type="button"
        class="pset-btn pset-btn--secondary"
        :disabled="!soundEnabled"
        @click="auditionCue('emote')"
      >
        <Play :size="15" aria-hidden="true" />
        <span>Reminder pulse</span>
      </button>
    </div>
  </div>
</section>

<!-- ── APPEARANCE ── -->
</template>
