<script setup>
import { ref, computed, defineAsyncComponent, nextTick, watch } from 'vue';
import {
  Award,
  Check,
  ChevronDown,
  Compass,
  Copy,
  Flame,
  FlaskConical,
  Heart,
  MessageSquare,
  RotateCcw,
  Sparkles,
  TrendingUp,
} from 'lucide-vue-next';

const FocusGoalCard = defineAsyncComponent(() => import('../Focus/FocusGoalCard.vue'));
import {
  MAX_QUIET_WEEK_CORE_HABITS,
  MAX_WEEKLY_COMMITMENTS,
  buildExperimentDraft,
  compareWeekCounts,
  countRepeatedCommitment,
  defaultRaiseTargetForExperiment,
  defaultStartTimeForExperiment,
  defaultTrimTargetForExperiment,
  defaultWeeklyTargetForExperiment,
  detectHabitStageNote,
  detectRevertConflicts,
  isQuietWeekActive,
  pickKeepDoingHabit,
} from '../../lib/weeklyExperiment.js';
import {
  buildPrivateReviewInsight,
  detectDriftTip,
  detectReentryHabits,
} from '../../lib/reviewAssistant.js';

const props = defineProps({
  weeklyReview: { type: Object, required: true },
  saveMessage: { type: String, default: '' },
  saveError: Boolean,
  saveDisabled: Boolean,
  hasUnsavedChanges: Boolean,
  title: { type: String, default: '' },
  shareText: { type: String, default: '' },
  completedSlots: { type: Number, default: 0 },
  scheduledCompletedSlots: { type: Number, default: 0 },
  unknownScheduleDays: { type: Number, default: 0 },
  openSlots: { type: Number, default: 0 },
  missedSlots: { type: Number, default: 0 },
  streakDays: { type: Number, default: 0 },
  weekDays: { type: Array, default: () => [] },
  weekHabits: { type: Array, default: () => [] },
  weeklyGoals: { type: Array, default: () => [] },
  lastWeek: { type: Object, default: null },
  habitComparisons: { type: Object, default: () => ({}) },
  habits: { type: Array, default: () => [] },
  checkIns: { type: Array, default: () => [] },
  todayDate: { type: String, default: '' },
  weekStartDay: { type: String, default: 'mon' },
  experimentSaving: Boolean,
  quietWeekSaving: Boolean,
  experimentMessage: { type: String, default: '' },
  experimentError: Boolean,
  focusGoal: { type: Object, default: null },
  focusReadings: { type: Array, default: () => [] },
  linkedConsistencyPct: { type: Number, default: 0 },
});

const emit = defineEmits([
  'save-review',
  'edit-habit',
  'apply-experiment',
  'keep-experiment',
  'revert-experiment',
  'apply-quiet-week',
  'restore-quiet-week',
  'toast',
]);

const copiedDebrief = ref(false);
const selectedDayKey = ref('');
const nextWeekField = ref(null);
const experimentHabitSelect = ref(null);
const ASSISTANT_DISMISS_PREFIX = 'habuilt_review_assistant_dismissed:';
const dismissedWeekMap = ref({});

const reviewTitle = computed(() => (props.title && props.title.trim()) || 'This week');

const totalSlots = computed(() => props.scheduledCompletedSlots + props.openSlots + props.missedSlots);

const keptPercent = computed(() => {
  if (totalSlots.value <= 0) return 0;
  return Math.round((props.scheduledCompletedSlots / totalSlots.value) * 100);
});

const weekStatus = computed(() => {
  if (totalSlots.value <= 0) return { label: 'Fresh week', tone: 'neutral' };
  if (keptPercent.value >= 80) return { label: 'Strong week', tone: 'high' };
  if (keptPercent.value >= 40) return { label: 'Steady rhythm', tone: 'mid' };
  if (keptPercent.value > 0) return { label: 'In motion', tone: 'low' };
  return { label: 'Ready to begin', tone: 'neutral' };
});

const summaryCaption = computed(() => {
  if (totalSlots.value <= 0) return props.completedSlots ? `${props.completedSlots} check-ins recorded.` : 'No scheduled habits tracked yet this week.';
  return `${props.scheduledCompletedSlots} of ${totalSlots.value} scheduled check-ins kept so far.`;
});

const streakLabel = computed(() => `${props.streakDays} ${props.streakDays === 1 ? 'day' : 'days'}`);

const checklistItems = computed(() => (Array.isArray(props.weeklyReview?.checks) ? props.weeklyReview.checks : []));

const checkedCount = computed(() => checklistItems.value.filter((item) => Boolean(item?.done)).length);

const extraNotesCount = computed(() => [
  props.weeklyReview?.reflections?.wins,
  props.weeklyReview?.reflections?.misses,
  props.weeklyReview?.reflections?.healthCheck,
].filter((value) => String(value || '').trim().length > 0).length);

const suggestedExperiment = computed(() => {
  if (String(props.weeklyReview?.reflections?.nextWeekFocus || '').trim()) return null;
  return (props.weekHabits || []).find((entry) => entry.missed > 0) || null;
});

const activeExperiment = computed(() => props.weeklyReview?.activeExperiment || null);
const experimentHistory = computed(() => (
  Array.isArray(props.weeklyReview?.experimentHistory) ? props.weeklyReview.experimentHistory : []
));

const weekComparison = computed(() => compareWeekCounts({
  completed_slots: props.completedSlots,
  scheduled_completed_slots: props.scheduledCompletedSlots,
  open_slots: props.openSlots,
  missed_slots: props.missedSlots,
  unknown_schedule_days: props.unknownScheduleDays,
}, props.lastWeek));

const comparisonHeadline = computed(() => {
  const cmp = weekComparison.value;
  if (!cmp) return '';
  const windowLabel = cmp.elapsedDays === 1 ? 'day 1' : `first ${cmp.elapsedDays} days`;
  const sign = cmp.keptDelta > 0 ? '+' : '';
  const keptText = `${sign}${cmp.keptDelta} kept vs. last week (${cmp.currentKept} vs. ${cmp.previousKept}, ${windowLabel})`;
  if (!cmp.ratesComparable || cmp.elapsedDays < 2 || cmp.currentKept === 0) {
    return keptText;
  }
  const rSign = cmp.rateDelta > 0 ? '+' : '';
  return `${keptText} · ${cmp.currentRate}% vs. ${cmp.previousRate}% (${rSign}${cmp.rateDelta}%)`;
});

const keepDoingHabit = computed(() => pickKeepDoingHabit(props.weekHabits));

const habitLastWeekLabel = (habitId) => {
  const prev = props.habitComparisons?.[habitId];
  if (!prev) return '';
  if (!prev.scheduleKnown) return `Last week: ${prev.kept} kept`;
  return `Last week: ${prev.kept}/${prev.scheduled}`;
};

const activeHabits = computed(() => (Array.isArray(props.habits) ? props.habits : []).filter((h) => h && h.id && h.archived !== true));
const experimentHabitId = ref('');
const experimentPreset = ref('shift_time');
const expStartTime = ref('09:00');
const expWeeklyTarget = ref(3);
const expTargetValue = ref(1);
const expFloorLabel = ref('2-minute version');
const expFloorPoints = ref(1);
const expSubMode = ref('trim'); // 'trim' | 'floor'
const expRaiseTarget = ref(2);
const expRaiseNote = ref('');
const showRevertConfirm = ref(false);
const quietCoreIds = ref([]);
const quietIncludeToday = ref(false);
const newCommitmentText = ref('');
const newCommitmentBucket = ref('tweak');

const selectedExperimentHabit = computed(() => (
  activeHabits.value.find((h) => String(h.id) === String(experimentHabitId.value)) || null
));

const selectedHabitIsQuant = computed(() => {
  const h = selectedExperimentHabit.value;
  if (!h) return false;
  const mode = String(h.trackingMode || 'binary').toLowerCase();
  return (mode === 'count' || mode === 'duration') && Number(h.targetValue) > 0;
});

const syncPresetDefaults = (habit) => {
  if (!habit) return;
  expStartTime.value = defaultStartTimeForExperiment(habit);
  expWeeklyTarget.value = defaultWeeklyTargetForExperiment(habit);
  const mode = String(habit.trackingMode || 'binary').toLowerCase();
  const isQuant = (mode === 'count' || mode === 'duration') && Number(habit.targetValue) > 0;
  expSubMode.value = isQuant ? 'trim' : 'floor';
  expTargetValue.value = isQuant ? defaultTrimTargetForExperiment(habit) : 1;
  expRaiseTarget.value = isQuant ? defaultRaiseTargetForExperiment(habit) : 2;
  expRaiseNote.value = habit.floorLabel || '';
  expFloorLabel.value = habit.floorLabel || '2-minute version';
  const maxPts = Math.max(1, Math.round(Number(habit.points) || 1));
  expFloorPoints.value = habit.floorPoints ? Math.min(maxPts, Number(habit.floorPoints)) : (maxPts <= 1 ? 1 : Math.max(1, Math.ceil(maxPts / 2)));
};

watch(
  [activeHabits, () => props.weekHabits],
  ([list, stats]) => {
    if (list.some((h) => String(h.id) === String(experimentHabitId.value))) return;
    const missedId = (stats || []).find((entry) => entry.missed > 0 && list.some((h) => String(h.id) === String(entry.id)))?.id;
    const fallbackId = missedId || list[0]?.id || '';
    experimentHabitId.value = String(fallbackId);
    syncPresetDefaults(list.find((h) => String(h.id) === String(fallbackId)));
  },
  { immediate: true },
);

watch(selectedExperimentHabit, (habit) => {
  if (habit) syncPresetDefaults(habit);
});

watch(activeExperiment, () => {
  showRevertConfirm.value = false;
});

const presetOptions = [
  { value: 'shift_time', label: 'Shift start time' },
  { value: 'weekly_frequency', label: 'Lower weekly frequency' },
  { value: 'trim_or_floor', label: 'Trim target / floor' },
  { value: 'raise_slightly', label: 'Raise slightly' },
  { value: 'pause_week', label: 'Pause 1 week' },
];

const experimentPreview = computed(() => {
  const habit = selectedExperimentHabit.value;
  if (!habit) return null;
  const stats = (props.weekHabits || []).find((entry) => String(entry.id) === String(habit.id));
  const baseline = stats
    ? { kept: Number(stats.kept) || 0, scheduled: Number(stats.scheduled) || 0, missed: Number(stats.missed) || 0, scheduleKnown: true }
    : { kept: 0, scheduled: 0, missed: 0, scheduleKnown: props.unknownScheduleDays === 0 };
  return buildExperimentDraft({
    habit,
    preset: experimentPreset.value,
    today: props.todayDate,
    weekStartDay: props.weekStartDay,
    params: {
      startTime: expStartTime.value,
      weeklyTarget: expWeeklyTarget.value,
      mode: expSubMode.value,
      targetValue: experimentPreset.value === 'raise_slightly' ? expRaiseTarget.value : expTargetValue.value,
      floorLabel: experimentPreset.value === 'raise_slightly' ? expRaiseNote.value : expFloorLabel.value,
      floorPoints: expFloorPoints.value,
    },
    baseline,
  });
});

const quietWeekState = computed(() => props.weeklyReview?.quietWeek || null);
const quietWeekActive = computed(() => isQuietWeekActive(quietWeekState.value, props.todayDate));
const quietCoreLabels = computed(() => {
  const ids = new Set(quietWeekState.value?.coreHabitIds || []);
  return activeHabits.value.filter((h) => ids.has(String(h.id))).map((h) => h.name);
});

