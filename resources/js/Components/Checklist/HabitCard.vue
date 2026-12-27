<script setup>
import { computed, ref } from 'vue';
import {
  Check,
  Clock,
  Info,
  FileText,
  Edit2,
  MoreVertical,
} from 'lucide-vue-next';
import CheckInIndicator from './CheckInIndicator.vue';
import HabitGuidanceCard from './HabitGuidanceCard.vue';
import { resolveCategoryAppearance } from '@/lib/categoryAppearance';
import {
  formatHabitTargetSummary,
  formatProgressValue,
  formatRowProgressText,
  habitFloorLabel,
  habitFloorPoints,
  habitFloorValue,
  habitHasFloor,
  habitStepValue,
  habitTargetValue,
  habitUnitLabel,
  isQuantitativeHabit,
} from '@/lib/habitTracking';
import { useAudioHapticFeedback } from '../../Composables/useAudioHapticFeedback.js';

const props = defineProps({
  habit: { type: Object, required: true },
  mobileDay: { type: Number, required: true },
  mobileDayIsToday: { type: Boolean, default: true },
  mobileDayIsFuture: { type: Boolean, default: false },
  isUpNext: { type: Boolean, default: false },
  upNextInfo: { type: Object, default: null },
  isDone: { type: Boolean, default: false },
  isPending: { type: Boolean, default: false },
  tier: { type: Number, default: 1 },
  tierDescriptions: { type: Array, default: () => [] },
  tierColorClass: { type: Function, required: true },
  getHabitCategory: { type: Function, required: true },
  getCategoryMeta: { type: Function, default: null },
  tierDetailExpanded: { type: Boolean, default: false },
  noteOpen: { type: Boolean, default: false },
  noteValue: { type: String, default: '' },
  scheduleFilterMode: { type: String, default: 'scheduled' },
  todayDate: { type: String, default: '' },
  weeklyProgress: { type: Function, default: null },
  checkInRow: { type: Object, default: null },
  stackAnchor: { type: Object, default: null },
  stackDepth: { type: Number, default: 0 },
});

const emit = defineEmits([
  'toggle-check',
  'toggle-tier-detail',
  'set-tier',
  'toggle-note',
  'update-note',
  'edit-habit',
  'step-progress',
  'log-floor',
  'log-full',
]);

import { gsap } from 'gsap';

const cardRef = ref(null);
const { triggerCelebrationFeedback } = useAudioHapticFeedback();

// Silky micro-celebration ripple
const celebratingNow = ref(false);

// ── SWIPE-TO-COMPLETE GESTURE ENGINE ──
let touchStartX = 0;
let touchStartY = 0;
let isHorizontalDrag = false;
const swipeOffset = ref(0);
const isSwiping = ref(false);

const onCardTouchStart = (e) => {
  if (e.touches && e.touches.length === 1) {
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
    isHorizontalDrag = false;
    isSwiping.value = false;
    swipeOffset.value = 0;
  }
};

const onCardTouchMove = (e) => {
  if (!e.touches || e.touches.length !== 1) return;
  const deltaX = e.touches[0].clientX - touchStartX;
  const deltaY = e.touches[0].clientY - touchStartY;

  if (!isHorizontalDrag) {
    if (Math.abs(deltaX) > 12 && Math.abs(deltaX) > Math.abs(deltaY) * 1.4) {
      isHorizontalDrag = true;
      isSwiping.value = true;
    }
  }

  if (isHorizontalDrag) {
    if (deltaX > 0) {
      swipeOffset.value = Math.min(85, deltaX * 0.7);
    } else {
      swipeOffset.value = Math.max(-85, deltaX * 0.7);
    }
  }
};

const onCardTouchEnd = () => {
  if (isHorizontalDrag) {
    const finalOffset = swipeOffset.value;
    if (finalOffset > 50) {
      if (!props.isDone) {
        handleCheckToggle();
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          navigator.vibrate([15, 30]);
        }
      }
    } else if (finalOffset < -50) {
      emit('toggle-tier-detail');
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(12);
      }
    }
  }

  if (swipeOffset.value !== 0 && cardRef.value) {
    gsap.to(cardRef.value, {
      x: 0,
      duration: 0.28,
      ease: 'back.out(2)',
      onComplete: () => {
        swipeOffset.value = 0;
        isSwiping.value = false;
        isHorizontalDrag = false;
      }
    });
  } else {
    swipeOffset.value = 0;
    isSwiping.value = false;
    isHorizontalDrag = false;
  }
};

