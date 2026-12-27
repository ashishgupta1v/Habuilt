<script setup>
import { ref, computed, nextTick, watch } from 'vue';
import {
  X,
  Archive,
  Check,
  ChevronDown,
  Trash2,
  Clock,
  Copy,
  Calendar,
} from 'lucide-vue-next';
import { useCategoryTaxonomy } from '@/Composables/useCategoryTaxonomy';
import { readHabitSchedule } from '@/lib/habitEditing';
import { isIsoDateKey, scheduleDateKey } from '@/lib/habitSchedule';
import { resolveCategoryAppearance } from '@/lib/categoryAppearance';
import { normalizeHabitReminderMode, applyHabitReminderMode } from '@/lib/reminderPreferences';
import {
  ANCHOR_CUE_CHIPS,
  APPROACH_CUE_CHIPS,
  CRAFT_LADDER_CHIPS,
  FOLLOW_UP_DELAY_OPTIONS,
  STUCK_HELP_OPTIONS,
  availableAnchorHabits,
  normalizeAfterHabitId,
  normalizeFollowUpDelay,
} from '@/lib/habitStacking';
import { parseNaturalHabit } from '@/lib/naturalHabitParser';

const props = defineProps({
  isOpen: { type: Boolean, default: false },
  habit: { type: Object, default: null }, // null for add, object for edit
  habits: { type: Array, default: () => [] },
  defaultSlot: { type: String, default: 'morning' },
  activeProtocolId: { type: String, default: 'default' },
  userId: { type: String, default: 'guest' },
  saving: Boolean,
  recovering: Boolean,
  habitTiming: { type: Object, default: null },
  todayDate: { type: String, default: '' },
  weekStart: { type: String, default: 'mon' },
});

const emit = defineEmits(['close', 'save', 'archive', 'delete', 'duplicate']);

// Form Reactive State
const name = ref('');
const isTimed = ref(true);
const startTime = ref('06:00');
const endTime = ref('06:30');
const timeSlot = ref('morning'); // 'morning' | 'work' | 'evening' | 'anytime' | 'weekly'
const category = ref('fitness'); // 'fitness' | 'nutrition' | 'work' | 'family' | 'rest' | 'ops'
const points = ref(1);
const scheduleType = ref('all'); // 'all' | 'weekdays' | 'weekends' | 'custom' | 'weekly'
const customDays = ref([1, 2, 3, 4, 5, 6, 7]); // 1=Mon .. 7=Sun
const weeklyTarget = ref(3); // 1..6 times per Mon-Sun week
const startsOn = ref('');
const endsOn = ref('');
const hint = ref('');
const purposeNote = ref('');
const pausedUntil = ref('');
const skippedDates = ref([]);
const reminderMode = ref('default');
const afterHabitId = ref('');
const followUpDelay = ref('');
const trackingMode = ref('binary'); // 'binary' | 'count' | 'duration'
const targetValue = ref('');
const unit = ref('');
const stepValue = ref('');
const floorLabel = ref('');
const floorValue = ref('');
const floorPoints = ref('');
const naturalInput = ref('');
const naturalChips = ref([]);
const naturalSnapshot = ref(null);
const naturalSummary = ref('');
const validationError = ref('');

const trackingModeOptions = [
  { value: 'binary', label: 'Check off' },
  { value: 'count', label: 'Count' },
  { value: 'duration', label: 'Duration' },
];

const effectiveFullPoints = computed(() => Math.max(1, Math.min(100, Math.round(Number(points.value) || 1))));
const defaultFloorPointsHint = computed(() => (
  effectiveFullPoints.value <= 1 ? 1 : Math.max(1, Math.ceil(effectiveFullPoints.value / 2))
));
const isQuantitativeMode = computed(() => trackingMode.value === 'count' || trackingMode.value === 'duration');
const anchorHabitOptions = computed(() => (
  availableAnchorHabits(props.habits, props.habit?.id || '')
));

const moreOptionsSummary = computed(() => {
  if (afterHabitId.value) return 'More options (stacked)';
  if (pausedUntil.value) return `More options (paused until ${pausedUntil.value})`;
  if (isQuantitativeMode.value && targetValue.value !== '') {
    const unitHint = unit.value.trim() || (trackingMode.value === 'duration' ? 'min' : 'times');
    return `More options (target: ${targetValue.value} ${unitHint})`;
  }
  if (floorLabel.value.trim() || floorValue.value !== '' || floorPoints.value !== '') {
    return 'More options (floor set)';
  }
  if (startsOn.value || endsOn.value) return 'More options (date bounds set)';
  return 'More options';
});

function selectTrackingMode(mode) {
  trackingMode.value = mode;
  if (mode === 'duration' && !unit.value.trim()) {
    unit.value = 'min';
  } else if (mode === 'count' && unit.value.trim().toLowerCase() === 'min') {
    unit.value = '';
  }
  clearError();
}

const reminderModeOptions = [
  { value: 'default', label: 'Use default' },
  { value: '0', label: 'At start' },
  { value: '5', label: '5m before' },
  { value: '10', label: '10m before' },
  { value: '15', label: '15m before' },
  { value: 'mute', label: 'Mute alerts' },
];

const effectiveTodayKey = computed(() => (
  /^\d{4}-\d{2}-\d{2}$/.test(String(props.todayDate || '').trim())
    ? String(props.todayDate).trim()
    : scheduleDateKey(new Date())
));
const skipToday = computed({
  get: () => skippedDates.value.includes(effectiveTodayKey.value),
  set: (enabled) => {
    const key = effectiveTodayKey.value;
    skippedDates.value = skippedDates.value.filter(date => date !== key);
    if (enabled) skippedDates.value.push(key);
  },
});

const addIsoDays = (isoDate, offset) => {
  const [y, m, d] = String(isoDate).split('-').map(Number);
  if (!y || !m || !d) return scheduleDateKey(new Date());
  return scheduleDateKey(new Date(y, m - 1, d + offset));
};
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

const habitPresets = [
  { name: 'Walk outside', category: 'fitness' },
  { name: 'Read a few pages', category: 'rest' },
  { name: 'Write a note', category: 'rest' },
];

const { categories: categoryOptions, reloadCategories: reloadTaxonomyCategories } = useCategoryTaxonomy(
  () => props.activeProtocolId || 'default',
  () => props.userId || 'guest'
);

const SLOT_PHASE_MAP = {
  morning: { accent: 'var(--phase-morning)', ink: 'var(--phase-morning-ink)', label: 'Morning' },
  work: { accent: 'var(--phase-midday)', ink: 'var(--phase-midday-ink)', label: 'Midday' },
  evening: { accent: 'var(--phase-evening)', ink: 'var(--phase-evening-ink)', label: 'Evening' },
  anytime: { accent: 'var(--phase-anytime)', ink: 'var(--phase-anytime-ink)', label: 'Anytime' },
  weekly: { accent: 'var(--cat-ops)', ink: 'var(--cat-ops-ink)', label: 'Weekly' },
};

const getCategoryMeta = (catId) => {
  const custom = categoryOptions.value.find((opt) => opt.id === catId);
  return resolveCategoryAppearance(catId, custom);
};

const selectedCategoryMeta = computed(() => getCategoryMeta(category.value));
const activePhaseMeta = computed(() => SLOT_PHASE_MAP[computedSlot.value] || SLOT_PHASE_MAP.anytime);

const modalAccentVars = computed(() => ({
  '--hf-cat': selectedCategoryMeta.value.accentVar,
  '--hf-cat-ink': selectedCategoryMeta.value.inkVar,
  '--hf-phase': activePhaseMeta.value.accent,
  '--hf-phase-ink': activePhaseMeta.value.ink,
}));

const selectCategoryOption = (catId) => {
  category.value = catId;
  if (!props.habit) {
    points.value = categoryOptions.value.find((option) => option.id === catId)?.defaultPoints || 1;
  }
  clearError();
};

