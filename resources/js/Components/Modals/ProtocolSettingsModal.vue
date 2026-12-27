<script setup>
import { ref, computed, nextTick, watch, onMounted, onUnmounted } from 'vue';
import { Capacitor } from '@capacitor/core';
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
  Navigation,
  Tag,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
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
  AlertTriangle,
  Bug,
  Calendar,
  Crown,
  ChevronDown,
  KeyRound,
  Laptop,
  LogOut,
  Smartphone,
} from 'lucide-vue-next';
import { callLocalApi, purgeUserAccount } from '@/lib/apiClient';
import { clearBrowserSession, isGuestMode, NATIVE_API_ORIGIN } from '@/lib/browserSession';
import {
  createPasskeyCredential,
  formatWebAuthnError,
  getPasskeyAssertion,
  isWebAuthnSupported,
} from '@/lib/webauthn';
import { clearReminderSession } from '@/Composables/useDueNowNotifications';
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
import { resolveCategoryAppearance } from '@/lib/categoryAppearance';
import {
  REMINDER_OFFSET_OPTIONS,
  defaultReminderPreferences,
  normalizeReminderPreferences,
} from '@/lib/reminderPreferences';
import {
  DEFAULT_APPEARANCE,
  normalizeAppearancePreferences,
} from '@/lib/appearancePreferences';
import { MAX_QUIET_WEEK_CORE_HABITS, isQuietWeekActive } from '@/lib/weeklyExperiment';

const props = defineProps({
  isOpen: { type: Boolean, default: false },
  focusReturnTarget: { type: Object, default: null },
  notificationsSupported: { type: Boolean, default: false },
  notificationsEnabled: { type: Boolean, default: false },
  notificationPermission: { type: String, default: 'prompt' },
  deviceEnvironment: { type: String, default: 'browser' },
  iosInstallNeeded: { type: Boolean, default: false },
  exactAlarmState: { type: String, default: 'granted' },
  nextReminderPreview: { type: Object, default: null },
  reminderTestMessage: { type: String, default: '' },
  reminderTestPending: Boolean,
  reminderPreferences: { type: Object, default: () => ({}) },
  reminderPrefsSaving: Boolean,
  reminderPrefsError: { type: String, default: '' },
  appearancePreferences: { type: Object, default: () => ({ ...DEFAULT_APPEARANCE }) },
  appearanceSaving: Boolean,
  appearanceError: { type: String, default: '' },
  webPushState: {
    type: Object,
    default: () => ({ serverConfigured: false, supported: false, subscribed: false, subscriptionCount: 0, busy: false, error: '' }),
  },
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
  quietWeek: { type: Object, default: null },
  todayDate: { type: String, default: '' },
  quietWeekSaving: Boolean,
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
  'test-notification',
  'recheck-notifications',
  'request-exact-alarm',
  'toggle-web-push',
  'save-reminder-preferences',
  'save-appearance-preferences',
  'snooze-habit',
  'open-data-backup',
  'open-calendar-sync',
  'open-routine-share',
  'apply-quiet-week',
  'restore-quiet-week',
]);

const activeQuietWeek = computed(() => isQuietWeekActive(props.quietWeek, props.todayDate));
const quietActiveHabits = computed(() => (Array.isArray(props.habits) ? props.habits : []).filter((h) => h && h.id && h.archived !== true));
const quietCoreIds = ref([]);
const quietIncludeToday = ref(false);

const toggleSettingsQuietCore = (habitId) => {
  const id = String(habitId);
  if (quietCoreIds.value.includes(id)) {
    quietCoreIds.value = quietCoreIds.value.filter((entry) => entry !== id);
    return;
  }
  if (quietCoreIds.value.length >= MAX_QUIET_WEEK_CORE_HABITS) return;
  quietCoreIds.value = [...quietCoreIds.value, id];
};

const startSettingsQuietWeek = () => {
  if (props.quietWeekSaving || !quietActiveHabits.value.length) return;
  emit('apply-quiet-week', {
    coreHabitIds: [...quietCoreIds.value],
    includeToday: quietIncludeToday.value,
  });
};

const activeSection = ref('reminders');

const navGroups = [
  {
    id: 'prefs',
    label: 'Preferences',
    items: [
      { id: 'reminders', label: 'Reminders', icon: Bell, tone: 'morning' },
      { id: 'audio', label: 'Sound', icon: Volume2, tone: 'work' },
      { id: 'appearance', label: 'Appearance', icon: Palette, tone: 'fitness' },
      { id: 'scoring', label: 'Daily goals', icon: Trophy, tone: 'reward' },
      { id: 'schedule', label: 'Schedule & daylight', icon: Clock, tone: 'evening' },
    ],
  },
  {
    id: 'lists',
    label: 'Lists & account',
    items: [
      { id: 'presets', label: 'Starter routines', icon: Layers, tone: 'fitness' },
      { id: 'taxonomy', label: 'Categories & order', icon: Tag, tone: 'rest' },
      { id: 'security', label: 'Account', icon: Shield, tone: 'ops' },
    ],
  },
];

const allNavItems = navGroups.flatMap((g) => g.items);
const activeNavItem = computed(() => allNavItems.find((item) => item.id === activeSection.value) || allNavItems[0]);

const getOrderHabitAppearance = (catId) => {
  const custom = taxonomyCategories.value.find((c) => c.id === catId);
  return resolveCategoryAppearance(catId, custom);
};

const protocolToneClass = (protoId = '') => {
  const key = String(protoId).toLowerCase();
  if (key.includes('founder') || key.includes('work')) return 'pset-tone--work';
  if (key.includes('longevity') || key.includes('well')) return 'pset-tone--fitness';
  if (key.includes('postpartum') || key.includes('family')) return 'pset-tone--family';
  if (key.includes('athlete') || key.includes('train')) return 'pset-tone--reward';
  return 'pset-tone--rest';
};

const sectionMeta = {
  reminders: { title: 'Reminders', subtitle: 'Choose whether this device notifies you when a scheduled habit starts.' },
  audio: { title: 'Sound', subtitle: 'Adjust optional chime feedback when marking habits kept.' },
  appearance: { title: 'Appearance', subtitle: 'Choose light, dark, high contrast, and text size across Habuilt.' },
  scoring: { title: 'Daily goals', subtitle: 'Set daily point milestones that shape your baseline and steady-day progress.' },
  schedule: { title: 'Schedule & daylight', subtitle: 'Customize daily time blocks and optional daylight timing on this device.' },
  presets: { title: 'Starter routines', subtitle: 'Switch blueprints, build a custom routine, or export and share JSON.' },
  taxonomy: { title: 'Categories & order', subtitle: 'Organize habit categories and adjust the order items appear in your checklist.' },
  security: { title: 'Account', subtitle: 'Export your personal record, review sign-in privacy, or delete your account.' },
};

const reminderBlocked = computed(() => props.notificationPermission === 'denied');
const remindersOn = computed(() => props.notificationsEnabled && props.notificationPermission === 'granted');
const reminderDeviceLabel = computed(() => {
  if (props.deviceEnvironment === 'android-app') return 'Android app';
  if (props.deviceEnvironment === 'pwa') return 'Installed app';
  return 'Web browser';
});
const nextAlertCopy = computed(() => {
  const preview = props.nextReminderPreview;
  if (preview?.time) return `${preview.time}, ${preview.name}`;
  if (preview?.timedCount > 0) return 'No upcoming reminders today';
  return 'No start times saved yet';
});
const { dialog, initialFocus, keepTabInside } = useDialogFocus(() => props.isOpen, () => props.focusReturnTarget);

// ── REMINDER CENTER DRAFT STATE ──
const reminderDraft = ref(defaultReminderPreferences());
const syncReminderDraft = () => {
  reminderDraft.value = normalizeReminderPreferences(props.reminderPreferences);
};
watch(() => JSON.stringify(normalizeReminderPreferences(props.reminderPreferences)), syncReminderDraft, { immediate: true });
const reminderDraftDirty = computed(() => (
  JSON.stringify(reminderDraft.value)
  !== JSON.stringify(normalizeReminderPreferences(props.reminderPreferences))
));
const quietHoursInvalid = computed(() => reminderDraft.value.quietEnabled
  && (!reminderDraft.value.quietStart || !reminderDraft.value.quietEnd || reminderDraft.value.quietStart === reminderDraft.value.quietEnd));
const handleSaveReminderRules = () => {
  emit('save-reminder-preferences', { ...reminderDraft.value });
};
const deliveryChannelLabel = computed(() => {
  if (props.deviceEnvironment === 'android-app') return 'Android system alarms';
  if (props.webPushState?.subscribed) return 'Web Push (background) + browser';
  return 'Browser only';
});

// ── APPEARANCE PREFERENCES ──
const currentAppearance = computed(() => normalizeAppearancePreferences(props.appearancePreferences));
const appearanceThemeOptions = [
  { value: 'light', label: 'Light', detail: 'Calm Ivory', swatchClass: 'is-light' },
  { value: 'dark', label: 'Dark', detail: 'Charcoal-Moss', swatchClass: 'is-dark' },
  { value: 'system', label: 'Match device', detail: 'Follows OS', swatchClass: 'is-system' },
];
const appearanceTextSizeOptions = [
  { value: 'md', label: 'Standard', detail: '100%' },
  { value: 'lg', label: 'Large', detail: '112.5%' },
  { value: 'xl', label: 'Extra large', detail: '125%' },
];
const appearanceWeekStartOptions = [
  { value: 'mon', label: 'Monday', detail: 'Mon–Sun' },
  { value: 'sun', label: 'Sunday', detail: 'Sun–Sat' },
];
const isAppearanceDefault = computed(() => (
  currentAppearance.value.themeMode === DEFAULT_APPEARANCE.themeMode
  && currentAppearance.value.highContrast === DEFAULT_APPEARANCE.highContrast
  && currentAppearance.value.textSize === DEFAULT_APPEARANCE.textSize
));
const setAppearanceField = (patch) => {
  emit('save-appearance-preferences', { ...currentAppearance.value, ...patch });
};
const resetAppearance = () => {
  // Keep Week starts on untouched when resetting visual styling.
  emit('save-appearance-preferences', {
    ...DEFAULT_APPEARANCE,
    weekStart: currentAppearance.value.weekStart,
  });
};

const sectionHasBufferedSave = computed(() => activeSection.value === 'scoring' || activeSection.value === 'schedule');

// ── SOUND STATE ──
const soundEnabled = ref(true);
const soundVolume = ref(75);
const soundProfile = ref('epic');
const activeAuditionCue = ref(null);

// ── DAILY GOALS STATE (BUFFERED) ──
const scoringMode = ref('percent');
const floorPct = ref(25);
const halfPct = ref(50);
const fullPct = ref(100);
const fixedFloor = ref(4);
const fixedHalf = ref(8);
const fixedFull = ref(15);

// ── SCHEDULE TIME BLOCKS STATE (BUFFERED) ──
const localSlots = ref({});
const initialDraftSnapshot = ref('');

const currentDraftSnapshot = () => JSON.stringify({
  scoringMode: scoringMode.value,
  floorPct: floorPct.value,
  halfPct: halfPct.value,
  fullPct: fullPct.value,
  fixedFloor: fixedFloor.value,
  fixedHalf: fixedHalf.value,
  fixedFull: fixedFull.value,
  localSlots: localSlots.value,
});

const hasBufferedChanges = computed(() => initialDraftSnapshot.value !== '' && currentDraftSnapshot() !== initialDraftSnapshot.value);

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

// ── CATEGORIES & ORDER STATE ──
const taxonomySubTab = ref('categories');
const {
  categories: taxonomyCategories,
  reloadCategories: reloadTaxonomyCategories,
  saveCategory: saveTaxonomyCategory,
  deleteCategory: deleteTaxonomyCategory,
  resetToDefaults: resetTaxonomyDefaults,
  applyHabitOrder,
  moveHabitUp,
  moveHabitDown,
} = useCategoryTaxonomy(
  () => props.activeProtocolId || props.activeProtocol?.id || 'default',
  () => props.userId || 'guest',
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
  { immediate: true, deep: true },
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
  Dumbbell,
  Apple,
  Briefcase,
  Heart,
  Bed,
  Activity,
  Zap,
  Sun,
  Moon,
  Book,
  Shield,
  Flame,
  Sparkles,
  Compass,
  Crown,
  Target,
  Coffee,
  Users,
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
    emit('toast', 'Category name cannot be empty.');
    return;
  }
  saveTaxonomyCategory(editingCategory.value);
  isCategoryFormOpen.value = false;
  emit('toast', `Saved category “${editingCategory.value.label.trim()}”.`);
};

const handleDeleteCategory = (catId) => {
  deleteTaxonomyCategory(catId);
  emit('toast', 'Category removed.');
};

const handleResetCategories = () => {
  resetTaxonomyDefaults();
  emit('toast', 'Categories restored to defaults.');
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
  const idx = localHabitList.value.findIndex((h) => String(h.id) === String(habitId));
  if (idx >= 0) {
    localHabitList.value[idx].category = newCatId;
    localHabitList.value = [...localHabitList.value];
    emit('update-habits', localHabitList.value);
    emit('toast', 'Category updated.');
  }
};

