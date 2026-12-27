<script setup>
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue';
import {
  Check,
  Copy,
  Download,
  Library,
  Printer,
  QrCode,
  Share2,
  X,
} from 'lucide-vue-next';
import { PROTOCOL_ARCHETYPES } from '@/Composables/useDynamicProtocols';
import { useDialogFocus } from '@/Composables/useDialogFocus';
import {
  buildRoutineShareUrl,
  buildStarterCatalog,
  parseRoutineJsonInput,
  pickShareableDefinitions,
  prepareRoutineImport,
  ROUTINE_QR_MAX_CHARS,
} from '@/lib/routineSharing';
import { orderHabitsWithStacks } from '@/lib/habitStacking';

const props = defineProps({
  isOpen: { type: Boolean, default: false },
  initialTab: { type: String, default: 'print' }, // 'print' | 'share' | 'starters' | 'import'
  habits: { type: Array, default: () => [] },
  weekStart: { type: String, default: 'mon' },
  incomingRoutine: { type: Object, default: null },
  saving: Boolean,
});

const emit = defineEmits(['close', 'apply-import', 'clear-incoming', 'toast']);

const titleId = useId();
const { dialog, initialFocus, keepTabInside } = useDialogFocus(() => props.isOpen);

const TABS = [
  { id: 'print', label: 'Print card', icon: Printer },
  { id: 'share', label: 'Share & QR', icon: Share2 },
  { id: 'starters', label: 'Starters', icon: Library },
  { id: 'import', label: 'Import preview', icon: Download },
];

const activeTab = ref('print');
const routineTitle = ref('My Habuilt routine');
const printLayout = ref('day'); // 'day' | 'week'
const includeCues = ref(true);
const includeQr = ref(true);

const shareState = ref({ url: '', length: 0, fitsQr: false, payload: null });
const qrDataUrl = ref('');
const copiedLink = ref(false);
const copiedJson = ref(false);
const pasteOpen = ref(false);
const pasteText = ref('');
const pasteError = ref('');

const importSourceTitle = ref('');
const importItems = ref([]);
const importMode = ref('merge'); // 'merge' | 'replace'
const confirmReplace = ref(false);

const starterCatalog = computed(() => buildStarterCatalog(PROTOCOL_ARCHETYPES));
const quickStarters = computed(() => starterCatalog.value.filter((item) => item.group === 'quick'));
const fullStarters = computed(() => starterCatalog.value.filter((item) => item.group === 'full'));

const activeHabits = computed(() => (Array.isArray(props.habits) ? props.habits : []).filter((h) => h && h.id && h.archived !== true));
const cleanSharePayload = computed(() => pickShareableDefinitions(activeHabits.value, routineTitle.value));
const weekdayHeaders = computed(() => (
  props.weekStart === 'sun'
    ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
));

const phaseGroups = computed(() => {
  const buckets = [
    { id: 'morning', label: 'Morning', rows: [] },
    { id: 'work', label: 'Midday', rows: [] },
    { id: 'evening', label: 'Evening', rows: [] },
    { id: 'anytime', label: 'Anytime', rows: [] },
  ];
  const byId = new Map(cleanSharePayload.value.habits.map((h) => [h.id, h]));
  for (const h of cleanSharePayload.value.habits) {
    const slot = buckets.find((b) => b.id === h.timeSlot) || buckets[3];
    slot.rows.push({ habit: h, parentName: h.afterHabitId ? (byId.get(h.afterHabitId)?.name || '') : '' });
  }
  return buckets
    .filter((b) => b.rows.length > 0)
    .map((b) => ({
      ...b,
      rows: orderHabitsWithStacks(b.rows),
    }));
});

const existingNamesSet = computed(() => new Set(
  activeHabits.value.map((h) => String(h.name || '').replace(/^\d{1,2}:\d{2}\s+/, '').trim().toLowerCase()),
));

const selectedImportHabits = computed(() => importItems.value.filter((item) => item.selected));
const newImportCount = computed(() => selectedImportHabits.value.filter((item) => (
  importMode.value === 'replace' || !item.isDuplicate
)).length);