watch(
  activeHabits,
  (list) => {
    const valid = new Set(list.map((h) => String(h.id)));
    const kept = quietCoreIds.value.filter((id) => valid.has(id));
    if (kept.length !== quietCoreIds.value.length) {
      quietCoreIds.value = kept;
    } else if (!kept.length && quietWeekState.value?.coreHabitIds?.length) {
      quietCoreIds.value = quietWeekState.value.coreHabitIds.filter((id) => valid.has(id)).slice(0, MAX_QUIET_WEEK_CORE_HABITS);
    }
  },
  { immediate: true },
);

const toggleQuietCoreHabit = (habitId) => {
  const id = String(habitId);
  if (quietCoreIds.value.includes(id)) {
    quietCoreIds.value = quietCoreIds.value.filter((entry) => entry !== id);
    return;
  }
  if (quietCoreIds.value.length >= MAX_QUIET_WEEK_CORE_HABITS) return;
  quietCoreIds.value = [...quietCoreIds.value, id];
};

const submitQuietWeek = () => {
  if (props.quietWeekSaving || !activeHabits.value.length) return;
  emit('apply-quiet-week', {
    coreHabitIds: [...quietCoreIds.value],
    includeToday: quietIncludeToday.value,
  });
};

const currentSeasonModel = computed({
  get: () => String(props.weeklyReview?.currentSeason || ''),
  set: (value) => {
    if (props.weeklyReview) props.weeklyReview.currentSeason = String(value || '').slice(0, 80);
  },
});

const lastTweakOutcome = computed(() => String(props.weeklyReview?.lastTweakOutcome || ''));
const setLastTweakOutcome = (value) => {
  if (!props.weeklyReview || props.saveDisabled) return;
  props.weeklyReview.lastTweakOutcome = lastTweakOutcome.value === value ? '' : value;
};

const weeklyCommitments = computed(() => (
  Array.isArray(props.weeklyReview?.weeklyCommitments) ? props.weeklyReview.weeklyCommitments : []
));

