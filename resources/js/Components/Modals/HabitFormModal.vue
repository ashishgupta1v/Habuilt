<script setup>
import { ref, computed, nextTick, watch } from 'vue';
import {
  X,
  Archive,
  Check,
  Trash2,
  Clock,
  Calendar,
} from 'lucide-vue-next';
import { useCategoryTaxonomy } from '@/Composables/useCategoryTaxonomy';
import { readHabitSchedule } from '@/lib/habitEditing';

const props = defineProps({
  isOpen: { type: Boolean, default: false },
  habit: { type: Object, default: null }, // null for add, object for edit
  defaultSlot: { type: String, default: 'morning' },
  activeProtocolId: { type: String, default: 'default' },
  userId: { type: String, default: 'guest' },
  saving: Boolean,
  recovering: Boolean,
  habitTiming: { type: Object, default: null },
});

const emit = defineEmits(['close', 'save', 'archive', 'delete']);

// Form Reactive State
const name = ref('');
const isTimed = ref(true);
const startTime = ref('06:00');
const endTime = ref('06:30');
const timeSlot = ref('morning'); // 'morning' | 'work' | 'evening' | 'anytime' | 'weekly'
const category = ref('fitness'); // 'fitness' | 'nutrition' | 'work' | 'family' | 'rest' | 'ops'
const points = ref(1);
const scheduleType = ref('all'); // 'all' | 'weekdays' | 'weekends' | 'custom'
const customDays = ref([1, 2, 3, 4, 5, 6, 7]); // 1=Mon .. 7=Sun
const hint = ref('');
const validationError = ref('');
const invalidField = ref('');
const confirmAction = ref('');
const dialog = ref(null);
const nameInput = ref(null);
let returnFocus = null;
let originalValues;

function clearError() {
  validationError.value = '';
  invalidField.value = '';
}

function close() {
  if (!props.saving) emit('close');
}

watch(() => props.isOpen, async (isOpen) => {
  if (isOpen) {
    returnFocus = document.activeElement;
    await nextTick();
    nameInput.value?.focus();
  } else {
    await nextTick();
    if (returnFocus?.isConnected) returnFocus.focus();
  }
});

function keepTabInDialog(event) {
  const controls = [...(dialog.value?.querySelectorAll('button, input, select, textarea, summary') || [])]
    .filter(item => !item.matches(':disabled'))
    .filter((item) => item.getClientRects().length > 0);
  if (!controls.length) return;
  const end = event.shiftKey ? controls[0] : controls.at(-1);
  if (document.activeElement !== end) return;
  event.preventDefault();
  (event.shiftKey ? controls.at(-1) : controls[0]).focus();
}

