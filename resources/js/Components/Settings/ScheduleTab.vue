<script setup>
import { inject } from 'vue';
import {
  MapPin,
  Navigation,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-vue-next';
import { SETTINGS_CTX_KEY } from './settingsContext';

const {
  SOLAR_CITY_PRESETS,
  activeQuietWeek,
  addCustomSlot,
  computedSolarSchedule,
  handleApplyCityPreset,
  handleDetectGps,
  handleSaveCustomCoords,
  handleToggleSolarMode,
  isGpsLocating,
  localLat,
  localLon,
  localSlots,
  quietActiveHabits,
  quietCoreIds,
  quietIncludeToday,
  removeCustomSlot,
  resetSlotsToDefault,
  solarCalculationMode,
  startSettingsQuietWeek,
  toggleSettingsQuietCore,
  userCoordinates,
  quietWeek,
  quietWeekSaving,
  emit,
} = inject(SETTINGS_CTX_KEY);
</script>

<template>
<section class="pset-pane" aria-labelledby="pset-schedule-title">
  <div class="pset-panel">
    <div class="pset-panel__head">
      <div>
        <h4 class="pset-h4">Quiet week / Bare minimum</h4>
        <p class="pset-muted">Pause non-core habits for 7 days and protect 1–3 essentials. Past check-ins and points stay untouched.</p>
      </div>
      <span class="pset-status-pill" :class="{ 'pset-status-pill--active': activeQuietWeek }">
        {{ activeQuietWeek ? `Until ${quietWeek.endOn}` : 'Off' }}
      </span>
    </div>

    <template v-if="activeQuietWeek">
      <div class="pset-actions-start">
        <button
          type="button"
          class="pset-btn pset-btn--secondary"
          :disabled="quietWeekSaving"
          @click="emit('restore-quiet-week')"
        >
          <RotateCcw :size="15" aria-hidden="true" />
          <span>{{ quietWeekSaving ? 'Restoring…' : 'End quiet week early' }}</span>
        </button>
      </div>
    </template>
    <template v-else-if="quietActiveHabits.length">
      <div class="pset-chip-row">
        <button
          v-for="habit in quietActiveHabits"
          :key="`sqw-${habit.id}`"
          type="button"
          class="pset-chip"
          :class="{ 'pset-chip--active': quietCoreIds.includes(String(habit.id)) }"
          :aria-pressed="quietCoreIds.includes(String(habit.id))"
          :disabled="quietWeekSaving || (!quietCoreIds.includes(String(habit.id)) && quietCoreIds.length >= 3)"
          @click="toggleSettingsQuietCore(habit.id)"
        >
          {{ habit.name }}
        </button>
      </div>
      <label class="pset-check-row">
        <input v-model="quietIncludeToday" type="checkbox" :disabled="quietWeekSaving" />
        <span>Include today (off by default)</span>
      </label>
      <div class="pset-actions-start">
        <button
          type="button"
          class="pset-btn pset-btn--secondary"
          :disabled="quietWeekSaving"
          @click="startSettingsQuietWeek"
        >
          {{ quietWeekSaving ? 'Applying…' : 'Start quiet week (7 days)' }}
        </button>
      </div>
    </template>
  </div>

  <div class="pset-panel">
    <div class="pset-panel__head">
      <div>
        <h4 id="pset-schedule-title" class="pset-h4">Time blocks</h4>
        <p class="pset-muted">Customize the group labels and hours used on Today and Habits.</p>
      </div>
      <button type="button" class="pset-btn pset-btn--ghost" @click="resetSlotsToDefault">
        <RotateCcw :size="15" aria-hidden="true" />
        <span>Reset defaults</span>
      </button>
    </div>

    <div class="pset-slots">
      <div v-for="(slot, key) in localSlots" :key="key" class="pset-slot-row">
        <label class="pset-field">
          <span>Block name</span>
          <input v-model="slot.label" type="text" class="pset-input" placeholder="e.g. Morning" />
        </label>
        <label class="pset-field">
          <span>Time window</span>
          <input v-model="slot.time" type="text" class="pset-input mono-num" placeholder="e.g. 05:00 to 08:30" />
        </label>
        <button
          v-if="!['morning', 'work', 'evening'].includes(key)"
          type="button"
          class="pset-btn pset-btn--danger pset-btn--icon"
          aria-label="Remove time block"
          @click="removeCustomSlot(key)"
        >
          <Trash2 :size="16" aria-hidden="true" />
        </button>
      </div>
    </div>

    <div class="pset-actions-start">
      <button type="button" class="pset-btn pset-btn--secondary" @click="addCustomSlot">
        <Plus :size="16" aria-hidden="true" />
        <span>Add time block</span>
      </button>
    </div>
  </div>

  <div class="pset-panel">
    <div class="pset-panel__head">
      <div>
        <h4 class="pset-h4">Daylight schedule</h4>
        <p class="pset-muted">Match atmosphere to local sunrise and sunset on this device, or use fixed hours.</p>
      </div>
      <span class="pset-status-pill" :class="{ 'pset-status-pill--active': solarCalculationMode === 'astronomical' }">
        {{ solarCalculationMode === 'astronomical' ? 'Sunlight active' : 'Fixed clock' }}
      </span>
    </div>

    <div class="pset-choice-grid pset-choice-grid--2">
      <button
        id="proto-solar-mode-astronomical"
        type="button"
        class="pset-choice-btn"
        :class="{ 'pset-choice-btn--active': solarCalculationMode === 'astronomical' }"
        @click="handleToggleSolarMode('astronomical')"
      >
        <strong>Sunlight hours</strong>
        <span>Calculated offline from coordinates.</span>
      </button>
      <button
        id="proto-solar-mode-fixed"
        type="button"
        class="pset-choice-btn"
        :class="{ 'pset-choice-btn--active': solarCalculationMode === 'fixed' }"
        @click="handleToggleSolarMode('fixed')"
      >
        <strong>Fixed clock</strong>
        <span>Static day boundaries (05:00, 09:00, 17:00, 21:00).</span>
      </button>
    </div>

    <div class="pset-solar-readout">
      <div class="pset-solar-readout__head">
        <strong>{{ userCoordinates.city || 'Saved coordinates' }}</strong>
        <span class="pset-muted mono-num">
          ({{ (userCoordinates.lat || 0).toFixed(4) }}, {{ (userCoordinates.lon || 0).toFixed(4) }})
        </span>
      </div>
      <dl class="pset-solar-times">
        <div><dt>Dawn</dt><dd class="mono-num">{{ computedSolarSchedule.dawn || '05:30' }}</dd></div>
        <div><dt>Sunrise</dt><dd class="mono-num">{{ computedSolarSchedule.sunrise || '06:00' }}</dd></div>
        <div><dt>Midday</dt><dd class="mono-num">{{ computedSolarSchedule.solarNoon || '12:00' }}</dd></div>
        <div><dt>Sunset</dt><dd class="mono-num">{{ computedSolarSchedule.sunset || '18:00' }}</dd></div>
        <div><dt>Dusk</dt><dd class="mono-num">{{ computedSolarSchedule.dusk || '18:30' }}</dd></div>
      </dl>
    </div>

    <div class="pset-chips">
      <button
        v-for="preset in SOLAR_CITY_PRESETS"
        :key="preset.city"
        type="button"
        class="pset-chip"
        :class="{ 'pset-chip--active': userCoordinates.city === preset.city }"
        @click="handleApplyCityPreset(preset)"
      >
        {{ preset.label }}
      </button>
    </div>

    <div class="pset-coords-grid">
      <label class="pset-field">
        <span>Latitude</span>
        <input v-model.number="localLat" type="number" step="0.0001" min="-90" max="90" class="pset-input mono-num" />
      </label>
      <label class="pset-field">
        <span>Longitude</span>
        <input v-model.number="localLon" type="number" step="0.0001" min="-180" max="180" class="pset-input mono-num" />
      </label>
      <div class="pset-coords-actions">
        <button type="button" class="pset-btn pset-btn--secondary" @click="handleSaveCustomCoords">
          <MapPin :size="15" aria-hidden="true" />
          <span>Apply</span>
        </button>
        <button type="button" class="pset-btn pset-btn--secondary" :disabled="isGpsLocating" @click="handleDetectGps">
          <Navigation :size="15" aria-hidden="true" />
          <span>{{ isGpsLocating ? 'Locating…' : 'Use GPS' }}</span>
        </button>
      </div>
    </div>
  </div>
</section>

<!-- ── STARTER ROUTINES ── -->
</template>
