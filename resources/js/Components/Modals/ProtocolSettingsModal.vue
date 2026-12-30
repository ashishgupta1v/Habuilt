<script setup>
import { ref, computed, nextTick, provide, toRef, watch, onMounted, onUnmounted } from 'vue';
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
import CalmModalShell from '@/Components/UI/CalmModalShell.vue';
import '@/Components/Settings/settingsPanels.css';
import { SETTINGS_CTX_KEY } from '@/Components/Settings/settingsContext';
import RemindersTab from '@/Components/Settings/RemindersTab.vue';
import SoundTab from '@/Components/Settings/SoundTab.vue';
import AppearanceTab from '@/Components/Settings/AppearanceTab.vue';
import DailyGoalsTab from '@/Components/Settings/DailyGoalsTab.vue';
import ScheduleTab from '@/Components/Settings/ScheduleTab.vue';
import StartersTab from '@/Components/Settings/StartersTab.vue';
import CategoriesTab from '@/Components/Settings/CategoriesTab.vue';
import AccountTab from '@/Components/Settings/AccountTab.vue';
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

provide(SETTINGS_CTX_KEY, {
  CATEGORY_ICON_OPTIONS,
  COLOR_PALETTE_PRESETS,
  REMINDER_OFFSET_OPTIONS,
  SOLAR_CITY_PRESETS,
  accountPasskeys,
  accountSecurityError,
  accountSecurityLoaded,
  accountSecurityLoading,
  accountSessions,
  activeQuietWeek,
  addCustomSlot,
  appearanceTextSizeOptions,
  appearanceThemeOptions,
  appearanceWeekStartOptions,
  auditionCue,
  canUsePasskeys,
  cancelRenamePasskey,
  commitRenamePasskey,
  computedEditorWindows,
  computedSolarSchedule,
  copySuccessType,
  currentAppearance,
  deleteConfirmMatches,
  deleteConfirmText,
  deletingPasskeyId,
  deliveryChannelLabel,
  editingCategory,
  editingStudioProtocol,
  exportJsonString,
  exportShareUrl,
  exportTargetProtocol,
  fixedFloor,
  fixedFull,
  fixedHalf,
  floorPct,
  formatAuthMethod,
  formatSecurityTimestamp,
  fullPct,
  getOrderHabitAppearance,
  halfPct,
  handleAddPasskey,
  handleApplyCityPreset,
  handleConfirmAccountDeletion,
  handleCopyJson,
  handleCopyShareUrl,
  handleDeleteCategory,
  handleDeletePasskey,
  handleDeleteStudioProtocol,
  handleDetectGps,
  handleDownloadJson,
  handleExportAllUserData,
  handleExportDiagnosticsArchive,
  handleHabitCategoryChange,
  handleImportFileUpload,
  handleMoveHabitDown,
  handleMoveHabitUp,
  handleOpenWizard,
  handlePurgeTelemetryBuffer,
  handleResetCategories,
  handleRevokeOtherSessions,
  handleRevokeSession,
  handleSaveCategory,
  handleSaveCustomCoords,
  handleSaveReminderRules,
  handleSaveStudioProtocol,
  handleSelectProtocol,
  handleSendTestTelemetry,
  handleSetProfile,
  handleStarterOptionChange,
  handleSubmitImport,
  handleToggleSolarMode,
  handleToggleSound,
  handleToggleStepUp,
  handleVolumeChange,
  importJsonInput,
  importValidationError,
  isAccountGuest,
  isAddPasskeyFormOpen,
  isAddingPasskey,
  isAppearanceDefault,
  isCategoryFormOpen,
  isDeleteConfirmOpen,
  isDeletingAccount,
  isEditingCategory,
  isGpsLocating,
  isRevokingOtherSessions,
  isSavingPasskeyRename,
  isSendingTestTelemetry,
  isUpdatingStepUp,
  localHabitList,
  localLat,
  localLon,
  localSlots,
  loadAccountSecurity,
  newPasskeyLabel,
  nextAlertCopy,
  openAddPasskeyForm,
  openCloneProtocol,
  openCreateProtocol,
  openEditCategoryForm,
  openExportProtocol,
  openImportProtocolModal,
  openNewCategoryForm,
  otherSessionsCount,
  presetToCloneId,
  previewPoints,
  protocolToneClass,
  quietActiveHabits,
  quietCoreIds,
  quietHoursInvalid,
  quietIncludeToday,
  reminderBlocked,
  reminderDeviceLabel,
  reminderDraft,
  reminderDraftDirty,
  remindersOn,
  removeCustomSlot,
  renamePasskeyValue,
  renamingPasskeyId,
  resetAppearance,
  resetSlotsToDefault,
  resetTiersToDefault,
  resolveCategoryIconComponent,
  resolveProtocolIconComponent,
  resolvedAllProtocols,
  revokingSessionId,
  scoringMode,
  serverSentryConfigured,
  setAppearanceField,
  setDeleteConfirmation,
  shareModalMode,
  solarCalculationMode,
  soundEnabled,
  soundProfile,
  soundVolume,
  startRenamePasskey,
  startSettingsQuietWeek,
  starterHabitOption,
  stepUpEnabled,
  studioView,
  taxonomyCategories,
  taxonomySubTab,
  telemetryStatus,
  testTelemetryMessage,
  toggleSettingsQuietCore,
  userCoordinates,
  activeProtocol: toRef(props, 'activeProtocol'),
  activeProtocolId: toRef(props, 'activeProtocolId'),
  appearanceError: toRef(props, 'appearanceError'),
  appearanceSaving: toRef(props, 'appearanceSaving'),
  deviceEnvironment: toRef(props, 'deviceEnvironment'),
  exactAlarmState: toRef(props, 'exactAlarmState'),
  habits: toRef(props, 'habits'),
  iosInstallNeeded: toRef(props, 'iosInstallNeeded'),
  nextReminderPreview: toRef(props, 'nextReminderPreview'),
  notificationsSupported: toRef(props, 'notificationsSupported'),
  quietWeek: toRef(props, 'quietWeek'),
  quietWeekSaving: toRef(props, 'quietWeekSaving'),
  reminderPrefsError: toRef(props, 'reminderPrefsError'),
  reminderPrefsSaving: toRef(props, 'reminderPrefsSaving'),
  reminderTestMessage: toRef(props, 'reminderTestMessage'),
  reminderTestPending: toRef(props, 'reminderTestPending'),
  todayPossibleDailyPoints: toRef(props, 'todayPossibleDailyPoints'),
  webPushState: toRef(props, 'webPushState'),
  emit,
});
</script>

<template>
  <CalmModalShell
    :open="isOpen"
    aria-label="Settings"
    title="Settings"
    :subtitle="sectionMeta[activeSection]?.subtitle"
    close-label="Close settings"
    max-width="960px"
    max-height="min(880px, calc(100dvh - 32px))"
    :fallback-focus="() => props.focusReturnTarget"
    flush-body
    @close="emit('close')"
  >
    <template #header-extra>
      <a href="/help#faq" class="pset-help-link">Help</a>
    </template>

    <div class="pset-shell">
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
          <RemindersTab v-if="activeSection === 'reminders'" />
          <SoundTab v-else-if="activeSection === 'audio'" />
          <AppearanceTab v-else-if="activeSection === 'appearance'" />
          <DailyGoalsTab v-else-if="activeSection === 'scoring'" />
          <ScheduleTab v-else-if="activeSection === 'schedule'" />
          <StartersTab v-else-if="activeSection === 'presets'" />
          <CategoriesTab v-else-if="activeSection === 'taxonomy'" />
          <AccountTab v-else-if="activeSection === 'security'" />
        </div>
      </div>
    </div>

    <template #footer>
      <div class="pset-footer-wrap">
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
      </div>
    </template>
  </CalmModalShell>
</template>