const handleCheckToggle = () => {
  if (props.isPending) return;
  const motionOk = typeof window === 'undefined' || !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!props.isDone) {
    celebratingNow.value = true;
    triggerCelebrationFeedback();
    if (motionOk && cardRef.value) {
      const checkBtn = cardRef.value.querySelector('.mobile-daily__card-check');
      if (checkBtn) {
        gsap.fromTo(checkBtn,
          { scale: 0.65, rotate: -15 },
          { scale: 1, rotate: 0, duration: 0.35, ease: 'back.out(2.5)' }
        );
      }
      gsap.fromTo(cardRef.value,
        { scale: 0.98 },
        { scale: 1, duration: 0.28, ease: 'power2.out' }
      );
    }
    setTimeout(() => {
      celebratingNow.value = false;
    }, 600);
  }
  emit('toggle-check');
};

const handleCardClick = () => {
  // If user was swiping, don't trigger regular click
  if (isHorizontalDrag || Math.abs(swipeOffset.value) > 10) return;
  handleCheckToggle();
};

const parsedHabitLabel = computed(() => {
  const raw = String(props.habit?.name || '').trim();
  const match = raw.match(/^(\d{1,2}:\d{2})\s+(.+)$/);
  if (!match) {
    return { time: '', title: raw };
  }
  return { time: match[1], title: match[2] };
});

const upNextLabel = computed(() => {
  const badge = props.upNextInfo?.badgeText || 'Up next';
  if (parsedHabitLabel.value.time && badge.includes(parsedHabitLabel.value.time)) {
    return 'Next';
  }
  return badge;
});

const isQuant = computed(() => isQuantitativeHabit(props.habit));
const hasFloor = computed(() => habitHasFloor(props.habit));
const rowTier = computed(() => String(props.checkInRow?.completion_tier || '').toLowerCase());
const isPartialRow = computed(() => rowTier.value === 'partial' && Number(props.checkInRow?.progress_value) > 0);
const isFloorRow = computed(() => props.isDone && rowTier.value === 'floor');
const rowProgressSummary = computed(() => formatRowProgressText(props.habit, props.checkInRow));
const targetSummary = computed(() => formatHabitTargetSummary(props.habit));
const displayPoints = computed(() => {
  if (isFloorRow.value) return Math.max(1, Number(props.checkInRow?.points) || habitFloorPoints(props.habit));
  return Math.max(1, Number(props.habit?.points) || 1);
});
const stepLabel = computed(() => `+${formatProgressValue(habitStepValue(props.habit))} ${habitUnitLabel(props.habit)}`);
const floorChipLabel = computed(() => {
  const floorVal = habitFloorValue(props.habit);
  if (floorVal !== null) return `Floor (${formatProgressValue(floorVal)} ${habitUnitLabel(props.habit)})`;
  const lbl = habitFloorLabel(props.habit);
  return lbl ? `Floor · ${lbl}` : 'Floor';
});

const categoryVisual = computed(() => {
  const catId = props.getHabitCategory(props.habit);
  const meta = typeof props.getCategoryMeta === 'function' ? props.getCategoryMeta(catId) : null;
  return resolveCategoryAppearance(catId, meta);
});

const cardDynamicStyle = computed(() => ({
  '--row-accent': categoryVisual.value.accentVar,
  '--row-ink': categoryVisual.value.inkVar,
  ...(swipeOffset.value !== 0 ? { transform: `translateX(${swipeOffset.value}px)` } : {}),
}));
</script>