let shareBuildToken = 0;
const refreshSharePayload = async () => {
  const token = ++shareBuildToken;
  const built = await buildRoutineShareUrl(activeHabits.value, routineTitle.value);
  if (token !== shareBuildToken) return;
  shareState.value = built;
  if (!built.fitsQr) {
    qrDataUrl.value = '';
    return;
  }
  try {
    const { default: QRCode } = await import('qrcode');
    const url = await QRCode.toDataURL(built.url, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 220,
      color: { dark: '#0C110D', light: '#F7F8F2' },
    });
    if (token === shareBuildToken) qrDataUrl.value = url;
  } catch {
    if (token === shareBuildToken) qrDataUrl.value = '';
  }
};

const loadImportPreview = (routine) => {
  if (!routine || !Array.isArray(routine.habits) || !routine.habits.length) return;
  importSourceTitle.value = routine.title || 'Shared routine';
  importMode.value = 'merge';
  confirmReplace.value = false;
  importItems.value = routine.habits.map((h) => {
    const normalizedName = String(h.name || '').replace(/^\d{1,2}:\d{2}\s+/, '').trim().toLowerCase();
    const isDuplicate = existingNamesSet.value.has(normalizedName);
    return {
      ...h,
      isDuplicate,
      selected: !isDuplicate,
    };
  });
  activeTab.value = 'import';
};

watch(() => props.isOpen, (open) => {
  if (!open) {
    if (typeof document !== 'undefined') document.body.classList.remove('is-printing-routine');
    return;
  }
  pasteError.value = '';
  confirmReplace.value = false;
  if (props.incomingRoutine?.habits?.length) {
    loadImportPreview(props.incomingRoutine);
  } else {
    activeTab.value = TABS.some((t) => t.id === props.initialTab) ? props.initialTab : 'print';
  }
  void refreshSharePayload();
}, { immediate: true });

watch(() => props.incomingRoutine, (next) => {
  if (props.isOpen && next?.habits?.length) {
    loadImportPreview(next);
  }
});

watch([routineTitle, () => props.habits], () => {
  if (props.isOpen) void refreshSharePayload();
}, { deep: false });

onBeforeUnmount(() => {
  document.body.classList.remove('is-printing-routine');
});

