<script setup>
import { ref, computed, nextTick, watch } from 'vue';
import {
  Archive,
  Check,
  Trash2,
  Clock,
  Copy,
  Calendar,
} from 'lucide-vue-next';
import CalmModalShell from '@/Components/UI/CalmModalShell.vue';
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

const MODAL_TABS = [
  { id: 'basics', label: 'Basics' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'helpers', label: 'Helpers' },
];

const FIELD_TAB_MAP = {
  name: 'basics',
  points: 'basics',
  start: 'basics',
  end: 'basics',
  days: 'schedule',
  'weekly-target': 'schedule',
  'ends-on': 'schedule',
  'target-value': 'helpers',
  'step-value': 'helpers',
  'floor-value': 'helpers',
  'floor-points': 'helpers',
};

// Tab & Cue UI State
const activeTab = ref('basics');
const cueGroup = ref('anchor');
const tabButtons = ref({});

// Form Reactive State
const name = ref('');
const isTimed = ref(true);
const startTime = ref('06:00');
const endTime = ref('06:30');
const timeSlot = ref('morning'); // 'morning' | 'work' | 'evening' | 'anytime' | 'weekly'
const category = ref('fitness');
const points = ref(1);
const scheduleType = ref('all'); // 'all' | 'weekdays' | 'weekends' | 'custom' | 'weekly'
const customDays = ref([1, 2, 3, 4, 5, 6, 7]); // 1=Mon .. 7=Sun
const weeklyTarget = ref(3); // 1..6 times per week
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
const invalidField = ref('');
const confirmAction = ref('');
const nameInput = ref(null);
let originalValues;

const trackingModeOptions = [
  { value: 'binary', label: 'Check off' },
  { value: 'count', label: 'Count' },
  { value: 'duration', label: 'Duration' },
];

const reminderModeOptions = [
  { value: 'default', label: 'Use default' },
  { value: '0', label: 'At start' },
  { value: '5', label: '5m before' },
  { value: '10', label: '10m before' },
  { value: '15', label: '15m before' },
  { value: 'mute', label: 'Mute alerts' },
];

const habitPresets = [
  { name: 'Walk outside', category: 'fitness' },
  { name: 'Read a few pages', category: 'rest' },
  { name: 'Write a note', category: 'rest' },
];

const cueGroupOptions = computed(() => (
  props.habit
    ? [
      { id: 'anchor', label: 'Anchor' },
      { id: 'approach', label: 'Approach' },
      { id: 'craft', label: 'Craft' },
    ]
    : [
      { id: 'anchor', label: 'Anchor' },
      { id: 'approach', label: 'Approach' },
    ]
));

const activeCueChips = computed(() => {
  if (cueGroup.value === 'approach') return APPROACH_CUE_CHIPS;
  if (cueGroup.value === 'craft' && props.habit) return CRAFT_LADDER_CHIPS;
  return ANCHOR_CUE_CHIPS;
});

const activeCueAriaLabel = computed(() => {
  if (cueGroup.value === 'approach') return 'Approach cue ideas';
  if (cueGroup.value === 'craft' && props.habit) return 'Craft ladder ideas';
  return 'Quick anchor cues';
});

const effectiveFullPoints = computed(() => Math.max(1, Math.min(100, Math.round(Number(points.value) || 1))));
const defaultFloorPointsHint = computed(() => (
  effectiveFullPoints.value <= 1 ? 1 : Math.max(1, Math.ceil(effectiveFullPoints.value / 2))
));
const isQuantitativeMode = computed(() => trackingMode.value === 'count' || trackingMode.value === 'duration');
const anchorHabitOptions = computed(() => (
  availableAnchorHabits(props.habits, props.habit?.id || '')
));

const scheduleHasDetails = computed(() => (
  scheduleType.value !== 'all'
  || Boolean(startsOn.value)
  || Boolean(endsOn.value)
  || Boolean(pausedUntil.value)
  || skipToday.value
));

const helpersHasDetails = computed(() => (
  Boolean(hint.value.trim())
  || Boolean(purposeNote.value.trim())
  || Boolean(afterHabitId.value)
  || reminderMode.value !== 'default'
  || trackingMode.value !== 'binary'
  || Boolean(floorLabel.value.trim())
  || floorValue.value !== ''
  || floorPoints.value !== ''
));