const dayOptions = computed(() => (
  props.weekStart === 'sun'
    ? [
      { id: 7, label: 'Sun' },
      { id: 1, label: 'Mon' },
      { id: 2, label: 'Tue' },
      { id: 3, label: 'Wed' },
      { id: 4, label: 'Thu' },
      { id: 5, label: 'Fri' },
      { id: 6, label: 'Sat' },
    ]
    : [
      { id: 1, label: 'Mon' },
      { id: 2, label: 'Tue' },
      { id: 3, label: 'Wed' },
      { id: 4, label: 'Thu' },
      { id: 5, label: 'Fri' },
      { id: 6, label: 'Sat' },
      { id: 7, label: 'Sun' },
    ]
));
const weekRangeLabel = computed(() => (props.weekStart === 'sun' ? 'Sunday–Saturday' : 'Monday–Sunday'));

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

const applyPreset = ({ name: title, category: selectedCategory }) => {
  name.value = title;
  category.value = selectedCategory;
  isTimed.value = false;
  timeSlot.value = 'anytime';
  clearError();
};

const captureDraftSnapshot = () => ({
  name: name.value,
  isTimed: isTimed.value,
  startTime: startTime.value,
  endTime: endTime.value,
  timeSlot: timeSlot.value,
  category: category.value,
  hint: hint.value,
  scheduleType: scheduleType.value,
  customDays: [...customDays.value],
  weeklyTarget: weeklyTarget.value,
  trackingMode: trackingMode.value,
  targetValue: targetValue.value,
  unit: unit.value,
  stepValue: stepValue.value,
  floorLabel: floorLabel.value,
  floorValue: floorValue.value,
  afterHabitId: afterHabitId.value,
});

const applyNaturalDraft = () => {
  const raw = naturalInput.value.trim();
  if (!raw) return;
  const parsed = parseNaturalHabit(raw, { existingHabits: props.habits });
  if (!parsed?.draft) return;
  naturalSnapshot.value = captureDraftSnapshot();
  const d = parsed.draft;
  name.value = d.name;
  category.value = d.category;
  isTimed.value = Boolean(d.isTimed);
  if (d.isTimed && d.startTime) {
    startTime.value = d.startTime;
    endTime.value = d.endTime || '06:30';
  }
  timeSlot.value = d.timeSlot || (d.isTimed ? computedSlot.value : 'anytime');
  if (d.scheduleType) {
    scheduleType.value = d.scheduleType;
    if (Array.isArray(d.customDays)) customDays.value = [...d.customDays];
    if (d.weeklyTarget) weeklyTarget.value = d.weeklyTarget;
  }
  if (d.trackingMode && d.targetValue) {
    trackingMode.value = d.trackingMode;
    targetValue.value = String(d.targetValue);
    unit.value = d.unit || (d.trackingMode === 'duration' ? 'min' : 'times');
    stepValue.value = d.stepValue ? String(d.stepValue) : '';
  }
  if (d.floorValue != null) floorValue.value = String(d.floorValue);
  if (d.floorLabel) floorLabel.value = d.floorLabel;
  if (d.afterHabitId) {
    afterHabitId.value = d.afterHabitId;
  } else if (d.hint) {
    hint.value = d.hint;
  }
  naturalChips.value = parsed.chips;
  naturalSummary.value = parsed.chips.length
    ? `Filled draft with ${parsed.chips.map((c) => c.label).join(', ')}. Review and click Create habit.`
    : 'Filled habit name. Adjust any details before clicking Create habit.';
  clearError();
};