// Smart Suggestions
const habitPresets = [
  { name: 'Spinal Mobility — In Bed', slot: 'morning', cat: 'fitness', pts: 1, time: { start: '05:00', end: '05:15' }, hint: 'Cat-cow, thoracic extensions, gentle hamstring stretch' },
  { name: '500ml Warm Water + Lemon', slot: 'morning', cat: 'nutrition', pts: 1, time: { start: '05:15', end: '05:20' }, hint: 'With 1 pinch pink Himalayan salt + B12/ALA' },
  { name: 'Padma Sadhana & Surya Namaskar', slot: 'morning', cat: 'fitness', pts: 2, time: { start: '05:20', end: '05:40' }, hint: 'Synchronize breath with movement' },
  { name: 'Sudarshan Kriya & Pranayama', slot: 'morning', cat: 'rest', pts: 2, time: { start: '05:40', end: '05:55' }, hint: '3 stages pranayama followed by Kriya' },
  { name: 'Meditation & Deep Silence', slot: 'morning', cat: 'rest', pts: 1, time: { start: '05:55', end: '06:05' }, hint: 'Witness mode, zero effort' },
  { name: 'Deep Architecture Focus Block 1', slot: 'work', cat: 'work', pts: 3, time: { start: '08:45', end: '10:15' }, hint: 'No Slack, phone in airplane mode, high-leverage coding' },
  { name: 'High-Leverage Work Block 2', slot: 'work', cat: 'work', pts: 2, time: { start: '11:00', end: '12:30' }, hint: 'Core product milestones & pipeline execution' },
  { name: 'Balanced Protein Lunch', slot: 'work', cat: 'nutrition', pts: 1, time: { start: '13:00', end: '13:45' }, hint: 'Whole foods + cooked vegetables + D3/Omega-3' },
  { name: 'Post-Lunch 15m Walk', slot: 'work', cat: 'fitness', pts: 1, time: { start: '13:45', end: '14:00' }, hint: 'Gentle digestion stroll, natural sunlight' },
  { name: 'Workday Shutdown Ritual', slot: 'evening', cat: 'work', pts: 1, time: { start: '18:30', end: '18:35' }, hint: 'Close tabs, clean workspace, set top 3 for tomorrow' },
  { name: 'Family Stroller Walk', slot: 'evening', cat: 'family', pts: 2, time: { start: '18:35', end: '19:05' }, hint: '100% presence with family, zero screen check' },
  { name: 'Shared Family Dinner', slot: 'evening', cat: 'family', pts: 1, time: { start: '19:25', end: '20:15' }, hint: 'Warm cooked meal, mindful conversations' },
  { name: 'Day Journaling & 3 Wins Log', slot: 'evening', cat: 'rest', pts: 1, time: { start: '21:00', end: '21:05' }, hint: 'Record what went well and key learnings' },
  { name: 'Night Supplement — Magnesium', slot: 'evening', cat: 'nutrition', pts: 1, time: { start: '21:15', end: '21:20' }, hint: 'Magnesium glycinate with warm water/milk' },
  { name: 'Lights Out & Deep Recovery Sleep', slot: 'evening', cat: 'rest', pts: 2, time: { start: '21:30', end: '05:00' }, hint: 'Pitch black, cool bedroom, 7-8 hours target' },
  { name: 'Drink 3.5L Daily Water Protocol', slot: 'anytime', cat: 'nutrition', pts: 1, timed: false, hint: 'Track 2 mineral bottles throughout the day' },
  { name: 'No Refined Sugar / Clean Whole Foods', slot: 'anytime', cat: 'nutrition', pts: 2, timed: false, hint: 'Zero processed sugar, zero junk food' },
  { name: 'Movement Break Every 45 Minutes', slot: 'anytime', cat: 'fitness', pts: 1, timed: false, hint: 'Stand up, decompress spine, drink water' },
];

const { categories: categoryOptions, reloadCategories: reloadTaxonomyCategories } = useCategoryTaxonomy(
  () => props.activeProtocolId || 'default',
  () => props.userId || 'guest'
);

const dayOptions = [
  { id: 1, label: 'Mon' },
  { id: 2, label: 'Tue' },
  { id: 3, label: 'Wed' },
  { id: 4, label: 'Thu' },
  { id: 5, label: 'Fri' },
  { id: 6, label: 'Sat' },
  { id: 7, label: 'Sun' },
];

