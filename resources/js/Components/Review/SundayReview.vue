<script setup>
import { ref, computed } from 'vue';
import { Copy, Check, MessageSquare, ChevronDown } from 'lucide-vue-next';

const props = defineProps({
  weeklyReview: { type: Object, required: true },
  saveMessage: { type: String, default: '' },
  saveError: Boolean,
  saveDisabled: Boolean,
  hasUnsavedChanges: Boolean,
  title: { type: String, default: '' },
  shareText: { type: String, default: '' },
  completedSlots: { type: Number, default: 0 },
  missedSlots: { type: Number, default: 0 },
  streakDays: { type: Number, default: 0 },
  weekDays: { type: Array, default: () => [] },
});

const emit = defineEmits([
  'save-review',
  'toast',
]);

const copiedDebrief = ref(false);

const reviewTitle = computed(() => (props.title && props.title.trim()) || 'This week');

const totalSlots = computed(() => props.completedSlots + props.missedSlots);

const keptPercent = computed(() => {
  if (totalSlots.value <= 0) return 0;
  return Math.round((props.completedSlots / totalSlots.value) * 100);
});

const summaryCaption = computed(() => {
  if (totalSlots.value <= 0) return 'No scheduled habits tracked yet this week.';
  return `${props.completedSlots} of ${totalSlots.value} scheduled check-ins kept so far.`;
});

const streakLabel = computed(() => `${props.streakDays} ${props.streakDays === 1 ? 'day' : 'days'}`);

const checklistItems = computed(() => (Array.isArray(props.weeklyReview?.checks) ? props.weeklyReview.checks : []));

const checkedCount = computed(() => checklistItems.value.filter((item) => Boolean(item?.done)).length);

const normalizedDays = computed(() => (Array.isArray(props.weekDays) ? props.weekDays : []));

const dayFillPercent = (day) => {
  if (!day || day.isFuture || !day.scheduled) return 0;
  return Math.round(Math.max(0, Math.min(1, day.completed / day.scheduled)) * 100);
};

const dayAriaLabel = (day) => {
  if (!day) return '';
  if (day.isFuture) return `${day.label} ${day.day}: upcoming`;
  if (!day.scheduled) return `${day.label} ${day.day}: ${day.completed} kept`;
  return `${day.label} ${day.day}: ${day.completed} of ${day.scheduled} kept`;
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
  return `${reviewTitle.value}\nCompleted: ${props.completedSlots}\nMissed: ${props.missedSlots}\nStreak: ${props.streakDays} days`;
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
    <section class="week-summary" aria-labelledby="week-summary-title">
      <div class="week-summary__head">
        <div class="week-summary__title-group">
          <h2 id="week-summary-title">{{ reviewTitle }}</h2>
          <p class="week-summary__caption">{{ summaryCaption }}</p>
        </div>
      </div>

      <template v-if="totalSlots > 0">
        <div
          class="week-summary__bar"
          role="img"
          :aria-label="completedSlots + ' kept and ' + missedSlots + ' missed out of ' + totalSlots + ' scheduled habits'"
        >
          <span
            v-if="keptPercent > 0"
            class="week-summary__kept"
            :style="{ width: `${keptPercent}%` }"
          ></span>
        </div>

        <dl class="week-summary__metrics">
          <div class="week-summary__metric">
            <dt>Rate</dt>
            <dd class="mono-num">{{ keptPercent }}%</dd>
          </div>
          <div class="week-summary__metric">
            <dt>Kept</dt>
            <dd class="mono-num">{{ completedSlots }}</dd>
          </div>
          <div class="week-summary__metric">
            <dt>Missed</dt>
            <dd class="mono-num">{{ missedSlots }}</dd>
          </div>
          <div class="week-summary__metric">
            <dt>Streak</dt>
            <dd class="mono-num">{{ streakLabel }}</dd>
          </div>
        </dl>
      </template>

      <ul
        v-if="normalizedDays.length"
        class="week-summary__days"
        aria-label="Daily check-in breakdown for this week"
      >
        <li
          v-for="day in normalizedDays"
          :key="day.date"
          class="week-summary__day"
          :class="{
            'week-summary__day--today': day.isToday,
            'week-summary__day--future': day.isFuture,
            'week-summary__day--kept': !day.isFuture && day.completed > 0,
          }"
          :aria-label="dayAriaLabel(day)"
        >
          <span class="week-summary__day-name">{{ day.label }}</span>
          <span class="week-summary__day-date mono-num">{{ day.day }}</span>
          <span class="week-summary__day-meter" aria-hidden="true">
            <span
              v-if="!day.isFuture && day.completed > 0"
              class="week-summary__day-fill"
              :style="{ width: `${dayFillPercent(day)}%` }"
            ></span>
          </span>
          <span class="week-summary__day-ratio mono-num">
            {{ day.isFuture ? '—' : `${day.completed}/${day.scheduled}` }}
          </span>
        </li>
      </ul>
    </section>

    <section class="week-card" aria-labelledby="week-notes-title">
      <div class="week-card__head">
        <h2 id="week-notes-title">Private notes</h2>
        <p class="week-review__muted">Use what you noticed to plan next week.</p>
      </div>

      <div class="week-review__notes">
        <label class="week-field">
          <span class="week-field__label">What went well?</span>
          <textarea
            v-model="weeklyReview.reflections.wins"
            rows="3"
            placeholder="A win, streak, or routine that felt easy..."
            :readonly="saveDisabled"
          ></textarea>
        </label>
        <label class="week-field">
          <span class="week-field__label">What got in the way?</span>
          <textarea
            v-model="weeklyReview.reflections.misses"
            rows="3"
            placeholder="Time, energy, or an unexpected schedule shift..."
            :readonly="saveDisabled"
          ></textarea>
        </label>
        <label class="week-field">
          <span class="week-field__label">How did the week feel?</span>
          <textarea
            v-model="weeklyReview.reflections.healthCheck"
            rows="3"
            placeholder="Pace, sleep quality, stress, or focus..."
            :readonly="saveDisabled"
          ></textarea>
        </label>
        <label class="week-field">
          <span class="week-field__label">What will you try next week?</span>
          <textarea
            v-model="weeklyReview.reflections.nextWeekFocus"
            rows="3"
            placeholder="One small adjustment to test on Monday..."
            :readonly="saveDisabled"
          ></textarea>
        </label>
      </div>

      <details v-if="checklistItems.length" class="week-checklist-disclosure">
        <summary class="week-checklist-disclosure__trigger">
          <span class="week-checklist-disclosure__title">Reflection checklist</span>
          <span class="week-checklist-disclosure__meta">
            <span class="week-checklist-disclosure__count mono-num">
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
          @click="copyWhatsAppDebrief"
        >
          <Check v-if="copiedDebrief" :size="16" aria-hidden="true" />
          <Copy v-else :size="16" aria-hidden="true" />
          <span>{{ copiedDebrief ? 'Copied' : 'Copy summary' }}</span>
        </button>
        <button
          id="sunday-share-whatsapp-btn"
          type="button"
          class="week-review__button"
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
  border: 1px solid var(--wr-summary-border);
  border-radius: var(--wr-radius-panel);
  background: var(--wr-summary-bg);
}