const undoNaturalDraft = () => {
  const snap = naturalSnapshot.value;
  if (!snap) return;
  name.value = snap.name;
  isTimed.value = snap.isTimed;
  startTime.value = snap.startTime;
  endTime.value = snap.endTime;
  timeSlot.value = snap.timeSlot;
  category.value = snap.category;
  hint.value = snap.hint;
  scheduleType.value = snap.scheduleType;
  customDays.value = [...snap.customDays];
  weeklyTarget.value = snap.weeklyTarget;
  trackingMode.value = snap.trackingMode;
  targetValue.value = snap.targetValue;
  unit.value = snap.unit;
  stepValue.value = snap.stepValue;
  floorLabel.value = snap.floorLabel;
  floorValue.value = snap.floorValue;
  afterHabitId.value = snap.afterHabitId;
  naturalSnapshot.value = null;
  naturalChips.value = [];
  naturalSummary.value = 'Draft restored.';
  clearError();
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
    naturalInput.value = '';
    naturalChips.value = [];
    naturalSnapshot.value = null;
    naturalSummary.value = '';
    timeSlot.value = props.habit?.timeSlot || props.defaultSlot || 'morning';
    startTime.value = '06:00';
    endTime.value = '06:30';
    if (props.habit) {
      const savedTiming = props.habit.isTimed === false ? null : props.habitTiming;
      name.value = savedTiming ? (props.habit.name || '').replace(/^\d{2}:\d{2}\s+(?=\S)/, '') : props.habit.name || '';
      points.value = Number(props.habit.points) || 1;
      category.value = props.habit.category || 'fitness';
      hint.value = props.habit.hint || '';
      pausedUntil.value = typeof props.habit.pausedUntil === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(props.habit.pausedUntil)
        && props.habit.pausedUntil > effectiveTodayKey.value
        ? props.habit.pausedUntil
        : '';
      skippedDates.value = Array.isArray(props.habit.skippedDates) ? [...props.habit.skippedDates] : [];
      reminderMode.value = normalizeHabitReminderMode(props.habit);
      afterHabitId.value = normalizeAfterHabitId(props.habit.afterHabitId) || '';
      const loadedDelay = normalizeFollowUpDelay(props.habit.followUpDelayMinutes);
      followUpDelay.value = afterHabitId.value && loadedDelay !== null ? String(loadedDelay) : '';
      isTimed.value = Boolean(savedTiming);
      if (savedTiming) {
        startTime.value = savedTiming.start.padStart(5, '0');
        endTime.value = savedTiming.end.padStart(5, '0');
      }
      const schedule = readHabitSchedule(props.habit);
      scheduleType.value = schedule.type;
      customDays.value = schedule.days.length ? schedule.days : [1, 2, 3, 4, 5, 6, 7];
      weeklyTarget.value = schedule.weeklyTarget || 3;
      startsOn.value = isIsoDateKey(props.habit.startsOn) ? props.habit.startsOn.trim() : '';
      endsOn.value = isIsoDateKey(props.habit.endsOn) ? props.habit.endsOn.trim() : '';
      purposeNote.value = String(props.habit.purposeNote || '').trim().slice(0, 120);
      const rawMode = String(props.habit.trackingMode || 'binary').trim().toLowerCase();
      trackingMode.value = (rawMode === 'count' || rawMode === 'duration') ? rawMode : 'binary';
      targetValue.value = props.habit.targetValue != null && Number(props.habit.targetValue) > 0
        ? String(props.habit.targetValue) : '';
      unit.value = String(props.habit.unit || '').trim();
      stepValue.value = props.habit.stepValue != null && Number(props.habit.stepValue) > 0
        ? String(props.habit.stepValue) : '';
      floorLabel.value = String(props.habit.floorLabel || '').trim();
      floorValue.value = props.habit.floorValue != null && Number(props.habit.floorValue) > 0
        ? String(props.habit.floorValue) : '';
      floorPoints.value = props.habit.floorPoints != null && Number(props.habit.floorPoints) >= 1
        ? String(props.habit.floorPoints) : '';
    } else {
      // Add mode default
      name.value = '';
      points.value = 1;
      category.value = 'fitness';
      hint.value = '';
      purposeNote.value = '';
      pausedUntil.value = '';
      skippedDates.value = [];
      reminderMode.value = 'default';
      afterHabitId.value = '';
      followUpDelay.value = '';
      isTimed.value = true;
      scheduleType.value = 'all';
      customDays.value = [1, 2, 3, 4, 5, 6, 7];
      weeklyTarget.value = 3;
      startsOn.value = '';
      endsOn.value = '';
      trackingMode.value = 'binary';
      targetValue.value = '';
      unit.value = '';
      stepValue.value = '';
      floorLabel.value = '';
      floorValue.value = '';
      floorPoints.value = '';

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

function buildSkippedDates() {
  return [...new Set(skippedDates.value.filter(d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
}

function formValues() {
  const skipped = buildSkippedDates();
  const isQuant = trackingMode.value === 'count' || trackingMode.value === 'duration';
  const parsedTarget = isQuant && targetValue.value !== '' ? Number(targetValue.value) : null;
  const parsedStep = isQuant && stepValue.value !== '' ? Number(stepValue.value) : null;
  const parsedFloorVal = isQuant && floorValue.value !== '' ? Number(floorValue.value) : null;
  const parsedFloorPts = floorPoints.value !== '' ? Number(floorPoints.value) : null;
  const trimmedUnit = isQuant ? unit.value.trim().slice(0, 32) : '';
  const trimmedFloorLabel = floorLabel.value.trim().slice(0, 80);
  return {
    name: name.value.trim(), points: Number(points.value), category: category.value, hint: hint.value.trim(),
    purposeNote: purposeNote.value.trim().slice(0, 120) || null,
    pausedUntil: isIsoDateKey(pausedUntil.value) && pausedUntil.value > effectiveTodayKey.value
      ? pausedUntil.value.trim() : null,
    startsOn: isIsoDateKey(startsOn.value) ? startsOn.value.trim() : null,
    endsOn: isIsoDateKey(endsOn.value) ? endsOn.value.trim() : null,
    skippedDates: skipped.length > 0 ? skipped : null,
    reminder: reminderMode.value,
    afterHabitId: normalizeAfterHabitId(afterHabitId.value),
    followUpDelayMinutes: normalizeAfterHabitId(afterHabitId.value)
      ? normalizeFollowUpDelay(followUpDelay.value)
      : null,
    trackingMode: trackingMode.value,
    targetValue: parsedTarget,
    unit: trimmedUnit || null,
    stepValue: parsedStep,
    floorLabel: trimmedFloorLabel || null,
    floorValue: parsedFloorVal,
    floorPoints: parsedFloorPts,
    timing: isTimed.value ? [true, startTime.value, endTime.value] : [false, timeSlot.value],
    schedule: scheduleType.value === 'weekly'
      ? ['weekly', Number(weeklyTarget.value)]
      : [scheduleType.value, ...(scheduleType.value === 'custom' ? customDays.value : [])],
  };
}

function invalid(field, message) {
  invalidField.value = field;
  validationError.value = message;
  nextTick(() => dialog.value?.querySelector(`#habit-${field}`)?.focus());
}

function validateHabit(values, changed) {
  if (!values.name) {
    invalid('name', 'Enter a habit name.');
    return false;
  }
  if (changed('points') && (!Number.isInteger(values.points) || values.points < 1 || values.points > 100)) {
    invalid('points', 'Enter a whole number from 1 to 100.');
    return false;
  }
  if (changed('timing') && isTimed.value) {
    if (!startTime.value) {
      invalid('start', 'Choose a start time.');
      return false;
    }
    if (!endTime.value || endTime.value === startTime.value) {
      invalid('end', 'Choose an end time that differs from the start.');
      return false;
    }
  }
  if (changed('schedule') && scheduleType.value === 'custom' && customDays.value.length === 0) {
    invalid('days', 'Choose at least one day.');
    return false;
  }
  if (changed('schedule') && scheduleType.value === 'weekly') {
    const target = Number(weeklyTarget.value);
    if (!Number.isInteger(target) || target < 1 || target > 6) {
      invalid('weekly-target', 'Choose between 1 and 6 times per week.');
      return false;
    }
  }
  if ((changed('startsOn') || changed('endsOn')) && values.startsOn && values.endsOn && values.endsOn < values.startsOn) {
    invalid('ends-on', 'End date must be on or after the start date.');
    return false;
  }
  if (
    (changed('trackingMode') || changed('targetValue') || changed('stepValue') || changed('floorValue'))
    && values.trackingMode !== 'binary'
  ) {
    if (values.targetValue === null || !Number.isFinite(values.targetValue) || values.targetValue <= 0 || values.targetValue > 999999) {
      invalid('target-value', 'Enter a target greater than 0 (up to 999,999).');
      return false;
    }
    if (values.stepValue !== null && (!Number.isFinite(values.stepValue) || values.stepValue <= 0 || values.stepValue > values.targetValue)) {
      invalid('step-value', 'Step must be greater than 0 and no higher than the target.');
      return false;
    }
    if (values.floorValue !== null && (!Number.isFinite(values.floorValue) || values.floorValue <= 0 || values.floorValue > values.targetValue)) {
      invalid('floor-value', 'Floor target must be greater than 0 and no higher than the target.');
      return false;
    }
  }
  if ((changed('floorPoints') || changed('points')) && values.floorPoints !== null) {
    if (!Number.isInteger(values.floorPoints) || values.floorPoints < 1 || values.floorPoints > values.points) {
      invalid('floor-points', `Floor points must be a whole number from 1 to ${values.points}.`);
      return false;
    }
  }
  return true;
}

function scheduleFields() {
  const type = scheduleType.value;
  if (type === 'weekly') {
    const target = Math.max(1, Math.min(6, Math.round(Number(weeklyTarget.value) || 3)));
    return { schedule: 'weekly', scheduleType: 'weekly', weeklyTarget: target, days: [], daysOfWeek: [], customDays: null };
  }
  const selected = type === 'custom' ? customDays.value : type === 'weekdays' ? [1, 2, 3, 4, 5] : type === 'weekends' ? [6, 7] : [1, 2, 3, 4, 5, 6, 7];
  const days = selected.map(day => day % 7).sort((a, b) => a - b);
  return { schedule: type, scheduleType: type, weeklyTarget: null, days, daysOfWeek: days, customDays: type === 'custom' ? [...selected] : null };
}

function handleSave() {
  if (props.saving || confirmAction.value) return;
  const values = formValues();
  const changed = field => !props.habit || JSON.stringify(values[field]) !== JSON.stringify(originalValues[field]);
  if (!validateHabit(values, changed)) return;

  const payload = { id: props.habit?.id ?? `c-${crypto.randomUUID?.() || Date.now()}` };
  for (const field of [
    'points', 'category', 'hint', 'purposeNote', 'pausedUntil', 'startsOn', 'endsOn', 'skippedDates',
    'afterHabitId', 'followUpDelayMinutes',
    'trackingMode', 'targetValue', 'unit', 'stepValue', 'floorLabel', 'floorValue', 'floorPoints',
  ]) {
    if (changed(field)) payload[field] = values[field];
  }
  if (changed('afterHabitId') && !values.afterHabitId) {
    payload.followUpDelayMinutes = null;
  }
  if (changed('trackingMode') && values.trackingMode === 'binary') {
    payload.targetValue = null;
    payload.unit = null;
    payload.stepValue = null;
    payload.floorValue = null;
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
    Object.assign(payload, scheduleFields());
  }
  if (changed('reminder')) {
    Object.assign(payload, applyHabitReminderMode({}, values.reminder));
  }
  emit('save', payload);
}

function confirmHabitAction() {
  if (props.saving || !props.habit) return;
  if (confirmAction.value === 'delete') emit('delete', props.habit.id);
  else emit('archive', { id: props.habit.id, archived: !props.habit.archived });
}

const applyStuckHelp = (optionId) => {
  if (optionId === 'too_big') {
    if (!floorLabel.value.trim()) floorLabel.value = '2-minute version';
  } else if (optionId === 'wrong_time') {
    const match = String(startTime.value || '').match(/^(\d{2}):(\d{2})$/);
    if (isTimed.value && match) {
      const startM = Number(match[1]) * 60 + Number(match[2]) + 30;
      const endMatch = String(endTime.value || '').match(/^(\d{2}):(\d{2})$/);
      const dur = endMatch
        ? Math.max(15, (Number(endMatch[1]) * 60 + Number(endMatch[2])) - (Number(match[1]) * 60 + Number(match[2])))
        : 30;
      const fmt = (m) => `${String(Math.floor((((m % 1440) + 1440) % 1440) / 60)).padStart(2, '0')}:${String(((m % 1440) + 1440) % 1440 % 60).padStart(2, '0')}`;
      startTime.value = fmt(startM);
      endTime.value = fmt(startM + dur);
    }
  } else if (optionId === 'need_rest') {
    pausedUntil.value = addIsoDays(effectiveTodayKey.value, 7);
  }
  clearError();
};

const duplicateCurrentHabit = () => duplicateCurrentHabitImpl();
function duplicateCurrentHabitImpl() {
  if (props.saving || !props.habit || confirmAction.value) return;
  const values = formValues();
  if (!validateHabit(values, () => true)) return;
  const suffix = ' (copy)';
  const duplicated = {
    id: `c-${crypto.randomUUID?.() || Date.now()}`,
    name: values.name.slice(0, 120 - suffix.length).trimEnd() + suffix,
    points: values.points,
    category: values.category,
    hint: values.hint,
    ...(values.purposeNote ? { purposeNote: values.purposeNote } : {}),
    ...(values.afterHabitId ? { afterHabitId: values.afterHabitId } : {}),
    isTimed: isTimed.value,
    startTime: isTimed.value ? startTime.value : null,
    endTime: isTimed.value ? endTime.value : null,
    timeSlot: isTimed.value ? computedSlot.value : timeSlot.value,
    time: isTimed.value ? startTime.value : timeSlot.value,
    ...scheduleFields(),
    ...(values.startsOn ? { startsOn: values.startsOn } : {}),
    ...(values.endsOn ? { endsOn: values.endsOn } : {}),
    ...(values.trackingMode !== 'binary' ? {
      trackingMode: values.trackingMode,
      targetValue: values.targetValue,
      ...(values.unit ? { unit: values.unit } : {}),
      ...(values.stepValue ? { stepValue: values.stepValue } : {}),
      ...(values.floorValue ? { floorValue: values.floorValue } : {}),
    } : {}),
    ...(values.floorLabel ? { floorLabel: values.floorLabel } : {}),
    ...(values.floorPoints ? { floorPoints: values.floorPoints } : {}),
    archived: false,
  };
  if (reminderMode.value !== 'default') {
    Object.assign(duplicated, applyHabitReminderMode({}, reminderMode.value));
  }
  emit('duplicate', duplicated);
}
</script>

<template>
  <div v-if="isOpen" class="habit-modal-overlay" :style="modalAccentVars" @click.self="close">
    <form ref="dialog" class="habit-modal-card" role="dialog" aria-modal="true" aria-labelledby="habit-dialog-title"
      novalidate @submit.prevent="handleSave" @keydown.tab="keepTabInDialog" @keydown.escape.stop.prevent="close">
      <!-- Modal Header -->
      <div class="habit-modal__header">
        <div class="habit-modal__header-left">
          <div class="habit-modal__title-row">
            <h2 id="habit-dialog-title" class="habit-modal__title">{{ habit ? 'Edit habit' : 'Add a habit' }}</h2>
            <span class="habit-modal__cat-pill">
              <span class="habit-modal__cat-dot" aria-hidden="true"></span>
              <span>{{ selectedCategoryMeta.label }}</span>
            </span>
          </div>
        </div>
        <button type="button" class="habit-modal__close-btn" :disabled="saving" @click="close" aria-label="Close habit form">
          <X class="icon-sm" />
        </button>
      </div>

      <!-- Modal Body Form -->
      <div class="habit-modal__body">
        <fieldset class="habit-modal__fields" :disabled="saving" @input="clearError">
        <p v-if="recovering" class="habit-modal__review-note">Review this draft before saving it to your current list.</p>
        <!-- Error Banner -->
        <div v-if="validationError" id="habit-form-error" class="habit-modal__alert" role="alert">
          {{ validationError }}
        </div>

        <!-- 0. Natural-language quick fill (Add mode only, 100% local deterministic parser) -->
        <div v-if="!habit" class="habit-nlp" data-habit-nlp>
          <label class="habit-form-label" for="habit-nlp-input">Describe a habit <span class="habit-nlp__hint">(optional, parsed on this device)</span></label>
          <div class="habit-nlp__row">
            <input
              id="habit-nlp-input"
              v-model="naturalInput"
              type="text"
              class="habit-form-input habit-nlp__input"
              placeholder="e.g. Walk 20 minutes after lunch on weekdays, or at least 5 minutes"
              maxlength="220"
              autocomplete="off"
              @keydown.enter.prevent="applyNaturalDraft"
            />
            <button
              type="button"
              class="btn btn--secondary habit-nlp__btn"
              :disabled="!naturalInput.trim()"
              @click="applyNaturalDraft"
            >
              Fill draft
            </button>
          </div>
          <div v-if="naturalChips.length || naturalSnapshot || naturalSummary" class="habit-nlp__meta">
            <div v-if="naturalChips.length" class="habit-nlp__chips" aria-label="Parsed details">
              <span v-for="(chip, idx) in naturalChips" :key="`${chip.kind}-${idx}`" class="habit-nlp__chip">
                {{ chip.label }}
              </span>
            </div>
            <div class="habit-nlp__status-row">
              <p class="habit-nlp__summary" role="status" aria-live="polite">{{ naturalSummary }}</p>
              <button v-if="naturalSnapshot" type="button" class="habit-nlp__undo" @click="undoNaturalDraft">
                Undo fill
              </button>
            </div>
          </div>
        </div>

        <!-- 1. Habit Title & Points -->
        <div class="habit-form-pair">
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

          <div class="habit-form-group">
            <label class="habit-form-label" for="habit-points">
              <span>Points</span>
              <span class="habit-points-badge mono-num">+{{ Number(points) || 1 }} pt</span>
            </label>
            <input v-model.number="points" id="habit-points" type="number" min="1" max="100" step="1"
              inputmode="numeric" class="habit-form-input habit-form-input--points mono-num"
              :aria-invalid="invalidField === 'points'"
              :aria-describedby="invalidField === 'points' ? 'habit-form-error' : undefined" />
          </div>
        </div>

        <div v-if="!habit" class="habit-modal__presets" role="group" aria-label="Habit suggestions">
          <span class="habit-modal__presets-label">Or try a suggestion</span>
          <div class="habit-modal__preset-options">
            <button v-for="preset in habitPresets" :key="preset.name" type="button"
              class="habit-preset-chip"
              :style="{ '--preset-cat': getCategoryMeta(preset.category).accentVar, '--preset-ink': getCategoryMeta(preset.category).inkVar }"
              @click="applyPreset(preset)">
              <span class="habit-preset-dot" aria-hidden="true"></span>
              <span>{{ preset.name }}</span>
            </button>
          </div>
        </div>

        <!-- 2. Timing Mode Switch & Pickers -->
        <div class="habit-form-group">
          <div class="habit-form-label-row">
            <label class="habit-form-label">
              <Clock class="icon-xs" aria-hidden="true" />
              <span>Timing</span>
              <span v-if="isTimed && durationMinutes > 0" class="habit-timing-duration mono-num">
                {{ activePhaseMeta.label }}, {{ formattedDuration }}
              </span>
            </label>
            <div class="timing-segmented-toggle" role="group" aria-label="Timing mode">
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

          <!-- Timed Activity: Flat Start & End Time Inputs -->
          <div v-if="isTimed" class="timed-pickers-grid">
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
          </div>

          <div v-else class="habit-form-group habit-slot-inline">
            <label class="habit-form-label" for="habit-slot">Group in Habits</label>
            <select id="habit-slot" v-model="timeSlot" class="habit-form-input">
              <option value="morning">Morning</option>
              <option value="work">Work</option>
              <option value="evening">Evening</option>
              <option value="anytime">Anytime</option>
              <option value="weekly">Weekly</option>
            </select>
          </div>
        </div>

        <div class="habit-form-group">
          <span id="habit-category-label" class="habit-form-label">Category</span>
          <div id="habit-category" class="habit-cat-chips" role="group" aria-labelledby="habit-category-label">
            <button
              v-if="!categoryOptions.some(option => option.id === category)"
              type="button"
              class="habit-cat-chip is-selected"
              :style="{ '--chip-cat': getCategoryMeta(category).accentVar, '--chip-ink': getCategoryMeta(category).inkVar }"
              aria-pressed="true"
              @click="selectCategoryOption(category)"
            >
              <span class="habit-cat-chip__dot" aria-hidden="true"></span>
              <span>{{ getCategoryMeta(category).label }}</span>
            </button>
            <button
              v-for="option in categoryOptions"
              :key="'hcat-' + option.id"
              type="button"
              class="habit-cat-chip"
              :class="{ 'is-selected': category === option.id }"
              :style="{ '--chip-cat': getCategoryMeta(option.id).accentVar, '--chip-ink': getCategoryMeta(option.id).inkVar }"
              :aria-pressed="category === option.id ? 'true' : 'false'"
              @click="selectCategoryOption(option.id)"
            >
              <span class="habit-cat-chip__dot" aria-hidden="true"></span>
              <span>{{ option.label }}</span>
            </button>
          </div>
        </div>

        <!-- 4. Frequency / Schedule Rules -->
        <div class="habit-form-group">
          <label class="habit-form-label">
            <Calendar class="icon-xs" aria-hidden="true" />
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
            <button
              type="button"
              class="schedule-pill"
              :class="{ 'schedule-pill--active': scheduleType === 'weekly' }"
              :aria-pressed="scheduleType === 'weekly'"
              @click="scheduleType = 'weekly'; clearError()"
            >
              Times per week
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

          <!-- Weekly Quota Selector -->
          <div v-else-if="scheduleType === 'weekly'" id="habit-weekly-target" tabindex="-1" class="habit-weekly-quota">
            <div class="habit-weekly-quota__row" role="group" aria-label="Times per week">
              <button
                v-for="count in [1, 2, 3, 4, 5, 6]"
                :key="'wqty-' + count"
                type="button"
                class="custom-day-btn"
                :class="{ 'custom-day-btn--active': Number(weeklyTarget) === count }"
                :aria-pressed="Number(weeklyTarget) === count"
                @click="weeklyTarget = count; clearError()"
              >
                {{ count }}×
              </button>
            </div>
            <p class="habit-pause-hint">
              Shows on Today until you keep it {{ weeklyTarget }} {{ Number(weeklyTarget) === 1 ? 'time' : 'times' }} each {{ weekRangeLabel }} week.
            </p>
          </div>
        </div>

        <details class="habit-form-options">
          <summary>
            <span>{{ moreOptionsSummary }}</span>
            <ChevronDown class="habit-form-options__chevron icon-xs" aria-hidden="true" />
          </summary>
          <div class="habit-form-options__body">
            <div class="habit-form-group">
              <label class="habit-form-label" for="habit-cue">Helpful cue <small>(optional)</small></label>
              <textarea
                id="habit-cue"
                v-model="hint"
                rows="2"
                maxlength="180"
                class="habit-form-input habit-form-textarea"
                placeholder="Add a short cue or preparation note"
              ></textarea>
              <div class="schedule-type-row habit-cue-chips" role="group" aria-label="Quick anchor cues">
                <button
                  v-for="chip in ANCHOR_CUE_CHIPS"
                  :key="chip"
                  type="button"
                  class="schedule-pill habit-cue-chip"
                  :class="{ 'schedule-pill--active': hint.trim() === chip }"
                  @click="hint = chip"
                >
                  {{ chip }}
                </button>
              </div>
              <p class="habit-pause-hint">What counts as done well? Name a small, clear starting cue.</p>
              <div class="schedule-type-row habit-cue-chips" role="group" aria-label="Approach cue ideas">
                <button
                  v-for="chip in APPROACH_CUE_CHIPS"
                  :key="chip"
                  type="button"
                  class="schedule-pill habit-cue-chip"
                  :class="{ 'schedule-pill--active': hint.trim() === chip }"
                  @click="hint = chip"
                >
                  {{ chip }}
                </button>
              </div>
              <div v-if="habit" class="schedule-type-row habit-cue-chips" role="group" aria-label="Craft ladder ideas">
                <button
                  v-for="chip in CRAFT_LADDER_CHIPS"
                  :key="chip"
                  type="button"
                  class="schedule-pill habit-cue-chip"
                  :class="{ 'schedule-pill--active': hint.trim() === chip }"
                  @click="hint = chip"
                >
                  {{ chip }}
                </button>
              </div>
            </div>
            <div class="habit-form-group">
              <label class="habit-form-label" for="habit-purpose">Why I chose this <small>(optional)</small></label>
              <input
                id="habit-purpose"
                v-model="purposeNote"
                type="text"
                maxlength="120"
                class="habit-form-input"
                placeholder="Private reminder of why this habit matters to you"
              />
            </div>
            <div v-if="habit" class="habit-form-group">
              <span class="habit-form-label" id="habit-stuck-label">Stuck? <small>(quick friction helpers)</small></span>
              <div class="schedule-type-row" role="group" aria-labelledby="habit-stuck-label">
                <button
                  v-for="opt in STUCK_HELP_OPTIONS"
                  :key="opt.id"
                  type="button"
                  class="schedule-pill"
                  @click="applyStuckHelp(opt.id)"
                >
                  {{ opt.label }}
                </button>
              </div>
              <p class="habit-pause-hint">Too big adds a 2-minute floor, wrong time shifts start +30 min, need rest pauses for 7 days.</p>
            </div>
            <div v-if="anchorHabitOptions.length || afterHabitId" class="habit-form-group">
              <label class="habit-form-label" for="habit-after">Stack after habit <small>(optional)</small></label>
              <select
                id="habit-after"
                v-model="afterHabitId"
                class="habit-form-input"
                @change="if (!afterHabitId) followUpDelay = '';"
              >
                <option value="">No linked habit</option>
                <option v-for="option in anchorHabitOptions" :key="option.id" :value="String(option.id)">
                  {{ option.name }}
                </option>
              </select>
              <template v-if="afterHabitId">
                <span class="habit-form-label habit-stack-sub" id="habit-followup-label">Follow-up alert</span>
                <div class="schedule-type-row" role="group" aria-labelledby="habit-followup-label">
                  <button
                    v-for="opt in FOLLOW_UP_DELAY_OPTIONS"
                    :key="opt.label"
                    type="button"
                    class="schedule-pill"
                    :class="{ 'schedule-pill--active': followUpDelay === opt.value }"
                    :aria-pressed="followUpDelay === opt.value"
                    @click="followUpDelay = opt.value"
                  >
                    {{ opt.label }}
                  </button>
                </div>
                <p class="habit-stack-note">
                  On web, delayed alerts fire while Habuilt stays open; Android schedules them on the device. Quiet hours and hidden habit names apply.
                </p>
              </template>
            </div>
            <div class="habit-form-group">
              <span class="habit-form-label" id="habit-reminder-label">Reminder timing</span>
              <div class="schedule-type-row" role="group" aria-labelledby="habit-reminder-label">
                <button
                  v-for="opt in reminderModeOptions"
                  :key="opt.value"
                  type="button"
                  class="schedule-pill"
                  :class="{ 'schedule-pill--active': reminderMode === opt.value }"
                  :aria-pressed="reminderMode === opt.value"
                  @click="reminderMode = opt.value"
                >
                  {{ opt.label }}
                </button>
              </div>
              <p v-if="!isTimed" class="habit-pause-hint">Applies if you set a start time for this habit.</p>
            </div>
            <div class="habit-form-group">
              <span class="habit-form-label" id="habit-tracking-label">Tracking mode</span>
              <div class="schedule-type-row" role="group" aria-labelledby="habit-tracking-label">
                <button
                  v-for="opt in trackingModeOptions"
                  :key="opt.value"
                  type="button"
                  class="schedule-pill"
                  :class="{ 'schedule-pill--active': trackingMode === opt.value }"
                  :aria-pressed="trackingMode === opt.value"
                  @click="selectTrackingMode(opt.value)"
                >
                  {{ opt.label }}
                </button>
              </div>
              <div v-if="isQuantitativeMode" class="habit-tracking-grid">
                <label class="habit-date-field" for="habit-target-value">
                  <span class="time-field-caption">Target</span>
                  <input
                    id="habit-target-value"
                    v-model="targetValue"
                    type="number"
                    min="0.01"
                    max="999999"
                    step="any"
                    inputmode="decimal"
                    class="habit-form-input mono-num"
                    :placeholder="trackingMode === 'duration' ? 'e.g. 20' : 'e.g. 2000'"
                    :aria-invalid="invalidField === 'target-value'"
                    :aria-describedby="invalidField === 'target-value' ? 'habit-form-error' : undefined"
                  />
                </label>
                <label class="habit-date-field" for="habit-unit">
                  <span class="time-field-caption">Unit</span>
                  <input
                    id="habit-unit"
                    v-model="unit"
                    type="text"
                    maxlength="32"
                    class="habit-form-input"
                    :placeholder="trackingMode === 'duration' ? 'min' : 'ml, pages'"
                  />
                </label>
                <label class="habit-date-field" for="habit-step-value">
                  <span class="time-field-caption">Quick add step <small>(optional)</small></span>
                  <input
                    id="habit-step-value"
                    v-model="stepValue"
                    type="number"
                    min="0.01"
                    max="999999"
                    step="any"
                    inputmode="decimal"
                    class="habit-form-input mono-num"
                    :placeholder="trackingMode === 'duration' ? 'e.g. 5' : 'e.g. 500'"
                    :aria-invalid="invalidField === 'step-value'"
                    :aria-describedby="invalidField === 'step-value' ? 'habit-form-error' : undefined"
                  />
                </label>
              </div>
              <p v-if="isQuantitativeMode" class="habit-pause-hint">
                Partial progress stays open on Today (0 pts) until you reach your floor or full target.
              </p>
            </div>
            <div class="habit-form-group">
              <span class="habit-form-label">Smallest floor version <small>(optional)</small></span>
              <div class="habit-floor-grid">
                <label class="habit-date-field" for="habit-floor-label">
                  <span class="time-field-caption">Floor description</span>
                  <input
                    id="habit-floor-label"
                    v-model="floorLabel"
                    type="text"
                    maxlength="80"
                    class="habit-form-input"
                    :placeholder="isQuantitativeMode ? 'e.g. 1 glass or 5 min' : 'e.g. 2-minute stretch'"
                  />
                </label>
                <label v-if="isQuantitativeMode" class="habit-date-field" for="habit-floor-value">
                  <span class="time-field-caption">Floor target</span>
                  <input
                    id="habit-floor-value"
                    v-model="floorValue"
                    type="number"
                    min="0.01"
                    max="999999"
                    step="any"
                    inputmode="decimal"
                    class="habit-form-input mono-num"
                    :placeholder="trackingMode === 'duration' ? 'e.g. 5' : 'e.g. 500'"
                    :aria-invalid="invalidField === 'floor-value'"
                    :aria-describedby="invalidField === 'floor-value' ? 'habit-form-error' : undefined"
                  />
                </label>
                <label class="habit-date-field" for="habit-floor-points">
                  <span class="time-field-caption">Floor points</span>
                  <input
                    id="habit-floor-points"
                    v-model="floorPoints"
                    type="number"
                    min="1"
                    :max="effectiveFullPoints"
                    step="1"
                    inputmode="numeric"
                    class="habit-form-input mono-num"
                    :placeholder="`Auto (${defaultFloorPointsHint})`"
                    :aria-invalid="invalidField === 'floor-points'"
                    :aria-describedby="invalidField === 'floor-points' ? 'habit-form-error' : undefined"
                  />
                </label>
              </div>
              <p class="habit-pause-hint">
                Counts as kept for streaks and Review at Floor points, then upgrades to +{{ effectiveFullPoints }} {{ effectiveFullPoints === 1 ? 'pt' : 'pts' }} at full target.
              </p>
            </div>
            <div class="habit-form-group">
              <span class="habit-form-label">Active dates <small>(optional)</small></span>
              <div class="habit-dates-grid">
                <label class="habit-date-field" for="habit-starts-on">
                  <span class="time-field-caption">Starts on</span>
                  <input
                    id="habit-starts-on"
                    v-model="startsOn"
                    type="date"
                    class="habit-form-input"
                    @input="clearError()"
                  />
                </label>
                <label class="habit-date-field" for="habit-ends-on">
                  <span class="time-field-caption">Ends on</span>
                  <input
                    id="habit-ends-on"
                    v-model="endsOn"
                    type="date"
                    :min="startsOn || undefined"
                    class="habit-form-input"
                    :aria-invalid="invalidField === 'ends-on'"
                    :aria-describedby="invalidField === 'ends-on' ? 'habit-form-error' : undefined"
                    @input="clearError()"
                  />
                </label>
              </div>
              <p class="habit-pause-hint">One window tip: try a realistic 4–8 week target date and keep the start small.</p>
              <p v-if="startsOn || endsOn" class="habit-pause-hint">
                <template v-if="startsOn && endsOn">Active from {{ startsOn }} through {{ endsOn }}.</template>
                <template v-else-if="startsOn">Starts {{ startsOn }}.</template>
                <template v-else>Ends after {{ endsOn }}.</template>
                Past check-ins stay intact.
              </p>
            </div>
            <div class="habit-form-group">
              <label class="habit-form-label" for="habit-pause-until">Pause with auto-resume</label>
              <div class="schedule-type-row">
                <button
                  type="button"
                  class="schedule-pill"
                  :class="{ 'schedule-pill--active': !pausedUntil }"
                  :aria-pressed="!pausedUntil"
                  @click="pausedUntil = ''"
                >
                  Active
                </button>
                <button
                  type="button"
                  class="schedule-pill"
                  :class="{ 'schedule-pill--active': pausedUntil === addIsoDays(effectiveTodayKey, 3) }"
                  :aria-pressed="pausedUntil === addIsoDays(effectiveTodayKey, 3)"
                  @click="pausedUntil = addIsoDays(effectiveTodayKey, 3)"
                >
                  Pause 3 days
                </button>
                <button
                  type="button"
                  class="schedule-pill"
                  :class="{ 'schedule-pill--active': pausedUntil === addIsoDays(effectiveTodayKey, 7) }"
                  :aria-pressed="pausedUntil === addIsoDays(effectiveTodayKey, 7)"
                  @click="pausedUntil = addIsoDays(effectiveTodayKey, 7)"
                >
                  Pause 1 week
                </button>
              </div>
              <div class="habit-pause-row">
                <input
                  id="habit-pause-until"
                  v-model="pausedUntil"
                  type="date"
                  :min="effectiveTodayKey"
                  class="habit-form-input"
                  aria-label="Resume date"
                />
              </div>
              <p v-if="pausedUntil" class="habit-pause-hint">
                Paused before {{ pausedUntil }}. Past check-ins stay intact and it resumes automatically on {{ pausedUntil }}.
              </p>
            </div>
            <div v-if="habit" class="habit-form-group">
              <button
                type="button"
                class="schedule-pill"
                :class="{ 'schedule-pill--active': skipToday }"
                :aria-pressed="skipToday"
                @click="skipToday = !skipToday"
              >
                {{ skipToday ? `Skipped on ${effectiveTodayKey} (click to include)` : `Skip today only (${effectiveTodayKey})` }}
              </button>
            </div>
            <div v-if="habit && !confirmAction" class="habit-form-options__actions">
              <button type="button" class="btn btn--secondary" @click="duplicateCurrentHabit">
                <Copy class="icon-sm" aria-hidden="true" /> Duplicate habit
              </button>
              <button type="button" class="btn btn--secondary" @click="confirmAction = 'archive'">
                <Archive class="icon-sm" aria-hidden="true" /> {{ habit.archived ? 'Restore habit' : 'Archive habit' }}
              </button>
              <button type="button" class="btn btn-habit-delete" @click="confirmAction = 'delete'">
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
  --hf-backdrop: color-mix(in srgb, var(--text-primary) 56%, transparent);
  --hf-surface: var(--page-bg);
  --hf-card: color-mix(in srgb, var(--surface-card) 92%, var(--page-bg));
  --hf-border: var(--surface-border);
  --hf-border-strong: color-mix(in srgb, var(--text-primary) 26%, var(--surface-border));
  --hf-ink: var(--text-primary);
  --hf-muted: var(--text-secondary);
  --hf-hover: color-mix(in srgb, var(--text-primary) 5%, var(--hf-surface));
  --hf-focus: color-mix(in srgb, var(--semantic-success) 85%, var(--text-primary));
  --hf-danger-border: color-mix(in srgb, var(--danger) 35%, transparent);
  --hf-danger-text: color-mix(in srgb, var(--danger) 85%, var(--text-primary));
  --hf-scroll-thumb: color-mix(in srgb, var(--text-secondary) 28%, transparent);

  position: fixed;
  inset: 0;
  z-index: 9999;
  background: var(--hf-backdrop);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  animation: modalFadeIn 0.16s ease-out;
}

@keyframes modalFadeIn {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}

.habit-modal-card {
  width: 100%;
  max-width: 560px;
  max-height: 90dvh;
  display: flex;
  flex-direction: column;
  background: var(--hf-surface);
  border: 1px solid var(--hf-border);
  border-radius: 20px;
  overflow: hidden;
  color: var(--hf-ink);
}

.habit-modal__header {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 20px;
  border-bottom: 1px solid color-mix(in srgb, var(--hf-cat) 22%, var(--hf-border));
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--hf-cat) 9%, var(--hf-card)) 0%,
    var(--hf-card) 68%
  );
}

.habit-modal__header-left {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.habit-modal__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.habit-modal__cat-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 4px 12px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--hf-cat) 16%, var(--hf-surface));
  border: 1px solid color-mix(in srgb, var(--hf-cat) 34%, var(--hf-border));
  color: var(--hf-cat-ink);
  font-size: 0.78rem;
  font-weight: 700;
}

