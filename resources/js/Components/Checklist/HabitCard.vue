<script setup>
import { computed, ref } from 'vue';
import {
  Check,
  Clock,
  MessageSquare,
  Info,
  FileText,
  Edit2,
  MoreVertical,
} from 'lucide-vue-next';
import CheckInIndicator from './CheckInIndicator.vue';
import HabitGuidanceCard from './HabitGuidanceCard.vue';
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
  tierDetailExpanded: { type: Boolean, default: false },
  noteOpen: { type: Boolean, default: false },
  noteValue: { type: String, default: '' },
  scheduleFilterMode: { type: String, default: 'scheduled' },
});

const emit = defineEmits([
  'toggle-check',
  'toggle-tier-detail',
  'set-tier',
  'toggle-note',
  'update-note',
  'edit-habit',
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
</script>

<template>
  <div class="habit-card-wrapper">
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
        'mobile-daily__card--up-next': mobileDayIsToday && isUpNext && !isDone,
        'mobile-daily__card--future': mobileDayIsFuture,
        'mobile-daily__card--celebrating': celebratingNow,
        [`mobile-daily__card--cat-${getHabitCategory(habit)}`]: true
      }"
      :style="swipeOffset !== 0 ? { transform: `translateX(${swipeOffset}px)` } : {}"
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
        <span
          v-if="(mobileDayIsToday && isUpNext && !isDone) || (habit.scheduleLabel && scheduleFilterMode === 'all')"
          class="mobile-daily__card-meta"
        >
          <span v-if="mobileDayIsToday && isUpNext && !isDone" class="habit-row__next">
            <Clock class="icon-xs" aria-hidden="true" /> {{ upNextLabel }}
          </span>
          <span v-if="habit.scheduleLabel && scheduleFilterMode === 'all'" class="habit-schedule-badge">
            {{ habit.scheduleLabel }}
          </span>
        </span>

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
          :aria-label="`Habit scoring options for ${habit.name}: +${habit.points} pt, Tier ${tier}`"
          title="Change tier & points"
          @click.stop="emit('toggle-tier-detail')"
        >
          <span>+{{ habit.points }} pt{{ habit.points !== 1 ? 's' : '' }}</span>
          <span class="habit-meta-pill__sep" aria-hidden="true">·</span>
          <span>T{{ tier }}</span>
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
  border-radius: 14px;
}

.mobile-daily__card {
  display: flex !important;
  align-items: flex-start !important;
  gap: 10px !important;
  padding: 6px 10px 6px 8px !important;
  min-height: 56px;
  margin-bottom: 0 !important;
  border: 1px solid #dce1d3 !important;
  border-radius: 14px !important;
  background: #ffffff !important;
  box-shadow: none !important;
  transition: background-color 0.16s ease, border-color 0.16s ease !important;
}

.mobile-daily__card:hover {
  transform: none !important;
  border-color: #aeb8a0 !important;
  box-shadow: none !important;
}

.mobile-daily__card--done {
  background: #f5faea !important;
  border-color: #c5d98a !important;
}

.mobile-daily__card--done .mobile-daily__card-name {
  color: #5a6554 !important;
  text-decoration: line-through;
  text-decoration-color: #9bb556;
}

.mobile-daily__card--up-next {
  background: #f5f8ed !important;
  border-color: #b7cb7b !important;
  border-left: 3px solid #6b8e23 !important;
  animation: none !important;
  box-shadow: none !important;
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
}

.mobile-daily__card-body {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1 1 auto;
  min-width: 0;
  padding-top: 11px;
  padding-bottom: 10px;
}

.habit-row__headline {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
}

.habit-row__time {
  flex: 0 0 3.1rem;
  font-size: 0.78rem;
  font-weight: 600;
  color: #5c6756;
  letter-spacing: 0.01em;
}

.mobile-daily__card-name {
  font-size: 0.9rem !important;
  font-weight: 600 !important;
  color: #0c110d !important;
  line-height: 1.35 !important;
  letter-spacing: -0.01em !important;
  overflow-wrap: anywhere;
}

.mobile-daily__card-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.habit-row__next {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 6px;
  background: #e5efd0;
  color: #2f4219;
  font-size: 0.72rem;
  font-weight: 650;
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
  gap: 5px;
  height: 32px;
  padding: 0 9px;
  margin-right: 2px;
  border-radius: 999px;
  border: 1px solid #e4e6dc;
  background: #f7f8f2;
  color: #3a4338;
  font-size: 0.75rem;
  font-weight: 650;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.habit-meta-pill::after {
  content: '';
  position: absolute;
  inset: -6px 0;
}

.habit-meta-pill:hover,
.habit-meta-pill.is-open {
  background: #eaf1d8;
  border-color: #88a43b;
  color: #0c110d;
}

.habit-meta-pill.is-custom-tier {
  background: #eef4df;
  border-color: #b7cb7b;
  color: #2f4219;
}

.habit-meta-pill__sep {
  opacity: 0.45;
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
  color: #50594b !important;
  box-shadow: none !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  cursor: pointer;
  flex-shrink: 0;
  transform: none !important;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease !important;
}

.habit-action-btn:hover {
  background: #f2f4ec !important;
  border-color: #dce1d3 !important;
  color: #0c110d !important;
  transform: none !important;
}

.habit-note-btn--has {
  background: #eef4df !important;
  border-color: #c5d98a !important;
  color: #2f4219 !important;
  box-shadow: none !important;
}

.habit-note-btn--open {
  background: #d9f27a !important;
  border-color: #88a43b !important;
  color: #0c110d !important;
  box-shadow: none !important;
}

.tier-detail-expand {
  margin-top: 6px;
  padding: 8px;
  border-radius: 10px;
  background: #f7f8f2;
  border: 1px solid #e4e6dc;
}

.habit-note-input {
  margin-top: 6px;
  padding: 10px 12px;
  background: #ffffff;
  border: 1px solid #dce1d3;
  border-radius: 12px;
}

.habit-note-input :deep(.habit-note-guidance) {
  background: #f7f8f2;
  border-color: #e4e6dc;
  color: #3a4338;
}

@media (max-width: 639px) {
  .mobile-daily__card {
    align-items: flex-start !important;
    flex-wrap: wrap;
    padding: 8px 8px 8px 6px !important;
  }

  .mobile-daily__card-body {
    flex: 1 1 calc(100% - 56px);
    padding-top: 6px;
  }

  .habit-row__headline {
    flex-direction: column;
    gap: 2px;
  }

  .habit-row__time {
    flex: none;
    font-size: 0.72rem;
  }

  .mobile-daily__card-right {
    width: 100%;
    justify-content: flex-end;
    padding-top: 2px;
  }

  .habit-meta-pill {
    margin-right: auto;
    margin-left: 44px;
  }
}
</style>