.week-summary__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem 1rem;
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
  position: relative;
  height: 12px;
  margin-top: 1.15rem;
  border-radius: 999px;
  background: var(--wr-track);
  overflow: hidden;
}

.week-summary__kept {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--wr-kept);
}

.week-summary__metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.85rem 1.25rem;
  margin: 1.1rem 0 0;
}

.week-summary__metric {
  display: grid;
  gap: 0.15rem;
  min-width: 0;
}

.week-summary__metric dt {
  color: var(--wr-muted);
  font-size: 0.8125rem;
  font-weight: 550;
}

.week-summary__metric dd {
  margin: 0;
  font-size: 1.45rem;
  font-weight: 750;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}

.week-summary__days {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 0.45rem;
  list-style: none;
  margin: 1.25rem 0 0;
  padding: 1rem 0 0;
  border-top: 1px solid var(--wr-summary-border);
}

.week-summary__day {
  display: grid;
  justify-items: center;
  gap: 0.22rem;
  padding: 0.55rem 0.25rem;
  border-radius: var(--wr-radius-control);
  background: var(--wr-day-bg);
  text-align: center;
  min-width: 0;
}

.week-summary__day--kept {
  background: var(--wr-day-kept);
}

.week-summary__day--today {
  background: var(--wr-day-today);
}

.week-summary__day--future {
  opacity: 0.65;
}

.week-summary__day-name {
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--wr-muted);
}

.week-summary__day--today .week-summary__day-name {
  color: var(--wr-ink);
}

.week-summary__day-date {
  font-size: 0.95rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
}

.week-summary__day-meter {
  width: 72%;
  height: 4px;
  margin-top: 0.1rem;
  border-radius: 999px;
  background: var(--wr-track);
  overflow: hidden;
}

.week-summary__day-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--wr-kept);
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
  min-width: 0;
}

.week-review__notes {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.95rem 1rem;
  margin-top: 1.1rem;
}

.week-field {
  display: grid;
  gap: 0.4rem;
  min-width: 0;
}

.week-field__label {
  font-size: 0.875rem;
  font-weight: 650;
  color: var(--wr-ink);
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

.week-review :is(button, textarea, summary, input):focus-visible {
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
}

@media (prefers-reduced-motion: reduce) {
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