const selectTabByKey = (event, index) => {
  let next = -1;
  if (event.key === 'ArrowRight') next = (index + 1) % TABS.length;
  else if (event.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = TABS.length - 1;
  if (next < 0) return;
  event.preventDefault();
  activeTab.value = TABS[next].id;
  nextTick(() => dialog.value?.querySelector(`[data-routine-tab="${TABS[next].id}"]`)?.focus());
};

const copyText = async (text, kind) => {
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
    else {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    if (kind === 'link') {
      copiedLink.value = true;
      setTimeout(() => { copiedLink.value = false; }, 2200);
      emit('toast', 'Shareable routine link copied.');
    } else {
      copiedJson.value = true;
      setTimeout(() => { copiedJson.value = false; }, 2200);
      emit('toast', 'Routine JSON copied.');
    }
  } catch {
    emit('toast', 'Could not copy automatically.');
  }
};

const handlePrint = async () => {
  if (typeof window === 'undefined' || typeof window.print !== 'function') return;
  document.body.classList.add('is-printing-routine');
  await nextTick();
  window.print();
  setTimeout(() => document.body.classList.remove('is-printing-routine'), 400);
};

const handlePasteImport = () => {
  pasteError.value = '';
  const parsed = parseRoutineJsonInput(pasteText.value);
  if (!parsed) {
    pasteError.value = 'Paste a valid Habuilt routine JSON object or habit list.';
    return;
  }
  pasteOpen.value = false;
  pasteText.value = '';
  loadImportPreview(parsed);
};

const handleConfirmImport = () => {
  if (props.saving || !selectedImportHabits.value.length) return;
  if (importMode.value === 'replace' && !confirmReplace.value) return;
  const cleanedIncoming = selectedImportHabits.value.map(({ isDuplicate, selected, ...habit }) => ({
    ...habit,
    name: String(habit.name || '').trim(),
    isTimed: Boolean(habit.startTime),
  })).filter((h) => h.name);

  const result = prepareRoutineImport({
    incomingHabits: cleanedIncoming,
    existingHabits: props.habits,
    mode: importMode.value,
  });
  emit('apply-import', {
    habits: result.habits,
    addedCount: result.addedCount,
    skippedCount: result.skippedCount,
    mode: importMode.value,
  });
  emit('clear-incoming');
};

const handleClose = () => {
  if (props.saving) return;
  emit('clear-incoming');
  emit('close');
};

const formatHabitLine = (habit) => {
  const parts = [];
  if (habit.startTime) parts.push(habit.startTime);
  if (habit.scheduleType === 'weekly') parts.push(`${habit.weeklyTarget || 3}×/wk`);
  else if (habit.scheduleType === 'weekdays') parts.push('Mon–Fri');
  else if (habit.scheduleType === 'weekends') parts.push('Sat–Sun');
  if (habit.trackingMode && habit.targetValue) parts.push(`${habit.targetValue} ${habit.unit || ''}`.trim());
  return parts.join(' · ');
};
</script>

<template>
  <Teleport to="body">
    <div v-if="isOpen" class="rs-backdrop" @click.self="handleClose">
      <div
        ref="dialog"
        class="rs-dialog"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        @keydown.tab="keepTabInside"
        @keydown.escape.stop.prevent="handleClose"
      >
        <header class="rs-header">
          <div>
            <h2 :id="titleId" class="rs-title">Routine card, share &amp; starters</h2>
            <p class="rs-subtitle">Definitions only. Check-ins, private notes, and pauses stay on your account.</p>
          </div>
          <button
            ref="initialFocus"
            type="button"
            class="rs-close"
            aria-label="Close routine share dialog"
            :disabled="saving"
            @click="handleClose"
          >
            <X :size="18" aria-hidden="true" />
          </button>
        </header>

        <div class="rs-tabs" role="tablist" aria-label="Routine tools">
          <button
            v-for="(tab, idx) in TABS"
            :key="tab.id"
            :data-routine-tab="tab.id"
            type="button"
            role="tab"
            class="rs-tab"
            :class="{ 'is-active': activeTab === tab.id }"
            :aria-selected="activeTab === tab.id"
            :tabindex="activeTab === tab.id ? 0 : -1"
            @click="activeTab = tab.id"
            @keydown="selectTabByKey($event, idx)"
          >
            <component :is="tab.icon" :size="15" aria-hidden="true" />
            <span>{{ tab.label }}</span>
          </button>
        </div>

        <div class="rs-body">
          <!-- PRINT CARD -->
          <section v-if="activeTab === 'print'" role="tabpanel" class="rs-panel">
            <div class="rs-controls">
              <label class="rs-field" for="rs-title-input">
                <span>Card title</span>
                <input id="rs-title-input" v-model="routineTitle" type="text" maxlength="80" class="rs-input" />
              </label>
              <div class="rs-toggle-row" role="group" aria-label="Print layout">
                <button type="button" class="rs-pill" :class="{ 'is-selected': printLayout === 'day' }" :aria-pressed="printLayout === 'day'" @click="printLayout = 'day'">Single day</button>
                <button type="button" class="rs-pill" :class="{ 'is-selected': printLayout === 'week' }" :aria-pressed="printLayout === 'week'" @click="printLayout = 'week'">7-day grid</button>
              </div>
              <div class="rs-check-row">
                <label class="rs-checkbox"><input v-model="includeCues" type="checkbox" /> <span>Include cues &amp; stack links</span></label>
                <label class="rs-checkbox"><input v-model="includeQr" type="checkbox" /> <span>Include QR code</span></label>
              </div>
            </div>

            <div v-if="phaseGroups.length" class="rs-sheet-preview">
              <div class="rs-sheet-preview__head">
                <div>
                  <h3>{{ cleanSharePayload.title }}</h3>
                  <p>{{ cleanSharePayload.habits.length }} active habits · {{ printLayout === 'week' ? 'Weekly tracker' : 'Daily checklist' }}</p>
                </div>
                <img v-if="includeQr && qrDataUrl" :src="qrDataUrl" alt="QR code for this routine" class="rs-sheet-qr" />
              </div>
              <div v-for="group in phaseGroups" :key="group.id" class="rs-sheet-group">
                <h4>{{ group.label }}</h4>
                <table class="rs-sheet-table">
                  <thead>
                    <tr>
                      <th scope="col">Habit</th>
                      <template v-if="printLayout === 'week'">
                        <th v-for="day in weekdayHeaders" :key="day" scope="col" class="rs-day-col">{{ day }}</th>
                      </template>
                      <th v-else scope="col" class="rs-day-col">Done</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in group.rows" :key="row.habit.id">
                      <td :class="{ 'is-stacked': row.stackDepth > 0 }">
                        <strong>{{ row.habit.name }}</strong>
                        <span v-if="formatHabitLine(row.habit)" class="rs-sheet-meta">{{ formatHabitLine(row.habit) }}</span>
                        <span v-if="includeCues && row.parentName" class="rs-sheet-cue">After {{ row.parentName }}</span>
                        <span v-else-if="includeCues && row.habit.hint" class="rs-sheet-cue">{{ row.habit.hint }}</span>
                      </td>
                      <template v-if="printLayout === 'week'">
                        <td v-for="day in weekdayHeaders" :key="`${row.habit.id}-${day}`" class="rs-day-col"><span class="rs-box" aria-hidden="true"></span></td>
                      </template>
                      <td v-else class="rs-day-col"><span class="rs-box" aria-hidden="true"></span></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
            <p v-else class="rs-empty">Add a habit first to preview your printable routine card.</p>

            <div class="rs-actions">
              <button type="button" class="rs-btn rs-btn--primary" :disabled="!phaseGroups.length" @click="handlePrint">
                <Printer :size="16" aria-hidden="true" />
                <span>Print routine card</span>
              </button>
            </div>
          </section>

          <!-- SHARE & QR -->
          <section v-else-if="activeTab === 'share'" role="tabpanel" class="rs-panel">
            <label class="rs-field" for="rs-share-title">
              <span>Routine title</span>
              <input id="rs-share-title" v-model="routineTitle" type="text" maxlength="80" class="rs-input" />
            </label>

            <div v-if="cleanSharePayload.habits.length" class="rs-share-card">
              <div v-if="shareState.fitsQr && qrDataUrl" class="rs-qr-wrap">
                <img :src="qrDataUrl" alt="Scan to preview and import this routine in Habuilt" class="rs-qr-img" />
                <span class="rs-qr-caption"><QrCode :size="14" aria-hidden="true" /> Scan to preview before adding</span>
              </div>
              <p v-else-if="shareState.length > ROUTINE_QR_MAX_CHARS" class="rs-note">
                This routine link is {{ shareState.length }} characters (above the {{ ROUTINE_QR_MAX_CHARS }}-char QR cap). Use <strong>Copy JSON</strong> below or share fewer habits.
              </p>

              <div class="rs-actions">
                <button v-if="shareState.url" type="button" class="rs-btn rs-btn--primary" @click="copyText(shareState.url, 'link')">
                  <Check v-if="copiedLink" :size="16" aria-hidden="true" />
                  <Copy v-else :size="16" aria-hidden="true" />
                  <span>{{ copiedLink ? 'Link copied' : 'Copy share link' }}</span>
                </button>
                <button type="button" class="rs-btn" @click="copyText(JSON.stringify(cleanSharePayload, null, 2), 'json')">
                  <Check v-if="copiedJson" :size="16" aria-hidden="true" />
                  <Copy v-else :size="16" aria-hidden="true" />
                  <span>{{ copiedJson ? 'JSON copied' : 'Copy JSON' }}</span>
                </button>
              </div>
            </div>
            <p v-else class="rs-empty">Add a habit to generate a shareable link and QR code.</p>

            <div class="rs-paste">
              <button type="button" class="rs-link-btn" @click="pasteOpen = !pasteOpen">
                {{ pasteOpen ? 'Hide JSON paste' : 'Paste a routine JSON to preview' }}
              </button>
              <div v-if="pasteOpen" class="rs-paste-box">
                <textarea v-model="pasteText" rows="4" class="rs-input rs-textarea" placeholder='{"title":"Morning reset","habits":[...]}'></textarea>
                <p v-if="pasteError" class="rs-error" role="alert">{{ pasteError }}</p>
                <button type="button" class="rs-btn" @click="handlePasteImport">Preview JSON</button>
              </div>
            </div>
          </section>

          <!-- STARTER LIBRARY -->
          <section v-else-if="activeTab === 'starters'" role="tabpanel" class="rs-panel">
            <h3 class="rs-group-title">Quick 3-habit packs</h3>
            <div class="rs-starter-grid">
              <article v-for="pack in quickStarters" :key="pack.id" class="rs-starter-card">
                <div class="rs-starter-head">
                  <strong>{{ pack.title }}</strong>
                  <span class="rs-badge">{{ pack.badge }}</span>
                </div>
                <p>{{ pack.description }}</p>
                <button type="button" class="rs-btn" @click="loadImportPreview(pack)">Preview &amp; edit</button>
              </article>
            </div>

            <h3 class="rs-group-title">Full-day routines</h3>
            <div class="rs-starter-grid">
              <article v-for="pack in fullStarters" :key="pack.id" class="rs-starter-card">
                <div class="rs-starter-head">
                  <strong>{{ pack.title }}</strong>
                  <span class="rs-badge">{{ pack.badge }}</span>
                </div>
                <p>{{ pack.description }}</p>
                <button type="button" class="rs-btn" @click="loadImportPreview(pack)">Preview &amp; edit</button>
              </article>
            </div>
          </section>

          <!-- IMPORT PREVIEW -->
          <section v-else role="tabpanel" class="rs-panel">
            <template v-if="importItems.length">
              <div class="rs-import-head">
                <div>
                  <h3>{{ importSourceTitle }}</h3>
                  <p class="rs-subtitle">Check which habits to keep and tweak names or times before adding.</p>
                </div>
                <div class="rs-toggle-row" role="group" aria-label="Import mode">
                  <button type="button" class="rs-pill" :class="{ 'is-selected': importMode === 'merge' }" :aria-pressed="importMode === 'merge'" @click="importMode = 'merge'; confirmReplace = false">Add new only</button>
                  <button type="button" class="rs-pill" :class="{ 'is-selected': importMode === 'replace' }" :aria-pressed="importMode === 'replace'" @click="importMode = 'replace'">Replace my list</button>
                </div>
              </div>

              <ul class="rs-import-list">
                <li v-for="item in importItems" :key="item.id" class="rs-import-row" :class="{ 'is-dup': importMode === 'merge' && item.isDuplicate }">
                  <label class="rs-import-check">
                    <input v-model="item.selected" type="checkbox" :aria-label="`Include ${item.name}`" />
                  </label>
                  <div class="rs-import-fields">
                    <input v-model="item.name" type="text" maxlength="120" class="rs-input rs-input--compact" :aria-label="`Habit name for ${item.name}`" />
                    <input v-model="item.startTime" type="time" class="rs-input rs-input--time" :aria-label="`Start time for ${item.name}`" />
                  </div>
                  <span v-if="importMode === 'merge' && item.isDuplicate" class="rs-dup-badge">Already on list</span>
                </li>
              </ul>

              <label v-if="importMode === 'replace'" class="rs-replace-confirm">
                <input v-model="confirmReplace" type="checkbox" />
                <span>I understand replacing removes my current active habits. Past check-ins and earned points stay in my account.</span>
              </label>

              <div class="rs-actions">
                <button
                  type="button"
                  class="rs-btn rs-btn--primary"
                  :disabled="saving || newImportCount === 0 || (importMode === 'replace' && !confirmReplace)"
                  @click="handleConfirmImport"
                >
                  {{ saving ? 'Saving…' : (importMode === 'replace' ? `Replace with ${newImportCount} habits` : `Add ${newImportCount} ${newImportCount === 1 ? 'habit' : 'habits'}`) }}
                </button>
              </div>
            </template>
            <div v-else class="rs-empty">
              <p>Pick a pack from <strong>Starters</strong> or paste a shared routine JSON under <strong>Share &amp; QR</strong> to preview it here.</p>
            </div>
          </section>
        </div>
      </div>
    </div>

    <!-- Dedicated clean print-only container (hidden on screen, sole output in @media print) -->
    <div v-if="isOpen && phaseGroups.length" class="routine-print-portal" aria-hidden="true">
      <div class="routine-print-head">
        <div>
          <h1>{{ cleanSharePayload.title }}</h1>
          <p>{{ cleanSharePayload.habits.length }} habits · {{ printLayout === 'week' ? 'Weekly tracker' : 'Daily checklist' }}</p>
        </div>
        <img v-if="includeQr && qrDataUrl" :src="qrDataUrl" alt="" class="routine-print-qr" />
      </div>
      <section v-for="group in phaseGroups" :key="`p-${group.id}`" class="routine-print-group">
        <h2>{{ group.label }}</h2>
        <table class="routine-print-table">
          <thead>
            <tr>
              <th>Habit</th>
              <template v-if="printLayout === 'week'">
                <th v-for="day in weekdayHeaders" :key="`pw-${day}`" class="pw-col">{{ day }}</th>
              </template>
              <th v-else class="pw-col">Done</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in group.rows" :key="`pr-${row.habit.id}`">
              <td :class="{ 'pw-stacked': row.stackDepth > 0 }">
                <strong>{{ row.habit.name }}</strong>
                <span v-if="formatHabitLine(row.habit)"> · {{ formatHabitLine(row.habit) }}</span>
                <div v-if="includeCues && row.parentName" class="pw-cue">After {{ row.parentName }}</div>
                <div v-else-if="includeCues && row.habit.hint" class="pw-cue">{{ row.habit.hint }}</div>
              </td>
              <template v-if="printLayout === 'week'">
                <td v-for="day in weekdayHeaders" :key="`pc-${row.habit.id}-${day}`" class="pw-col"><span class="pw-box"></span></td>
              </template>
              <td v-else class="pw-col"><span class="pw-box"></span></td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.rs-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgba(12, 17, 13, 0.56);
}

