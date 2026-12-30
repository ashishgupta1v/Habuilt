<script setup>
import { inject } from 'vue';
import {
  RotateCcw,
  Sparkles,
} from 'lucide-vue-next';
import { SETTINGS_CTX_KEY } from './settingsContext';

const {
  fixedFloor,
  fixedFull,
  fixedHalf,
  floorPct,
  fullPct,
  halfPct,
  previewPoints,
  resetTiersToDefault,
  scoringMode,
  todayPossibleDailyPoints,
} = inject(SETTINGS_CTX_KEY);
</script>

<template>
<section class="pset-pane" aria-labelledby="pset-goals-title">
  <div class="pset-note-banner">
    <Sparkles :size="16" class="pset-icon-accent" aria-hidden="true" />
    <p>
      Scheduled points today: <strong class="mono-num">{{ todayPossibleDailyPoints }} pts</strong>. Milestones can scale automatically or use fixed point thresholds.
    </p>
  </div>

  <div class="pset-choice-grid pset-choice-grid--2">
    <button
      type="button"
      class="pset-choice-btn"
      :class="{ 'pset-choice-btn--active': scoringMode === 'percent' }"
      :aria-pressed="scoringMode === 'percent'"
      @click="scoringMode = 'percent'"
    >
      <strong>Scale by percentage</strong>
      <span>Adjusts automatically as your list changes.</span>
    </button>
    <button
      type="button"
      class="pset-choice-btn"
      :class="{ 'pset-choice-btn--active': scoringMode === 'fixed' }"
      :aria-pressed="scoringMode === 'fixed'"
      @click="scoringMode = 'fixed'"
    >
      <strong>Fixed points</strong>
      <span>Use exact daily point numbers.</span>
    </button>
  </div>

  <div v-if="scoringMode === 'percent'" class="pset-stack">
    <div class="pset-panel pset-panel--tier pset-tone--tier-light">
      <div class="pset-panel__head">
        <label for="pset-goal-floor" class="pset-label">Baseline target</label>
        <span class="pset-tier-badge mono-num">{{ floorPct }}% ({{ previewPoints.floor }} pts)</span>
      </div>
      <input id="pset-goal-floor" v-model.number="floorPct" type="range" min="10" max="40" step="5" class="pset-slider pset-slider--tier" />
      <p class="pset-muted">A lighter minimum to protect your rhythm on busy days.</p>
    </div>

    <div class="pset-panel pset-panel--tier pset-tone--tier-solid">
      <div class="pset-panel__head">
        <label for="pset-goal-half" class="pset-label">Steady day target</label>
        <span class="pset-tier-badge mono-num">{{ halfPct }}% ({{ previewPoints.half }} pts)</span>
      </div>
      <input id="pset-goal-half" v-model.number="halfPct" type="range" min="35" max="75" step="5" class="pset-slider pset-slider--tier" />
      <p class="pset-muted">A solid midpoint for ordinary weekdays.</p>
    </div>

    <div class="pset-panel pset-panel--tier pset-tone--tier-full">
      <div class="pset-panel__head">
        <label for="pset-goal-full" class="pset-label">Full day target</label>
        <span class="pset-tier-badge mono-num">{{ fullPct }}% ({{ previewPoints.full }} pts)</span>
      </div>
      <input id="pset-goal-full" v-model.number="fullPct" type="range" min="80" max="120" step="5" class="pset-slider pset-slider--tier" />
      <p class="pset-muted">Your complete planned score for the day.</p>
    </div>
  </div>

  <div v-else class="pset-grid-3">
    <label class="pset-field">
      <span>Baseline (pts)</span>
      <input v-model.number="fixedFloor" type="number" min="1" max="100" class="pset-input mono-num" />
    </label>
    <label class="pset-field">
      <span>Steady day (pts)</span>
      <input v-model.number="fixedHalf" type="number" min="1" max="100" class="pset-input mono-num" />
    </label>
    <label class="pset-field">
      <span>Full day (pts)</span>
      <input v-model.number="fixedFull" type="number" min="1" max="100" class="pset-input mono-num" />
    </label>
  </div>

  <div class="pset-preview">
    <div class="pset-preview__head">
      <h4 id="pset-goals-title" class="pset-h4">Preview on today’s list</h4>
      <button type="button" class="pset-btn pset-btn--ghost" @click="resetTiersToDefault">
        <RotateCcw :size="15" aria-hidden="true" />
        <span>Reset defaults</span>
      </button>
    </div>
    <dl class="pset-preview__grid">
      <div class="pset-preview__stat pset-tone--tier-light">
        <dt>Baseline</dt>
        <dd class="mono-num">{{ previewPoints.floor }} pts</dd>
      </div>
      <div class="pset-preview__stat pset-tone--tier-solid">
        <dt>Steady day</dt>
        <dd class="mono-num">{{ previewPoints.half }} pts</dd>
      </div>
      <div class="pset-preview__stat pset-tone--tier-full">
        <dt>Full day</dt>
        <dd class="mono-num">{{ previewPoints.full }} pts</dd>
      </div>
    </dl>
  </div>
</section>

<!-- ── SCHEDULE & DAYLIGHT ── -->
</template>