// ── STARTER ROUTINES & INLINE SUB-VIEWS ──
const {
  exportProtocolJson,
  generateShareableProtocolUrl,
} = useDynamicProtocols(() => props.userId || 'guest');

const studioView = ref('list'); // 'list' | 'editor' | 'share'
const editingStudioProtocol = ref({
  id: '',
  name: '',
  badge: 'Custom',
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
    ...(props.customProtocols || []),
  ];
});

const computedEditorWindows = computed(() => {
  const p = editingStudioProtocol.value;
  return {
    morning: `${p.wakeTime || '05:30'} to ${p.workStart || '08:30'}`,
    work: `${p.workStart || '08:30'} to ${p.workEnd || '18:00'}`,
    evening: `${p.workEnd || '18:00'} to ${p.sleepTime || '22:00'}`,
  };
});

const openCreateProtocol = () => {
  starterHabitOption.value = 'current';
  editingStudioProtocol.value = {
    id: '',
    name: 'My Custom Routine',
    badge: 'Custom',
    icon: 'award',
    tagline: 'Personal daily schedule and habits',
    description: '',
    wakeTime: '05:30',
    workStart: '08:30',
    workEnd: '18:00',
    sleepTime: '22:00',
    habits: Array.isArray(props.habits) && props.habits.length > 0
      ? JSON.parse(JSON.stringify(props.habits))
      : [
          { id: `c-${Date.now()}-1`, name: 'Morning sunlight and hydration', points: 1, category: 'nutrition', timeSlot: 'morning' },
          { id: `c-${Date.now()}-2`, name: 'Morning mobility and movement', points: 2, category: 'fitness', timeSlot: 'morning' },
          { id: `c-${Date.now()}-3`, name: 'Focused work block', points: 3, category: 'work', timeSlot: 'work' },
          { id: `c-${Date.now()}-4`, name: 'Evening walk and family time', points: 2, category: 'family', timeSlot: 'evening' },
          { id: `c-${Date.now()}-5`, name: 'Lights out on schedule', points: 2, category: 'rest', timeSlot: 'evening' },
        ],
  };
  studioView.value = 'editor';
};

const openCloneProtocol = (proto) => {
  starterHabitOption.value = 'preset';
  presetToCloneId.value = proto.id;
  editingStudioProtocol.value = {
    id: '',
    name: `${proto.name} (Custom)`,
    badge: 'Custom',
    icon: proto.icon || 'award',
    tagline: proto.tagline || '',
    description: proto.description || '',
    wakeTime: proto.wakeTime || '05:30',
    workStart: proto.workStart || '08:30',
    workEnd: proto.workEnd || '18:00',
    sleepTime: proto.sleepTime || '22:00',
    habits: Array.isArray(proto.habits) ? JSON.parse(JSON.stringify(proto.habits)) : [],
  };
  studioView.value = 'editor';
};

const handleStarterOptionChange = (option) => {
  starterHabitOption.value = option;
  if (option === 'current') {
    editingStudioProtocol.value.habits = Array.isArray(props.habits) ? JSON.parse(JSON.stringify(props.habits)) : [];
  } else if (option === 'blank') {
    editingStudioProtocol.value.habits = [
      { id: `c-${Date.now()}-1`, name: 'Morning water and light', points: 1, category: 'nutrition', timeSlot: 'morning' },
      { id: `c-${Date.now()}-2`, name: 'Daily movement (30 min)', points: 2, category: 'fitness', timeSlot: 'morning' },
      { id: `c-${Date.now()}-3`, name: 'Primary work block', points: 3, category: 'work', timeSlot: 'work' },
      { id: `c-${Date.now()}-4`, name: 'Evening walk', points: 1, category: 'family', timeSlot: 'evening' },
      { id: `c-${Date.now()}-5`, name: 'Sleep wind-down', points: 2, category: 'rest', timeSlot: 'evening' },
    ];
  } else if (option === 'preset') {
    const found = (resolvedAllProtocols.value || []).find((p) => p.id === presetToCloneId.value || p.key === presetToCloneId.value);
    if (found && Array.isArray(found.habits)) {
      editingStudioProtocol.value.habits = JSON.parse(JSON.stringify(found.habits));
    }
  }
};

const handleSaveStudioProtocol = () => {
  if (!editingStudioProtocol.value.name.trim()) {
    emit('toast', 'Routine name is required.');
    return;
  }
  emit('create-protocol', editingStudioProtocol.value);
  studioView.value = 'list';
  emit('toast', `Routine “${editingStudioProtocol.value.name.trim()}” saved and activated.`);
};

const handleDeleteStudioProtocol = (protoId) => {
  emit('delete-protocol', protoId);
  emit('toast', 'Custom routine removed.');
};

const openExportProtocol = (proto) => {
  exportTargetProtocol.value = proto;
  exportJsonString.value = exportProtocolJson(proto);
  exportShareUrl.value = generateShareableProtocolUrl(proto);
  shareModalMode.value = 'export';
  copySuccessType.value = null;
  studioView.value = 'share';
};

const openImportProtocolModal = () => {
  importJsonInput.value = '';
  importValidationError.value = '';
  shareModalMode.value = 'import';
  copySuccessType.value = null;
  studioView.value = 'share';
};

const handleCopyJson = async () => {
  try {
    await navigator.clipboard.writeText(exportJsonString.value);
    copySuccessType.value = 'json';
    emit('toast', 'JSON copied to clipboard.');
    setTimeout(() => { copySuccessType.value = null; }, 2000);
  } catch {
    emit('toast', 'Copy failed.');
  }
};

const handleCopyShareUrl = async () => {
  try {
    await navigator.clipboard.writeText(exportShareUrl.value);
    copySuccessType.value = 'url';
    emit('toast', 'Share link copied.');
    setTimeout(() => { copySuccessType.value = null; }, 2000);
  } catch {
    emit('toast', 'Copy failed.');
  }
};