.rs-dialog {
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr);
  width: min(100%, 46rem);
  max-height: min(90dvh, 48rem);
  border: 1px solid var(--surface-border);
  border-radius: 20px;
  background: var(--page-bg);
  color: var(--text-primary);
  overflow: hidden;
}

.rs-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 1.1rem 1.25rem 0.75rem;
}

.rs-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.25rem;
  font-weight: 750;
}

.rs-subtitle {
  margin: 0.25rem 0 0;
  font-size: 0.85rem;
  color: var(--text-secondary);
}

.rs-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 44px;
  height: 44px;
  border: 1px solid var(--surface-border);
  border-radius: 999px;
  background: var(--surface-card);
  color: var(--text-primary);
  cursor: pointer;
}

.rs-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  padding: 0 1.25rem 0.75rem;
  border-bottom: 1px solid var(--surface-border);
}

.rs-tab {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 44px;
  padding: 0 0.8rem;
  border: 1px solid var(--surface-border);
  border-radius: 999px;
  background: var(--surface-card);
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
}

.rs-tab.is-active {
  background: var(--accent);
  border-color: color-mix(in srgb, var(--text-primary) 24%, var(--accent));
  color: var(--text-primary);
}

.rs-body {
  padding: 1rem 1.25rem 1.25rem;
  overflow-y: auto;
  min-width: 0;
}

