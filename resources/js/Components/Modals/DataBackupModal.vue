<script setup>
import { computed, ref, watch } from 'vue';
import { callLocalApi } from '@/lib/apiClient';
import { biomarkerRowsToCsv, downloadCsv } from '@/lib/biomarkerExport';
import { applyBackupImport, buildHabitHistoryCsv, parseBackupPreview } from '@/lib/dataPortability';
import { editDefinitions } from '@/lib/habitEditing';
import { getMemoryUser } from '@/lib/browserSession';
import { scheduleDateKey } from '@/lib/habitSchedule';
import { useDialogFocus } from '@/Composables/useDialogFocus';
import {
  Activity,
  AlertTriangle,
  Check,
  Download,
  FileSpreadsheet,
  FileText,
  Upload,
  X,
} from 'lucide-vue-next';

const props = defineProps({
  isOpen: { type: Boolean, default: false },
  localHabits: { type: Array, default: () => [] },
  allHistoricalHabits: { type: Array, default: () => [] },
  checkIns: { type: Array, default: () => [] },
  monthScope: { type: String, default: '' },
  year: { type: Number, default: 2026 },
  month: { type: Number, default: 9 },
  availableWallet: { type: Number, default: 0 },
  systemStreak: { type: Object, default: () => ({ current: 0, best: 0 }) },
  weeklyReview: { type: Object, default: () => ({}) },
  biomarkers: { type: Object, default: () => ({}) },
  hydrationMl: { type: Number, default: 0 },
  userId: { type: String, default: 'guest' },
  saving: { type: Boolean, default: false },
  importFeedback: { type: String, default: '' },
  focusReturnTarget: { type: Object, default: null },
});

const emit = defineEmits(['close', 'toast', 'restore-data', 'clear-import-feedback']);

const dialogRef = ref(null);
const closeBtnRef = ref(null);
const fileInputRef = ref(null);

const importError = ref('');
const importPreview = ref(null);
const importMode = ref('merge');
const exporting = ref(false);
const exportError = ref('');
const previewBase = ref([]);
let fileSequence = 0;

useDialogFocus({
  isOpen: () => props.isOpen,
  dialogRef,
  initialFocusRef: closeBtnRef,
  returnFocusTarget: () => props.focusReturnTarget,
  onEscape: closeDialog,
});

function closeDialog() {
  if (!props.saving) emit('close');
}

watch(() => props.isOpen, (open) => {
  if (!open) {
    fileSequence += 1;
    importError.value = '';
    importPreview.value = null;
    importMode.value = 'merge';
    exportError.value = '';
    previewBase.value = [];
  }
});

const isGuestUser = () => (
  !props.userId
  || props.userId === 'guest'
  || (typeof localStorage !== 'undefined' && localStorage.getItem('habuilt_guest_mode') === 'true')
);
const guest = computed(isGuestUser);

async function exportAccountData(endpoint, validate, save) {
  if (exporting.value || props.saving) return;
  const owner = props.userId;
  exporting.value = true;
  exportError.value = '';
  try {
    const data = await callLocalApi(endpoint, 'GET', null, { returnError: true, expectedUserId: owner });
    if (getMemoryUser()?.id !== owner || props.userId !== owner || !validate(data)) {
      exportError.value = 'Couldn’t download saved account data. Sign in and try again.';
      return;
    }
    save(data);
  } catch {
    exportError.value = 'Couldn’t download saved account data. Try again.';
  } finally {
    exporting.value = false;
  }
}