.habit-modal__cat-dot,
.habit-preset-dot,
.habit-cat-chip__dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  flex-shrink: 0;
}

.habit-modal__cat-dot {
  background: var(--hf-cat);
}

.habit-modal__title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.2rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.25;
  color: var(--hf-ink);
  text-wrap: balance;
}

.habit-modal__close-btn {
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  background: transparent;
  border: 1px solid transparent;
  color: var(--hf-muted);
  cursor: pointer;
  padding: 0;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease, transform 0.12s ease;
}

.habit-modal__close-btn:hover:not(:disabled) {
  background: var(--hf-hover);
  border-color: var(--hf-border);
  color: var(--hf-ink);
}

.habit-modal__close-btn:active:not(:disabled) {
  transform: scale(0.96);
}

.habit-modal__body {
  flex: 1 1 auto;
  min-height: 0;
  padding: 20px 20px calc(20px + env(safe-area-inset-bottom, 0px));
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--hf-scroll-thumb) transparent;
}

.habit-modal__body::-webkit-scrollbar {
  width: 8px;
}

.habit-modal__body::-webkit-scrollbar-track {
  background: transparent;
}

.habit-modal__body::-webkit-scrollbar-thumb {
  background: var(--hf-scroll-thumb);
  border-radius: 999px;
  border: 2px solid transparent;
  background-clip: content-box;
}