.rs-panel,
.rs-controls,
.rs-share-card,
.rs-paste {
  display: grid;
  gap: 0.85rem;
  min-width: 0;
}

.rs-field {
  display: grid;
  gap: 0.3rem;
  font-size: 0.84rem;
  font-weight: 600;
}

.rs-input {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  min-height: 44px;
  padding: 0.45rem 0.75rem;
  border: 1px solid var(--surface-border);
  border-radius: 10px;
  background: var(--surface-card);
  color: var(--text-primary);
  font: inherit;
}

.rs-input--time {
  width: auto;
  min-width: 7.5rem;
}

.rs-textarea {
  min-height: 6rem;
  resize: vertical;
}

.rs-toggle-row,
.rs-check-row,
.rs-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}

.rs-pill,
.rs-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  min-height: 44px;
  padding: 0 0.9rem;
  border: 1px solid var(--surface-border);
  border-radius: 999px;
  background: var(--surface-card);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.86rem;
  font-weight: 600;
  cursor: pointer;
}

.rs-pill.is-selected,
.rs-btn--primary {
  background: var(--accent);
  border-color: color-mix(in srgb, var(--text-primary) 26%, var(--accent));
}

.rs-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.rs-checkbox {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.85rem;
  min-height: 44px;
  cursor: pointer;
}