<template>
  <div class="habit-card-wrapper" :class="{ 'habit-card-wrapper--stacked': stackDepth > 0 }">
    <!-- Swipe action background reveals -->
    <div
      v-if="isSwiping"
      class="habit-card-swipe-reveal"
      :class="{
        'habit-card-swipe-reveal--right': swipeOffset > 0,
        'habit-card-swipe-reveal--left': swipeOffset < 0
      }"
    >
      <span v-if="swipeOffset > 0" class="habit-card-swipe-label">
        <Check class="icon-sm" /> Complete
      </span>
      <span v-else class="habit-card-swipe-label">
        <MoreVertical class="icon-sm" /> Tiers &amp; Notes
      </span>
    </div>

    <div
      ref="cardRef"
      class="mobile-daily__card"
      :class="{
        'mobile-daily__card--done': isDone,
        'mobile-daily__card--partial': isPartialRow,
        'mobile-daily__card--floor': isFloorRow,
        'mobile-daily__card--up-next': mobileDayIsToday && isUpNext && !isDone,
        'mobile-daily__card--future': mobileDayIsFuture,
        'mobile-daily__card--celebrating': celebratingNow,
        [`mobile-daily__card--cat-${categoryVisual.id}`]: true
      }"
      :style="cardDynamicStyle"
      @touchstart.passive="onCardTouchStart"
      @touchmove.passive="onCardTouchMove"
      @touchend="onCardTouchEnd"
      @click="handleCardClick"
    >
      <!-- 44×44px Accessible Isolated Check Target -->
      <button
        type="button"
        class="mobile-daily__card-check-btn"
        :class="{ 'mobile-daily__card-check-btn--done': isDone }"
        @click.stop="handleCheckToggle"
        :aria-pressed="isDone"
        :aria-label="isDone ? 'Undo check-in for ' + habit.name : 'Mark kept: ' + habit.name"
        :disabled="isPending"
      >
        <span class="mobile-daily__card-check" aria-hidden="true">
          <span v-if="isPending" class="mobile-daily__spinner">…</span>
          <CheckInIndicator v-else :kept="isDone" />
        </span>
      </button>

      <!-- Habit Body Info -->
      <div class="mobile-daily__card-body">
        <div class="habit-row__headline">
          <span v-if="parsedHabitLabel.time" class="habit-row__time mono-num">{{ parsedHabitLabel.time }}</span>
          <span class="mobile-daily__card-name">{{ parsedHabitLabel.title }}</span>
        </div>
        <span class="mobile-daily__card-meta">
          <span class="habit-category-pill">{{ categoryVisual.label }}</span>
          <span v-if="mobileDayIsToday && isUpNext && !isDone" class="habit-row__next">
            <Clock class="icon-xs" aria-hidden="true" /> {{ upNextLabel }}
          </span>
          <span v-if="habit.scheduleLabel && scheduleFilterMode === 'all'" class="habit-schedule-badge">
            {{ habit.scheduleLabel }}
          </span>
          <span v-if="isFloorRow" class="habit-schedule-badge habit-schedule-badge--floor mono-num">
            {{ rowProgressSummary || 'Floor kept' }}
          </span>
          <span v-else-if="isPartialRow" class="habit-schedule-badge habit-schedule-badge--partial mono-num">
            {{ rowProgressSummary }}
          </span>
          <span v-else-if="isQuant && targetSummary" class="habit-schedule-badge mono-num">
            {{ rowProgressSummary || targetSummary }}
          </span>
          <span v-if="weeklyProgress?.(habit)" class="habit-schedule-badge habit-schedule-badge--weekly">
            {{ weeklyProgress(habit).quotaMet
              ? `Goal met (${weeklyProgress(habit).keptThisWeek}/${weeklyProgress(habit).effectiveTarget})`
              : `${weeklyProgress(habit).keptThisWeek}/${weeklyProgress(habit).effectiveTarget} this week` }}
          </span>
          <span v-if="stackAnchor" class="habit-schedule-badge habit-schedule-badge--stack">
            After {{ stackAnchor.parentName }}<template v-if="stackAnchor.contextLabel"> ({{ stackAnchor.contextLabel }})</template>
          </span>
          <span v-if="scheduleFilterMode === 'all' && habit.startsOn && todayDate && habit.startsOn > todayDate" class="habit-schedule-badge">
            Starts {{ habit.startsOn }}
          </span>
          <span v-else-if="scheduleFilterMode === 'all' && habit.endsOn && todayDate && habit.endsOn < todayDate" class="habit-schedule-badge">
            Ended {{ habit.endsOn }}
          </span>
          <span v-else-if="mobileDayIsToday && scheduleFilterMode === 'all' && habit.pausedUntil > todayDate" class="habit-schedule-badge">
            Paused until {{ habit.pausedUntil }}
          </span>
          <span v-else-if="mobileDayIsToday && scheduleFilterMode === 'all' && habit.skippedDates?.includes(todayDate)" class="habit-schedule-badge">
            Skipped today
          </span>
        </span>

        <div
          v-if="isPartialRow && isQuant"
          class="habit-progress-wrap"
        >
          <progress
            class="habit-progress-meter"
            :max="habitTargetValue(habit) || 1"
            :value="Math.max(0, Number(checkInRow?.progress_value) || 0)"
            :aria-label="`Progress for ${habit.name}`"
          />
        </div>

        <div
          v-if="!mobileDayIsFuture && ((isQuant || hasFloor) && !isDone || isFloorRow)"
          class="habit-quick-actions"
          role="group"
          :aria-label="`Quick actions for ${parsedHabitLabel.title}`"
          @click.stop
        >
          <template v-if="!isDone && isQuant">
            <button
              type="button"
              class="habit-quick-chip habit-quick-chip--step mono-num"
              :disabled="isPending"
              @click.stop="emit('step-progress')"
            >
              {{ stepLabel }}
            </button>
            <button
              v-if="hasFloor"
              type="button"
              class="habit-quick-chip habit-quick-chip--floor"
              :disabled="isPending"
              @click.stop="emit('log-floor')"
            >
              {{ floorChipLabel }}
            </button>
            <button
              type="button"
              class="habit-quick-chip habit-quick-chip--full"
              :disabled="isPending"
              @click.stop="emit('log-full')"
            >
              Full
            </button>
          </template>
          <button
            v-else-if="!isDone && hasFloor"
            type="button"
            class="habit-quick-chip habit-quick-chip--floor"
            :disabled="isPending"
            @click.stop="emit('log-floor')"
          >
            {{ floorChipLabel }}
          </button>
          <button
            v-else-if="isFloorRow"
            type="button"
            class="habit-quick-chip habit-quick-chip--full"
            :disabled="isPending"
            @click.stop="emit('log-full')"
          >
            Upgrade to full
          </button>
        </div>

        <!-- Tier Detail Expandable Selector -->
        <div v-if="tierDetailExpanded" class="tier-detail-expand" @click.stop>
          <div
            v-for="t in 4"
            :key="'td-' + t"
            class="tier-detail-row"
            :class="{ 'tier-detail-row--current': tier === t }"
          >
            <span class="tier-detail-label" :class="tierColorClass(t)">T{{ t }}</span>
            <span class="tier-detail-desc">{{ tierDescriptions[t - 1] }}</span>
            <button
              v-if="tier !== t"
              type="button"
              class="tier-detail-set"
              @click.stop="emit('set-tier', t)"
            >
              Set
            </button>
            <Check v-else class="icon-xs tier-detail-active" />
          </div>
        </div>
      </div>

      <!-- Right Meta: Points & Isolated Action Buttons -->
      <div class="mobile-daily__card-right" @click.stop>
        <button
          type="button"
          class="habit-meta-pill mono-num"
          :class="{ 'is-custom-tier': tier > 1, 'is-open': tierDetailExpanded }"
          :aria-expanded="tierDetailExpanded"
          :aria-label="`Habit scoring options for ${habit.name}: +${displayPoints} pt, Tier ${tier}`"
          title="Change tier & points"
          @click.stop="emit('toggle-tier-detail')"
        >
          <span>+{{ displayPoints }} pt{{ displayPoints !== 1 ? 's' : '' }}</span>
          <span class="habit-meta-pill__tier">T{{ tier }}</span>
        </button>

        <button
          type="button"
          class="habit-action-btn habit-card-edit"
          :aria-label="'Edit habit: ' + habit.name"
          title="Edit habit"
          @click.stop="emit('edit-habit', habit)"
        >
          <Edit2 class="icon-sm" aria-hidden="true" />
        </button>

        <!-- Notes and instructions -->
        <button
          type="button"
          class="habit-action-btn habit-note-btn"
          :class="{
            'habit-note-btn--has': !!noteValue,
            'habit-note-btn--open': noteOpen,
            'habit-note-btn--hint': !!habit.hint
          }"
          @click.stop="emit('toggle-note')"
          :title="habit.hint ? 'View instructions & daily note' : 'Habit options & notes'"
          :aria-label="'Instructions and notes for ' + habit.name"
        >
          <Info v-if="habit.hint && !noteValue" class="icon-sm habit-note-btn__icon" />
          <FileText v-else-if="noteValue" class="icon-sm habit-note-btn__icon" />
          <MoreVertical v-else class="icon-sm habit-note-btn__icon" />
        </button>
      </div>
    </div>

    <!-- Habit Note Input & Guidance Drawer -->
    <div v-if="noteOpen" class="habit-note-input" @click.stop>
      <HabitGuidanceCard :hint="habit.hint" />
      <textarea
        :value="noteValue"
        @input="emit('update-note', $event.target.value)"
        rows="2"
        :aria-label="'Private note for ' + habit.name"
        placeholder="Private note"
      ></textarea>
    </div>
  </div>
