<script setup>
import { ref } from 'vue';
import { callLocalApi } from '@/lib/apiClient';
import { biomarkerRowsToCsv, downloadCsv } from '@/lib/biomarkerExport';
import {
  Download,
  Upload,
  FileText,
  FileSpreadsheet,
  Activity,
  X,
  Check,
  AlertTriangle,
  Database,
  Sparkles,
  ShieldCheck,
} from 'lucide-vue-next';

const props = defineProps({
  isOpen: { type: Boolean, default: false },
  localHabits: { type: Array, default: () => [] },
  allHistoricalHabits: { type: Array, default: () => [] },
  monthScope: { type: String, default: '' },
  year: { type: Number, default: 2026 },
  month: { type: Number, default: 9 },
  availableWallet: { type: Number, default: 0 },
  systemStreak: { type: Object, default: () => ({ current: 0, best: 0 }) },
  weeklyReview: { type: Object, default: () => ({}) },
  biomarkers: { type: Object, default: () => ({}) },
  hydrationMl: { type: Number, default: 0 },
});

const emit = defineEmits(['close', 'toast', 'restore-data']);

const isImporting = ref(false);
const importError = ref('');
const importSuccess = ref(false);
const fileInputRef = ref(null);

// 1. Export JSON Full Backup
const exportJSON = () => {
  try {
    const backupData = {
      version: '2.0-habuilt-enterprise',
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

    const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const filename = `habuilt_backup_${props.monthScope || new Date().toISOString().slice(0, 7)}_${new Date().toISOString().slice(0, 10)}.json`;
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    emit('toast', `✓ JSON Backup exported (${filename})`);
  } catch (err) {
    console.error('JSON export error:', err);
    emit('toast', '⚠️ Failed to generate JSON export');
  }
};

// 2. Export CSV Check-in Matrix
const exportCSV = () => {
  try {
    const headers = ['MonthKey', 'HabitID', 'HabitName', 'Points', 'CompletedDay', 'Status'];
    const rows = [headers.join(',')];

    (props.localHabits || []).forEach(habit => {
      const days = Array.isArray(habit.completed_days) ? habit.completed_days : [];
      if (days.length === 0) {
        rows.push([
          `"${props.monthScope}"`,
          `"${habit.id}"`,
          `"${(habit.name || '').replace(/"/g, '""')}"`,
          habit.points || 1,
          'none',
          'pending',
        ].join(','));
      } else {
        days.forEach(day => {
          rows.push([
            `"${props.monthScope}"`,
            `"${habit.id}"`,
            `"${(habit.name || '').replace(/"/g, '""')}"`,
            habit.points || 1,
            day,
            'completed',
          ].join(','));
        });
      }
    });

    const csvContent = rows.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const filename = `habuilt_checkins_${props.monthScope || 'matrix'}.csv`;
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    emit('toast', `✓ CSV Ledger exported (${filename})`);
  } catch (err) {
    console.error('CSV export error:', err);
    emit('toast', '⚠️ Failed to generate CSV export');
  }
};

const exportSavedBiomarkers = async () => {
  try {
    const data = await callLocalApi('/api/user-biomarkers', 'GET', null, { returnError: true });
    if (!Array.isArray(data)) {
      emit('toast', 'Could not download saved biomarkers. Sign in and try again.');
      return;
    }

    const filename = `habuilt_biomarkers_${new Date().toISOString().slice(0, 10)}.csv`;
    downloadCsv(filename, biomarkerRowsToCsv(data));
    emit('toast', data.length
      ? `Saved biomarkers exported (${data.length} rows)`
      : 'No saved biomarker rows to export');
  } catch (err) {
    console.error('Biomarker export error:', err);
    emit('toast', 'Could not download saved biomarkers.');
  }
};

// 4. Handle File Upload / JSON Import
const handleFileUpload = (event) => {
  const file = event.target.files?.[0];
  if (!file) return;

  importError.value = '';
  importSuccess.value = false;
  isImporting.value = true;

  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(e.target?.result);
      if (!parsed || (!parsed.habits && !parsed.state_data)) {
        throw new Error('Invalid Habuilt backup file structure. Missing habits array.');
      }

      const restoredHabits = parsed.habits || parsed.state_data?.habits || [];
      emit('restore-data', {
        habits: restoredHabits,
        historicalHabits: parsed.historicalHabits || [],
        wallet: parsed.economy?.availableWallet,
        weeklyReview: parsed.weeklyReview,
      });

      importSuccess.value = true;
      isImporting.value = false;
      emit('toast', '✓ Backup successfully restored and synced!');
      setTimeout(() => {
        emit('close');
      }, 1500);
    } catch (err) {
      console.error('Import error:', err);
      importError.value = `Import failed: ${err.message}`;
      isImporting.value = false;
    }
  };
  reader.onerror = () => {
    importError.value = 'Failed to read file from disk.';
    isImporting.value = false;
  };
  reader.readAsText(file);
};
</script>