const tabDotActive = (tabId) => {
  if (tabId === 'schedule') return scheduleHasDetails.value;
  if (tabId === 'helpers') return helpersHasDetails.value;
  return false;
};

const invalidTab = computed(() => FIELD_TAB_MAP[invalidField.value] || '');

function setTabButtonRef(id, el) {
  if (el) tabButtons.value[id] = el;
}

function selectTab(tabId) {
  activeTab.value = tabId;
}

function handleTabKeydown(event) {
  const ids = MODAL_TABS.map((t) => t.id);
  const idx = ids.indexOf(activeTab.value);
  if (idx === -1) return;
  let nextIdx = -1;
  if (event.key === 'ArrowRight') nextIdx = (idx + 1) % ids.length;
  else if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + ids.length) % ids.length;
  else if (event.key === 'Home') nextIdx = 0;
  else if (event.key === 'End') nextIdx = ids.length - 1;
  if (nextIdx === -1) return;
  event.preventDefault();
  const nextId = ids[nextIdx];
  activeTab.value = nextId;
  nextTick(() => tabButtons.value[nextId]?.focus());
}

function selectTrackingMode(mode) {
  trackingMode.value = mode;
  if (mode === 'duration' && !unit.value.trim()) {
    unit.value = 'min';
  } else if (mode === 'count' && unit.value.trim().toLowerCase() === 'min') {
    unit.value = '';
  }
  clearError();
}

const effectiveTodayKey = computed(() => (
  /^\d{4}-\d{2}-\d{2}$/.test(String(props.todayDate || '').trim())
    ? String(props.todayDate).trim()
    : scheduleDateKey(new Date())
));

const skipToday = computed({
  get: () => skippedDates.value.includes(effectiveTodayKey.value),
  set: (enabled) => {
    const key = effectiveTodayKey.value;
    skippedDates.value = skippedDates.value.filter((date) => date !== key);
    if (enabled) skippedDates.value.push(key);
  },
});

const addIsoDays = (isoDate, offset) => {
  const [y, m, d] = String(isoDate).split('-').map(Number);
  if (!y || !m || !d) return scheduleDateKey(new Date());
  return scheduleDateKey(new Date(y, m - 1, d + offset));
};

function clearError() {
  validationError.value = '';
  invalidField.value = '';
}

function close() {
  if (!props.saving) emit('close');
}

