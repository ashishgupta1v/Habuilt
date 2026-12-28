<script setup>
import { ref, computed, defineAsyncComponent, nextTick, watch } from 'vue';
import {
  Check,
  ChevronDown,
  Copy,
  MessageSquare,
  RotateCcw,
} from 'lucide-vue-next';
import CalmModalShell from '@/Components/UI/CalmModalShell.vue';
import ReviewHeroCard from './ReviewHeroCard.vue';
import ReviewExperimentCard from './ReviewExperimentCard.vue';
import ReviewNotesCard from './ReviewNotesCard.vue';
import {
  MAX_QUIET_WEEK_CORE_HABITS,
  MAX_WEEKLY_COMMITMENTS,
  compareWeekCounts,
  countRepeatedCommitment,
  detectHabitStageNote,
  isQuietWeekActive,
  pickKeepDoingHabit,
} from '../../lib/weeklyExperiment.js';
import {
  buildPrivateReviewInsight,
  detectDriftTip,
  detectReentryHabits,
} from '../../lib/reviewAssistant.js';

const FocusGoalCard = defineAsyncComponent(() => import('../Focus/FocusGoalCard.vue'));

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
const quietModalOpen = ref(false);
const experimentCardRef = ref(null);
const notesCardRef = ref(null);
const ASSISTANT_DISMISS_PREFIX = 'habuilt_review_assistant_dismissed:';
const dismissedWeekMap = ref({});
const quietCoreIds = ref([]);
const quietIncludeToday = ref(false);
const newCommitmentText = ref('');
const newCommitmentBucket = ref('tweak');

const reviewTitle = computed(() => (props.title && props.title.trim()) || 'This week');
const totalSlots = computed(() => props.scheduledCompletedSlots + props.openSlots + props.missedSlots);
const keptPercent = computed(() => (totalSlots.value <= 0 ? 0 : Math.round((props.scheduledCompletedSlots / totalSlots.value) * 100)));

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

const activeHabits = computed(() => (Array.isArray(props.habits) ? props.habits : []).filter((h) => h && h.id && h.archived !== true));
const normalizedDays = computed(() => (Array.isArray(props.weekDays) ? props.weekDays : []));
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
  if (!cmp.ratesComparable || cmp.elapsedDays < 2 || cmp.currentKept === 0) return keptText;
  const rSign = cmp.rateDelta > 0 ? '+' : '';
  return `${keptText}, ${cmp.currentRate}% vs. ${cmp.previousRate}% (${rSign}${cmp.rateDelta}%)`;
});

const keepDoingHabit = computed(() => pickKeepDoingHabit(props.weekHabits));

const habitLastWeekLabel = (habitId) => {
  const prev = props.habitComparisons?.[habitId];
  if (!prev) return '';
  if (!prev.scheduleKnown) return `Last week: ${prev.kept} kept`;
  return `Last week: ${prev.kept}/${prev.scheduled}`;
};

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
  quietModalOpen.value = false;
};

const currentSeasonModel = computed({
  get: () => String(props.weeklyReview?.currentSeason || ''),
  set: (value) => {
    if (props.weeklyReview) props.weeklyReview.currentSeason = String(value || '').slice(0, 80);
  },
});