.habit-modal__fields {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-inline-size: 0;
  padding: 0;
  margin: 0;
  border: 0;
}

.habit-modal__review-note {
  margin: 0;
  color: var(--hf-muted);
  font-size: 0.875rem;
}

.habit-modal__alert {
  background: var(--danger-light);
  border: 1px solid var(--hf-danger-border);
  color: var(--hf-danger-text);
  font-size: 0.85rem;
  font-weight: 500;
  padding: 12px;
  border-radius: 10px;
}

.habit-modal__presets {
  display: grid;
  gap: 8px;
}

.habit-modal__presets-label {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--hf-muted);
}

.habit-modal__preset-options {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.habit-preset-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid color-mix(in srgb, var(--preset-cat, var(--hf-border)) 28%, var(--hf-border));
  border-radius: 10px;
  background: color-mix(in srgb, var(--preset-cat, var(--hf-card)) 8%, var(--hf-card));
  color: var(--hf-ink);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.12s ease;
}

.habit-preset-dot {
  background: var(--preset-cat, var(--accent));
}

.habit-preset-chip:hover:not(:disabled) {
  background: color-mix(in srgb, var(--preset-cat, var(--accent)) 18%, var(--hf-card));
  border-color: var(--preset-cat, var(--hf-border-strong));
}