const { categories: categoryOptions, reloadCategories: reloadTaxonomyCategories } = useCategoryTaxonomy(
  () => props.activeProtocolId || 'default',
  () => props.userId || 'guest',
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

const toMinutes = (timeStr) => {
  if (!timeStr || !timeStr.includes(':')) return 0;
  const [h, m] = timeStr.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

const durationMinutes = computed(() => {
  if (!isTimed.value || !startTime.value || !endTime.value) return 0;
  let diff = toMinutes(endTime.value) - toMinutes(startTime.value);
  if (diff < 0) diff += 1440;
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

const computedSlot = computed(() => {
  if (!isTimed.value) return timeSlot.value;
  const mins = toMinutes(startTime.value);
  if (mins >= 4 * 60 && mins < 8 * 60 + 30) return 'morning';
  if (mins >= 8 * 60 + 30 && mins < 18 * 60 + 30) return 'work';
  if (mins >= 18 * 60 + 30 && mins < 21 * 60 + 30) return 'evening';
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

const toggleCustomDay = (dayId) => {
  const idx = customDays.value.indexOf(dayId);
  if (idx > -1) {
    if (customDays.value.length > 1) customDays.value.splice(idx, 1);
  } else {
    customDays.value.push(dayId);
    customDays.value.sort((a, b) => a - b);
  }
};

watch(() => props.isOpen, (newVal) => {
  if (!newVal) return;
  if (typeof reloadTaxonomyCategories === 'function') {
    reloadTaxonomyCategories();
  }
  activeTab.value = 'basics';
  cueGroup.value = 'anchor';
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
}, { immediate: true });

function buildSkippedDates() {
  return [...new Set(skippedDates.value.filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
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
    name: name.value.trim(),
    points: Number(points.value),
    category: category.value,
    hint: hint.value.trim(),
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
  const targetTab = FIELD_TAB_MAP[field];
  if (targetTab) activeTab.value = targetTab;
  nextTick(() => document.getElementById(`habit-${field}`)?.focus());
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
  const days = selected.map((day) => day % 7).sort((a, b) => a - b);
  return { schedule: type, scheduleType: type, weeklyTarget: null, days, daysOfWeek: days, customDays: type === 'custom' ? [...selected] : null };
}

function handleSave() {
  if (props.saving || confirmAction.value) return;
  const values = formValues();
  const changed = (field) => !props.habit || JSON.stringify(values[field]) !== JSON.stringify(originalValues[field]);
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

const duplicateCurrentHabit = () => {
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
};
</script>

<template>
  <CalmModalShell
    :open="isOpen"
    :title="habit ? 'Edit habit' : 'Add a habit'"
    max-width="860px"
    max-height="min(92dvh, 840px)"
    close-label="Close habit form"
    initial-focus-selector="#habit-name"
    :surface-style="modalAccentVars"
    @close="close"
  >
    <template #header-extra>
      <span class="habit-modal__cat-pill">
        <span class="habit-modal__cat-dot" aria-hidden="true"></span>
        <span>{{ selectedCategoryMeta.label }}</span>
      </span>
    </template>

    <form
      id="habit-modal-form"
      class="habit-modal__form"
      novalidate
      @submit.prevent="handleSave"
      @input="clearError"
    >
      <fieldset class="habit-modal__fields" :disabled="saving">
        <p v-if="recovering" class="habit-modal__review-note">
          Review this draft before saving it to your current list.
        </p>

        <!-- Error Banner stays pinned above tab bar so errors on any tab are visible immediately -->
        <div v-if="validationError" id="habit-form-error" class="habit-modal__alert" role="alert">
          {{ validationError }}
        </div>

        <!-- 3-Tab Navigation -->
        <div class="habit-tabs" role="tablist" aria-label="Habit form sections" @keydown="handleTabKeydown">
          <button
            v-for="tab in MODAL_TABS"
            :key="tab.id"
            :id="`habit-tab-${tab.id}`"
            :ref="(el) => setTabButtonRef(tab.id, el)"
            type="button"
            role="tab"
            class="habit-tab"
            :class="{
              'is-active': activeTab === tab.id,
              'has-error': invalidTab === tab.id,
            }"
            :aria-selected="activeTab === tab.id ? 'true' : 'false'"
            :aria-controls="`habit-panel-${tab.id}`"
            :tabindex="activeTab === tab.id ? 0 : -1"
            @click="selectTab(tab.id)"
          >
            <span>{{ tab.label }}</span>
            <span
              v-if="tabDotActive(tab.id) || invalidTab === tab.id"
              class="habit-tab__dot"
              :class="{ 'is-error': invalidTab === tab.id }"
              aria-hidden="true"
            ></span>
          </button>
        </div>

        <!-- TAB 1: BASICS -->
        <div
          v-show="activeTab === 'basics'"
          id="habit-panel-basics"
          role="tabpanel"
          aria-labelledby="habit-tab-basics"
          class="habit-panel"
        >
          <div v-if="!habit" class="habit-nlp" data-habit-nlp>
            <label class="habit-form-label" for="habit-nlp-input">
              <span>Describe a habit</span>
              <span class="habit-nlp__hint">(optional, parsed on this device)</span>
            </label>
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
              <input
                v-model.number="points"
                id="habit-points"
                type="number"
                min="1"
                max="100"
                step="1"
                inputmode="numeric"
                class="habit-form-input habit-form-input--points mono-num"
                :aria-invalid="invalidField === 'points'"
                :aria-describedby="invalidField === 'points' ? 'habit-form-error' : undefined"
              />
            </div>
          </div>

          <div v-if="!habit" class="habit-modal__presets" role="group" aria-label="Habit suggestions">
            <span class="habit-modal__presets-label">Or try a suggestion</span>
            <div class="habit-modal__preset-options">
              <button
                v-for="preset in habitPresets"
                :key="preset.name"
                type="button"
                class="habit-preset-chip"
                :style="{ '--preset-cat': getCategoryMeta(preset.category).accentVar, '--preset-ink': getCategoryMeta(preset.category).inkVar }"
                @click="applyPreset(preset)"
              >
                <span class="habit-preset-dot" aria-hidden="true"></span>
                <span>{{ preset.name }}</span>
              </button>
            </div>
          </div>

          <div class="habit-form-group">
            <span id="habit-category-label" class="habit-form-label">Category</span>
            <div id="habit-category" class="habit-cat-chips" role="group" aria-labelledby="habit-category-label">
              <button
                v-if="!categoryOptions.some((option) => option.id === category)"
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

            <div v-if="isTimed" class="timed-pickers-grid">
              <div class="time-field-box">
                <label class="time-field-caption" for="habit-start">Start time</label>
                <input
                  v-model="startTime"
                  id="habit-start"
                  type="time"
                  class="time-native-input mono-num"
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
                  class="time-native-input mono-num"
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
        </div>

        <!-- TAB 2: SCHEDULE -->
        <div
          v-show="activeTab === 'schedule'"
          id="habit-panel-schedule"
          role="tabpanel"
          aria-labelledby="habit-tab-schedule"
          class="habit-panel"
        >
          <div class="habit-form-group">
            <label class="habit-form-label">
              <Calendar class="icon-xs" aria-hidden="true" />
              <span>Frequency</span>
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

            <div v-else-if="scheduleType === 'weekly'" id="habit-weekly-target" tabindex="-1" class="habit-weekly-quota">
              <div class="habit-weekly-quota__row" role="group" aria-label="Times per week">
                <button
                  v-for="count in [1, 2, 3, 4, 5, 6]"
                  :key="'wqty-' + count"
                  type="button"
                  class="custom-day-btn mono-num"
                  :class="{ 'custom-day-btn--active': Number(weeklyTarget) === count }"
                  :aria-pressed="Number(weeklyTarget) === count"
                  @click="weeklyTarget = count; clearError()"
                >
                  {{ count }}×
                </button>
              </div>
              <p class="habit-hint">
                Shows on Today until you keep it {{ weeklyTarget }} {{ Number(weeklyTarget) === 1 ? 'time' : 'times' }} each {{ weekRangeLabel }} week.
              </p>
            </div>
          </div>

          <div class="habit-two-col habit-section-rule">
            <div class="habit-form-group">
              <span class="habit-form-label">Active dates <small>(optional)</small></span>
              <div class="habit-dates-grid">
                <label class="habit-date-field" for="habit-starts-on">
                  <span class="time-field-caption">Starts on</span>
                  <input
                    id="habit-starts-on"
                    v-model="startsOn"
                    type="date"
                    class="habit-form-input mono-num"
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
                    class="habit-form-input mono-num"
                    :aria-invalid="invalidField === 'ends-on'"
                    :aria-describedby="invalidField === 'ends-on' ? 'habit-form-error' : undefined"
                    @input="clearError()"
                  />
                </label>
              </div>
              <p class="habit-hint">Try a 4–8 week window and start small.</p>
              <p v-if="startsOn || endsOn" class="habit-hint">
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
              <input
                id="habit-pause-until"
                v-model="pausedUntil"
                type="date"
                :min="effectiveTodayKey"
                class="habit-form-input mono-num"
                aria-label="Resume date"
              />
              <p v-if="pausedUntil" class="habit-hint">
                Paused before {{ pausedUntil }}. Past check-ins stay intact and it resumes automatically on {{ pausedUntil }}.
              </p>
            </div>
          </div>

          <div v-if="habit" class="habit-form-group habit-section-rule">
            <div class="habit-schedule-manage">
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

            <div v-if="!confirmAction" class="habit-schedule-actions">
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

            <div v-else class="habit-schedule-confirm">
              <p v-if="confirmAction === 'delete'">
                Delete this habit from your list? Past check-ins and earned points stay in your account. To pause it, choose Archive.
              </p>
              <p v-else>
                {{ habit.archived ? 'Restore this habit to your schedule?' : 'Hide this habit from your schedule? You can restore it in Manage list.' }}
              </p>
              <div class="habit-schedule-actions">
                <button type="button" class="btn btn--secondary" @click="confirmAction = ''">Go back</button>
                <button
                  type="button"
                  class="btn"
                  :class="confirmAction === 'delete' ? 'btn-habit-delete' : 'btn--primary-action'"
                  @click="confirmHabitAction"
                >
                  {{ confirmAction === 'delete' ? 'Confirm deletion' : habit.archived ? 'Restore habit' : 'Confirm archive' }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- TAB 3: HELPERS -->
        <div
          v-show="activeTab === 'helpers'"
          id="habit-panel-helpers"
          role="tabpanel"
          aria-labelledby="habit-tab-helpers"
          class="habit-panel"
        >
          <div class="habit-two-col">
            <!-- Left column: Cue, Purpose, Stuck? -->
            <div class="habit-col">
              <div class="habit-form-group">
                <div class="habit-form-label-row">
                  <label class="habit-form-label" for="habit-cue">Helpful cue <small>(optional)</small></label>
                  <div class="cue-group-toggle" role="group" aria-label="Cue idea type">
                    <button
                      v-for="group in cueGroupOptions"
                      :key="group.id"
                      type="button"
                      class="cue-group-btn"
                      :class="{ 'is-active': cueGroup === group.id }"
                      :aria-pressed="cueGroup === group.id"
                      @click="cueGroup = group.id"
                    >
                      {{ group.label }}
                    </button>
                  </div>
                </div>
                <textarea
                  id="habit-cue"
                  v-model="hint"
                  rows="2"
                  maxlength="180"
                  class="habit-form-input habit-form-textarea"
                  placeholder="Add a short cue or preparation note"
                ></textarea>
                <div class="schedule-type-row habit-cue-chips" role="group" :aria-label="activeCueAriaLabel">
                  <button
                    v-for="chip in activeCueChips"
                    :key="chip"
                    type="button"
                    class="schedule-pill habit-cue-chip"
                    :class="{ 'schedule-pill--active': hint.trim() === chip }"
                    @click="hint = chip"
                  >
                    {{ chip }}
                  </button>
                </div>
                <p class="habit-hint">Name a small, clear starting cue.</p>
              </div>

              <div class="habit-form-group">
                <label class="habit-form-label" for="habit-purpose">Why I chose this <small>(optional)</small></label>
                <input
                  id="habit-purpose"
                  v-model="purposeNote"
                  type="text"
                  maxlength="120"
                  class="habit-form-input"
                  placeholder="Private reminder of why this habit matters"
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
                <p class="habit-hint">Too big adds a 2-min floor, wrong time shifts +30 min, need rest pauses 7 days.</p>
              </div>
            </div>

            <!-- Right column: Stacking, Tracking mode, Smallest floor -->
            <div class="habit-col">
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
                  <div class="schedule-type-row habit-followup-row" role="group" aria-labelledby="habit-followup-label">
                    <button
                      v-for="opt in FOLLOW_UP_DELAY_OPTIONS"
                      :key="opt.label"
                      type="button"
                      class="schedule-pill habit-followup-pill"
                      :class="{ 'schedule-pill--active': followUpDelay === opt.value }"
                      :aria-pressed="followUpDelay === opt.value"
                      @click="followUpDelay = opt.value"
                    >
                      {{ opt.label }}
                    </button>
                  </div>
                  <p class="habit-hint">On web, delayed alerts fire while Habuilt stays open; Android schedules on device.</p>
                </template>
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
                      :placeholder="trackingMode === 'duration' ? '20' : '2000'"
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
                    <span class="time-field-caption">Quick add step</span>
                    <input
                      id="habit-step-value"
                      v-model="stepValue"
                      type="number"
                      min="0.01"
                      max="999999"
                      step="any"
                      inputmode="decimal"
                      class="habit-form-input mono-num"
                      :placeholder="trackingMode === 'duration' ? '5' : '500'"
                      :aria-invalid="invalidField === 'step-value'"
                      :aria-describedby="invalidField === 'step-value' ? 'habit-form-error' : undefined"
                    />
                  </label>
                </div>
                <p v-if="isQuantitativeMode" class="habit-hint">Partial progress stays open (0 pts) until floor or target.</p>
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
                      :placeholder="isQuantitativeMode ? '1 glass or 5 min' : '2-min stretch'"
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
                      :placeholder="trackingMode === 'duration' ? '5' : '500'"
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
                <p class="habit-hint">
                  Counts as kept at Floor pts, then upgrades to +{{ effectiveFullPoints }} {{ effectiveFullPoints === 1 ? 'pt' : 'pts' }}.
                </p>
              </div>
            </div>
          </div>

          <!-- Full-width single-row Reminder Timing -->
          <div class="habit-form-group habit-section-rule">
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
            <p v-if="!isTimed" class="habit-hint">Applies if you set a start time for this habit.</p>
          </div>
        </div>
      </fieldset>
    </form>

    <template #footer>
      <div class="habit-modal__footer-right">
        <button type="button" class="btn btn--secondary" :disabled="saving" @click="close">
          Cancel
        </button>
        <button
          type="submit"
          form="habit-modal-form"
          class="btn btn--primary-action"
          :disabled="saving || Boolean(confirmAction)"
        >
          <Check class="icon-sm" aria-hidden="true" />
          <span>{{ saving ? 'Saving…' : habit ? 'Save changes' : 'Create habit' }}</span>
        </button>
      </div>
    </template>
  </CalmModalShell>
</template>

<style scoped>
.habit-modal__cat-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 5px 12px;
  border-radius: 999px;
  background: var(--surface-2);
  border: 1px solid var(--hairline);
  color: var(--ink-2);
  font-size: 0.78rem;
  font-weight: 600;
  white-space: nowrap;
}

.habit-modal__cat-dot,
.habit-preset-dot,
.habit-cat-chip__dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  flex-shrink: 0;
}

.habit-modal__cat-dot {
  background: var(--hf-cat);
}

.habit-modal__form {
  display: block;
}

.habit-modal__fields {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-inline-size: 0;
  padding: 0;
  margin: 0;
  border: 0;
}

.habit-modal__review-note {
  margin: 0;
  color: var(--ink-2);
  font-size: 0.875rem;
}

.habit-modal__alert {
  background: var(--danger-light);
  border: 1px solid color-mix(in srgb, var(--danger) 38%, transparent);
  color: color-mix(in srgb, var(--danger) 85%, var(--ink-1));
  font-size: 0.85rem;
  font-weight: 550;
  padding: 10px 12px;
  border-radius: 10px;
}

/* 3-Tab Segmented Control */
.habit-tabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
  padding: 4px;
  border-radius: 14px;
  border: 1px solid var(--hairline);
  background: var(--surface-2);
}

.habit-tab {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: transparent;
  color: var(--ink-2);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}

.habit-tab:hover:not(.is-active) {
  color: var(--ink-1);
}

.habit-tab.is-active {
  background: var(--surface-1);
  border-color: var(--hairline);
  color: var(--ink-1);
  box-shadow: var(--card-elev-1);
}

.habit-tab.has-error {
  color: color-mix(in srgb, var(--danger) 85%, var(--ink-1));
}

.habit-tab__dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--accent-olive);
  flex-shrink: 0;
}

.habit-tab__dot.is-error {
  background: var(--danger);
}

.habit-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.habit-two-col {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  align-items: start;
}

.habit-col {
  display: flex;
  flex-direction: column;
  gap: 9px;
  min-width: 0;
}

.habit-section-rule {
  padding-top: 9px;
  border-top: 1px solid var(--hairline);
}

.habit-modal__presets {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}

.habit-modal__presets-label {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--ink-3);
}

.habit-modal__preset-options {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.habit-preset-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--hairline);
  border-radius: 10px;
  background: var(--surface-1);
  color: var(--ink-1);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 550;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease, transform 0.12s ease;
}

.habit-preset-dot {
  background: var(--preset-cat, var(--accent-olive));
}

.habit-preset-chip:hover:not(:disabled) {
  background: var(--surface-2);
  border-color: var(--hairline-strong);
}

.habit-preset-chip:active:not(:disabled) {
  transform: scale(0.98);
}

.habit-form-group {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.habit-form-pair {
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(140px, 0.5fr);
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
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--ink-1);
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.habit-form-label small {
  color: var(--ink-3);
  font-weight: 400;
}

.habit-timing-duration {
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--surface-2);
  border: 1px solid var(--hairline);
  color: var(--ink-2);
  font-family: var(--font-mono);
  font-size: 0.72rem;
  font-weight: 600;
}

.habit-points-badge {
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--surface-2);
  border: 1px solid var(--hairline);
  color: var(--ink-2);
  font-family: var(--font-mono);
  font-size: 0.72rem;
  font-weight: 600;
}

.habit-cat-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.habit-cat-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--hairline);
  background: var(--surface-1);
  color: var(--ink-2);
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 550;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease, transform 0.12s var(--spring-smooth);
}