const triggerJsonDownload = (data, filename) => {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const exportJSON = async () => {
  if (exporting.value || props.saving) return;
  if (!isGuestUser()) {
    return exportAccountData('/api/account-export',
      data => data?.user_id === props.userId && data?.app && !data.error,
      data => {
        triggerJsonDownload(data, `habuilt-data-export-${props.userId}-${scheduleDateKey(new Date())}.json`);
        emit('toast', 'Account JSON export downloaded.');
      });
  }
  try {
    const todayIso = scheduleDateKey(new Date());

    const backupData = {
      version: '2.0-habuilt',
      exportedAt: new Date().toISOString(),
      monthScope: props.monthScope,
      year: props.year,
      month: props.month,
      economy: {
        availableWallet: props.availableWallet,
        systemStreak: props.systemStreak,
      },
      biometrics: {
        hydrationMl: props.hydrationMl,
        ...props.biomarkers,
      },
      weeklyReview: props.weeklyReview,
      habits: props.localHabits,
      historicalHabits: props.allHistoricalHabits,
    };

    const filename = `habuilt_backup_${props.monthScope || todayIso.slice(0, 7)}_${todayIso}.json`;
    triggerJsonDownload(backupData, filename);
    emit('toast', 'JSON snapshot downloaded.');
  } catch (err) {
    console.error('JSON export error:', err);
    emit('toast', 'Could not generate JSON export.');
  }
};

const exportCSV = async () => {
  if (isGuestUser()) return;
  return exportAccountData('/api/habits/check-ins', Array.isArray, rows => {
    downloadCsv(`habuilt_checkins_${scheduleDateKey(new Date())}.csv`,
      buildHabitHistoryCsv({ checkIns: rows, habits: props.localHabits }));
    emit('toast', 'Habit history CSV exported.');
  });
};

const exportSavedBiomarkers = async () => {
  if (isGuestUser()) return;
  return exportAccountData('/api/user-biomarkers', Array.isArray, data => {
    if (!data.length) {
      emit('toast', 'No saved observations to export.');
      return;
    }
    const filename = `habuilt_observations_${scheduleDateKey(new Date())}.csv`;
    downloadCsv(filename, biomarkerRowsToCsv(data));
    emit('toast', 'Observations exported as CSV.');
  });
};

const resetFileInput = () => {
  if (fileInputRef.value) fileInputRef.value.value = '';
};

const handleFileSelected = async (event) => {
  const file = event.target.files?.[0];
  if (!file || props.saving) return;

  const sequence = ++fileSequence;
  importError.value = '';
  importPreview.value = null;
  importMode.value = 'merge';
  emit('clear-import-feedback');

  try {
    const text = await file.text();
    if (sequence !== fileSequence || !props.isOpen) return;
    const base = editDefinitions(props.localHabits);
    importPreview.value = parseBackupPreview(text, base, file.name);
    previewBase.value = base;
  } catch (err) {
    if (sequence !== fileSequence || !props.isOpen) return;
    importError.value = err?.message || 'Could not read that backup file.';
    resetFileInput();
  }
};

const confirmImport = () => {
  if (!importPreview.value || props.saving || (importMode.value === 'merge' && !importPreview.value.newCount)) return;
  const nextHabits = applyBackupImport({
    existingHabits: previewBase.value,
    preview: importPreview.value,
    mode: importMode.value,
  });

  emit('restore-data', { base: previewBase.value, habits: nextHabits });
};

const cancelPreview = () => {
  fileSequence += 1;
  importPreview.value = null;
  importError.value = '';
  emit('clear-import-feedback');
  resetFileInput();
};
</script>

<template>
  <Teleport to="body">
    <div v-if="isOpen" class="backup-modal-overlay" @click.self="closeDialog">
      <div
        ref="dialogRef"
        class="backup-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="backup-modal-title"
        tabindex="-1"
      >
        <div class="backup-modal-head">
          <div class="backup-modal-title-row">
            <FileText :size="18" class="backup-head-icon" aria-hidden="true" />
            <h2 id="backup-modal-title" class="backup-modal-title">Exports &amp; import preview</h2>
          </div>
          <button
            ref="closeBtnRef"
            type="button"
            class="backup-modal-close"
            aria-label="Close exports dialog"
            :disabled="saving"
            @click="closeDialog"
          >
            <X :size="18" aria-hidden="true" />
          </button>
        </div>

        <div class="backup-modal-body">
          <p class="backup-modal-desc">
            Download your full account archive, export recorded habit history as CSV, or inspect a file before adding habits to your list.
          </p>

          <div class="backup-export-grid">
            <div class="backup-action-card">
              <div class="backup-action-icon backup-action-icon--json" aria-hidden="true">
                <FileText :size="18" />
              </div>
              <div class="backup-action-text">
                <span class="backup-action-title">{{ guest ? 'Device snapshot (JSON)' : 'Export account (JSON)' }}</span>
                <span class="backup-action-sub">{{ guest ? 'Habit list and saved preferences on this device.' : 'Full habits, check-in records, settings, and review notes.' }}</span>
              </div>
              <button type="button" class="btn btn--secondary btn--sm backup-btn" :disabled="exporting || saving" @click="exportJSON">
                <Download :size="14" aria-hidden="true" />
                <span>Download JSON</span>
              </button>
            </div>

            <div class="backup-action-card">
              <div class="backup-action-icon backup-action-icon--csv" aria-hidden="true">
                <FileSpreadsheet :size="18" />
              </div>
              <div class="backup-action-text">
                <span class="backup-action-title">Habit history (CSV)</span>
                <span class="backup-action-sub">Recorded kept dates across months for Sheets or Excel.</span>
              </div>
              <button type="button" class="btn btn--secondary btn--sm backup-btn" :disabled="guest || exporting || saving" @click="exportCSV">
                <Download :size="14" aria-hidden="true" />
                <span>Download CSV</span>
              </button>
            </div>

            <div class="backup-action-card">
              <div class="backup-action-icon backup-action-icon--clinical" aria-hidden="true">
                <Activity :size="18" />
              </div>
              <div class="backup-action-text">
                <span class="backup-action-title">Saved observations (CSV)</span>
                <span class="backup-action-sub">Dates where you logged hydration or stiffness. Empty days omitted.</span>
              </div>
              <button type="button" class="btn btn--secondary btn--sm backup-btn" :disabled="guest || exporting || saving" @click="exportSavedBiomarkers">
                <Download :size="14" aria-hidden="true" />
                <span>Export observations (CSV)</span>
              </button>
            </div>
          </div>
          <p v-if="guest" class="backup-preview-note">Sign in to download your account's saved history and observations.</p>
          <p v-if="exporting" role="status" class="backup-preview-note">Preparing download…</p>
          <div v-if="exportError" role="alert" class="backup-status-msg backup-status-msg--error">{{ exportError }}</div>

          <section class="backup-import-section" aria-labelledby="backup-import-heading">
            <div class="backup-import-head">
              <Upload :size="16" aria-hidden="true" />
              <h3 id="backup-import-heading" class="backup-import-title">Import with preview</h3>
            </div>
            <p class="backup-import-sub">
              Choose a Habuilt <code>.json</code> or <code>.csv</code> export. Nothing changes until you confirm the preview.
            </p>

            <input
              ref="fileInputRef"
              type="file"
              accept=".json,.csv,application/json,text/csv"
              class="backup-file-input"
              aria-label="Choose JSON or CSV export file"
              :disabled="saving"
              @change="handleFileSelected"
            />

            <div v-if="importPreview" class="backup-preview-card" role="region" aria-label="Import preview">
              <p class="backup-preview-summary">
                <strong>{{ importPreview.totalHabits }}</strong> habit{{ importPreview.totalHabits === 1 ? '' : 's' }} found
                (<span class="mono-num">{{ importPreview.newCount }}</span> new,
                <span class="mono-num">{{ importPreview.duplicateCount }}</span> already on your list)<template v-if="importPreview.checkInCount"> and {{ importPreview.checkInCount }} historical entries in file</template>.
              </p>
              <p class="backup-preview-note">
                This imports habit definitions. Check-ins, earned points, and review notes stay in your account.
              </p>

              <div class="backup-preview-modes" role="group" aria-label="Import merge mode">
                <button
                  type="button"
                  class="backup-mode-btn"
                  :class="{ 'is-active': importMode === 'merge' }"
                  :aria-pressed="importMode === 'merge'"
                  :disabled="saving"
                  @click="importMode = 'merge'"
                >
                  Add {{ importPreview.newCount }} new only
                </button>
                <button
                  type="button"
                  class="backup-mode-btn"
                  :class="{ 'is-active': importMode === 'replace' }"
                  :aria-pressed="importMode === 'replace'"
                  :disabled="saving"
                  @click="importMode = 'replace'"
                >
                  Replace list ({{ importPreview.totalHabits }})
                </button>
              </div>
              <p v-if="importMode === 'replace'" class="backup-preview-note">
                Your current list of {{ previewBase.length }} habits will be replaced by the {{ importPreview.totalHabits }} habits in this file.
              </p>

              <div class="backup-preview-actions">
                <button
                  type="button"
                  class="btn btn--primary-action btn--sm"
                  :disabled="saving || (importMode === 'merge' && importPreview.newCount === 0)"
                  @click="confirmImport"
                >
                  <Check :size="15" aria-hidden="true" />
                  <span>{{ saving ? 'Saving…' : importMode === 'replace' ? 'Replace habit list' : 'Confirm import' }}</span>
                </button>
                <button type="button" class="btn btn--secondary btn--sm" :disabled="saving" @click="cancelPreview">
                  Cancel
                </button>
              </div>
            </div>

            <div v-if="importError || importFeedback" class="backup-status-msg backup-status-msg--error" role="alert">
              <AlertTriangle :size="16" aria-hidden="true" />
              <span>{{ importError || importFeedback }}</span>
            </div>
          </section>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.backup-modal-overlay {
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

.backup-modal {
  width: min(100%, 660px);
  max-height: 90dvh;
  overflow-y: auto;
  border: 1px solid var(--surface-border);
  border-radius: 22px;
  background: var(--page-bg);
  color: var(--text-primary);
  box-shadow: var(--card-elev-2);
}

.backup-modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 20px;
  border-bottom: 1px solid var(--surface-line);
  background: var(--surface-card);
}

.backup-modal-title-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.backup-head-icon {
  color: var(--cat-ops-ink);
}

.backup-modal-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.12rem;
  font-weight: 750;
  letter-spacing: -0.02em;
}