.habit-preset-chip:active:not(:disabled) {
  transform: scale(0.98);
}

.habit-form-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.habit-form-pair {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(136px, 0.55fr);
  gap: 12px;
}

.habit-form-label-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.habit-form-label {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--hf-ink);
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.habit-form-label small {
  color: var(--hf-muted);
  font-weight: 400;
}

.habit-timing-duration {
  padding: 4px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--hf-phase) 16%, var(--hf-card));
  border: 1px solid color-mix(in srgb, var(--hf-phase) 30%, var(--hf-border));
  color: var(--hf-phase-ink);
  font-size: 0.75rem;
  font-weight: 700;
}

.habit-points-badge {
  padding: 4px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--reward-warm) 18%, var(--hf-card));
  border: 1px solid color-mix(in srgb, var(--reward-warm) 36%, var(--hf-border));
  color: var(--reward-warm-ink);
  font-size: 0.74rem;
  font-weight: 700;
}

.habit-form-input--cat {
  border-color: color-mix(in srgb, var(--hf-cat) 34%, var(--hf-border));
}

.habit-cat-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.habit-cat-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 8px 12px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--chip-cat) 24%, var(--hf-border));
  background: color-mix(in srgb, var(--chip-cat) 7%, var(--hf-card));
  color: var(--hf-muted);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease, transform 0.12s var(--spring-smooth);
}

