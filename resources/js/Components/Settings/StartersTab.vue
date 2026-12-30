<script setup>
import { inject } from 'vue';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Moon,
  Plus,
  Share2,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Zap,
} from 'lucide-vue-next';
import { SETTINGS_CTX_KEY } from './settingsContext';

const {
  computedEditorWindows,
  copySuccessType,
  editingStudioProtocol,
  exportJsonString,
  exportShareUrl,
  exportTargetProtocol,
  handleCopyJson,
  handleCopyShareUrl,
  handleDeleteStudioProtocol,
  handleDownloadJson,
  handleImportFileUpload,
  handleOpenWizard,
  handleSaveStudioProtocol,
  handleSelectProtocol,
  handleStarterOptionChange,
  handleSubmitImport,
  importJsonInput,
  importValidationError,
  openCloneProtocol,
  openCreateProtocol,
  openExportProtocol,
  openImportProtocolModal,
  presetToCloneId,
  protocolToneClass,
  resolveProtocolIconComponent,
  resolvedAllProtocols,
  shareModalMode,
  starterHabitOption,
  studioView,
  activeProtocol,
  activeProtocolId,
  habits,
} = inject(SETTINGS_CTX_KEY);
</script>

<template>
<section class="pset-pane" aria-labelledby="pset-routines-title">
  <!-- Inline List View -->
  <template v-if="studioView === 'list'">
    <div class="pset-panel__head">
      <div>
        <h4 id="pset-routines-title" class="pset-h4">Routines &amp; blueprints</h4>
        <p class="pset-muted">Activate a starter list or manage custom JSON exports.</p>
      </div>
      <div class="pset-actions-start">
        <button id="proto-studio-import-btn" type="button" class="pset-btn pset-btn--secondary" @click="openImportProtocolModal">
          <Upload :size="15" aria-hidden="true" />
          <span>Import JSON</span>
        </button>
        <button id="proto-studio-create-btn" type="button" class="pset-btn pset-btn--primary" @click="openCreateProtocol">
          <Plus :size="15" aria-hidden="true" />
          <span>New routine</span>
        </button>
      </div>
    </div>

    <ul class="pset-routine-list">
      <li
        v-for="proto in resolvedAllProtocols"
        :id="`proto-card-${proto.id}`"
        :key="proto.id"
        class="pset-routine-row"
        :class="[
          protocolToneClass(proto.id),
          { 'pset-routine-row--active': activeProtocolId === proto.id || activeProtocol?.id === proto.id },
        ]"
      >
        <div class="pset-routine-row__info">
          <div class="pset-routine-row__head">
            <span class="pset-routine-icon" aria-hidden="true">
              <component :is="resolveProtocolIconComponent(proto.icon)" :size="16" />
            </span>
            <strong>{{ proto.name }}</strong>
            <span v-if="proto.id.startsWith('custom-') || proto.isRemote" class="pset-tag">Custom</span>
          </div>
          <p class="pset-muted">{{ proto.tagline || proto.description }}</p>
          <div class="pset-routine-hours mono-num">
            <span class="pset-hour-pill pset-tone--morning"><Sun :size="13" aria-hidden="true" /> {{ proto.wakeTime || '05:00' }}</span>
            <span class="pset-hour-pill pset-tone--midday"><Zap :size="13" aria-hidden="true" /> {{ proto.workStart || '08:30' }} to {{ proto.workEnd || '18:00' }}</span>
            <span class="pset-hour-pill pset-tone--evening"><Moon :size="13" aria-hidden="true" /> {{ proto.sleepTime || '22:00' }}</span>
            <span>{{ (proto.habits || []).length }} habits</span>
          </div>
        </div>

        <div class="pset-routine-row__actions">
          <button
            :id="`proto-switch-btn-${proto.id}`"
            type="button"
            class="pset-btn"
            :class="(activeProtocolId === proto.id || activeProtocol?.id === proto.id) ? 'pset-btn--secondary' : 'pset-btn--primary'"
            @click="handleSelectProtocol(proto.id)"
          >
            <Check v-if="activeProtocolId === proto.id || activeProtocol?.id === proto.id" :size="15" aria-hidden="true" />
            <span>{{ (activeProtocolId === proto.id || activeProtocol?.id === proto.id) ? 'Active' : 'Activate' }}</span>
          </button>
          <button
            :id="`proto-clone-btn-${proto.id}`"
            type="button"
            class="pset-btn pset-btn--secondary pset-btn--icon"
            aria-label="Clone routine"
            title="Clone routine"
            @click="openCloneProtocol(proto)"
          >
            <Copy :size="15" aria-hidden="true" />
          </button>
          <button
            :id="`proto-export-btn-${proto.id}`"
            type="button"
            class="pset-btn pset-btn--secondary pset-btn--icon"
            aria-label="Export or share routine"
            title="Export or share routine"
            @click="openExportProtocol(proto)"
          >
            <Share2 :size="15" aria-hidden="true" />
          </button>
          <button
            v-if="proto.id.startsWith('custom-') || proto.isRemote"
            :id="`proto-del-btn-${proto.id}`"
            type="button"
            class="pset-btn pset-btn--danger pset-btn--icon"
            aria-label="Delete custom routine"
            title="Delete custom routine"
            @click="handleDeleteStudioProtocol(proto.id)"
          >
            <Trash2 :size="15" aria-hidden="true" />
          </button>
        </div>
      </li>
    </ul>

    <div class="pset-panel pset-wizard-row">
      <div>
        <strong>Need help choosing?</strong>
        <p class="pset-muted">Answer four quick questions to build a starting list for your schedule.</p>
      </div>
      <button type="button" class="pset-btn pset-btn--secondary" @click="handleOpenWizard">
        <Sparkles :size="15" aria-hidden="true" />
        <span>Open guided setup</span>
      </button>
    </div>
  </template>

  <!-- Inline Routine Editor -->
  <div v-else-if="studioView === 'editor'" id="proto-studio-editor-modal" class="pset-subview">
    <div class="pset-subview__bar">
      <button type="button" class="pset-btn pset-btn--ghost" @click="studioView = 'list'">
        <ArrowLeft :size="16" aria-hidden="true" />
        <span>Back to routines</span>
      </button>
      <h4 class="pset-h4">Custom routine editor</h4>
    </div>

    <label class="pset-field" for="proto-editor-name-input">
      <span>Routine name</span>
      <input id="proto-editor-name-input" v-model="editingStudioProtocol.name" type="text" class="pset-input" placeholder="e.g. Weekday steady list" />
    </label>

    <div class="pset-grid-2">
      <label class="pset-field" for="proto-editor-badge-input">
        <span>Label</span>
        <input id="proto-editor-badge-input" v-model="editingStudioProtocol.badge" type="text" class="pset-input" placeholder="e.g. Custom" />
      </label>
      <label class="pset-field" for="proto-editor-tagline-input">
        <span>Short summary</span>
        <input id="proto-editor-tagline-input" v-model="editingStudioProtocol.tagline" type="text" class="pset-input" placeholder="e.g. Daily focus and sleep hours" />
      </label>
    </div>

    <div class="pset-panel">
      <span class="pset-label">Daily schedule anchors</span>
      <div class="pset-grid-2">
        <label class="pset-field" for="proto-editor-wake-input">
          <span>Wake target</span>
          <input id="proto-editor-wake-input" v-model="editingStudioProtocol.wakeTime" type="time" class="pset-input mono-num" />
        </label>
        <label class="pset-field" for="proto-editor-sleep-input">
          <span>Sleep target</span>
          <input id="proto-editor-sleep-input" v-model="editingStudioProtocol.sleepTime" type="time" class="pset-input mono-num" />
        </label>
        <label class="pset-field" for="proto-editor-work-start-input">
          <span>Work starts</span>
          <input id="proto-editor-work-start-input" v-model="editingStudioProtocol.workStart" type="time" class="pset-input mono-num" />
        </label>
        <label class="pset-field" for="proto-editor-work-end-input">
          <span>Work ends</span>
          <input id="proto-editor-work-end-input" v-model="editingStudioProtocol.workEnd" type="time" class="pset-input mono-num" />
        </label>
      </div>
      <p class="pset-muted mono-num">
        Morning: {{ computedEditorWindows.morning }}, Work: {{ computedEditorWindows.work }}, Evening: {{ computedEditorWindows.evening }}
      </p>
    </div>

    <div class="pset-panel">
      <span class="pset-label">Starting habits</span>
      <div class="pset-grid-3">
        <button
          type="button"
          class="pset-btn"
          :class="starterHabitOption === 'current' ? 'pset-btn--primary' : 'pset-btn--secondary'"
          @click="handleStarterOptionChange('current')"
        >
          Current ({{ (habits || []).length }})
        </button>
        <button
          type="button"
          class="pset-btn"
          :class="starterHabitOption === 'blank' ? 'pset-btn--primary' : 'pset-btn--secondary'"
          @click="handleStarterOptionChange('blank')"
        >
          Clean slate (5)
        </button>
        <button
          type="button"
          class="pset-btn"
          :class="starterHabitOption === 'preset' ? 'pset-btn--primary' : 'pset-btn--secondary'"
          @click="handleStarterOptionChange('preset')"
        >
          From blueprint
        </button>
      </div>
      <select
        v-if="starterHabitOption === 'preset'"
        v-model="presetToCloneId"
        class="pset-select"
        aria-label="Choose blueprint"
        @change="handleStarterOptionChange('preset')"
      >
        <option v-for="p in resolvedAllProtocols" :key="p.id" :value="p.id">
          {{ p.name }} ({{ (p.habits || []).length }} habits)
        </option>
      </select>
      <ul class="pset-mini-list">
        <li v-for="(h, idx) in (editingStudioProtocol.habits || [])" :key="h.id || idx">
          <span>{{ idx + 1 }}. {{ h.name }}</span>
          <span class="mono-num">+{{ h.points }} pts</span>
        </li>
      </ul>
    </div>

    <div class="pset-subview__foot">
      <button type="button" class="pset-btn pset-btn--secondary" @click="studioView = 'list'">Cancel</button>
      <button id="proto-editor-save-btn" type="button" class="pset-btn pset-btn--primary" @click="handleSaveStudioProtocol">
        <Check :size="15" aria-hidden="true" />
        <span>Save &amp; activate</span>
      </button>
    </div>
  </div>

  <!-- Inline Export / Import Share View -->
  <div v-else id="proto-studio-share-modal" class="pset-subview">
    <div class="pset-subview__bar">
      <button type="button" class="pset-btn pset-btn--ghost" @click="studioView = 'list'">
        <ArrowLeft :size="16" aria-hidden="true" />
        <span>Back to routines</span>
      </button>
      <h4 class="pset-h4">{{ shareModalMode === 'export' ? 'Export routine' : 'Import routine' }}</h4>
    </div>

    <template v-if="shareModalMode === 'export'">
      <p class="pset-muted">Share <strong>{{ exportTargetProtocol?.name }}</strong> by link or JSON file.</p>
      <div class="pset-field">
        <label for="proto-share-url-input">Shareable link</label>
        <div class="pset-inline-copy">
          <input id="proto-share-url-input" type="text" readonly :value="exportShareUrl" class="pset-input mono-num" />
          <button id="proto-copy-share-url-btn" type="button" class="pset-btn pset-btn--secondary" @click="handleCopyShareUrl">
            <Check v-if="copySuccessType === 'url'" :size="15" aria-hidden="true" />
            <Copy v-else :size="15" aria-hidden="true" />
            <span>{{ copySuccessType === 'url' ? 'Copied' : 'Copy' }}</span>
          </button>
        </div>
      </div>
      <div class="pset-field">
        <label for="proto-export-json-textarea">Routine JSON</label>
        <textarea id="proto-export-json-textarea" readonly :value="exportJsonString" rows="6" class="pset-textarea mono-num"></textarea>
      </div>
      <div class="pset-subview__foot">
        <button id="proto-copy-json-btn" type="button" class="pset-btn pset-btn--secondary" @click="handleCopyJson">
          <Copy :size="15" aria-hidden="true" />
          <span>Copy JSON</span>
        </button>
        <button id="proto-download-json-btn" type="button" class="pset-btn pset-btn--primary" @click="handleDownloadJson">
          <Download :size="15" aria-hidden="true" />
          <span>Download .json</span>
        </button>
      </div>
    </template>

    <template v-else>
      <p class="pset-muted">Paste a routine JSON manifest or upload a downloaded <code>.json</code> file.</p>
      <p v-if="importValidationError" class="pset-error" role="alert">{{ importValidationError }}</p>
      <label class="pset-field" for="proto-import-json-input">
        <span>Paste JSON</span>
        <textarea id="proto-import-json-input" v-model="importJsonInput" rows="7" class="pset-textarea mono-num" placeholder='{"name": "My routine", "wakeTime": "06:00"}'></textarea>
      </label>
      <label class="pset-field" for="proto-import-file-input">
        <span>Or choose file</span>
        <input id="proto-import-file-input" type="file" accept=".json" class="pset-file" @change="handleImportFileUpload" />
      </label>
      <div class="pset-subview__foot">
        <button type="button" class="pset-btn pset-btn--secondary" @click="studioView = 'list'">Cancel</button>
        <button id="proto-import-submit-btn" type="button" class="pset-btn pset-btn--primary" @click="handleSubmitImport">
          <Upload :size="15" aria-hidden="true" />
          <span>Import &amp; activate</span>
        </button>
      </div>
    </template>
  </div>
</section>

<!-- ── CATEGORIES & ORDER ── -->
</template>
