<script setup>
import { computed, ref } from 'vue';
import { Calendar, Check, Copy, Download, ExternalLink, X } from 'lucide-vue-next';
import { useDialogFocus } from '@/Composables/useDialogFocus';
import {
  buildCalendarBlocks,
  buildGoogleCalendarUrl,
  buildHabitsIcs,
  buildOutlookCalendarUrl,
  resolveCalendarTimeZone,
} from '@/lib/calendarExport';
import { habitWeeklyTarget } from '@/lib/habitSchedule';

const props = defineProps({
  isOpen: { type: Boolean, default: false },
  habits: { type: Array, default: () => [] },
  timeScheduleMap: { type: Object, default: () => ({}) },
  todayDate: { type: String, default: '' },
  timeZone: { type: String, default: '' },
  focusReturnTarget: { type: Object, default: null },
  hasListDraft: Boolean,
});

const emit = defineEmits(['close', 'toast', 'open-habits']);

const copySuccessId = ref(null);
const downloading = ref(false);
const exportError = ref('');

const { dialog: dialogRef, initialFocus: closeBtnRef, keepTabInside } = useDialogFocus(
  () => props.isOpen,
  () => props.focusReturnTarget,
);

const resolvedTimeZone = computed(() => resolveCalendarTimeZone(props.timeZone));

const calendarEvents = computed(() =>
  buildCalendarBlocks({
    habits: props.habits,
    timeScheduleMap: props.timeScheduleMap,
    todayKey: props.todayDate,
  })
);

const skippedWeeklyCount = computed(() => (
  (props.habits || []).filter(h => h && !h.archived && h.isTimed !== false && habitWeeklyTarget(h) !== null).length
));

const downloadIcsFile = async () => {
  if (!calendarEvents.value.length || downloading.value) return;
  downloading.value = true;
  exportError.value = '';
  try {
    const icsContent = await buildHabitsIcs({
      blocks: calendarEvents.value,
      timeZone: resolvedTimeZone.value,
      dtStampDate: props.todayDate,
    });
    const stamp = props.todayDate || new Date().toISOString().slice(0, 10);
    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `habuilt-schedule-${stamp}.ics`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    emit('toast', 'Calendar schedule (.ics) downloaded.');
  } catch {
    exportError.value = 'Could not create the calendar file. Try again.';
  } finally {
    downloading.value = false;
  }
};

const copyEventDetails = async (evt) => {
  try {
    const text = [`${evt.title} (${evt.startTime} - ${evt.endTime}${evt.overnight ? ' next day' : ''}, ${evt.scheduleSummary})`, `Starts ${evt.startDateKey}`, evt.description].filter(Boolean).join('\n');
    await navigator.clipboard.writeText(text);
    copySuccessId.value = evt.id;
    setTimeout(() => {
      copySuccessId.value = null;
    }, 2000);
    emit('toast', 'Block details copied.');
  } catch {
    emit('toast', 'Could not copy block details.');
  }
};
</script>