// Helper: parse HH:MM to minutes
const toMinutes = (timeStr) => {
  if (!timeStr || !timeStr.includes(':')) return 0;
  const [h, m] = timeStr.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

// Duration Calculation
const durationMinutes = computed(() => {
  if (!isTimed.value || !startTime.value || !endTime.value) return 0;
  let diff = toMinutes(endTime.value) - toMinutes(startTime.value);
  if (diff < 0) diff += 1440; // crosses midnight
  return diff;
});

const formattedDuration = computed(() => {
  const mins = durationMinutes.value;
  if (!mins) return '';
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
});

// Auto-determine slot from start time
const computedSlot = computed(() => {
  if (!isTimed.value) return timeSlot.value;
  const mins = toMinutes(startTime.value);
  if (mins >= 4 * 60 && mins < 8 * 60 + 30) return 'morning'; // 04:00–08:30
  if (mins >= 8 * 60 + 30 && mins < 18 * 60 + 30) return 'work'; // 08:30–18:30
  if (mins >= 18 * 60 + 30 && mins < 21 * 60 + 30) return 'evening'; // 18:30–21:30
  return 'evening';
});

// Apply a preset
const applyPreset = (preset) => {
  name.value = preset.name;
  category.value = preset.cat;
  points.value = preset.pts;
  hint.value = preset.hint || '';
  if (preset.timed === false) {
    isTimed.value = false;
    timeSlot.value = preset.slot;
  } else if (preset.time) {
    isTimed.value = true;
    startTime.value = preset.time.start;
    endTime.value = preset.time.end;
  }
};

// Toggle custom day selection
const toggleCustomDay = (dayId) => {
  const idx = customDays.value.indexOf(dayId);
  if (idx > -1) {
    if (customDays.value.length > 1) customDays.value.splice(idx, 1);
  } else {
    customDays.value.push(dayId);
    customDays.value.sort((a, b) => a - b);
  }
};

// Reset or Populate form on open/change
watch(() => props.isOpen, (newVal) => {
  if (newVal) {
    if (typeof reloadTaxonomyCategories === 'function') {
      reloadTaxonomyCategories();
    }
    clearError();
    confirmAction.value = '';
    timeSlot.value = props.habit?.timeSlot || props.defaultSlot || 'morning';
    startTime.value = '06:00';
    endTime.value = '06:30';
    if (props.habit) {
      const savedTiming = props.habit.isTimed === false ? null : props.habitTiming;
      name.value = savedTiming ? (props.habit.name || '').replace(/^\d{2}:\d{2}\s+(?=\S)/, '') : props.habit.name || '';
      points.value = Number(props.habit.points) || 1;
      category.value = props.habit.category || 'fitness';
      hint.value = props.habit.hint || '';
      isTimed.value = Boolean(savedTiming);
      if (savedTiming) {
        startTime.value = savedTiming.start.padStart(5, '0');
        endTime.value = savedTiming.end.padStart(5, '0');
      }
      const schedule = readHabitSchedule(props.habit);
      scheduleType.value = schedule.type;
      customDays.value = schedule.days;
    } else {
      // Add mode default
      name.value = '';
      points.value = 1;
      category.value = 'fitness';
      hint.value = '';
      isTimed.value = true;
      scheduleType.value = 'all';
      customDays.value = [1, 2, 3, 4, 5, 6, 7];

      if (props.defaultSlot === 'work') {
        startTime.value = '09:00';
        endTime.value = '10:30';
        category.value = 'work';
      } else if (props.defaultSlot === 'evening') {
        startTime.value = '18:30';
        endTime.value = '19:00';
        category.value = 'family';
      } else if (props.defaultSlot === 'anytime') {
        isTimed.value = false;
        timeSlot.value = 'anytime';
        category.value = 'nutrition';
      } else {
        startTime.value = '06:00';
        endTime.value = '06:30';
        category.value = 'fitness';
      }
    }
    originalValues = formValues();
  }
}, { immediate: true });

function formValues() {
  return {
    name: name.value.trim(), points: Number(points.value), category: category.value, hint: hint.value.trim(),
    timing: isTimed.value ? [true, startTime.value, endTime.value] : [false, timeSlot.value],
    schedule: [scheduleType.value, ...(scheduleType.value === 'custom' ? customDays.value : [])],
  };
}

function invalid(field, message) {
  invalidField.value = field;
  validationError.value = message;
  nextTick(() => dialog.value?.querySelector(`#habit-${field}`)?.focus());
}

function handleSave() {
  if (props.saving || confirmAction.value) return;
  const values = formValues();
  const changed = field => !props.habit || JSON.stringify(values[field]) !== JSON.stringify(originalValues[field]);
  if (!values.name) return invalid('name', 'Enter a habit name.');
  if (changed('points') && (!Number.isInteger(values.points) || values.points < 1 || values.points > 100)) {
    return invalid('points', 'Enter a whole number from 1 to 100.');
  }
  if (changed('timing') && isTimed.value) {
    if (!startTime.value) return invalid('start', 'Choose a start time.');
    if (!endTime.value || endTime.value === startTime.value) return invalid('end', 'Choose an end time that differs from the start.');
  }
  if (changed('schedule') && scheduleType.value === 'custom' && customDays.value.length === 0) {
    return invalid('days', 'Choose at least one day.');
  }

  const payload = { id: props.habit?.id ?? `c-${crypto.randomUUID?.() || Date.now()}` };
  for (const field of ['points', 'category', 'hint']) {
    if (changed(field)) payload[field] = values[field];
  }
  if (changed('name') || changed('timing')) {
    payload.name = values.name;
    // Legacy schedules can be stored only in the name. Preserve their timing on rename.
    if (isTimed.value && (changed('timing') || !props.habit?.startTime)) {
      payload.startTime = startTime.value;
      payload.endTime = endTime.value;
    }
  }
  if (changed('timing')) {
    payload.isTimed = isTimed.value;
    payload.startTime = isTimed.value ? startTime.value : null;
    payload.endTime = isTimed.value ? endTime.value : null;
    payload.timeSlot = isTimed.value ? computedSlot.value : timeSlot.value;
    payload.time = isTimed.value ? startTime.value : timeSlot.value;
  }
  if (changed('schedule')) {
    const type = scheduleType.value;
    const selected = type === 'custom' ? customDays.value : type === 'weekdays' ? [1, 2, 3, 4, 5] : type === 'weekends' ? [6, 7] : [1, 2, 3, 4, 5, 6, 7];
    const days = selected.map(day => day % 7).sort((a, b) => a - b);
    Object.assign(payload, { schedule: type, scheduleType: type, days, daysOfWeek: days, customDays: type === 'custom' ? [...selected] : null });
  }
  emit('save', payload);
}

function confirmHabitAction() {
  if (props.saving || !props.habit) return;
  if (confirmAction.value === 'delete') emit('delete', props.habit.id);
  else emit('archive', { id: props.habit.id, archived: !props.habit.archived });
}
</script>

<template>
  <div v-if="isOpen" class="habit-modal-overlay" @click.self="close">
    <form ref="dialog" class="habit-modal-card" role="dialog" aria-modal="true" aria-labelledby="habit-dialog-title"
      novalidate @submit.prevent="handleSave" @keydown.tab="keepTabInDialog" @keydown.escape.stop.prevent="close">
      <!-- Modal Header -->
      <div class="habit-modal__header">
        <div class="habit-modal__header-left">
          <div>
            <h2 id="habit-dialog-title" class="habit-modal__title">{{ habit ? 'Edit habit' : 'Add a habit' }}</h2>
          </div>
        </div>
        <button type="button" class="habit-modal__close-btn" :disabled="saving" @click="close" aria-label="Close habit form">
          <X class="icon-sm" />
        </button>
      </div>

      <!-- Quick Template Suggestions (Add mode only) -->
      <div v-if="!habit" class="habit-modal__presets">
        <span class="habit-modal__presets-label">Suggestions</span>
        <div class="habit-modal__presets-scroll">
          <button
            v-for="(p, idx) in habitPresets.slice(0, 8)"
            :key="'preset-' + idx"
            type="button"
            class="habit-preset-chip"
            :disabled="saving"
            @click="applyPreset(p)"
          >
            + {{ p.name.length > 22 ? p.name.slice(0, 22) + '…' : p.name }}
          </button>
        </div>
      </div>

      <!-- Modal Body Form -->
      <div class="habit-modal__body">
        <fieldset class="habit-modal__fields" :disabled="saving" @input="clearError">
        <p v-if="recovering" class="habit-modal__review-note">Review this draft before saving it to your current list.</p>
        <!-- Error Banner -->
        <div v-if="validationError" id="habit-form-error" class="habit-modal__alert" role="alert">
          {{ validationError }}
        </div>

        <!-- 1. Habit Title -->
        <div class="habit-form-group">
          <label class="habit-form-label" for="habit-name">
            <span>Habit name</span>
          </label>
          <input
            v-model="name"
            id="habit-name"
            ref="nameInput"
            type="text"
            class="habit-form-input"
            placeholder="e.g. Walk outside"
            maxlength="120"
            required
            :aria-invalid="invalidField === 'name'"
            :aria-describedby="invalidField === 'name' ? 'habit-form-error' : undefined"
          />
        </div>

        <!-- 2. Timing Mode Switch & Pickers -->
        <div class="habit-form-group">
          <div class="habit-form-label-row">
            <label class="habit-form-label">
              <Clock class="icon-xs" />
              <span>Timing</span>
            </label>
            <div class="timing-segmented-toggle">
              <button
                type="button"
                class="timing-toggle-btn"
                :class="{ 'timing-toggle-btn--active': isTimed }"
                :aria-pressed="isTimed"
                @click="isTimed = true; clearError()"
              >
                At a set time
              </button>
              <button
                type="button"
                class="timing-toggle-btn"
                :class="{ 'timing-toggle-btn--active': !isTimed }"
                :aria-pressed="!isTimed"
                @click="isTimed = false; clearError()"
              >
                Anytime
              </button>
            </div>
          </div>

          <!-- Timed Activity: Start & End Time Pickers -->
          <div v-if="isTimed" class="timed-pickers-card">
            <div class="timed-pickers-row">
              <div class="time-field-box">
                <label class="time-field-caption" for="habit-start">Start time</label>
                <input
                  v-model="startTime"
                  id="habit-start"
                  type="time"
                  class="time-native-input"
                  :aria-invalid="invalidField === 'start'"
                  :aria-describedby="invalidField === 'start' ? 'habit-form-error' : undefined"
                  required
                />
              </div>

              <span class="time-field-arrow">→</span>

              <div class="time-field-box">
                <label class="time-field-caption" for="habit-end">End time</label>
                <input
                  v-model="endTime"
                  id="habit-end"
                  type="time"
                  class="time-native-input"
                  :aria-invalid="invalidField === 'end'"
                  :aria-describedby="invalidField === 'end' ? 'habit-form-error' : undefined"
                  required
                />
              </div>

              <div class="time-duration-badge" v-if="durationMinutes > 0">
                <span class="time-duration-val">{{ formattedDuration }}</span>
              </div>
            </div>

          </div>

        </div>

        <div class="habit-form-group">
          <label class="habit-form-label" for="habit-points">Points per check-in</label>
          <input v-model.number="points" id="habit-points" type="number" min="1" max="100" step="1"
            inputmode="numeric" class="habit-form-input habit-form-input--points"
            :aria-invalid="invalidField === 'points'"
            :aria-describedby="invalidField === 'points' ? 'habit-form-error' : undefined" />
        </div>

        <!-- 4. Frequency / Schedule Rules -->
        <div class="habit-form-group">
          <label class="habit-form-label">
            <Calendar class="icon-xs" />
            <span>Schedule</span>
          </label>
          <div class="schedule-type-row">
            <button
              type="button"
              class="schedule-pill"
              :class="{ 'schedule-pill--active': scheduleType === 'all' }"
              :aria-pressed="scheduleType === 'all'"
              @click="scheduleType = 'all'; clearError()"
            >
              Every day
            </button>
            <button
              type="button"
              class="schedule-pill"
              :class="{ 'schedule-pill--active': scheduleType === 'weekdays' }"
              :aria-pressed="scheduleType === 'weekdays'"
              @click="scheduleType = 'weekdays'; clearError()"
            >
              Weekdays (Mon–Fri)
            </button>
            <button
              type="button"
              class="schedule-pill"
              :class="{ 'schedule-pill--active': scheduleType === 'weekends' }"
              :aria-pressed="scheduleType === 'weekends'"
              @click="scheduleType = 'weekends'; clearError()"
            >
              Weekends (Sat–Sun)
            </button>
            <button
              type="button"
              class="schedule-pill"
              :class="{ 'schedule-pill--active': scheduleType === 'custom' }"
              :aria-pressed="scheduleType === 'custom'"
              @click="scheduleType = 'custom'; clearError()"
            >
              Custom days
            </button>
          </div>

          <!-- Custom Days Selector -->
          <div v-if="scheduleType === 'custom'" id="habit-days" tabindex="-1" class="custom-days-selector">
            <button
              v-for="day in dayOptions"
              :key="'cday-' + day.id"
              type="button"
              class="custom-day-btn"
              :class="{ 'custom-day-btn--active': customDays.includes(day.id) }"
              :aria-pressed="customDays.includes(day.id)"
              @click="toggleCustomDay(day.id); clearError()"
            >
              {{ day.label }}
            </button>
          </div>
        </div>

        <details class="habit-form-options">
          <summary>More options</summary>
          <div class="habit-form-group">
            <label class="habit-form-label" for="habit-category">Category</label>
            <select id="habit-category" v-model="category" class="habit-form-input"
              @change="!habit && (points = categoryOptions.find(option => option.id === category)?.defaultPoints || 1)">
              <option v-if="!categoryOptions.some(option => option.id === category)" :value="category">{{ category }}</option>
              <option v-for="option in categoryOptions" :key="option.id" :value="option.id">{{ option.label }}</option>
            </select>
          </div>
          <div v-if="!isTimed" class="habit-form-group">
            <label class="habit-form-label" for="habit-slot">Group in Habits</label>
            <select id="habit-slot" v-model="timeSlot" class="habit-form-input">
              <option value="morning">Morning</option>
              <option value="work">Work</option>
              <option value="evening">Evening</option>
              <option value="anytime">Anytime</option>
              <option value="weekly">Weekly</option>
            </select>
          </div>
          <div class="habit-form-group">
            <label class="habit-form-label" for="habit-cue">Helpful cue <small>(optional)</small></label>
            <input id="habit-cue" v-model="hint" type="text" class="habit-form-input" maxlength="180" />
          </div>
          <div v-if="habit && !confirmAction" class="habit-form-options__actions">
            <button type="button" class="btn btn--secondary" @click="confirmAction = 'archive'">
              <Archive class="icon-sm" aria-hidden="true" /> {{ habit.archived ? 'Restore habit' : 'Archive habit' }}
            </button>
            <button type="button" class="btn btn--ghost btn-habit-delete" @click="confirmAction = 'delete'">
              <Trash2 class="icon-sm" aria-hidden="true" /> Delete habit
            </button>
          </div>
          <div v-if="confirmAction" class="habit-form-options__confirm">
            <p v-if="confirmAction === 'delete'">Delete this habit from your list? Past check-ins and earned points stay in your account. To pause it, choose Archive.</p>
            <p v-else>{{ habit.archived ? 'Restore this habit to your schedule?' : 'Hide this habit from your schedule? You can restore it in Manage list.' }}</p>
            <div class="habit-form-options__actions">
              <button type="button" class="btn btn--secondary" @click="confirmAction = ''">Go back</button>
              <button type="button" class="btn" :class="confirmAction === 'delete' ? 'btn-habit-delete' : 'btn--primary-action'"
                @click="confirmHabitAction">
                {{ confirmAction === 'delete' ? 'Confirm deletion' : habit.archived ? 'Restore habit' : 'Confirm archive' }}
              </button>
            </div>
          </div>
        </details>
        </fieldset>
      </div>

      <!-- Modal Footer Actions -->
      <div class="habit-modal__footer">
        <div class="habit-modal__footer-right">
          <button type="button" class="btn btn--secondary" :disabled="saving" @click="close">
            Cancel
          </button>
          <button type="submit" class="btn btn--primary-action" :disabled="saving || Boolean(confirmAction)">
            <Check class="icon-sm" />
            <span>{{ saving ? 'Saving…' : habit ? 'Save changes' : 'Create habit' }}</span>
          </button>
        </div>
      </div>
    </form>
  </div>
</template>

<style scoped>
.habit-modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 9999;
  background: rgba(4, 7, 15, 0.75);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  animation: modalFadeIn 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes modalFadeIn {
  from { opacity: 0; transform: scale(0.97); }
  to { opacity: 1; transform: scale(1); }
}

.habit-modal-card {
  width: 100%;
  max-width: 580px;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 1.25rem;
  box-shadow: 0 25px 60px -15px rgba(15, 23, 42, 0.2), 0 0 0 1px rgba(15, 23, 42, 0.05);
  overflow: hidden;
  color: #0C110D;
}

.habit-modal__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 1.15rem 1.5rem;
  border-bottom: 1px solid rgba(15, 23, 42, 0.08);
  background: #f8fafc;
}

