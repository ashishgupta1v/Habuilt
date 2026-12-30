<script setup>
import { inject } from 'vue';
import {
  RotateCcw,
} from 'lucide-vue-next';
import { SETTINGS_CTX_KEY } from './settingsContext';

const {
  appearanceTextSizeOptions,
  appearanceThemeOptions,
  appearanceWeekStartOptions,
  currentAppearance,
  isAppearanceDefault,
  resetAppearance,
  setAppearanceField,
  appearanceError,
  appearanceSaving,
} = inject(SETTINGS_CTX_KEY);
</script>

<template>
<section class="pset-pane" aria-labelledby="pset-appearance-title">
  <div class="pset-panel">
    <div class="pset-panel__head">
      <div>
        <h4 id="pset-appearance-title" class="pset-h4">Theme</h4>
        <p class="pset-muted">Applies right away across every screen on this device and syncs to your account.</p>
      </div>
      <button
        type="button"
        class="pset-btn pset-btn--secondary"
        :disabled="isAppearanceDefault || appearanceSaving"
        @click="resetAppearance"
      >
        <RotateCcw :size="15" aria-hidden="true" />
        <span>Reset to default</span>
      </button>
    </div>
    <div class="pset-appearance-themes" role="group" aria-label="Theme mode">
      <button
        v-for="opt in appearanceThemeOptions"
        :key="opt.value"
        type="button"
        class="pset-choice-btn pset-appearance-card"
        :class="{ 'is-selected': currentAppearance.themeMode === opt.value }"
        :aria-pressed="currentAppearance.themeMode === opt.value"
        @click="setAppearanceField({ themeMode: opt.value })"
      >
        <span
          class="pset-appearance-swatch"
          :class="opt.swatchClass"
          aria-hidden="true"
        >
          <span class="pset-appearance-swatch__card"></span>
          <span class="pset-appearance-swatch__pill"></span>
        </span>
        <span class="pset-appearance-card__copy">
          <strong>{{ opt.label }}</strong>
          <small>{{ opt.detail }}</small>
        </span>
      </button>
    </div>
  </div>

  <div class="pset-panel">
    <div class="pset-toggle-row">
      <div>
        <h4 class="pset-h4">High contrast</h4>
        <p class="pset-muted">Boosts text contrast to 7:1+, adds solid 2px borders and 3px focus rings, and flattens soft tints.</p>
      </div>
      <button
        id="pset-high-contrast-switch"
        type="button"
        role="switch"
        class="pset-switch"
        :class="{ 'is-on': currentAppearance.highContrast }"
        :aria-checked="currentAppearance.highContrast"
        aria-label="High contrast"
        @click="setAppearanceField({ highContrast: !currentAppearance.highContrast })"
      >
        <span class="pset-switch__thumb" aria-hidden="true"></span>
      </button>
    </div>
  </div>

  <div class="pset-panel">
    <div class="pset-panel__head">
      <div>
        <h4 class="pset-h4">Text size</h4>
        <p class="pset-muted">Scales labels, habits, and controls using your selected root size.</p>
      </div>
    </div>
    <div class="pset-choice-grid pset-choice-grid--3" role="group" aria-label="Text size">
      <button
        v-for="opt in appearanceTextSizeOptions"
        :key="opt.value"
        type="button"
        class="pset-choice-btn pset-appearance-size"
        :class="{ 'is-selected': currentAppearance.textSize === opt.value }"
        :aria-pressed="currentAppearance.textSize === opt.value"
        @click="setAppearanceField({ textSize: opt.value })"
      >
        <strong>{{ opt.label }}</strong>
        <small class="mono-num">{{ opt.detail }}</small>
      </button>
    </div>
  </div>

  <div class="pset-panel">
    <div class="pset-panel__head">
      <div>
        <h4 class="pset-h4">Week starts on</h4>
        <p class="pset-muted">Updates calendar grids, Review, and weekly goal boundaries immediately. Saved check-ins stay untouched.</p>
      </div>
    </div>
    <div class="pset-choice-grid pset-choice-grid--2" role="group" aria-label="Week starts on">
      <button
        v-for="opt in appearanceWeekStartOptions"
        :key="opt.value"
        type="button"
        class="pset-choice-btn pset-appearance-size"
        :class="{ 'is-selected': currentAppearance.weekStart === opt.value }"
        :aria-pressed="currentAppearance.weekStart === opt.value"
        @click="setAppearanceField({ weekStart: opt.value })"
      >
        <strong>{{ opt.label }}</strong>
        <small>{{ opt.detail }}</small>
      </button>
    </div>
  </div>

  <div class="pset-panel pset-appearance-preview" aria-label="Appearance preview">
    <div class="pset-appearance-preview__row">
      <div>
        <p class="pset-appearance-preview__title">Keep one small habit today</p>
        <p class="pset-muted">Previewing {{ currentAppearance.themeMode }} theme{{ currentAppearance.highContrast ? ', high contrast' : '' }}, {{ currentAppearance.textSize === 'xl' ? '125%' : currentAppearance.textSize === 'lg' ? '112.5%' : '100%' }} text.</p>
      </div>
      <span class="pset-appearance-preview__chip">Mark kept</span>
    </div>
    <p v-if="appearanceError" class="pset-inline-error" role="status">{{ appearanceError }}</p>
    <p v-else-if="appearanceSaving" class="pset-muted" role="status">Syncing to your account…</p>
  </div>
</section>

<!-- ── DAILY GOALS (SCORING) ── -->
</template>