</template>

<style scoped>
.habit-card-wrapper {
  border-radius: 16px;
}

.mobile-daily__card {
  display: flex !important;
  align-items: flex-start !important;
  gap: 8px !important;
  padding: 8px 12px 8px 8px !important;
  min-height: 60px;
  margin-bottom: 0 !important;
  border: 1.5px solid color-mix(in srgb, var(--row-accent, var(--surface-line)) 28%, var(--surface-line)) !important;
  border-radius: 16px !important;
  background: color-mix(in srgb, var(--row-accent, var(--surface-card)) 6%, var(--surface-card)) !important;
  box-shadow: none !important;
  transition: background-color 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease, transform 0.14s var(--spring-smooth) !important;
}

.mobile-daily__card:hover {
  transform: translateY(-1px) !important;
  border-color: color-mix(in srgb, var(--row-accent, var(--surface-line)) 58%, var(--surface-line)) !important;
  background: color-mix(in srgb, var(--row-accent, var(--surface-card)) 10%, var(--surface-card)) !important;
  box-shadow: var(--card-elev-1) !important;
}

.mobile-daily__card:active {
  transform: scale(0.992) !important;
}

.mobile-daily__card--done {
  background: color-mix(in srgb, var(--row-accent, var(--accent)) 8%, var(--surface-wash)) !important;
  border-color: color-mix(in srgb, var(--tier-full) 34%, var(--surface-line)) !important;
}