.habit-modal__header-left {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.habit-modal__header-icon {
  width: 2.25rem;
  height: 2.25rem;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 0.75rem;
  background: rgba(217, 242, 122, 0.1);
  border: 1px solid rgba(217, 242, 122, 0.25);
  color: #0C110D;
}

.habit-modal__title {
  font-size: 1.15rem;
  font-weight: 700;
  letter-spacing: -0.01em;
  margin: 0;
  color: #0C110D;
}

.habit-modal__subtitle {
  font-size: 0.78rem;
  color: #64748b;
}

.habit-modal__close-btn {
  background: transparent;
  border: none;
  color: #64748b;
  cursor: pointer;
  padding: 0.5rem;
  border-radius: 0.5rem;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.15s ease;
}

.habit-modal__close-btn:hover {
  background: #f1f5f9;
  color: #0C110D;
}

.habit-modal__presets {
  padding: 0.65rem 1.5rem;
  background: #f8fafc;
  border-bottom: 1px solid rgba(15, 23, 42, 0.06);
  display: flex;
  align-items: center;
  gap: 0.75rem;
  overflow: hidden;
}

.habit-modal__presets-label {
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: #475569;
  white-space: nowrap;
}

.habit-modal__presets-scroll {
  display: flex;
  gap: 0.4rem;
  overflow-x: auto;
  scrollbar-width: none;
  padding-bottom: 2px;
}

.habit-modal__presets-scroll::-webkit-scrollbar {
  display: none;
}

.habit-preset-chip {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.12);
  color: #1e293b;
  font-size: 0.74rem;
  font-weight: 600;
  padding: 0.3rem 0.65rem;
  border-radius: 2rem;
  white-space: nowrap;
  cursor: pointer;
  transition: all 0.18s cubic-bezier(0.16, 1, 0.3, 1);
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
}