const handleDownloadJson = () => {
  try {
    const protoName = (exportTargetProtocol.value?.name || 'custom-routine').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const blob = new Blob([exportJsonString.value], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `habuilt-${protoName}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    emit('toast', 'Routine JSON downloaded.');
  } catch {
    emit('toast', 'Download failed.');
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
    importValidationError.value = 'Paste a JSON payload or choose a file.';
    return;
  }
  try {
    const parsed = JSON.parse(importJsonInput.value);
    const proto = parsed.protocol || parsed;
    if (!proto.name) {
      importValidationError.value = 'Invalid format: routine name is missing.';
      return;
    }
    emit('import-protocol', parsed);
    studioView.value = 'list';
    emit('toast', `Routine “${proto.name}” imported and activated.`);
  } catch {
    importValidationError.value = 'Invalid JSON syntax.';
  }
};

const selectSection = (sectionId) => {
  activeSection.value = sectionId;
  studioView.value = 'list';
  isCategoryFormOpen.value = false;
};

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

const resetTiersToDefault = () => {
  scoringMode.value = 'percent';
  floorPct.value = 25;
  halfPct.value = 50;
  fullPct.value = 100;
  emit('toast', 'Reset goals to 25% / 50% / 100%.');
};

const resetSlotsToDefault = () => {
  localSlots.value = JSON.parse(JSON.stringify(props.timeSlotDefinitions || {}));
  emit('toast', 'Time blocks reset to routine defaults.');
};

const addCustomSlot = () => {
  const newKey = `slot_${Date.now()}`;
  localSlots.value[newKey] = {
    label: 'Custom window',
    time: '12:00 to 14:00',
    icon: 'Clock',
  };
};

const removeCustomSlot = (slotKey) => {
  const updated = { ...localSlots.value };
  delete updated[slotKey];
  localSlots.value = updated;
};

const handleSaveAll = () => {
  const customTiersPayload = scoringMode.value === 'fixed'
    ? {
        isFixed: true,
        floor: Number(fixedFloor.value) || 4,
        half: Number(fixedHalf.value) || 8,
        full: Number(fixedFull.value) || 15,
      }
    : {
        isFixed: false,
        floorPct: Number(floorPct.value) || 25,
        halfPct: Number(halfPct.value) || 50,
        fullPct: Number(fullPct.value) || 100,
        floor: previewPoints.value.floor,
        half: previewPoints.value.half,
        full: previewPoints.value.full,
      };

  const updatedSettings = {
    ...props.progressiveSettings,
    customTiers: customTiersPayload,
    customTimeSlots: localSlots.value,
  };

  setSoundEnabled(soundEnabled.value);
  setSoundVolume(soundVolume.value / 100);
  setSoundProfile(soundProfile.value);

  emit('save-settings', updatedSettings);
  if (localHabitList.value.length > 0) {
    emit('update-habits', localHabitList.value);
  }
  initialDraftSnapshot.value = currentDraftSnapshot();
  emit('toast', 'Settings saved.');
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
  emit('toast', `Chime style: ${soundNames[profile] || 'Custom'}.`);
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

const handleApplyCityPreset = (preset) => {
  localLat.value = preset.lat;
  localLon.value = preset.lon;
  localCity.value = preset.city;
  setCoordinates(preset.lat, preset.lon, preset.city);
  emit('toast', `Daylight location: ${preset.city}.`);
};

const handleSaveCustomCoords = () => {
  const lat = parseFloat(localLat.value);
  const lon = parseFloat(localLon.value);
  if (isNaN(lat) || isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    emit('toast', 'Enter a valid latitude (-90 to 90) and longitude (-180 to 180).');
    return;
  }
  setCoordinates(lat, lon, localCity.value || 'Custom coordinates');
  emit('toast', `Coordinates updated (${lat.toFixed(4)}, ${lon.toFixed(4)}).`);
};

const handleDetectGps = async () => {
  isGpsLocating.value = true;
  try {
    const res = await detectUserLocation();
    localLat.value = res.lat;
    localLon.value = res.lon;
    localCity.value = res.city;
    emit('toast', `Location detected (${res.lat}, ${res.lon}).`);
  } catch (err) {
    emit('toast', `Location unavailable: ${err.message || 'permission needed'}.`);
  } finally {
    isGpsLocating.value = false;
  }
};

const handleToggleSolarMode = (mode) => {
  setSolarCalculationMode(mode);
  emit('toast', mode === 'astronomical' ? 'Sunlight hours active.' : 'Fixed schedule active.');
};

// ── ACCOUNT & DATA MANAGEMENT ──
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
const deleteConfirmMatches = computed(() => deleteConfirmText.value.trim().toLowerCase() === 'delete');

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
    emit('toast', 'Personal data exported to JSON.');
  } catch (err) {
    emit('toast', `Export failed: ${err.message}`);
  }
};

const isAccountGuest = computed(() => !props.userId || props.userId === 'guest' || isGuestMode());
const isNativePlatform = computed(() => typeof window !== 'undefined' && Capacitor.isNativePlatform());
const canUsePasskeys = computed(() => !isAccountGuest.value && (isNativePlatform.value || isWebAuthnSupported()));
const canPromptLocalPasskey = computed(() => !isAccountGuest.value && isWebAuthnSupported());

const accountSecurityLoading = ref(false);
const accountSecurityLoaded = ref(false);
const accountSecurityError = ref('');
let accountSecurityRequestId = 0;
const accountPasskeys = ref([]);
const accountSessions = ref([]);
const stepUpEnabled = ref(false);

const isAddPasskeyFormOpen = ref(false);
const newPasskeyLabel = ref('');
const isAddingPasskey = ref(false);
const renamingPasskeyId = ref('');
const renamePasskeyValue = ref('');
const isSavingPasskeyRename = ref(false);
const deletingPasskeyId = ref('');
const isUpdatingStepUp = ref(false);
const revokingSessionId = ref('');
const isRevokingOtherSessions = ref(false);

const otherSessionsCount = computed(() => accountSessions.value.filter((s) => !s?.is_current).length);

function defaultPasskeyLabel() {
  if (isNativePlatform.value) return 'Habuilt Android';
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua)
      ? 'Chrome'
      : /Firefox\//i.test(ua)
        ? 'Firefox'
        : /Safari\//i.test(ua)
          ? 'Safari'
          : 'Browser';
  const os = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua)
      ? 'iPhone'
      : /Mac OS X/i.test(ua)
        ? 'Mac'
        : /Windows/i.test(ua)
          ? 'Windows'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'device';
  return `${browser} on ${os}`;
}

function formatSecurityTimestamp(iso) {
  if (!iso) return 'Just now';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Recent';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function formatAuthMethod(method) {
  if (method === 'passkey') return 'Passkey';
  if (method === 'google') return 'Google';
  return 'Password';
}

async function loadAccountSecurity({ force = false } = {}) {
  const ownerId = props.userId;
  if (isAccountGuest.value) {
    accountSecurityRequestId++;
    accountPasskeys.value = [];
    accountSessions.value = [];
    stepUpEnabled.value = false;
    accountSecurityLoaded.value = true;
    accountSecurityError.value = '';
    return;
  }
  if (accountSecurityLoading.value && !force) return;
  const requestId = ++accountSecurityRequestId;
  accountSecurityLoading.value = true;
  accountSecurityLoaded.value = false;
  accountSecurityError.value = '';
  try {
    const [pkRes, sessRes] = await Promise.all([
      callLocalApi('/api/auth/passkeys', 'GET', null, { returnError: true, expectedUserId: ownerId }),
      callLocalApi('/api/auth/sessions', 'GET', null, { returnError: true, expectedUserId: ownerId }),
    ]);
    if (requestId !== accountSecurityRequestId || props.userId !== ownerId) return;

    if (pkRes && !pkRes.error && Array.isArray(pkRes.passkeys)) {
      accountPasskeys.value = pkRes.passkeys;
      stepUpEnabled.value = Boolean(pkRes.stepUpEnabled) && pkRes.passkeys.length > 0;
    } else {
      accountSecurityError.value = pkRes?.offline ? 'Connect to manage passkeys and signed-in devices.' : (pkRes?.error || 'Could not load passkeys.');
    }

    if (sessRes && !sessRes.error && Array.isArray(sessRes.sessions)) {
      accountSessions.value = sessRes.sessions;
    } else if (!accountSecurityError.value) {
      accountSecurityError.value = sessRes?.offline ? 'Connect to manage passkeys and signed-in devices.' : (sessRes?.error || 'Could not load active devices.');
    }

    accountSecurityLoaded.value = !accountSecurityError.value;
  } finally {
    if (requestId === accountSecurityRequestId) accountSecurityLoading.value = false;
  }
}

async function obtainStepUpToken() {
  if (!canPromptLocalPasskey.value) {
    emit('toast', 'Sign in again on this device or confirm from habuilt.com to continue.');
    return '';
  }
  const opts = await callLocalApi('/api/auth/passkeys/step-up/options', 'POST', {}, { returnError: true });
  if (!opts?.challengeToken || !opts?.publicKey) {
    emit('toast', opts?.error || 'Passkey verification is currently unavailable.');
    return '';
  }
  let credential;
  try {
    credential = await getPasskeyAssertion(opts.publicKey);
  } catch (err) {
    const msg = formatWebAuthnError(err, 'Passkey verification was cancelled.');
    if (msg) emit('toast', msg);
    return '';
  }
  const verifyRes = await callLocalApi('/api/auth/passkeys/step-up/verify', 'POST', {
    challengeToken: opts.challengeToken,
    credential,
  }, { returnError: true });
  if (!verifyRes?.success || !verifyRes?.stepUpToken) {
    emit('toast', verifyRes?.error || 'Passkey verification failed.');
    return '';
  }
  return verifyRes.stepUpToken;
}

const openAddPasskeyForm = () => {
  newPasskeyLabel.value = defaultPasskeyLabel();
  isAddPasskeyFormOpen.value = true;
};

const handleAddPasskey = async () => {
  if (isAddingPasskey.value || isAccountGuest.value) return;
  const label = newPasskeyLabel.value.trim() || defaultPasskeyLabel();
  isAddingPasskey.value = true;
  accountSecurityError.value = '';
  try {
    if (isNativePlatform.value) {
      const ticketRes = await callLocalApi('/api/auth/passkeys/native-ticket', 'POST', { label }, { returnError: true });
      if (!ticketRes?.ticket) {
        emit('toast', ticketRes?.error || 'Could not start passkey setup.');
        return;
      }
      const { Browser } = await import('@capacitor/browser');
      const url = new URL('/auth/passkey', NATIVE_API_ORIGIN);
      url.searchParams.set('ticket', ticketRes.ticket);
      url.searchParams.set('label', label);
      await Browser.open({ url: url.href, windowName: '_self' });
      isAddPasskeyFormOpen.value = false;
      return;
    }

    let opts = await callLocalApi('/api/auth/passkeys/register/options', 'POST', {}, { returnError: true });
    if (opts?.code === 'step_up_required' && accountPasskeys.value.length > 0) {
      const stepUpToken = await obtainStepUpToken();
      if (!stepUpToken) return;
      opts = await callLocalApi('/api/auth/passkeys/register/options', 'POST', {}, {
        returnError: true,
        headers: { 'X-Habuilt-Step-Up': stepUpToken },
      });
    }
    if (!opts?.challengeToken || !opts?.publicKey) {
      emit('toast', opts?.error || 'Could not start passkey setup.');
      return;
    }
    const credential = await createPasskeyCredential(opts.publicKey);
    const verifyRes = await callLocalApi('/api/auth/passkeys/register/verify', 'POST', {
      challengeToken: opts.challengeToken,
      credential,
      label,
    }, { returnError: true });
    if (!verifyRes?.success) {
      emit('toast', verifyRes?.error || 'Could not save passkey.');
      return;
    }
    accountPasskeys.value = Array.isArray(verifyRes.passkeys) ? verifyRes.passkeys : accountPasskeys.value;
    stepUpEnabled.value = Boolean(verifyRes.stepUpEnabled) && accountPasskeys.value.length > 0;
    isAddPasskeyFormOpen.value = false;
    newPasskeyLabel.value = '';
    emit('toast', 'Passkey added to your account.');
  } catch (err) {
    const msg = formatWebAuthnError(err, 'Could not add passkey.');
    if (msg) emit('toast', msg);
  } finally {
    isAddingPasskey.value = false;
  }
};

const startRenamePasskey = (pk) => {
  renamingPasskeyId.value = pk.id;
  renamePasskeyValue.value = pk.label || 'Passkey';
};

const cancelRenamePasskey = () => {
  renamingPasskeyId.value = '';
  renamePasskeyValue.value = '';
};

const commitRenamePasskey = async (id) => {
  const label = renamePasskeyValue.value.trim();
  if (!label || isSavingPasskeyRename.value) return;
  isSavingPasskeyRename.value = true;
  try {
    const res = await callLocalApi(`/api/auth/passkeys/${encodeURIComponent(id)}`, 'PATCH', { label }, { returnError: true });
    if (!res?.success || !Array.isArray(res.passkeys)) {
      emit('toast', res?.error || 'Could not rename passkey.');
      return;
    }
    accountPasskeys.value = res.passkeys;
    cancelRenamePasskey();
    emit('toast', 'Passkey renamed.');
  } finally {
    isSavingPasskeyRename.value = false;
  }
};

const handleDeletePasskey = async (pk) => {
  if (!pk?.id || deletingPasskeyId.value) return;
  deletingPasskeyId.value = pk.id;
  try {
    let res = await callLocalApi(`/api/auth/passkeys/${encodeURIComponent(pk.id)}`, 'DELETE', null, { returnError: true });
    if (res?.code === 'step_up_required') {
      const stepUpToken = await obtainStepUpToken();
      if (!stepUpToken) return;
      res = await callLocalApi(`/api/auth/passkeys/${encodeURIComponent(pk.id)}`, 'DELETE', null, {
        returnError: true,
        headers: { 'X-Habuilt-Step-Up': stepUpToken },
      });
    }
    if (!res?.success) {
      emit('toast', res?.error || 'Could not remove passkey.');
      return;
    }
    accountPasskeys.value = Array.isArray(res.passkeys) ? res.passkeys : [];
    stepUpEnabled.value = Boolean(res.stepUpEnabled) && accountPasskeys.value.length > 0;
    emit('toast', 'Passkey removed.');
  } finally {
    deletingPasskeyId.value = '';
  }
};

const handleToggleStepUp = async () => {
  if (isUpdatingStepUp.value || accountPasskeys.value.length === 0) return;
  const nextEnabled = !stepUpEnabled.value;
  isUpdatingStepUp.value = true;
  try {
    let res = await callLocalApi('/api/auth/passkeys/step-up-policy', 'POST', { enabled: nextEnabled }, { returnError: true });
    if (!nextEnabled && res?.code === 'step_up_required') {
      const stepUpToken = await obtainStepUpToken();
      if (!stepUpToken) return;
      res = await callLocalApi('/api/auth/passkeys/step-up-policy', 'POST', { enabled: false }, {
        returnError: true,
        headers: { 'X-Habuilt-Step-Up': stepUpToken },
      });
    }
    if (!res?.success) {
      emit('toast', res?.error || 'Could not update passkey verification setting.');
      return;
    }
    stepUpEnabled.value = Boolean(res.stepUpEnabled);
    emit('toast', stepUpEnabled.value ? 'Passkey verification required for sensitive actions.' : 'Passkey verification turned off.');
  } finally {
    isUpdatingStepUp.value = false;
  }
};

const handleRevokeSession = async (session) => {
  if (!session?.id || revokingSessionId.value) return;
  revokingSessionId.value = session.id;
  try {
    const res = await callLocalApi(`/api/auth/sessions/${encodeURIComponent(session.id)}`, 'DELETE', null, { returnError: true });
    if (!res?.success) {
      emit('toast', res?.error || 'Could not sign out that device.');
      return;
    }
    if (res.revokedCurrent) {
      try {
        await clearReminderSession(props.userId, false);
        await clearBrowserSession();
        await clearNativeWidgetSession({ wipeDisplay: false });
      } catch {}
      emit('toast', 'Signed out of this device.');
      window.location.href = '/';
      return;
    }
    if (Array.isArray(res.sessions)) accountSessions.value = res.sessions;
    emit('toast', `Signed out ${session.device_label || 'device'}.`);
  } finally {
    revokingSessionId.value = '';
  }
};

const handleRevokeOtherSessions = async () => {
  if (isRevokingOtherSessions.value || otherSessionsCount.value === 0) return;
  isRevokingOtherSessions.value = true;
  try {
    let res = await callLocalApi('/api/auth/sessions/revoke-others', 'POST', {}, { returnError: true });
    if (res?.code === 'step_up_required') {
      const stepUpToken = await obtainStepUpToken();
      if (!stepUpToken) return;
      res = await callLocalApi('/api/auth/sessions/revoke-others', 'POST', {}, {
        returnError: true,
        headers: { 'X-Habuilt-Step-Up': stepUpToken },
      });
    }
    if (!res?.success) {
      emit('toast', res?.error || 'Could not sign out other devices.');
      return;
    }
    if (Array.isArray(res.sessions)) accountSessions.value = res.sessions;
    emit('toast', res.revokedCount === 1 ? 'Signed out 1 other device.' : `Signed out ${res.revokedCount || 0} other devices.`);
  } finally {
    isRevokingOtherSessions.value = false;
  }
};

const onNativePasskeyRegistered = () => {
  if (!isAccountGuest.value) {
    void loadAccountSecurity({ force: true });
    emit('toast', 'Passkey added to your account.');
  }
};

watch(
  () => [props.isOpen, activeSection.value, props.userId],
  ([open, section]) => {
    if (open && section === 'security') {
      isAddPasskeyFormOpen.value = false;
      cancelRenamePasskey();
      void loadAccountSecurity({ force: true });
    }
  },
  { immediate: true },
);

onMounted(() => {
  if (typeof window !== 'undefined') {
    window.addEventListener('habuilt-passkey-registered', onNativePasskeyRegistered);
  }
});

onUnmounted(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('habuilt-passkey-registered', onNativePasskeyRegistered);
  }
});

const handleConfirmAccountDeletion = async () => {
  if (!deleteConfirmMatches.value) {
    emit('toast', 'Type “delete” to confirm.');
    return;
  }
  isDeletingAccount.value = true;
  try {
    let result = await purgeUserAccount(props.userId);
    if (!result?.success && result?.code === 'step_up_required') {
      const stepUpToken = await obtainStepUpToken();
      if (!stepUpToken) return;
      result = await purgeUserAccount(props.userId, { stepUpToken });
    }
    if (!result?.success) {
      emit('toast', result?.guest
        ? 'Guest mode stays on this device. Sign in to delete an account.'
        : (result?.error || 'Account data was not deleted.'));
      return;
    }
    try {
      await clearReminderSession(props.userId, false);
      await clearBrowserSession();
    } catch {}
    try {
      await clearNativeWidgetSession({ wipeDisplay: true });
    } catch {}
    if (typeof localStorage !== 'undefined') {
      const keysToRemove = Object.keys(localStorage).filter((k) => k.startsWith('habuilt_'));
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    }
    emit('toast', result.auth_user_deleted
      ? 'App data and your account were deleted.'
      : 'App data was removed.');
    setTimeout(() => {
      window.location.href = '/auth';
    }, 1600);
  } catch (e) {
    emit('toast', `Deletion error: ${e.message}`);
  } finally {
    isDeletingAccount.value = false;
  }
};

// ── OPTIONAL DIAGNOSTICS ──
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
    const upstreamNote = telemetryStatus.value.sentryDsnConfigured ? ' (relayed)' : ' (local buffer)';
    testTelemetryMessage.value = `Test report ${res.id} recorded${upstreamNote}.`;
    emit('toast', 'Test report recorded.');
  } catch (err) {
    testTelemetryMessage.value = `Report failed: ${err.message}`;
  } finally {
    isSendingTestTelemetry.value = false;
  }
};

const handleExportDiagnosticsArchive = () => {
  exportDiagnostics();
  emit('toast', 'Diagnostics log exported.');
};

const handlePurgeTelemetryBuffer = () => {
  telemetry.clearBuffer();
  refreshTelemetryStatus();
  emit('toast', 'Local error log cleared.');
};

watch(
  () => props.isOpen,
  (open) => {
    if (open) {
      syncReminderDraft();
      activeSection.value = 'reminders';
      studioView.value = 'list';
      isCategoryFormOpen.value = false;
      isDeleteConfirmOpen.value = false;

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

      const currentDefs = props.progressiveSettings?.customTimeSlots || props.timeSlotDefinitions || {};
      localSlots.value = JSON.parse(JSON.stringify(currentDefs));
      initialDraftSnapshot.value = currentDraftSnapshot();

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
  { immediate: true },
);
</script>

<template>
  <div v-if="isOpen" class="pset-backdrop" @click.self="emit('close')">
    <div
      ref="dialog"
      class="pset-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="habuilt-settings-title"
      @keydown.stop
      @keydown.tab="keepTabInside"
      @keydown.escape.prevent="emit('close')"
    >
      <header class="pset-header">
        <div class="pset-header__title-wrap">
          <div class="pset-header__heading-row">
            <span class="pset-header__badge" :class="`pset-tone--${activeNavItem.tone}`" aria-hidden="true">
              <component :is="activeNavItem.icon" :size="18" />
            </span>
            <h3 id="habuilt-settings-title" class="pset-title">Settings</h3>
          </div>
          <p class="pset-subtitle">{{ sectionMeta[activeSection]?.subtitle }}</p>
        </div>
        <div class="pset-header-actions">
          <a href="/help#faq" class="pset-help-link">Help</a>
          <button
            ref="initialFocus"
            type="button"
            class="pset-close"
            aria-label="Close settings"
            @click="emit('close')"
          >
            <X :size="18" aria-hidden="true" />
          </button>
        </div>
      </header>

      <div class="pset-layout">
        <aside class="pset-sidebar" aria-label="Settings navigation">
          <div v-for="group in navGroups" :key="group.id" class="pset-nav-group">
            <span class="pset-nav-group__label">{{ group.label }}</span>
            <ul class="pset-nav-list">
              <li v-for="item in group.items" :key="item.id">
                <button
                  type="button"
                  class="pset-nav-btn"
                  :class="[
                    `pset-tone--${item.tone}`,
                    { 'pset-nav-btn--active': activeSection === item.id },
                  ]"
                  :aria-current="activeSection === item.id ? 'page' : undefined"
                  @click="selectSection(item.id)"
                >
                  <span class="pset-nav-btn__icon-wrap" aria-hidden="true">
                    <component :is="item.icon" :size="15" class="pset-nav-btn__icon" />
                  </span>
                  <span>{{ item.label }}</span>
                </button>
              </li>
            </ul>
          </div>
        </aside>

        <nav class="pset-mobile-nav" aria-label="Settings sections">
          <button
            v-for="item in allNavItems"
            :key="'mob-' + item.id"
            type="button"
            class="pset-pill-tab"
            :class="[
              `pset-tone--${item.tone}`,
              { 'pset-pill-tab--active': activeSection === item.id },
            ]"
            :aria-pressed="activeSection === item.id"
            @click="selectSection(item.id)"
          >
            <component :is="item.icon" :size="15" class="pset-pill-tab__icon" aria-hidden="true" />
            <span>{{ item.label }}</span>
          </button>
        </nav>

        <div class="pset-body">
          <!-- ── REMINDERS ── -->
          <section v-if="activeSection === 'reminders'" class="pset-pane" aria-labelledby="habuilt-reminders-title">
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
          <section v-else-if="activeSection === 'audio'" class="pset-pane" aria-labelledby="pset-sound-title">
            <div class="pset-panel">
              <div class="pset-panel__head">
                <div>
                  <h4 id="pset-sound-title" class="pset-h4">Check-in chime</h4>
                  <p class="pset-muted">Play a gentle offline Web Audio chime when you mark a habit kept.</p>
                </div>
                <button
                  id="proto-audio-toggle-btn"
                  type="button"
                  class="pset-btn"
                  :class="soundEnabled ? 'pset-btn--primary' : 'pset-btn--secondary'"
                  :aria-pressed="soundEnabled"
                  @click="handleToggleSound"
                >
                  <Volume2 v-if="soundEnabled" :size="16" aria-hidden="true" />
                  <VolumeX v-else :size="16" aria-hidden="true" />
                  <span>{{ soundEnabled ? 'Sound on' : 'Muted' }}</span>
                </button>
              </div>
            </div>

            <div class="pset-panel">
              <div class="pset-panel__head">
                <label for="proto-audio-volume-slider" class="pset-label">Volume</label>
                <span class="pset-value mono-num">{{ soundVolume }}%</span>
              </div>
              <input
                id="proto-audio-volume-slider"
                v-model.number="soundVolume"
                type="range"
                min="0"
                max="100"
                step="5"
                :disabled="!soundEnabled"
                class="pset-slider"
                @input="handleVolumeChange"
              />
            </div>

            <div class="pset-panel">
              <span class="pset-label">Chime style</span>
              <div class="pset-choice-grid pset-choice-grid--3">
                <button
                  type="button"
                  class="pset-choice-btn"
                  :class="{ 'pset-choice-btn--active': soundProfile === 'epic' }"
                  :disabled="!soundEnabled"
                  @click="handleSetProfile('epic')"
                >
                  <strong>Bright</strong>
                  <span>A fuller chime.</span>
                </button>
                <button
                  type="button"
                  class="pset-choice-btn"
                  :class="{ 'pset-choice-btn--active': soundProfile === 'zen' }"
                  :disabled="!soundEnabled"
                  @click="handleSetProfile('zen')"
                >
                  <strong>Quiet</strong>
                  <span>A softer chime.</span>
                </button>
                <button
                  type="button"
                  class="pset-choice-btn"
                  :class="{ 'pset-choice-btn--active': soundProfile === 'minimal' }"
                  :disabled="!soundEnabled"
                  @click="handleSetProfile('minimal')"
                >
                  <strong>Short</strong>
                  <span>A brief click.</span>
                </button>
              </div>
            </div>

            <div class="pset-panel">
              <span class="pset-label">Preview sounds</span>
              <div class="pset-actions-start">
                <button
                  id="proto-audition-anchor-btn"
                  type="button"
                  class="pset-btn pset-btn--secondary"
                  :disabled="!soundEnabled"
                  @click="auditionCue('anchor')"
                >
                  <Play :size="15" aria-hidden="true" />
                  <span>Check-in chime</span>
                </button>
                <button
                  id="proto-audition-gong-btn"
                  type="button"
                  class="pset-btn pset-btn--secondary"
                  :disabled="!soundEnabled"
                  @click="auditionCue('highfive')"
                >
                  <Play :size="15" aria-hidden="true" />
                  <span>Milestone chime</span>
                </button>
                <button
                  id="proto-audition-emote-btn"
                  type="button"
                  class="pset-btn pset-btn--secondary"
                  :disabled="!soundEnabled"
                  @click="auditionCue('emote')"
                >
                  <Play :size="15" aria-hidden="true" />
                  <span>Reminder pulse</span>
                </button>
              </div>
            </div>
          </section>

          <!-- ── APPEARANCE ── -->
          <section v-else-if="activeSection === 'appearance'" class="pset-pane" aria-labelledby="pset-appearance-title">
            <div class="pset-panel">
              <div class="pset-panel__head">
                <div>
                  <h4 id="pset-appearance-title" class="pset-h4">Theme</h4>
                  <p class="pset-muted">Applies right away across every screen on this device and syncs to your account.</p>
                </div>
                <button
                  type="button"
                  class="pset-btn pset-btn--secondary"
                  :disabled="isAppearanceDefault || appearanceSaving"
                  @click="resetAppearance"
                >
                  <RotateCcw :size="15" aria-hidden="true" />
                  <span>Reset to default</span>
                </button>
              </div>
              <div class="pset-appearance-themes" role="group" aria-label="Theme mode">
                <button
                  v-for="opt in appearanceThemeOptions"
                  :key="opt.value"
                  type="button"
                  class="pset-choice-btn pset-appearance-card"
                  :class="{ 'is-selected': currentAppearance.themeMode === opt.value }"
                  :aria-pressed="currentAppearance.themeMode === opt.value"
                  @click="setAppearanceField({ themeMode: opt.value })"
                >
                  <span
                    class="pset-appearance-swatch"
                    :class="opt.swatchClass"
                    aria-hidden="true"
                  >
                    <span class="pset-appearance-swatch__card"></span>
                    <span class="pset-appearance-swatch__pill"></span>
                  </span>
                  <span class="pset-appearance-card__copy">
                    <strong>{{ opt.label }}</strong>
                    <small>{{ opt.detail }}</small>
                  </span>
                </button>
              </div>
            </div>

            <div class="pset-panel">
              <div class="pset-toggle-row">
                <div>
                  <h4 class="pset-h4">High contrast</h4>
                  <p class="pset-muted">Boosts text contrast to 7:1+, adds solid 2px borders and 3px focus rings, and flattens soft tints.</p>
                </div>
                <button
                  id="pset-high-contrast-switch"
                  type="button"
                  role="switch"
                  class="pset-switch"
                  :class="{ 'is-on': currentAppearance.highContrast }"
                  :aria-checked="currentAppearance.highContrast"
                  aria-label="High contrast"
                  @click="setAppearanceField({ highContrast: !currentAppearance.highContrast })"
                >
                  <span class="pset-switch__thumb" aria-hidden="true"></span>
                </button>
              </div>
            </div>

            <div class="pset-panel">
              <div class="pset-panel__head">
                <div>
                  <h4 class="pset-h4">Text size</h4>
                  <p class="pset-muted">Scales labels, habits, and controls using your selected root size.</p>
                </div>
              </div>
              <div class="pset-choice-grid pset-choice-grid--3" role="group" aria-label="Text size">
                <button
                  v-for="opt in appearanceTextSizeOptions"
                  :key="opt.value"
                  type="button"
                  class="pset-choice-btn pset-appearance-size"
                  :class="{ 'is-selected': currentAppearance.textSize === opt.value }"
                  :aria-pressed="currentAppearance.textSize === opt.value"
                  @click="setAppearanceField({ textSize: opt.value })"
                >
                  <strong>{{ opt.label }}</strong>
                  <small class="mono-num">{{ opt.detail }}</small>
                </button>
              </div>
            </div>

            <div class="pset-panel">
              <div class="pset-panel__head">
                <div>
                  <h4 class="pset-h4">Week starts on</h4>
                  <p class="pset-muted">Updates calendar grids, Review, and weekly goal boundaries immediately. Saved check-ins stay untouched.</p>
                </div>
              </div>
              <div class="pset-choice-grid pset-choice-grid--2" role="group" aria-label="Week starts on">
                <button
                  v-for="opt in appearanceWeekStartOptions"
                  :key="opt.value"
                  type="button"
                  class="pset-choice-btn pset-appearance-size"
                  :class="{ 'is-selected': currentAppearance.weekStart === opt.value }"
                  :aria-pressed="currentAppearance.weekStart === opt.value"
                  @click="setAppearanceField({ weekStart: opt.value })"
                >
                  <strong>{{ opt.label }}</strong>
                  <small>{{ opt.detail }}</small>
                </button>
              </div>
            </div>

            <div class="pset-panel pset-appearance-preview" aria-label="Appearance preview">
              <div class="pset-appearance-preview__row">
                <div>
                  <p class="pset-appearance-preview__title">Keep one small habit today</p>
                  <p class="pset-muted">Previewing {{ currentAppearance.themeMode }} theme{{ currentAppearance.highContrast ? ', high contrast' : '' }}, {{ currentAppearance.textSize === 'xl' ? '125%' : currentAppearance.textSize === 'lg' ? '112.5%' : '100%' }} text.</p>
                </div>
                <span class="pset-appearance-preview__chip">Mark kept</span>
              </div>
              <p v-if="appearanceError" class="pset-inline-error" role="status">{{ appearanceError }}</p>
              <p v-else-if="appearanceSaving" class="pset-muted" role="status">Syncing to your account…</p>
            </div>
          </section>

          <!-- ── DAILY GOALS (SCORING) ── -->
          <section v-else-if="activeSection === 'scoring'" class="pset-pane" aria-labelledby="pset-goals-title">
            <div class="pset-note-banner">
              <Sparkles :size="16" class="pset-icon-accent" aria-hidden="true" />
              <p>
                Scheduled points today: <strong class="mono-num">{{ todayPossibleDailyPoints }} pts</strong>. Milestones can scale automatically or use fixed point thresholds.
              </p>
            </div>

            <div class="pset-choice-grid pset-choice-grid--2">
              <button
                type="button"
                class="pset-choice-btn"
                :class="{ 'pset-choice-btn--active': scoringMode === 'percent' }"
                :aria-pressed="scoringMode === 'percent'"
                @click="scoringMode = 'percent'"
              >
                <strong>Scale by percentage</strong>
                <span>Adjusts automatically as your list changes.</span>
              </button>
              <button
                type="button"
                class="pset-choice-btn"
                :class="{ 'pset-choice-btn--active': scoringMode === 'fixed' }"
                :aria-pressed="scoringMode === 'fixed'"
                @click="scoringMode = 'fixed'"
              >
                <strong>Fixed points</strong>
                <span>Use exact daily point numbers.</span>
              </button>
            </div>

            <div v-if="scoringMode === 'percent'" class="pset-stack">
              <div class="pset-panel pset-panel--tier pset-tone--tier-light">
                <div class="pset-panel__head">
                  <label for="pset-goal-floor" class="pset-label">Baseline target</label>
                  <span class="pset-tier-badge mono-num">{{ floorPct }}% ({{ previewPoints.floor }} pts)</span>
                </div>
                <input id="pset-goal-floor" v-model.number="floorPct" type="range" min="10" max="40" step="5" class="pset-slider pset-slider--tier" />
                <p class="pset-muted">A lighter minimum to protect your rhythm on busy days.</p>
              </div>

              <div class="pset-panel pset-panel--tier pset-tone--tier-solid">
                <div class="pset-panel__head">
                  <label for="pset-goal-half" class="pset-label">Steady day target</label>
                  <span class="pset-tier-badge mono-num">{{ halfPct }}% ({{ previewPoints.half }} pts)</span>
                </div>
                <input id="pset-goal-half" v-model.number="halfPct" type="range" min="35" max="75" step="5" class="pset-slider pset-slider--tier" />
                <p class="pset-muted">A solid midpoint for ordinary weekdays.</p>
              </div>

              <div class="pset-panel pset-panel--tier pset-tone--tier-full">
                <div class="pset-panel__head">
                  <label for="pset-goal-full" class="pset-label">Full day target</label>
                  <span class="pset-tier-badge mono-num">{{ fullPct }}% ({{ previewPoints.full }} pts)</span>
                </div>
                <input id="pset-goal-full" v-model.number="fullPct" type="range" min="80" max="120" step="5" class="pset-slider pset-slider--tier" />
                <p class="pset-muted">Your complete planned score for the day.</p>
              </div>
            </div>

            <div v-else class="pset-grid-3">
              <label class="pset-field">
                <span>Baseline (pts)</span>
                <input v-model.number="fixedFloor" type="number" min="1" max="100" class="pset-input mono-num" />
              </label>
              <label class="pset-field">
                <span>Steady day (pts)</span>
                <input v-model.number="fixedHalf" type="number" min="1" max="100" class="pset-input mono-num" />
              </label>
              <label class="pset-field">
                <span>Full day (pts)</span>
                <input v-model.number="fixedFull" type="number" min="1" max="100" class="pset-input mono-num" />
              </label>
            </div>

            <div class="pset-preview">
              <div class="pset-preview__head">
                <h4 id="pset-goals-title" class="pset-h4">Preview on today’s list</h4>
                <button type="button" class="pset-btn pset-btn--ghost" @click="resetTiersToDefault">
                  <RotateCcw :size="15" aria-hidden="true" />
                  <span>Reset defaults</span>
                </button>
              </div>
              <dl class="pset-preview__grid">
                <div class="pset-preview__stat pset-tone--tier-light">
                  <dt>Baseline</dt>
                  <dd class="mono-num">{{ previewPoints.floor }} pts</dd>
                </div>
                <div class="pset-preview__stat pset-tone--tier-solid">
                  <dt>Steady day</dt>
                  <dd class="mono-num">{{ previewPoints.half }} pts</dd>
                </div>
                <div class="pset-preview__stat pset-tone--tier-full">
                  <dt>Full day</dt>
                  <dd class="mono-num">{{ previewPoints.full }} pts</dd>
                </div>
              </dl>
            </div>
          </section>

          <!-- ── SCHEDULE & DAYLIGHT ── -->
          <section v-else-if="activeSection === 'schedule'" class="pset-pane" aria-labelledby="pset-schedule-title">
            <div class="pset-panel">
              <div class="pset-panel__head">
                <div>
                  <h4 class="pset-h4">Quiet week / Bare minimum</h4>
                  <p class="pset-muted">Pause non-core habits for 7 days and protect 1–3 essentials. Past check-ins and points stay untouched.</p>
                </div>
                <span class="pset-status-pill" :class="{ 'pset-status-pill--active': activeQuietWeek }">
                  {{ activeQuietWeek ? `Until ${props.quietWeek.endOn}` : 'Off' }}
                </span>
              </div>

              <template v-if="activeQuietWeek">
                <div class="pset-actions-start">
                  <button
                    type="button"
                    class="pset-btn pset-btn--secondary"
                    :disabled="quietWeekSaving"
                    @click="emit('restore-quiet-week')"
                  >
                    <RotateCcw :size="15" aria-hidden="true" />
                    <span>{{ quietWeekSaving ? 'Restoring…' : 'End quiet week early' }}</span>
                  </button>
                </div>
              </template>
              <template v-else-if="quietActiveHabits.length">
                <div class="pset-chip-row">
                  <button
                    v-for="habit in quietActiveHabits"
                    :key="`sqw-${habit.id}`"
                    type="button"
                    class="pset-chip"
                    :class="{ 'pset-chip--active': quietCoreIds.includes(String(habit.id)) }"
                    :aria-pressed="quietCoreIds.includes(String(habit.id))"
                    :disabled="quietWeekSaving || (!quietCoreIds.includes(String(habit.id)) && quietCoreIds.length >= 3)"
                    @click="toggleSettingsQuietCore(habit.id)"
                  >
                    {{ habit.name }}
                  </button>
                </div>
                <label class="pset-check-row">
                  <input v-model="quietIncludeToday" type="checkbox" :disabled="quietWeekSaving" />
                  <span>Include today (off by default)</span>
                </label>
                <div class="pset-actions-start">
                  <button
                    type="button"
                    class="pset-btn pset-btn--secondary"
                    :disabled="quietWeekSaving"
                    @click="startSettingsQuietWeek"
                  >
                    {{ quietWeekSaving ? 'Applying…' : 'Start quiet week (7 days)' }}
                  </button>
                </div>
              </template>
            </div>

            <div class="pset-panel">
              <div class="pset-panel__head">
                <div>
                  <h4 id="pset-schedule-title" class="pset-h4">Time blocks</h4>
                  <p class="pset-muted">Customize the group labels and hours used on Today and Habits.</p>
                </div>
                <button type="button" class="pset-btn pset-btn--ghost" @click="resetSlotsToDefault">
                  <RotateCcw :size="15" aria-hidden="true" />
                  <span>Reset defaults</span>
                </button>
              </div>

              <div class="pset-slots">
                <div v-for="(slot, key) in localSlots" :key="key" class="pset-slot-row">
                  <label class="pset-field">
                    <span>Block name</span>
                    <input v-model="slot.label" type="text" class="pset-input" placeholder="e.g. Morning" />
                  </label>
                  <label class="pset-field">
                    <span>Time window</span>
                    <input v-model="slot.time" type="text" class="pset-input mono-num" placeholder="e.g. 05:00 to 08:30" />
                  </label>
                  <button
                    v-if="!['morning', 'work', 'evening'].includes(key)"
                    type="button"
                    class="pset-btn pset-btn--danger pset-btn--icon"
                    aria-label="Remove time block"
                    @click="removeCustomSlot(key)"
                  >
                    <Trash2 :size="16" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div class="pset-actions-start">
                <button type="button" class="pset-btn pset-btn--secondary" @click="addCustomSlot">
                  <Plus :size="16" aria-hidden="true" />
                  <span>Add time block</span>
                </button>
              </div>
            </div>

            <div class="pset-panel">
              <div class="pset-panel__head">
                <div>
                  <h4 class="pset-h4">Daylight schedule</h4>
                  <p class="pset-muted">Match atmosphere to local sunrise and sunset on this device, or use fixed hours.</p>
                </div>
                <span class="pset-status-pill" :class="{ 'pset-status-pill--active': solarCalculationMode === 'astronomical' }">
                  {{ solarCalculationMode === 'astronomical' ? 'Sunlight active' : 'Fixed clock' }}
                </span>
              </div>

              <div class="pset-choice-grid pset-choice-grid--2">
                <button
                  id="proto-solar-mode-astronomical"
                  type="button"
                  class="pset-choice-btn"
                  :class="{ 'pset-choice-btn--active': solarCalculationMode === 'astronomical' }"
                  @click="handleToggleSolarMode('astronomical')"
                >
                  <strong>Sunlight hours</strong>
                  <span>Calculated offline from coordinates.</span>
                </button>
                <button
                  id="proto-solar-mode-fixed"
                  type="button"
                  class="pset-choice-btn"
                  :class="{ 'pset-choice-btn--active': solarCalculationMode === 'fixed' }"
                  @click="handleToggleSolarMode('fixed')"
                >
                  <strong>Fixed clock</strong>
                  <span>Static day boundaries (05:00, 09:00, 17:00, 21:00).</span>
                </button>
              </div>

              <div class="pset-solar-readout">
                <div class="pset-solar-readout__head">
                  <strong>{{ userCoordinates.city || 'Saved coordinates' }}</strong>
                  <span class="pset-muted mono-num">
                    ({{ (userCoordinates.lat || 0).toFixed(4) }}, {{ (userCoordinates.lon || 0).toFixed(4) }})
                  </span>
                </div>
                <dl class="pset-solar-times">
                  <div><dt>Dawn</dt><dd class="mono-num">{{ computedSolarSchedule.dawn || '05:30' }}</dd></div>
                  <div><dt>Sunrise</dt><dd class="mono-num">{{ computedSolarSchedule.sunrise || '06:00' }}</dd></div>
                  <div><dt>Midday</dt><dd class="mono-num">{{ computedSolarSchedule.solarNoon || '12:00' }}</dd></div>
                  <div><dt>Sunset</dt><dd class="mono-num">{{ computedSolarSchedule.sunset || '18:00' }}</dd></div>
                  <div><dt>Dusk</dt><dd class="mono-num">{{ computedSolarSchedule.dusk || '18:30' }}</dd></div>
                </dl>
              </div>

              <div class="pset-chips">
                <button
                  v-for="preset in SOLAR_CITY_PRESETS"
                  :key="preset.city"
                  type="button"
                  class="pset-chip"
                  :class="{ 'pset-chip--active': userCoordinates.city === preset.city }"
                  @click="handleApplyCityPreset(preset)"
                >
                  {{ preset.label }}
                </button>
              </div>

              <div class="pset-coords-grid">
                <label class="pset-field">
                  <span>Latitude</span>
                  <input v-model.number="localLat" type="number" step="0.0001" min="-90" max="90" class="pset-input mono-num" />
                </label>
                <label class="pset-field">
                  <span>Longitude</span>
                  <input v-model.number="localLon" type="number" step="0.0001" min="-180" max="180" class="pset-input mono-num" />
                </label>
                <div class="pset-coords-actions">
                  <button type="button" class="pset-btn pset-btn--secondary" @click="handleSaveCustomCoords">
                    <MapPin :size="15" aria-hidden="true" />
                    <span>Apply</span>
                  </button>
                  <button type="button" class="pset-btn pset-btn--secondary" :disabled="isGpsLocating" @click="handleDetectGps">
                    <Navigation :size="15" aria-hidden="true" />
                    <span>{{ isGpsLocating ? 'Locating…' : 'Use GPS' }}</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          <!-- ── STARTER ROUTINES ── -->
          <section v-else-if="activeSection === 'presets'" class="pset-pane" aria-labelledby="pset-routines-title">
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
          <section v-else-if="activeSection === 'taxonomy'" class="pset-pane" aria-labelledby="pset-tax-title">
            <template v-if="!isCategoryFormOpen">
              <div class="pset-panel__head">
                <div class="pset-seg-tabs" role="group" aria-label="Category view">
                  <button
                    id="proto-subtab-categories"
                    type="button"
                    class="pset-seg-btn"
                    :class="{ 'pset-seg-btn--active': taxonomySubTab === 'categories' }"
                    :aria-pressed="taxonomySubTab === 'categories'"
                    @click="taxonomySubTab = 'categories'"
                  >
                    Categories ({{ taxonomyCategories.length }})
                  </button>
                  <button
                    id="proto-subtab-order"
                    type="button"
                    class="pset-seg-btn"
                    :class="{ 'pset-seg-btn--active': taxonomySubTab === 'order' }"
                    :aria-pressed="taxonomySubTab === 'order'"
                    @click="taxonomySubTab = 'order'"
                  >
                    Habit order ({{ localHabitList.length }})
                  </button>
                </div>

                <div v-if="taxonomySubTab === 'categories'" class="pset-actions-start">
                  <button id="proto-reset-categories-btn" type="button" class="pset-btn pset-btn--ghost" @click="handleResetCategories">
                    <RotateCcw :size="15" aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                  <button id="proto-add-category-btn" type="button" class="pset-btn pset-btn--primary" @click="openNewCategoryForm">
                    <Plus :size="15" aria-hidden="true" />
                    <span>New category</span>
                  </button>
                </div>
              </div>

              <div v-if="taxonomySubTab === 'categories'" class="pset-list-wrap">
                <h4 id="pset-tax-title" class="sr-only">Habit categories</h4>
                <ul class="pset-cat-list">
                  <li
                    v-for="cat in taxonomyCategories"
                    :id="`proto-category-card-${cat.id}`"
                    :key="cat.id"
                    class="pset-cat-row"
                  >
                    <div class="pset-cat-row__left">
                      <span class="pset-cat-icon" :style="{ backgroundColor: cat.accentColor + '22', color: cat.accentColor }">
                        <component :is="resolveCategoryIconComponent(cat.icon)" :size="16" aria-hidden="true" />
                      </span>
                      <div>
                        <strong class="pset-cat-row__name">{{ cat.label }}</strong>
                        <p class="pset-muted mono-num">+{{ cat.defaultPoints }} pts default</p>
                      </div>
                    </div>
                    <div class="pset-cat-row__actions">
                      <button
                        :id="`proto-edit-cat-${cat.id}`"
                        type="button"
                        class="pset-btn pset-btn--secondary pset-btn--icon"
                        aria-label="Edit category"
                        @click="openEditCategoryForm(cat)"
                      >
                        <Edit2 :size="15" aria-hidden="true" />
                      </button>
                      <button
                        v-if="cat.isCustom"
                        :id="`proto-delete-cat-${cat.id}`"
                        type="button"
                        class="pset-btn pset-btn--danger pset-btn--icon"
                        aria-label="Delete custom category"
                        @click="handleDeleteCategory(cat.id)"
                      >
                        <Trash2 :size="15" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                </ul>
              </div>

              <div v-else class="pset-list-wrap">
                <h4 id="pset-tax-title" class="pset-h4">Checklist order</h4>
                <p v-if="localHabitList.length === 0" class="pset-muted">No active habits loaded yet.</p>
                <ul v-else class="pset-order-list">
                  <li
                    v-for="(habit, idx) in localHabitList"
                    :id="`proto-habit-row-${habit.id}`"
                    :key="habit.id"
                    class="pset-order-row"
                    :style="{
                      '--ps-order-cat': getOrderHabitAppearance(habit.category).accentVar,
                      '--ps-order-cat-ink': getOrderHabitAppearance(habit.category).inkVar,
                    }"
                  >
                    <div class="pset-order-row__left">
                      <span class="pset-order-index mono-num">{{ idx + 1 }}</span>
                      <div class="pset-order-row__meta">
                        <strong>{{ habit.name }}</strong>
                        <span class="pset-muted mono-num">+{{ habit.points }} pts, {{ habit.timeSlot || 'anytime' }}</span>
                      </div>
                    </div>
                    <div class="pset-order-row__controls">
                      <select
                        :id="`proto-habit-cat-select-${habit.id}`"
                        class="pset-select"
                        :value="habit.category || 'ops'"
                        :aria-label="`Category for ${habit.name}`"
                        @change="handleHabitCategoryChange(habit.id, $event.target.value)"
                      >
                        <option v-for="c in taxonomyCategories" :key="c.id" :value="c.id">{{ c.label }}</option>
                      </select>
                      <button
                        :id="`proto-move-up-${habit.id}`"
                        type="button"
                        class="pset-btn pset-btn--secondary pset-btn--icon"
                        :disabled="idx === 0"
                        aria-label="Move habit up"
                        @click="handleMoveHabitUp(habit.id)"
                      >
                        <ArrowUp :size="15" aria-hidden="true" />
                      </button>
                      <button
                        :id="`proto-move-down-${habit.id}`"
                        type="button"
                        class="pset-btn pset-btn--secondary pset-btn--icon"
                        :disabled="idx === localHabitList.length - 1"
                        aria-label="Move habit down"
                        @click="handleMoveHabitDown(habit.id)"
                      >
                        <ArrowDown :size="15" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                </ul>
              </div>
            </template>

            <!-- Inline Category Editor -->
            <div v-else id="proto-category-modal" class="pset-subview">
              <div class="pset-subview__bar">
                <button type="button" class="pset-btn pset-btn--ghost" @click="isCategoryFormOpen = false">
                  <ArrowLeft :size="16" aria-hidden="true" />
                  <span>Back to categories</span>
                </button>
                <h4 class="pset-h4">{{ isEditingCategory ? 'Edit category' : 'New category' }}</h4>
              </div>

              <label class="pset-field" for="proto-category-name-input">
                <span>Category name</span>
                <input id="proto-category-name-input" v-model="editingCategory.label" type="text" class="pset-input" placeholder="e.g. Mobility and rest" />
              </label>

              <div class="pset-field">
                <span>Color accent</span>
                <div class="pset-swatches">
                  <button
                    v-for="color in COLOR_PALETTE_PRESETS"
                    :key="color"
                    type="button"
                    class="pset-swatch-btn"
                    :class="{ 'pset-swatch-btn--active': editingCategory.accentColor === color }"
                    :aria-label="'Select color ' + color"
                    @click="editingCategory.accentColor = color"
                  >
                    <span class="pset-swatch-dot" :style="{ backgroundColor: color }">
                      <Check v-if="editingCategory.accentColor === color" :size="14" aria-hidden="true" />
                    </span>
                  </button>
                </div>
              </div>

              <div class="pset-field">
                <span>Icon</span>
                <div class="pset-icon-grid">
                  <button
                    v-for="iconName in CATEGORY_ICON_OPTIONS"
                    :key="iconName"
                    type="button"
                    class="pset-icon-choice"
                    :class="{ 'pset-icon-choice--active': editingCategory.icon === iconName }"
                    @click="editingCategory.icon = iconName"
                  >
                    <component :is="resolveCategoryIconComponent(iconName)" :size="16" aria-hidden="true" />
                    <span>{{ iconName }}</span>
                  </button>
                </div>
              </div>

              <div class="pset-field">
                <span>Default points</span>
                <div class="pset-actions-start">
                  <button
                    v-for="pts in [1, 2, 3, 5]"
                    :key="'pts-' + pts"
                    type="button"
                    class="pset-btn"
                    :class="editingCategory.defaultPoints === pts ? 'pset-btn--primary' : 'pset-btn--secondary'"
                    @click="editingCategory.defaultPoints = pts"
                  >
                    +{{ pts }} {{ pts === 1 ? 'pt' : 'pts' }}
                  </button>
                </div>
              </div>

              <div class="pset-subview__foot">
                <button type="button" class="pset-btn pset-btn--secondary" @click="isCategoryFormOpen = false">Cancel</button>
                <button id="proto-save-category-btn" type="button" class="pset-btn pset-btn--primary" @click="handleSaveCategory">
                  <Check :size="15" aria-hidden="true" />
                  <span>Save category</span>
                </button>
              </div>
            </div>
          </section>

          <!-- ── ACCOUNT ── -->
          <section v-else-if="activeSection === 'security'" id="proto-account-management-card" class="pset-pane" aria-labelledby="pset-account-title">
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
                          <template v-if="pk.last_used_at"> · Last used {{ formatSecurityTimestamp(pk.last_used_at) }}</template>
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
                      {{ sess.client_type === 'android' ? 'Android app' : 'Web browser' }} · Active {{ formatSecurityTimestamp(sess.last_used_at || sess.session_started_at) }}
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
        </div>
      </div>

      <footer class="pset-footer">
        <template v-if="sectionHasBufferedSave">
          <p class="pset-footer__status" :class="{ 'pset-footer__status--dirty': hasBufferedChanges }">
            {{ hasBufferedChanges ? 'Unsaved changes' : 'Changes apply when saved' }}
          </p>
          <div class="pset-footer__actions">
            <button type="button" class="pset-btn pset-btn--secondary" @click="emit('close')">
              Cancel
            </button>
            <button
              type="button"
              class="pset-btn pset-btn--primary"
              @click="handleSaveAll"
            >
              <Save :size="16" aria-hidden="true" />
              <span>Save changes</span>
            </button>
          </div>
        </template>
        <template v-else>
          <p class="pset-footer__status">Changes in this section apply right away</p>
          <div class="pset-footer__actions">
            <button type="button" class="pset-btn pset-btn--primary" @click="emit('close')">
              Done
            </button>
          </div>
        </template>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.pset-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: grid;
  place-items: center;
  padding: 16px;
  background: color-mix(in srgb, var(--text-primary) 42%, transparent);
  backdrop-filter: blur(4px);
}

.pset-dialog {
  --ps-surface: var(--page-bg);
  --ps-card: color-mix(in srgb, var(--surface-card) 94%, var(--page-bg));
  --ps-ink: var(--text-primary);
  --ps-muted: var(--text-secondary);
  --ps-line: var(--surface-border);
  --ps-line-strong: color-mix(in srgb, var(--text-primary) 26%, var(--surface-border));
  --ps-focus: var(--semantic-success);
  --ps-accent: var(--accent);
  --ps-accent-hover: color-mix(in srgb, var(--accent) 82%, var(--surface-card));
  --ps-accent-border: color-mix(in srgb, var(--text-primary) 24%, var(--accent));
  --ps-hover: color-mix(in srgb, var(--accent) 16%, var(--ps-card));
  --ps-active: color-mix(in srgb, var(--accent) 28%, var(--ps-card));
  --ps-warn-bg: var(--brand-amber-subtle);
  --ps-warn-border: color-mix(in srgb, var(--text-primary) 16%, var(--brand-amber));
  --ps-danger: var(--danger);
  --ps-danger-bg: var(--danger-light);
  --ps-danger-border: color-mix(in srgb, var(--danger) 32%, var(--surface-border));
  --ps-font-display: var(--font-display);
  --ps-font-base: var(--font-base);
  --ps-radius: 20px;
  --ps-radius-md: 12px;
  display: flex;
  flex-direction: column;
  width: min(100%, 840px);
  max-height: min(90vh, 720px);
  overflow: hidden;
  border: 1px solid var(--ps-line);
  border-radius: var(--ps-radius);
  background: var(--ps-card);
  color: var(--ps-ink);
  font-family: var(--ps-font-base);
}

.pset-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 20px 24px 16px;
  border-bottom: 1px solid var(--ps-line);
  background: var(--ps-card);
}

.pset-header__title-wrap {
  min-width: 0;
}

.pset-header__heading-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.pset-header__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--ps-tone, var(--ps-focus)) 16%, var(--ps-surface));
  border: 1px solid color-mix(in srgb, var(--ps-tone, var(--ps-focus)) 32%, var(--ps-line));
  color: var(--ps-tone-ink, var(--ps-ink));
  flex-shrink: 0;
}

.pset-tone--morning {
  --ps-tone: var(--phase-morning);
  --ps-tone-ink: var(--phase-morning-ink);
}

.pset-tone--midday,
.pset-tone--work {
  --ps-tone: var(--cat-work);
  --ps-tone-ink: var(--cat-work-ink);
}

.pset-tone--evening,
.pset-tone--rest {
  --ps-tone: var(--cat-rest);
  --ps-tone-ink: var(--cat-rest-ink);
}

.pset-tone--reward {
  --ps-tone: var(--reward-warm);
  --ps-tone-ink: var(--reward-warm-ink);
}

.pset-tone--fitness {
  --ps-tone: var(--cat-fitness);
  --ps-tone-ink: var(--cat-fitness-ink);
}

.pset-tone--family {
  --ps-tone: var(--cat-family);
  --ps-tone-ink: var(--cat-family-ink);
}

.pset-tone--ops {
  --ps-tone: var(--cat-ops);
  --ps-tone-ink: var(--cat-ops-ink);
}

.pset-tone--tier-light {
  --ps-tone: var(--tier-light);
  --ps-tone-ink: var(--tier-light-ink);
}

.pset-tone--tier-solid {
  --ps-tone: var(--tier-solid);
  --ps-tone-ink: var(--tier-solid-ink);
}

.pset-tone--tier-full {
  --ps-tone: var(--tier-full);
  --ps-tone-ink: var(--tier-full-ink);
}

.pset-title {
  margin: 0;
  font-family: var(--ps-font-display);
  font-size: 1.4rem;
  font-weight: 750;
  line-height: 1.15;
  letter-spacing: -0.02em;
  text-wrap: balance;
}

.pset-subtitle {
  margin: 4px 0 0;
  font-size: 0.9rem;
  color: var(--ps-muted);
  line-height: 1.45;
}

.pset-header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.pset-help-link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--ps-line);
  border-radius: 999px;
  background: var(--ps-surface);
  color: var(--ps-ink);
  font-size: 0.85rem;
  font-weight: 650;
  text-decoration: none;
}

.pset-help-link:hover {
  background: var(--ps-hover);
  border-color: var(--ps-line-strong);
}

.pset-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 44px;
  height: 44px;
  border: 1px solid var(--ps-line);
  border-radius: 999px;
  background: var(--ps-surface);
  color: var(--ps-ink);
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
}

.pset-close:hover {
  background: var(--ps-hover);
  border-color: var(--ps-line-strong);
}

.pset-close:active {
  background: var(--ps-active);
  transform: translateY(1px);
}

.pset-layout {
  display: grid;
  grid-template-columns: 224px minmax(0, 1fr);
  flex: 1 1 auto;
  min-height: 0;
}

.pset-sidebar {
  display: grid;
  align-content: start;
  gap: 20px;
  padding: 16px 12px;
  border-right: 1px solid var(--ps-line);
  background: var(--ps-surface);
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--ps-line-strong) transparent;
}

.pset-nav-group {
  display: grid;
  gap: 4px;
}

.pset-nav-group__label {
  padding: 0 12px;
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--ps-muted);
}

.pset-nav-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 4px;
}

.pset-nav-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid transparent;
  border-radius: var(--ps-radius-md);
  background: transparent;
  color: var(--ps-muted);
  font-family: var(--ps-font-base);
  font-size: 0.9rem;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease, transform 0.1s ease;
}

.pset-nav-btn__icon-wrap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--ps-tone, var(--ps-focus)) 15%, var(--ps-card));
  color: var(--ps-tone-ink, var(--ps-ink));
  flex-shrink: 0;
}

.pset-nav-btn__icon {
  flex-shrink: 0;
}

.pset-nav-btn--active .pset-nav-btn__icon-wrap {
  background: color-mix(in srgb, var(--ps-surface) 84%, transparent);
  color: var(--ps-ink);
}

.pset-nav-btn:hover:not(.pset-nav-btn--active) {
  background: var(--ps-hover);
  color: var(--ps-ink);
}

.pset-nav-btn:active {
  transform: translateY(1px);
}

.pset-nav-btn--active {
  background: var(--ps-accent);
  border-color: var(--ps-accent-border);
  color: var(--ps-ink);
  font-weight: 650;
}

.pset-mobile-nav {
  display: none;
}

.pset-body {
  padding: 20px 24px;
  overflow-y: auto;
  min-height: 0;
  scrollbar-width: thin;
  scrollbar-color: var(--ps-line-strong) transparent;
}

.pset-pane,
.pset-stack,
.pset-subview {
  display: grid;
  gap: 16px;
}

.pset-panel {
  display: grid;
  gap: 12px;
}

.pset-panel + .pset-panel {
  padding-top: 16px;
  border-top: 1px solid var(--ps-line);
}

.pset-panel--danger {
  padding: 16px;
  border: 1px solid var(--ps-danger-border);
  border-radius: var(--ps-radius-md);
  background: var(--ps-danger-bg);
}

.pset-panel__head,
.pset-preview__head,
.pset-subview__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
}

.pset-subview__bar {
  justify-content: flex-start;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--ps-line);
}

.pset-panel__title-inline {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.pset-h4 {
  margin: 0;
  font-family: var(--ps-font-display);
  font-size: 1.08rem;
  font-weight: 700;
  line-height: 1.2;
  text-wrap: balance;
}

.pset-muted {
  margin: 4px 0 0;
  font-size: 0.875rem;
  color: var(--ps-muted);
  line-height: 1.45;
}

.pset-label {
  font-size: 0.9rem;
  font-weight: 650;
  color: var(--ps-ink);
}

.pset-value {
  font-size: 0.9rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.pset-icon-accent {
  color: var(--ps-focus);
  flex-shrink: 0;
}

.pset-status-pill {
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid var(--ps-line);
  background: var(--ps-surface);
  color: var(--ps-muted);
  font-size: 0.8125rem;
  font-weight: 650;
}

.pset-status-pill--active {
  background: var(--ps-accent);
  border-color: var(--ps-accent-border);
  color: var(--ps-ink);
}

.pset-reminder-badges {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.pset-reminder-facts {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 12px 16px;
  border: 1px solid var(--ps-line);
  border-radius: var(--ps-radius-md);
  background: var(--ps-surface);
}

.pset-reminder-fact {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
}

.pset-reminder-fact + .pset-reminder-fact {
  padding-top: 12px;
  border-top: 1px solid var(--ps-line);
}

.pset-reminder-fact dt {
  font-size: 0.85rem;
  color: var(--ps-muted);
}

.pset-reminder-fact dd {
  margin: 0;
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--ps-ink);
  overflow-wrap: anywhere;
}

.pset-reminder-fact__inline {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}

.pset-btn--compact {
  padding: 8px 12px;
  font-size: 0.8125rem;
}

.pset-reminder-config {
  display: grid;
  gap: 16px;
}

.pset-reminder-block {
  display: grid;
  gap: 10px;
  padding-top: 14px;
  border-top: 1px solid var(--ps-line);
}

.pset-reminder-block:first-child {
  padding-top: 0;
  border-top: 0;
}

.pset-reminder-block__label {
  display: block;
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--ps-ink);
}

.pset-reminder-block__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px 16px;
}

.pset-note-banner {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 12px 16px;
  border-radius: var(--ps-radius-md);
  background: color-mix(in srgb, var(--accent) 18%, var(--ps-surface));
  font-size: 0.9rem;
  line-height: 1.45;
}

.pset-note-banner p {
  margin: 0;
}

.pset-choice-grid {
  display: grid;
  gap: 8px;
}

.pset-choice-grid--2 {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.pset-choice-grid--3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.pset-choice-btn {
  display: grid;
  align-content: start;
  gap: 4px;
  min-height: 44px;
  padding: 12px;
  border: 1px solid var(--ps-line);
  border-radius: var(--ps-radius-md);
  background: var(--ps-surface);
  color: var(--ps-ink);
  font-family: var(--ps-font-base);
  font-size: 0.9rem;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
}

.pset-choice-btn span {
  font-size: 0.8125rem;
  color: var(--ps-muted);
  line-height: 1.4;
}

.pset-choice-btn:hover:not(:disabled) {
  background: var(--ps-hover);
  border-color: var(--ps-line-strong);
}

.pset-choice-btn:active:not(:disabled) {
  background: var(--ps-active);
  transform: translateY(1px);
}

.pset-choice-btn--active {
  background: var(--ps-accent);
  border-color: var(--ps-accent-border);
}

.pset-choice-btn--active span {
  color: var(--ps-ink);
}

.pset-choice-btn:disabled {
  background: var(--ps-surface);
  border-color: var(--ps-line);
  color: var(--ps-muted);
  cursor: not-allowed;
}

.pset-slider {
  width: 100%;
  min-height: 44px;
  accent-color: var(--ps-focus);
  cursor: pointer;
}

.pset-slider--tier {
  accent-color: var(--ps-tone, var(--ps-focus));
}

.pset-panel--tier {
  border-color: color-mix(in srgb, var(--ps-tone) 26%, var(--ps-line));
}

.pset-tier-badge {
  padding: 4px 12px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ps-tone) 16%, var(--ps-surface));
  border: 1px solid color-mix(in srgb, var(--ps-tone) 30%, var(--ps-line));
  color: var(--ps-tone-ink);
  font-size: 0.85rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.pset-slider:disabled {
  cursor: not-allowed;
}

.pset-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.pset-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.pset-field {
  display: grid;
  gap: 4px;
  min-width: 0;
  font-size: 0.85rem;
  font-weight: 600;
}

.pset-input,
.pset-select,
.pset-textarea {
  box-sizing: border-box;
  width: 100%;
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid var(--ps-line);
  border-radius: var(--ps-radius-md);
  background: var(--ps-surface);
  color: var(--ps-ink);
  font-family: var(--ps-font-base);
  font-size: 0.9375rem;
  transition: border-color 0.15s ease;
}

.pset-textarea {
  min-height: 96px;
  resize: vertical;
  scrollbar-width: thin;
  scrollbar-color: var(--ps-line-strong) transparent;
}

.pset-input:hover,
.pset-select:hover,
.pset-textarea:hover {
  border-color: var(--ps-line-strong);
}

.pset-input::placeholder,
.pset-textarea::placeholder {
  color: var(--ps-muted);
  opacity: 0.78;
}

.pset-preview {
  display: grid;
  gap: 12px;
  padding: 16px;
  border-radius: var(--ps-radius-md);
  background: var(--ps-surface);
}

.pset-preview__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin: 0;
}

.pset-preview__stat {
  display: grid;
  gap: 4px;
  padding: 12px;
  border-radius: var(--ps-radius-md);
  background: color-mix(in srgb, var(--ps-tone, var(--ps-accent)) 10%, var(--ps-card));
  border: 1px solid color-mix(in srgb, var(--ps-tone, var(--ps-line)) 26%, var(--ps-line));
}

.pset-preview__stat dt {
  font-size: 0.8125rem;
  font-weight: 650;
  color: var(--ps-tone-ink, var(--ps-muted));
}

.pset-preview__stat dd {
  margin: 0;
  font-size: 1.2rem;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
}

.pset-slots {
  display: grid;
  gap: 12px;
}

.pset-slot-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
  align-items: end;
  gap: 8px 12px;
}

.pset-solar-readout {
  display: grid;
  gap: 12px;
  padding: 12px 16px;
  border-radius: var(--ps-radius-md);
  background: var(--ps-surface);
}

.pset-solar-readout__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.pset-solar-times {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
  margin: 0;
}

.pset-solar-times div {
  display: grid;
  gap: 4px;
}

.pset-solar-times dt {
  font-size: 0.78rem;
  color: var(--ps-muted);
}

.pset-solar-times dd {
  margin: 0;
  font-size: 0.9rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.pset-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.pset-chip {
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid var(--ps-line);
  border-radius: 999px;
  background: var(--ps-surface);
  color: var(--ps-ink);
  font-family: var(--ps-font-base);
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
}

.pset-chip:hover {
  background: var(--ps-hover);
  border-color: var(--ps-line-strong);
}

.pset-chip:active {
  transform: translateY(1px);
}

.pset-chip--active {
  background: var(--ps-accent);
  border-color: var(--ps-accent-border);
}

.pset-coords-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
  align-items: end;
  gap: 12px;
}

.pset-coords-actions,
.pset-actions-start,
.pset-inline-copy {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.pset-inline-copy .pset-input {
  flex: 1 1 200px;
}

.pset-routine-list,
.pset-cat-list,
.pset-order-list,
.pset-mini-list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.pset-routine-row,
.pset-cat-row,
.pset-order-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 0;
}

.pset-routine-row + .pset-routine-row,
.pset-cat-row + .pset-cat-row,
.pset-order-row + .pset-order-row {
  border-top: 1px solid var(--ps-line);
}

.pset-routine-row--active {
  padding: 12px;
  border-radius: var(--ps-radius-md);
  background: color-mix(in srgb, var(--accent) 18%, var(--ps-surface));
}

.pset-routine-row__info,
.pset-order-row__meta {
  display: grid;
  gap: 4px;
  min-width: 0;
  flex: 1 1 240px;
}

.pset-routine-row__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.pset-routine-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--ps-tone, var(--ps-focus)) 16%, var(--ps-surface));
  border: 1px solid color-mix(in srgb, var(--ps-tone, var(--ps-focus)) 30%, var(--ps-line));
  color: var(--ps-tone-ink, var(--ps-ink));
  flex-shrink: 0;
}

.pset-hour-pill svg {
  color: var(--ps-tone-ink, var(--ps-muted));
}

.pset-routine-hours {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 4px;
  font-size: 0.8125rem;
  color: var(--ps-muted);
  font-variant-numeric: tabular-nums;
}

.pset-routine-hours span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.pset-routine-row__actions,
.pset-cat-row__actions,
.pset-order-row__controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.pset-order-row__controls .pset-select {
  width: auto;
  min-width: 140px;
}

.pset-tag {
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--ps-surface);
  border: 1px solid var(--ps-line);
  font-size: 0.78rem;
  font-weight: 600;
}

.pset-wizard-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.pset-mini-list {
  display: grid;
  gap: 4px;
  max-height: 150px;
  overflow-y: auto;
  padding: 8px 12px;
  border-radius: var(--ps-radius-md);
  background: var(--ps-surface);
  scrollbar-width: thin;
  scrollbar-color: var(--ps-line-strong) transparent;
}

.pset-mini-list li {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 0.85rem;
}

.pset-seg-tabs {
  display: inline-flex;
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--ps-line);
  border-radius: var(--ps-radius-md);
  background: var(--ps-surface);
}

.pset-seg-btn {
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--ps-muted);
  font-family: var(--ps-font-base);
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease, transform 0.1s ease;
}

.pset-seg-btn--active {
  background: var(--ps-accent);
  border-color: var(--ps-accent-border);
  color: var(--ps-ink);
  font-weight: 650;
}

.pset-seg-btn:hover:not(.pset-seg-btn--active) {
  background: var(--ps-hover);
  color: var(--ps-ink);
}

.pset-seg-btn:active {
  transform: translateY(1px);
}

.pset-cat-row__left,
.pset-order-row__left {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  flex: 1 1 200px;
}

.pset-cat-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  flex-shrink: 0;
}

.pset-order-index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ps-order-cat, var(--ps-accent)) 16%, var(--ps-surface));
  border: 1px solid color-mix(in srgb, var(--ps-order-cat, var(--ps-line)) 34%, var(--ps-line));
  color: var(--ps-order-cat-ink, var(--ps-ink));
  font-size: 0.8125rem;
  font-weight: 700;
  flex-shrink: 0;
}

.pset-swatches {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.pset-swatch-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1px solid var(--ps-line);
  border-radius: 999px;
  background: var(--ps-surface);
  cursor: pointer;
  transition: border-color 0.15s ease, transform 0.1s ease;
}

.pset-swatch-btn--active {
  border-width: 2px;
  border-color: var(--ps-ink);
}

.pset-swatch-btn:active {
  transform: translateY(1px);
}

.pset-swatch-dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 999px;
  color: var(--ps-ink);
}

.pset-icon-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
  gap: 8px;
}

.pset-icon-choice {
  display: grid;
  justify-items: center;
  gap: 4px;
  min-height: 44px;
  padding: 8px;
  border: 1px solid var(--ps-line);
  border-radius: var(--ps-radius-md);
  background: var(--ps-surface);
  color: var(--ps-muted);
  font-family: var(--ps-font-base);
  font-size: 0.78rem;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
}

.pset-icon-choice:hover {
  background: var(--ps-hover);
  color: var(--ps-ink);
}

.pset-icon-choice:active {
  transform: translateY(1px);
}

.pset-icon-choice--active {
  background: var(--ps-accent);
  border-color: var(--ps-accent-border);
  color: var(--ps-ink);
  font-weight: 650;
}

.pset-confirm-box {
  display: grid;
  gap: 12px;
  padding: 12px;
  border-radius: var(--ps-radius-md);
  background: var(--ps-card);
  border: 1px solid var(--ps-danger-border);
}

.pset-confirm-box__text {
  margin: 0;
  font-size: 0.875rem;
  line-height: 1.45;
}

.pset-confirm-box__row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.pset-confirm-box__row .pset-input {
  flex: 1 1 180px;
}

.pset-diagnostics {
  border-top: 1px solid var(--ps-line);
  padding-top: 8px;
}

.pset-diagnostics__summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 44px;
  padding: 4px 0;
  font-size: 0.9rem;
  font-weight: 650;
  color: var(--ps-muted);
  list-style: none;
  cursor: pointer;
}

.pset-diagnostics__summary::-webkit-details-marker {
  display: none;
}

.pset-diagnostics__chevron {
  transition: transform 0.18s ease;
}

.pset-diagnostics[open] .pset-diagnostics__chevron {
  transform: rotate(180deg);
}

.pset-diagnostics__body {
  display: grid;
  gap: 12px;
  padding: 8px 0 4px;
}

.pset-diag-metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin: 0;
  padding: 12px;
  border-radius: var(--ps-radius-md);
  background: var(--ps-surface);
}

.pset-diag-metrics dt {
  font-size: 0.78rem;
  color: var(--ps-muted);
}

.pset-diag-metrics dd {
  margin: 4px 0 0;
  font-size: 0.9rem;
  font-weight: 650;
}

.pset-subview__foot {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 12px;
  border-top: 1px solid var(--ps-line);
}

.pset-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 24px 16px;
  border-top: 1px solid var(--ps-line);
  background: var(--ps-surface);
}

.pset-footer__status {
  margin: 0;
  font-size: 0.875rem;
  color: var(--ps-muted);
}

.pset-footer__status--dirty {
  padding: 4px 12px;
  border-radius: 999px;
  background: var(--ps-warn-bg);
  border: 1px solid var(--ps-warn-border);
  color: var(--ps-ink);
  font-weight: 600;
}

.pset-footer__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.pset-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 8px 16px;
  border: 1px solid var(--ps-line);
  border-radius: 999px;
  background: var(--ps-surface);
  color: var(--ps-ink);
  font-family: var(--ps-font-base);
  font-size: 0.875rem;
  font-weight: 650;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
}

.pset-btn--icon {
  min-width: 44px;
  padding: 8px;
}

.pset-btn:hover:not(:disabled) {
  background: var(--ps-hover);
  border-color: var(--ps-line-strong);
}

.pset-btn:active:not(:disabled) {
  background: var(--ps-active);
  transform: translateY(1px);
}

.pset-btn:disabled {
  background: var(--ps-surface);
  border-color: var(--ps-line);
  color: var(--ps-muted);
  cursor: not-allowed;
}

.pset-btn--primary {
  background: var(--ps-accent);
  border-color: var(--ps-accent-border);
}

.pset-btn--primary:hover:not(:disabled) {
  background: var(--ps-accent-hover);
  border-color: var(--ps-accent-border);
}

.pset-btn--ghost {
  background: transparent;
  border-color: transparent;
  color: var(--ps-muted);
}

.pset-btn--ghost:hover:not(:disabled) {
  background: var(--ps-hover);
  color: var(--ps-ink);
  border-color: transparent;
}

.pset-btn--danger {
  background: var(--ps-danger-bg);
  border-color: var(--ps-danger-border);
  color: var(--ps-danger);
}

.pset-btn--danger:hover:not(:disabled) {
  background: color-mix(in srgb, var(--ps-danger) 14%, var(--ps-card));
  border-color: var(--ps-danger);
}

.pset-btn--danger:disabled {
  background: var(--ps-surface);
  border-color: var(--ps-line);
  color: var(--ps-muted);
}

.pset-error {
  margin: 0;
  padding: 8px 12px;
  border-radius: var(--ps-radius-md);
  background: var(--ps-danger-bg);
  color: var(--ps-danger);
  font-size: 0.875rem;
  font-weight: 600;
}

.pset-file {
  font-size: 0.875rem;
  color: var(--ps-muted);
}

.pset-dialog :is(button, input, select, textarea, summary):focus-visible {
  outline: 2px solid var(--ps-focus);
  outline-offset: 2px;
}

.pset-sr-label {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.pset-inline-form {
  display: grid;
  gap: 8px;
}

.pset-actions-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.pset-empty-card {
  padding: 12px 14px;
  border-radius: var(--ps-radius-md);
  border: 1px dashed var(--ps-line-strong);
  background: var(--ps-surface);
  color: var(--ps-muted);
  font-size: 0.875rem;
}

.pset-security-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 10px;
}

.pset-security-card {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px 12px;
  padding: 12px 14px;
  border-radius: var(--ps-radius-md);
  border: 1px solid var(--ps-line);
  background: var(--ps-surface);
}

.pset-security-card__icon {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  background: color-mix(in srgb, var(--ps-accent) 28%, var(--ps-card));
  border: 1px solid var(--ps-line);
  color: var(--ps-ink);
}

.pset-security-card__meta {
  min-width: 0;
  display: grid;
  gap: 4px;
}

.pset-security-card__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
}

.pset-security-card__title {
  font-size: 0.92rem;
  font-weight: 650;
  color: var(--ps-ink);
  overflow-wrap: anywhere;
}

.pset-security-card__sub {
  margin: 0;
  font-size: 0.8125rem;
  color: var(--ps-muted);
  line-height: 1.4;
}

.pset-security-card__actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.pset-tag {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--ps-line);
  background: var(--ps-card);
  color: var(--ps-muted);
  font-size: 0.75rem;
  font-weight: 650;
}

.pset-tag--current {
  background: color-mix(in srgb, var(--ps-accent) 42%, var(--ps-card));
  border-color: var(--ps-accent-border);
  color: var(--ps-ink);
}

.pset-toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px 16px;
  padding: 12px 14px;
  border-radius: var(--ps-radius-md);
  border: 1px solid var(--ps-line);
  background: var(--ps-surface);
}

.pset-stepup-chip {
  flex-shrink: 0;
}

@media (max-width: 720px) {
  .pset-backdrop {
    padding: 0;
  }

  .pset-dialog {
    width: 100%;
    max-height: 100dvh;
    border-radius: 0;
  }

  .pset-header,
  .pset-body,
  .pset-footer {
    padding-left: 16px;
    padding-right: 16px;
  }

  .pset-header {
    padding-top: max(16px, env(safe-area-inset-top, 0px));
  }

  .pset-footer {
    padding-bottom: max(16px, env(safe-area-inset-bottom, 0px));
  }

  .pset-layout {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
  }

  .pset-sidebar {
    display: none;
  }

  .pset-mobile-nav {
    display: flex;
    gap: 8px;
    padding: 8px 16px;
    overflow-x: auto;
    border-bottom: 1px solid var(--ps-line);
    background: var(--ps-surface);
    scrollbar-width: thin;
    scrollbar-color: var(--ps-line-strong) transparent;
  }

  .pset-pill-tab {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
    min-height: 44px;
    padding: 8px 12px;
    border: 1px solid var(--ps-line);
    border-radius: 999px;
    background: var(--ps-card);
    color: var(--ps-muted);
    font-family: var(--ps-font-base);
    font-size: 0.85rem;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
  }

  .pset-pill-tab__icon {
    color: var(--ps-tone-ink, currentColor);
  }

  .pset-pill-tab--active {
    background: var(--ps-accent);
    border-color: var(--ps-accent-border);
    color: var(--ps-ink);
    font-weight: 650;
  }

  .pset-pill-tab--active .pset-pill-tab__icon {
    color: var(--ps-ink);
  }

  .pset-pill-tab:active {
    transform: translateY(1px);
  }

  .pset-choice-grid--2,
  .pset-choice-grid--3,
  .pset-grid-2,
  .pset-grid-3,
  .pset-slot-row,
  .pset-coords-grid,
  .pset-solar-times,
  .pset-preview__grid,
  .pset-diag-metrics {
    grid-template-columns: minmax(0, 1fr);
  }

  .pset-footer {
    flex-direction: column;
    align-items: stretch;
  }

  .pset-footer__actions {
    justify-content: stretch;
  }

  .pset-footer__actions .pset-btn {
    flex: 1 1 auto;
  }
}

.pset-appearance-themes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px;
}

.pset-appearance-card {
  display: grid;
  gap: 10px;
  text-align: left;
  padding: 12px;
  min-height: 44px;
}

.pset-appearance-swatch {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: 42px;
  padding: 8px;
  border-radius: 10px;
  border: 1px solid var(--surface-border);
}

.pset-appearance-swatch__card {
  flex: 1 1 auto;
  height: 16px;
  border-radius: 6px;
  border: 1px solid rgba(12, 17, 13, 0.14);
}

.pset-appearance-swatch.is-light {
  background: #F7F8F2;
}

.pset-appearance-swatch.is-light .pset-appearance-swatch__card {
  background: rgb(255, 255, 255);
}

.pset-appearance-swatch.is-dark {
  background: #111512;
}

.pset-appearance-swatch.is-dark .pset-appearance-swatch__card {
  background: #1A201B;
  border-color: rgba(242, 244, 236, 0.18);
}

.pset-appearance-swatch.is-system {
  background: linear-gradient(135deg, #F7F8F2 50%, #111512 50%);
}

.pset-appearance-swatch.is-system .pset-appearance-swatch__card {
  background: linear-gradient(135deg, rgb(255, 255, 255) 50%, #1A201B 50%);
}

.pset-appearance-swatch__pill {
  width: 24px;
  height: 16px;
  border-radius: 999px;
  background: var(--accent);
  flex-shrink: 0;
}

.pset-appearance-card__copy {
  display: grid;
  gap: 2px;
}

.pset-appearance-card__copy strong {
  color: var(--text-primary);
  font-size: var(--font-size-sm);
}

.pset-appearance-card__copy small {
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
}

.pset-choice-grid--3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.pset-appearance-size {
  display: grid;
  gap: 2px;
  justify-items: start;
  padding: 12px;
  min-height: 44px;
}

.pset-appearance-size strong {
  color: var(--text-primary);
  font-size: var(--font-size-sm);
}

.pset-appearance-size small {
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
}

.pset-appearance-preview__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.pset-appearance-preview__title {
  margin: 0 0 2px;
  font-weight: 700;
  color: var(--text-primary);
}

.pset-appearance-preview__chip {
  display: inline-flex;
  align-items: center;
  padding: 8px 14px;
  border-radius: 999px;
  background: var(--accent);
  color: var(--accent-ink);
  font-size: var(--font-size-sm);
  font-weight: 700;
}

.pset-inline-error {
  margin: 8px 0 0;
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--danger);
}

.pset-switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  width: 52px;
  height: 30px;
  min-width: 52px;
  padding: 3px;
  border: 1px solid var(--surface-border);
  border-radius: 999px;
  background: var(--surface-wash);
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 0.16s ease, border-color 0.16s ease;
}

.pset-switch::after {
  content: '';
  position: absolute;
  inset: -7px -4px;
}

.pset-switch.is-on {
  background: var(--accent);
  border-color: var(--text-primary);
}

.pset-switch__thumb {
  width: 22px;
  height: 22px;
  border-radius: 999px;
  background: var(--text-primary);
  transition: transform 0.16s ease;
}

.pset-switch.is-on .pset-switch__thumb {
  background: var(--accent-ink);
  transform: translateX(22px);
}

@media (max-width: 520px) {
  .pset-choice-grid--3 {
    grid-template-columns: minmax(0, 1fr);
  }
}

.pset-chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.pset-check-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2.75rem;
  font-size: 0.875rem;
  color: var(--text-primary);
}

@media (prefers-reduced-motion: reduce) {
  .pset-close,
  .pset-nav-btn,
  .pset-pill-tab,
  .pset-choice-btn,
  .pset-input,
  .pset-select,
  .pset-textarea,
  .pset-chip,
  .pset-seg-btn,
  .pset-swatch-btn,
  .pset-icon-choice,
  .pset-diagnostics__chevron,
  .pset-btn {
    transition: none;
  }
}

@media (max-width: 560px) {
  .pset-security-card {
    grid-template-columns: auto minmax(0, 1fr);
  }

  .pset-security-card__actions {
    grid-column: 1 / -1;
    justify-content: flex-end;
  }

  .pset-toggle-row {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
