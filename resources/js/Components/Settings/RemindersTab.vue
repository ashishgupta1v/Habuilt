<script setup>
import { inject } from 'vue';
import {
  Bell,
  Check,
  RotateCcw,
} from 'lucide-vue-next';
import { SETTINGS_CTX_KEY } from './settingsContext';

const {
  REMINDER_OFFSET_OPTIONS,
  deliveryChannelLabel,
  handleSaveReminderRules,
  nextAlertCopy,
  quietHoursInvalid,
  reminderBlocked,
  reminderDeviceLabel,
  reminderDraft,
  reminderDraftDirty,
  remindersOn,
  deviceEnvironment,
  exactAlarmState,
  iosInstallNeeded,
  nextReminderPreview,
  notificationsSupported,
  reminderPrefsError,
  reminderPrefsSaving,
  reminderTestMessage,
  reminderTestPending,
  webPushState,
  emit,
} = inject(SETTINGS_CTX_KEY);
</script>

<template>
<section class="pset-pane" aria-labelledby="habuilt-reminders-title">
  <div class="pset-panel">
    <div class="pset-panel__head">
      <div>
        <h4 id="habuilt-reminders-title" class="pset-h4">Habit reminders</h4>
        <p class="pset-muted">Set reminders for the start times saved on your Habits list.</p>
      </div>
      <div class="pset-reminder-badges">
        <span class="pset-tag">{{ reminderDeviceLabel }}</span>
        <span class="pset-status-pill" :class="{ 'pset-status-pill--active': remindersOn }">
          {{ !notificationsSupported ? 'Unavailable' : reminderBlocked ? 'Blocked' : remindersOn ? 'On' : 'Paused' }}
        </span>
      </div>
    </div>

    <div class="pset-panel__row" aria-live="polite">
      <p v-if="!notificationsSupported && iosInstallNeeded" class="pset-muted">
        On iPhone or iPad, use Share and Add to Home Screen, then check reminder availability in the installed app.
      </p>
      <p v-else-if="!notificationsSupported" class="pset-muted">
        Notifications are not supported in this browser or device view.
      </p>
      <p v-else-if="reminderBlocked" class="pset-muted">
        Notifications are blocked. Allow notifications for Habuilt in {{ deviceEnvironment === 'android-app' ? 'Android App notifications' : 'browser site settings' }}, then tap Recheck status.
      </p>
      <p v-else class="pset-muted">
        {{ remindersOn ? 'Reminders are enabled on this device.' : 'Reminders are off on this device.' }}
      </p>
    </div>
    <p v-if="notificationsSupported && !reminderBlocked && deviceEnvironment !== 'android-app'" class="pset-muted">
      <template v-if="webPushState?.subscribed">
        Web Push is active on this browser so reminders arrive even when tabs are closed ({{ webPushState.subscriptionCount || 1 }} subscribed {{ (webPushState.subscriptionCount || 1) === 1 ? 'browser' : 'browsers' }}).
      </template>
      <template v-else>
        Browser reminders work best while Habuilt is open. Background delivery depends on your browser and device.
      </template>
    </p>

    <div v-if="notificationsSupported" class="pset-actions-start">
      <button
        v-if="!reminderBlocked"
        id="proto-toggle-reminders-btn"
        type="button"
        class="pset-btn"
        :class="remindersOn ? 'pset-btn--secondary' : 'pset-btn--primary'"
        @click="emit('toggle-notifications')"
      >
        <Bell :size="16" aria-hidden="true" />
        <span>{{ remindersOn ? 'Pause reminders' : 'Enable reminders' }}</span>
      </button>
      <button
        v-if="remindersOn"
        id="proto-test-reminder-btn"
        type="button"
        class="pset-btn pset-btn--secondary"
        :aria-disabled="reminderTestPending"
        @click="emit('test-notification')"
      >
        <Check :size="16" aria-hidden="true" />
        <span>{{ reminderTestPending ? 'Requesting test reminder…' : 'Send test reminder' }}</span>
      </button>
      <button
        v-if="remindersOn && deviceEnvironment !== 'android-app' && webPushState?.serverConfigured && webPushState?.supported"
        id="proto-web-push-toggle-btn"
        type="button"
        class="pset-btn pset-btn--secondary"
        :disabled="webPushState?.busy"
        :aria-pressed="Boolean(webPushState?.subscribed)"
        @click="emit('toggle-web-push')"
      >
        <Bell :size="16" aria-hidden="true" />
        <span>{{ webPushState?.busy ? 'Updating Web Push…' : webPushState?.subscribed ? 'Disable background Web Push' : 'Enable background Web Push' }}</span>
      </button>
      <button
        v-if="reminderBlocked"
        id="proto-recheck-reminder-btn"
        type="button"
        class="pset-btn pset-btn--secondary"
        @click="emit('recheck-notifications')"
      >
        <RotateCcw :size="16" aria-hidden="true" />
        <span>Recheck status</span>
      </button>
    </div>
    <p v-if="webPushState?.error" class="pset-muted">{{ webPushState.error }}</p>
    <div v-if="remindersOn" role="status">
      <p v-if="reminderTestMessage" class="pset-muted">{{ reminderTestMessage }}</p>
    </div>
  </div>

  <div class="pset-panel">
    <div class="pset-panel__head">
      <div>
        <h4 class="pset-h4">Timing, quiet hours &amp; privacy</h4>
        <p class="pset-muted">Defaults sync across your account, while individual habits can override them.</p>
      </div>
    </div>

    <div class="pset-reminder-config">
      <div class="pset-reminder-block">
        <span id="pset-lead-time-label" class="pset-reminder-block__label">Lead time before scheduled start</span>
        <div class="pset-chips" role="group" aria-labelledby="pset-lead-time-label">
          <button
            v-for="opt in REMINDER_OFFSET_OPTIONS"
            :key="opt.minutes"
            type="button"
            class="pset-chip"
            :class="{ 'pset-chip--active': reminderDraft.leadMinutes === opt.minutes }"
            :aria-pressed="reminderDraft.leadMinutes === opt.minutes"
            :disabled="reminderPrefsSaving"
            @click="reminderDraft.leadMinutes = opt.minutes"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>

      <div class="pset-reminder-block">
        <div class="pset-reminder-block__head">
          <div>
            <span class="pset-reminder-block__label">Quiet hours</span>
            <p class="pset-muted">
              {{ reminderDraft.quietEnabled
                ? `Alerts whose fire time falls inside ${reminderDraft.quietStart}–${reminderDraft.quietEnd} stay silent.`
                : 'Mute scheduled and snoozed reminders during a daily sleep or focus window.' }}
            </p>
          </div>
          <button
            id="proto-quiet-hours-toggle"
            type="button"
            class="pset-btn pset-btn--secondary pset-btn--compact"
            :class="{ 'pset-chip--active': reminderDraft.quietEnabled }"
            :aria-pressed="reminderDraft.quietEnabled"
            :disabled="reminderPrefsSaving"
            @click="reminderDraft.quietEnabled = !reminderDraft.quietEnabled"
          >
            <span>{{ reminderDraft.quietEnabled ? 'Quiet hours on' : 'Quiet hours off' }}</span>
          </button>
        </div>
        <div v-if="reminderDraft.quietEnabled" class="pset-coords-grid">
          <label class="pset-field">
            <span>Quiet from</span>
            <input v-model="reminderDraft.quietStart" type="time" class="pset-input mono-num" :disabled="reminderPrefsSaving" :aria-invalid="quietHoursInvalid" :aria-describedby="quietHoursInvalid ? 'quiet-hours-error' : undefined" />
          </label>
          <label class="pset-field">
            <span>Quiet until</span>
            <input v-model="reminderDraft.quietEnd" type="time" class="pset-input mono-num" :disabled="reminderPrefsSaving" :aria-invalid="quietHoursInvalid" :aria-describedby="quietHoursInvalid ? 'quiet-hours-error' : undefined" />
          </label>
        </div>
        <p v-if="quietHoursInvalid" id="quiet-hours-error" class="pset-muted" role="alert">Choose two different times for quiet hours.</p>
      </div>

      <div class="pset-reminder-block">
        <div class="pset-reminder-block__head">
          <div>
            <span class="pset-reminder-block__label">Lock-screen alert privacy</span>
            <p class="pset-muted">
              {{ reminderDraft.hideHabitNames
                ? 'Notifications show "Scheduled habit at HH:MM" instead of habit names.'
                : 'Notifications show the habit name (encrypted in Web Push transit).' }}
            </p>
          </div>
          <button
            id="proto-hide-habit-names-toggle"
            type="button"
            class="pset-btn pset-btn--secondary pset-btn--compact"
            :class="{ 'pset-chip--active': reminderDraft.hideHabitNames }"
            :aria-pressed="reminderDraft.hideHabitNames"
            :disabled="reminderPrefsSaving"
            @click="reminderDraft.hideHabitNames = !reminderDraft.hideHabitNames"
          >
            <span>{{ reminderDraft.hideHabitNames ? 'Names hidden' : 'Hide habit names' }}</span>
          </button>
        </div>
      </div>

      <div class="pset-actions-start">
        <button
          id="proto-save-reminder-rules-btn"
          type="button"
          class="pset-btn pset-btn--primary"
          :disabled="!reminderDraftDirty || reminderPrefsSaving || quietHoursInvalid"
          @click="handleSaveReminderRules"
        >
          <Check :size="16" aria-hidden="true" />
          <span>{{ reminderPrefsSaving ? 'Saving…' : 'Save reminder rules' }}</span>
        </button>
      </div>
      <p v-if="reminderPrefsError && reminderDraftDirty" class="pset-muted" role="alert">{{ reminderPrefsError }}</p>
    </div>
  </div>

  <div class="pset-panel">
    <div class="pset-panel__head">
      <div>
        <h4 class="pset-h4">Schedule and delivery</h4>
        <p class="pset-muted">Alerts follow your active habits list with pause, skip, and quiet-hour safeguards.</p>
      </div>
    </div>

    <dl class="pset-reminder-facts">
      <div class="pset-reminder-fact">
        <dt>Device mode</dt>
        <dd>{{ reminderDeviceLabel }}</dd>
      </div>
      <div class="pset-reminder-fact">
        <dt>Delivery channel</dt>
        <dd>{{ deliveryChannelLabel }}</dd>
      </div>
      <div class="pset-reminder-fact">
        <dt>Next scheduled reminder</dt>
        <dd class="mono-num pset-reminder-fact__inline">
          <template v-if="nextReminderPreview?.time">
            <span>{{ nextReminderPreview.time }}</span>, {{ reminderDraft.hideHabitNames ? 'Scheduled habit' : nextReminderPreview.name }}
          </template>
          <template v-else>{{ nextAlertCopy }}</template>
        </dd>
      </div>
      <div v-if="deviceEnvironment === 'android-app'" class="pset-reminder-fact">
        <dt>Exact alarm timing</dt>
        <dd class="pset-reminder-fact__inline">
          <span>{{ exactAlarmState === 'granted' ? 'Exact timing active' : 'Exact timing off' }}</span>
          <button
            v-if="exactAlarmState !== 'granted'"
            id="proto-exact-alarm-btn"
            type="button"
            class="pset-btn pset-btn--secondary pset-btn--compact"
            @click="emit('request-exact-alarm')"
          >
            Allow exact timing
          </button>
        </dd>
      </div>
    </dl>

  </div>
</section>

<!-- ── SOUND ── -->
</template>