.habit-preset-chip:hover {
  background: #D9F27A;
  border-color: #D9F27A;
  color: #0C110D;
  transform: translateY(-1px);
}

.habit-modal__body {
  flex: 1 1 auto;
  min-height: 0;
  padding: 1.25rem 1.5rem calc(1.25rem + env(safe-area-inset-bottom, 0px));
  overflow-y: auto;
  background: #ffffff;
}

.habit-modal__alert {
  background: #fef2f2;
  border: 1px solid #fecaca;
  color: #b91c1c;
  font-size: 0.82rem;
  padding: 0.6rem 0.85rem;
  border-radius: 0.5rem;
}

.habit-form-group {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.habit-form-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.habit-form-label {
  font-size: 0.82rem;
  font-weight: 600;
  color: #334155;
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.habit-form-label__req {
  color: #f43f5e;
}

.habit-form-label small {
  color: #64748b;
  font-weight: 400;
}

.habit-form-input {
  width: 100%;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 0.65rem;
  color: #0C110D;
  font-size: 0.92rem;
  padding: 0.65rem 0.85rem;
  outline: none;
  transition: all 0.15s ease;
}

.habit-form-input:focus {
  border-color: #0C110D;
  box-shadow: 0 0 0 3px rgba(217, 242, 122, 0.18);
}

.habit-form-input--hint {
  font-size: 0.82rem;
  color: #64748b;
}

.timing-segmented-toggle {
  display: flex;
  background: #f1f5f9;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 0.5rem;
  padding: 2px;
  gap: 2px;
}

.timing-toggle-btn {
  background: transparent;
  border: none;
  color: #64748b;
  font-size: 0.75rem;
  font-weight: 600;
  padding: 0.25rem 0.6rem;
  border-radius: 0.4rem;
  cursor: pointer;
  transition: all 0.15s ease;
}

.timing-toggle-btn--active {
  background: #D9F27A;
  color: #0C110D;
  box-shadow: none;
}

.timed-pickers-card {
  background: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 0.75rem;
  padding: 0.85rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.timed-pickers-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.time-field-box {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  flex: 1;
  min-width: 110px;
}

.time-field-caption {
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #64748b;
  font-weight: 600;
}

.time-native-input {
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 0.5rem;
  color: #0C110D;
  font-family: inherit;
  font-size: 0.95rem;
  font-weight: 600;
  padding: 0.45rem 0.6rem;
  outline: none;
  width: 100%;
}

.time-native-input:focus {
  border-color: #0C110D;
  box-shadow: 0 0 0 2px rgba(217, 242, 122, 0.2);
}

.time-field-arrow {
  color: #64748b;
  font-weight: 700;
  font-size: 1rem;
}

.time-duration-badge {
  background: rgba(217, 242, 122, 0.08);
  border: 1px solid rgba(217, 242, 122, 0.2);
  border-radius: 0.5rem;
  padding: 0.35rem 0.65rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-width: 85px;
}

.time-duration-val {
  font-size: 0.85rem;
  font-weight: 700;
  color: #0C110D;
}

.time-duration-sub {
  font-size: 0.65rem;
  text-transform: uppercase;
  color: #64748b;
  font-weight: 600;
}

.quick-duration-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.quick-duration-label {
  font-size: 0.72rem;
  color: #64748b;
}

.quick-duration-chips {
  display: flex;
  gap: 0.35rem;
}

.duration-chip {
  background: #ffffff;
  border: 1px solid #cbd5e1;
  color: #334155;
  font-size: 0.72rem;
  font-weight: 600;
  padding: 0.2rem 0.45rem;
  border-radius: 0.35rem;
  cursor: pointer;
  transition: all 0.15s ease;
}

.duration-chip:hover {
  background: #D9F27A;
  border-color: #D9F27A;
  color: #0C110D;
}

.flexible-slots-card {
  background: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 0.75rem;
  padding: 0.65rem;
}

.slot-radios-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
  gap: 0.4rem;
}

.slot-radio-btn {
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 0.5rem;
  padding: 0.45rem 0.5rem;
  color: #475569;
  font-size: 0.75rem;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  cursor: pointer;
  transition: all 0.15s ease;
}

.slot-radio-btn--active {
  background: #D9F27A;
  border-color: #D9F27A;
  color: #0C110D;
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.18);
}

.habit-form-two-col {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1rem;
}

@media (max-width: 800px) {
  .habit-modal-overlay {
    align-items: flex-end;
    padding: 0;
  }
  .habit-modal-card {
    width: 100%;
    max-width: 100%;
    max-height: min(92dvh, calc(100dvh - env(safe-area-inset-top, 0px) - 8px));
    margin-top: auto;
    border-radius: 22px 22px 0 0;
  }
  .habit-modal__header {
    align-items: flex-start;
    padding: max(14px, env(safe-area-inset-top, 0px)) 16px 14px;
  }
  .habit-modal__title,
  .habit-modal__subtitle,
  .habit-form-label {
    overflow-wrap: anywhere;
    white-space: normal;
  }
  .habit-modal__close-btn {
    flex-shrink: 0;
  }
  .habit-form-two-col {
    grid-template-columns: 1fr;
  }
  .habit-modal__footer {
    flex-wrap: wrap;
    gap: 8px;
    padding-bottom: calc(12px + env(safe-area-inset-bottom, 0px));
  }
  .habit-modal__footer-right {
    flex-wrap: wrap;
  }
  .habit-modal__footer .btn,
  .btn-habit-delete {
    white-space: nowrap;
  }
}

.category-select-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.35rem;
}

