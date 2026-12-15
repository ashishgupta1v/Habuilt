<script setup>
import { ref, computed, nextTick, watch, onMounted } from 'vue';
import {
  X,
  Sliders,
  Shield,
  Zap,
  Trophy,
  Clock,
  Sparkles,
  Check,
  RotateCcw,
  Briefcase,
  Heart,
  Crown,
  Activity,
  Layers,
  Save,
  Plus,
  Trash2,
  Volume2,
  VolumeX,
  Play,
  Bell,
  MapPin,
  Compass,
  Sun,
  Moon,
  Lock,
  Unlock,
  KeyRound,
  Smartphone,
  Navigation,
  Tag,
  ArrowUp,
  ArrowDown,
  GripVertical,
  Dumbbell,
  Apple,
  Bed,
  Book,
  Flame,
  Target,
  Coffee,
  Users,
  Edit2,
  Palette,
  Copy,
  Download,
  Upload,
  Share2,
  FileText,
  AlertTriangle,
  Bug,
} from 'lucide-vue-next';
import { callLocalApi, purgeUserAccount } from '@/lib/apiClient';
import { clearBrowserSession } from '@/lib/browserSession';
import { clearNativeWidgetSession } from '@/Composables/useNativeWidget';
import { useDialogFocus } from '@/Composables/useDialogFocus';
import {
  telemetry,
  exportDiagnostics,
  sendTestException,
  getTelemetryStatus,
} from '@/lib/telemetry';
import { PROTOCOL_ARCHETYPES, useDynamicProtocols } from '@/Composables/useDynamicProtocols';
import {
  useCategoryTaxonomy,
  DEFAULT_CATEGORIES,
  CATEGORY_ICON_OPTIONS,
  COLOR_PALETTE_PRESETS,
} from '@/Composables/useCategoryTaxonomy';
import {
  isSoundEnabled,
  setSoundEnabled,
  getSoundVolume,
  setSoundVolume,
  getSoundProfile,
  setSoundProfile,
  testSoundEffect,
} from '@/lib/soundEffects';
import { useCircadianAtmosphere, SOLAR_CITY_PRESETS } from '@/Composables/useCircadianAtmosphere';

const props = defineProps({
  isOpen: { type: Boolean, default: false },
  focusReturnTarget: { type: Object, default: null },
  notificationsSupported: { type: Boolean, default: false },
  notificationsEnabled: { type: Boolean, default: false },
  notificationPermission: { type: String, default: 'prompt' },
  progressiveSettings: { type: Object, default: () => ({}) },
  tierThresholds: { type: Object, default: () => ({ floor: 4, half: 8, full: 15, target: 15 }) },
  todayPossibleDailyPoints: { type: Number, default: 15 },
  timeSlotDefinitions: { type: Object, default: () => ({}) },
  allProtocols: { type: Array, default: () => [] },
  customProtocols: { type: Array, default: () => [] },
  activeProtocol: { type: Object, default: null },
  activeProtocolId: { type: String, default: '' },
  isAshish: { type: Boolean, default: false },
  isJyoti: { type: Boolean, default: false },
  displayName: { type: String, default: 'Member' },
  habits: { type: Array, default: () => [] },
  userId: { type: String, default: 'guest' },
});

const emit = defineEmits([
  'close',
  'save-settings',
  'switch-protocol',
  'open-wizard',
  'toast',
  'update-habits',
  'create-protocol',
  'clone-protocol',
  'delete-protocol',
  'import-protocol',
  'toggle-notifications',
]);

const activeTab = ref('reminders');
const advancedTab = ref('scoring');
const showingAdvanced = computed(() => activeTab.value === 'advanced');
const currentSection = computed(() => showingAdvanced.value ? advancedTab.value : activeTab.value);
const settingsSections = [
  { id: 'reminders', label: 'Reminders', icon: Bell },
  { id: 'audio', label: 'Sound', icon: Volume2 },
  { id: 'security', label: 'Account', icon: Shield },
  { id: 'advanced', label: 'Advanced', icon: Sliders },
];
const advancedSections = [
  { id: 'scoring', label: 'Tiers', icon: Trophy },
  { id: 'slots', label: 'Times', icon: Clock },
  { id: 'solar', label: 'Solar timing', icon: Sun },
  { id: 'presets', label: 'Lists', icon: Layers },
  { id: 'taxonomy', label: 'Categories & Order', icon: Tag },
];
const reminderBlocked = computed(() => props.notificationPermission === 'denied');
const remindersOn = computed(() => props.notificationsEnabled && props.notificationPermission === 'granted');
const { dialog, initialFocus, keepTabInside } = useDialogFocus(() => props.isOpen, () => props.focusReturnTarget);

// ── PROCEDURAL AUDIO & HAPTICS STATE ──
const soundEnabled = ref(true);
const soundVolume = ref(75);
const soundProfile = ref('epic'); // 'epic' | 'zen' | 'minimal'
const activeAuditionCue = ref(null);

// ── SCORING & TIERS STATE ──
const scoringMode = ref('percent'); // 'percent' | 'fixed'
const floorPct = ref(25);
const halfPct = ref(50);
const fullPct = ref(100);

const fixedFloor = ref(4);
const fixedHalf = ref(8);
const fixedFull = ref(15);

// ── CUSTOM TIME SLOTS STATE ──
const localSlots = ref({});

const {
  solarCalculationMode,
  userCoordinates,
  computedSolarSchedule,
  setCoordinates,
  detectUserLocation,
  setSolarCalculationMode,
  currentPhase,
} = useCircadianAtmosphere();

const localLat = ref(userCoordinates.value?.lat || 30.7333);
const localLon = ref(userCoordinates.value?.lon || 76.7794);
const localCity = ref(userCoordinates.value?.city || 'Chandigarh / Punjab');
const isGpsLocating = ref(false);

// ── TAXONOMY & REORDERING ENGINE ──
const taxonomySubTab = ref('categories'); // 'categories' | 'order'
const {
  categories: taxonomyCategories,
  reloadCategories: reloadTaxonomyCategories,
  saveCategory: saveTaxonomyCategory,
  deleteCategory: deleteTaxonomyCategory,
  resetToDefaults: resetTaxonomyDefaults,
  getCategoryMeta,
  applyHabitOrder,
  moveHabitUp,
  moveHabitDown,
} = useCategoryTaxonomy(
  () => props.activeProtocolId || props.activeProtocol?.id || 'default',
  () => props.userId || 'guest'
);

const localHabitList = ref([]);
watch(
  () => [props.habits, props.isOpen],
  () => {
    if (props.isOpen) {
      if (typeof reloadTaxonomyCategories === 'function') {
        reloadTaxonomyCategories();
      }
      if (Array.isArray(props.habits)) {
        localHabitList.value = applyHabitOrder(JSON.parse(JSON.stringify(props.habits)));
      }
    }
  },
  { immediate: true, deep: true }
);

const isEditingCategory = ref(false);
const isCategoryFormOpen = ref(false);
const editingCategory = ref({
  id: '',
  label: '',
  accentColor: '#10b981',
  icon: 'Activity',
  defaultPoints: 2,
});

const ICON_MAP = {
  Dumbbell, Apple, Briefcase, Heart, Bed, Activity,
  Zap, Sun, Moon, Book, Shield, Flame, Sparkles,
  Compass, Crown, Target, Coffee, Users
};
const resolveCategoryIconComponent = (iconName) => ICON_MAP[iconName] || Activity;

const openNewCategoryForm = () => {
  editingCategory.value = {
    id: '',
    label: '',
    accentColor: '#10b981',
    icon: 'Activity',
    defaultPoints: 2,
  };
  isEditingCategory.value = false;
  isCategoryFormOpen.value = true;
};

const openEditCategoryForm = (cat) => {
  editingCategory.value = { ...cat };
  isEditingCategory.value = true;
  isCategoryFormOpen.value = true;
};

const handleSaveCategory = () => {
  if (!editingCategory.value.label.trim()) {
    emit('toast', '⚠️ Category name cannot be empty');
    return;
  }
  saveTaxonomyCategory(editingCategory.value);
  isCategoryFormOpen.value = false;
  emit('toast', `✅ Category "${editingCategory.value.label}" saved!`);
};

const handleDeleteCategory = (catId) => {
  deleteTaxonomyCategory(catId);
  emit('toast', '🗑️ Category removed');
};

const handleResetCategories = () => {
  resetTaxonomyDefaults();
  emit('toast', '🔄 Categories reset to system defaults');
};

const handleMoveHabitUp = (habitId) => {
  localHabitList.value = moveHabitUp(localHabitList.value, habitId);
  emit('update-habits', localHabitList.value);
};

const handleMoveHabitDown = (habitId) => {
  localHabitList.value = moveHabitDown(localHabitList.value, habitId);
  emit('update-habits', localHabitList.value);
};

const handleHabitCategoryChange = (habitId, newCatId) => {
  const idx = localHabitList.value.findIndex(h => String(h.id) === String(habitId));
  if (idx >= 0) {
    localHabitList.value[idx].category = newCatId;
    localHabitList.value = [...localHabitList.value];
    emit('update-habits', localHabitList.value);
    emit('toast', `🏷️ Category updated to ${newCatId}`);
  }
};

// ── PROTOCOL STUDIO & INTEROPERABILITY ENGINE ──
const {
  exportProtocolJson,
  generateShareableProtocolUrl,
} = useDynamicProtocols(() => props.userId || 'guest');

const isStudioEditorOpen = ref(false);
const editingStudioProtocol = ref({
  id: '',
  name: '',
  badge: '👤 Custom Protocol',
  icon: 'award',
  tagline: '',
  description: '',
  wakeTime: '05:30',
  workStart: '08:30',
  workEnd: '18:00',
  sleepTime: '22:00',
  habits: [],
});
const starterHabitOption = ref('current');
const presetToCloneId = ref('archetype-founder');

const isShareModalOpen = ref(false);
const shareModalMode = ref('export'); // 'export' | 'import'
const exportTargetProtocol = ref(null);
const exportJsonString = ref('');
const exportShareUrl = ref('');
const importJsonInput = ref('');
const importValidationError = ref('');
const copySuccessType = ref(null);

const resolveProtocolIconComponent = (iconName) => {
  const map = {
    briefcase: Briefcase,
    activity: Activity,
    heart: Heart,
    crown: Crown,
    sparkles: Sparkles,
    award: Trophy,
    sun: Sun,
    moon: Moon,
    zap: Zap,
    edit: Edit2,
  };
  return map[iconName?.toLowerCase()] || Briefcase;
};

const resolvedAllProtocols = computed(() => {
  if (Array.isArray(props.allProtocols) && props.allProtocols.length > 0) {
    return props.allProtocols;
  }
  return [
    PROTOCOL_ARCHETYPES.founder,
    PROTOCOL_ARCHETYPES.longevity,
    PROTOCOL_ARCHETYPES.postpartum,
    PROTOCOL_ARCHETYPES.athlete,
    ...(props.customProtocols || [])
  ];
});

const computedEditorWindows = computed(() => {
  const p = editingStudioProtocol.value;
  return {
    morning: `${p.wakeTime || '05:30'}–${p.workStart || '08:30'}`,
    work: `${p.workStart || '08:30'}–${p.workEnd || '18:00'}`,
    evening: `${p.workEnd || '18:00'}–${p.sleepTime || '22:00'}`,
  };
});

const openCreateProtocol = () => {
  starterHabitOption.value = 'current';
  editingStudioProtocol.value = {
    id: '',
    name: 'My Custom Protocol',
    badge: '👤 Custom',
    icon: 'award',
    tagline: 'Personal daily circadian rhythm & habits',
    description: '',
    wakeTime: '05:30',
    workStart: '08:30',
    workEnd: '18:00',
    sleepTime: '22:00',
    habits: Array.isArray(props.habits) && props.habits.length > 0
      ? JSON.parse(JSON.stringify(props.habits))
      : [
          { id: `c-${Date.now()}-1`, name: 'Morning Sunlight & Hydration', points: 1, category: 'nutrition', timeSlot: 'morning' },
          { id: `c-${Date.now()}-2`, name: 'Spinal Mobility & Movement', points: 2, category: 'fitness', timeSlot: 'morning' },
          { id: `c-${Date.now()}-3`, name: 'Deep Architecture Focus Block', points: 3, category: 'work', timeSlot: 'work' },
          { id: `c-${Date.now()}-4`, name: 'Family & Evening Disconnect', points: 2, category: 'family', timeSlot: 'evening' },
          { id: `c-${Date.now()}-5`, name: 'Target Lights Out Recovery', points: 2, category: 'rest', timeSlot: 'evening' },
        ],
  };
  isStudioEditorOpen.value = true;
};

const openCloneProtocol = (proto) => {
  starterHabitOption.value = 'preset';
  presetToCloneId.value = proto.id;
  editingStudioProtocol.value = {
    id: '',
    name: `${proto.name} (Custom)`,
    badge: '👤 Custom',
    icon: proto.icon || 'award',
    tagline: proto.tagline || '',
    description: proto.description || '',
    wakeTime: proto.wakeTime || '05:30',
    workStart: proto.workStart || '08:30',
    workEnd: proto.workEnd || '18:00',
    sleepTime: proto.sleepTime || '22:00',
    habits: Array.isArray(proto.habits) ? JSON.parse(JSON.stringify(proto.habits)) : [],
  };
  isStudioEditorOpen.value = true;
};