.rs-sheet-preview {
  display: grid;
  gap: 0.75rem;
  padding: 0.9rem;
  border: 1px solid var(--surface-border);
  border-radius: 14px;
  background: var(--surface-card);
  overflow-x: auto;
}

.rs-sheet-preview__head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.75rem;
}

.rs-sheet-preview__head h3,
.rs-sheet-preview__head p,
.rs-sheet-group h4,
.rs-group-title {
  margin: 0;
}

.rs-sheet-preview__head p {
  font-size: 0.82rem;
  color: var(--text-secondary);
}

.rs-sheet-qr {
  width: 72px;
  height: 72px;
  border-radius: 6px;
}

.rs-sheet-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.84rem;
}

.rs-sheet-table th,
.rs-sheet-table td {
  padding: 0.35rem 0.4rem;
  border-bottom: 1px solid var(--surface-border);
  text-align: left;
  vertical-align: middle;
}

.rs-sheet-table td.is-stacked {
  padding-inline-start: 1.1rem;
}

.rs-sheet-meta,
.rs-sheet-cue {
  display: block;
  font-size: 0.76rem;
  color: var(--text-secondary);
}

.rs-day-col {
  text-align: center !important;
  width: 2.2rem;
}

.rs-box {
  display: inline-block;
  width: 14px;
  height: 14px;
  border: 1.5px solid var(--text-primary);
  border-radius: 3px;
}