.backup-modal-close {
  display: inline-grid;
  place-items: center;
  min-width: 44px;
  min-height: 44px;
  border: 1px solid var(--surface-line);
  border-radius: 12px;
  background: var(--page-bg);
  color: var(--text-primary);
  cursor: pointer;
}

.backup-modal-body {
  padding: 20px;
}

.backup-modal-desc {
  margin: 0 0 16px;
  font-size: 0.9rem;
  line-height: 1.5;
  color: var(--text-secondary);
}

.backup-export-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr));
  gap: 12px;
  margin-bottom: 20px;
}

.backup-action-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px;
  border: 1px solid var(--surface-line);
  border-radius: 16px;
  background: var(--surface-card);
}

.backup-action-icon {
  display: inline-grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 10px;
}

.backup-action-icon--json {
  background: color-mix(in srgb, var(--phase-morning) 18%, var(--surface-card));
  color: var(--phase-morning-ink);
}

.backup-action-icon--csv {
  background: color-mix(in srgb, var(--tier-full) 18%, var(--surface-card));
  color: var(--tier-full-ink);
}

.backup-action-icon--clinical {
  background: color-mix(in srgb, var(--cat-rest) 18%, var(--surface-card));
  color: var(--cat-rest-ink);
}

.backup-action-text {
  display: grid;
  gap: 4px;
}