.habit-cat-chip__dot {
  background: var(--chip-cat);
}

.habit-cat-chip:hover:not(:disabled) {
  border-color: var(--chip-cat);
  background: color-mix(in srgb, var(--chip-cat) 14%, var(--hf-card));
  color: var(--chip-ink);
}

.habit-cat-chip.is-selected {
  border-color: var(--chip-cat);
  background: color-mix(in srgb, var(--chip-cat) 18%, var(--hf-surface));
  color: var(--chip-ink);
  font-weight: 700;
}

.habit-cat-chip:active:not(:disabled) {
  transform: scale(0.97);
}

.habit-form-input {
  width: 100%;
  min-height: 44px;
  box-sizing: border-box;
  background: var(--hf-card);
  border: 1px solid var(--hf-border);
  border-radius: 10px;
  color: var(--hf-ink);
  font: inherit;
  font-size: 1rem;
  padding: 8px 12px;
  outline: none;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.habit-form-input:hover:not(:disabled) {
  border-color: var(--hf-border-strong);
}

.habit-form-input:focus {
  border-color: var(--hf-ink);
}

.habit-form-input[aria-invalid='true'],
.time-native-input[aria-invalid='true'] {
  border-color: var(--danger);
}

.habit-form-input--points {
  max-width: 100%;
}

.habit-form-textarea {
  resize: vertical;
  min-height: 68px;
  line-height: 1.45;
}

.timing-segmented-toggle {
  display: inline-flex;
  background: var(--hf-card);
  border: 1px solid var(--hf-border);
  border-radius: 12px;
  padding: 2px;
  gap: 4px;
}

.timing-toggle-btn {
  min-height: 44px;
  padding: 0 12px;
  background: transparent;
  border: 0;
  border-radius: 9px;
  color: var(--hf-muted);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease, transform 0.12s ease;
}

.timing-toggle-btn:hover:not(.timing-toggle-btn--active):not(:disabled) {
  background: var(--hf-hover);
  color: var(--hf-ink);
}

.timing-toggle-btn--active {
  background: var(--accent);
  color: var(--hf-ink);
}

.timing-toggle-btn:active:not(:disabled) {
  transform: scale(0.98);
}

.timed-pickers-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  padding: 12px;
  border-radius: 16px;
  background: color-mix(in srgb, var(--hf-phase) 9%, var(--hf-card));
  border: 1px solid color-mix(in srgb, var(--hf-phase) 26%, var(--hf-border));
}