.mobile-daily__card--done .mobile-daily__card-name {
  color: var(--text-secondary) !important;
  text-decoration: line-through;
  text-decoration-color: color-mix(in srgb, var(--row-accent, var(--semantic-success)) 55%, var(--surface-line));
}

.mobile-daily__card--up-next {
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--row-accent, var(--tier-light)) 14%, var(--surface-card)),
    color-mix(in srgb, var(--accent) 24%, var(--surface-card))
  ) !important;
  border-color: color-mix(in srgb, var(--row-accent, var(--tier-light)) 52%, var(--surface-line)) !important;
}

.mobile-daily__card-check-btn {
  width: 44px;
  height: 44px;
  min-width: 44px;
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 10px;
  background: transparent;
  padding: 0;
  flex-shrink: 0;
  cursor: pointer;
  transition: transform 0.12s var(--spring-smooth);
}

.mobile-daily__card-check-btn:active:not(:disabled) {
  transform: scale(0.92);
}

.mobile-daily__card-body {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1 1 auto;
  min-width: 0;
  padding-top: 8px;
  padding-bottom: 8px;
}

.habit-row__headline {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}

.habit-row__time {
  flex: 0 0 3.1rem;
  font-size: 0.78rem;
  font-weight: 650;
  color: var(--text-secondary);
  letter-spacing: 0.01em;
}