.habit-cat-chip__dot {
  background: var(--chip-cat);
}

.habit-cat-chip:hover:not(:disabled) {
  background: var(--surface-2);
  border-color: var(--hairline-strong);
  color: var(--ink-1);
}

.habit-cat-chip.is-selected {
  border-color: var(--chip-cat);
  background: color-mix(in srgb, var(--chip-cat) 14%, var(--surface-1));
  color: var(--ink-1);
  font-weight: 650;
}

.habit-cat-chip:active:not(:disabled) {
  transform: scale(0.97);
}

.habit-form-input {
  width: 100%;
  min-height: 44px;
  box-sizing: border-box;
  background: var(--surface-1);
  border: 1px solid var(--hairline);
  border-radius: 10px;
  color: var(--ink-1);
  font: inherit;
  font-size: 0.9375rem;
  padding: 8px 12px;
  outline: none;
  transition: border-color 0.14s ease, background-color 0.14s ease;
}

.habit-form-input.mono-num,
.time-native-input.mono-num {
  font-family: var(--font-mono);
}

.habit-form-input:hover:not(:disabled) {
  border-color: var(--hairline-strong);
}

.habit-form-input:focus {
  border-color: var(--ink-1);
}

.habit-form-input[aria-invalid='true'],
.time-native-input[aria-invalid='true'] {
  border-color: var(--danger);
}