.backup-action-title {
  font-size: 0.92rem;
  font-weight: 700;
  color: var(--text-primary);
}

.backup-action-sub {
  font-size: 0.8rem;
  color: var(--text-secondary);
  line-height: 1.4;
}

.backup-btn {
  margin-top: auto;
  width: 100%;
  justify-content: center;
  min-height: 44px;
}

.backup-import-section {
  display: grid;
  gap: 10px;
  padding-top: 16px;
  border-top: 1px solid var(--surface-line);
}

.backup-import-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.backup-import-title {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 700;
}

.backup-import-sub {
  margin: 0;
  font-size: 0.84rem;
  color: var(--text-secondary);
}

.backup-file-input {
  width: 100%;
  min-height: 44px;
  font-size: 0.88rem;
  color: var(--text-primary);
}

.backup-preview-card {
  display: grid;
  gap: 10px;
  padding: 14px;
  border: 1px solid color-mix(in srgb, var(--semantic-success) 38%, var(--surface-border));
  border-radius: 14px;
  background: var(--surface-card);
}

.backup-preview-summary,
.backup-preview-note {
  margin: 0;
  font-size: 0.86rem;
  line-height: 1.45;
}

.backup-preview-note {
  color: var(--text-secondary);
}

.backup-preview-modes,
.backup-preview-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.backup-mode-btn {
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--surface-border);
  border-radius: 999px;
  background: var(--page-bg);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
}

.backup-mode-btn.is-active {
  background: var(--accent);
  border-color: var(--semantic-success);
  font-weight: 700;
}

.backup-preview-actions .btn {
  min-height: 44px;
}

.backup-status-msg {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 12px;
  font-size: 0.86rem;
  font-weight: 600;
}

.backup-status-msg--error {
  background: color-mix(in srgb, var(--danger) 12%, var(--surface-card));
  color: color-mix(in srgb, var(--danger) 85%, var(--text-primary));
}

.backup-modal :is(button, input):focus-visible {
  outline: 2px solid var(--semantic-success);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .backup-modal,
  .backup-mode-btn {
    transition: none;
    animation: none;
  }
}
</style>