.mobile-daily__card-name {
  font-size: 0.92rem !important;
  font-weight: 650 !important;
  color: var(--text-primary) !important;
  line-height: 1.35 !important;
  letter-spacing: -0.01em !important;
  overflow-wrap: anywhere;
}

.mobile-daily__card-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.habit-category-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--row-accent, var(--cat-ops)) 14%, var(--surface-card));
  color: var(--row-ink, var(--text-primary));
  font-size: 0.72rem;
  font-weight: 700;
}

.habit-row__next {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--tier-light) 18%, var(--surface-card));
  color: var(--tier-light-ink);
  font-size: 0.72rem;
  font-weight: 700;
}

.habit-schedule-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--surface-wash);
  color: var(--text-secondary);
  font-size: 0.72rem;
  font-weight: 650;
}

.habit-schedule-badge--weekly {
  background: color-mix(in srgb, var(--tier-solid) 14%, var(--surface-card));
  border: 1px solid color-mix(in srgb, var(--tier-solid) 38%, var(--surface-border));
  color: var(--text-primary);
}

.habit-schedule-badge--stack {
  background: color-mix(in srgb, var(--cat-rest) 12%, var(--surface-card));
  border: 1px solid color-mix(in srgb, var(--cat-rest) 34%, var(--surface-border));
  color: var(--text-primary);
}

.habit-card-wrapper--stacked {
  padding-inline-start: 0.9rem;
  border-inline-start: 2px solid color-mix(in srgb, var(--cat-rest) 38%, var(--surface-border));
}

.habit-schedule-badge--partial {
  background: color-mix(in srgb, var(--tier-solid) 16%, var(--surface-card));
  border: 1px solid color-mix(in srgb, var(--tier-solid) 42%, var(--surface-border));
  color: var(--tier-solid-ink);
}

.habit-schedule-badge--floor {
  background: color-mix(in srgb, var(--tier-light) 18%, var(--surface-card));
  border: 1px solid color-mix(in srgb, var(--tier-light) 44%, var(--surface-border));
  color: var(--tier-light-ink);
}

.mobile-daily__card--partial {
  border-color: color-mix(in srgb, var(--tier-solid) 46%, var(--surface-line)) !important;
  background: color-mix(in srgb, var(--tier-solid) 7%, var(--surface-card)) !important;
}

.mobile-daily__card--floor {
  border-color: color-mix(in srgb, var(--tier-light) 46%, var(--surface-line)) !important;
  background: color-mix(in srgb, var(--tier-light) 10%, var(--surface-card)) !important;
}

.habit-progress-wrap {
  margin-top: 2px;
}

.habit-progress-meter {
  appearance: none;
  display: block;
  width: 100%;
  height: 5px;
  overflow: hidden;
  border: 0;
  border-radius: 999px;
  background: var(--surface-wash);
}

.habit-progress-meter::-webkit-progress-bar {
  border-radius: inherit;
  background: var(--surface-wash);
}

.habit-progress-meter::-webkit-progress-value {
  border-radius: inherit;
  background: linear-gradient(90deg, var(--tier-light), var(--tier-solid));
}

.habit-progress-meter::-moz-progress-bar {
  border-radius: inherit;
  background: linear-gradient(90deg, var(--tier-light), var(--tier-solid));
}

.habit-quick-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
}

.habit-quick-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--surface-border);
  border-radius: 999px;
  background: var(--page-bg);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 650;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease, transform 0.12s var(--spring-smooth);
}

.habit-quick-chip--step {
  border-color: color-mix(in srgb, var(--tier-solid) 48%, var(--surface-border));
  background: color-mix(in srgb, var(--tier-solid) 12%, var(--surface-card));
  color: var(--tier-solid-ink);
}

.habit-quick-chip--floor {
  border-color: color-mix(in srgb, var(--tier-light) 50%, var(--surface-border));
  background: color-mix(in srgb, var(--tier-light) 15%, var(--surface-card));
  color: var(--tier-light-ink);
}

