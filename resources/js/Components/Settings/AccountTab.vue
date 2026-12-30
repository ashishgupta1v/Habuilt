<script setup>
import { inject, nextTick, ref, watch } from 'vue';
import {
  Activity,
  Bug,
  Calendar,
  Check,
  ChevronDown,
  Download,
  Edit2,
  KeyRound,
  Laptop,
  LogOut,
  Plus,
  Smartphone,
  Trash2,
} from 'lucide-vue-next';
import { SETTINGS_CTX_KEY } from './settingsContext';

const {
  accountPasskeys,
  accountSecurityError,
  accountSecurityLoaded,
  accountSecurityLoading,
  accountSessions,
  canUsePasskeys,
  cancelRenamePasskey,
  commitRenamePasskey,
  deleteConfirmMatches,
  deleteConfirmText,
  deletingPasskeyId,
  formatAuthMethod,
  formatSecurityTimestamp,
  handleAddPasskey,
  handleConfirmAccountDeletion,
  handleDeletePasskey,
  handleExportAllUserData,
  handleExportDiagnosticsArchive,
  handlePurgeTelemetryBuffer,
  handleRevokeOtherSessions,
  handleRevokeSession,
  handleSendTestTelemetry,
  handleToggleStepUp,
  isAccountGuest,
  isAddPasskeyFormOpen,
  isAddingPasskey,
  isDeleteConfirmOpen,
  isDeletingAccount,
  isRevokingOtherSessions,
  isSavingPasskeyRename,
  isSendingTestTelemetry,
  isUpdatingStepUp,
  loadAccountSecurity,
  newPasskeyLabel,
  openAddPasskeyForm,
  otherSessionsCount,
  renamePasskeyValue,
  renamingPasskeyId,
  revokingSessionId,
  serverSentryConfigured,
  setDeleteConfirmation,
  startRenamePasskey,
  stepUpEnabled,
  telemetryStatus,
  testTelemetryMessage,
  emit,
} = inject(SETTINGS_CTX_KEY);
const deleteTrigger = ref(null);
const deleteInput = ref(null);
watch(isDeleteConfirmOpen, async (open) => {
  await nextTick();
  (open ? deleteInput.value : deleteTrigger.value)?.focus();
});
</script>