.rs-qr-wrap {
  display: grid;
  justify-items: center;
  gap: 0.45rem;
  padding: 0.9rem;
  border: 1px solid var(--surface-border);
  border-radius: 14px;
  background: var(--surface-card);
}

.rs-qr-img {
  width: 180px;
  height: 180px;
  border-radius: 8px;
}

.rs-qr-caption {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.82rem;
  color: var(--text-secondary);
}

.rs-starter-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: 0.75rem;
}

.rs-starter-card {
  display: grid;
  gap: 0.5rem;
  padding: 0.85rem;
  border: 1px solid var(--surface-border);
  border-radius: 14px;
  background: var(--surface-card);
}

.rs-starter-card p {
  margin: 0;
  font-size: 0.84rem;
  color: var(--text-secondary);
}

.rs-starter-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.4rem;
}

.rs-badge,
.rs-dup-badge {
  padding: 0.15rem 0.5rem;
  border-radius: 999px;
  border: 1px solid var(--surface-border);
  background: var(--page-bg);
  font-size: 0.74rem;
  font-weight: 600;
  white-space: nowrap;
}

.rs-import-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.65rem;
}

.rs-import-head h3 {
  margin: 0;
}

.rs-import-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.5rem;
}

.rs-import-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  padding: 0.55rem;
  border: 1px solid var(--surface-border);
  border-radius: 12px;
  background: var(--surface-card);
}

.rs-import-row.is-dup {
  opacity: 0.72;
}

.rs-import-fields {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  flex: 1 1 14rem;
  min-width: 0;
}

.rs-import-fields .rs-input--compact {
  flex: 1 1 10rem;
}

.rs-replace-confirm {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  padding: 0.65rem 0.8rem;
  border: 1px solid color-mix(in srgb, var(--danger) 40%, var(--surface-border));
  border-radius: 12px;
  font-size: 0.84rem;
}

.rs-link-btn {
  justify-self: start;
  min-height: 44px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--text-primary);
  font: inherit;
  font-size: 0.85rem;
  font-weight: 600;
  text-decoration: underline;
  cursor: pointer;
}

.rs-paste-box {
  display: grid;
  gap: 0.55rem;
}

.rs-note,
.rs-empty,
.rs-error {
  margin: 0;
  font-size: 0.85rem;
}

.rs-error {
  color: var(--danger);
  font-weight: 600;
}
</style>

<style>
.routine-print-portal {
  display: none;
}

@media print {
  body.is-printing-routine > *:not(.routine-print-portal) {
    display: none !important;
  }

  body.is-printing-routine .routine-print-portal {
    display: block !important;
    padding: 16px;
    color: #0c110d;
    background: rgb(255, 255, 255);
    font-family: Inter, system-ui, sans-serif;
  }

  .routine-print-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    margin-bottom: 14px;
    border-bottom: 2px solid #0c110d;
    padding-bottom: 8px;
  }

  .routine-print-head h1 {
    margin: 0;
    font-size: 20px;
  }

  .routine-print-head p {
    margin: 2px 0 0;
    font-size: 12px;
  }

  .routine-print-qr {
    width: 72px;
    height: 72px;
  }

  .routine-print-group {
    margin-bottom: 12px;
  }

  .routine-print-group h2 {
    margin: 0 0 4px;
    font-size: 14px;
  }

  .routine-print-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
  }

  .routine-print-table th,
  .routine-print-table td {
    padding: 4px 6px;
    border: 1px solid #0c110d;
    text-align: left;
  }

  .routine-print-table .pw-col {
    width: 34px;
    text-align: center;
  }

  .routine-print-table .pw-stacked {
    padding-left: 18px;
  }

  .pw-cue {
    font-size: 11px;
    opacity: 0.8;
  }

  .pw-box {
    display: inline-block;
    width: 12px;
    height: 12px;
    border: 1.5px solid #0c110d;
  }
}
</style>