.habit-form-textarea {
  resize: vertical;
  min-height: 60px;
  line-height: 1.4;
}

.timing-segmented-toggle,
.cue-group-toggle {
  display: inline-flex;
  background: var(--surface-2);
  border: 1px solid var(--hairline);
  border-radius: 12px;
  padding: 2px;
  gap: 2px;
}

.timing-toggle-btn,
.cue-group-btn {
  min-height: 44px;
  padding: 0 12px;
  background: transparent;
  border: 0;
  border-radius: 9px;
  color: var(--ink-2);
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease, transform 0.12s ease;
}

.cue-group-btn {
  padding: 0 10px;
  font-size: 0.78rem;
}

.timing-toggle-btn:hover:not(.timing-toggle-btn--active):not(:disabled),
.cue-group-btn:hover:not(.is-active):not(:disabled) {
  color: var(--ink-1);
}

.timing-toggle-btn--active {
  background: var(--accent);
  color: var(--accent-ink);
}

.cue-group-btn.is-active {
  background: var(--surface-1);
  color: var(--ink-1);
  box-shadow: var(--card-elev-1);
}

.timed-pickers-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  padding: 10px 12px;
  border-radius: 14px;
  background: var(--surface-2);
  border: 1px solid var(--hairline);
}

.time-field-box {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.time-field-caption {
  font-size: 0.78rem;
  font-weight: 550;
  color: var(--ink-2);
}

.time-native-input {
  width: 100%;
  min-height: 44px;
  box-sizing: border-box;
  background: var(--surface-1);
  border: 1px solid var(--hairline);
  border-radius: 10px;
  color: var(--ink-1);
  font: inherit;
  font-size: 0.9375rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  padding: 8px 12px;
  outline: none;
  transition: border-color 0.14s ease;
}

.time-native-input:hover:not(:disabled) {
  border-color: var(--hairline-strong);
}

.time-native-input:focus {
  border-color: var(--ink-1);
}

.habit-slot-inline {
  margin-top: 2px;
}

.habit-cue-chips {
  margin-top: 2px;
}

.habit-cue-chip {
  font-size: 0.78rem;
  padding: 0 10px;
}

.habit-stack-sub {
  margin-top: 2px;
}

.habit-followup-row {
  gap: 5px;
}

.habit-followup-pill {
  padding: 0 9px;
  font-size: 0.775rem;
}

.schedule-type-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.schedule-pill {
  min-height: 44px;
  padding: 0 12px;
  background: var(--surface-1);
  border: 1px solid var(--hairline);
  border-radius: 10px;
  color: var(--ink-2);
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease, transform 0.12s ease;
}

.schedule-pill:hover:not(:disabled) {
  border-color: var(--hairline-strong);
  color: var(--ink-1);
}

.schedule-pill--active {
  background: var(--accent);
  border-color: var(--accent-olive-border);
  color: var(--accent-ink);
}

.schedule-pill:active:not(:disabled) {
  transform: scale(0.98);
}

.custom-days-selector {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
  margin-top: 4px;
}

.habit-weekly-quota {
  display: grid;
  gap: 6px;
  margin-top: 4px;
}

.habit-weekly-quota__row {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 6px;
}

.habit-dates-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.habit-tracking-grid,
.habit-floor-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(108px, 1fr));
  gap: 8px;
}