const addWeeklyCommitment = () => {
  const text = newCommitmentText.value.trim().slice(0, 120);
  if (!text || !props.weeklyReview || props.saveDisabled || weeklyCommitments.value.length >= MAX_WEEKLY_COMMITMENTS) return;
  const historyPool = [...weeklyCommitments.value, ...experimentHistory.value];
  const repeatCount = countRepeatedCommitment(text, historyPool);
  const next = [
    ...weeklyCommitments.value,
    {
      id: `wc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text,
      bucket: newCommitmentBucket.value === 'friction' ? 'friction' : 'tweak',
      status: 'open',
      repeatCount,
    },
  ].slice(0, MAX_WEEKLY_COMMITMENTS);
  props.weeklyReview.weeklyCommitments = next;
  newCommitmentText.value = '';
};

const removeWeeklyCommitment = (id) => {
  if (!props.weeklyReview || props.saveDisabled) return;
  props.weeklyReview.weeklyCommitments = weeklyCommitments.value.filter((item) => item.id !== id);
};

const setCommitmentStatus = (item, status) => {
  if (!item || props.saveDisabled) return;
  item.status = status;
};

const applyPlayfulTwist = async () => {
  if (!props.weeklyReview?.reflections || props.saveDisabled) return;
  const habitName = selectedExperimentHabit.value?.name || 'one habit';
  props.weeklyReview.reflections.nextWeekFocus = `Try a smaller, lighter version of "${habitName}" just once this week.`;
  await nextTick();
  nextWeekField.value?.focus();
};

const driftTip = computed(() => detectDriftTip({
  habits: activeHabits.value,
  weekHabits: props.weekHabits,
  today: props.todayDate,
}));

const reentryHabits = computed(() => detectReentryHabits({
  habits: activeHabits.value,
  checkIns: props.checkIns,
  today: props.todayDate,
}));

const plateauNote = computed(() => {
  for (const habit of activeHabits.value) {
    const note = detectHabitStageNote(habit, props.checkIns, props.todayDate);
    if (note) return note;
  }
  return null;
});

const handleReentryChoice = async (entry, option) => {
  const habit = activeHabits.value.find((h) => String(h.id) === String(entry.id));
  if (!habit) return;
  if (option === 'archive') {
    emit('edit-habit', entry.id);
    return;
  }
  experimentHabitId.value = String(entry.id);
  if (option === 'move_time') {
    experimentPreset.value = 'shift_time';
  } else {
    experimentPreset.value = 'trim_or_floor';
    expSubMode.value = 'floor';
    expFloorLabel.value = '2-minute version';
  }
  syncPresetDefaults(habit);
  if (option === 'restart_small') {
    expSubMode.value = 'floor';
    expFloorLabel.value = '2-minute version';
  }
  await nextTick();
  experimentHabitSelect.value?.focus();
};

const isFirstWeekOfMonth = computed(() => {
  const match = String(props.todayDate || '').match(/^\d{4}-\d{2}-(\d{2})$/);
  return Boolean(match && Number(match[1]) <= 7);
});

const secularReflectionField = (key) => computed({
  get: () => String(props.weeklyReview?.reflections?.[key] || ''),
  set: (value) => {
    if (!props.weeklyReview) return;
    if (!props.weeklyReview.reflections || typeof props.weeklyReview.reflections !== 'object') {
      props.weeklyReview.reflections = {};
    }
    props.weeklyReview.reflections[key] = String(value || '');
  },
});

const proudMomentNote = secularReflectionField('proudMoment');
const whatHelpedNote = secularReflectionField('whatHelped');
const energyBalanceNote = secularReflectionField('energyBalance');
const weekendOpenBlockNote = secularReflectionField('weekendOpenBlock');
const monthlyAlignmentNote = secularReflectionField('monthlyAlignment');
const monthlyBalanceNote = secularReflectionField('monthlyBalance');

const tweakOutcomeOptions = [
  { value: 'kept', label: 'Kept' },
  { value: 'partial', label: 'Partially kept' },
  { value: 'busy', label: 'Busy week' },
];

const activeExperimentCurrentStats = computed(() => {
  const exp = activeExperiment.value;
  if (!exp) return null;
  return (props.weekHabits || []).find((entry) => String(entry.id) === String(exp.habitId)) || null;
});

const activeExperimentHabit = computed(() => {
  const exp = activeExperiment.value;
  if (!exp) return null;
  return (Array.isArray(props.habits) ? props.habits : []).find((h) => String(h?.id) === String(exp.habitId)) || null;
});

const revertConflict = computed(() => {
  const exp = activeExperiment.value;
  if (!exp) return { missingHabit: false, fields: [] };
  return detectRevertConflicts(activeExperimentHabit.value, exp);
});

const submitApplyExperiment = () => {
  if (!experimentPreview.value || props.experimentSaving) return;
  emit('apply-experiment', experimentPreview.value);
};

const requestRevertExperiment = () => {
  if (!activeExperiment.value || props.experimentSaving) return;
  if (!revertConflict.value.missingHabit && revertConflict.value.fields.length > 0 && !showRevertConfirm.value) {
    showRevertConfirm.value = true;
    return;
  }
  showRevertConfirm.value = false;
  emit('revert-experiment', { force: true });
};

const outcomeLabel = (outcome) => {
  if (outcome === 'kept') return 'Kept';
  if (outcome === 'reverted') return 'Reverted';
  return 'Habit deleted';
};

const applySuggestedDraft = async () => {
  if (!suggestedExperiment.value || props.saveDisabled || !props.weeklyReview?.reflections) return;
  props.weeklyReview.reflections.nextWeekFocus = `Make "${suggestedExperiment.value.name}" easier next week.`;
  await nextTick();
  nextWeekField.value?.focus();
};

const normalizedDays = computed(() => (Array.isArray(props.weekDays) ? props.weekDays : []));

const assistantWeekKey = computed(() => {
  const firstDay = normalizedDays.value[0]?.date;
  if (firstDay) return String(firstDay);
  const title = String(props.title || '').trim();
  if (title) return title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return String(props.todayDate || 'current');
});

const readDismissedWeek = (weekKey) => {
  if (!weekKey || typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(`${ASSISTANT_DISMISS_PREFIX}${weekKey}`) === '1';
  } catch {
    return false;
  }
};

const assistantDismissed = computed(() => {
  const key = assistantWeekKey.value;
  if (Object.prototype.hasOwnProperty.call(dismissedWeekMap.value, key)) {
    return Boolean(dismissedWeekMap.value[key]);
  }
  return readDismissedWeek(key);
});

const dismissAssistantForWeek = () => {
  const key = assistantWeekKey.value;
  dismissedWeekMap.value = { ...dismissedWeekMap.value, [key]: true };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(`${ASSISTANT_DISMISS_PREFIX}${key}`, '1');
    } catch {
      // Ignore storage quota or private-mode errors.
    }
  }
};

const reviewInsight = computed(() => buildPrivateReviewInsight({
  completedSlots: props.completedSlots,
  scheduledCompletedSlots: props.scheduledCompletedSlots,
  openSlots: props.openSlots,
  missedSlots: props.missedSlots,
  unknownScheduleDays: props.unknownScheduleDays,
  weekHabits: props.weekHabits,
  lastWeek: props.lastWeek,
  habitComparisons: props.habitComparisons,
  habits: activeHabits.value,
}));

const showAssistantCard = computed(() => (
  activeHabits.value.length > 0
  && !activeExperiment.value
  && !assistantDismissed.value
  && (reviewInsight.value.kind === 'suggest' || reviewInsight.value.kind === 'steady')
));

const applyAssistantSuggestion = async () => {
  const rec = reviewInsight.value?.recommendation;
  if (!rec) return;
  const habit = activeHabits.value.find((h) => String(h.id) === String(rec.habitId));
  if (!habit) return;
  experimentHabitId.value = String(rec.habitId);
  experimentPreset.value = rec.preset;
  syncPresetDefaults(habit);
  await nextTick();
  experimentHabitSelect.value?.focus();
};

const selectedDay = computed(() => (
  normalizedDays.value.find((day) => day.date === selectedDayKey.value && !day.isFuture) || null
));

const toggleDaySelection = (day) => {
  if (!day || day.isFuture) return;
  selectedDayKey.value = selectedDayKey.value === day.date ? '' : day.date;
};

const dayFillPercent = (day) => {
  if (!day || day.isFuture || !day.scheduled) return 0;
  return Math.round((day.scheduledCompleted / day.scheduled) * 100);
};

const dayIntensityTone = (day) => {
  if (!day || day.isFuture) return 'future';
  if (!day.scheduled || !day.scheduledCompleted) return 'none';
  const ratio = day.scheduledCompleted / day.scheduled;
  if (ratio >= 0.8) return 'high';
  if (ratio >= 0.4) return 'mid';
  return 'low';
};

const dayAriaLabel = (day) => {
  if (!day) return '';
  if (day.isFuture) return `${day.label} ${day.day}: upcoming`;
  if (!day.scheduleKnown) return `${day.label} ${day.day}: ${day.completed} kept, schedule history unavailable`;
  if (!day.scheduled) return `${day.label} ${day.day}: ${day.completed} kept`;
  const extra = day.completed - day.scheduledCompleted;
  const kept = `${day.label} ${day.day}: ${day.scheduledCompleted} of ${day.scheduled} kept${extra > 0 ? `, ${extra} additional` : ''}`;
  const open = day.scheduled - day.scheduledCompleted;
  return day.isToday && open > 0 ? `${kept}, ${open} open` : kept;
};

const statusText = computed(() => {
  if (props.saveError && props.saveMessage) return props.saveMessage;
  if (props.saveDisabled) return props.saveMessage || 'Saving review…';
  if (props.hasUnsavedChanges) return 'Unsaved changes';
  if (props.saveMessage) return props.saveMessage;
  return 'Stays private to your account';
});

const saveButtonLabel = computed(() => {
  if (props.saveDisabled) return 'Saving…';
  return 'Save review';
});

const reviewSummaryText = () => {
  if (props.shareText && props.shareText.trim()) return props.shareText.trim();
  return `${reviewTitle.value}\nCompleted: ${props.completedSlots}\nOpen today: ${props.openSlots}\nMissed: ${props.missedSlots}\nStreak: ${props.streakDays} days`;
};

const shareDebriefToWhatsApp = () => {
  const text = reviewSummaryText();
  const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
  if (typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
  emit('toast', 'Opening WhatsApp with your week summary...');
};

const copyWhatsAppDebrief = async () => {
  const text = reviewSummaryText();
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    } else if (typeof document !== 'undefined') {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    copiedDebrief.value = true;
    setTimeout(() => { copiedDebrief.value = false; }, 2500);
    emit('toast', 'Week summary copied.');
  } catch (err) {
    emit('toast', 'Failed to copy to clipboard.');
  }
};
</script>

<template>
  <div class="week-review">
    <section class="week-card week-season" aria-label="Current season and Step 1">
      <label class="week-season__field" for="week-current-season">
        <span class="week-season__label">Current season <span class="week-review__muted">(optional)</span></span>
        <input
          id="week-current-season"
          v-model="currentSeasonModel"
          type="text"
          maxlength="80"
          placeholder="e.g. Steady recovery, launching a project, slow winter"
          :readonly="saveDisabled"
        />
      </label>

      <div class="week-step-one">
        <div class="week-step-head">
          <span class="week-step-tag">Step 1</span>
          <h2 id="week-step-1-title">Check last week’s tweak</h2>
        </div>
        <div class="week-outcome-row" role="group" aria-label="How last week's tweak went">
          <button
            v-for="opt in tweakOutcomeOptions"
            :key="opt.value"
            type="button"
            class="week-exp-preset"
            :class="{ 'is-selected': lastTweakOutcome === opt.value }"
            :aria-pressed="lastTweakOutcome === opt.value"
            :disabled="saveDisabled"
            @click="setLastTweakOutcome(opt.value)"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>

      <details class="week-checklist-disclosure week-quiet-disclosure" :open="quietWeekActive">
        <summary class="week-checklist-disclosure__trigger">
          <span class="week-checklist-disclosure__title">Quiet week / Bare minimum</span>
          <span class="week-checklist-disclosure__meta">
            <span class="week-checklist-disclosure__count" :class="{ 'is-complete': quietWeekActive }">
              {{ quietWeekActive ? `Active until ${quietWeekState.endOn}` : 'Optional pause' }}
            </span>
            <ChevronDown :size="18" class="week-checklist-disclosure__chevron" aria-hidden="true" />
          </span>
        </summary>
        <div class="week-quiet-body">
          <p class="week-review__muted">
            Pause non-core habits for 7 days and protect just 1–3 essentials. Taking a lighter week protects consistency — past check-ins and points stay untouched.
          </p>
          <template v-if="quietWeekActive">
            <p class="week-quiet-status">
              <strong>Active through {{ quietWeekState.endOn }}</strong>
              <span v-if="quietCoreLabels.length"> · Core: {{ quietCoreLabels.join(', ') }}</span>
            </p>
            <button
              type="button"
              class="week-review__button"
              :disabled="quietWeekSaving"
              @click="emit('restore-quiet-week')"
            >
              <RotateCcw :size="15" aria-hidden="true" />
              <span>{{ quietWeekSaving ? 'Restoring…' : 'End quiet week early' }}</span>
            </button>
          </template>
          <template v-else-if="activeHabits.length">
            <p class="week-quiet-label">Keep up to 3 core habits active:</p>
            <div class="week-quiet-chips" role="group" aria-label="Core habits to keep during quiet week">
              <button
                v-for="habit in activeHabits"
                :key="`qw-${habit.id}`"
                type="button"
                class="week-exp-preset"
                :class="{ 'is-selected': quietCoreIds.includes(String(habit.id)) }"
                :aria-pressed="quietCoreIds.includes(String(habit.id))"
                :disabled="quietWeekSaving || (!quietCoreIds.includes(String(habit.id)) && quietCoreIds.length >= 3)"
                @click="toggleQuietCoreHabit(habit.id)"
              >
                {{ habit.name }}
              </button>
            </div>
            <label class="week-quiet-today">
              <input v-model="quietIncludeToday" type="checkbox" :disabled="quietWeekSaving" />
              <span>Include today (off by default so today stays open)</span>
            </label>
            <div>
              <button
                type="button"
                class="week-review__button week-review__button--primary"
                :disabled="quietWeekSaving"
                @click="submitQuietWeek"
              >
                {{ quietWeekSaving ? 'Applying…' : 'Start quiet week (7 days)' }}
              </button>
            </div>
          </template>
          <p v-else class="week-review__muted">Add a habit first to use Quiet week.</p>
        </div>
      </details>
    </section>

    <section class="week-summary" :class="`week-summary--${weekStatus.tone}`" aria-labelledby="week-summary-title">
      <div class="week-summary__head">
        <div class="week-summary__title-group">
          <span class="week-step-tag">Step 2 · Glance at your week</span>
          <h2 id="week-summary-title">{{ reviewTitle }}</h2>
          <p class="week-summary__caption">{{ summaryCaption }}</p>
        </div>
        <span class="week-summary__badge" :class="`week-summary__badge--${weekStatus.tone}`">
          <Award :size="14" aria-hidden="true" />
          <span>{{ weekStatus.label }}</span>
        </span>
      </div>

      <template v-if="totalSlots > 0 || completedSlots > 0">
        <progress
          v-if="totalSlots > 0"
          class="week-summary__bar"
          :value="keptPercent"
          max="100"
          :aria-label="`${scheduledCompletedSlots} kept, ${openSlots} open today, ${missedSlots} missed out of ${totalSlots} scheduled habits`"
        />

        <dl class="week-summary__metrics">
          <div class="week-summary__metric week-summary__metric--kept">
            <dt>Kept</dt>
            <dd class="mono-num">{{ completedSlots }}</dd>
          </div>
          <div class="week-summary__metric week-summary__metric--open">
            <dt>Open today</dt>
            <dd class="mono-num">{{ openSlots }}</dd>
          </div>
          <div class="week-summary__metric week-summary__metric--missed">
            <dt>Missed</dt>
            <dd class="mono-num">{{ missedSlots }}</dd>
          </div>
          <div
            class="week-summary__metric week-summary__metric--streak"
            :class="{ 'is-hot': streakDays >= 7 }"
          >
            <dt>Streak</dt>
            <dd class="mono-num">
              <Flame v-if="streakDays > 0" :size="17" class="week-summary__streak-icon" aria-hidden="true" />
              <span>{{ streakLabel }}</span>
            </dd>
          </div>
        </dl>
        <p class="week-summary__hint">Streak counts consecutive days with at least one kept habit.</p>
      </template>
      <p v-if="weekComparison" class="week-delta" :class="{ 'is-up': weekComparison.keptDelta > 0, 'is-down': weekComparison.keptDelta < 0 }" aria-live="polite">
        <span class="week-delta__main">{{ comparisonHeadline }}</span>
        <span v-if="weekComparison.elapsedDays < 7" class="week-delta__sub mono-num">
          Last week full: {{ weekComparison.fullWeekKept }} kept
        </span>
        <span v-if="weekComparison.unknownScheduleDays > 0" class="week-delta__sub">
          Rate % hidden while schedule history is incomplete.
        </span>
      </p>

      <div v-if="keepDoingHabit" class="week-keep-doing" role="status" aria-label="Keep doing highlight">
        <span class="week-keep-doing__icon" aria-hidden="true"><Sparkles :size="15" /></span>
        <p class="week-keep-doing__copy">
          <strong>Keep doing:</strong> {{ keepDoingHabit.name }}
          <span class="mono-num">
            ({{ keepDoingHabit.kept }}/{{ keepDoingHabit.scheduled }} {{ keepDoingHabit.isWeeklyQuota ? 'this week' : 'kept' }})
          </span>
        </p>
      </div>

      <FocusGoalCard
        v-if="focusGoal"
        :goal="focusGoal"
        :readings="focusReadings"
        :habits="habits"
        :today-date="todayDate"
        :linked-consistency-pct="linkedConsistencyPct"
        :readonly="true"
      />

      <p v-if="plateauNote" class="week-stage-note" role="status">
        <strong>{{ plateauNote.habitName }}:</strong> {{ plateauNote.message }}
      </p>

      <div v-if="driftTip" class="week-stage-note week-stage-note--drift" role="status">
        <p>{{ driftTip.message }}</p>
      </div>

      <div v-if="reentryHabits.length" class="week-reentry" role="region" aria-label="Quiet habits ready for a gentle restart">
        <p class="week-reentry__title">Quiet for 14+ days — restart gently when ready:</p>
        <div v-for="entry in reentryHabits" :key="`re-${entry.id}`" class="week-reentry__row">
          <span class="week-reentry__name">
            <strong>{{ entry.name }}</strong>
            <span class="week-review__muted mono-num"> · {{ entry.quietDays }}d quiet</span>
          </span>
          <div class="week-reentry__actions">
            <button type="button" class="week-habit-row__btn" @click="handleReentryChoice(entry, 'restart_small')">
              Restart small (2-min)
            </button>
            <button type="button" class="week-habit-row__btn" @click="handleReentryChoice(entry, 'move_time')">
              Move time
            </button>
            <button type="button" class="week-habit-row__btn" @click="handleReentryChoice(entry, 'archive')">
              Archive cleanly
            </button>
          </div>
        </div>
      </div>

      <p v-if="unknownScheduleDays > 0" class="week-summary__hint">
        Earlier check-ins are included. Misses only count on days with a saved schedule.
      </p>

      <ul
        v-if="normalizedDays.length"
        class="week-summary__days"
        aria-label="Daily check-in breakdown for this week"
      >
        <li v-for="day in normalizedDays" :key="day.date" class="week-summary__day-item">
          <button
            type="button"
            class="week-summary__day"
            :class="[
              `week-summary__day--${dayIntensityTone(day)}`,
              {
                'week-summary__day--today': day.isToday,
                'week-summary__day--future': day.isFuture,
                'week-summary__day--kept': !day.isFuture && day.completed > 0,
              },
            ]"
            :disabled="day.isFuture"
            :aria-pressed="selectedDayKey === day.date"
            :aria-label="dayAriaLabel(day)"
            @click="toggleDaySelection(day)"
          >
            <span class="week-summary__day-name">{{ day.label }}</span>
            <span class="week-summary__day-date mono-num">{{ day.day }}</span>
            <progress
              class="week-summary__day-meter"
              :value="dayFillPercent(day)"
              max="100"
              aria-hidden="true"
            />
            <span class="week-summary__day-ratio mono-num">
              {{ day.isFuture ? '—' : day.scheduled && day.completed === day.scheduledCompleted ? `${day.scheduledCompleted}/${day.scheduled}` : `${day.completed} kept` }}
            </span>
          </button>
        </li>
      </ul>
      <p v-if="selectedDay" class="week-summary__day-callout" aria-live="polite">
        {{ dayAriaLabel(selectedDay) }}
      </p>

      <div v-if="weeklyGoals.length" class="week-weekly-goals" role="group" aria-label="Weekly goals">
        <span
          v-for="goal in weeklyGoals"
          :key="`wg-${goal.id}`"
          class="week-weekly-goal-pill"
          :class="{ 'is-met': goal.met }"
        >
          <span>{{ goal.name }}</span>
          <span class="mono-num">{{ goal.kept }}/{{ goal.effective_target }}</span>
          <span>{{ goal.met ? 'met' : goal.missed > 0 ? `${goal.missed} missed` : `${goal.remaining} left` }}</span>
        </span>
      </div>

      <details v-if="weekHabits.length" class="week-checklist-disclosure week-habits-disclosure">
        <summary class="week-checklist-disclosure__trigger">
          <span class="week-checklist-disclosure__title">Week by habit</span>
          <span class="week-checklist-disclosure__meta">
            <span class="week-checklist-disclosure__count mono-num">{{ weekHabits.length }} active</span>
            <ChevronDown :size="18" class="week-checklist-disclosure__chevron" aria-hidden="true" />
          </span>
        </summary>
        <ul class="week-habit-list">
          <li v-for="entry in weekHabits" :key="entry.id" class="week-habit-row">
            <div class="week-habit-row__meta">
              <span class="week-habit-row__name">{{ entry.name }}</span>
              <span class="week-habit-row__count mono-num">
                {{ entry.kept }}/{{ entry.scheduled }} {{ entry.isWeeklyQuota ? 'this week' : 'kept' }}<span v-if="entry.missed"> · {{ entry.missed }} missed</span><span v-if="entry.openToday"> · {{ entry.openToday }} open{{ entry.isWeeklyQuota ? '' : ' today' }}</span>
              </span>
              <span v-if="habitLastWeekLabel(entry.id)" class="week-habit-row__delta mono-num">
                {{ habitLastWeekLabel(entry.id) }}
              </span>
            </div>
            <button
              type="button"
              class="week-habit-row__btn"
              :aria-label="`Adjust ${entry.name}`"
              :disabled="saveDisabled"
              @click="emit('edit-habit', entry.id)"
            >
              Adjust
            </button>
          </li>
        </ul>
      </details>
    </section>

    <section class="week-card week-exp-card" aria-labelledby="week-exp-title">
      <div class="week-card__head">
        <span class="week-step-tag">Step 3 · Pick 1–2 tweaks</span>
        <div class="week-exp-card__heading">
          <FlaskConical :size="17" aria-hidden="true" />
          <h2 id="week-exp-title">Weekly experiment</h2>
        </div>
        <p class="week-review__muted">Test one reversible change at a time. Past check-in points stay untouched.</p>
      </div>

      <div v-if="activeExperiment" class="week-exp-active">
        <div class="week-exp-active__head">
          <span class="week-exp-active__badge">Active</span>
          <strong class="week-exp-active__habit">{{ activeExperiment.habitName }}</strong>
        </div>
        <p class="week-exp-active__summary">{{ activeExperiment.summary }}</p>
        <p class="week-exp-active__dates mono-num">
          Started {{ activeExperiment.startedOn }} · Baseline: {{ activeExperiment.baseline?.kept || 0 }}/{{ activeExperiment.baseline?.scheduled || 0 }} kept
          <template v-if="activeExperimentCurrentStats">
            · Now: {{ activeExperimentCurrentStats.kept }}/{{ activeExperimentCurrentStats.scheduled }}
          </template>
          <template v-else-if="revertConflict.missingHabit">
            · Habit removed from your list
          </template>
        </p>

        <p v-if="showRevertConfirm" class="week-exp-warning" role="alert">
          You edited {{ revertConflict.fields.join(', ') }} after starting this experiment. Revert will restore the prior value for those fields only.
        </p>

        <div class="week-exp-active__actions">
          <button
            type="button"
            class="week-review__button week-review__button--primary"
            :disabled="experimentSaving"
            @click="emit('keep-experiment')"
          >
            Keep change
          </button>
          <button
            type="button"
            class="week-review__button"
            :disabled="experimentSaving"
            @click="requestRevertExperiment"
          >
            <RotateCcw :size="15" aria-hidden="true" />
            <span>{{ showRevertConfirm ? 'Confirm revert' : (revertConflict.missingHabit ? 'Close experiment' : 'Revert') }}</span>
          </button>
          <button
            v-if="showRevertConfirm"
            type="button"
            class="week-habit-row__btn"
            :disabled="experimentSaving"
            @click="showRevertConfirm = false"
          >
            Cancel
          </button>
        </div>
      </div>

      <div v-else-if="activeHabits.length" class="week-exp-builder">
        <aside
          v-if="showAssistantCard"
          class="week-assistant"
          :class="`week-assistant--${reviewInsight.kind}`"
          aria-labelledby="week-assistant-title"
        >
          <div class="week-assistant__head">
            <span class="week-assistant__badge">
              <Sparkles :size="13" aria-hidden="true" />
              <span id="week-assistant-title">Private review assistant</span>
            </span>
          </div>
          <p class="week-assistant__headline">{{ reviewInsight.headline }}</p>
          <p class="week-assistant__summary">{{ reviewInsight.summary }}</p>
          <p v-if="reviewInsight.recommendation?.reason" class="week-assistant__reason">
            {{ reviewInsight.recommendation.reason }}
            <span class="week-assistant__preset">Suggested change: {{ reviewInsight.recommendation.presetLabel }}.</span>
          </p>
          <p class="week-assistant__privacy">
            Based on check-in totals only. Your private notes are never read.
          </p>
          <div class="week-assistant__actions">
            <button
              v-if="reviewInsight.kind === 'suggest' && reviewInsight.recommendation"
              type="button"
              class="week-review__button week-review__button--primary"
              :disabled="experimentSaving"
              @click="applyAssistantSuggestion"
            >
              Use suggestion
            </button>
            <button
              type="button"
              class="week-habit-row__btn"
              @click="dismissAssistantForWeek"
            >
              Dismiss for this week
            </button>
          </div>
        </aside>

        <div v-if="suggestedExperiment && !saveDisabled" class="week-experiment">
          <p class="week-experiment__copy">
            Consider making <strong>{{ suggestedExperiment.name }}</strong> easier ({{ suggestedExperiment.missed }} missed this week).
          </p>
          <div class="week-experiment__actions">
            <button type="button" class="week-habit-row__btn" @click="applySuggestedDraft">
              Use as draft
            </button>
            <button type="button" class="week-habit-row__btn" @click="emit('edit-habit', suggestedExperiment.id)">
              Adjust habit
            </button>
          </div>
        </div>

        <div class="week-exp-controls">
          <label class="week-exp-field" for="week-exp-habit">
            <span>Habit</span>
            <select id="week-exp-habit" ref="experimentHabitSelect" v-model="experimentHabitId" :disabled="experimentSaving">
              <option v-for="habit in activeHabits" :key="habit.id" :value="String(habit.id)">
                {{ habit.name }}
              </option>
            </select>
          </label>

          <fieldset class="week-exp-presets" :disabled="experimentSaving">
            <legend>One change to try</legend>
            <button
              v-for="opt in presetOptions"
              :key="opt.value"
              type="button"
              class="week-exp-preset"
              :class="{ 'is-selected': experimentPreset === opt.value }"
              :aria-pressed="experimentPreset === opt.value"
              @click="experimentPreset = opt.value"
            >
              {{ opt.label }}
            </button>
          </fieldset>

          <div v-if="experimentPreset === 'shift_time'" class="week-exp-param">
            <label for="week-exp-time">New start time</label>
            <input id="week-exp-time" v-model="expStartTime" type="time" :disabled="experimentSaving" />
          </div>
          <div v-else-if="experimentPreset === 'weekly_frequency'" class="week-exp-param">
            <label for="week-exp-freq">Times per week (1–6)</label>
            <input id="week-exp-freq" v-model.number="expWeeklyTarget" type="number" min="1" max="6" :disabled="experimentSaving" />
          </div>
          <div v-else-if="experimentPreset === 'trim_or_floor'" class="week-exp-param week-exp-param--stack">
            <div v-if="selectedHabitIsQuant" class="week-exp-submodes" role="group" aria-label="Target or floor choice">
              <button type="button" class="week-exp-preset" :class="{ 'is-selected': expSubMode === 'trim' }" :aria-pressed="expSubMode === 'trim'" @click="expSubMode = 'trim'">Trim target</button>
              <button type="button" class="week-exp-preset" :class="{ 'is-selected': expSubMode === 'floor' }" :aria-pressed="expSubMode === 'floor'" @click="expSubMode = 'floor'">Add floor version</button>
            </div>
            <label v-if="selectedHabitIsQuant && expSubMode === 'trim'" for="week-exp-target">
              New target ({{ selectedExperimentHabit?.unit || (selectedExperimentHabit?.trackingMode === 'duration' ? 'min' : 'times') }})
              <input id="week-exp-target" v-model.number="expTargetValue" type="number" min="1" step="any" :disabled="experimentSaving" />
            </label>
            <template v-else>
              <label for="week-exp-floor-label">Smallest version</label>
              <input id="week-exp-floor-label" v-model="expFloorLabel" type="text" maxlength="80" placeholder="2-minute version" :disabled="experimentSaving" />
              <label for="week-exp-floor-pts">Floor points</label>
              <input id="week-exp-floor-pts" v-model.number="expFloorPoints" type="number" min="1" :max="Math.max(1, Number(selectedExperimentHabit?.points) || 1)" :disabled="experimentSaving" />
            </template>
          </div>
          <div v-else-if="experimentPreset === 'raise_slightly'" class="week-exp-param week-exp-param--stack">
            <label v-if="selectedHabitIsQuant" for="week-exp-raise-target">
              Slightly higher target ({{ selectedExperimentHabit?.unit || (selectedExperimentHabit?.trackingMode === 'duration' ? 'min' : 'times') }})
              <input id="week-exp-raise-target" v-model.number="expRaiseTarget" type="number" min="1" step="any" :disabled="experimentSaving" />
            </label>
            <label v-else for="week-exp-raise-note">
              One small extra detail (optional)
              <input id="week-exp-raise-note" v-model="expRaiseNote" type="text" maxlength="80" placeholder="e.g. pause 10 seconds before starting" :disabled="experimentSaving" />
            </label>
          </div>
          <p v-else class="week-exp-note">
            Skips the next 7 days starting tomorrow. Today stays open on your list, and Revert removes only those 7 skipped dates.
          </p>
        </div>

        <div v-if="experimentPreview" class="week-exp-preview">
          <p class="week-exp-preview__text">
            <strong>Preview:</strong> {{ experimentPreview.experiment.summary }}
          </p>
          <div class="week-exp-preview__btns">
            <button
              type="button"
              class="week-habit-row__btn"
              :disabled="saveDisabled"
              @click="applyPlayfulTwist"
            >
              Try a playful twist
            </button>
            <button
              type="button"
              class="week-review__button week-review__button--primary"
              :disabled="experimentSaving"
              @click="submitApplyExperiment"
            >
              {{ experimentSaving ? 'Applying…' : 'Apply experiment' }}
            </button>
          </div>
        </div>
      </div>

      <p v-else class="week-review__muted">Add a habit to start a weekly experiment.</p>

      <p
        v-if="experimentMessage"
        class="week-save-status"
        :class="experimentError ? 'week-save-status--error' : 'week-save-status--saved'"
        :role="experimentError ? 'alert' : 'status'"
        aria-live="polite"
      >
        {{ experimentMessage }}
      </p>

      <details v-if="experimentHistory.length" class="week-checklist-disclosure week-exp-history">
        <summary class="week-checklist-disclosure__trigger">
          <span class="week-checklist-disclosure__title">Past experiments</span>
          <span class="week-checklist-disclosure__meta">
            <span class="week-checklist-disclosure__count mono-num">{{ experimentHistory.length }}</span>
            <ChevronDown :size="18" class="week-checklist-disclosure__chevron" aria-hidden="true" />
          </span>
        </summary>
        <ul class="week-habit-list">
          <li v-for="item in experimentHistory" :key="item.id" class="week-habit-row">
            <div class="week-habit-row__meta">
              <span class="week-habit-row__name">{{ item.habitName }} — {{ item.summary }}</span>
              <span class="week-habit-row__count mono-num">{{ item.startedOn }} → {{ item.closedOn }}</span>
            </div>
            <span class="week-exp-outcome" :class="`is-${item.outcome}`">{{ outcomeLabel(item.outcome) }}</span>
          </li>
        </ul>
      </details>

      <div class="week-commitments" aria-labelledby="week-commitments-title">
        <div class="week-commitments__head">
          <h3 id="week-commitments-title">1–2 weekly actions</h3>
          <p class="week-review__muted">Keep it concrete — either a small habit tweak or removing one friction point.</p>
        </div>

        <ul v-if="weeklyCommitments.length" class="week-commitment-list">
          <li v-for="item in weeklyCommitments" :key="item.id" class="week-commitment-row">
            <div class="week-commitment-row__main">
              <span class="week-commitment-badge">{{ item.bucket === 'friction' ? 'Remove friction' : 'Habit tweak' }}</span>
              <span class="week-commitment-text">{{ item.text }}</span>
              <button
                type="button"
                class="week-habit-row__btn"
                :aria-label="`Remove action ${item.text}`"
                :disabled="saveDisabled"
                @click="removeWeeklyCommitment(item.id)"
              >
                Remove
              </button>
            </div>
            <p v-if="item.repeatCount >= 3" class="week-commitment-hint">
              This action has come up {{ item.repeatCount }} times — consider making it smaller or trying another angle.
            </p>
            <div class="week-commitment-statuses" role="group" :aria-label="`Status for ${item.text}`">
              <button
                v-for="st in ['open', 'kept', 'partial', 'missed']"
                :key="`${item.id}-${st}`"
                type="button"
                class="week-exp-preset week-exp-preset--compact"
                :class="{ 'is-selected': item.status === st }"
                :aria-pressed="item.status === st"
                :disabled="saveDisabled"
                @click="setCommitmentStatus(item, st)"
              >
                {{ st === 'open' ? 'Open' : st === 'kept' ? 'Kept' : st === 'partial' ? 'Partial' : 'Missed' }}
              </button>
            </div>
          </li>
        </ul>

        <form v-if="weeklyCommitments.length < 2" class="week-commitment-form" @submit.prevent="addWeeklyCommitment">
          <input
            v-model="newCommitmentText"
            type="text"
            maxlength="120"
            placeholder="e.g. Leave shoes by the door before dinner"
            aria-label="New weekly action"
            :disabled="saveDisabled"
          />
          <select v-model="newCommitmentBucket" aria-label="Action type" :disabled="saveDisabled">
            <option value="tweak">Habit tweak</option>
            <option value="friction">Remove friction</option>
          </select>
          <button type="submit" class="week-review__button" :disabled="saveDisabled || !newCommitmentText.trim()">
            Add action
          </button>
        </form>
      </div>
    </section>

    <section class="week-card" aria-labelledby="week-notes-title">
      <div class="week-card__head">
        <h2 id="week-notes-title">Private notes</h2>
        <p class="week-review__muted">Use what you noticed to plan next week.</p>
      </div>

      <div class="week-review__notes week-review__notes--primary">
        <label class="week-field week-field--next">
          <span class="week-field__label">
            <span class="week-field__icon" aria-hidden="true"><TrendingUp :size="14" /></span>
            <span>What will you try next week?</span>
          </span>
          <textarea
            ref="nextWeekField"
            v-model="weeklyReview.reflections.nextWeekFocus"
            rows="3"
            placeholder="One small adjustment to test on Monday..."
            :readonly="saveDisabled"
          ></textarea>
        </label>
      </div>

      <details class="week-checklist-disclosure week-notes-disclosure">
        <summary class="week-checklist-disclosure__trigger">
          <span class="week-checklist-disclosure__title">More reflection notes</span>
          <span class="week-checklist-disclosure__meta">
            <span
              class="week-checklist-disclosure__count mono-num"
              :class="{ 'is-complete': extraNotesCount === 3 }"
            >
              {{ extraNotesCount }}/3 noted
            </span>
            <ChevronDown :size="18" class="week-checklist-disclosure__chevron" aria-hidden="true" />
          </span>
        </summary>
        <div class="week-review__notes week-notes-disclosure__body">
          <label class="week-field week-field--wins">
            <span class="week-field__label">
              <span class="week-field__icon" aria-hidden="true"><Sparkles :size="14" /></span>
              <span>What went well?</span>
            </span>
            <textarea
              v-model="weeklyReview.reflections.wins"
              rows="3"
              placeholder="A win, streak, or routine that felt easy..."
              :readonly="saveDisabled"
            ></textarea>
          </label>
          <label class="week-field week-field--misses">
            <span class="week-field__label">
              <span class="week-field__icon" aria-hidden="true"><Compass :size="14" /></span>
              <span>What got in the way?</span>
            </span>
            <textarea
              v-model="weeklyReview.reflections.misses"
              rows="3"
              placeholder="Time, energy, or an unexpected schedule shift..."
              :readonly="saveDisabled"
            ></textarea>
          </label>
          <label class="week-field week-field--feel">
            <span class="week-field__label">
              <span class="week-field__icon" aria-hidden="true"><Heart :size="14" /></span>
              <span>How did the week feel?</span>
            </span>
            <textarea
              v-model="weeklyReview.reflections.healthCheck"
              rows="3"
              placeholder="Pace, sleep quality, stress, or focus..."
              :readonly="saveDisabled"
            ></textarea>
          </label>
          <label class="week-field">
            <span class="week-field__label"><span>One small win I want to remember</span></span>
            <textarea v-model="proudMomentNote" rows="2" placeholder="Optional private reflection..." :readonly="saveDisabled"></textarea>
          </label>
          <label class="week-field">
            <span class="week-field__label"><span>What made a habit easier this week?</span></span>
            <textarea v-model="whatHelpedNote" rows="2" placeholder="A cue, place, or smaller step that helped..." :readonly="saveDisabled"></textarea>
          </label>
          <label class="week-field">
            <span class="week-field__label"><span>What gave energy vs. drained it?</span></span>
            <textarea v-model="energyBalanceNote" rows="2" placeholder="Notice without judging..." :readonly="saveDisabled"></textarea>
          </label>
          <label class="week-field">
            <span class="week-field__label"><span>Optional unstructured hour this weekend</span></span>
            <input v-model="weekendOpenBlockNote" type="text" maxlength="120" placeholder="e.g. Saturday morning walk with no agenda" :readonly="saveDisabled" />
          </label>
        </div>
      </details>

      <details class="week-checklist-disclosure week-monthly-disclosure" :open="isFirstWeekOfMonth">
        <summary class="week-checklist-disclosure__trigger">
          <span class="week-checklist-disclosure__title">Monthly alignment &amp; balance check</span>
          <span class="week-checklist-disclosure__meta">
            <span class="week-checklist-disclosure__count">{{ isFirstWeekOfMonth ? 'First week' : 'Optional' }}</span>
            <ChevronDown :size="18" class="week-checklist-disclosure__chevron" aria-hidden="true" />
          </span>
        </summary>
        <div class="week-review__notes week-notes-disclosure__body">
          <label class="week-field">
            <span class="week-field__label"><span>Does this list still reflect what you chose?</span></span>
            <textarea v-model="monthlyAlignmentNote" rows="2" placeholder="Keep what fits, set down what doesn't..." :readonly="saveDisabled"></textarea>
          </label>
          <label class="week-field">
            <span class="week-field__label"><span>Is any habit taking energy from sleep, rest, or people you care about?</span></span>
            <textarea v-model="monthlyBalanceNote" rows="2" placeholder="Protect recovery and relationships first..." :readonly="saveDisabled"></textarea>
          </label>
        </div>
      </details>

      <details v-if="checklistItems.length" class="week-checklist-disclosure">
        <summary class="week-checklist-disclosure__trigger">
          <span class="week-checklist-disclosure__title">Reflection checklist</span>
          <span class="week-checklist-disclosure__meta">
            <span
              class="week-checklist-disclosure__count mono-num"
              :class="{ 'is-complete': checkedCount === checklistItems.length }"
            >
              {{ checkedCount }}/{{ checklistItems.length }} done
            </span>
            <ChevronDown :size="18" class="week-checklist-disclosure__chevron" aria-hidden="true" />
          </span>
        </summary>

        <ul class="week-checklist">
          <li v-for="(check, index) in checklistItems" :key="index" class="week-checklist__row">
            <label class="week-checklist__label">
              <span class="week-checklist__control">
                <input
                  v-model="check.done"
                  type="checkbox"
                  class="week-checklist__checkbox"
                  :disabled="saveDisabled"
                />
                <Check v-if="check.done" :size="13" class="week-checklist__tick" aria-hidden="true" />
              </span>
              <span class="week-checklist__text" :class="{ 'week-checklist__text--done': check.done }">
                {{ check.text }}
              </span>
            </label>
          </li>
        </ul>
      </details>

      <div class="week-card__footer">
        <p
          class="week-save-status"
          :class="{
            'week-save-status--error': saveError,
            'week-save-status--dirty': !saveError && hasUnsavedChanges,
            'week-save-status--saved': !saveError && !hasUnsavedChanges && Boolean(saveMessage),
          }"
          :role="saveError ? 'alert' : 'status'"
          aria-live="polite"
        >
          {{ statusText }}
        </p>
        <button
          type="button"
          class="week-review__button week-review__button--primary"
          :disabled="saveDisabled || !hasUnsavedChanges"
          @click="emit('save-review')"
        >
          {{ saveButtonLabel }}
        </button>
      </div>
    </section>

    <section class="week-card week-share" aria-labelledby="week-share-title">
      <div class="week-share__body">
        <div class="week-card__head">
          <h2 id="week-share-title">Share weekly summary</h2>
          <p class="week-review__muted">Send weekly counts only. Private notes stay off this summary.</p>
        </div>
        <pre class="week-share__preview">{{ reviewSummaryText() }}</pre>
      </div>
      <div class="week-share__actions">
        <button
          id="sunday-copy-whatsapp-btn"
          type="button"
          class="week-review__button"
          :class="{ 'week-review__button--copied': copiedDebrief }"
          @click="copyWhatsAppDebrief"
        >
          <Check v-if="copiedDebrief" :size="16" aria-hidden="true" />
          <Copy v-else :size="16" aria-hidden="true" />
          <span>{{ copiedDebrief ? 'Copied' : 'Copy summary' }}</span>
        </button>
        <button
          id="sunday-share-whatsapp-btn"
          type="button"
          class="week-review__button week-review__button--share"
          @click="shareDebriefToWhatsApp"
        >
          <MessageSquare :size="16" aria-hidden="true" />
          <span>Share to WhatsApp</span>
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.week-review {
  --wr-surface: var(--page-bg);
  --wr-card: color-mix(in srgb, var(--surface-card) 94%, var(--page-bg));
  --wr-summary-bg: color-mix(in srgb, var(--accent) 22%, var(--page-bg));
  --wr-summary-border: color-mix(in srgb, var(--semantic-success) 24%, var(--surface-border));
  --wr-ink: var(--text-primary);
  --wr-muted: var(--text-secondary);
  --wr-line: var(--surface-border);
  --wr-line-strong: color-mix(in srgb, var(--text-primary) 26%, var(--surface-border));
  --wr-track: color-mix(in srgb, var(--text-primary) 12%, var(--page-bg));
  --wr-kept: var(--semantic-success);
  --wr-accent: var(--accent);
  --wr-accent-hover: color-mix(in srgb, var(--accent) 82%, var(--surface-card));
  --wr-accent-border: color-mix(in srgb, var(--text-primary) 24%, var(--accent));
  --wr-hover: color-mix(in srgb, var(--accent) 16%, var(--surface-card));
  --wr-active: color-mix(in srgb, var(--accent) 28%, var(--surface-card));
  --wr-day-bg: color-mix(in srgb, var(--surface-card) 72%, transparent);
  --wr-day-today: color-mix(in srgb, var(--accent) 44%, var(--surface-card));
  --wr-day-kept: color-mix(in srgb, var(--accent) 18%, var(--surface-card));
  --wr-focus: var(--semantic-success);
  --wr-warn-bg: var(--brand-amber-subtle);
  --wr-warn-border: color-mix(in srgb, var(--text-primary) 16%, var(--brand-amber));
  --wr-danger: var(--danger);
  --wr-font-display: var(--font-display);
  --wr-font-base: var(--font-base);
  --wr-radius-panel: 18px;
  --wr-radius-control: 12px;
  display: grid;
  gap: 1.25rem;
  color: var(--wr-ink);
  font-family: var(--wr-font-base);
}

.week-summary {
  padding: clamp(1.15rem, 3.2vw, 1.75rem);
  border: 1px solid color-mix(in srgb, var(--cat-rest) 24%, var(--wr-summary-border));
  border-radius: var(--wr-radius-panel);
  background: linear-gradient(
    140deg,
    color-mix(in srgb, var(--cat-rest) 8%, var(--surface-card)),
    color-mix(in srgb, var(--accent) 28%, var(--surface-card))
  );
}

.week-summary--low {
  background: linear-gradient(
    140deg,
    color-mix(in srgb, var(--phase-morning) 12%, var(--surface-card)),
    color-mix(in srgb, var(--accent) 24%, var(--surface-card))
  );
}

.week-summary--mid {
  background: linear-gradient(
    140deg,
    color-mix(in srgb, var(--tier-solid) 11%, var(--surface-card)),
    color-mix(in srgb, var(--accent) 32%, var(--surface-card))
  );
}

.week-summary--high {
  background: linear-gradient(
    140deg,
    color-mix(in srgb, var(--tier-full) 14%, var(--surface-card)),
    color-mix(in srgb, var(--accent) 44%, var(--surface-card))
  );
}

.week-summary__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem 1rem;
}

.week-summary__badge {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.3rem 0.75rem;
  border-radius: 999px;
  border: 1px solid var(--wr-line);
  background: color-mix(in srgb, var(--surface-card) 80%, var(--page-bg));
  color: var(--wr-ink);
  font-size: 0.8rem;
  font-weight: 700;
}

.week-summary__badge--low {
  border-color: color-mix(in srgb, var(--phase-morning) 45%, var(--wr-line));
  background: color-mix(in srgb, var(--phase-morning) 16%, var(--surface-card));
  color: var(--phase-morning-ink);
}

.week-summary__badge--mid {
  border-color: color-mix(in srgb, var(--tier-solid) 45%, var(--wr-line));
  background: color-mix(in srgb, var(--tier-solid) 15%, var(--surface-card));
  color: var(--tier-solid-ink);
}

.week-summary__badge--high {
  border-color: color-mix(in srgb, var(--tier-full) 45%, var(--accent));
  background: color-mix(in srgb, var(--tier-full) 20%, var(--accent));
  color: var(--tier-full-ink);
}

.week-summary__title-group {
  min-width: 0;
}

.week-review h2 {
  margin: 0;
  font-family: var(--wr-font-display);
  font-size: clamp(1.3rem, 3vw, 1.6rem);
  font-weight: 750;
  line-height: 1.15;
  letter-spacing: -0.025em;
  text-wrap: balance;
  overflow-wrap: break-word;
  min-width: 0;
}

.week-summary__caption,
.week-review__muted {
  margin: 0.3rem 0 0;
  color: var(--wr-muted);
  font-size: 0.9rem;
  line-height: 1.45;
}

.week-summary__bar {
  appearance: none;
  display: block;
  width: 100%;
  height: 12px;
  margin-top: 1.15rem;
  border: 0;
  border-radius: 999px;
  background: var(--wr-track);
  overflow: hidden;
}

.week-summary__bar::-webkit-progress-bar {
  border-radius: 999px;
  background: var(--wr-track);
}

.week-summary__bar::-webkit-progress-value {
  border-radius: 999px;
  background: linear-gradient(90deg, var(--tier-light), var(--tier-solid), var(--tier-full));
}

.week-summary__bar::-moz-progress-bar {
  border-radius: 999px;
  background: linear-gradient(90deg, var(--tier-light), var(--tier-solid), var(--tier-full));
}

.week-summary__metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.65rem;
  margin: 1rem 0 0;
}

.week-summary__metric {
  --metric-accent: var(--semantic-success);
  --metric-ink: var(--text-primary);
  display: grid;
  gap: 0.2rem;
  min-width: 0;
  padding: 0.65rem 0.75rem;
  border: 1px solid color-mix(in srgb, var(--metric-accent) 26%, var(--surface-border));
  border-radius: 12px;
  background: color-mix(in srgb, var(--metric-accent) 8%, var(--surface-card));
}

.week-summary__metric--open {
  --metric-accent: var(--tier-solid);
  --metric-ink: var(--tier-solid-ink);
}

.week-summary__metric--kept {
  --metric-accent: var(--tier-full);
  --metric-ink: var(--tier-full-ink);
}

.week-summary__metric--missed {
  --metric-accent: var(--phase-morning);
  --metric-ink: var(--phase-morning-ink);
}

.week-summary__metric--streak {
  --metric-accent: var(--cat-rest);
  --metric-ink: var(--cat-rest-ink);
}

.week-summary__metric--streak.is-hot {
  border-color: color-mix(in srgb, var(--reward-warm) 48%, var(--surface-border));
  background: color-mix(in srgb, var(--brand-amber) 35%, var(--surface-card));
  --metric-ink: var(--reward-warm-ink);
}

.week-summary__metric dt {
  color: var(--metric-ink);
  font-size: 0.78rem;
  font-weight: 700;
}

.week-summary__metric dd {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  margin: 0;
  color: var(--wr-ink);
  font-size: 1.4rem;
  font-weight: 750;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}

.week-summary__streak-icon {
  color: var(--metric-ink);
  flex-shrink: 0;
}

.week-summary__days {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 0.45rem;
  list-style: none;
  margin: 1.15rem 0 0;
  padding: 1rem 0 0;
  border-top: 1px solid var(--wr-summary-border);
}

.week-summary__day-item {
  min-width: 0;
}

.week-summary__hint {
  margin: 0.55rem 0 0;
  color: var(--wr-muted);
  font-size: 0.8125rem;
  line-height: 1.4;
}

.week-summary__day {
  display: grid;
  width: 100%;
  min-height: 44px;
  justify-items: center;
  gap: 0.25rem;
  padding: 0.55rem 0.25rem;
  border: 1px solid var(--surface-line);
  border-radius: var(--wr-radius-control);
  background: var(--wr-day-bg);
  color: var(--wr-ink);
  font: inherit;
  text-align: center;
  min-width: 0;
  cursor: pointer;
  transition: transform 0.14s var(--spring-smooth), border-color 0.14s ease, background-color 0.14s ease;
}

.week-summary__day:hover:not(:disabled) {
  transform: translateY(-1px);
  border-color: var(--wr-ink);
}

.week-summary__day:active:not(:disabled) {
  transform: scale(0.96);
}

.week-summary__day--low {
  background: color-mix(in srgb, var(--phase-morning) 20%, var(--surface-card));
  border-color: color-mix(in srgb, var(--phase-morning) 40%, var(--surface-line));
}

.week-summary__day--mid {
  background: color-mix(in srgb, var(--tier-solid) 20%, var(--accent));
  border-color: color-mix(in srgb, var(--tier-solid) 40%, var(--surface-line));
}

.week-summary__day--high {
  background: color-mix(in srgb, var(--tier-full) 26%, var(--accent));
  border-color: color-mix(in srgb, var(--tier-full) 48%, var(--surface-line));
}

.week-summary__day--today {
  box-shadow: inset 0 0 0 2px var(--cat-work);
}

.week-summary__day[aria-pressed='true'] {
  outline: 2px solid var(--wr-ink);
  outline-offset: -2px;
}

.week-summary__day--future,
.week-summary__day:disabled {
  background: color-mix(in srgb, var(--surface-card) 45%, transparent);
  color: var(--wr-muted);
  cursor: not-allowed;
  opacity: 0.65;
}

.week-summary__day-name {
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--wr-muted);
}

.week-summary__day--today .week-summary__day-name {
  color: var(--wr-ink);
  font-weight: 700;
}

.week-summary__day-date {
  font-size: 0.95rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
}

.week-summary__day-meter {
  appearance: none;
  display: block;
  width: 72%;
  height: 4px;
  margin-top: 0.1rem;
  border: 0;
  border-radius: 999px;
  background: var(--wr-track);
  overflow: hidden;
}

.week-summary__day-meter::-webkit-progress-bar {
  border-radius: 999px;
  background: var(--wr-track);
}

.week-summary__day-meter::-webkit-progress-value {
  border-radius: 999px;
  background: var(--tier-full);
}

.week-summary__day-meter::-moz-progress-bar {
  border-radius: 999px;
  background: var(--tier-full);
}

.week-summary__day-callout {
  margin: 0.75rem 0 0;
  padding: 0.5rem 0.75rem;
  border-radius: 10px;
  background: color-mix(in srgb, var(--surface-card) 82%, var(--page-bg));
  border: 1px solid var(--wr-summary-border);
  font-size: 0.85rem;
  font-weight: 650;
  color: var(--wr-ink);
}

.week-weekly-goals {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.75rem;
}

.week-weekly-goal-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.35rem 0.7rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--tier-solid) 40%, var(--wr-summary-border));
  background: color-mix(in srgb, var(--tier-solid) 10%, var(--surface-card));
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--wr-ink);
}

.week-weekly-goal-pill.is-met {
  border-color: color-mix(in srgb, var(--tier-full) 52%, var(--wr-summary-border));
  background: color-mix(in srgb, var(--tier-full) 16%, var(--surface-card));
}

.week-summary__day-ratio {
  font-size: 0.75rem;
  color: var(--wr-muted);
  font-variant-numeric: tabular-nums;
}

.week-card {
  padding: clamp(1.15rem, 3.2vw, 1.65rem);
  border: 1px solid var(--wr-line);
  border-radius: var(--wr-radius-panel);
  background: var(--wr-card);
}

.week-card__head {
  display: grid;
  justify-items: start;
  gap: 0.35rem;
  min-width: 0;
}

.week-review__notes {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.95rem 1rem;
  margin-top: 1.1rem;
}

.week-field {
  --field-accent: var(--semantic-success);
  --field-ink: var(--text-primary);
  display: grid;
  gap: 0.45rem;
  min-width: 0;
  padding: 0.75rem;
  border: 1px solid color-mix(in srgb, var(--field-accent) 22%, var(--wr-line));
  border-radius: 14px;
  background: color-mix(in srgb, var(--field-accent) 4%, var(--surface-card));
  transition: border-color 0.16s ease, background-color 0.16s ease;
}

.week-field--wins {
  --field-accent: var(--cat-fitness);
  --field-ink: var(--cat-fitness-ink);
}

.week-field--misses {
  --field-accent: var(--phase-morning);
  --field-ink: var(--phase-morning-ink);
}

.week-field--feel {
  --field-accent: var(--cat-rest);
  --field-ink: var(--cat-rest-ink);
}

.week-field--next {
  --field-accent: var(--tier-solid);
  --field-ink: var(--tier-solid-ink);
}

.week-field:focus-within {
  border-color: color-mix(in srgb, var(--field-accent) 55%, var(--wr-line));
  background: color-mix(in srgb, var(--field-accent) 7%, var(--surface-card));
}

.week-field__label {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.875rem;
  font-weight: 700;
  color: var(--field-ink);
}

.week-field__icon {
  display: inline-grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 7px;
  background: color-mix(in srgb, var(--field-accent) 16%, var(--surface-card));
  color: var(--field-ink);
}

.week-field textarea {
  box-sizing: border-box;
  width: 100%;
  min-height: 5.5rem;
  border: 1px solid var(--wr-line);
  border-radius: var(--wr-radius-control);
  padding: 0.75rem 0.85rem;
  color: var(--wr-ink);
  background: var(--wr-surface);
  font-family: var(--wr-font-base);
  font-size: 1rem;
  line-height: 1.5;
  resize: vertical;
  scrollbar-width: thin;
  scrollbar-color: var(--wr-line-strong) transparent;
  transition: border-color 0.16s ease, background-color 0.16s ease;
}

.week-field textarea::placeholder {
  color: var(--wr-muted);
  opacity: 0.78;
}

.week-field textarea:hover:not(:read-only) {
  border-color: var(--wr-line-strong);
}

.week-field textarea:read-only {
  opacity: 0.75;
  cursor: not-allowed;
}

.week-checklist-disclosure {
  margin-top: 1.25rem;
  border-top: 1px solid var(--wr-line);
}

.week-review__notes--primary {
  grid-template-columns: minmax(0, 1fr);
}

.week-notes-disclosure__body {
  padding-top: 0.25rem;
  padding-bottom: 0.65rem;
}

.week-checklist-disclosure__trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  min-height: 44px;
  padding: 0.8rem 0;
  color: var(--wr-ink);
  font-weight: 650;
  font-size: 0.9375rem;
  list-style: none;
  cursor: pointer;
  transition: color 0.16s ease;
}

.week-checklist-disclosure__trigger::-webkit-details-marker {
  display: none;
}

.week-checklist-disclosure__trigger:hover {
  color: var(--wr-kept);
}

.week-checklist-disclosure__meta {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  color: var(--wr-muted);
  font-size: 0.85rem;
  font-weight: 600;
}

.week-checklist-disclosure__count {
  padding: 0.2rem 0.6rem;
  border-radius: 999px;
  background: var(--wr-surface);
  border: 1px solid var(--wr-line);
  font-variant-numeric: tabular-nums;
}

.week-checklist-disclosure__count.is-complete {
  background: color-mix(in srgb, var(--tier-full) 20%, var(--accent));
  border-color: color-mix(in srgb, var(--tier-full) 45%, var(--wr-line));
  color: var(--accent-ink);
}

.week-checklist-disclosure__chevron {
  transition: transform 0.18s ease;
}

.week-checklist-disclosure[open] .week-checklist-disclosure__chevron {
  transform: rotate(180deg);
}

.week-checklist {
  list-style: none;
  margin: 0;
  padding: 0 0 0.25rem;
}

.week-checklist__row + .week-checklist__row {
  border-top: 1px solid var(--wr-line);
}

.week-checklist__label {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-height: 44px;
  padding: 0.45rem 0.35rem;
  border-radius: 8px;
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.week-checklist__label:hover {
  background: var(--wr-hover);
}

.week-checklist__control {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 20px;
  height: 20px;
}

.week-checklist__checkbox {
  appearance: none;
  margin: 0;
  width: 20px;
  height: 20px;
  border: 1.5px solid var(--wr-line-strong);
  border-radius: 6px;
  background: var(--wr-surface);
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.week-checklist__checkbox:checked {
  background: var(--wr-kept);
  border-color: var(--wr-kept);
}

.week-checklist__checkbox:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.week-checklist__tick {
  position: absolute;
  inset: 0;
  margin: auto;
  color: var(--wr-surface);
  pointer-events: none;
}

.week-checklist__text {
  font-size: 0.9375rem;
  line-height: 1.45;
  color: var(--wr-ink);
}

.week-checklist__text--done {
  color: var(--wr-muted);
  text-decoration: line-through;
}

.week-card__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 1rem;
  margin-top: 1.15rem;
  padding-top: 1rem;
  border-top: 1px solid var(--wr-line);
}

.week-save-status {
  margin: 0;
  font-size: 0.875rem;
  color: var(--wr-muted);
}

.week-save-status--dirty {
  display: inline-flex;
  align-items: center;
  padding: 0.25rem 0.65rem;
  border-radius: 999px;
  background: var(--wr-warn-bg);
  border: 1px solid var(--wr-warn-border);
  color: var(--wr-ink);
  font-weight: 600;
}

.week-save-status--saved {
  color: var(--wr-kept);
  font-weight: 600;
}

.week-save-status--error {
  color: var(--wr-danger);
  font-weight: 600;
}

.week-share {
  display: grid;
  gap: 1rem;
}

.week-share__body {
  display: grid;
  gap: 0.85rem;
  min-width: 0;
}

.week-share__preview {
  margin: 0;
  padding: 0.85rem 1rem;
  border-radius: var(--wr-radius-control);
  background: var(--wr-surface);
  color: var(--wr-ink);
  font-family: var(--wr-font-base);
  font-size: 0.9375rem;
  line-height: 1.55;
  white-space: pre-wrap;
  font-variant-numeric: tabular-nums;
}

.week-share__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.65rem;
}

.week-review__button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  min-height: 44px;
  border: 1px solid var(--wr-line);
  border-radius: 999px;
  padding: 0.55rem 1.05rem;
  background: var(--wr-surface);
  color: var(--wr-ink);
  font-family: var(--wr-font-base);
  font-size: 0.9rem;
  font-weight: 650;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease, transform 0.1s ease;
}

.week-review__button:hover:not(:disabled) {
  background: var(--wr-hover);
  border-color: var(--wr-line-strong);
}

.week-review__button:active:not(:disabled) {
  background: var(--wr-active);
  transform: translateY(1px);
}

.week-review__button:disabled {
  background: var(--wr-surface);
  border-color: var(--wr-line);
  color: var(--wr-muted);
  cursor: not-allowed;
}

.week-review__button--primary {
  background: var(--wr-accent);
  border-color: var(--wr-accent-border);
  color: var(--accent-ink);
}

.week-review__button--share {
  background: color-mix(in srgb, var(--tier-full) 18%, var(--accent));
  border-color: color-mix(in srgb, var(--tier-full) 45%, var(--wr-line));
  color: var(--accent-ink);
}

.week-review__button--share:hover:not(:disabled) {
  background: color-mix(in srgb, var(--tier-full) 28%, var(--accent));
  border-color: color-mix(in srgb, var(--tier-full) 62%, var(--wr-line));
}

.week-review__button--copied {
  background: color-mix(in srgb, var(--tier-full) 22%, var(--surface-card));
  border-color: color-mix(in srgb, var(--tier-full) 48%, var(--wr-line));
  color: var(--tier-full-ink);
}

.week-review__button--primary:hover:not(:disabled) {
  background: var(--wr-accent-hover);
  border-color: var(--wr-accent-border);
}

.week-review__button--primary:disabled {
  background: color-mix(in srgb, var(--accent) 28%, var(--wr-surface));
  border-color: var(--wr-line);
  color: var(--wr-muted);
  cursor: not-allowed;
}

.week-habit-list {
  list-style: none;
  margin: 0;
  padding: 0 0 0.5rem;
  display: grid;
  gap: 0.4rem;
}

.week-habit-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.45rem 0.65rem;
  border: 1px solid var(--wr-line);
  border-radius: 10px;
  background: var(--wr-surface);
}

.week-habit-row__meta {
  display: grid;
  gap: 0.1rem;
  min-width: 0;
}

.week-habit-row__name {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--wr-ink);
  overflow-wrap: anywhere;
}

.week-habit-row__count {
  font-size: 0.78rem;
  color: var(--wr-muted);
}

.week-habit-row__btn {
  flex-shrink: 0;
  min-height: 44px;
  padding: 0 0.85rem;
  border: 1px solid var(--wr-line-strong);
  border-radius: 999px;
  background: var(--surface-card);
  color: var(--wr-ink);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 650;
  cursor: pointer;
}

.week-habit-row__btn:hover:not(:disabled) {
  background: var(--accent);
  color: var(--accent-ink);
}

.week-experiment {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 0.75rem;
  padding: 0.65rem 0.8rem;
  border: 1px solid var(--wr-line);
  border-radius: 12px;
  background: var(--wr-surface);
}

.week-experiment__copy {
  margin: 0;
  font-size: 0.84rem;
  color: var(--wr-muted);
  min-width: 0;
  overflow-wrap: anywhere;
}

.week-experiment__copy strong {
  color: var(--wr-ink);
}

.week-experiment__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.week-delta {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.35rem 0.75rem;
  min-width: 0;
  margin: 0.85rem 0 0;
  padding: 0.55rem 0.8rem;
  border: 1px solid var(--wr-line);
  border-radius: 12px;
  background: color-mix(in srgb, var(--surface-card) 82%, var(--page-bg));
  font-size: 0.86rem;
  color: var(--wr-ink);
  overflow-wrap: anywhere;
}

.week-delta.is-up {
  border-color: color-mix(in srgb, var(--tier-full) 40%, var(--wr-line));
}

.week-delta.is-down {
  border-color: color-mix(in srgb, var(--phase-morning) 40%, var(--wr-line));
}

.week-delta__main {
  font-weight: 650;
}

.week-delta__sub {
  color: var(--wr-muted);
  font-size: 0.8rem;
}

.week-keep-doing {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  margin-top: 0.65rem;
  padding: 0.55rem 0.8rem;
  border: 1px solid color-mix(in srgb, var(--tier-full) 34%, var(--wr-line));
  border-radius: 12px;
  background: color-mix(in srgb, var(--tier-full) 10%, var(--surface-card));
  color: var(--wr-ink);
  font-size: 0.86rem;
}

.week-keep-doing__icon {
  display: inline-flex;
  color: var(--tier-full-ink);
  flex-shrink: 0;
}

.week-keep-doing__copy {
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
}

.week-habit-row__delta {
  font-size: 0.75rem;
  color: var(--wr-muted);
}

.week-exp-card {
  display: grid;
  gap: 1rem;
  min-width: 0;
}

.week-exp-card__heading {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
}

.week-exp-builder,
.week-exp-active {
  display: grid;
  gap: 0.85rem;
  min-width: 0;
}

.week-assistant {
  display: grid;
  gap: 0.45rem;
  min-width: 0;
  padding: 0.85rem 0.95rem;
  border: 1px solid color-mix(in srgb, var(--tier-solid) 32%, var(--wr-line));
  border-radius: 14px;
  background: color-mix(in srgb, var(--accent) 12%, var(--surface-card));
}

.week-assistant--steady {
  border-color: color-mix(in srgb, var(--tier-full) 34%, var(--wr-line));
  background: color-mix(in srgb, var(--tier-full) 9%, var(--surface-card));
}

.week-assistant__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.week-assistant__badge {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.2rem 0.6rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--tier-solid) 36%, var(--wr-line));
  background: color-mix(in srgb, var(--surface-card) 82%, var(--page-bg));
  color: var(--wr-ink);
  font-size: 0.78rem;
  font-weight: 700;
}

.week-assistant--steady .week-assistant__badge {
  border-color: color-mix(in srgb, var(--tier-full) 40%, var(--wr-line));
  color: var(--tier-full-ink);
}

.week-assistant__headline {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--wr-ink);
  overflow-wrap: anywhere;
}

.week-assistant__summary,
.week-assistant__reason,
.week-assistant__privacy {
  margin: 0;
  overflow-wrap: anywhere;
}

.week-assistant__summary {
  font-size: 0.88rem;
  line-height: 1.45;
  color: var(--wr-ink);
}

.week-assistant__reason {
  font-size: 0.82rem;
  line-height: 1.45;
  color: var(--wr-muted);
}

.week-assistant__preset {
  display: inline-block;
  margin-left: 0.25rem;
  color: var(--wr-ink);
  font-weight: 600;
}

.week-assistant__privacy {
  font-size: 0.78rem;
  line-height: 1.4;
  color: var(--wr-muted);
}

.week-assistant__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.15rem;
}

.week-exp-controls {
  display: grid;
  gap: 0.75rem;
  min-width: 0;
}

.week-exp-field,
.week-exp-param {
  display: grid;
  gap: 0.3rem;
  min-width: 0;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--wr-ink);
}

.week-exp-field select,
.week-exp-param input {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  min-height: 44px;
  padding: 0.45rem 0.75rem;
  border: 1px solid var(--wr-line-strong);
  border-radius: 10px;
  background: var(--wr-surface);
  color: var(--wr-ink);
  font: inherit;
  font-weight: 500;
}

.week-exp-param--stack {
  gap: 0.45rem;
}

.week-exp-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  min-width: 0;
  min-inline-size: 0;
  max-width: 100%;
  margin: 0;
  padding: 0;
  border: 0;
}

.week-exp-presets legend {
  width: 100%;
  margin-bottom: 0.25rem;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--wr-ink);
}

.week-exp-submodes {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  min-width: 0;
}

.week-exp-preset {
  min-height: 44px;
  max-width: 100%;
  padding: 0 0.85rem;
  border: 1px solid var(--wr-line-strong);
  border-radius: 999px;
  background: var(--wr-surface);
  color: var(--wr-ink);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
}

.week-exp-preset.is-selected {
  background: var(--wr-accent);
  border-color: var(--wr-accent-border);
  color: var(--accent-ink);
}

.week-exp-note {
  margin: 0;
  font-size: 0.84rem;
  line-height: 1.45;
  color: var(--wr-muted);
  overflow-wrap: anywhere;
}

.week-exp-preview {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem 1rem;
  min-width: 0;
  padding: 0.7rem 0.9rem;
  border: 1px solid var(--wr-line);
  border-radius: 12px;
  background: color-mix(in srgb, var(--accent) 14%, var(--surface-card));
}

.week-exp-preview__text {
  margin: 0;
  font-size: 0.88rem;
  color: var(--wr-ink);
  min-width: 0;
  overflow-wrap: anywhere;
}

.week-exp-active {
  padding: 0.85rem 0.95rem;
  border: 1px solid color-mix(in srgb, var(--tier-solid) 38%, var(--wr-line));
  border-radius: 12px;
  background: color-mix(in srgb, var(--tier-solid) 8%, var(--wr-surface));
}

.week-exp-active__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
}

.week-exp-active__badge {
  display: inline-flex;
  align-items: center;
  padding: 0.2rem 0.6rem;
  border-radius: 999px;
  background: var(--wr-accent);
  color: var(--text-primary);
  font-size: 0.75rem;
  font-weight: 700;
}

.week-exp-active__habit {
  color: var(--wr-ink);
  overflow-wrap: anywhere;
}

.week-exp-active__summary,
.week-exp-active__dates {
  margin: 0;
  font-size: 0.88rem;
  color: var(--wr-ink);
  overflow-wrap: anywhere;
}

.week-exp-active__dates {
  font-size: 0.82rem;
  color: var(--wr-muted);
}

.week-exp-warning {
  margin: 0;
  padding: 0.55rem 0.75rem;
  border: 1px solid var(--wr-warn-border);
  border-radius: 10px;
  background: var(--wr-warn-bg);
  color: var(--wr-ink);
  font-size: 0.84rem;
}

.week-exp-active__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem;
}

.week-exp-outcome {
  flex-shrink: 0;
  padding: 0.2rem 0.65rem;
  border-radius: 999px;
  border: 1px solid var(--wr-line);
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--wr-ink);
}

.week-exp-outcome.is-kept {
  background: color-mix(in srgb, var(--tier-full) 18%, var(--surface-card));
  color: var(--tier-full-ink);
}

.week-exp-outcome.is-reverted {
  background: color-mix(in srgb, var(--phase-morning) 16%, var(--surface-card));
  color: var(--phase-morning-ink);
}

.week-season {
  display: grid;
  gap: 1rem;
}

.week-season__field {
  display: grid;
  gap: 0.4rem;
}

.week-season__label {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--wr-ink);
}

.week-season__field input,
.week-commitment-form input,
.week-commitment-form select {
  min-height: 2.75rem;
  padding: 0.55rem 0.75rem;
  border: 1px solid var(--wr-line);
  border-radius: 12px;
  background: var(--surface-card);
  color: var(--wr-ink);
  font: inherit;
}

.week-step-one {
  display: grid;
  gap: 0.65rem;
}

.week-step-head {
  display: grid;
  gap: 0.25rem;
}

.week-step-head h2 {
  margin: 0;
  font-size: 1.05rem;
}

.week-step-tag {
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--wr-muted);
}

.week-outcome-row,
.week-quiet-chips,
.week-reentry__actions,
.week-exp-preview__btns,
.week-commitment-statuses {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.week-quiet-body {
  display: grid;
  gap: 0.75rem;
  padding: 0.75rem 0 0.25rem;
}

.week-quiet-status,
.week-quiet-label {
  margin: 0;
  font-size: 0.875rem;
  color: var(--wr-ink);
}

.week-quiet-today {
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
  min-height: 2.75rem;
  font-size: 0.875rem;
  color: var(--wr-ink);
  cursor: pointer;
}

.week-quiet-today input[type='checkbox'] {
  appearance: none;
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  margin: 0;
  border: 1.75px solid color-mix(in srgb, var(--wr-ink) 34%, var(--wr-line));
  border-radius: 6px;
  background-color: var(--surface-card);
  background-position: center;
  background-repeat: no-repeat;
  background-size: 13px 13px;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease;
}

.week-quiet-today input[type='checkbox']:checked {
  border-color: color-mix(in srgb, var(--semantic-success) 48%, var(--wr-ink));
  background-color: var(--accent);
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='%230C110D' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3.2 8.4l3.1 3.1 6.5-6.8'/%3E%3C/svg%3E");
}

.week-stage-note {
  margin: 0.75rem 0 0;
  padding: 0.75rem 0.9rem;
  border: 1px solid var(--wr-line);
  border-radius: 12px;
  background: var(--surface-card);
  color: var(--wr-ink);
  font-size: 0.875rem;
  line-height: 1.45;
}

.week-stage-note p {
  margin: 0;
}

.week-reentry {
  display: grid;
  gap: 0.65rem;
  margin-top: 0.75rem;
  padding: 0.85rem;
  border: 1px solid var(--wr-line);
  border-radius: 14px;
  background: var(--surface-card);
}

.week-reentry__title {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--wr-ink);
}

.week-reentry__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.week-commitments {
  display: grid;
  gap: 0.75rem;
  padding-top: 0.85rem;
  border-top: 1px solid var(--wr-line);
}

.week-commitments__head h3 {
  margin: 0;
  font-size: 0.95rem;
}

.week-commitments__head p {
  margin: 0.2rem 0 0;
}

.week-commitment-list {
  display: grid;
  gap: 0.65rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.week-commitment-row {
  display: grid;
  gap: 0.5rem;
  padding: 0.7rem;
  border: 1px solid var(--wr-line);
  border-radius: 12px;
  background: var(--surface-card);
}

.week-commitment-row__main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.week-commitment-badge {
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--accent) 26%, var(--surface-card));
  color: var(--wr-ink);
  font-size: 0.75rem;
  font-weight: 600;
}

.week-commitment-text {
  flex: 1 1 12rem;
  color: var(--wr-ink);
  font-size: 0.9rem;
}

.week-commitment-hint {
  margin: 0;
  font-size: 0.82rem;
  color: var(--wr-muted);
}

.week-commitment-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  gap: 0.5rem;
}

.week-exp-preset--compact {
  min-height: 2.75rem;
  padding: 0.35rem 0.75rem;
  font-size: 0.82rem;
}

.week-review :is(button, textarea, select, summary, input):focus-visible {
  outline: 2px solid var(--wr-focus);
  outline-offset: 2px;
}

@media (max-width: 640px) {
  .week-review__notes {
    grid-template-columns: minmax(0, 1fr);
  }

  .week-summary__metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .week-summary__days {
    gap: 0.25rem;
  }

  .week-summary__day {
    padding: 0.45rem 0.15rem;
  }

  .week-card__footer,
  .week-share__actions {
    flex-direction: column;
    align-items: stretch;
  }

  .week-commitment-form {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .week-summary__day,
  .week-field,
  .week-field textarea,
  .week-checklist-disclosure__trigger,
  .week-checklist-disclosure__chevron,
  .week-checklist__label,
  .week-checklist__checkbox,
  .week-review__button {
    transition: none;
  }
}
</style>