.category-option-btn {
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 0.45rem;
  padding: 0.35rem 0.5rem;
  color: #334155;
  font-size: 0.72rem;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 0.35rem;
  cursor: pointer;
  transition: all 0.15s ease;
  white-space: normal;
  overflow-wrap: anywhere;
}

.category-option-btn--active {
  background: #D9F27A;
  border-color: #D9F27A;
  color: #0C110D;
}

.points-preset-row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.points-preset-btn {
  background: #f1f5f9;
  border: 1px solid #cbd5e1;
  border-radius: 0.45rem;
  padding: 0.35rem 0.55rem;
  color: #1e293b;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
}

.points-preset-btn--active {
  background: #D9F27A;
  border-color: #D9F27A;
  color: #0C110D;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.25);
}

.points-custom-box {
  width: 50px;
}

.points-custom-input {
  width: 100%;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 0.45rem;
  color: #0C110D;
  font-size: 0.8rem;
  font-weight: 700;
  padding: 0.35rem;
  text-align: center;
  outline: none;
}

.schedule-type-row {
  display: flex;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.schedule-pill {
  background: #f1f5f9;
  border: 1px solid #cbd5e1;
  border-radius: 0.45rem;
  padding: 0.35rem 0.6rem;
  color: #475569;
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}

.schedule-pill--active {
  background: #D9F27A;
  border-color: #D9F27A;
  color: #0C110D;
}

.custom-days-selector {
  display: flex;
  gap: 0.35rem;
  margin-top: 0.35rem;
}

.custom-day-btn {
  flex: 1;
  background: #f1f5f9;
  border: 1px solid #cbd5e1;
  border-radius: 0.4rem;
  padding: 0.3rem 0;
  color: #475569;
  font-size: 0.72rem;
  font-weight: 700;
  text-align: center;
  cursor: pointer;
  transition: all 0.15s ease;
}

.custom-day-btn--active {
  background: #D9F27A;
  border-color: #D9F27A;
  color: #0C110D;
}

.habit-modal__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 1rem 1.5rem;
  border-top: 1px solid rgba(15, 23, 42, 0.08);
  background: #f8fafc;
}