const handleStarterOptionChange = (option) => {
  starterHabitOption.value = option;
  if (option === 'current') {
    editingStudioProtocol.value.habits = Array.isArray(props.habits) ? JSON.parse(JSON.stringify(props.habits)) : [];
  } else if (option === 'blank') {
    editingStudioProtocol.value.habits = [
      { id: `c-${Date.now()}-1`, name: 'Morning Water & Sunlight', points: 1, category: 'nutrition', timeSlot: 'morning' },
      { id: `c-${Date.now()}-2`, name: 'Daily Movement (30 min)', points: 2, category: 'fitness', timeSlot: 'morning' },
      { id: `c-${Date.now()}-3`, name: 'Primary Focus Sprints', points: 3, category: 'work', timeSlot: 'work' },
      { id: `c-${Date.now()}-4`, name: 'Evening Walk / Disconnect', points: 1, category: 'family', timeSlot: 'evening' },
      { id: `c-${Date.now()}-5`, name: 'Target Sleep Lights Out', points: 2, category: 'rest', timeSlot: 'evening' },
    ];
  } else if (option === 'preset') {
    const found = (resolvedAllProtocols.value || []).find(p => p.id === presetToCloneId.value || p.key === presetToCloneId.value);
    if (found && Array.isArray(found.habits)) {
      editingStudioProtocol.value.habits = JSON.parse(JSON.stringify(found.habits));
    }
  }
};

const handleSaveStudioProtocol = () => {
  if (!editingStudioProtocol.value.name.trim()) {
    emit('toast', '⚠️ Protocol name is required');
    return;
  }
  emit('create-protocol', editingStudioProtocol.value);
  isStudioEditorOpen.value = false;
  emit('toast', `✨ Protocol "${editingStudioProtocol.value.name}" Saved & Activated!`);
};

const handleDeleteStudioProtocol = (protoId) => {
  emit('delete-protocol', protoId);
  emit('toast', '🗑️ Custom Protocol Removed');
};

const openExportProtocol = (proto) => {
  exportTargetProtocol.value = proto;
  exportJsonString.value = exportProtocolJson(proto);
  exportShareUrl.value = generateShareableProtocolUrl(proto);
  shareModalMode.value = 'export';
  copySuccessType.value = null;
  isShareModalOpen.value = true;
};

const openImportProtocolModal = () => {
  importJsonInput.value = '';
  importValidationError.value = '';
  shareModalMode.value = 'import';
  copySuccessType.value = null;
  isShareModalOpen.value = true;
};

const handleCopyJson = async () => {
  try {
    await navigator.clipboard.writeText(exportJsonString.value);
    copySuccessType.value = 'json';
    emit('toast', '📋 JSON copied to clipboard!');
    setTimeout(() => { copySuccessType.value = null; }, 2000);
  } catch (e) {
    emit('toast', '⚠️ Copy failed');
  }
};

const handleCopyShareUrl = async () => {
  try {
    await navigator.clipboard.writeText(exportShareUrl.value);
    copySuccessType.value = 'url';
    emit('toast', '🔗 Shareable link copied!');
    setTimeout(() => { copySuccessType.value = null; }, 2000);
  } catch (e) {
    emit('toast', '⚠️ Copy failed');
  }
};