<template>
  <Teleport to="body">
    <Transition name="backup-modal-fade">
      <div v-if="isOpen" class="backup-modal-overlay" @click.self="emit('close')">
        <div class="backup-modal" role="dialog" aria-modal="true" aria-labelledby="backup-modal-title">
          <!-- Header -->
          <div class="backup-modal-head">
            <div class="backup-modal-title-row">
              <Database class="icon-sm icon-focus-gold" />
              <h2 id="backup-modal-title" class="backup-modal-title">Data Backup &amp; Portability Hub</h2>
            </div>
            <button type="button" class="backup-modal-close" @click="emit('close')" aria-label="Close modal">
              <X class="icon-xs" />
            </button>
          </div>

          <!-- Body -->
          <div class="backup-modal-body">
            <p class="backup-modal-desc">
              Your habits, completion matrices, and biometrics belong entirely to you. Export your complete data ledger or restore from a past snapshot at any time.
            </p>

            <!-- Export Cards Grid -->
            <div class="backup-export-grid">
              <!-- JSON Export Card -->
              <div class="backup-action-card" @click="exportJSON">
                <div class="backup-action-icon backup-action-icon--json">
                  <FileText class="icon-md" />
                </div>
                <div class="backup-action-text">
                  <span class="backup-action-title">Complete JSON Snapshot</span>
                  <span class="backup-action-sub">Includes all custom habits, completion arrays, reviews &amp; biometrics</span>
                </div>
                <button type="button" class="btn btn--secondary btn--sm backup-btn">
                  <Download class="icon-xs" /> Export JSON
                </button>
              </div>

              <!-- CSV Export Card -->
              <div class="backup-action-card" @click="exportCSV">
                <div class="backup-action-icon backup-action-icon--csv">
                  <FileSpreadsheet class="icon-md" />
                </div>
                <div class="backup-action-text">
                  <span class="backup-action-title">Spreadsheet CSV Ledger</span>
                  <span class="backup-action-sub">Day-by-day check-in records formatted for Excel &amp; Google Sheets</span>
                </div>
                <button type="button" class="btn btn--secondary btn--sm backup-btn">
                  <Download class="icon-xs" /> Export CSV
                </button>
              </div>

              <!-- Clinical Biomarkers EHR CSV Card -->
              <div class="backup-action-card" @click="exportSavedBiomarkers">
                <div class="backup-action-icon backup-action-icon--clinical">
                  <Activity class="icon-md" />
                </div>
                <div class="backup-action-text">
                  <span class="backup-action-title">Saved biomarkers</span>
                  <span class="backup-action-sub">Rows you saved for this account. Empty days are left out.</span>
                </div>
                <button type="button" class="btn btn--secondary btn--sm backup-btn">
                  <Download class="icon-xs" /> Export biomarkers
                </button>
              </div>
            </div>

            <!-- Import Section -->
            <div class="backup-import-section">
              <div class="backup-import-head">
                <Upload class="icon-xs icon-focus-gold" />
                <span class="backup-import-title">Restore from JSON Backup</span>
              </div>
              <p class="backup-import-sub">
                Select a previously exported <code>.json</code> snapshot file to restore habits and completions.
              </p>

              <input
                ref="fileInputRef"
                type="file"
                accept=".json,application/json"
                class="backup-file-input"
                @change="handleFileUpload"
              />

              <div v-if="importError" class="backup-status-msg backup-status-msg--error">
                <AlertTriangle class="icon-xs" />
                <span>{{ importError }}</span>
              </div>
              <div v-else-if="importSuccess" class="backup-status-msg backup-status-msg--success">
                <ShieldCheck class="icon-xs" />
                <span>Backup verified and successfully restored!</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