.habit-modal__footer-right {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}

.btn-habit-delete {
  background: transparent;
  border: 1px solid rgba(239, 68, 68, 0.3);
  color: #dc2626;
  font-size: 0.8rem;
  font-weight: 600;
  padding: 0.45rem 0.75rem;
  border-radius: 0.5rem;
  display: flex;
  align-items: center;
  gap: 0.35rem;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-habit-delete:hover {
  background: #fef2f2;
  border-color: #ef4444;
  color: #b91c1c;
}
.habit-modal-card :is(button, input, select, summary):focus-visible {
  outline: 2px solid #435a1e;
  outline-offset: 2px;
}
.habit-modal__close-btn, .habit-modal__footer button { min-height: 44px; }
.habit-modal__footer { flex-shrink: 0; justify-content: flex-end; background: #f7f8f2; padding-bottom: max(1rem, env(safe-area-inset-bottom)); }
.habit-modal__fields { display: flex; flex-direction: column; gap: 1rem; min-inline-size: 0; padding: 0; margin: 0; border: 0; }
.habit-modal__review-note { margin: 0 0 12px; color: #50594b; }
.habit-form-input--points { max-width: 8rem; }
.habit-form-options summary { display: list-item; align-content: center; min-height: 44px; cursor: pointer; }
.habit-form-options__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.habit-form-options__actions button { min-height: 44px; }
.habit-form-options__confirm { padding: 12px; border: 1px solid #e0e4d7; border-radius: 12px; }
@media (max-width: 520px) {
  .habit-modal-overlay { align-items: end; padding: 0; }
  .habit-modal-card { max-height: min(92dvh, 100%); border-radius: 18px 18px 0 0; }
  .habit-modal__footer { flex-wrap: wrap; gap: .5rem; padding-inline: .9rem; }
}
</style>