.time-field-box {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.time-field-caption {
  font-size: 0.8rem;
  font-weight: 550;
  color: var(--hf-muted);
}

.time-native-input {
  width: 100%;
  min-height: 44px;
  box-sizing: border-box;
  background: var(--hf-card);
  border: 1px solid var(--hf-border);
  border-radius: 10px;
  color: var(--hf-ink);
  font: inherit;
  font-size: 1rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  padding: 8px 12px;
  outline: none;
  transition: border-color 0.15s ease;
}

.time-native-input:hover:not(:disabled) {
  border-color: var(--hf-border-strong);
}

.time-native-input:focus {
  border-color: var(--hf-ink);
}

.habit-slot-inline {
  margin-top: 4px;
}

.habit-cue-chips {
  margin-top: 6px;
}

.habit-cue-chip {
  font-size: 0.78rem;
  padding: 0 10px;
}

.habit-stack-sub {
  margin-top: 8px;
}

.habit-stack-note {
  margin: 6px 0 0;
  font-size: 0.8rem;
  color: var(--hf-muted);
  line-height: 1.4;
}

.schedule-type-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.schedule-pill {
  min-height: 44px;
  padding: 0 12px;
  background: var(--hf-card);
  border: 1px solid var(--hf-border);
  border-radius: 10px;
  color: var(--hf-muted);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease, transform 0.12s ease;
}

.schedule-pill:hover:not(:disabled) {
  border-color: var(--hf-border-strong);
  color: var(--hf-ink);
}

.schedule-pill--active {
  background: var(--accent);
  border-color: var(--hf-border-strong);
  color: var(--hf-ink);
}

.schedule-pill:active:not(:disabled) {
  transform: scale(0.98);
}

.custom-days-selector {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px;
  margin-top: 4px;
}

.habit-weekly-quota {
  display: grid;
  gap: 8px;
  margin-top: 4px;
}

.habit-weekly-quota__row {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 6px;
}

.habit-dates-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 10px;
}

.habit-tracking-grid,
.habit-floor-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
  gap: 10px;
}

.habit-date-field {
  display: grid;
  gap: 4px;
}

.custom-day-btn {
  min-height: 44px;
  background: var(--hf-card);
  border: 1px solid var(--hf-border);
  border-radius: 10px;
  padding: 0;
  color: var(--hf-muted);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 650;
  text-align: center;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease, transform 0.12s ease;
}

.custom-day-btn:hover:not(:disabled) {
  border-color: var(--hf-border-strong);
  color: var(--hf-ink);
}

.custom-day-btn--active {
  background: var(--accent);
  border-color: var(--hf-border-strong);
  color: var(--hf-ink);
}

.custom-day-btn:active:not(:disabled) {
  transform: scale(0.97);
}

.habit-form-options {
  border-top: 1px solid var(--hf-border);
  padding-top: 4px;
}

.habit-form-options summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 44px;
  font-weight: 600;
  font-size: 0.9rem;
  color: var(--hf-ink);
  cursor: pointer;
  list-style: none;
}

.habit-form-options summary::-webkit-details-marker {
  display: none;
}

.habit-form-options__chevron {
  color: var(--hf-muted);
  transition: transform 0.16s ease;
}

.habit-form-options[open] .habit-form-options__chevron {
  transform: rotate(180deg);
}

.habit-form-options__body {
  display: grid;
  gap: 16px;
  padding-top: 8px;
}

.habit-form-options__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px dashed var(--hf-border);
}

.habit-form-options__actions .btn {
  min-height: 44px;
}

.habit-form-options__confirm {
  display: grid;
  gap: 12px;
  padding: 12px;
  background: var(--hf-card);
  border: 1px solid var(--hf-border);
  border-radius: 12px;
}

.habit-form-options__confirm p {
  margin: 0;
  font-size: 0.875rem;
  line-height: 1.45;
  color: var(--hf-muted);
}

.habit-pause-row {
  display: flex;
  gap: 8px;
}

.habit-pause-hint {
  margin: 0;
  font-size: 0.82rem;
  color: var(--hf-muted);
  line-height: 1.45;
}

.btn-habit-delete {
  background: transparent;
  border: 1px solid var(--hf-danger-border);
  color: var(--hf-danger-text);
  font-size: 0.85rem;
  font-weight: 600;
  padding: 0 12px;
  min-height: 44px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.12s ease;
}

.btn-habit-delete:hover:not(:disabled) {
  background: var(--danger-light);
  border-color: var(--danger);
}

.btn-habit-delete:active:not(:disabled) {
  transform: scale(0.98);
}

.habit-modal__footer {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding: 12px 20px max(12px, env(safe-area-inset-bottom, 0px));
  border-top: 1px solid var(--hf-border);
  background: var(--hf-card);
}

.habit-modal__footer-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.habit-modal__footer .btn {
  min-height: 44px;
}

.habit-modal-card button:disabled,
.habit-modal-card input:disabled,
.habit-modal-card select:disabled,
.habit-modal-card textarea:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.habit-modal-card :is(button, input, select, textarea, summary):focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: 2px;
}

.habit-nlp {
  display: grid;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--hf-border);
  border-radius: 14px;
  background: color-mix(in srgb, var(--accent) 16%, var(--hf-surface));
}

.habit-nlp__hint {
  color: var(--hf-muted);
  font-weight: 500;
  font-size: 0.78rem;
}

.habit-nlp__row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: stretch;
}

.habit-nlp__input {
  flex: 1 1 14rem;
  min-width: 0;
}

.habit-nlp__btn {
  min-height: 44px;
  flex-shrink: 0;
  white-space: nowrap;
}

.habit-nlp__meta {
  display: grid;
  gap: 6px;
}

.habit-nlp__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.habit-nlp__chip {
  padding: 2px 8px;
  border: 1px solid color-mix(in srgb, var(--tier-full) 35%, var(--hf-border));
  border-radius: 999px;
  background: var(--hf-card);
  color: var(--hf-ink);
  font-size: 0.76rem;
  font-weight: 650;
}

.habit-nlp__status-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.habit-nlp__summary {
  margin: 0;
  color: var(--hf-muted);
  font-size: 0.8rem;
  line-height: 1.4;
}

.habit-nlp__undo {
  min-height: 44px;
  padding: 0 10px;
  border: 1px solid var(--hf-border);
  border-radius: 999px;
  background: var(--hf-card);
  color: var(--hf-ink);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 650;
  cursor: pointer;
}

@media (max-width: 600px) {
  .habit-modal-overlay {
    align-items: flex-end;
    padding: 0;
  }

  .habit-modal-card {
    max-width: 100%;
    max-height: min(92dvh, calc(100dvh - env(safe-area-inset-top, 0px) - 8px));
    border-radius: 20px 20px 0 0;
  }

  .habit-modal__header {
    padding: max(12px, env(safe-area-inset-top, 0px)) 16px 12px;
  }

  .habit-modal__body {
    padding: 16px 16px calc(16px + env(safe-area-inset-bottom, 0px));
  }

  .habit-form-pair,
  .timed-pickers-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .habit-modal__footer {
    padding: 12px 16px max(12px, env(safe-area-inset-bottom, 0px));
  }
}

@media (prefers-reduced-motion: reduce) {
  .habit-modal-overlay,
  .habit-modal__close-btn,
  .habit-preset-chip,
  .habit-form-input,
  .timing-toggle-btn,
  .time-native-input,
  .schedule-pill,
  .custom-day-btn,
  .habit-form-options__chevron,
  .habit-cat-chip,
  .btn-habit-delete {
    animation: none;
    transition: none;
    transform: none;
  }
}

.habit-pause-row {
  display: flex;
  gap: 8px;
}

.habit-pause-hint {
  margin: 0;
  font-size: 0.82rem;
  color: var(--hf-muted);
  line-height: 1.45;
}
</style>