const tweakOutcomeOptions = [
  { value: 'kept', label: 'Kept' },
  { value: 'partial', label: 'Partially kept' },
  { value: 'busy', label: 'Busy week' },
];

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
  props.weeklyReview.weeklyCommitments = [
    ...weeklyCommitments.value,
    {
      id: `wc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text,
      bucket: newCommitmentBucket.value === 'friction' ? 'friction' : 'tweak',
      status: 'open',
      repeatCount,
    },
  ].slice(0, MAX_WEEKLY_COMMITMENTS);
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

const suggestedExperiment = computed(() => {
  if (String(props.weeklyReview?.reflections?.nextWeekFocus || '').trim()) return null;
  return (props.weekHabits || []).find((entry) => entry.missed > 0) || null;
});

const applySuggestedDraft = async () => {
  if (!suggestedExperiment.value || props.saveDisabled || !props.weeklyReview?.reflections) return;
  props.weeklyReview.reflections.nextWeekFocus = `Make "${suggestedExperiment.value.name}" easier next week.`;
  await nextTick();
  notesCardRef.value?.focusNextWeekField();
};

const applyPlayfulTwist = async (habitName) => {
  if (!props.weeklyReview?.reflections || props.saveDisabled) return;
  props.weeklyReview.reflections.nextWeekFocus = `Try a smaller, lighter version of "${habitName}" just once this week.`;
  await nextTick();
  notesCardRef.value?.focusNextWeekField();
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

const hasStep2Details = computed(() => Boolean(
  props.focusGoal
  || plateauNote.value
  || driftTip.value
  || reentryHabits.value.length
  || props.weeklyGoals.length
  || props.weekHabits.length,
));

const handleReentryChoice = async (entry, option) => {
  if (option === 'archive') {
    emit('edit-habit', entry.id);
    return;
  }
  scrollToSection('review-step-3');
  await nextTick();
  experimentCardRef.value?.prefillFromReentry({
    habitId: entry.id,
    preset: option === 'move_time' ? 'shift_time' : 'trim_or_floor',
    floorLabel: option === 'restart_small' ? '2-minute version' : '',
  });
};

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
      // Ignore storage errors.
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

const scrollToSection = (id) => {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(id);
  if (!el) return;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
};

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
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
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
  } catch {
    emit('toast', 'Failed to copy to clipboard.');
  }
};
</script>

<template>
  <div class="week-review">
    <ReviewHeroCard
      :review-title="reviewTitle"
      :summary-caption="summaryCaption"
      :completed-slots="completedSlots"
      :scheduled-completed-slots="scheduledCompletedSlots"
      :open-slots="openSlots"
      :missed-slots="missedSlots"
      :total-slots="totalSlots"
      :kept-percent="keptPercent"
      :streak-days="streakDays"
      :week-status="weekStatus"
      :week-comparison="weekComparison"
      :comparison-headline="comparisonHeadline"
      :keep-doing-habit="keepDoingHabit"
      :normalized-days="normalizedDays"
      :unknown-schedule-days="unknownScheduleDays"
    />

    <nav class="week-rail" aria-label="Review steps">
      <button type="button" class="week-rail__step" @click="scrollToSection('review-step-1')">
        <span class="week-rail__num mono-num">1</span>
        <span>Last tweak</span>
      </button>
      <button type="button" class="week-rail__step" @click="scrollToSection('review-step-2')">
        <span class="week-rail__num mono-num">2</span>
        <span>Breakdown</span>
      </button>
      <button type="button" class="week-rail__step" @click="scrollToSection('review-step-3')">
        <span class="week-rail__num mono-num">3</span>
        <span>Pick 1–2 tweaks</span>
      </button>
    </nav>

    <!-- STEP 1: Season, Last Tweak, Quiet Week drawer trigger -->
    <section id="review-step-1" class="week-card week-season" aria-labelledby="week-step-1-title">
      <div class="week-step-one__top">
        <div class="week-step-head">
          <span class="week-step-tag">Step 1</span>
          <h2 id="week-step-1-title">Check last week’s tweak</h2>
        </div>
        <button
          type="button"
          class="week-review__button week-quiet-trigger"
          :class="{ 'is-active': quietWeekActive }"
          @click="quietModalOpen = true"
        >
          <span>{{ quietWeekActive ? `Quiet week active (until ${quietWeekState.endOn})` : 'Quiet week / Bare minimum' }}</span>
        </button>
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
    </section>

    <!-- STEP 2: Breakdown (Main focus, Notes, Re-entry, Weekly goals, Week by habit) -->
    <section v-if="hasStep2Details" id="review-step-2" class="week-card week-breakdown" aria-labelledby="week-step-2-title">
      <div class="week-step-head">
        <span class="week-step-tag">Step 2</span>
        <h2 id="week-step-2-title">Glance at your week</h2>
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

      <div v-if="driftTip" class="week-stage-note" role="status">
        <p>{{ driftTip.message }}</p>
      </div>

      <div v-if="reentryHabits.length" class="week-reentry" role="region" aria-label="Quiet habits ready for a gentle restart">
        <p class="week-reentry__title">Quiet for 14+ days — restart gently when ready:</p>
        <div v-for="entry in reentryHabits" :key="`re-${entry.id}`" class="week-reentry__row">
          <span class="week-reentry__name">
            <strong>{{ entry.name }}</strong>
            <span class="week-review__muted mono-num"> ({{ entry.quietDays }}d quiet)</span>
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
                {{ entry.kept }}/{{ entry.scheduled }} {{ entry.isWeeklyQuota ? 'this week' : 'kept' }}<span v-if="entry.missed">, {{ entry.missed }} missed</span><span v-if="entry.openToday">, {{ entry.openToday }} open{{ entry.isWeeklyQuota ? '' : ' today' }}</span>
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

    <!-- STEP 3: 2-Column Desktop Split (Experiment | 1–2 Weekly actions) -->
    <div id="review-step-3" class="week-step-three">
      <ReviewExperimentCard
        ref="experimentCardRef"
        :active-experiment="activeExperiment"
        :experiment-history="experimentHistory"
        :active-habits="activeHabits"
        :all-habits="habits"
        :week-habits="weekHabits"
        :unknown-schedule-days="unknownScheduleDays"
        :today-date="todayDate"
        :week-start-day="weekStartDay"
        :experiment-saving="experimentSaving"
        :save-disabled="saveDisabled"
        :experiment-message="experimentMessage"
        :experiment-error="experimentError"
        :show-assistant-card="showAssistantCard"
        :review-insight="reviewInsight"
        :suggested-experiment="suggestedExperiment"
        @apply-experiment="emit('apply-experiment', $event)"
        @keep-experiment="emit('keep-experiment')"
        @revert-experiment="emit('revert-experiment', $event)"
        @edit-habit="emit('edit-habit', $event)"
        @use-suggested-draft="applySuggestedDraft"
        @playful-twist="applyPlayfulTwist"
        @dismiss-assistant="dismissAssistantForWeek"
      />

      <section class="week-card week-commitments" aria-labelledby="week-commitments-title">
        <div class="week-step-head">
          <span class="week-step-tag">Step 3</span>
          <h2 id="week-commitments-title">1–2 weekly actions</h2>
          <p class="week-review__muted">Keep it concrete — a small habit tweak or removing one friction point.</p>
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
          <div class="week-commitment-form__row">
            <select v-model="newCommitmentBucket" aria-label="Action type" :disabled="saveDisabled">
              <option value="tweak">Habit tweak</option>
              <option value="friction">Remove friction</option>
            </select>
            <button type="submit" class="week-review__button" :disabled="saveDisabled || !newCommitmentText.trim()">
              Add action
            </button>
          </div>
        </form>
      </section>
    </div>

    <ReviewNotesCard
      ref="notesCardRef"
      :weekly-review="weeklyReview"
      :save-message="saveMessage"
      :save-error="saveError"
      :save-disabled="saveDisabled"
      :has-unsaved-changes="hasUnsavedChanges"
      :today-date="todayDate"
      @save-review="emit('save-review')"
    />

    <section class="week-card week-share" aria-labelledby="week-share-title">
      <div class="week-share__body">
        <div class="week-card__head">
          <h2 id="week-share-title">Share weekly summary</h2>
          <p class="week-review__muted">Send weekly counts only. Private notes stay off this summary.</p>
        </div>
        <pre class="week-share__preview mono-num">{{ reviewSummaryText() }}</pre>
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
          class="week-review__button week-review__button--primary"
          @click="shareDebriefToWhatsApp"
        >
          <MessageSquare :size="16" aria-hidden="true" />
          <span>Share to WhatsApp</span>
        </button>
      </div>
    </section>

    <CalmModalShell
      :open="quietModalOpen"
      title="Quiet week / Bare minimum"
      subtitle="Pause non-core habits for 7 days and protect just 1–3 essentials. Past check-ins and points stay untouched."
      max-width="540px"
      close-label="Close quiet week settings"
      @close="quietModalOpen = false"
    >
      <div class="week-quiet-body">
        <template v-if="quietWeekActive">
          <p class="week-quiet-status">
            <strong>Active through {{ quietWeekState.endOn }}</strong>
            <span v-if="quietCoreLabels.length"> — Core: {{ quietCoreLabels.join(', ') }}</span>
          </p>
          <button
            type="button"
            class="week-review__button"
            :disabled="quietWeekSaving"
            @click="emit('restore-quiet-week'); quietModalOpen = false"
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
            <span class="week-quiet-check">
              <input v-model="quietIncludeToday" type="checkbox" :disabled="quietWeekSaving" />
              <Check v-if="quietIncludeToday" :size="13" class="week-quiet-check__tick" aria-hidden="true" />
            </span>
            <span>Include today (off by default so today stays open)</span>
          </label>
        </template>
        <p v-else class="week-review__muted">Add a habit first to use Quiet week.</p>
      </div>

      <template v-if="!quietWeekActive && activeHabits.length" #footer>
        <button type="button" class="week-review__button" @click="quietModalOpen = false">Cancel</button>
        <button
          type="button"
          class="week-review__button week-review__button--primary"
          :disabled="quietWeekSaving"
          @click="submitQuietWeek"
        >
          {{ quietWeekSaving ? 'Applying…' : 'Start quiet week (7 days)' }}
        </button>
      </template>
    </CalmModalShell>
  </div>
</template>

<style scoped>
.week-review {
  display: grid;
  gap: 1rem;
  color: var(--ink-1);
  font-family: var(--font-base);
}

.week-rail {
  position: sticky;
  top: 8px;
  z-index: 10;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 6px;
  border: 1px solid var(--hairline);
  border-radius: 999px;
  background: color-mix(in srgb, var(--surface-1) 92%, transparent);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  width: fit-content;
  max-width: 100%;
}

.week-rail__step {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 14px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ink-2);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease;
}

.week-rail__step:hover {
  background: var(--surface-2);
  color: var(--ink-1);
}

.week-rail__num {
  display: inline-grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--ink-1);
  font-family: var(--font-mono);
  font-size: 0.75rem;
  font-weight: 600;
}

.week-card {
  padding: clamp(1.15rem, 2.8vw, 1.5rem);
  border: 1px solid var(--hairline);
  border-radius: var(--radius-card);
  background: var(--surface-1);
  scroll-margin-top: 76px;
}

.week-card h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.0625rem;
  font-weight: 650;
  letter-spacing: -0.02em;
  color: var(--ink-1);
  overflow-wrap: break-word;
  min-width: 0;
}

.week-review__muted {
  margin: 0;
  font-size: 0.875rem;
  line-height: 1.45;
  color: var(--ink-2);
}

.week-step-head {
  display: grid;
  gap: 2px;
}

.week-step-tag {
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--ink-3);
}

.week-season {
  display: grid;
  gap: 0.9rem;
}

.week-step-one__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.week-quiet-trigger.is-active {
  background: var(--accent-lime);
  border-color: var(--accent-olive-border);
  color: var(--accent-ink);
}

.week-season__field {
  display: grid;
  gap: 6px;
}

.week-season__label {
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--ink-1);
}

.week-season__field input,
.week-commitment-form input,
.week-commitment-form select {
  width: 100%;
  box-sizing: border-box;
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid var(--hairline-strong);
  border-radius: var(--radius-row);
  background: var(--canvas);
  color: var(--ink-1);
  font: inherit;
}

.week-breakdown {
  display: grid;
  gap: 0.85rem;
}

.week-stage-note {
  margin: 0;
  padding-top: 0.75rem;
  border-top: 1px solid var(--hairline);
  font-size: 0.875rem;
  line-height: 1.45;
  color: var(--ink-1);
}

.week-stage-note p {
  margin: 0;
}

.week-reentry {
  display: grid;
  gap: 10px;
  padding-top: 0.85rem;
  border-top: 1px solid var(--hairline);
}

.week-reentry__title {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--ink-1);
}

.week-reentry__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.week-reentry__actions,
.week-outcome-row,
.week-quiet-chips,
.week-commitment-statuses,
.week-share__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.week-weekly-goals {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.week-weekly-goal-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid var(--hairline);
  background: var(--surface-2);
  font-size: 0.8125rem;
  font-weight: 550;
  color: var(--ink-1);
}

.week-weekly-goal-pill.is-met {
  background: var(--accent-lime);
  border-color: var(--accent-olive-border);
  color: var(--accent-ink);
}

.week-checklist-disclosure {
  border-top: 1px solid var(--hairline);
}

.week-checklist-disclosure__trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 44px;
  padding: 10px 0;
  font-size: 0.92rem;
  font-weight: 600;
  color: var(--ink-1);
  list-style: none;
  cursor: pointer;
}

.week-checklist-disclosure__trigger::-webkit-details-marker {
  display: none;
}

.week-checklist-disclosure__meta {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--ink-3);
  font-size: 0.82rem;
}

.week-checklist-disclosure__chevron {
  transition: transform 0.18s ease;
}

.week-checklist-disclosure[open] .week-checklist-disclosure__chevron {
  transform: rotate(180deg);
}

.week-habit-list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.week-habit-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 0;
  border-top: 1px solid var(--hairline);
}

.week-habit-row__meta {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.week-habit-row__name {
  font-size: 0.9rem;
  font-weight: 550;
  color: var(--ink-1);
  overflow-wrap: anywhere;
}

.week-habit-row__count,
.week-habit-row__delta {
  font-family: var(--font-mono);
  font-size: 0.78rem;
  color: var(--ink-3);
}

.week-habit-row__btn {
  flex-shrink: 0;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--hairline-strong);
  border-radius: 999px;
  background: var(--surface-1);
  color: var(--ink-1);
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 600;
  cursor: pointer;
}

.week-habit-row__btn:hover:not(:disabled) {
  background: var(--surface-2);
}

.week-step-three {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1rem;
  scroll-margin-top: 76px;
}

@media (min-width: 960px) {
  .week-step-three {
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
    align-items: start;
  }
}

.week-commitments {
  display: grid;
  align-content: start;
  gap: 0.9rem;
}

.week-commitment-list {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.week-commitment-row {
  display: grid;
  gap: 8px;
  padding: 10px 0;
  border-top: 1px solid var(--hairline);
}

.week-commitment-row__main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.week-commitment-badge {
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--ink-2);
  font-size: 0.75rem;
  font-weight: 600;
}

.week-commitment-text {
  flex: 1 1 10rem;
  font-size: 0.9rem;
  color: var(--ink-1);
}

.week-commitment-hint {
  margin: 0;
  font-size: 0.8125rem;
  color: var(--ink-2);
}

.week-commitment-form {
  display: grid;
  gap: 8px;
  padding-top: 0.85rem;
  border-top: 1px solid var(--hairline);
}

.week-commitment-form__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
}

.week-exp-preset {
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--hairline);
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--ink-1);
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 550;
  cursor: pointer;
}

.week-exp-preset.is-selected {
  background: var(--accent-lime);
  border-color: var(--accent-olive-border);
  color: var(--accent-ink);
  font-weight: 650;
}

.week-exp-preset--compact {
  font-size: 0.78rem;
  padding: 0 10px;
}

.week-review__button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid var(--hairline-strong);
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--ink-1);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
}

.week-review__button--primary {
  background: var(--accent-lime);
  border-color: var(--accent-olive-border);
  color: var(--accent-ink);
  font-weight: 650;
}

.week-review__button--copied {
  border-color: var(--accent-olive-border);
  color: var(--accent-olive);
}

.week-review__button:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.week-share {
  display: grid;
  gap: 1rem;
}

.week-share__body {
  display: grid;
  gap: 0.75rem;
}

.week-card__head {
  display: grid;
  gap: 0.25rem;
}

.week-share__preview {
  margin: 0;
  padding: 12px 14px;
  border: 1px solid var(--hairline);
  border-radius: var(--radius-row);
  background: var(--canvas);
  color: var(--ink-1);
  font-family: var(--font-mono);
  font-size: 0.85rem;
  line-height: 1.55;
  white-space: pre-wrap;
  font-variant-numeric: tabular-nums;
}

.week-quiet-body {
  display: grid;
  gap: 14px;
}

.week-quiet-status,
.week-quiet-label {
  margin: 0;
  font-size: 0.9rem;
  color: var(--ink-1);
}

.week-quiet-today {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  font-size: 0.875rem;
  color: var(--ink-1);
  cursor: pointer;
}

.week-quiet-check {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  flex-shrink: 0;
}

.week-quiet-check input[type='checkbox'] {
  appearance: none;
  width: 20px;
  height: 20px;
  margin: 0;
  border: 1.5px solid var(--hairline-strong);
  border-radius: 6px;
  background: var(--canvas);
  cursor: pointer;
}

.week-quiet-check input[type='checkbox']:checked {
  background: var(--accent-lime);
  border-color: var(--accent-olive-border);
}

.week-quiet-check__tick {
  position: absolute;
  color: var(--accent-ink);
  pointer-events: none;
}

.week-review :is(button, input, select, summary):focus-visible {
  outline: 2px solid var(--ink-1);
  outline-offset: 2px;
}

@media (max-width: 640px) {
  .week-rail {
    width: 100%;
    justify-content: space-between;
  }

  .week-rail__step {
    padding: 0 10px;
    font-size: 0.8rem;
  }

  .week-share__actions {
    flex-direction: column;
    align-items: stretch;
  }

  .week-commitment-form__row {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .week-rail__step,
  .week-checklist-disclosure__chevron {
    transition: none;
    transform: none;
  }
}
</style>