.habit-date-field {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.custom-day-btn {
  min-height: 44px;
  background: var(--surface-1);
  border: 1px solid var(--hairline);
  border-radius: 10px;
  padding: 0;
  color: var(--ink-2);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 600;
  text-align: center;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease, transform 0.12s ease;
}

.custom-day-btn:hover:not(:disabled) {
  border-color: var(--hairline-strong);
  color: var(--ink-1);
}

.custom-day-btn--active {
  background: var(--accent);
  border-color: var(--accent-olive-border);
  color: var(--accent-ink);
}

.habit-schedule-manage {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.habit-schedule-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 4px;
}

.habit-schedule-actions .btn {
  min-height: 44px;
}

.habit-schedule-confirm {
  display: grid;
  gap: 10px;
  padding: 12px;
  background: var(--surface-2);
  border: 1px solid var(--hairline);
  border-radius: 12px;
}

.habit-schedule-confirm p {
  margin: 0;
  font-size: 0.85rem;
  line-height: 1.45;
  color: var(--ink-2);
}

.habit-hint {
  margin: 0;
  font-size: 0.77rem;
  color: var(--ink-3);
  line-height: 1.38;
}

.btn-habit-delete {
  background: transparent;
  border: 1px solid color-mix(in srgb, var(--danger) 38%, transparent);
  color: color-mix(in srgb, var(--danger) 85%, var(--ink-1));
  font-size: 0.84rem;
  font-weight: 600;
  padding: 0 12px;
  min-height: 44px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease, transform 0.12s ease;
}

.btn-habit-delete:hover:not(:disabled) {
  background: var(--danger-light);
  border-color: var(--danger);
}

.habit-modal__footer-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.habit-modal__footer-right .btn {
  min-height: 44px;
}

.habit-modal__form button:disabled,
.habit-modal__form input:disabled,
.habit-modal__form select:disabled,
.habit-modal__form textarea:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.habit-modal__form button:focus-visible {
  outline: 2px solid var(--ink-1);
  outline-offset: 2px;
}

.habit-modal__form :is(input, select, textarea):focus-visible {
  border-color: var(--ink-1);
  outline: 2px solid color-mix(in srgb, var(--ink-1) 28%, transparent);
  outline-offset: 0;
}

.habit-nlp {
  display: grid;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--hairline);
  border-radius: 14px;
  background: var(--surface-2);
}

.habit-nlp__hint {
  color: var(--ink-3);
  font-weight: 500;
  font-size: 0.76rem;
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
  border: 1px solid var(--accent-olive-border);
  border-radius: 999px;
  background: var(--surface-1);
  color: var(--ink-1);
  font-size: 0.75rem;
  font-weight: 600;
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
  color: var(--ink-2);
  font-size: 0.78rem;
  line-height: 1.38;
}

.habit-nlp__undo {
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--hairline);
  border-radius: 999px;
  background: var(--surface-1);
  color: var(--ink-1);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

@media (max-width: 767px) {
  .habit-two-col,
  .habit-dates-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .habit-form-pair,
  .timed-pickers-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .habit-tabs {
    gap: 2px;
  }

  .habit-tab {
    padding: 0 8px;
    font-size: 0.82rem;
  }

  .custom-days-selector {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

@media (prefers-reduced-motion: reduce) {
  .habit-tab,
  .habit-preset-chip,
  .habit-form-input,
  .timing-toggle-btn,
  .cue-group-btn,
  .time-native-input,
  .schedule-pill,
  .custom-day-btn,
  .habit-cat-chip,
  .btn-habit-delete {
    animation: none;
    transition: none;
    transform: none;
  }
}
</style>