const handleDownloadJson = () => {
  try {
    const protoName = (exportTargetProtocol.value?.name || 'custom-protocol').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const blob = new Blob([exportJsonString.value], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `habuilt-${protoName}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    emit('toast', '💾 Protocol JSON downloaded!');
  } catch (e) {
    emit('toast', '⚠️ Download failed');
  }
};

const handleImportFileUpload = (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    importJsonInput.value = e.target.result;
  };
  reader.readAsText(file);
};

const handleSubmitImport = () => {
  if (!importJsonInput.value.trim()) {
    importValidationError.value = 'Please paste JSON payload or choose a file.';
    return;
  }
  try {
    const parsed = JSON.parse(importJsonInput.value);
    const proto = parsed.protocol || parsed;
    if (!proto.name) {
      importValidationError.value = 'Invalid format: protocol name is missing.';
      return;
    }
    emit('import-protocol', parsed);
    isShareModalOpen.value = false;
    emit('toast', `📥 Protocol "${proto.name}" Imported & Activated!`);
  } catch (err) {
    importValidationError.value = 'Syntax error: Invalid JSON syntax.';
  }
};

// Sync state on open
watch(
  () => props.isOpen,
  (open) => {
    if (open) {
      activeTab.value = 'reminders';
      advancedTab.value = 'scoring';
      const custom = props.progressiveSettings?.customTiers || {};
      if (custom.isFixed) {
        scoringMode.value = 'fixed';
        fixedFloor.value = custom.floor || 4;
        fixedHalf.value = custom.half || 8;
        fixedFull.value = custom.full || 15;
      } else {
        scoringMode.value = 'percent';
        floorPct.value = custom.floorPct !== undefined ? custom.floorPct : 25;
        halfPct.value = custom.halfPct !== undefined ? custom.halfPct : 50;
        fullPct.value = custom.fullPct !== undefined ? custom.fullPct : 100;
      }

      // Clone slot definitions
      const currentDefs = props.progressiveSettings?.customTimeSlots || props.timeSlotDefinitions || {};
      localSlots.value = JSON.parse(JSON.stringify(currentDefs));

      // Hydrate audio synthesis settings
      soundEnabled.value = isSoundEnabled();
      soundVolume.value = Math.round(getSoundVolume() * 100);
      soundProfile.value = getSoundProfile();

      if (userCoordinates.value) {
        localLat.value = userCoordinates.value.lat || 30.7333;
        localLon.value = userCoordinates.value.lon || 76.7794;
        localCity.value = userCoordinates.value.city || 'Chandigarh / Punjab';
      }
    }
  },
  { immediate: true }
);

// Preview calculated points for percent mode
const previewPoints = computed(() => {
  const target = props.todayPossibleDailyPoints || 15;
  if (scoringMode.value === 'fixed') {
    return {
      floor: Math.max(1, Number(fixedFloor.value) || 4),
      half: Math.max(1, Number(fixedHalf.value) || 8),
      full: Math.max(1, Number(fixedFull.value) || 15),
      target,
    };
  }
  const f = Math.max(1, Math.round(target * (floorPct.value / 100)));
  const h = Math.max(f + 1, Math.round(target * (halfPct.value / 100)));
  const u = Math.max(h + 1, Math.round(target * (fullPct.value / 100)));
  return {
    floor: f,
    half: h,
    full: u,
    target,
  };
});

// Reset tiers to standard 25 / 50 / 100
const resetTiersToDefault = () => {
  scoringMode.value = 'percent';
  floorPct.value = 25;
  halfPct.value = 50;
  fullPct.value = 100;
  emit('toast', 'Reset to recommended 25% / 50% / 100% percentages');
};

// Reset slots to protocol baseline
const resetSlotsToDefault = () => {
  localSlots.value = JSON.parse(JSON.stringify(props.timeSlotDefinitions || {}));
  emit('toast', 'Time slots reset to protocol defaults');
};

// Add custom slot
const addCustomSlot = () => {
  const newKey = `slot_${Date.now()}`;
  localSlots.value[newKey] = {
    label: 'Custom Routine Window',
    time: '12:00–14:00',
    emoji: '⭐',
    color: '#D4A03E',
  };
};

const removeCustomSlot = (slotKey) => {
  const updated = { ...localSlots.value };
  delete updated[slotKey];
  localSlots.value = updated;
};

// Save all settings
const handleSaveAll = () => {
  let customTiersPayload = null;

  if (scoringMode.value === 'fixed') {
    customTiersPayload = {
      isFixed: true,
      floor: Number(fixedFloor.value) || 4,
      half: Number(fixedHalf.value) || 8,
      full: Number(fixedFull.value) || 15,
    };
  } else {
    // If customized percentage or standard
    customTiersPayload = {
      isFixed: false,
      floorPct: Number(floorPct.value) || 25,
      halfPct: Number(halfPct.value) || 50,
      fullPct: Number(fullPct.value) || 100,
      floor: previewPoints.value.floor,
      half: previewPoints.value.half,
      full: previewPoints.value.full,
    };
  }

  const updatedSettings = {
    ...props.progressiveSettings,
    customTiers: customTiersPayload,
    customTimeSlots: localSlots.value,
  };

  // Persist procedural sound settings
  setSoundEnabled(soundEnabled.value);
  setSoundVolume(soundVolume.value / 100);
  setSoundProfile(soundProfile.value);

  emit('save-settings', updatedSettings);
  if (localHabitList.value.length > 0) {
    emit('update-habits', localHabitList.value);
  }
  emit('toast', '⚡ Protocol, Scoring & Taxonomy saved!');
  emit('close');
};

const handleToggleSound = () => {
  soundEnabled.value = !soundEnabled.value;
  setSoundEnabled(soundEnabled.value);
  emit('toast', soundEnabled.value ? 'Sound is on.' : 'Sound is off.');
};

const handleVolumeChange = () => {
  setSoundVolume(soundVolume.value / 100);
};

const handleSetProfile = (profile) => {
  soundProfile.value = profile;
  setSoundProfile(profile);
  testSoundEffect('anchor');
  const soundNames = { epic: 'Bright', zen: 'Quiet', minimal: 'Short' };
  emit('toast', `Sound: ${soundNames[profile] || 'Custom'}`);
};

const auditionCue = (cueType) => {
  activeAuditionCue.value = cueType;
  testSoundEffect(cueType);
  setTimeout(() => {
    if (activeAuditionCue.value === cueType) activeAuditionCue.value = null;
  }, 1000);
};

const handleSelectProtocol = (protoId) => {
  emit('switch-protocol', protoId);
  emit('close');
};

const handleOpenWizard = () => {
  emit('close');
  emit('open-wizard');
};

// ── TAB 5: VAULT & SOLAR EPHEMERIS HANDLERS ──
const handleApplyCityPreset = (preset) => {
  localLat.value = preset.lat;
  localLon.value = preset.lon;
  localCity.value = preset.city;
  setCoordinates(preset.lat, preset.lon, preset.city);
  emit('toast', `📍 Solar Coordinates: ${preset.city}`);
};

const handleSaveCustomCoords = () => {
  const lat = parseFloat(localLat.value);
  const lon = parseFloat(localLon.value);
  if (isNaN(lat) || isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    emit('toast', '⚠️ Invalid coordinates. Lat: -90..90, Lon: -180..180');
    return;
  }
  setCoordinates(lat, lon, localCity.value || 'Custom Coordinates');
  emit('toast', `📍 Coordinates updated (${lat.toFixed(4)}°, ${lon.toFixed(4)}°)`);
};

const handleDetectGps = async () => {
  isGpsLocating.value = true;
  try {
    const res = await detectUserLocation();
    localLat.value = res.lat;
    localLon.value = res.lon;
    localCity.value = res.city;
    emit('toast', `🛰️ GPS Detected: ${res.lat}°, ${res.lon}°`);
  } catch (err) {
    emit('toast', `⚠️ GPS Error: ${err.message || 'Location unavailable'}`);
  } finally {
    isGpsLocating.value = false;
  }
};

const handleToggleSolarMode = (mode) => {
  setSolarCalculationMode(mode);
  emit('toast', mode === 'astronomical' ? '☀️ NOAA Solar Ephemeris Active' : '⏰ Fixed Schedule Active');
};

// ── ACCOUNT & DATA MANAGEMENT (Apple 5.1.1(v) & GDPR) ──
const isDeleteConfirmOpen = ref(false);
const deleteConfirmText = ref('');
const deleteTrigger = ref(null);
const deleteInput = ref(null);

async function setDeleteConfirmation(open) {
  isDeleteConfirmOpen.value = open;
  deleteConfirmText.value = '';
  await nextTick();
  (open ? deleteInput.value : deleteTrigger.value)?.focus();
}
const isDeletingAccount = ref(false);

const handleExportAllUserData = async () => {
  try {
    const guest = typeof localStorage !== 'undefined' && localStorage.getItem('habuilt_guest_mode') === 'true';
    if (guest || props.userId === 'guest') {
      emit('toast', 'Guest data stays on this device. Sign in to export an account.');
      return;
    }
    const exportData = await callLocalApi('/api/account-export', 'GET', null, { returnError: true });
    if (!exportData || exportData.success === false || exportData.error || exportData.user_id !== props.userId) {
      emit('toast', 'Export failed. Sign in and try again.');
      return;
    }
    const jsonStr = JSON.stringify(exportData, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `habuilt-data-export-${props.userId}-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    emit('toast', '📦 All personal data exported to JSON.');
  } catch (err) {
    emit('toast', `⚠️ Export failed: ${err.message}`);
  }
};

const handleConfirmAccountDeletion = async () => {
  if (deleteConfirmText.value !== 'DELETE') {
    emit('toast', '⚠️ Type DELETE in uppercase to confirm.');
    return;
  }
  isDeletingAccount.value = true;
  try {
    const result = await purgeUserAccount(props.userId);
    if (!result?.success) {
      emit('toast', result?.guest
        ? 'Guest mode stays on this device. Sign in to delete an account.'
        : 'Account data was not deleted.');
      return;
    }
    try {
      await clearBrowserSession();
    } catch {}
    try {
      await clearNativeWidgetSession({ wipeDisplay: true });
    } catch {}
    if (typeof localStorage !== 'undefined') {
      const keysToRemove = Object.keys(localStorage).filter(k => k.startsWith('habuilt_'));
      keysToRemove.forEach(k => localStorage.removeItem(k));
    }
    emit('toast', result.auth_user_deleted
      ? 'App data and your account were deleted.'
      : 'App data was removed.');
    setTimeout(() => {
      window.location.href = '/auth';
    }, 1600);
  } catch (e) {
    emit('toast', `⚠️ Deletion error: ${e.message}`);
  } finally {
    isDeletingAccount.value = false;
  }
};

// ── Sentry & Continuous Error Telemetry Diagnostics ──
const telemetryStatus = ref(getTelemetryStatus());
const isSendingTestTelemetry = ref(false);
const testTelemetryMessage = ref('');
const serverSentryConfigured = ref(false);

onMounted(async () => {
  try {
    const response = await fetch('/api/telemetry/health', { headers: { Accept: 'application/json' } });
    const body = await response.json();
    serverSentryConfigured.value = Boolean(body && body.sentry_configured);
  } catch {
    serverSentryConfigured.value = false;
  }
});

const refreshTelemetryStatus = () => {
  telemetryStatus.value = getTelemetryStatus();
};

const handleSendTestTelemetry = async () => {
  isSendingTestTelemetry.value = true;
  testTelemetryMessage.value = '';
  try {
    const res = await sendTestException('settings_vault_probe');
    refreshTelemetryStatus();
    const upstreamNote = telemetryStatus.value.sentryDsnConfigured ? ' (Sentry Upstream Relayed)' : ' (Sovereign Buffer)';
    testTelemetryMessage.value = `✅ Anomaly (${res.id}) routed to tunnel${upstreamNote}`;
    emit('toast', '🚀 Test exception delivered through Sentry tunnel.');
  } catch (err) {
    testTelemetryMessage.value = `⚠️ Error: ${err.message}`;
  } finally {
    isSendingTestTelemetry.value = false;
  }
};

const handleExportDiagnosticsArchive = () => {
  exportDiagnostics();
  emit('toast', '📦 Diagnostic dump exported to JSON.');
};

const handlePurgeTelemetryBuffer = () => {
  telemetry.clearBuffer();
  refreshTelemetryStatus();
  emit('toast', '🧹 Local telemetry buffer purged.');
};
</script>

<template>
  <div v-if="isOpen" class="modal-backdrop" @click.self="emit('close')">
    <div ref="dialog" class="modal-card modal-card--lg proto-settings-modal modal-card--protocol-settings"
      role="dialog" aria-modal="true" aria-labelledby="habuilt-settings-title"
      @keydown.stop @keydown.tab="keepTabInside" @keydown.escape.prevent="emit('close')">
      <!-- Modal Header -->
      <div class="modal-header">
        <div class="modal-title-wrap">
          <div class="modal-icon-badge">
            <Sliders class="icon-md icon-gold" />
          </div>
          <div>
            <h3 id="habuilt-settings-title" class="modal-title">Settings</h3>
          </div>
        </div>
        <button ref="initialFocus" type="button" class="modal-close-btn" @click="emit('close')" aria-label="Close">
          <X class="icon-sm" />
        </button>
      </div>

      <div class="proto-settings-tabs" role="group" aria-label="Settings sections">
        <button v-for="section in settingsSections" :key="section.id" type="button"
          class="proto-settings-tab" :class="{ 'proto-settings-tab--active': activeTab === section.id }"
          :aria-pressed="activeTab === section.id" @click="activeTab = section.id">
          <component :is="section.icon" class="icon-xs" aria-hidden="true" />
          <span>{{ section.label }}</span>
        </button>
      </div>
      <div v-if="showingAdvanced" class="proto-settings-tabs proto-settings-tabs--advanced" role="group" aria-label="Advanced settings sections">
        <button v-for="section in advancedSections" :key="section.id" type="button"
          class="proto-settings-tab" :class="{ 'proto-settings-tab--active': advancedTab === section.id }"
          :aria-pressed="advancedTab === section.id" @click="advancedTab = section.id">
          <component :is="section.icon" class="icon-xs" aria-hidden="true" />
          <span>{{ section.label }}</span>
        </button>
      </div>

      <!-- Modal Body -->
      <div class="modal-body proto-settings-body">
        <!-- ── TAB 1: MILESTONE SCORING TIERS ── -->
        <section v-if="currentSection === 'reminders'" class="proto-section" aria-labelledby="habuilt-reminders-title">
          <div class="proto-card proto-reminders">
            <h4 id="habuilt-reminders-title">Habit reminders</h4>
            <p class="proto-muted">Get a notification on this device when a scheduled habit starts.</p>
            <div aria-live="polite">
              <p v-if="!notificationsSupported">Notifications are unavailable on this device.</p>
              <template v-else-if="reminderBlocked">
                <p>Notifications are blocked</p>
                <p class="proto-muted">Allow notifications for Habuilt in your browser or device settings, then return here.</p>
              </template>
              <p v-else>{{ remindersOn ? 'Reminders are on' : 'Reminders are paused' }}</p>
            </div>
            <button v-if="notificationsSupported && !reminderBlocked" type="button" class="btn btn--secondary"
              @click="emit('toggle-notifications')">{{ remindersOn ? 'Pause reminders' : 'Enable reminders' }}</button>
          </div>
        </section>
        <div v-else-if="currentSection === 'scoring'" class="proto-section">
          <div class="proto-info-banner">
            <Sparkles class="icon-sm icon-gold" />
            <p>
              Habuilt dynamically scales milestones against your scheduled daily points
              <strong>({{ todayPossibleDailyPoints }} pts today)</strong>. Adjust percentages or set fixed point overrides.
            </p>
          </div>

          <!-- Mode Toggle -->
          <div class="proto-mode-selector">
            <button
              type="button"
              class="proto-mode-btn"
              :class="{ 'proto-mode-btn--active': scoringMode === 'percent' }"
              @click="scoringMode = 'percent'"
            >
              <span>Dynamic Percentage (%)</span>
              <small>Auto-scales to your daily habits</small>
            </button>
            <button
              type="button"
              class="proto-mode-btn"
              :class="{ 'proto-mode-btn--active': scoringMode === 'fixed' }"
              @click="scoringMode = 'fixed'"
            >
              <span>Fixed Points (pts)</span>
              <small>Hardcoded absolute thresholds</small>
            </button>
          </div>

          <!-- Dynamic Percent Controls -->
          <div v-if="scoringMode === 'percent'" class="proto-sliders-grid">
            <!-- Floor -->
            <div class="proto-tier-control proto-tier-control--floor">
              <div class="proto-tier-control__head">
                <div class="proto-tier-control__label">
                  <Shield class="icon-xs proto-ink" />
                  <strong>Floor Tier (Safety Net)</strong>
                </div>
                <div class="proto-tier-control__value">
                  <span class="mono-num">{{ floorPct }}%</span>
                  <span class="proto-pts-chip mono-num">≈ {{ previewPoints.floor }} pts</span>
                </div>
              </div>
              <input
                type="range"
                min="10"
                max="40"
                step="5"
                v-model.number="floorPct"
                class="proto-slider proto-slider--floor"
              />
              <p class="proto-tier-control__desc">Minimum baseline to protect momentum and streaks on low-energy days.</p>
            </div>

            <!-- Half -->
            <div class="proto-tier-control proto-tier-control--half">
              <div class="proto-tier-control__head">
                <div class="proto-tier-control__label">
                  <Zap class="icon-xs text-sky-400" />
                  <strong>Half Protocol (Solid Rhythm)</strong>
                </div>
                <div class="proto-tier-control__value">
                  <span class="mono-num">{{ halfPct }}%</span>
                  <span class="proto-pts-chip mono-num">≈ {{ previewPoints.half }} pts</span>
                </div>
              </div>
              <input
                type="range"
                min="35"
                max="75"
                step="5"
                v-model.number="halfPct"
                class="proto-slider proto-slider--half"
              />
              <p class="proto-tier-control__desc">Represents solid day execution when office or travel compresses your schedule.</p>
            </div>

            <!-- Full -->
            <div class="proto-tier-control proto-tier-control--full">
              <div class="proto-tier-control__head">
                <div class="proto-tier-control__label">
                  <Trophy class="icon-xs proto-ink" />
                  <strong>Full Target (Peak Performance)</strong>
                </div>
                <div class="proto-tier-control__value">
                  <span class="mono-num">{{ fullPct }}%</span>
                  <span class="proto-pts-chip mono-num">≈ {{ previewPoints.full }} pts</span>
                </div>
              </div>
              <input
                type="range"
                min="80"
                max="120"
                step="5"
                v-model.number="fullPct"
                class="proto-slider proto-slider--full"
              />
              <p class="proto-tier-control__desc">Your daily peak goal for maximum wallet points and XP velocity.</p>
            </div>
          </div>

          <!-- Fixed Points Controls -->
          <div v-else class="proto-fixed-grid">
            <div class="proto-fixed-item">
              <label><Shield class="icon-xs proto-ink" /> Floor Threshold</label>
              <div class="proto-input-wrap">
                <input type="number" min="1" max="100" v-model.number="fixedFloor" class="proto-num-input" />
                <span>pts</span>
              </div>
            </div>
            <div class="proto-fixed-item">
              <label><Zap class="icon-xs text-sky-400" /> Half Threshold</label>
              <div class="proto-input-wrap">
                <input type="number" min="1" max="100" v-model.number="fixedHalf" class="proto-num-input" />
                <span>pts</span>
              </div>
            </div>
            <div class="proto-fixed-item">
              <label><Trophy class="icon-xs proto-ink" /> Full Threshold</label>
              <div class="proto-input-wrap">
                <input type="number" min="1" max="100" v-model.number="fixedFull" class="proto-num-input" />
                <span>pts</span>
              </div>
            </div>
          </div>

          <!-- Live Milestone Preview Deck -->
          <div class="proto-preview-deck">
            <span class="proto-preview-tag">LIVE PREVIEW ON TODAY'S GAUGE</span>
            <div class="proto-preview-grid">
              <div class="proto-preview-box">
                <span class="proto-preview-title">Floor</span>
                <span class="proto-preview-val mono-num">{{ previewPoints.floor }} pts</span>
              </div>
              <div class="proto-preview-box">
                <span class="proto-preview-title">Half</span>
                <span class="proto-preview-val mono-num">{{ previewPoints.half }} pts</span>
              </div>
              <div class="proto-preview-box">
                <span class="proto-preview-title">Full Target</span>
                <span class="proto-preview-val mono-num">{{ previewPoints.full }} pts</span>
              </div>
            </div>
          </div>

          <div class="proto-section-actions">
            <button type="button" class="btn btn--ghost btn--sm" @click="resetTiersToDefault">
              <RotateCcw class="icon-xs" /> <span>Reset to Defaults (25% / 50% / 100%)</span>
            </button>
          </div>
        </div>

        <!-- ── TAB 2: TIME SLOT WINDOWS ── -->
        <div v-else-if="currentSection === 'slots'" class="proto-section">
          <div class="proto-info-banner">
            <Clock class="icon-sm icon-gold" />
            <p>
              Customize your circadian time slot labels and hours. Habits mapped to these keys will
              group automatically in your checklist.
            </p>
          </div>

          <div class="proto-slots-list">
            <div
              v-for="(slot, key) in localSlots"
              :key="key"
              class="proto-slot-row"
            >
              <div class="proto-slot-emoji">
                <input
                  type="text"
                  v-model="slot.emoji"
                  maxlength="2"
                  class="proto-emoji-input"
                  title="Emoji Icon"
                />
              </div>
              <div class="proto-slot-fields">
                <div class="proto-slot-field">
                  <label>Slot Label</label>
                  <input type="text" v-model="slot.label" class="proto-text-input" placeholder="e.g. Morning Routine" />
                </div>
                <div class="proto-slot-field proto-slot-field--time">
                  <label>Time Window</label>
                  <input type="text" v-model="slot.time" class="proto-text-input" placeholder="e.g. 05:00–08:30" />
                </div>
              </div>
              <button
                v-if="!['morning', 'work', 'evening'].includes(key)"
                type="button"
                class="proto-slot-del-btn"
                @click="removeCustomSlot(key)"
                title="Remove slot"
              >
                <Trash2 class="icon-xs proto-ink" />
              </button>
            </div>
          </div>

          <div class="proto-slots-actions">
            <button type="button" class="btn btn--secondary btn--sm" @click="addCustomSlot">
              <Plus class="icon-xs" /> <span>Add Custom Window</span>
            </button>
            <button type="button" class="btn btn--ghost btn--sm" @click="resetSlotsToDefault">
              <RotateCcw class="icon-xs" /> <span>Reset to Protocol Defaults</span>
            </button>
          </div>
        </div>

        <!-- ── TAB 3: PROTOCOL STUDIO & ARCHETYPES ── -->
        <div v-else-if="currentSection === 'presets'" class="proto-section proto-section--studio animate-fadeIn">
          <div class="proto-studio-header flex items-center justify-between mb-3 pb-3 border-b border-slate-200">
            <div>
              <h3 class="proto-strong flex items-center gap-2">
                <Layers class="icon-xs icon-gold" />
                <span>Protocol Studio &amp; Archetypes</span>
              </h3>
              <p class="proto-muted mt-0.5">
                Design custom protocols, clone blueprints, or export and share your routine.
              </p>
            </div>
            <div class="flex items-center gap-2">
              <button
                type="button"
                class="btn btn--secondary btn--xs"
                @click="openImportProtocolModal"
                id="proto-studio-import-btn"
                title="Import protocol from JSON or share link"
              >
                <Upload class="icon-xs" />
                <span>Import JSON</span>
              </button>
              <button
                type="button"
                class="btn btn--primary-action btn--xs"
                @click="openCreateProtocol"
                id="proto-studio-create-btn"
              >
                <Plus class="icon-xs" />
                <span>+ Create Protocol</span>
              </button>
            </div>
          </div>

          <div class="proto-presets-grid">
            <div
              v-for="proto in (resolvedAllProtocols || [])"
              :key="proto.id"
              class="proto-preset-card"
              :class="{ 'proto-preset-card--active': activeProtocolId === proto.id || activeProtocol?.id === proto.id }"
              :id="`proto-card-${proto.id}`"
            >
              <div class="proto-preset-card__head">
                <div class="proto-preset-card__icon">
                  <component :is="resolveProtocolIconComponent(proto.icon)" class="icon-sm" />
                </div>
                <div class="proto-preset-card__info">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <h4 class="proto-preset-card__title">{{ proto.name }}</h4>
                    <span v-if="proto.id.startsWith('custom-') || proto.isRemote" class="proto-cat-custom-pill">Custom</span>
                  </div>
                  <span class="proto-preset-card__badge">
                    {{ (proto.habits || []).length }} Habits • {{ proto.badge || 'Blueprint' }}
                  </span>
                </div>
              </div>

              <p class="proto-preset-card__desc">{{ proto.tagline || proto.description }}</p>

              <!-- Circadian Anchors Pill -->
              <div class="proto-circadian-pill mono-num proto-muted proto-panel proto-line px-2 py-1.5 rounded-lg mb-2 flex items-center justify-between">
                <span>🌅 {{ proto.wakeTime || '05:00' }}</span>
                <span>⚡ {{ proto.workStart || '08:30' }}–{{ proto.workEnd || '18:00' }}</span>
                <span>🌙 {{ proto.sleepTime || '22:00' }}</span>
              </div>

              <!-- Action Bar -->
              <div class="proto-card-actions-row flex items-center gap-2 mt-auto">
                <button
                  type="button"
                  class="btn btn--sm flex-1"
                  :class="(activeProtocolId === proto.id || activeProtocol?.id === proto.id) ? 'btn--secondary' : 'btn--primary-action'"
                  :id="`proto-switch-btn-${proto.id}`"
                  @click="handleSelectProtocol(proto.id)"
                >
                  <Check v-if="activeProtocolId === proto.id || activeProtocol?.id === proto.id" class="icon-xs" />
                  <span>{{ (activeProtocolId === proto.id || activeProtocol?.id === proto.id) ? 'Active' : 'Activate' }}</span>
                </button>

                <button
                  type="button"
                  class="btn-icon btn-icon--subtle"
                  title="Clone as Custom Protocol"
                  :id="`proto-clone-btn-${proto.id}`"
                  @click="openCloneProtocol(proto)"
                >
                  <Copy class="icon-xs" />
                </button>

                <button
                  type="button"
                  class="btn-icon btn-icon--subtle"
                  title="Export / Share Protocol"
                  :id="`proto-export-btn-${proto.id}`"
                  @click="openExportProtocol(proto)"
                >
                  <Share2 class="icon-xs" />
                </button>

                <button
                  v-if="proto.id.startsWith('custom-') || proto.isRemote"
                  type="button"
                  class="btn-icon btn-icon--danger"
                  title="Delete Custom Protocol"
                  :id="`proto-del-btn-${proto.id}`"
                  @click="handleDeleteStudioProtocol(proto.id)"
                >
                  <Trash2 class="icon-xs" />
                </button>
              </div>
            </div>
          </div>

          <div class="proto-wizard-launch-strip mt-4">
            <div>
              <strong>Looking for guided protocol generation?</strong>
              <p>Run the 4-step interactive Archetype Quiz to tailor circadian windows and habits.</p>
            </div>
            <button type="button" class="btn btn--secondary btn--sm" @click="handleOpenWizard">
              <Sparkles class="icon-xs icon-gold" /> <span>Launch Archetype Wizard</span>
            </button>
          </div>

          <!-- ── SUB-MODAL 1: PROTOCOL STUDIO BUILDER / EDITOR ── -->
          <div v-if="isStudioEditorOpen" class="proto-cat-form-overlay" id="proto-studio-editor-modal">
            <div class="proto-cat-form-card max-w-lg">
              <div class="proto-cat-form-head flex items-center justify-between pb-3 border-b border-slate-200 mb-3">
                <h4 class="proto-strong flex items-center gap-2">
                  <Layers class="icon-xs icon-gold" />
                  <span>Custom Protocol Studio</span>
                </h4>
                <button type="button" class="btn-icon" @click="isStudioEditorOpen = false">
                  <X class="icon-xs" />
                </button>
              </div>

              <div class="proto-cat-form-body space-y-3 max-h-[70vh] overflow-y-auto pr-1">
                <div>
                  <label class="block proto-label mb-1">Protocol Name</label>
                  <input
                    type="text"
                    v-model="editingStudioProtocol.name"
                    id="proto-editor-name-input"
                    placeholder="e.g. Deep Work & Biohacking"
                    class="proto-text-input"
                  />
                </div>

                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="block proto-label mb-1">Badge Pill</label>
                    <input
                      type="text"
                      v-model="editingStudioProtocol.badge"
                      id="proto-editor-badge-input"
                      placeholder="e.g. ⚡ Performance"
                      class="proto-text-input"
                    />
                  </div>
                  <div>
                    <label class="block proto-label mb-1">Tagline</label>
                    <input
                      type="text"
                      v-model="editingStudioProtocol.tagline"
                      id="proto-editor-tagline-input"
                      placeholder="e.g. Daily sprint routine"
                      class="proto-text-input"
                    />
                  </div>
                </div>

                <!-- Circadian Anchors -->
                <div class="proto-panel proto-line rounded-lg p-2.5">
                  <span class="block proto-label mb-2">Circadian Schedule Anchors</span>
                  <div class="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span class="proto-muted block mb-0.5">🌅 Wake-Up Target</span>
                      <input
                        type="time"
                        v-model="editingStudioProtocol.wakeTime"
                        id="proto-editor-wake-input"
                        class="proto-text-input mono-num"
                      />
                    </div>
                    <div>
                      <span class="proto-muted block mb-0.5">🌙 Sleep / Lights Out</span>
                      <input
                        type="time"
                        v-model="editingStudioProtocol.sleepTime"
                        id="proto-editor-sleep-input"
                        class="proto-text-input mono-num"
                      />
                    </div>
                    <div>
                      <span class="proto-muted block mb-0.5">⚡ Work Block Start</span>
                      <input
                        type="time"
                        v-model="editingStudioProtocol.workStart"
                        id="proto-editor-work-start-input"
                        class="proto-text-input mono-num"
                      />
                    </div>
                    <div>
                      <span class="proto-muted block mb-0.5">🏁 Work Block End</span>
                      <input
                        type="time"
                        v-model="editingStudioProtocol.workEnd"
                        id="proto-editor-work-end-input"
                        class="proto-text-input mono-num"
                      />
                    </div>
                  </div>
                  <div class="mt-2 pt-2 proto-line proto-muted mono-num flex items-center justify-between">
                    <span>Morning: {{ computedEditorWindows.morning }}</span>
                    <span>Work: {{ computedEditorWindows.work }}</span>
                    <span>Evening: {{ computedEditorWindows.evening }}</span>
                  </div>
                </div>

                <!-- Starter Habit Source Selector -->
                <div>
                  <label class="block proto-label mb-1.5">Starter Habits Source</label>
                  <div class="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      class="btn btn--xs"
                      :class="starterHabitOption === 'current' ? 'btn--primary-action' : 'btn--secondary'"
                      @click="handleStarterOptionChange('current')"
                    >
                      Current ({{ (habits || []).length }})
                    </button>
                    <button
                      type="button"
                      class="btn btn--xs"
                      :class="starterHabitOption === 'blank' ? 'btn--primary-action' : 'btn--secondary'"
                      @click="handleStarterOptionChange('blank')"
                    >
                      Blank Canvas (5)
                    </button>
                    <button
                      type="button"
                      class="btn btn--xs"
                      :class="starterHabitOption === 'preset' ? 'btn--primary-action' : 'btn--secondary'"
                      @click="handleStarterOptionChange('preset')"
                    >
                      From Blueprint
                    </button>
                  </div>
                  <div v-if="starterHabitOption === 'preset'" class="mt-2">
                    <select
                      v-model="presetToCloneId"
                      @change="handleStarterOptionChange('preset')"
                      class="proto-cat-select w-full max-w-none"
                    >
                      <option v-for="p in resolvedAllProtocols" :key="p.id" :value="p.id">
                        {{ p.name }} ({{ (p.habits || []).length }} habits)
                      </option>
                    </select>
                  </div>
                </div>

                <!-- Included Habits Preview -->
                <div>
                  <div class="flex items-center justify-between mb-1">
                    <span class="proto-label">
                      Included Habits ({{ (editingStudioProtocol.habits || []).length }})
                    </span>
                  </div>
                  <div class="max-h-36 overflow-y-auto space-y-1 proto-panel p-2 rounded-lg proto-line">
                    <div
                      v-for="(h, idx) in (editingStudioProtocol.habits || [])"
                      :key="h.id || idx"
                      class="proto-ink flex items-center justify-between py-0.5 proto-line last:border-0"
                    >
                      <span class="truncate mr-2">#{{ idx + 1 }} {{ h.name }}</span>
                      <span class="proto-ink mono-num proto-muted shrink-0">+{{ h.points }} pts</span>
                    </div>
                  </div>
                </div>
              </div>

              <div class="proto-cat-form-foot flex justify-end gap-2 mt-4 pt-3 proto-line">
                <button type="button" class="btn btn--secondary btn--sm" @click="isStudioEditorOpen = false">
                  Cancel
                </button>
                <button
                  type="button"
                  class="btn btn--primary-action btn--sm"
                  @click="handleSaveStudioProtocol"
                  id="proto-editor-save-btn"
                >
                  <Check class="icon-xs" />
                  <span>Save &amp; Activate</span>
                </button>
              </div>
            </div>
          </div>

          <!-- ── SUB-MODAL 2: EXPORT / IMPORT / SHARE MODAL ── -->
          <div v-if="isShareModalOpen" class="proto-cat-form-overlay" id="proto-studio-share-modal">
            <div class="proto-cat-form-card max-w-md">
              <div class="proto-cat-form-head flex items-center justify-between pb-3 border-b border-slate-200 mb-3">
                <h4 class="proto-strong flex items-center gap-2">
                  <Share2 class="icon-xs text-sky-400" />
                  <span>{{ shareModalMode === 'export' ? 'Export & Share Protocol' : 'Import Protocol' }}</span>
                </h4>
                <button type="button" class="btn-icon" @click="isShareModalOpen = false">
                  <X class="icon-xs" />
                </button>
              </div>

              <!-- Export Mode -->
              <div v-if="shareModalMode === 'export'" class="space-y-3">
                <div class="proto-muted">
                  Share <strong>{{ exportTargetProtocol?.name }}</strong> via one-click link or JSON file.
                </div>

                <!-- One-Click Shareable Link -->
                <div>
                  <label class="block proto-label mb-1">Shareable Universal URL</label>
                  <div class="flex items-center gap-1.5">
                    <input
                      type="text"
                      readonly
                      :value="exportShareUrl"
                      id="proto-share-url-input"
                      class="proto-text-input mono-num proto-muted"
                    />
                    <button
                      type="button"
                      class="btn btn--secondary btn--sm shrink-0"
                      @click="handleCopyShareUrl"
                      id="proto-copy-share-url-btn"
                    >
                      <Check v-if="copySuccessType === 'url'" class="icon-xs proto-ink" />
                      <Copy v-else class="icon-xs" />
                      <span>{{ copySuccessType === 'url' ? 'Copied' : 'Copy' }}</span>
                    </button>
                  </div>
                </div>

                <!-- JSON Payload -->
                <div>
                  <label class="block proto-label mb-1">JSON Blueprint Manifest</label>
                  <textarea
                    readonly
                    :value="exportJsonString"
                    id="proto-export-json-textarea"
                    rows="6"
                    class="proto-text-input mono-num text-[10px] font-mono leading-tight"
                  ></textarea>
                </div>

                <div class="flex items-center justify-end gap-2 pt-2 proto-line">
                  <button
                    type="button"
                    class="btn btn--secondary btn--sm"
                    @click="handleCopyJson"
                    id="proto-copy-json-btn"
                  >
                    <Copy class="icon-xs" />
                    <span>Copy JSON</span>
                  </button>
                  <button
                    type="button"
                    class="btn btn--primary-action btn--sm"
                    @click="handleDownloadJson"
                    id="proto-download-json-btn"
                  >
                    <Download class="icon-xs" />
                    <span>Download .json</span>
                  </button>
                </div>
              </div>

              <!-- Import Mode -->
              <div v-else class="space-y-3">
                <div class="proto-muted">
                  Paste a JSON protocol manifest or upload a downloaded <code>.json</code> file.
                </div>

                <div v-if="importValidationError" class="habit-modal__alert proto-ink proto-panel p-2 rounded">
                  {{ importValidationError }}
                </div>

                <div>
                  <label class="block proto-label mb-1">Paste JSON Manifest</label>
                  <textarea
                    v-model="importJsonInput"
                    id="proto-import-json-input"
                    placeholder='{"protocol": { "name": "Biohacker Protocol", "wakeTime": "05:00", ... }}'
                    rows="7"
                    class="proto-text-input mono-num text-[10px] font-mono leading-tight"
                  ></textarea>
                </div>

                <div>
                  <label class="block proto-label mb-1">Or Upload JSON File</label>
                  <input
                    type="file"
                    accept=".json"
                    @change="handleImportFileUpload"
                    id="proto-import-file-input"
                    class="proto-muted proto-file"
                  />
                </div>

                <div class="flex items-center justify-end gap-2 pt-2 proto-line">
                  <button type="button" class="btn btn--secondary btn--sm" @click="isShareModalOpen = false">
                    Cancel
                  </button>
                  <button
                    type="button"
                    class="btn btn--primary-action btn--sm"
                    @click="handleSubmitImport"
                    id="proto-import-submit-btn"
                  >
                    <Upload class="icon-xs" />
                    <span>Validate &amp; Import</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- ── TAB 4: PROCEDURAL AUDIO & HAPTICS ── -->
        <div v-else-if="currentSection === 'audio'" class="proto-section">
          <div class="proto-info-banner">
            <Volume2 class="icon-sm icon-gold" />
            <p>
              Habuilt synthesizes 100% native offline audio waveforms using the browser Web Audio API.
              Zero network latency, zero MP3 downloads, and fully responsive acoustic feedback.
            </p>
          </div>

          <!-- Master Audio Toggle -->
          <div class="proto-audio-card">
            <div class="proto-audio-card__head">
              <div class="proto-audio-card__icon-wrap">
                <Volume2 v-if="soundEnabled" class="icon-sm proto-ink" />
                <VolumeX v-else class="icon-sm proto-muted" />
              </div>
              <div class="proto-audio-card__info">
                <strong>Sound</strong>
                <p>Play a short chime when a habit is marked done.</p>
              </div>
              <button
                type="button"
                id="proto-audio-toggle-btn"
                class="btn btn--sm"
                :class="soundEnabled ? 'btn--primary-action' : 'btn--secondary'"
                @click="handleToggleSound"
              >
                <span>{{ soundEnabled ? 'Audio Enabled' : 'Audio Muted' }}</span>
              </button>
            </div>
          </div>

          <!-- Master Volume Slider -->
          <div class="proto-audio-card" :class="{ 'proto-audio-card--disabled': !soundEnabled }">
            <div class="proto-audio-card__head">
              <div class="proto-tier-control__label">
                <Sliders class="icon-xs text-sky-400" />
                <strong>Volume</strong>
              </div>
              <span class="mono-num text-sky-400 proto-strong">{{ soundVolume }}%</span>
            </div>
            <div class="proto-audio-slider-wrap">
              <input
                id="proto-audio-volume-slider"
                type="range"
                min="0"
                max="100"
                step="5"
                v-model.number="soundVolume"
                @input="handleVolumeChange"
                class="proto-slider proto-slider--half"
              />
            </div>
            <p class="proto-tier-control__desc">How loud the chime is.</p>
          </div>

          <!-- Acoustic Timbre / Profile Selector -->
          <div class="proto-audio-card" :class="{ 'proto-audio-card--disabled': !soundEnabled }">
            <label class="proto-audio-card__title">
              <Sparkles class="icon-xs icon-gold" />
              <span>Sound</span>
            </label>
            <div class="proto-sound-profiles-grid">
              <button
                type="button"
                class="proto-sound-profile-btn"
                :class="{ 'proto-sound-profile-btn--active': soundProfile === 'epic' }"
                @click="handleSetProfile('epic')"
              >
                <div class="proto-sound-profile-btn__head">
                  <strong>Bright</strong>
                </div>
                <small>A fuller chime.</small>
              </button>

              <button
                type="button"
                class="proto-sound-profile-btn"
                :class="{ 'proto-sound-profile-btn--active': soundProfile === 'zen' }"
                @click="handleSetProfile('zen')"
              >
                <div class="proto-sound-profile-btn__head">
                  <strong>Quiet</strong>
                </div>
                <small>A softer chime.</small>
              </button>

              <button
                type="button"
                class="proto-sound-profile-btn"
                :class="{ 'proto-sound-profile-btn--active': soundProfile === 'minimal' }"
                @click="handleSetProfile('minimal')"
              >
                <div class="proto-sound-profile-btn__head">
                  <strong>Short</strong>
                </div>
                <small>A short tick.</small>
              </button>
            </div>
          </div>

          <!-- Real-Time Audition Strip -->
          <div class="proto-audio-card" :class="{ 'proto-audio-card--disabled': !soundEnabled }">
            <label class="proto-audio-card__title">
              <Bell class="icon-xs proto-ink" />
              <span>Audition Real-Time Audio Cues</span>
            </label>
            <div class="proto-audition-grid">
              <button
                type="button"
                id="proto-audition-anchor-btn"
                class="btn btn--secondary btn--sm proto-audition-btn"
                @click="auditionCue('anchor')"
              >
                <Play class="icon-xs proto-ink" />
                <span>Shared Anchor Chime</span>
              </button>
              <button
                type="button"
                id="proto-audition-gong-btn"
                class="btn btn--secondary btn--sm proto-audition-btn"
                @click="auditionCue('highfive')"
              >
                <Play class="icon-xs proto-ink" />
                <span>Partner chime</span>
              </button>
              <button
                type="button"
                id="proto-audition-emote-btn"
                class="btn btn--secondary btn--sm proto-audition-btn"
                @click="auditionCue('emote')"
              >
                <Play class="icon-xs text-sky-400" />
                <span>Partner Emote Pulse</span>
              </button>
            </div>
          </div>
        </div>

        <div v-if="currentSection === 'solar'" class="proto-section">
          <!-- Information Banner -->
          <div class="proto-info-banner">
            <Shield class="icon-sm proto-ink" />
            <p>
              <strong>Solar timing on this device.</strong>
              Use local dawn and dusk or set fixed times.
            </p>
          </div>

          <!-- SECTION 1: CIRCADIAN ASTRONOMICAL SOLAR CALCULATION -->
          <div class="proto-card">
            <div class="proto-card__header">
              <div class="proto-card__title">
                <Sun class="icon-xs proto-ink" />
                <span>NOAA Astronomical Solar Calculation (Offline Zenith)</span>
              </div>
              <div class="proto-badge-status" :class="solarCalculationMode === 'astronomical' ? 'proto-badge--active' : 'proto-badge--muted'">
                {{ solarCalculationMode === 'astronomical' ? '☀️ NOAA Algorithmic Active' : '⏰ Fixed Clock Active' }}
              </div>
            </div>

            <!-- Mode Selector -->
            <div class="proto-mode-selector mb-3">
              <button
                type="button"
                class="proto-mode-btn"
                :class="{ 'proto-mode-btn--active': solarCalculationMode === 'astronomical' }"
                @click="handleToggleSolarMode('astronomical')"
                id="proto-solar-mode-astronomical"
              >
                <span>Astronomical Solar Zenith</span>
                <small>Offline NOAA ephemeris by coordinates</small>
              </button>
              <button
                type="button"
                class="proto-mode-btn"
                :class="{ 'proto-mode-btn--active': solarCalculationMode === 'fixed' }"
                @click="handleToggleSolarMode('fixed')"
                id="proto-solar-mode-fixed"
              >
                <span>Standard Fixed Schedule</span>
                <small>Preset hours (05:00, 09:00, 17:00, 21:00)</small>
              </button>
            </div>

            <!-- Live Computed Solar Ephemeris Display -->
            <div class="proto-ephemeris-card">
              <div class="proto-ephemeris-card__header">
                <div>
                  <span class="proto-ephemeris-card__city">{{ userCoordinates.city || 'Current Coordinates' }}</span>
                  <span class="proto-ephemeris-card__coords mono-num">({{ (userCoordinates.lat || 0).toFixed(4) }}°N, {{ (userCoordinates.lon || 0).toFixed(4) }}°E)</span>
                </div>
                <span class="proto-ephemeris-phase-badge">
                  {{ currentPhase?.icon }} {{ currentPhase?.name }}
                </span>
              </div>

              <div class="proto-ephemeris-grid">
                <div class="proto-ephemeris-pill">
                  <span class="proto-ephemeris-pill__label">Dawn (Twilight)</span>
                  <strong class="proto-ephemeris-pill__time mono-num">{{ computedSolarSchedule.dawn || '05:30' }}</strong>
                </div>
                <div class="proto-ephemeris-pill">
                  <span class="proto-ephemeris-pill__label">Sunrise</span>
                  <strong class="proto-ephemeris-pill__time mono-num">{{ computedSolarSchedule.sunrise || '06:00' }}</strong>
                </div>
                <div class="proto-ephemeris-pill proto-ephemeris-pill--zenith">
                  <span class="proto-ephemeris-pill__label">Solar Noon</span>
                  <strong class="proto-ephemeris-pill__time mono-num">{{ computedSolarSchedule.solarNoon || '12:00' }}</strong>
                </div>
                <div class="proto-ephemeris-pill">
                  <span class="proto-ephemeris-pill__label">Sunset</span>
                  <strong class="proto-ephemeris-pill__time mono-num">{{ computedSolarSchedule.sunset || '18:00' }}</strong>
                </div>
                <div class="proto-ephemeris-pill">
                  <span class="proto-ephemeris-pill__label">Dusk (Civil)</span>
                  <strong class="proto-ephemeris-pill__time mono-num">{{ computedSolarSchedule.dusk || '18:30' }}</strong>
                </div>
              </div>
            </div>

            <!-- Quick City Presets -->
            <div class="proto-presets-section mt-3">
              <label class="proto-label">Quick Regional Presets</label>
              <div class="proto-city-chips">
                <button
                  v-for="preset in SOLAR_CITY_PRESETS"
                  :key="preset.city"
                  type="button"
                  class="proto-city-chip"
                  :class="{ 'proto-city-chip--active': userCoordinates.city === preset.city }"
                  @click="handleApplyCityPreset(preset)"
                >
                  {{ preset.label }}
                </button>
              </div>
            </div>

            <!-- Custom Coordinates Form & GPS Auto-Detection -->
            <div class="proto-coords-form mt-3">
              <label class="proto-label">Custom Geo Coordinates &amp; Offline Ephemeris</label>
              <div class="proto-coords-inputs">
                <div class="proto-input-field">
                  <span class="proto-input-addon">Latitude</span>
                  <input
                    type="number"
                    step="0.0001"
                    min="-90"
                    max="90"
                    aria-label="Latitude"
                    v-model.number="localLat"
                    class="proto-text-input mono-num"
                    placeholder="e.g. 30.7333"
                  />
                </div>
                <div class="proto-input-field">
                  <span class="proto-input-addon">Longitude</span>
                  <input
                    type="number"
                    step="0.0001"
                    min="-180"
                    max="180"
                    aria-label="Longitude"
                    v-model.number="localLon"
                    class="proto-text-input mono-num"
                    placeholder="e.g. 76.7794"
                  />
                </div>
                <button
                  type="button"
                  class="btn btn--secondary btn--sm"
                  @click="handleSaveCustomCoords"
                >
                  <MapPin class="icon-xs proto-ink" />
                  <span>Apply Coords</span>
                </button>
                <button
                  type="button"
                  class="btn btn--secondary btn--sm"
                  :disabled="isGpsLocating"
                  @click="handleDetectGps"
                  title="Detect coordinates via browser geolocation"
                >
                  <Navigation class="icon-xs text-sky-400" :class="{ 'animate-spin': isGpsLocating }" />
                  <span>{{ isGpsLocating ? 'Detecting...' : 'Detect GPS' }}</span>
                </button>
              </div>
            </div>
          </div>

        </div>

        <div v-if="currentSection === 'security'" class="proto-section">
          <div class="proto-card" id="proto-account-management-card">
            <div class="proto-card__header">
              <div class="proto-card__title">
                <AlertTriangle class="icon-xs proto-ink" />
                <span>Account data</span>
              </div>
            </div>

            <div class="proto-account-actions-grid mt-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <!-- Export Data -->
              <div class="proto-account-action-card p-3 rounded-xl proto-panel proto-line">
                <div class="proto-strong flex items-center gap-1.5">
                  <Download class="icon-xs proto-ink" />
                  <span>Export Personal Data</span>
                </div>
                <p class="proto-muted mt-1 leading-snug">
                  Download a JSON file of your check-ins, settings, protocols, biomarkers, and monthly state from this account.
                </p>
                <button
                  type="button"
                  class="btn btn--secondary btn--sm mt-3 w-full"
                  @click="handleExportAllUserData"
                  id="proto-export-data-btn"
                >
                  <Download class="icon-xs" />
                  <span>Download JSON Export</span>
                </button>
              </div>

              <!-- Delete Account & Data -->
              <div class="proto-account-action-card proto-panel p-3 rounded-xl">
                <div class="text-xs proto-strong proto-ink flex items-center gap-1.5">
                  <Trash2 class="icon-xs proto-ink" />
                  <span>Delete your account</span>
                </div>
                <p class="proto-muted mt-1 leading-snug">
                  Request permanent deletion of your habit data and remove your partner connections.
                </p>
                <button
                  type="button"
                  class="btn btn--danger btn--sm mt-3 w-full"
                  ref="deleteTrigger"
                  @click="setDeleteConfirmation(true)"
                  id="proto-delete-account-btn"
                >
                  <Trash2 class="icon-xs" />
                  <span>Delete Account...</span>
                </button>
              </div>
            </div>

            <!-- Delete Confirmation Box -->
            <div v-if="isDeleteConfirmOpen" class="proto-delete-confirm-box proto-panel mt-3 p-3.5 rounded-xl" id="proto-delete-confirm-box">
              <div class="text-xs proto-strong proto-ink flex items-center gap-2">
                <AlertTriangle class="icon-xs" />
                <span>Confirm Irreversible Account Deletion</span>
              </div>
              <p class="proto-ink mt-1 leading-relaxed">
                Type <strong class="proto-strong font-mono proto-chip px-1 py-0.5 rounded">DELETE</strong> to remove your habit data and partner connections. Habuilt will tell you if it could not remove your sign-in.
              </p>
              <div class="flex items-center gap-2 mt-2.5">
                <input
                  ref="deleteInput"
                  type="text"
                  v-model="deleteConfirmText"
                  placeholder="Type DELETE"
                  aria-label="Type DELETE to confirm"
                  id="proto-delete-confirm-input"
                  class="proto-text-input mono-num text-xs uppercase flex-1"
                />
                <button
                  type="button"
                  class="btn btn--danger btn--sm shrink-0 proto-strong proto-strong"
                  :disabled="deleteConfirmText !== 'DELETE' || isDeletingAccount"
                  @click="handleConfirmAccountDeletion"
                  id="proto-delete-confirm-final-btn"
                >
                  <span>{{ isDeletingAccount ? 'Purging...' : 'Permanently Delete' }}</span>
                </button>
                <button
                  type="button"
                  class="btn btn--secondary btn--sm shrink-0"
                  @click="setDeleteConfirmation(false)"
                >
                  <span>Keep my account</span>
                </button>
              </div>
            </div>
          </div>

          <div class="proto-card mt-3">
            <div class="proto-card__header">
              <div class="proto-card__title">
                <Shield class="icon-xs proto-ink" />
                <span>Account session</span>
              </div>
            </div>
            <p class="proto-muted mt-2 leading-relaxed">Habuilt keeps this account behind your sign-in. The device lock covers the phone. This screen does not keep a separate vault.</p>
          </div>

          <!-- SECTION 4: PRODUCTION SENTRY ERROR MONITORING & TELEMETRY -->
          <div v-if="serverSentryConfigured" class="proto-card proto-card--telemetry mt-3" id="proto-telemetry-monitoring-card">
            <div class="proto-card__header">
              <div class="proto-card__title">
                <Bug class="icon-xs text-sky-400" />
                <span>Production Error Monitoring &amp; Sentry Telemetry</span>
              </div>
              <div class="proto-badge-status proto-badge--active">
                Server tunnel
              </div>
            </div>

            <p class="proto-muted mt-2 leading-relaxed">
              Client telemetry keeps runtime exceptions in a local ring buffer and can send them through the first-party Sentry tunnel. The buffer is not encrypted.
            </p>

            <!-- Metrics Pill Row -->
            <div class="proto-telemetry-metrics-row mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div class="p-2.5 rounded-lg proto-panel proto-line text-center">
                <span class="text-[10px] uppercase proto-strong proto-muted block tracking-wider">Ring Buffer</span>
                <span class="proto-strong mono-num">{{ telemetryStatus.ringBufferCount }} / 50</span>
              </div>
              <div class="p-2.5 rounded-lg proto-panel proto-line text-center">
                <span class="text-[10px] uppercase proto-strong proto-muted block tracking-wider">Offline Spool</span>
                <span class="proto-body font-black proto-ink mono-num">{{ telemetryStatus.spoolCount }} pending</span>
              </div>
              <div class="p-2.5 rounded-lg proto-panel proto-line text-center">
                <span class="text-[10px] uppercase proto-strong proto-muted block tracking-wider">Ingest Route</span>
                <span class="proto-body proto-strong text-sky-400 truncate block">/api/telemetry/tunnel</span>
              </div>
              <div class="p-2.5 rounded-lg proto-panel proto-line text-center">
                <span class="text-[10px] uppercase proto-strong proto-muted block tracking-wider">Upstream</span>
                <span class="proto-body proto-strong proto-ink truncate block">{{ telemetryStatus.sentryHost || 'Local Sovereign' }}</span>
              </div>
            </div>

            <!-- Action Controls -->
            <div class="proto-telemetry-actions mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                class="btn btn--primary-action btn--sm flex items-center gap-1.5"
                :disabled="isSendingTestTelemetry"
                @click="handleSendTestTelemetry"
                id="btn-test-sentry-event"
              >
                <Activity class="icon-xs" :class="{ 'animate-spin': isSendingTestTelemetry }" />
                <span>{{ isSendingTestTelemetry ? 'Routing Anomaly...' : 'Send Test Anomaly' }}</span>
              </button>

            </div>

            <div v-if="testTelemetryMessage" class="mt-2 text-xs mono-num" :class="testTelemetryMessage.startsWith('✅') ? 'proto-ink' : 'proto-ink'">
              {{ testTelemetryMessage }}
            </div>
          </div>
        </div>

        <!-- ══ TAB 6: CATEGORIES & ORDER TAXONOMY ══ -->
        <div v-if="currentSection === 'taxonomy'" class="proto-section proto-section--taxonomy animate-fadeIn">
          <!-- Info Banner -->
          <div class="proto-info-banner">
            <Sparkles class="icon-sm icon-gold shrink-0" />
            <div>
              <strong>Custom Category &amp; Habit Sequence Engine:</strong>
              Design bespoke categories with tailored colors and icons, and prioritize your daily habits with fluid Up/Down ordering.
            </div>
          </div>

          <!-- Sub-Tab Navigation -->
          <div class="proto-taxonomy-subtabs">
            <button
              type="button"
              class="proto-taxonomy-subtab"
              :class="{ 'proto-taxonomy-subtab--active': taxonomySubTab === 'categories' }"
              @click="taxonomySubTab = 'categories'"
              id="proto-subtab-categories"
            >
              <Palette class="icon-xs" />
              <span>Category Manager ({{ taxonomyCategories.length }})</span>
            </button>
            <button
              type="button"
              class="proto-taxonomy-subtab"
              :class="{ 'proto-taxonomy-subtab--active': taxonomySubTab === 'order' }"
              @click="taxonomySubTab = 'order'"
              id="proto-subtab-order"
            >
              <Sliders class="icon-xs" />
              <span>Habit Sequence ({{ localHabitList.length }})</span>
            </button>
          </div>

          <!-- ── SUBSECTION 1: CATEGORY MANAGER ── -->
          <div v-if="taxonomySubTab === 'categories'" class="proto-taxonomy-view">
            <div class="flex items-center justify-between mb-3">
              <div class="proto-muted">
                Click any category to edit its color, icon, or point weight.
              </div>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  class="btn btn--secondary btn--xs"
                  @click="handleResetCategories"
                  title="Reset to default system categories"
                  id="proto-reset-categories-btn"
                >
                  <RotateCcw class="icon-xs" />
                  <span>Reset Defaults</span>
                </button>
                <button
                  type="button"
                  class="btn btn--primary-action btn--xs"
                  @click="openNewCategoryForm"
                  id="proto-add-category-btn"
                >
                  <Plus class="icon-xs" />
                  <span>New Category</span>
                </button>
              </div>
            </div>

            <!-- Categories Grid -->
            <div class="proto-categories-grid">
              <div
                v-for="cat in taxonomyCategories"
                :key="cat.id"
                class="proto-category-card"
                :style="{ borderColor: cat.accentColor + '55', boxShadow: '0 4px 14px ' + cat.accentColor + '15' }"
                :id="`proto-category-card-${cat.id}`"
              >
                <div class="proto-cat-icon-badge" :style="{ background: cat.accentColor + '20', color: cat.accentColor }">
                  <component :is="resolveCategoryIconComponent(cat.icon)" class="icon-sm" />
                </div>
                <div class="proto-cat-details">
                  <div class="proto-cat-title-row">
                    <strong class="proto-cat-name">{{ cat.label }}</strong>
                    <span v-if="cat.isCustom" class="proto-cat-custom-pill">Custom</span>
                  </div>
                  <div class="proto-cat-meta-row">
                    <span class="proto-cat-id mono-num">#{{ cat.id }}</span>
                    <span class="proto-cat-points mono-num">+{{ cat.defaultPoints }} pts</span>
                  </div>
                </div>
                <div class="proto-cat-actions">
                  <button
                    type="button"
                    class="btn-icon btn-icon--subtle"
                    title="Edit category"
                    :id="`proto-edit-cat-${cat.id}`"
                    @click="openEditCategoryForm(cat)"
                  >
                    <Edit2 class="icon-xs" />
                  </button>
                  <button
                    v-if="cat.isCustom"
                    type="button"
                    class="btn-icon btn-icon--danger"
                    title="Delete custom category"
                    :id="`proto-delete-cat-${cat.id}`"
                    @click="handleDeleteCategory(cat.id)"
                  >
                    <Trash2 class="icon-xs" />
                  </button>
                </div>
              </div>
            </div>

            <!-- Inline Category Edit Modal / Form -->
            <div v-if="isCategoryFormOpen" class="proto-cat-form-overlay" id="proto-category-modal">
              <div class="proto-cat-form-card">
                <div class="proto-cat-form-head flex items-center justify-between pb-3 border-b border-slate-200 mb-3">
                  <h4 class="proto-strong flex items-center gap-2">
                    <Palette class="icon-xs proto-ink" />
                    <span>{{ isEditingCategory ? 'Edit Category' : 'Create Custom Category' }}</span>
                  </h4>
                  <button type="button" class="btn-icon" @click="isCategoryFormOpen = false">
                    <X class="icon-xs" />
                  </button>
                </div>

                <div class="proto-cat-form-body space-y-3">
                  <div>
                    <label class="block proto-label mb-1">Category Name</label>
                    <input
                      type="text"
                      v-model="editingCategory.label"
                      id="proto-category-name-input"
                      placeholder="e.g. Biohacking & Recovery"
                      class="proto-text-input"
                    />
                  </div>

                  <div>
                    <label class="block proto-label mb-1.5">Accent Color Swatch</label>
                    <div class="proto-color-swatches">
                      <button
                        v-for="color in COLOR_PALETTE_PRESETS"
                        :key="color"
                        type="button"
                        class="proto-color-dot"
                        :style="{ backgroundColor: color }"
                        :class="{ 'proto-color-dot--active': editingCategory.accentColor === color }"
                        @click="editingCategory.accentColor = color"
                        :title="color"
                      >
                        <Check v-if="editingCategory.accentColor === color" class="icon-xs proto-strong" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label class="block proto-label mb-1.5">Category Icon</label>
                    <div class="proto-icon-picker-grid">
                      <button
                        v-for="iconName in CATEGORY_ICON_OPTIONS"
                        :key="iconName"
                        type="button"
                        class="proto-icon-btn"
                        :class="{ 'proto-icon-btn--active': editingCategory.icon === iconName }"
                        @click="editingCategory.icon = iconName"
                      >
                        <component :is="resolveCategoryIconComponent(iconName)" class="icon-xs" />
                        <span class="text-[9px] truncate">{{ iconName }}</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label class="block proto-label mb-1">Default Habit Points</label>
                    <div class="flex items-center gap-2">
                      <button
                        v-for="pts in [1, 2, 3, 5]"
                        :key="'pts-' + pts"
                        type="button"
                        class="btn btn--xs"
                        :class="editingCategory.defaultPoints === pts ? 'btn--primary-action' : 'btn--secondary'"
                        @click="editingCategory.defaultPoints = pts"
                      >
                        +{{ pts }} pt{{ pts > 1 ? 's' : '' }}
                      </button>
                    </div>
                  </div>
                </div>

                <div class="proto-cat-form-foot flex justify-end gap-2 mt-4 pt-3 proto-line">
                  <button type="button" class="btn btn--secondary btn--sm" @click="isCategoryFormOpen = false">
                    Cancel
                  </button>
                  <button
                    type="button"
                    class="btn btn--primary-action btn--sm"
                    @click="handleSaveCategory"
                    id="proto-save-category-btn"
                  >
                    <Check class="icon-xs" />
                    <span>Save Category</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- ── SUBSECTION 2: HABIT SEQUENCE REORDERING ── -->
          <div v-else-if="taxonomySubTab === 'order'" class="proto-taxonomy-view">
            <div class="proto-muted mb-2">
              Move habits up or down to set their sequence on the daily tracker.
            </div>

            <div v-if="localHabitList.length === 0" class="proto-empty-keys">
              <p>No active habits loaded for this protocol.</p>
            </div>

            <div v-else class="proto-habits-reorder-list">
              <div
                v-for="(habit, idx) in localHabitList"
                :key="habit.id"
                class="proto-reorder-row"
                :id="`proto-habit-row-${habit.id}`"
              >
                <div class="proto-reorder-left">
                  <span class="proto-drag-grip proto-muted">
                    <GripVertical class="icon-xs" />
                  </span>
                  <span class="proto-order-badge mono-num">#{{ idx + 1 }}</span>
                  <div class="proto-habit-info">
                    <strong class="proto-habit-title">{{ habit.name }}</strong>
                    <div class="flex items-center gap-2 mt-0.5">
                      <span class="proto-habit-pts mono-num">+{{ habit.points }} pts</span>
                      <span class="proto-habit-slot-pill">{{ habit.timeSlot || 'anytime' }}</span>
                    </div>
                  </div>
                </div>

                <div class="proto-reorder-right">
                  <!-- Category Selector Dropdown -->
                  <select
                    class="proto-cat-select"
                    :value="habit.category || 'ops'"
                    @change="handleHabitCategoryChange(habit.id, $event.target.value)"
                    :title="`Reassign category for ${habit.name}`"
                    :id="`proto-habit-cat-select-${habit.id}`"
                  >
                    <option v-for="c in taxonomyCategories" :key="c.id" :value="c.id">
                      {{ c.label }}
                    </option>
                  </select>

                  <!-- Reorder Chevrons -->
                  <div class="proto-chevron-btns">
                    <button
                      type="button"
                      class="btn-icon btn-icon--xs"
                      :disabled="idx === 0"
                      :id="`proto-move-up-${habit.id}`"
                      @click="handleMoveHabitUp(habit.id)"
                      title="Move Up"
                    >
                      <ArrowUp class="icon-xs" />
                    </button>
                    <button
                      type="button"
                      class="btn-icon btn-icon--xs"
                      :disabled="idx === localHabitList.length - 1"
                      :id="`proto-move-down-${habit.id}`"
                      @click="handleMoveHabitDown(habit.id)"
                      title="Move Down"
                    >
                      <ArrowDown class="icon-xs" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Modal Footer -->
      <div v-if="currentSection !== 'reminders'" class="modal-footer proto-settings-footer">
        <button type="button" class="btn btn--secondary" @click="emit('close')">
          Cancel
        </button>
        <button type="button" class="btn btn--primary-action" @click="handleSaveAll">
          <Save class="icon-xs" />
          <span>Save Changes</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.proto-settings-modal {
  max-width: 680px;
  width: 95%;
  background: #F7F8F2;
  border: 1px solid #E4E6DC;
  border-radius: 28px;
  box-shadow: 0 25px 60px -15px rgba(15, 23, 42, 0.15), 0 0 0 1px rgba(15, 23, 42, 0.05);
  display: flex;
  flex-direction: column;
  max-height: 90vh;
  overflow: hidden;
}

.proto-settings-tabs {
  display: flex;
  flex-wrap: wrap;
  background: var(--surface-inset, #f1f5f9);
  border-bottom: 1px solid var(--surface-border, #e2e8f0);
  padding: 0 0.75rem;
  gap: 0.25rem 0.5rem;
  overflow-x: hidden;
  flex-shrink: 0;
}

.proto-settings-tabs--advanced { background: #fff; }
.proto-reminders { display: grid; justify-items: start; gap: 10px; }
.proto-reminders h4 { margin: 0; font-size: 1rem; }
.proto-reminders p { margin: 0; }
.proto-reminders [aria-live] p + p { margin-top: 4px; }
.proto-reminders .btn { min-height: 44px; white-space: normal; }

.proto-settings-tab {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 44px;
  min-width: 44px;
  padding: 0.7rem 0.75rem;
  background: transparent;
  border: none;
  border-bottom: 2px solid transparent;
  color: var(--text-muted, #64748b);
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
  white-space: normal;
  text-align: left;
  flex: 1 1 8.5rem;
}
.proto-settings-tab:focus-visible,
.proto-icon-btn:focus-visible,
.proto-mode-btn:focus-visible {
  outline: 2px solid #0C110D;
  outline-offset: -2px;
}

.proto-settings-tab:hover {
  color: var(--text-primary, #0C110D);
}

.proto-settings-tab--active {
  color: var(--brand-gold, #0C110D);
  border-bottom-color: var(--brand-gold, #D9F27A);
}

.proto-settings-body {
  flex: 1 1 auto;
  min-height: 0;
  padding: 1.5rem;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.proto-info-banner {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  padding: 0.85rem 1rem;
  background: rgba(217, 242, 122, 0.08);
  border: 1px solid rgba(217, 242, 122, 0.25);
  border-radius: 10px;
  font-size: 0.85rem;
  line-height: 1.45;
  color: var(--text-primary, #0C110D);
}

.proto-mode-selector {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem;
}

.proto-mode-btn {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: 0.75rem 1rem;
  background: var(--surface-card, #ffffff);
  border: 1px solid var(--surface-border, #e2e8f0);
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.2s ease;
  text-align: left;
}

.proto-mode-btn span {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--text-primary, #0C110D);
}

.proto-mode-btn small {
  font-size: 0.75rem;
  color: var(--text-muted, #64748b);
  margin-top: 0.2rem;
}

.proto-mode-btn--active {
  background: rgba(217, 242, 122, 0.08);
  border-color: var(--brand-gold, #0C110D);
}

.proto-mode-btn--active span {
  color: var(--brand-gold, #0C110D);
}

.proto-sliders-grid {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.proto-tier-control {
  background: var(--surface-ground, #f8fafc);
  border: 1px solid var(--surface-border, #e2e8f0);
  border-radius: 12px;
  padding: 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.proto-tier-control__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.proto-tier-control__label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.875rem;
  color: var(--text-primary, #0C110D);
}

.proto-tier-control__value {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--text-primary, #0C110D);
}

.proto-pts-chip {
  padding: 0.2rem 0.5rem;
  background: rgba(217, 242, 122, 0.12);
  border: 1px solid rgba(217, 242, 122, 0.25);
  border-radius: 6px;
  font-size: 0.75rem;
  color: var(--brand-gold, #0C110D);
}

.proto-slider {
  width: 100%;
  accent-color: var(--brand-gold, #D9F27A);
  cursor: pointer;
}

.proto-slider--floor { accent-color: #f59e0b; }
.proto-slider--half { accent-color: #0ea5e9; }
.proto-slider--full { accent-color: #D9F27A; }

.proto-tier-control__desc {
  font-size: 0.75rem;
  color: var(--text-muted, #64748b);
  margin: 0;
}

.proto-fixed-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 0.75rem;
}

.proto-fixed-item {
  background: var(--surface-ground, #f8fafc);
  border: 1px solid var(--surface-border, #e2e8f0);
  border-radius: 10px;
  padding: 0.85rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.proto-fixed-item label {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--text-primary, #0C110D);
}

.proto-input-wrap {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.proto-num-input {
  width: 70px;
  padding: 0.4rem 0.6rem;
  background: #ffffff;
  border: 1px solid var(--surface-border, #cbd5e1);
  border-radius: 6px;
  color: var(--text-primary, #0C110D);
  font-size: 0.95rem;
  font-weight: 700;
  text-align: center;
}

.proto-preview-deck {
  background: var(--surface-ground, #f8fafc);
  border: 1px solid var(--surface-border, #e2e8f0);
  border-radius: 12px;
  padding: 1rem;
}

.proto-preview-tag {
  display: block;
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  color: var(--brand-gold, #0C110D);
  margin-bottom: 0.6rem;
}

.proto-preview-grid {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 0.75rem;
}

.proto-preview-box {
  background: var(--surface-card, #ffffff);
  border: 1px solid var(--surface-border, #e2e8f0);
  border-radius: 8px;
  padding: 0.6rem;
  text-align: center;
}

.proto-preview-title {
  display: block;
  font-size: 0.75rem;
  color: var(--text-muted, #64748b);
}

.proto-preview-val {
  font-size: 1.1rem;
  font-weight: 800;
  color: var(--text-primary, #0C110D);
}

/* Slots */
.proto-slots-list {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.proto-slot-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem;
  background: var(--surface-ground, #f8fafc);
  border: 1px solid var(--surface-border, #e2e8f0);
  border-radius: 10px;
}

.proto-emoji-input {
  width: 42px;
  height: 42px;
  text-align: center;
  font-size: 1.3rem;
  background: #ffffff;
  border: 1px solid var(--surface-border, #cbd5e1);
  border-radius: 8px;
  color: var(--text-primary, #0C110D);
}

.proto-slot-fields {
  display: grid;
  grid-template-columns: 1.3fr 1fr;
  gap: 0.5rem;
  flex: 1;
}

.proto-slot-field {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.proto-slot-field label {
  font-size: 0.7rem;
  color: var(--text-muted, #64748b);
}

.proto-text-input {
  padding: 0.4rem 0.6rem;
  background: #ffffff;
  border: 1px solid var(--surface-border, #cbd5e1);
  border-radius: 6px;
  color: var(--text-primary, #0C110D);
  font-size: 0.85rem;
}

.proto-slots-actions {
  display: flex;
  gap: 0.75rem;
  margin-top: 0.5rem;
}

/* Presets */
.proto-presets-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 0.75rem;
}

.proto-preset-card {
  background: var(--surface-card, #ffffff);
  border: 1px solid var(--surface-border, #e2e8f0);
  border-radius: 12px;
  padding: 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  transition: all 0.2s ease;
}

.proto-preset-card:hover {
  border-color: rgba(217, 242, 122, 0.4);
}

.proto-preset-card--active {
  background: rgba(217, 242, 122, 0.06);
  border-color: var(--brand-gold, #0C110D);
}

.proto-preset-card__head {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.proto-preset-card__icon {
  width: 36px;
  height: 36px;
  border-radius: 8px;
  background: var(--surface-inset, #f1f5f9);
  display: flex;
  align-items: center;
  justify-content: center;
}

.proto-preset-card__title {
  margin: 0;
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--text-primary, #0C110D);
}

.proto-preset-card__badge {
  font-size: 0.7rem;
  color: var(--text-muted, #64748b);
}

.proto-preset-card__desc {
  margin: 0;
  font-size: 0.75rem;
  color: var(--text-muted, #64748b);
  line-height: 1.4;
  flex: 1;
}

.proto-wizard-launch-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 1rem;
  background: var(--surface-ground, #f8fafc);
  border: 1px dashed rgba(217, 242, 122, 0.35);
  border-radius: 12px;
  margin-top: 0.5rem;
}

.proto-wizard-launch-strip strong {
  display: block;
  font-size: 0.85rem;
  color: var(--text-primary, #0C110D);
}

.proto-wizard-launch-strip p {
  margin: 0;
  font-size: 0.75rem;
  color: var(--text-muted, #64748b);
}

.proto-settings-footer {
  padding: 1rem 1.5rem;
  border-top: 1px solid var(--surface-border, #e2e8f0);
  display: flex;
  justify-content: flex-end;
  gap: 0.75rem;
  background: #F7F8F2;
  flex-shrink: 0;
  position: sticky;
  bottom: 0;
  z-index: 2;
}

/* Audio & Haptics Styles */
.proto-audio-card {
  background: var(--surface-card, #ffffff);
  border: 1px solid var(--surface-border, #e2e8f0);
  border-radius: 12px;
  padding: 1.1rem;
  margin-bottom: 1rem;
  transition: opacity 0.2s ease, border-color 0.2s ease;
}

.proto-audio-card--disabled {
  opacity: 0.45;
  pointer-events: none;
}

.proto-audio-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.proto-audio-card__icon-wrap {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background: var(--surface-inset, #f1f5f9);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.proto-audio-card__info {
  flex: 1;
}

.proto-audio-card__info strong {
  display: block;
  font-size: 0.9rem;
  color: var(--text-primary, #0C110D);
  margin-bottom: 2px;
}

.proto-audio-card__info p {
  margin: 0;
  font-size: 0.75rem;
  color: var(--text-muted, #64748b);
  line-height: 1.35;
}

.proto-audio-card__title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--text-primary, #0C110D);
  margin-bottom: 0.75rem;
}

.proto-audio-slider-wrap {
  margin: 0.75rem 0 0.5rem;
}

.proto-sound-profiles-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.75rem;
}

@media (max-width: 767px) {
  .modal-backdrop {
    align-items: flex-end;
    padding: 0;
  }
  .proto-settings-modal {
    width: 100%;
    max-width: 100%;
    max-height: min(92dvh, calc(100dvh - env(safe-area-inset-top, 0px) - 8px));
    margin-top: auto;
    border-radius: 22px 22px 0 0;
  }
  .modal-header {
    align-items: flex-start;
  }
  .modal-title,
  .modal-subtitle {
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .modal-close-btn {
    flex-shrink: 0;
    min-width: 44px;
    min-height: 44px;
  }
  .proto-settings-tab {
    white-space: normal;
    flex: 1 1 46%;
  }
  .proto-settings-body {
    padding: 16px;
  }
  .proto-settings-footer {
    padding-bottom: calc(12px + env(safe-area-inset-bottom, 0px));
  }
  .proto-sound-profiles-grid {
    grid-template-columns: 1fr;
  }
}

.proto-sound-profile-btn {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.85rem;
  border-radius: 10px;
  background: var(--surface-ground, #f8fafc);
  border: 1px solid var(--surface-border, #e2e8f0);
  cursor: pointer;
  text-align: left;
  transition: all 0.18s ease;
}

.proto-sound-profile-btn:hover {
  background: var(--surface-inset, #f1f5f9);
  border-color: rgba(217, 242, 122, 0.3);
}

.proto-sound-profile-btn--active {
  background: rgba(217, 242, 122, 0.08);
  border-color: var(--brand-gold, #0C110D);
  box-shadow: 0 0 14px rgba(217, 242, 122, 0.12);
}

.proto-sound-profile-btn__head {
  display: flex;
  align-items: center;
  gap: 6px;
}

.proto-sound-profile-btn__head strong {
  font-size: 0.85rem;
  color: var(--text-primary, #0C110D);
}

.proto-sound-profile-btn small {
  font-size: 0.7rem;
  color: var(--text-muted, #64748b);
  line-height: 1.3;
}

.proto-audition-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 0.65rem;
}

.proto-audition-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

/* ── TAB 5: VAULT & SOLAR STYLES ── */
.proto-badge-status {
  font-size: 0.72rem;
  padding: 0.2rem 0.5rem;
  border-radius: 6px;
  font-weight: 600;
}
.proto-badge--active {
  background: rgba(217, 242, 122, 0.15);
  color: #0C110D;
  border: 1px solid rgba(217, 242, 122, 0.3);
}
.proto-badge--muted {
  background: rgba(148, 163, 184, 0.1);
  color: #64748b;
  border: 1px solid rgba(148, 163, 184, 0.2);
}

.proto-ephemeris-card {
  background: var(--surface-ground, #f8fafc);
  border: 1px solid var(--surface-border, #e2e8f0);
  border-radius: 12px;
  padding: 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
.proto-ephemeris-card__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--surface-border, #e2e8f0);
  padding-bottom: 0.5rem;
}
.proto-ephemeris-card__city {
  font-weight: 600;
  color: var(--text-primary, #0C110D);
  font-size: 0.85rem;
  margin-right: 0.5rem;
}
.proto-ephemeris-card__coords {
  font-size: 0.75rem;
  color: #64748b;
}
.proto-ephemeris-phase-badge {
  font-size: 0.75rem;
  background: rgba(217, 242, 122, 0.1);
  color: var(--brand-gold, #0C110D);
  padding: 0.2rem 0.5rem;
  border-radius: 6px;
  border: 1px solid rgba(217, 242, 122, 0.25);
  font-weight: 600;
}

.proto-ephemeris-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
  gap: 0.5rem;
}
.proto-ephemeris-pill {
  background: var(--surface-card, #ffffff);
  border: 1px solid var(--surface-border, #e2e8f0);
  border-radius: 8px;
  padding: 0.5rem;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}
.proto-ephemeris-pill--zenith {
  background: rgba(217, 242, 122, 0.08);
  border-color: rgba(217, 242, 122, 0.3);
}
.proto-ephemeris-pill__label {
  font-size: 13px;
  color: var(--text-secondary, #3A4338);
}
.proto-ephemeris-pill__time {
  font-size: 0.95rem;
  color: var(--text-primary, #0C110D);
  font-weight: 700;
}

.proto-city-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}
.proto-city-chip {
  background: var(--surface-card, #ffffff);
  border: 1px solid var(--surface-border, #e2e8f0);
  border-radius: 20px;
  padding: 0.3rem 0.65rem;
  font-size: 0.75rem;
  color: var(--text-secondary, #334155);
  cursor: pointer;
  transition: all 0.15s ease;
}
.proto-city-chip:hover {
  background: var(--surface-inset, #f1f5f9);
  border-color: var(--brand-gold, #0C110D);
  color: var(--text-primary, #0C110D);
}
.proto-city-chip--active {
  background: rgba(217, 242, 122, 0.12);
  border-color: var(--brand-gold, #0C110D);
  color: var(--brand-gold, #0C110D);
  font-weight: 600;
}

.proto-coords-inputs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}
.proto-input-field {
  display: flex;
  align-items: center;
  background: #ffffff;
  border: 1px solid var(--surface-border, #cbd5e1);
  border-radius: 8px;
  overflow: hidden;
}
.proto-input-addon {
  font-size: 0.72rem;
  color: var(--text-muted, #64748b);
  padding: 0.35rem 0.5rem;
  background: var(--surface-inset, #f1f5f9);
  border-right: 1px solid var(--surface-border, #cbd5e1);
}
.proto-text-input {
  background: transparent;
  border: none;
  color: var(--text-primary, #0C110D);
  padding: 0.35rem 0.55rem;
  font-size: 0.82rem;
  outline: none;
  min-width: 100px;
}

.proto-toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.75rem 0;
  border-bottom: 1px solid var(--surface-border, #e2e8f0);
}
.proto-toggle-info strong {
  display: block;
  font-size: 0.85rem;
  color: var(--text-primary, #0C110D);
}
.proto-toggle-info p {
  margin: 0.15rem 0 0;
  font-size: 0.74rem;
  color: var(--text-muted, #64748b);
}

.proto-switch-btn {
  width: 44px;
  height: 24px;
  border-radius: 12px;
  background: #cbd5e1;
  border: 1px solid #94a3b8;
  cursor: pointer;
  position: relative;
  transition: all 0.2s ease;
  padding: 0;
}
.proto-switch-btn--on {
  background: #D9F27A;
  border-color: #0f766e;
}
.proto-switch-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #ffffff;
  transition: all 0.2s ease;
}
.proto-switch-btn--on .proto-switch-thumb {
  left: 22px;
}

.proto-shield-options {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.5rem 0;
}
.proto-checkbox-label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.8rem;
  color: var(--text-secondary, #334155);
  cursor: pointer;
}

.proto-passkeys-list-section {
  border-top: 1px solid var(--surface-border, #e2e8f0);
  padding-top: 0.75rem;
}
.proto-passkeys-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.5rem;
}
.proto-chip-counter {
  font-size: 0.72rem;
  padding: 0.15rem 0.45rem;
  background: rgba(217, 242, 122, 0.1);
  color: var(--brand-gold, #0C110D);
  border-radius: 10px;
  border: 1px solid rgba(217, 242, 122, 0.2);
}
.proto-empty-keys {
  font-size: 0.76rem;
  color: var(--text-muted, #64748b);
  font-style: italic;
  padding: 0.5rem 0;
}
.proto-keys-table {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin-bottom: 0.65rem;
}
.proto-key-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: var(--surface-ground, #f8fafc);
  border: 1px solid var(--surface-border, #e2e8f0);
  border-radius: 8px;
  padding: 0.5rem 0.75rem;
}
.proto-key-info {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}
.proto-key-name {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.82rem;
  color: var(--text-primary, #0C110D);
}
.proto-user-tag {
  font-size: 0.68rem;
  padding: 0.1rem 0.35rem;
  background: rgba(14, 165, 233, 0.12);
  color: #0284c7;
  border-radius: 4px;
}
.proto-key-date {
  font-size: 0.7rem;
  color: #64748b;
}

.proto-enroll-input-row,
.proto-pin-input-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.proto-enroll-input-row .proto-text-input,
.proto-pin-input-row .proto-text-input {
  flex: 1;
  background: #ffffff;
  border: 1px solid var(--surface-border, #cbd5e1);
  border-radius: 8px;
  padding: 0.45rem 0.65rem;
  color: var(--text-primary, #0C110D);
}
.proto-enroll-msg {
  font-size: 0.72rem;
  color: #0C110D;
}

/* ── Taxonomy Tab Styles ── */
.proto-settings-tab--taxonomy {
  border-bottom-color: transparent;
}
.proto-taxonomy-subtabs {
  display: flex;
  gap: 0.5rem;
  margin-bottom: 1rem;
  border-bottom: 1px solid var(--surface-border, #e2e8f0);
  padding-bottom: 0.5rem;
}
.proto-taxonomy-subtab {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.45rem 0.85rem;
  border-radius: 8px;
  background: var(--surface-ground, #f8fafc);
  border: 1px solid var(--surface-border, #e2e8f0);
  color: var(--text-muted, #64748b);
  font-size: 0.775rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
}
.proto-taxonomy-subtab:hover {
  background: var(--surface-inset, #f1f5f9);
  color: var(--text-primary, #0C110D);
}
.proto-taxonomy-subtab--active {
  background: rgba(217, 242, 122, 0.12);
  border-color: rgba(217, 242, 122, 0.4);
  color: var(--brand-gold, #0C110D);
}
.proto-categories-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 0.75rem;
}
.proto-category-card {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem 0.85rem;
  background: var(--surface-card, #ffffff);
  border: 1px solid var(--surface-border, #e2e8f0);
  border-radius: 12px;
  transition: transform 0.15s ease, border-color 0.2s ease;
}
.proto-cat-icon-badge {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.proto-cat-details {
  flex: 1;
  min-width: 0;
}
.proto-cat-title-row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}
.proto-cat-name {
  font-size: 0.825rem;
  color: var(--text-primary, #0C110D);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.proto-cat-custom-pill {
  font-size: 9px;
  padding: 1px 5px;
  border-radius: 999px;
  background: rgba(217, 242, 122, 0.15);
  color: var(--brand-gold, #0C110D);
  font-weight: 700;
}
.proto-cat-meta-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 11px;
  color: var(--text-muted, #64748b);
  margin-top: 2px;
}
.proto-cat-actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}
/* Reorder rows */
.proto-habits-reorder-list {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  max-height: 420px;
  overflow-y: auto;
  padding-right: 0.25rem;
}
.proto-reorder-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.5rem 0.75rem;
  background: var(--surface-card, #ffffff);
  border: 1px solid var(--surface-border, #e2e8f0);
  border-radius: 10px;
  gap: 0.5rem;
  transition: background 0.15s ease;
}
.proto-reorder-row:hover {
  background: var(--surface-ground, #f8fafc);
}
.proto-reorder-left {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  flex: 1;
}
.proto-order-badge {
  font-size: 11px;
  font-weight: 700;
  color: var(--brand-gold, #0C110D);
  min-width: 26px;
}
.proto-habit-info {
  min-width: 0;
  flex: 1;
}
.proto-habit-title {
  display: block;
  font-size: 0.8rem;
  color: var(--text-primary, #0C110D);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.proto-habit-pts {
  font-size: 10px;
  color: #0C110D;
  font-weight: 600;
}
.proto-habit-slot-pill {
  font-size: 9px;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--surface-inset, #f1f5f9);
  color: var(--text-muted, #64748b);
  text-transform: capitalize;
}
.proto-reorder-right {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-shrink: 0;
}
.proto-cat-select {
  background: #ffffff;
  border: 1px solid var(--surface-border, #cbd5e1);
  color: var(--text-primary, #0C110D);
  font-size: 11px;
  border-radius: 6px;
  padding: 3px 6px;
  outline: none;
  max-width: 130px;
}
.proto-chevron-btns {
  display: flex;
  gap: 2px;
}
/* Form Overlay */
.proto-cat-form-overlay {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 60;
  padding: 1rem;
}
.proto-cat-form-card {
  width: 100%;
  max-width: 440px;
  background: #ffffff;
  border: 1px solid var(--surface-border, #e2e8f0);
  border-radius: 16px;
  padding: 1.25rem;
  box-shadow: 0 20px 40px rgba(15, 23, 42, 0.15);
}
.proto-color-swatches {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}
.proto-color-dot {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: 2px solid transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: transform 0.15s ease;
}
.proto-color-dot--active {
  border-color: #E4E6DC;
  transform: scale(1.15);
}
.proto-icon-picker-grid {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 0.35rem;
  max-height: 120px;
  overflow-y: auto;
  padding: 0.25rem;
  background: var(--surface-ground, #f8fafc);
  border: 1px solid var(--surface-border, #e2e8f0);
  border-radius: 8px;
}
.proto-icon-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-width: 44px;
  min-height: 44px;
  padding: 4px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-muted, #64748b);
  cursor: pointer;
}
.proto-icon-btn--active {
  background: rgba(217, 242, 122, 0.15);
  border-color: var(--brand-gold, #0C110D);
  color: var(--brand-gold, #0C110D);
}
.proto-circadian-pill {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.375rem 0.6rem;
  border-radius: 8px;
  background: var(--surface-inset, #f1f5f9);
  border: 1px solid var(--surface-border, #e2e8f0);
  font-size: 10px;
  color: var(--text-muted, #64748b);
  margin-bottom: 0.75rem;
}
.proto-card-actions-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-top: auto;
}
.proto-card .text-white:not(.btn),
.proto-account-action-card .text-white:not(.btn) {
  color: #0C110D !important;
}
.proto-card .text-gray-300,
.proto-card .text-gray-400,
.proto-account-action-card .text-gray-400 {
  color: #3A4338 !important;
}

.proto-muted { color: #5c6758; font-size: 0.75rem; line-height: 1.45; }
.proto-ink { color: #243026; font-size: 0.8rem; line-height: 1.45; }
.proto-label { display: block; color: #243026; font-size: 0.8rem; font-weight: 600; margin-bottom: 0.25rem; }
.proto-strong { color: #0c110d; font-weight: 700; }
.proto-panel { background: #ffffff; border: 1px solid #e4e6dc; border-radius: 12px; color: #243026; }
.proto-line { border-color: #e4e6dc; }
.proto-chip { background: rgba(12, 17, 13, 0.06); border-radius: 6px; }
.proto-file { font-size: 0.75rem; color: #5c6758; }
.proto-settings-body .flex,
.proto-settings-modal .flex { display: flex; }
.proto-settings-body .inline-flex { display: inline-flex; }
.proto-settings-body .items-center,
.proto-settings-modal .items-center { align-items: center; }
.proto-settings-body .items-start { align-items: flex-start; }
.proto-settings-body .justify-between,
.proto-settings-modal .justify-between { justify-content: space-between; }
.proto-settings-body .justify-end,
.proto-settings-modal .justify-end { justify-content: flex-end; }
.proto-settings-body .flex-wrap { flex-wrap: wrap; }
.proto-settings-body .flex-1 { flex: 1 1 auto; }
.proto-settings-body .gap-1,
.proto-settings-body .gap-1\.5 { gap: 0.35rem; }
.proto-settings-body .gap-2 { gap: 0.5rem; }
.proto-settings-body .gap-3 { gap: 0.75rem; }
.proto-settings-body .grid { display: grid; }
.proto-settings-body .grid-cols-2 { grid-template-columns: 1fr 1fr; }
.proto-settings-body .grid-cols-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.proto-settings-body .space-y-1 > * + * { margin-top: 0.25rem; }
.proto-settings-body .mt-1 { margin-top: 0.25rem; }
.proto-settings-body .mt-2 { margin-top: 0.5rem; }
.proto-settings-body .mt-4 { margin-top: 1rem; }
.proto-settings-body .mb-1,
.proto-settings-body .mb-1\.5 { margin-bottom: 0.35rem; }
.proto-settings-body .mb-2 { margin-bottom: 0.5rem; }
.proto-settings-body .p-2,
.proto-settings-body .p-2\.5,
.proto-settings-body .p-3 { padding: 0.7rem; }
.proto-settings-body .px-2 { padding-left: 0.5rem; padding-right: 0.5rem; }
.proto-settings-body .py-1,
.proto-settings-body .py-1\.5 { padding-top: 0.3rem; padding-bottom: 0.3rem; }
.proto-settings-body .rounded,
.proto-settings-body .rounded-lg,
.proto-settings-body .rounded-xl { border-radius: 12px; }
.proto-settings-body .text-center { text-align: center; }
.proto-settings-body .leading-snug,
.proto-settings-body .leading-relaxed { line-height: 1.45; }
.proto-settings-body .shrink-0 { flex-shrink: 0; }
.proto-settings-body .max-h-36 { max-height: 9rem; }
.proto-settings-body .max-h-\[70vh\] { max-height: 70vh; }
.proto-settings-body .overflow-y-auto { overflow-y: auto; }
.proto-settings-body .block { display: block; }
.proto-settings-body .w-full { width: 100%; }
.proto-settings-body .max-w-lg { max-width: 32rem; }
.proto-settings-body .max-w-md { max-width: 28rem; }
.proto-settings-body .max-w-none { max-width: none; }
.proto-settings-body .grid-cols-1 { grid-template-columns: minmax(0, 1fr); }
.proto-settings-body .grid-cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.proto-settings-body .space-y-3 > * + * { margin-top: 0.75rem; }
.proto-settings-body .mt-0\.5 { margin-top: 0.125rem; }
.proto-settings-body .mt-2\.5 { margin-top: 0.625rem; }
.proto-settings-body .mt-3 { margin-top: 0.75rem; }
.proto-settings-body .mt-auto { margin-top: auto; }
.proto-settings-body .mb-0\.5 { margin-bottom: 0.125rem; }
.proto-settings-body .mb-3 { margin-bottom: 0.75rem; }
.proto-settings-body .mr-2 { margin-right: 0.5rem; }
.proto-settings-body .pt-2 { padding-top: 0.5rem; }
.proto-settings-body .pt-3 { padding-top: 0.75rem; }
.proto-settings-body .pb-3 { padding-bottom: 0.75rem; }
.proto-settings-body .pr-1 { padding-right: 0.25rem; }
.proto-settings-body .px-1 { padding-left: 0.25rem; padding-right: 0.25rem; }
.proto-settings-body .py-0\.5 { padding-top: 0.125rem; padding-bottom: 0.125rem; }
.proto-settings-body .p-3\.5 { padding: 0.875rem; }
.proto-settings-body .border-b { border-bottom-width: 1px; border-bottom-style: solid; }
.proto-settings-body .border-slate-200 { border-color: #e4e6dc; }
.proto-settings-body .last\:border-0:last-child { border-bottom-width: 0; border-width: 0; }
.proto-settings-body .text-xs { font-size: 0.75rem; line-height: 1.4; }
.proto-settings-body .text-\[10px\] { font-size: 10px; line-height: 1.35; }
.proto-settings-body .text-\[9px\] { font-size: 9px; line-height: 1.2; }
.proto-settings-body .font-black { font-weight: 800; }
.proto-settings-body .font-mono { font-family: var(--font-mono, monospace); }
.proto-settings-body .leading-tight { line-height: 1.25; }
.proto-settings-body .tracking-wider { letter-spacing: 0.05em; }
.proto-settings-body .uppercase { text-transform: uppercase; }
.proto-settings-body .truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.proto-settings-body .text-sky-400 { color: #0369a1; }
.proto-settings-body .animate-fadeIn { animation: proto-fade-in 0.16s ease-out; }
.proto-settings-body .animate-spin { animation: proto-spin 1s linear infinite; }
@keyframes proto-fade-in {
  from { opacity: 0; transform: translateY(3px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes proto-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
@media (max-width: 767px) {
  .proto-settings-body .grid-cols-2,
  .proto-settings-body .grid-cols-4 { grid-template-columns: 1fr; }
  .proto-icon-picker-grid {
    grid-template-columns: repeat(4, minmax(44px, 1fr));
    max-height: 180px;
  }
}
@media (min-width: 640px) {
  .proto-settings-body .sm\:grid-cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .proto-settings-body .sm\:grid-cols-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}

.proto-body { color: #243026; font-size: 0.875rem; line-height: 1.45; }
</style>