<template>
  <Teleport to="body">
    <div v-if="isOpen" class="calm-cal-overlay" @click.self="emit('close')">
      <div
        ref="dialogRef"
        class="calm-cal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="calendar-sync-title"
        @keydown.stop
        @keydown.tab="keepTabInside"
        @keydown.escape.prevent="emit('close')"
      >
        <header class="calm-cal-head">
          <div class="calm-cal-title-wrap">
            <span class="calm-cal-icon" aria-hidden="true">
              <Calendar :size="19" />
            </span>
            <div>
              <h2 id="calendar-sync-title" class="calm-cal-title">Calendar export (.ics)</h2>
              <p class="calm-cal-sub">
                Add your timed habits to Google, Outlook, or Apple Calendar.
              </p>
            </div>
          </div>
          <button
            ref="closeBtnRef"
            type="button"
            class="calm-cal-close"
            aria-label="Close Calendar export"
            @click="emit('close')"
          >
            <X :size="18" aria-hidden="true" />
          </button>
        </header>

        <div class="calm-cal-toolbar">
          <div class="calm-cal-meta">
            <span class="calm-cal-pill mono-num">
              {{ calendarEvents.length }} timed habit{{ calendarEvents.length === 1 ? '' : 's' }}
            </span>
            <span class="calm-cal-tz">{{ resolvedTimeZone }}</span>
          </div>
          <button
            id="btn-download-ics"
            type="button"
            class="btn btn--primary-action btn--sm calm-cal-download"
            :disabled="!calendarEvents.length || downloading"
            @click="downloadIcsFile"
          >
            <Download :size="15" aria-hidden="true" />
            <span>{{ downloading ? 'Preparing…' : 'Download .ics' }}</span>
          </button>
        </div>
        <p v-if="hasListDraft" class="calm-cal-draft">This export uses your saved habit list. Save your draft to include changes.</p>
        <p v-if="skippedWeeklyCount > 0" class="calm-cal-draft">
          {{ skippedWeeklyCount }} flexible weekly {{ skippedWeeklyCount === 1 ? 'habit stays' : 'habits stay' }} out of calendar exports because {{ skippedWeeklyCount === 1 ? 'it has' : 'they have' }} no fixed weekdays.
        </p>
        <p v-if="exportError" class="calm-cal-error" role="alert">{{ exportError }}</p>

        <div class="calm-cal-body">
          <div v-if="!calendarEvents.length" class="calm-cal-empty">
            <p class="calm-cal-empty-title">No timed habits on your list yet</p>
            <p class="calm-cal-empty-sub">
              Add a start time to any habit in Habits to export calendar events and 10-minute alerts.
            </p>
            <button
              type="button"
              class="btn btn--secondary btn--sm calm-cal-empty-btn"
              @click="emit('open-habits')"
            >
              {{ hasListDraft ? 'Return to draft' : 'Open Habits' }}
            </button>
          </div>

          <ul v-else class="calm-cal-list">
            <li
              v-for="evt in calendarEvents"
              :key="evt.id"
              :id="`cal-card-${evt.id}`"
              class="calm-cal-card"
            >
              <div class="calm-cal-time mono-num">
                <span class="calm-cal-clock">{{ evt.startTime }} to {{ evt.endTime }}<template v-if="evt.overnight"> next day</template></span>
                <span class="calm-cal-dur">{{ evt.duration }}</span>
              </div>

              <div class="calm-cal-details">
                <div class="calm-cal-card-head">
                  <span class="calm-cal-card-title">{{ evt.title }}</span>
                  <span class="calm-cal-badge">{{ evt.scheduleSummary }}</span>
                  <span v-if="evt.startDateKey > todayDate" class="calm-cal-badge calm-cal-badge--paused">
                    Starts {{ evt.startDateKey }}
                  </span>
                  <span v-if="evt.endsOn" class="calm-cal-badge">
                    Ends {{ evt.endsOn }}
                  </span>
                </div>
                <p v-if="evt.description" class="calm-cal-desc">{{ evt.description }}</p>
                <p v-if="evt.skippedDates.length" class="calm-cal-desc">{{ evt.skippedDates.length }} skipped date{{ evt.skippedDates.length === 1 ? '' : 's' }} included in .ics.</p>
              </div>

              <div class="calm-cal-actions">
                <a
                  v-if="!evt.skippedDates.length"
                  :href="buildGoogleCalendarUrl(evt, resolvedTimeZone)"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn btn--secondary btn--sm calm-cal-link"
                  :aria-label="`Add ${evt.title} to Google Calendar`"
                >
                  <ExternalLink :size="14" aria-hidden="true" />
                  <span>Google</span>
                </a>
                <a
                  :href="buildOutlookCalendarUrl(evt, resolvedTimeZone)"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn btn--secondary btn--sm calm-cal-link"
                  :aria-label="`Add one ${evt.title} event to Outlook Calendar`"
                >
                  <ExternalLink :size="14" aria-hidden="true" />
                  <span>Outlook (once)</span>
                </a>
                <button
                  type="button"
                  class="btn btn--secondary btn--sm calm-cal-copy"
                  :aria-label="`Copy ${evt.title} details`"
                  @click="copyEventDetails(evt)"
                >
                  <Check v-if="copySuccessId === evt.id" :size="15" aria-hidden="true" />
                  <Copy v-else :size="15" aria-hidden="true" />
                </button>
              </div>
            </li>
          </ul>
        </div>

        <footer class="calm-cal-foot">
          <p class="calm-cal-note">
            The .ics file contains recurring events and 10-minute reminders. Import it into your calendar. Later changes in Habuilt need a new export.
          </p>
          <button
            id="btn-calendar-close"
            type="button"
            class="btn btn--secondary btn--sm calm-cal-done"
            @click="emit('close')"
          >
            Close
          </button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.calm-cal-overlay {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: color-mix(in srgb, var(--text-primary) 54%, transparent);
  backdrop-filter: blur(8px);
}

.calm-cal-dialog {
  display: flex;
  flex-direction: column;
  width: min(100%, 680px);
  max-height: 90dvh;
  overflow: hidden;
  border: 1px solid var(--surface-border);
  border-radius: 22px;
  background: var(--page-bg);
  color: var(--text-primary);
  box-shadow: var(--card-elev-2);
}