.habit-quick-chip--full {
  border-color: color-mix(in srgb, var(--tier-full) 44%, var(--surface-border));
  background: color-mix(in srgb, var(--accent) 42%, var(--surface-card));
  color: var(--text-primary);
}

.habit-quick-chip:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.mobile-daily__card-right {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  margin-left: auto;
}

.habit-meta-pill {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 12px;
  margin-right: 4px;
  border-radius: 999px;
  border: 1px solid var(--surface-border);
  background: var(--page-bg);
  color: var(--text-secondary);
  font-size: 0.75rem;
  font-weight: 650;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease, transform 0.12s var(--spring-smooth);
}

.habit-meta-pill:hover,
.habit-meta-pill.is-open {
  background: color-mix(in srgb, var(--row-accent, var(--accent)) 18%, var(--surface-card));
  border-color: color-mix(in srgb, var(--row-accent, var(--semantic-success)) 48%, var(--surface-border));
  color: var(--text-primary);
}

.habit-meta-pill:active {
  transform: scale(0.96);
}

.habit-meta-pill.is-custom-tier {
  background: color-mix(in srgb, var(--accent) 42%, var(--surface-card));
  border-color: color-mix(in srgb, var(--semantic-success) 40%, var(--surface-line));
  color: var(--text-primary);
}

.habit-meta-pill__tier {
  padding-left: 8px;
  border-left: 1px solid var(--surface-line);
}

.habit-action-btn {
  width: 44px !important;
  height: 44px !important;
  min-width: 44px !important;
  min-height: 44px !important;
  padding: 0 !important;
  border: 1px solid transparent !important;
  border-radius: 10px !important;
  background: transparent !important;
  color: var(--text-secondary) !important;
  box-shadow: none !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease, transform 0.12s var(--spring-smooth) !important;
}

.habit-action-btn:hover {
  background: var(--surface-wash) !important;
  border-color: var(--surface-line) !important;
  color: var(--text-primary) !important;
}

.habit-action-btn:active {
  transform: scale(0.94) !important;
}

.habit-note-btn--has {
  background: color-mix(in srgb, var(--row-accent, var(--accent)) 16%, var(--surface-card)) !important;
  border-color: color-mix(in srgb, var(--row-accent, var(--semantic-success)) 38%, var(--surface-line)) !important;
  color: var(--row-ink, var(--text-primary)) !important;
}

.habit-note-btn--open {
  background: var(--accent) !important;
  border-color: color-mix(in srgb, var(--semantic-success) 50%, var(--surface-line)) !important;
  color: var(--text-primary) !important;
}

.tier-detail-expand {
  margin-top: 8px;
  padding: 8px;
  border-radius: 10px;
  background: var(--page-bg);
  border: 1px solid var(--surface-border);
}

.habit-note-input {
  margin-top: 8px;
  padding: 12px;
  background: var(--surface-card);
  border: 1px solid var(--surface-line);
  border-radius: 12px;
}

.habit-note-input :deep(.habit-note-guidance) {
  background: var(--page-bg);
  border-color: var(--surface-border);
  color: var(--text-secondary);
}

.mobile-daily__card button:focus-visible {
  outline: 2px solid var(--semantic-success);
  outline-offset: 2px;
}

@media (max-width: 639px) {
  .mobile-daily__card {
    align-items: flex-start !important;
    flex-wrap: wrap;
    padding: 8px !important;
  }

  .mobile-daily__card-body {
    flex: 1 1 calc(100% - 56px);
    padding-top: 8px;
  }

  .habit-row__headline {
    flex-direction: column;
    gap: 4px;
  }

  .habit-row__time {
    flex: none;
    font-size: 0.72rem;
  }

  .mobile-daily__card-right {
    width: 100%;
    justify-content: flex-end;
    padding-top: 4px;
  }

  .habit-meta-pill {
    margin-right: auto;
    margin-left: 44px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .mobile-daily__card,
  .mobile-daily__card-check-btn,
  .habit-meta-pill,
  .habit-action-btn {
    transition: none !important;
  }
}
</style>