<template>
<section id="proto-account-management-card" class="pset-pane" aria-labelledby="pset-account-title">
  <div class="pset-panel">
    <h4 id="pset-account-title" class="pset-h4">Personal data &amp; backup</h4>
    <p class="pset-muted">
      Download the check-ins, settings, routines, rewards, and observations saved to this account as JSON.
    </p>
    <div class="pset-actions-start">
      <button id="proto-export-data-btn" type="button" class="pset-btn pset-btn--secondary" @click="handleExportAllUserData">
        <Download :size="16" aria-hidden="true" />
        <span>Export account (JSON)</span>
      </button>
      <button id="proto-open-portability-btn" type="button" class="pset-btn pset-btn--secondary" @click="emit('close'); emit('open-data-backup')">
        <span>CSV exports &amp; import preview</span>
      </button>
      <button id="proto-open-calendar-export-btn" type="button" class="pset-btn pset-btn--secondary" @click="emit('close'); emit('open-calendar-sync')">
        <Calendar :size="16" aria-hidden="true" />
        <span>Calendar export (.ics)</span>
      </button>
      <button id="proto-open-routine-share-btn" type="button" class="pset-btn pset-btn--secondary" @click="emit('close'); emit('open-routine-share')">
        <span>Print / share routine &amp; starters</span>
      </button>
    </div>
  </div>

  <div id="proto-passkeys-panel" class="pset-panel">
    <div class="pset-panel__head">
      <div>
        <h4 class="pset-h4">Passkeys</h4>
        <p class="pset-muted">
          Sign in fast with your device biometrics or screen lock without typing a password.
        </p>
      </div>
      <button
        v-if="canUsePasskeys && !isAddPasskeyFormOpen"
        id="proto-add-passkey-btn"
        type="button"
        class="pset-btn pset-btn--secondary pset-btn--compact"
        :disabled="isAddingPasskey || !accountSecurityLoaded"
        @click="openAddPasskeyForm"
      >
        <Plus :size="15" aria-hidden="true" />
        <span>Add passkey</span>
      </button>
    </div>

    <p v-if="isAccountGuest" class="pset-muted">
      Guest mode stays on this device. Sign in with an account to save passkeys.
    </p>
    <template v-else>
      <div v-if="accountSecurityError" class="pset-inline-form">
        <p class="pset-error" role="alert">{{ accountSecurityError }}</p>
        <button type="button" class="pset-btn pset-btn--secondary pset-btn--compact" @click="loadAccountSecurity({ force: true })">Try again</button>
      </div>

      <form
        v-if="isAddPasskeyFormOpen"
        id="proto-add-passkey-form"
        class="pset-inline-form"
        @submit.prevent="handleAddPasskey"
      >
        <label class="pset-sr-label" for="proto-new-passkey-label">Passkey name</label>
        <input
          id="proto-new-passkey-label"
          v-model="newPasskeyLabel"
          type="text"
          maxlength="120"
          class="pset-input"
          placeholder="e.g. Work Laptop or Pixel Phone"
          :disabled="isAddingPasskey"
        />
        <div class="pset-actions-row">
          <button
            id="proto-save-passkey-btn"
            type="submit"
            class="pset-btn pset-btn--primary pset-btn--compact"
            :disabled="isAddingPasskey"
          >
            <KeyRound :size="15" aria-hidden="true" />
            <span>{{ isAddingPasskey ? 'Waiting for passkey…' : 'Create passkey' }}</span>
          </button>
          <button
            type="button"
            class="pset-btn pset-btn--ghost pset-btn--compact"
            :disabled="isAddingPasskey"
            @click="isAddPasskeyFormOpen = false"
          >
            Cancel
          </button>
        </div>
      </form>

      <div v-if="accountSecurityLoading && !accountSecurityLoaded" class="pset-muted">
        Loading passkeys…
      </div>
      <div v-else-if="accountSecurityLoaded && accountPasskeys.length === 0" class="pset-empty-card">
        <span>No passkeys saved yet.</span>
      </div>
      <ul v-else-if="accountSecurityLoaded" class="pset-security-list" aria-label="Saved passkeys">
        <li v-for="pk in accountPasskeys" :key="pk.id" class="pset-security-card">
          <div class="pset-security-card__icon" aria-hidden="true">
            <KeyRound :size="16" />
          </div>
          <div class="pset-security-card__meta">
            <div v-if="renamingPasskeyId === pk.id" class="pset-inline-form">
              <input
                :id="`proto-rename-passkey-input-${pk.id}`"
                v-model="renamePasskeyValue"
                type="text"
                maxlength="120"
                class="pset-input"
                aria-label="Passkey name"
                :disabled="isSavingPasskeyRename"
              />
              <div class="pset-actions-row">
                <button
                  type="button"
                  class="pset-btn pset-btn--primary pset-btn--compact"
                  :disabled="isSavingPasskeyRename || !renamePasskeyValue.trim()"
                  @click="commitRenamePasskey(pk.id)"
                >
                  <Check :size="14" aria-hidden="true" />
                  <span>Save</span>
                </button>
                <button
                  type="button"
                  class="pset-btn pset-btn--ghost pset-btn--compact"
                  :disabled="isSavingPasskeyRename"
                  @click="cancelRenamePasskey"
                >
                  Cancel
                </button>
              </div>
            </div>
            <template v-else>
              <div class="pset-security-card__title-row">
                <span class="pset-security-card__title">{{ pk.label }}</span>
                <span v-if="pk.backedUp" class="pset-tag">Synced</span>
              </div>
              <p class="pset-security-card__sub">
                Added {{ formatSecurityTimestamp(pk.created_at) }}
                <template v-if="pk.last_used_at">, last used {{ formatSecurityTimestamp(pk.last_used_at) }}</template>
              </p>
            </template>
          </div>
          <div v-if="renamingPasskeyId !== pk.id" class="pset-security-card__actions">
            <button
              type="button"
              class="pset-btn pset-btn--secondary pset-btn--icon"
              :aria-label="`Rename passkey ${pk.label}`"
              :disabled="deletingPasskeyId === pk.id"
              @click="startRenamePasskey(pk)"
            >
              <Edit2 :size="15" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="pset-btn pset-btn--danger pset-btn--icon"
              :aria-label="`Remove passkey ${pk.label}`"
              :disabled="deletingPasskeyId === pk.id"
              @click="handleDeletePasskey(pk)"
            >
              <Trash2 :size="15" aria-hidden="true" />
            </button>
          </div>
        </li>
      </ul>

      <div v-if="accountSecurityLoaded && accountPasskeys.length > 0" class="pset-toggle-row">
        <div>
          <span class="pset-label">Verify with passkey for sensitive actions</span>
          <p class="pset-muted">
            Ask for a passkey check before deleting your account or signing out other devices.
          </p>
        </div>
        <button
          id="proto-step-up-toggle"
          type="button"
          role="switch"
          :aria-checked="stepUpEnabled"
          class="pset-chip pset-stepup-chip"
          :class="{ 'pset-chip--active': stepUpEnabled }"
          :disabled="isUpdatingStepUp"
          @click="handleToggleStepUp"
        >
          {{ stepUpEnabled ? 'Required' : 'Off' }}
        </button>
      </div>
    </template>
  </div>

  <div id="proto-sessions-panel" class="pset-panel">
    <div class="pset-panel__head">
      <div>
        <h4 class="pset-h4">Active devices</h4>
        <p class="pset-muted">
          Browsers and Android apps currently signed in to your account. No IP addresses are stored.
        </p>
      </div>
      <button
        v-if="!isAccountGuest && accountSecurityLoaded && otherSessionsCount > 0"
        id="proto-revoke-other-sessions-btn"
        type="button"
        class="pset-btn pset-btn--secondary pset-btn--compact"
        :disabled="isRevokingOtherSessions"
        @click="handleRevokeOtherSessions"
      >
        <LogOut :size="15" aria-hidden="true" />
        <span>{{ isRevokingOtherSessions ? 'Signing out…' : 'Sign out other devices' }}</span>
      </button>
    </div>

    <p v-if="isAccountGuest" class="pset-muted">
      This session runs locally in guest mode on this device.
    </p>
    <div v-else-if="accountSecurityLoading && !accountSecurityLoaded" class="pset-muted">
      Loading active devices…
    </div>
    <div v-else-if="accountSecurityLoaded && accountSessions.length === 0" class="pset-empty-card">
      <span>No active server sessions found.</span>
    </div>
    <ul v-else-if="accountSecurityLoaded" class="pset-security-list" aria-label="Active signed-in devices">
      <li v-for="sess in accountSessions" :key="sess.id" class="pset-security-card">
        <div class="pset-security-card__icon" aria-hidden="true">
          <Smartphone v-if="sess.client_type === 'android'" :size="16" />
          <Laptop v-else :size="16" />
        </div>
        <div class="pset-security-card__meta">
          <div class="pset-security-card__title-row">
            <span class="pset-security-card__title">{{ sess.device_label }}</span>
            <span v-if="sess.is_current" class="pset-tag pset-tag--current">This device</span>
            <span class="pset-tag">{{ formatAuthMethod(sess.auth_method) }}</span>
          </div>
          <p class="pset-security-card__sub">
            {{ sess.client_type === 'android' ? 'Android app' : 'Web browser' }}, active {{ formatSecurityTimestamp(sess.last_used_at || sess.session_started_at) }}
          </p>
        </div>
        <div class="pset-security-card__actions">
          <button
            type="button"
            class="pset-btn pset-btn--secondary pset-btn--compact"
            :disabled="revokingSessionId === sess.id"
            @click="handleRevokeSession(sess)"
          >
            {{ revokingSessionId === sess.id ? 'Signing out…' : sess.is_current ? 'Sign out' : 'Revoke' }}
          </button>
        </div>
      </li>
    </ul>
  </div>

  <div class="pset-panel pset-panel--danger">
    <h4 class="pset-h4">Delete account</h4>
    <p class="pset-muted">
      Permanently remove your habit data and disconnect any active partner links.
    </p>
    <div class="pset-actions-start">
      <button
        id="proto-delete-account-btn"
        ref="deleteTrigger"
        type="button"
        class="pset-btn pset-btn--danger"
        @click="setDeleteConfirmation(true)"
      >
        <Trash2 :size="16" aria-hidden="true" />
        <span>Delete account</span>
      </button>
    </div>

    <div v-if="isDeleteConfirmOpen" id="proto-delete-confirm-box" class="pset-confirm-box">
      <p class="pset-confirm-box__text">
        Type <strong>delete</strong> below to confirm permanent removal of your account data. Habuilt will tell you if sign-in removal did not complete.
      </p>
      <div class="pset-confirm-box__row">
        <input
          id="proto-delete-confirm-input"
          ref="deleteInput"
          v-model="deleteConfirmText"
          type="text"
          placeholder="Type delete"
          aria-label="Type delete to confirm"
          class="pset-input"
        />
        <button
          id="proto-delete-confirm-final-btn"
          type="button"
          class="pset-btn pset-btn--danger"
          :disabled="!deleteConfirmMatches || isDeletingAccount"
          @click="handleConfirmAccountDeletion"
        >
          {{ isDeletingAccount ? 'Removing…' : 'Confirm deletion' }}
        </button>
        <button type="button" class="pset-btn pset-btn--secondary" @click="setDeleteConfirmation(false)">
          Keep account
        </button>
      </div>
    </div>
  </div>

  <details v-if="serverSentryConfigured" id="proto-telemetry-monitoring-card" class="pset-diagnostics">
    <summary class="pset-diagnostics__summary">
      <span class="pset-panel__title-inline">
        <Bug :size="16" aria-hidden="true" />
        <span>Error diagnostics</span>
      </span>
      <ChevronDown :size="16" class="pset-diagnostics__chevron" aria-hidden="true" />
    </summary>
    <div class="pset-diagnostics__body">
      <p class="pset-muted">
        Recent runtime errors stay in an unencrypted local buffer and can be exported or sent through the app’s diagnostics route.
      </p>
      <dl class="pset-diag-metrics">
        <div>
          <dt>Local log</dt>
          <dd class="mono-num">{{ telemetryStatus.ringBufferCount }} / 50</dd>
        </div>
        <div>
          <dt>Queued reports</dt>
          <dd class="mono-num">{{ telemetryStatus.spoolCount }}</dd>
        </div>
        <div>
          <dt>Destination</dt>
          <dd>{{ telemetryStatus.sentryHost || 'Local only' }}</dd>
        </div>
      </dl>
      <div class="pset-actions-start">
        <button
          id="btn-test-sentry-event"
          type="button"
          class="pset-btn pset-btn--secondary"
          :disabled="isSendingTestTelemetry"
          @click="handleSendTestTelemetry"
        >
          <Activity :size="15" aria-hidden="true" />
          <span>{{ isSendingTestTelemetry ? 'Sending…' : 'Send test report' }}</span>
        </button>
        <button type="button" class="pset-btn pset-btn--secondary" @click="handleExportDiagnosticsArchive">
          <Download :size="15" aria-hidden="true" />
          <span>Export log</span>
        </button>
        <button type="button" class="pset-btn pset-btn--ghost" @click="handlePurgeTelemetryBuffer">
          Clear log
        </button>
      </div>
      <p v-if="testTelemetryMessage" class="pset-muted mono-num">{{ testTelemetryMessage }}</p>
    </div>
  </details>
</section>
</template>