.calm-cal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 20px;
  border-bottom: 1px solid var(--surface-line);
  background: var(--surface-card);
}

.calm-cal-title-wrap {
  display: flex;
  align-items: center;
  gap: 12px;
}

.calm-cal-icon {
  display: inline-grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--phase-midday) 16%, var(--surface-card));
  color: var(--phase-midday-ink);
  flex-shrink: 0;
}

.calm-cal-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.15rem;
  font-weight: 750;
  letter-spacing: -0.02em;
}

.calm-cal-sub {
  margin: 2px 0 0;
  font-size: 0.85rem;
  color: var(--text-secondary);
}

.calm-cal-close {
  display: inline-grid;
  place-items: center;
  min-width: 44px;
  min-height: 44px;
  border: 1px solid var(--surface-line);
  border-radius: 12px;
  background: var(--page-bg);
  color: var(--text-primary);
  cursor: pointer;
  flex-shrink: 0;
}

.calm-cal-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 12px 20px;
  border-bottom: 1px solid var(--surface-line);
  background: var(--surface-card);
}

.calm-cal-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.calm-cal-pill {
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--surface-line);
  background: var(--page-bg);
  font-size: 0.78rem;
  font-weight: 700;
}

.calm-cal-tz {
  font-size: 0.8rem;
  color: var(--text-secondary);
}

.calm-cal-download {
  min-height: 44px;
}

.calm-cal-body {
  flex: 1;
  overflow-y: auto;
  padding: 18px 20px;
}

.calm-cal-error {
  margin: 0;
  padding: 10px 20px;
  color: var(--danger);
  font-size: 0.875rem;
}

.calm-cal-draft {
  margin: 0;
  padding: 10px 20px;
  color: var(--text-secondary);
  font-size: 0.85rem;
}

.calm-cal-empty {
  display: grid;
  justify-items: start;
  gap: 8px;
  padding: 20px;
  border: 1px solid var(--surface-line);
  border-radius: 16px;
  background: var(--surface-card);
}

.calm-cal-empty-title {
  margin: 0;
  font-weight: 700;
}

.calm-cal-empty-sub {
  margin: 0;
  font-size: 0.88rem;
  color: var(--text-secondary);
}

.calm-cal-empty-btn,
.calm-cal-done {
  min-height: 44px;
}

.calm-cal-list {
  display: grid;
  gap: 10px;
  list-style: none;
  margin: 0;
  padding: 0;
}

.calm-cal-card {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 14px;
  padding: 14px;
  border: 1px solid var(--surface-line);
  border-radius: 16px;
  background: var(--surface-card);
}

.calm-cal-time {
  display: grid;
  gap: 3px;
  min-width: 112px;
}

.calm-cal-clock {
  font-size: 0.84rem;
  font-weight: 700;
}

.calm-cal-dur {
  font-size: 0.76rem;
  color: var(--text-secondary);
}

.calm-cal-card-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.calm-cal-card-title {
  font-size: 0.94rem;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.calm-cal-badge {
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--surface-line);
  background: var(--page-bg);
  color: var(--text-secondary);
  font-size: 0.74rem;
  font-weight: 600;
}

.calm-cal-badge--paused {
  background: color-mix(in srgb, var(--phase-morning) 16%, var(--surface-card));
  color: var(--phase-morning-ink);
}

.calm-cal-desc {
  margin: 4px 0 0;
  font-size: 0.8rem;
  color: var(--text-secondary);
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.calm-cal-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.calm-cal-link,
.calm-cal-copy {
  min-height: 44px;
  text-decoration: none;
  white-space: normal;
}

.calm-cal-copy {
  min-width: 44px;
  padding-inline: 0;
  justify-content: center;
}

.calm-cal-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 20px calc(14px + env(safe-area-inset-bottom, 0px));
  border-top: 1px solid var(--surface-line);
  background: var(--surface-card);
}

.calm-cal-note {
  margin: 0;
  font-size: 0.8rem;
  color: var(--text-secondary);
}

@media (max-width: 640px) {
  .calm-cal-card {
    grid-template-columns: 1fr;
    gap: 10px;
  }

  .calm-cal-actions {
    display: flex;
    flex-wrap: wrap;
  }

  .calm-cal-foot {
    flex-direction: column;
    align-items: stretch;
  }

  .calm-cal-download,
  .calm-cal-done {
    width: 100%;
    justify-content: center;
  }
}

@media (prefers-reduced-motion: reduce) {
  .calm-cal-close,
  .calm-cal-download,
  .calm-cal-link,
  .calm-cal-copy,
  .calm-cal-done {
    transition: none;
  }
}
</style>
