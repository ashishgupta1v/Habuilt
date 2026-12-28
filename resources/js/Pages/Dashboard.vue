<script setup>
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { router, usePage } from '@inertiajs/vue3';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import AppLayout from '@/Layouts/AppLayout.vue';
import HabuiltLogo from '@/Components/Brand/HabuiltLogo.vue';
import {
  recordHabitCheckIn,
  removeHabitCheckIn,
  loadMonthCheckIns,
  loadAllCheckIns,
  subscribeToHabitCheckIns,
  saveUserSettings,
  loadUserSettings,
  saveUserBiomarker,
  loadLatestBiomarker,
  flushOfflineQueue,
  callLocalApi,
} from '@/lib/apiClient';
import { getMemoryUser } from '@/lib/browserSession';
import { editDefinitions, readHabitSchedule, rebaseHabitEdits, sameEditDefinitions } from '@/lib/habitEditing';
import { useAccountEditSave } from '@/Composables/useAccountEditSave';
import {
  applyPersonalReview,
  decideSyncAction,
  droppedRetryMessage,
  habitDefinition,
  habitsFromDefinitions,
  listIsSaved,
  dayTotalFromStoredPoints,
  overlayCheckIns,
  personalReview,
  rebasePersonalReview,
  samePersonalReview,
  sameUpdatedAt,
  settingsColumns,
  unmarkedEmptyList,
} from '@/lib/savedHabitList';
import { habitWeeklyProgress, isHabitDueOnDate, isHabitScheduledOnDate, scheduleDateKey, weekDateKeysForDate } from '@/lib/habitSchedule';
import {
  formatProgressValue,
  isKeptCheckInRow,
  resolveFloorCheckIn,
  resolveFullCheckIn,
  resolveSteppedCheckIn,
} from '@/lib/habitTracking';
import { checkInDayCounts, checkInsFromHabits, scheduleDefinitionsOnDate, summarizeSundayReview, summarizeWeekByHabit } from '@/lib/sundayReview';
import {
  appendExperimentHistory,
  applyExperimentRevert,
  buildQuietWeekDraft,
  restoreQuietWeek,
} from '@/lib/weeklyExperiment';
import {
  clearStackReferences,
  eligibleFollowUpChildren,
  normalizeFollowUpDelay,
  resolveStackAnchorMeta,
} from '@/lib/habitStacking';
import { decodeRoutinePayload, extractRoutineFragment } from '@/lib/routineSharing';
import { buildTodayChecklist, todayMutationIds } from '@/lib/todaySummary';
import { CHECKLIST_REPLACE_COPY, starterListReplacesChecklist } from '@/lib/protocolChecklist';
import { accountMenuAction, guestBlobIsWaiting } from '@/lib/followUpGates';
import { CHECK_IN_REJECTED_EVENT, CHECK_IN_SAVED_EVENT } from '@/lib/checkInWrite';
import { plainStatusText } from '@/lib/statusCopy';
import { animateShell, animateToday, createMotionContext, moveTabPill } from '@/lib/calmMotion';
import { syncEngine, retryDeadLetterMutations, discardDeadLetterMutations } from '@/lib/syncEngine';
import { flushZoetiCoachQueue, getZoetiCoachQueueCount } from '@/lib/zoetiCoachBridge';
import {
  computeLifetimeStats,
  getMonthlyHabits,
  getHabitCompletedDays,
  mergeStoredCheckIns,
  sumStoredCheckInPoints,
} from '@/lib/lifetimeStats';
import {
  playSharedAnchorSync,
} from '@/lib/soundEffects';

// Subcomponents
import MobileCompactBar from '@/Components/Navigation/MobileCompactBar.vue';
import TodayChecklist from '@/Components/Checklist/TodayChecklist.vue';
import TodayPlan from '@/Components/Checklist/TodayPlan.vue';
import MonthGrid from '@/Components/Grid/MonthGrid.vue';
import RewardShop from '@/Components/Rewards/RewardShop.vue';
import SundayReview from '@/Components/Review/SundayReview.vue';
import HouseholdDayCard from '@/Components/Household/HouseholdDayCard.vue';
import HabitFormModal from '@/Components/Modals/HabitFormModal.vue';
import { useHabitScheduler } from '@/Composables/useHabitScheduler';

const HabitEditorModal = defineAsyncComponent(() => import('@/Components/Modals/HabitEditorModal.vue'));
const ShareScorecardModal = defineAsyncComponent(() => import('@/Components/Modals/ShareScorecardModal.vue'));
const AppInstallModal = defineAsyncComponent(() => import('@/Components/Modals/AppInstallModal.vue'));
const SpotlightCommandModal = defineAsyncComponent(() => import('@/Components/Modals/SpotlightCommandModal.vue'));
const InsightsToolsCard = defineAsyncComponent(() => import('@/Components/Intelligence/InsightsToolsCard.vue'));
const DataBackupModal = defineAsyncComponent(() => import('@/Components/Modals/DataBackupModal.vue'));
const CalendarSyncModal = defineAsyncComponent(() => import('@/Components/Modals/CalendarSyncModal.vue'));
const PartnerSyncModal = defineAsyncComponent(() => import('@/Components/Modals/PartnerSyncModal.vue'));
const ProtocolWizardModal = defineAsyncComponent(() => import('@/Components/Modals/ProtocolWizardModal.vue'));
const UniversalPartnerPairModal = defineAsyncComponent(() => import('@/Components/Modals/UniversalPartnerPairModal.vue'));
const DeepWorkStation = defineAsyncComponent(() => import('@/Components/Focus/DeepWorkStation.vue'));
const FocusGoalCard = defineAsyncComponent(() => import('@/Components/Focus/FocusGoalCard.vue'));
const PerformanceAnalytics = defineAsyncComponent(() => import('@/Components/Analytics/PerformanceAnalytics.vue'));
const ProtocolSettingsModal = defineAsyncComponent(() => import('@/Components/Modals/ProtocolSettingsModal.vue'));
const RoutineShareModal = defineAsyncComponent(() => import('@/Components/Modals/RoutineShareModal.vue'));
const ZoetiCoachAdherenceHud = defineAsyncComponent(() => import('@/Components/Intelligence/ZoetiCoachAdherenceHud.vue'));

// Composables & Data
import { useDynamicProtocols } from '@/Composables/useDynamicProtocols';
import { useCategoryTaxonomy } from '@/Composables/useCategoryTaxonomy';
import {
  getPartnerConnection,
  pairWithInviteCode,
  subscribeToPartnerConnection,
  loadPartnerLiveMetrics,
} from '@/lib/partnerPairing';
import { useDeepWorkTimer } from '@/Composables/useDeepWorkTimer';
import { useConfetti } from '@/Composables/useConfetti';
import { useDueNowNotifications } from '@/Composables/useDueNowNotifications';
import { useNativeWidget } from '@/Composables/useNativeWidget';
import { widgetConfirmedDays, mergeGuestWidgetDays } from '@/lib/widgetSnapshot';
import { normalizeHabuiltTab } from '@/lib/habuiltDeepLink';
import { CALM_DEFAULT_REWARDS, shouldShowRewardReadyNudge } from '@/lib/rewardHelpers';
import { defaultReminderPreferences, normalizeReminderPreferences, effectiveHabitOffsetMinutes, scheduleAlertWithOffset, isTimestampInQuietHours } from '@/lib/reminderPreferences';
import {
  APPEARANCE_CHANGED_EVENT,
  DEFAULT_APPEARANCE,
  applyAppearance,
  normalizeAppearancePreferences,
  readStoredAppearance,
  resolveEffectiveTheme,
  writeStoredAppearance,
} from '@/lib/appearancePreferences';
import { useAppBadging } from '@/Composables/useAppBadging';
import { useCircadianAtmosphere } from '@/Composables/useCircadianAtmosphere';
import {
  genericStarterHabits,
  timeSlotDefinitions,
  timeSlotOrder,
  getTimeSlotForHabit,
  getHabitCategory,
  getCurrentTimeBlock,
} from '@/Composables/useHabitsState';
import {
  getDayTypeLabel,
  getDayTypeShortLabel,
  isOfficeDay,
  isFlatEvening,
  getNextDayType,
  getHolidayName,
  getHalfDayReason,
} from '@/Composables/useOfficeCalendar';

import {
  BarChart3,
  CalendarCheck,
  ListChecks,
  UserRound,
  Gift,
  FileText,
  Compass,
  Edit3,
  Trash2,
  Plus,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  Check,
  ArrowUp,
  ArrowDown,
  Flame,
  Award,
  TrendingUp,
  Target,
  Sparkles,
  Zap,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  Filter,
  Layers,
  Star,
  RefreshCw,
  Sliders,
  DollarSign,
  AlertCircle,
  X,
  Heart,
  Briefcase,
  Trophy,
  CheckSquare,
  Settings,
  ChevronUp,
  ChevronDown,
  Shield,
  Crown,
  Gauge,
  Play,
  Eye,
  EyeOff,
  Download,
  Upload,
  MessageSquare,
  Smile,
  Battery,
  Share2,
  Users,
  BookOpen,
  Hash,
  Sparkle,
  Bell,
  Plane,
  MapPin,
  ToggleLeft,
  ToggleRight,
  Archive,
  RotateCcw,
  Timer,
  Coffee,
  Pause,
  History,
  Link2,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-vue-next';

const props = defineProps({
  appName: { type: String, default: 'Habuilt Tracker' },
  today: { type: String, default: '' },
  userId: { type: String, default: '' },
  userEmail: { type: String, default: '' },
  wallet: { type: Number, default: 0 },
  month: { type: Number, default: 1 },
  year: { type: Number, default: 2000 },
  monthDays: { type: Number, default: 31 },
  currentDay: { type: Number, default: 1 },
  isCurrentMonth: { type: Boolean, default: true },
  isFutureMonth: { type: Boolean, default: false },
  canNavigatePrevMonth: { type: Boolean, default: false },
  canNavigateNextMonth: { type: Boolean, default: false },
  previousMonth: { type: Object, default: () => ({ month: 1, year: 2000 }) },
  nextMonth: { type: Object, default: () => ({ month: 1, year: 2000 }) },
  habits: { type: Array, default: () => [] },
  staticPreview: { type: Boolean, default: false },
});

const emit = defineEmits(['sign-out', 'navigate-month']);

const page = usePage();
const authUser = computed(() => page?.props?.auth?.user ?? null);
const resolvedEmail = computed(() => {
  if (props.userEmail) return props.userEmail.toLowerCase().trim();
  if (authUser.value?.email) return authUser.value.email.toLowerCase().trim();
  const cached = getMemoryUser();
  if (cached?.email) return String(cached.email).toLowerCase().trim();
  return '';
});
const effectiveUserId = computed(() => {
  if (authUser.value?.id) return authUser.value.id;
  const cached = getMemoryUser();
  if (cached?.id) return cached.id;
  if (props.userId && props.userId !== '01JQ7M2X4V8K3P6R9T1W5Y7ZAB') return props.userId;
  return resolvedEmail.value || props.userId || 'guest';
});
const isGuestActive = computed(() => {
  return resolvedEmail.value === 'guest@habuilt.com' ||
         effectiveUserId.value === 'guest' ||
         (typeof localStorage !== 'undefined' && localStorage.getItem('habuilt_guest_mode') === 'true');
});

// Reactive real-time clock ticker
const currentClock = ref(new Date());
const updateCurrentClock = () => {
  currentClock.value = new Date();
};

// ── Day Type Engine (replaces binary travelMode) ──
// Values: 'home' | 'office-mon' | 'office-mid' | 'office-fri' | 'half-day' | 'holiday'
const dayType = ref('home');
// Backward-compatible alias for components that use travelMode
const travelMode = computed(() => isOfficeDay(dayType.value));
const localHabits = ref([]);
const habitScheduleHistory = ref([]);
const allHistoricalHabits = ref([]);
const pendingCells = ref({});

// ── Dynamic Multi-Tenant Protocols & Universal Partner Pairing ──
const isProtocolWizardOpen = ref(false);
const isProtocolSettingsOpen = ref(false);
const settingsRequested = ref(false);
watch(isProtocolSettingsOpen, (open) => {
  if (open) settingsRequested.value = true;
});
const lazyModalsLoaded = ref({});
const isUniversalPartnerPairModalOpen = ref(false);
const activePartnerConnection = ref(null);

const {
  allProtocols,
  customProtocols,
  activeProtocol,
  activeProtocolId,
  dynamicTimeSlotDefinitions: protocolTimeSlotDefinitions,
  loadProtocols,
  switchProtocol,
  saveCustomProtocol,
  deleteCustomProtocol,
  cloneProtocol,
  importProtocolJson,
  decodeProtocolFromHash,
} = useDynamicProtocols(effectiveUserId.value, null, false, resolvedEmail.value);

const {
  applyHabitOrder: applyTaxonomyHabitOrder,
  getCategoryMeta: getTaxonomyCategoryMeta
} = useCategoryTaxonomy(() => activeProtocolId.value || activeProtocol.value?.id || 'default', () => effectiveUserId.value);

const displayName = computed(() => {
  const metaName = authUser.value?.user_metadata?.full_name || authUser.value?.user_metadata?.name;
  if (metaName && metaName.trim()) return metaName.trim();

  const cached = getMemoryUser();
  const cachedName = cached?.user_metadata?.full_name || cached?.user_metadata?.name;
  if (cachedName && String(cachedName).trim()) return String(cachedName).trim();

  const storedName = typeof localStorage !== 'undefined' ? localStorage.getItem(`habuilt_user_name_${effectiveUserId.value}`) : null;
  if (storedName && storedName.trim()) return storedName.trim();

  if (resolvedEmail.value && resolvedEmail.value.includes('@') && !resolvedEmail.value.startsWith('guest')) {
    const local = resolvedEmail.value.split('@')[0];
    const formatted = local
      .replace(/[._\-+]+/g, ' ')
      .trim()
      .split(/\s+/)
      .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(' ');
    if (formatted) return formatted;
  }
  if (props.userId && props.userId !== 'guest' && props.userId !== '01JQ7M2X4V8K3P6R9T1W5Y7ZAB') {
    return props.userId;
  }
  return 'Champion';
});

const isPartnerPaired = computed(() => (
  activePartnerConnection.value?.confirmed === true
  && activePartnerConnection.value?.status === 'connected'
));

const partnerDisplayName = computed(() => {
  if (activePartnerConnection.value?.alias) return activePartnerConnection.value.alias;
  return 'Partner';
});

const partnerUserId = computed(() => activePartnerConnection.value?.partner_user_id || null);

const partnerDay = ref(null);
let partnerRead = 0;
let partnerRefreshTimer;

const refreshPartnerLiveMetrics = async () => {
  const read = ++partnerRead;
  clearTimeout(partnerRefreshTimer);
  partnerDay.value = null;
  const partner = partnerUserId.value;
  if (!partner || !isPartnerPaired.value || document.hidden || !navigator.onLine) return;

  // Refresh on the UTC minute boundary, including midnight in the partner's zone.
  partnerRefreshTimer = setTimeout(refreshPartnerLiveMetrics, 60000 - Date.now() % 60000);
  const result = await loadPartnerLiveMetrics(partner);
  if (read === partnerRead && partner === partnerUserId.value && result.ok) {
    partnerDay.value = result;
  }
};

const activeProtocolDisplayName = computed(() => {
  return activeProtocol.value?.name || 'Default Protocol';
});

const fallbackHabits = computed(() => {
  if (activeProtocol.value?.habits && activeProtocol.value.habits.length > 0) {
    return activeProtocol.value.habits;
  }

  return PROTOCOL_ARCHETYPES.founder.habits || genericStarterHabits;
});

const mobileSelectedDay = ref(props.currentDay);
const rewardLedger = ref([]);
const isNavigatingMonth = ref(false);
const redeemedBeforeCurrentMonth = ref(0);
const earnedBeforeCurrentMonth = ref(0);

const defaultTierLabels = ['Floor (30%)', 'Target (60%)', 'Stretch (100%)', 'Mastery (120%)'];
const defaultPhases = [
  { id: 'assets', name: 'Phase 1: Foundation (W1-4)', goal: 'Build non-negotiable daily morning & sleep baseline', weeks: [1, 2, 3, 4] },
  { id: 'leverage', name: 'Phase 2: Deep Work Rhythm (W5-10)', goal: 'Anchor uninterrupted morning focus blocks', weeks: [5, 6, 7, 8, 9, 10] },
  { id: 'scale', name: 'Phase 3: High Leverage (W11-18)', goal: 'Scale pipeline, client impact & family connection', weeks: [11, 12, 13, 14, 15, 16, 17, 18] },
  { id: 'mastery', name: 'Phase 4: Mastery (W19-26)', goal: 'Sustained peak consistency across all 4 quadrants', weeks: [19, 20, 21, 22, 23, 24, 25, 26] },
];

const progressiveSettings = ref({
  startDate: '',
  currentPhaseId: 'assets',
  dayType: 'full',
  tierLabels: [...defaultTierLabels],
  phases: defaultPhases.map(p => ({ ...p, weeks: [...p.weeks] })),
  habitTiers: {},
  pointMultipliers: { full: 1.0, half: 0.6, floor: 0.3 },
});
const tierDetailHabitId = ref(null);

const habitNotesOpen = ref(null);
const partnerViewOpen = ref(false);

// Realtime subscriptions
let realtimeCheckInsChannel = null;
let realtimePartnerChannel = null;

// ── MOBILE PWA SPA 4-TAB ROUTING & DAY NAV ──
const activeMobileTab = ref('today'); // 'today' | 'focus' | 'stats' | 'rewards'
const shellTab = ref('today');
const habitsView = ref('list');
const habitListPanel = ref(null);
const primaryTabs = [
  { id: 'today', label: 'Today', icon: CalendarCheck },
  { id: 'habits', label: 'Habits', icon: ListChecks },
  { id: 'rewards', label: 'Rewards', icon: Gift },
  { id: 'review', label: 'Review', icon: BookOpen },
];
const shellFlow = ref(null);
const calmTabs = ref(null);
const calmTabPillRef = ref(null);
let calmTabsResize;
let calmTabsCtx = null;

function syncCalmTabPill(instant = false) {
  const nav = calmTabs.value;
  const pill = calmTabPillRef.value;
  if (!nav || !pill) return;
  const activeBtn = nav.querySelector('button[aria-current="page"]');
  const isFixedMobile = typeof window !== 'undefined' && getComputedStyle(nav).position === 'fixed';
  const target = activeBtn ? (isFixedMobile ? activeBtn.querySelector('.calm-tab-icon') || activeBtn : activeBtn) : null;
  const run = () => moveTabPill(nav, pill, target, { instant });
  if (calmTabsCtx) {
    calmTabsCtx.add(run);
  } else {
    run();
  }
}
const accountMenuOpen = ref(false);
const calmAccountBtnRef = ref(null);
const calmAccountDialogRef = ref(null);
const openAccountMenu = async () => {
  accountMenuOpen.value = !accountMenuOpen.value;
  if (accountMenuOpen.value) {
    await nextTick();
    const closeBtn = calmAccountDialogRef.value?.querySelector('.calm-account__close');
    closeBtn?.focus();
  }
};
const closeAccountMenu = (restoreFocus = true) => {
  accountMenuOpen.value = false;
  if (restoreFocus) {
    nextTick(() => {
      calmAccountBtnRef.value?.focus();
    });
  }
};
const handleAccountSheetTab = (e) => {
  const dialog = calmAccountDialogRef.value;
  if (!dialog) return;
  const focusables = [...dialog.querySelectorAll('button:not(:disabled), [href], input:not(:disabled), [tabindex]:not([tabindex="-1"])')];
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
};
const startAccountExport = async () => {
  closeAccountMenu();
  const action = accountMenuAction('export');
  if (action.opensProtocolSettings || !action.path) return;
  const guest = effectiveUserId.value === 'guest'
    || (typeof localStorage !== 'undefined' && localStorage.getItem('habuilt_guest_mode') === 'true');
  if (guest) {
    showToast('Guest data stays on this device. Sign in to export an account.');
    return;
  }
  try {
    const exportData = await callLocalApi(action.path, 'GET', null, { returnError: true });
    if (!exportData || exportData.success === false || exportData.error || exportData.user_id !== effectiveUserId.value) {
      showToast('Export failed. Sign in and try again.');
      return;
    }
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `habuilt-data-export-${effectiveUserId.value}-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Account export started.');
  } catch {
    showToast('Export failed. Sign in and try again.');
  }
};
const showAdherence = ref(false);

const mobilePrevDay = () => {
  if (mobileSelectedDay.value > 1) {
    mobileSelectedDay.value--;
    if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(10);
  }
};

const mobileNextDay = () => {
  if (mobileSelectedDay.value < props.monthDays && (!props.isCurrentMonth || mobileSelectedDay.value < props.currentDay)) {
    mobileSelectedDay.value++;
    if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(10);
  }
};

const mobileGoToday = () => {
  const now = new Date();
  if (!props.isCurrentMonth) emit('navigate-month', { month: now.getMonth() + 1, year: now.getFullYear() });
  mobileSelectedDay.value = now.getDate();
  if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(15);
};

// ── SMART AUTO-ACCORDION SLOTS ──
const userToggledSlots = ref({});
const isSlotCollapsed = (slotKey, slotHabits, dayNum) => {
  if (userToggledSlots.value[slotKey] !== undefined) {
    return userToggledSlots.value[slotKey];
  }
  if (!slotHabits || slotHabits.length === 0) return false;
  const completedCount = slotHabits.filter(h => hasCompletedDay(h, dayNum)).length;
  const isFullyDone = completedCount === slotHabits.length;
  const currentBlock = getCurrentTimeBlock(currentClock.value);
  const slotOrder = timeSlotOrder[slotKey] ?? 99;
  const currentOrder = timeSlotOrder[currentBlock] ?? 99;
  if (isFullyDone && slotOrder < currentOrder) {
    return true;
  }
  return false;
};
const toggleSlotCollapse = (slotKey, slotHabits, dayNum) => {
  const current = isSlotCollapsed(slotKey, slotHabits, dayNum);
  userToggledSlots.value[slotKey] = !current;
};

const setMobileDay = (day) => {
  const d = Math.max(1, Math.min(Number(day), props.monthDays));
  mobileSelectedDay.value = d;
};

function showHabitDay(day) {
  setMobileDay(day);
  habitsView.value = 'list';
  shellTab.value = 'habits';
  nextTick(() => habitListPanel.value?.focus({ preventScroll: true }));
}

// ── SWIPE GESTURE ENGINE (Day Switching) ──
let touchStartX = 0;
let touchStartY = 0;
const onTouchStart = (e) => {
  if (e.touches && e.touches.length === 1) {
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }
};
const onTouchEnd = (e) => {
  if (e.changedTouches && e.changedTouches.length === 1) {
    const deltaX = e.changedTouches[0].clientX - touchStartX;
    const deltaY = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(deltaX) > 50 && Math.abs(deltaY) < 45) {
      if (deltaX < 0) {
        if (mobileDay.value < props.monthDays && !mobileDayIsFuture.value) {
          mobileNextDay();
          if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(12);
        }
      } else {
        if (mobileDay.value > 1) {
          mobilePrevDay();
          if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(12);
        }
      }
    }
  }
};

const enhancedState = ref({
  moodEnergy: {},
  habitNotes: {},
  achievements: {},
  notificationsEnabled: false,
  quoteSeenDate: '',
  morningSetupDate: '',
  dailyFocus: {},
  deepWorkTimer: null,
  archivedHabitIds: [],
});

// Deep Work Timer Composable Integration
// Confetti & Celebration Physics Engine
const {
  fireTierMilestone,
  firePartnerCelebration,
  fireFocusComplete,
} = useConfetti();

// Spotlight Command Palette State
const isSpotlightOpen = ref(false);
const openSpotlight = () => { isSpotlightOpen.value = true; };
const cockpitRef = ref(null);

const handlePlayTacticalBriefingFromSpotlight = () => {
  isSpotlightOpen.value = false;
  activeMobileTab.value = 'today';
  nextTick(() => {
    if (cockpitRef.value && typeof cockpitRef.value.toggleAudioBriefing === 'function') {
      cockpitRef.value.toggleAudioBriefing();
    }
    const cockpitEl = document.querySelector('#insights-audio-card') || document.querySelector('.tools-card');
    if (cockpitEl) {
      cockpitEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });
};

// Sticky Mini HUD — appears on desktop after scrolling past the hero
const showStickyHud = ref(false);

const hudTimeLabel = computed(() => {
  const h = currentClock.value.getHours();
  const m = currentClock.value.getMinutes();
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
});

let _heroObserver = null;

onMounted(() => {
  // Watch hero section visibility to show/hide HUD on desktop viewports
  nextTick(() => {
    const heroEl = document.getElementById('overview');
    if (heroEl && typeof IntersectionObserver !== 'undefined') {
      _heroObserver = new IntersectionObserver(
        ([entry]) => {
          const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
          showStickyHud.value = isDesktop && !entry.isIntersecting;
        },
        { threshold: 0.05 }
      );
      _heroObserver.observe(heroEl);
    }
  });
});

onBeforeUnmount(() => {
  if (_heroObserver) _heroObserver.disconnect();
});

// Data Portability & Backup Modal State
const isDataBackupModalOpen = ref(false);
const importFeedback = ref('');
watch(isDataBackupModalOpen, () => { importFeedback.value = ''; });

// Biometrics & Metabolic Daily Tracking State
const biomarkersState = ref({
  stiffnessMin: 0,
  energyRating: 8,
  note: '',
});
const hydrationMlState = ref(0);

// Milestone 4: Calendar Sync Modal State
const isCalendarSyncModalOpen = ref(false);
const openCalendarAfterSettings = async () => {
  await nextTick();
  await nextTick();
  isCalendarSyncModalOpen.value = true;
};

const pendingChecklistConfirm = ref(null);
let checklistConfirmResolver = null;

function resolveStarterChecklistConfirm(accepted) {
  const resolver = checklistConfirmResolver;
  checklistConfirmResolver = null;
  pendingChecklistConfirm.value = null;
  if (resolver) resolver(Boolean(accepted));
}

function confirmStarterChecklist(nextHabits) {
  if (!starterListReplacesChecklist(localHabits.value, nextHabits)) return Promise.resolve(true);
  if (checklistConfirmResolver) checklistConfirmResolver(false);
  return new Promise((resolve) => {
    checklistConfirmResolver = resolve;
    pendingChecklistConfirm.value = { copy: CHECKLIST_REPLACE_COPY };
  });
}

function applyConfirmedChecklist(nextHabits) {
  const existingCompletions = new Map();
  (localHabits.value || []).forEach(h => {
    const canon = getCanonicalHabitKey(h.name);
    if (Array.isArray(h.completed_days) && h.completed_days.length > 0) {
      if (canon) existingCompletions.set(canon, h.completed_days);
      existingCompletions.set(String(h.id), h.completed_days);
    }
  });
  localHabits.value = nextHabits.map(h => {
    const canon = getCanonicalHabitKey(h.name);
    const days = existingCompletions.get(canon) || existingCompletions.get(String(h.id)) || [];
    return { ...h, completed_days: days };
  });
}

const handleActivateCustomProtocol = async (customProtocol) => {
  if (!customProtocol) return;
  try {
    const incomingHabits = Array.isArray(customProtocol.habits) ? customProtocol.habits : [];
    if (incomingHabits.length > 0 && !(await confirmStarterChecklist(incomingHabits))) return;
    const saved = await saveCustomProtocol(customProtocol);
    if (saved && Array.isArray(saved.habits) && saved.habits.length > 0) {
      applyConfirmedChecklist(saved.habits);

      await saveState();
      showToast(`"${saved.name}" is the current list.`);
    }
  } catch (err) {
    console.error('Failed to activate protocol:', err);
    showToast('The list could not be saved.');
  }
};

const handleCloneProtocol = async (sourceProto, newName) => {
  try {
    const cloned = await cloneProtocol(sourceProto, newName);
    if (cloned) {
      await handleActivateCustomProtocol(cloned);
      showToast(`"${cloned.name}" is the current list.`);
    }
  } catch (err) {
    console.error('Failed to clone protocol:', err);
    showToast('The list could not be copied.');
  }
};

const handleDeleteProtocol = async (protoId) => {
  try {
    const ok = await deleteCustomProtocol(protoId);
    if (ok) {
      showToast('List removed.');
    }
  } catch (err) {
    console.error('Failed to delete protocol:', err);
    showToast('The list could not be removed.');
  }
};

const handleImportProtocol = async (jsonStringOrObj) => {
  try {
    const imported = await importProtocolJson(jsonStringOrObj);
    if (imported) {
      await handleActivateCustomProtocol(imported);
      showToast(`"${imported.name}" is the current list.`);
    }
  } catch (err) {
    console.error('Failed to import protocol:', err);
    showToast('The list could not be imported. ' + (err.message || 'The file was not valid.'));
  }
};

const handleQuickSwitchProtocol = async (protoId) => {
  if (!protoId) return;
  try {
    const targetProto = (allProtocols.value || []).find(p => p.id === protoId || p.key === protoId);
    const nextHabits = targetProto && Array.isArray(targetProto.habits) ? targetProto.habits : [];
    if (nextHabits.length > 0 && !(await confirmStarterChecklist(nextHabits))) return;
    await switchProtocol(protoId);
    if (nextHabits.length > 0) {
      applyConfirmedChecklist(nextHabits);

      await saveState();
      armSavedSchedule({ prompt: true });
      showToast(`"${targetProto.name}" is the current list.`);
    }
  } catch (err) {
    console.error('Failed to switch protocol:', err);
    showToast('The list could not be switched.');
  }
};

const handleSaveProtocolSettings = async (newSettings) => {
  if (!newSettings) return;
  progressiveSettings.value = {
    ...progressiveSettings.value,
    ...newSettings,
  };
  await saveState();
  armSavedSchedule({ prompt: true });
  showToast('Settings saved.');
};

const handleUpdateProtocolHabits = async (updatedHabits) => {
  if (Array.isArray(updatedHabits) && updatedHabits.length > 0) {
    localHabits.value = updatedHabits;
    await saveState();
    armSavedSchedule({ prompt: true });
  }
};

const handlePartnerPaired = (connection) => {
  activePartnerConnection.value = connection;
  showToast(`Connected with ${connection.alias || 'your partner'}.`);
  firePartnerCelebration();
  refreshPartnerLiveMetrics();
};

const handlePartnerUnpaired = () => {
  activePartnerConnection.value = null;
  refreshPartnerLiveMetrics();
  showToast('Partner connection disconnected');
};


const {
  timerState,
  timerLauncherDuration,
  customTimerMin,
  timerLauncherHabitId,
  timerSoundEnabled,
  timerGoalText,
  timerRitualLine,
  timerHideCountdown,
  lastCompletedSessionId,
  focusSessions,
  timerProgressPct,
  timerElapsedFormatted,
  timerRemainingFormatted,
  timerLinkedHabit,
  timerHabitOptions,
  soundscapeType,
  soundscapeVolume,
  isSoundscapePlaying,
  setSoundscapeType,
  updateSoundscapeVolume,
  toggleSoundscapeManual,
  setHideCountdown,
  saveFeelCheck,
  startDeepWorkTimer,
  pauseDeepWorkTimer,
  resumeDeepWorkTimer,
  stopDeepWorkTimer,
  startBreakTimer,
  onCustomTimerInput,
} = useDeepWorkTimer({
  allHabits: () => (localHabits.value || []).filter(habit => !isHabitArchived(habit)),
  onHabitAutoComplete: (habitId) => {
    const targetHabit = (localHabits.value || []).find(h => String(h.id) === String(habitId));
    if (targetHabit && !hasCompletedDay(targetHabit, props.currentDay)) {
      toggleHabitForDay(targetHabit, props.currentDay);
    }
  },
  onSessionComplete: ({ isBreak, habitName }) => {
    if (isBreak) {
      showToast('Break finished.');
    } else if (habitName) {
      showToast(`Focus finished. "${habitName}" is marked done.`);
      fireFocusComplete();
    } else {
      showToast('Focus finished.');
      fireFocusComplete();
    }
  },
});

// Habit Editor State
const habitsEditing = ref(false);
const habitsDraft = ref([]);

const rewardsEditing = ref(false);
const rewardsDraft = ref([]);
const rewardsSaving = ref(false);
const rewardSaveError = ref('');

const defaultRewards = CALM_DEFAULT_REWARDS.map(r => ({ ...r, is_favorite: false }));
const rewards = ref(defaultRewards.map(r => ({ ...r })));

const createDefaultWeeklyReview = () => ({
  reviewDate: '',
  metrics: { weeklyPoints: '', weeklyStickiness: '', monthlyPoints: '', monthlyStickiness: '' },
  checks: [
    { text: 'I spotted what got in the way on missed days.', done: false },
    { text: 'My morning habits started at a realistic time.', done: false },
    { text: 'Work and rest had a clear boundary at the end of the day.', done: false },
    { text: 'I adjusted any habit that felt too big rather than dropping it.', done: false },
    { text: 'My schedule for next week feels steady and doable.', done: false },
  ],
  reflections: { wins: '', misses: '', triggerPlan: '', rewardTune: '', habitScale: '', healthCheck: '', nextWeekFocus: '' },
});
const weeklyReview = ref(createDefaultWeeklyReview());

// Appearance Management (Calm Ivory default, Dark, System, High Contrast, Text Size)
const appearancePreferences = ref(readStoredAppearance());
const appearanceSaving = ref(false);
const appearanceError = ref('');
const weekStart = computed(() => (appearancePreferences.value.weekStart === 'sun' ? 'sun' : 'mon'));
const darkMode = computed(() => resolveEffectiveTheme(appearancePreferences.value.themeMode) === 'dark');

const applyTheme = () => {
  if (typeof document === 'undefined') return;
  applyAppearance(appearancePreferences.value, { broadcast: true });
};

const toggleTheme = () => {
  const nextMode = darkMode.value ? 'light' : 'dark';
  void handleSaveAppearancePreferences({ ...appearancePreferences.value, themeMode: nextMode });
};

const handleAppearanceBroadcast = (event) => {
  if (!event?.detail) return;
  const next = normalizeAppearancePreferences(event.detail);
  if (JSON.stringify(next) !== JSON.stringify(appearancePreferences.value)) {
    appearancePreferences.value = next;
  }
};

if (typeof window !== 'undefined') {
  window.addEventListener(APPEARANCE_CHANGED_EVENT, handleAppearanceBroadcast);
}

watch(appearancePreferences, () => {
  applyTheme();
}, { immediate: true, deep: true });

// ── Circadian Auto-Ambient Glow Engine ──
const {
  CIRCADIAN_PHASES,
  activeCircadianMode,
  currentPhaseKey: circadianPhaseKey,
  currentPhase: circadianPhase,
  setCircadianMode,
  cycleNextPhase: cycleCircadianPhase,
} = useCircadianAtmosphere(darkMode);

const handleCycleCircadianAtmosphere = () => {
  const next = cycleCircadianPhase();
  showToast(`${next.name} is on.`);
};

// ── Service Worker Periodic Background Sync Listener ──
const handleSwPeriodicSync = async (event) => {
  if (event.data?.type === 'HABUILT_PERIODIC_SYNC') {
    refreshPartnerLiveMetrics();
    syncCloudState(false);
  } else if (event.data?.type === 'FLUSH_OFFLINE_QUEUE') {
    await flushOfflineQueue();
    await flushZoetiCoachQueue();
    updateOfflineQueueCount();
    syncCloudState(false);
  }
};

// Distraction-Free Zen Focus Mode (Apple / Linear Grade Flow)
const zenMode = ref(
  typeof window !== 'undefined'
    ? localStorage.getItem('habuilt.zen_mode') === 'true'
    : false
);

const toggleZenMode = () => {
  zenMode.value = !zenMode.value;
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('habuilt.zen_mode', zenMode.value ? 'true' : 'false');
  }
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate(zenMode.value ? [20, 40, 20] : 15);
  }
  showToast(zenMode.value ? 'Extra cards are hidden.' : 'Extra cards are showing.');
};

const handleZenKeyDown = (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    isSpotlightOpen.value = !isSpotlightOpen.value;
    return;
  }

  if (e.key === 'Escape') {
    if (pendingChecklistConfirm.value) { resolveStarterChecklistConfirm(false); return; }
    if (accountMenuOpen.value) { closeAccountMenu(true); return; }
    if (isShareModalOpen.value) { isShareModalOpen.value = false; return; }
    if (isProtocolSettingsOpen.value) { isProtocolSettingsOpen.value = false; return; }
    if (isUniversalPartnerPairModalOpen.value) { isUniversalPartnerPairModalOpen.value = false; return; }
    if (isCalendarSyncModalOpen.value) { isCalendarSyncModalOpen.value = false; return; }
    if (partnerViewOpen.value) { partnerViewOpen.value = false; return; }
    if (isProtocolWizardOpen.value) { isProtocolWizardOpen.value = false; return; }
    if (isHabitFormModalOpen.value) { isHabitFormModalOpen.value = false; return; }
    if (isAppInstallModalOpen.value) { isAppInstallModalOpen.value = false; return; }
  }

  // Only trigger on 'z' or 'Z' without ctrl/meta/alt
  if (e.key && e.key.toLowerCase() === 'z' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const activeEl = document.activeElement;
    if (activeEl && (['INPUT', 'TEXTAREA', 'SELECT'].includes(activeEl.tagName) || activeEl.isContentEditable)) {
      return;
    }
    if (isSpotlightOpen.value) return;

    e.preventDefault();
    toggleZenMode();
  }
};

watch(zenMode, (newVal) => {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('habuilt.zen_mode', newVal ? 'true' : 'false');
  }
});

watch(partnerViewOpen, (open) => {
  if (open) {
    refreshPartnerLiveMetrics();
  }
});

const handleOpenProtocolSettingsEvent = () => {
  isProtocolSettingsOpen.value = true;
};

onMounted(async () => {
  applyTheme();
  await loadProtocols();

  // Load partner connection
  try {
    const conn = await getPartnerConnection(effectiveUserId.value);
    if (conn) {
      activePartnerConnection.value = conn;
      refreshPartnerLiveMetrics();
    }
  } catch (e) {
    console.warn('[Dashboard] partner init error:', e);
  }

  // Handle instant pairing via URL hash (e.g. #pair=HAB-8942)
  if (typeof window !== 'undefined' && window.location.hash.startsWith('#pair=')) {
    const rawPairCode = window.location.hash.replace('#pair=', '').trim();
    if (rawPairCode) {
      try {
        const conn = await pairWithInviteCode(effectiveUserId.value, rawPairCode);
        activePartnerConnection.value = conn;
        refreshPartnerLiveMetrics();
        showToast('Partner connected from the invite link.');
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      } catch (err) {
        showToast(err.message || 'Could not pair via link');
      }
    }
  }

  // Handle instant protocol import via URL hash (e.g. #import-protocol=eyJuYW1l...)
  if (typeof window !== 'undefined' && window.location.hash.includes('#import-protocol=')) {
    try {
      const decoded = decodeProtocolFromHash(window.location.hash);
      if (decoded && decoded.name) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        await handleImportProtocol(decoded);
      }
    } catch (err) {
      console.warn('URL hash protocol import failed:', err);
    }
  }

  // Empty lists stay visible in TodayChecklist with Browse routines / Restore starter habits controls.

  // Global event listener for opening Protocol & Routine Settings modal
  window.addEventListener('habuilt:open-protocol-settings', handleOpenProtocolSettingsEvent);
});

const toastMessage = ref('');
let toastTimeoutId = null;

// ── OPTIMISTIC UNDO TOAST STATE ──
const undoToastAction = ref(null); // { habitId, habitName, day, wasDone, points }
let undoToastTimeoutId = null;

const triggerUndoToast = (action) => {
  undoToastAction.value = action;
  if (undoToastTimeoutId) clearTimeout(undoToastTimeoutId);
  undoToastTimeoutId = setTimeout(() => {
    undoToastAction.value = null;
  }, 5000);
};

const executeUndo = () => {
  if (!undoToastAction.value) return;
  const action = undoToastAction.value;
  undoToastAction.value = null;
  if (undoToastTimeoutId) clearTimeout(undoToastTimeoutId);

  const targetHabit = (localHabits.value || []).find(h => String(h.id) === String(action.habitId))
    || (allHistoricalHabits.value || []).find(h => String(h.id) === String(action.habitId));

  if (targetHabit) {
    toggleHabitForDay(targetHabit, action.day, true /* isUndo */);
    showToast(`Reverted "${action.habitName}".`, 2200);
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([15, 30, 15]);
    }
  }
};

const showToast = (message, duration = 2800) => {
  const text = plainStatusText(message);
  if (!text) return;
  toastMessage.value = text;
  if (toastTimeoutId) clearTimeout(toastTimeoutId);
  toastTimeoutId = setTimeout(() => {
    toastMessage.value = '';
  }, duration);
};

// ── OFFLINE PWA & BACKGROUND SYNC ENGINE ──
const isOffline = ref(typeof navigator !== 'undefined' ? !navigator.onLine : false);
const offlineQueuedCount = ref(0);
const initialSyncState = syncEngine.getState();
const deadLetterCount = ref(initialSyncState.deadLetterCount || 0);
const deadLetterMessage = ref(initialSyncState.deadLetterMessage || '');
const widgetDeadLetterCount = ref(0);
const visibleDeadLetterCount = computed(() => deadLetterCount.value + widgetDeadLetterCount.value);
const todayQueue = ref(syncEngine.getQueue());
const todayStoppedQueue = ref(syncEngine.getDeadLetters());
const todayWriting = ref({});
const todayRejected = ref({});

const updateOfflineQueueCount = () => {
  if (typeof window === 'undefined') return;
  let checkInsCount = 0;
  try {
    const raw = localStorage.getItem('habuilt_offline_queue');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) checkInsCount = parsed.length;
    }
  } catch {}

  let zoetiCount = 0;
  try {
    zoetiCount = getZoetiCoachQueueCount();
  } catch {}

  offlineQueuedCount.value = checkInsCount + zoetiCount;
};

const handleOnline = async () => {
  refreshPartnerLiveMetrics();
  isOffline.value = false;
  updateOfflineQueueCount();

  try {
    const flushedCheckIns = await flushOfflineQueue();
    const zoetiRes = await flushZoetiCoachQueue();
    await syncCloudState(true);
    updateOfflineQueueCount();
    const totalFlushed = (flushedCheckIns || 0) + (zoetiRes?.flushed || 0);
    if (totalFlushed > 0) {
      showToast(`Saved ${totalFlushed} queued change${totalFlushed > 1 ? 's' : ''}.`, 3000);
    }
  } catch (err) {
    console.warn('[Offline Engine] Online recovery sync warning:', err);
  }
};

const handleOffline = () => {
  refreshPartnerLiveMetrics();
  isOffline.value = true;
  updateOfflineQueueCount();
};

const handleReadFailed = () => {
  isOffline.value = true;
};

const handleSyncStatus = (event) => {
  const detail = event?.detail || syncEngine.getState();
  todayQueue.value = syncEngine.getQueue();
  todayStoppedQueue.value = syncEngine.getDeadLetters();
  const nextCount = Number(detail.deadLetterCount) || 0;
  if (nextCount > deadLetterCount.value) {
    showToast(detail.deadLetterMessage || 'A saved change stopped syncing. Retry or discard it from the sync notice.', 6000);
  }
  deadLetterCount.value = nextCount;
  deadLetterMessage.value = detail.deadLetterMessage || '';
  updateOfflineQueueCount();
};

const rememberWidgetSync = (nativeData) => {
  if (!nativeData) return;
  widgetDeadLetterCount.value = Number(nativeData.deadLetterCount) || 0;
  const widgetSuccess = nativeData.lastSyncSuccessAt || '';
  try {
    localStorage.setItem('habuilt_widget_sync_status', JSON.stringify({
      deadLetterCount: widgetDeadLetterCount.value,
      lastSuccessAt: widgetSuccess,
      pendingSyncCount: Number(nativeData.pendingSyncCount) || 0,
    }));
    window.dispatchEvent(new CustomEvent('habuilt:widget-sync-status'));
  } catch { /* storage unavailable */ }
};

const retryStoppedSync = async () => {
  await retryDeadLetterMutations();
  handleSyncStatus({ detail: syncEngine.getState() });
};

const discardStoppedSync = () => {
  discardDeadLetterMutations();
  deadLetterCount.value = 0;
  deadLetterMessage.value = '';
  showToast('Discarded changes that could not sync.', 2500);
};

const monthScope = computed(() => `${props.year}-${String(props.month).padStart(2, '0')}`);
const localStateKey = computed(() => `habuilt.dashboard.${effectiveUserId.value}.${monthScope.value}`);
const monthLabel = computed(() => new Intl.DateTimeFormat('en-US', { month: 'long' }).format(new Date(props.year, props.month - 1, 1)));
const days = computed(() => Array.from({ length: props.monthDays }, (_, index) => index + 1));

function isHabitArchived(habit) {
  return habit.archived ?? (enhancedState.value.archivedHabitIds || []).some(id => String(id) === String(habit.id));
}
const visibleHabits = computed(() => (localHabits.value || []).filter(h => !isHabitArchived(h)));
const totalHabits = computed(() => visibleHabits.value.length); // MASTER count — every habit the user has, used for the "Master Checklist" toggle only

// Schedule Filtering Engine
const completedDatesByHabit = computed(() => {
  const map = new Map();
  const add = (rawId, dateStr) => {
    const id = String(rawId ?? '').trim().toLowerCase();
    if (!id || !dateStr) return;
    if (!map.has(id)) map.set(id, new Set());
    map.get(id).add(dateStr);
  };
  for (const row of sundayReviewCheckIns.value || []) {
    add(row?.habit_id, String(row?.completed_on || '').slice(0, 10));
  }
  if (!signedInPoints()) {
    for (const habit of localHabits.value || []) {
      for (const day of habit.completed_days || []) {
        const d = Number(day);
        if (d >= 1 && d <= 31) {
          add(habit.id, `${monthScope.value}-${String(d).padStart(2, '0')}`);
        }
      }
    }
  }
  return map;
});

const completedDatesForHabit = (habit) => (
  completedDatesByHabit.value.get(String(habit?.id ?? '').trim().toLowerCase()) || new Set()
);

const weeklyProgressForHabit = (habit, dayKey = props.today || scheduleDateKey(new Date())) => (
  habitWeeklyProgress(habit, dayKey, completedDatesForHabit(habit), weekStart.value)
);

const isHabitScheduledForDay = (habit, dayNum) => {
  const date = new Date(props.year, props.month - 1, dayNum);
  const key = scheduleDateKey(date);
  const today = props.today || scheduleDateKey(new Date());
  if (key >= today) return isHabitDueOnDate(habit, date, completedDatesForHabit(habit), weekStart.value);
  const historical = scheduleDefinitionsOnDate(key, today, [], habitScheduleHistory.value);
  const definition = historical?.find(entry => String(typeof entry === 'object' ? entry?.id : entry) === String(habit.id));
  return Boolean(definition && isHabitDueOnDate(definition, date, completedDatesForHabit(habit), weekStart.value))
    || Boolean(habit.completed_days?.some(day => Number(day) === Number(dayNum)));
};

// Habits actually scheduled for TODAY (props.currentDay) — independent of the mobile checklist's
// navigated day and independent of the all/scheduled view toggle. This is what "today's" stat
// badges (top bar, bottom nav, share card) should always divide by, not the full master list.
const todayScheduledHabits = computed(() => visibleHabits.value.filter(h => isHabitScheduledForDay(h, props.currentDay)));
const todayScheduledCount = computed(() => todayScheduledHabits.value.length);
const todayPossibleDailyPoints = computed(() => {
  const sum = (todayScheduledHabits.value || []).reduce((acc, h) => acc + (Number(h.points) || 1), 0);
  return sum > 0 ? sum : 15;
});

// Dynamic Percentage-Based Tiers Engine (Floor: 25%, Half: 50%, Full: 100% of daily scheduled points, or custom overrides)
const tierThresholds = computed(() => {
  const target = todayPossibleDailyPoints.value || 15;
  const custom = progressiveSettings.value?.customTiers || {};

  let floorPts, halfPts, fullPts;
  if (custom.isFixed) {
    floorPts = Math.max(1, Number(custom.floor) || 4);
    halfPts = Math.max(floorPts + 1, Number(custom.half) || 8);
    fullPts = Math.max(halfPts + 1, Number(custom.full) || 15);
  } else {
    const fPct = custom.floorPct !== undefined ? Number(custom.floorPct) : 25;
    const hPct = custom.halfPct !== undefined ? Number(custom.halfPct) : 50;
    const uPct = custom.fullPct !== undefined ? Number(custom.fullPct) : 100;
    floorPts = custom.floor !== undefined && custom.floor > 0
      ? Number(custom.floor)
      : Math.max(1, Math.round(target * (fPct / 100)));
    halfPts = custom.half !== undefined && custom.half > 0
      ? Number(custom.half)
      : Math.max(floorPts + 1, Math.round(target * (hPct / 100)));
    fullPts = custom.full !== undefined && custom.full > 0
      ? Number(custom.full)
      : Math.max(halfPts + 1, Math.round(target * (uPct / 100)));
  }

  return {
    floor: floorPts,
    half: halfPts,
    full: fullPts,
    target: target
  };
});

const scheduleFilterMode = ref('scheduled'); // 'scheduled' (active for this day) | 'all' (all master habits)

// Mobile Day
const mobileDay = computed(() => Math.min(Math.max(1, mobileSelectedDay.value), props.monthDays));
const mobileDayIsToday = computed(() => props.isCurrentMonth && mobileDay.value === props.currentDay);
const mobileDayIsFuture = computed(() => props.isFutureMonth || (props.isCurrentMonth && mobileDay.value > props.currentDay));
const mobileDayLabel = computed(() => {
  try {
    const d = new Date(props.year, props.month - 1, mobileDay.value);
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  } catch {
    return `Day ${mobileDay.value}`;
  }
});

const scheduledHabitsForMobileDay = computed(() => {
  return visibleHabits.value.filter(h => isHabitScheduledForDay(h, mobileDay.value));
});

const scheduledHabitsCount = computed(() => scheduledHabitsForMobileDay.value.length);

const activeHabitsForMobileDay = computed(() => {
  if (scheduleFilterMode.value === 'all') {
    return visibleHabits.value;
  }
  return scheduledHabitsForMobileDay.value;
});

const activeTimeFilter = ref('all');
const dailySlotForHabit = (habit) => {
  const slot = getTimeSlotForHabit(habit.id, habit);
  return slot === 'weekly' ? 'anytime' : slot;
};

const todayPhaseForHabit = (habit) => {
  const slot = dailySlotForHabit(habit);
  return slot === 'work' ? 'midday' : slot;
};

const filteredHabits = computed(() => {
  const source = activeHabitsForMobileDay.value;
  if (activeTimeFilter.value === 'all') return source;
  return source.filter(h => dailySlotForHabit(h) === activeTimeFilter.value);
});

const dynamicTimeSlotDefinitions = computed(() => {
  const customSlots = progressiveSettings.value?.customTimeSlots;
  return Object.fromEntries(['morning', 'work', 'evening', 'anytime'].map((key) => {
    const definition = timeSlotDefinitions[key];
    const customLabel = customSlots?.[key]?.label;
    return [key, {
      ...definition,
      ...(protocolTimeSlotDefinitions.value?.[key] || {}),
      ...(customSlots?.[key] || {}),
      label: definition.label,
      description: customLabel && customLabel !== definition.label ? customLabel : '',
    }];
  }));
});

const timeSlotCounts = computed(() => {
  const source = activeHabitsForMobileDay.value;
  const defs = dynamicTimeSlotDefinitions.value || {};
  const counts = { all: source.length };
  Object.keys(defs).forEach(k => { counts[k] = 0; });
  source.forEach(h => {
    const slot = dailySlotForHabit(h);
    if (counts[slot] === undefined) counts[slot] = 0;
    counts[slot]++;
  });
  return counts;
});

watch(timeSlotCounts, (counts) => {
  if (activeTimeFilter.value !== 'all' && !counts[activeTimeFilter.value]) activeTimeFilter.value = 'all';
});

const timeSlotCompleted = computed(() => {
  const day = mobileDay.value;
  const source = activeHabitsForMobileDay.value;
  const defs = dynamicTimeSlotDefinitions.value || {};
  const comp = { all: 0 };
  Object.keys(defs).forEach(k => { comp[k] = 0; });
  source.forEach(h => {
    if (hasCompletedDay(h, day)) {
      comp.all++;
      const slot = dailySlotForHabit(h);
      if (comp[slot] === undefined) comp[slot] = 0;
      comp[slot]++;
    }
  });
  return comp;
});

const timelineGroupedHabits = computed(() => {
  const source = filteredHabits.value;
  const defs = dynamicTimeSlotDefinitions.value || {};
  const slotKeys = Object.keys(defs);
  const groups = slotKeys.map(key => ({
    slot: key,
    meta: defs[key],
    habits: []
  }));
  const groupMap = Object.fromEntries(groups.map(g => [g.slot, g.habits]));
  source.forEach(h => {
    const slot = dailySlotForHabit(h);
    if (groupMap[slot]) groupMap[slot].push(h);
    else if (groupMap.anytime) groupMap.anytime.push(h);
    else if (groups.length > 0) groups[0].habits.push(h);
  });

  return groups.filter(g => g.habits.length > 0);
});

const missingDefaultHabits = computed(() => {
  const currentIds = new Set((localHabits.value || []).map(h => h.id));
  return fallbackHabits.value.filter(dh => !currentIds.has(dh.id));
});

const mobileDayCompleted = computed(() => activeHabitsForMobileDay.value.filter(h => hasCompletedDay(h, mobileDay.value)).length);
const mobileDayPoints = computed(() => getDayTotal(mobileDay.value));
// Denominators for the checklist's own progress bar — scoped to whatever day is being viewed
// (mobileDay) and respecting the scheduled/all toggle, so a Sunday never gets judged against
// a weekday's habit count.
const mobileDayTotalHabits = computed(() => activeHabitsForMobileDay.value.length);
const maxDailyPoints = computed(() => activeHabitsForMobileDay.value.reduce((sum, h) => sum + h.points, 0));

// Up Next Engine
const {
  currentRoutineWindow,
  getScheduleForHabit,
  calculateUpNextHabit,
} = useHabitScheduler(currentClock, activeProtocol);

const habitTimeSchedule = new Proxy({}, {
  get: (target, prop) => {
    const habit = (localHabits.value || []).find(h => String(h.id) === String(prop));
    return getScheduleForHabit(habit);
  }
});

const upNextHabitInfo = computed(() => {
  return calculateUpNextHabit(
    visibleHabits.value,
    props.currentDay,
    props.isCurrentMonth,
    isHabitScheduledForDay,
    hasCompletedDay
  );
});

const isHabitUpNext = (habit) => upNextHabitInfo.value && upNextHabitInfo.value.habit?.id === habit.id;

// Tier Helpers
const getHabitTier = (habitId) => progressiveSettings.value.habitTiers?.[habitId] ?? 1;
const getTierDescriptions = () => defaultTierLabels;
const tierColorClass = (tier) => ['tier-pill--t1', 'tier-pill--t2', 'tier-pill--t3', 'tier-pill--t4'][tier - 1] || 'tier-pill--t1';
const setHabitTier = (habitId, tier) => {
  if (!progressiveSettings.value.habitTiers) progressiveSettings.value.habitTiers = {};
  progressiveSettings.value.habitTiers[habitId] = tier;
  tierDetailHabitId.value = null;
  saveState();
};
const toggleTierDetail = (habitId) => {
  tierDetailHabitId.value = tierDetailHabitId.value === habitId ? null : habitId;
};

// Quick Note Helpers
const getHabitNote = (habitId, day) => enhancedState.value.habitNotes?.[`${habitId}:${day}`] || '';
const setHabitNote = (habitId, day, note) => {
  if (!enhancedState.value.habitNotes) enhancedState.value.habitNotes = {};
  enhancedState.value.habitNotes[`${habitId}:${day}`] = note;
  debouncedSaveState(400);
};
const toggleHabitNote = (habitId, day) => {
  const key = `${habitId}:${day}`;
  habitNotesOpen.value = habitNotesOpen.value === key ? null : key;
};

// ── Canonical Habit Mapping & Historical Completion Preservation ──
const getCanonicalHabitKey = (name) => {
  if (!name || typeof name !== 'string') return '';
  const lower = name.toLowerCase()
    .replace(/^\d{2}:\d{2}\s*/, '')
    .replace(/[★•·\(\)\[\]\—\-–:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (lower.includes('spinal mobility')) return 'canonical:spinal-mobility';
  if (lower.includes('warm water') || lower.includes('b12') || lower.includes('lemon')) return 'canonical:warm-water-b12';
  if (lower.includes('padma sadhana') || lower.includes('surya namaskar')) return 'canonical:padma-sadhana-surya';
  if (lower.includes('sudarshan kriya') || lower.includes('kriya') || lower.includes('pranayama')) return 'canonical:sudarshan-kriya';
  if (lower.includes('meditation')) return 'canonical:meditation';
  if (lower.includes('visualization') || lower.includes('sankalpa')) return 'canonical:visualization';
  if (lower.includes('reading')) return 'canonical:reading';
  if (lower.includes('scribing') || lower.includes('stiffness log')) return 'canonical:scribing-stiffness';
  if (lower.includes('sunlight') || lower.includes('fresh air')) return 'canonical:sunlight';
  if (lower.includes('workout') || lower.includes('strength') || lower.includes('cardio')) return 'canonical:workout';
  if (lower.includes('abhyanga') || lower.includes('sesame oil')) return 'canonical:abhyanga';
  if (lower.includes('shower') || lower.includes('grooming')) return 'canonical:shower-grooming';
  if (lower.includes('breakfast') || lower.includes('soaked nuts') || lower.includes('papaya')) return 'canonical:breakfast';
  if (lower.includes('mineral bottle') || lower.includes('water protocol') || lower.includes('water intake') || lower.includes('3 litres daily water') || lower.includes('3.5l daily water')) return 'canonical:water-protocol';
  if (lower.includes('baby duty') || lower.includes('child duty') || ((lower.includes('baby') || lower.includes('infant')) && (lower.includes('take') || lower.includes('play') || lower.includes('bath') || lower.includes('time') || lower.includes('wind-down') || lower.includes('duty')))) return 'canonical:child-care-duty';
  if (lower.includes('1-3-5') || lower.includes('top priority')) return 'canonical:1-3-5-priorities';
  if (lower.includes('block 1') || lower.includes('deep architecture') || lower.includes('office focus') || lower.includes('chandigarh office')) return 'canonical:deep-work-block-1';
  if (lower.includes('block 2') || lower.includes('high-leverage') || lower.includes('pipeline')) return 'canonical:deep-work-block-2';
  if (lower.includes('block 3') || lower.includes('technical execution')) return 'canonical:deep-work-block-3';
  if (lower.includes('block 4') || lower.includes('ops / client')) return 'canonical:deep-work-block-4';
  if (lower.includes('lunch')) return 'canonical:lunch';
  if (lower.includes('post-lunch walk') || (lower.includes('walk') && lower.includes('lunch'))) return 'canonical:post-lunch-walk';
  if (lower.includes('eye drops')) return 'canonical:eye-drops';
  if (lower.includes('shutdown') || lower.includes('work day shutdown') || lower.includes('work shutdown')) return 'canonical:shutdown-ritual';
  if (lower.includes('stroller walk') || lower.includes('family stroller walk') || lower.includes('partner walk') || (lower.includes('walk') && (lower.includes('family') || lower.includes('partner')))) return 'canonical:family-walk';
  if (lower.includes('dinner preparation') || lower.includes('family dinner') || lower.includes('dinner')) return 'canonical:dinner';
  if (lower.includes('post-dinner stroll') || lower.includes('post-dinner walk') || (lower.includes('stroll') && lower.includes('dinner'))) return 'canonical:post-dinner-stroll';
  if (lower.includes('kitchen reset') || lower.includes('counter clean')) return 'canonical:kitchen-reset';
  if (lower.includes('journaling') || lower.includes('3 wins')) return 'canonical:journaling-3-wins';
  if (lower.includes('magnesium') || lower.includes('night supplement')) return 'canonical:magnesium';
  if (lower.includes('spinal wind-down') || lower.includes('decompression')) return 'canonical:spinal-wind-down';
  if (lower.includes('lights out') || lower.includes('sleep') || lower.includes('in bed')) return 'canonical:lights-out';
  if (lower.includes('movement break') || lower.includes('45 minutes')) return 'canonical:movement-break-45m';
  if (lower.includes('scalp care') || lower.includes('hair protocol')) return 'canonical:scalp-care';
  if (lower.includes('zero screen time') || lower.includes('screen blackout') || lower.includes('screen off')) return 'canonical:zero-screen-family';
  if (lower.includes('no refined sugar') || lower.includes('clean whole foods') || lower.includes('junk food')) return 'canonical:no-refined-sugar';
  if (lower.includes('d3') || lower.includes('omega-3')) return 'canonical:d3-omega3';

  return `custom:${lower}`;
};

// Global reactive completion map across all active and historical habits
const canonicalCompletionsMap = computed(() => {
  const map = {};
  const allHabitSources = [...(localHabits.value || []), ...(allHistoricalHabits.value || [])];
  for (const h of allHabitSources) {
    if (!h || !Array.isArray(h.completed_days)) continue;
    const canonKey = getCanonicalHabitKey(h.name);
    if (!canonKey) continue;
    if (!map[canonKey]) map[canonKey] = new Set();
    for (const d of h.completed_days) {
      map[canonKey].add(Number(d));
    }
  }
  return map;
});

// Points & Check-in Logic
const keyFor = (habitId, day) => `${habitId}-${day}`;
const hasCompletedDay = (habit, day) => {
  if (!habit) return false;
  const numDay = Number(day);
  const cellKey = keyFor(habit.id, numDay);
  if (pendingCells.value[cellKey] !== undefined) return pendingCells.value[cellKey];

  // 1. Direct check on habit's completed_days
  if (Array.isArray(habit.completed_days) && habit.completed_days.some(d => Number(d) === numDay)) {
    return true;
  }

  // 2. Canonical check: if another equivalent habit in our state was completed on that day
  const canonKey = getCanonicalHabitKey(habit.name);
  if (canonKey && canonicalCompletionsMap.value[canonKey]?.has(numDay)) {
    return true;
  }

  return false;
};
const isFutureDay = (day) => props.isFutureMonth || (props.isCurrentMonth && day > props.currentDay);

const storedCheckInRows = ref([]);
const storedPointsReady = ref(false);
let storedCheckInRevision = 0;

function signedInPoints() {
  return Boolean(effectiveUserId.value && effectiveUserId.value !== 'guest' && !isGuestActive.value);
}

function replaceStoredCheckIns(rows) {
  const incoming = Array.isArray(rows) ? rows : [];
  const keyOf = (row) => `${row.month_key}|${row.habit_id}|${Number(row.day)}`;
  const seen = new Set(incoming.map(keyOf));
  const pending = storedCheckInRows.value.filter((row) => row?.pending && !seen.has(keyOf(row)));
  storedCheckInRows.value = [...incoming, ...pending];
  storedPointsReady.value = true;
  latestLedgerRows = storedCheckInRows.value;
  if (signedInPoints()) refreshSignedInEarnedTotals();
}

function noteStoredCheckIn(habitId, day, points, pending = true, meta = null) {
  if (!signedInPoints()) return;
  const month = monthScope.value;
  const existing = storedCheckInRows.value.find((row) => (
    String(row.habit_id).toLowerCase() === String(habitId).toLowerCase()
    && Number(row.day) === Number(day)
    && String(row.month_key) === String(month)
  ));
  if (existing && pending && !meta) return;
  const nextPoints = points !== undefined && points !== null ? Number(points) : (existing?.points ?? 1);
  storedCheckInRows.value = [...storedCheckInRows.value.filter((row) => row !== existing), {
    ...existing,
    habit_id: existing?.habit_id ?? String(habitId),
    month_key: month,
    day: Number(day),
    points: Number.isFinite(nextPoints) ? nextPoints : 0,
    ...(meta?.completionTier !== undefined ? { completion_tier: meta.completionTier } : {}),
    ...(meta?.progressValue !== undefined ? { progress_value: meta.progressValue } : {}),
    ...(meta?.targetValue !== undefined ? { target_value: meta.targetValue } : {}),
    ...(meta?.unit !== undefined ? { unit: meta.unit } : {}),
    pending,
  }];
  latestLedgerRows = storedCheckInRows.value;
  refreshSignedInEarnedTotals();
}

function forgetStoredCheckIn(habitId, day) {
  if (!signedInPoints()) return;
  const month = monthScope.value;
  storedCheckInRows.value = storedCheckInRows.value.filter((row) => !(
    String(row.habit_id).toLowerCase() === String(habitId).toLowerCase()
    && Number(row.day) === Number(day)
    && String(row.month_key) === String(month)
  ));
  latestLedgerRows = storedCheckInRows.value;
  refreshSignedInEarnedTotals();
}

const getDayTotal = (day) => {
  const numDay = Number(day);
  if (signedInPoints() && storedPointsReady.value) {
    return dayTotalFromStoredPoints(storedCheckInRows.value, monthScope.value, numDay);
  }
  let total = 0;
  const countedCanonicalKeys = new Set();
  const countedHabitIds = new Set();

  // 1. Sum completions from visible active habits
  for (const h of (visibleHabits.value || [])) {
    if (hasCompletedDay(h, numDay)) {
      total += Number(h.points) || 1;
      const canonKey = getCanonicalHabitKey(h.name);
      if (canonKey) countedCanonicalKeys.add(canonKey);
      countedHabitIds.add(String(h.id));
    }
  }

  // 2. Also include any historical / preset-specific completions from that day not currently visible
  for (const h of (allHistoricalHabits.value || [])) {
    if (countedHabitIds.has(String(h.id))) continue;
    const canonKey = getCanonicalHabitKey(h.name);
    if (canonKey && countedCanonicalKeys.has(canonKey)) continue;

    if (Array.isArray(h.completed_days) && h.completed_days.some(d => Number(d) === numDay)) {
      total += Number(h.points) || 1;
      if (canonKey) countedCanonicalKeys.add(canonKey);
      countedHabitIds.add(String(h.id));
    }
  }

  return total;
};

const todayPoints = computed(() => getDayTotal(props.currentDay));
const todayCompletedCount = computed(() => todayScheduledHabits.value.filter(h => hasCompletedDay(h, props.currentDay)).length);
const todayDate = computed(() => new Date(props.year, props.month - 1, props.currentDay));
const todayRowKey = (habitId, day) => `${monthScope.value}|${Number(day)}|${String(habitId).toLowerCase()}`;
const todayPendingIds = computed(() => todayMutationIds(
  todayQueue.value, effectiveUserId.value, monthScope.value, props.currentDay,
));
const todayStoppedIds = computed(() => todayMutationIds(
  todayStoppedQueue.value, effectiveUserId.value, monthScope.value, props.currentDay,
));
const guestProgressRows = ref({});

function checkInRowForDay(habit, day = props.currentDay) {
  if (!habit) return null;
  const id = String(habit.id).toLowerCase();
  const numDay = Number(day);
  if (!signedInPoints()) {
    return guestProgressRows.value[`${monthScope.value}|${numDay}|${id}`] || null;
  }
  return storedCheckInRows.value.find((row) => (
    String(row.habit_id).toLowerCase() === id
    && Number(row.day) === numDay
    && String(row.month_key) === String(monthScope.value)
  )) || null;
}

const todaySavedIds = computed(() => new Set(storedCheckInRows.value
  .filter((row) => !row.pending && isKeptCheckInRow(row) && row.month_key === monthScope.value && Number(row.day) === props.currentDay)
  .map((row) => String(row.habit_id).toLowerCase())));

function todayCheckInStatus(habit) {
  const day = props.currentDay;
  if (!signedInPoints()) {
    return habit.completed_days?.some((value) => Number(value) === day) ? 'kept' : 'open';
  }
  const id = String(habit.id).toLowerCase();
  const key = todayRowKey(id, day);
  if (todayWriting.value[key]) return 'saving';
  if (todayPendingIds.value.has(id)) return 'queued';
  if (todayRejected.value[key] || todayStoppedIds.value.has(id)) return 'failed';
  const kept = storedPointsReady.value ? todaySavedIds.value.has(id) : hasCompletedDay(habit, day);
  return kept ? 'kept' : 'open';
}

const todayChecklist = computed(() => buildTodayChecklist({
  dueHabits: todayScheduledHabits.value,
  hasHabits: visibleHabits.value.length > 0,
  nextHabitId: upNextHabitInfo.value?.habit?.id,
  statusFor: todayCheckInStatus,
}));

const todayNextIsDue = computed(() => upNextHabitInfo.value?.status === 'due'
  && todayChecklist.value.nextHabitId === upNextHabitInfo.value.habit?.id);
const todayPartnerStatus = computed(() => {
  if (!isPartnerPaired.value) return '';
  if (partnerDay.value?.status === 'kept') return 'Kept';
  if (partnerDay.value?.status === 'not_yet') return 'Not yet';
  return 'Status unavailable';
});

// Milestone 4: Dynamic PWA Badging Integration
const remainingTodayHabitsCount = computed(() => {
  const sched = todayScheduledCount.value || 0;
  const comp = todayCompletedCount.value || 0;
  return Math.max(0, sched - comp);
});
useAppBadging({
  remainingCount: remainingTodayHabitsCount,
});

// ── Celebration Milestones Watcher (Dynamic Floor, Half, Full) ──
const celebratedMilestones = ref(new Set());
watch(todayPoints, (newPts, oldPts) => {
  if (props.isCurrentMonth && newPts > (oldPts || 0)) {
    const t = tierThresholds.value;
    if (newPts >= t.full && !celebratedMilestones.value.has('full')) {
      celebratedMilestones.value.add('full');
      celebratedMilestones.value.add('half');
      celebratedMilestones.value.add('floor');
      fireTierMilestone('full');
    } else if (newPts >= t.half && !celebratedMilestones.value.has('half')) {
      celebratedMilestones.value.add('half');
      celebratedMilestones.value.add('floor');
      fireTierMilestone('half');
    } else if (newPts >= t.floor && !celebratedMilestones.value.has('floor')) {
      celebratedMilestones.value.add('floor');
      fireTierMilestone('floor');
    }
  }
});

const autoProtocolTier = computed(() => {
  const pts = todayPoints.value;
  const t = tierThresholds.value;
  if (pts >= t.full) return { title: 'Full target', tier: 'Full' };
  if (pts >= t.half)  return { title: 'Half hit', tier: 'Half' };
  if (pts >= t.floor)  return { title: 'Floor safe', tier: 'Floor' };
  return { title: 'Building momentum', tier: 'Base' };
});

const monthlyTotalEarned = computed(() => {
  let total = 0;
  for (let d = 1; d <= props.monthDays; d++) {
    total += getDayTotal(d);
  }
  return total;
});

const rewardBalanceFromServer = ref(null);
const rewardEarnedFromServer = ref(null);
const rewardSpentFromServer = ref(null);
const rewardFavoriteSavingId = ref('');
const lastClaimedReward = ref(null);
const rewardNudgeSeenBalance = ref(null);
const serverSundaySummary = ref(null);

const reviewDate = computed(() => {
  if (props.today) return props.today;
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
});

const monthReviewCheckIns = computed(() => storedPointsReady.value
  ? storedCheckInRows.value.filter(isKeptCheckInRow).map((row) => ({
    habit_id: row.habit_id,
    completed_on: `${row.month_key}-${String(row.day).padStart(2, '0')}`,
    completion_tier: row.completion_tier || 'full',
  }))
  : checkInsFromHabits(localHabits.value, props.year, props.month));

const sundayReviewCheckIns = computed(() => [
  ...monthReviewCheckIns.value,
  ...lifetimeLedgerRows.value
    .filter((row) => row.month_key !== monthScope.value && isKeptCheckInRow(row))
    .map((row) => ({
      habit_id: row.habit_id,
      completed_on: `${row.month_key}-${String(row.day).padStart(2, '0')}`,
      completion_tier: row.completion_tier || 'full',
    })),
]);

const localSundaySummary = computed(() => summarizeSundayReview({
  today: reviewDate.value,
  habits: visibleHabits.value,
  history: habitScheduleHistory.value,
  checkIns: sundayReviewCheckIns.value,
  weekStart: weekStart.value,
}));

const sundayWeekHabits = computed(() => summarizeWeekByHabit({
  today: reviewDate.value,
  habits: visibleHabits.value,
  history: habitScheduleHistory.value,
  checkIns: sundayReviewCheckIns.value,
  weekStart: weekStart.value,
}));

const sundaySummary = computed(() => (
  serverSundaySummary.value?.week_end === reviewDate.value
  && (!serverSundaySummary.value?.week_start_day || serverSundaySummary.value.week_start_day === weekStart.value)
    ? serverSundaySummary.value
    : localSundaySummary.value
));

const sundayWeekDays = computed(() => (
  Array.isArray(sundaySummary.value?.days) && sundaySummary.value.days.length === 7
    ? sundaySummary.value.days
    : (localSundaySummary.value?.days || [])
));

const sundayShareText = computed(() => sundaySummary.value.share_text);

const applyRewardPayload = (data) => {
  if (!data || data.balance === undefined) return;
  rewardBalanceFromServer.value = Number(data.balance) || 0;
  if (data.earned !== undefined) rewardEarnedFromServer.value = Number(data.earned) || 0;
  if (data.spent !== undefined) rewardSpentFromServer.value = Number(data.spent) || 0;
  if (Array.isArray(data.rewards)) {
    rewards.value = data.rewards.map((reward) => ({
      id: reward.id,
      item: reward.name,
      cost: Number(reward.cost_points) || 0,
      is_favorite: Boolean(reward.is_favorite),
      kind: reward.kind === 'rest' || reward.kind === 'active' ? reward.kind : null,
    }));
  }
  if (Array.isArray(data.redemptions)) {
    const catalogNames = new Map(rewards.value.map(({ id, item }) => [id, item]));
    rewardLedger.value = data.redemptions.map((entry) => ({
      id: entry.id,
      reward_id: entry.reward_id,
      item: entry.reward_name || catalogNames.get(entry.reward_id),
      cost: Number(entry.cost_points) || 0,
      claimed_at: entry.redeemed_at,
    }));
  }
};

const saveRewardCatalogToServer = async (catalog) => {
  const rewardsPayload = (catalog || [])
    .filter((reward) => reward?.item && String(reward.item).trim())
    .map((reward) => ({
      id: reward.id,
      name: String(reward.item).trim(),
      cost: Math.max(1, Number(reward.cost) || 1),
      is_favorite: Boolean(reward.is_favorite),
    }));
  const data = await callLocalApi('/api/rewards', 'POST', { rewards: rewardsPayload }, { returnError: true });
  if (data && data.balance !== undefined && !data.error) {
    applyRewardPayload(data);
    return data;
  }
  return null;
};

const refreshRewardAccount = async () => {
  if (isGuestActive.value) return;
  const data = await callLocalApi('/api/rewards', 'GET', null, { returnError: true });
  if (!data || data.error || data.balance === undefined) return;
  applyRewardPayload(data);
};

const refreshSundayReview = async () => {
  if (isGuestActive.value) return;
  const date = reviewDate.value;
  const revision = storedCheckInRevision;
  const schedule = habitScheduleHistory.value;
  const data = await callLocalApi(`/api/sunday-review?date=${date}`, 'GET', null, { returnError: true });
  if (date !== reviewDate.value || revision !== storedCheckInRevision || schedule !== habitScheduleHistory.value) return;
  if (data?.week_end === date && Number.isFinite(data.open_slots) && Number.isFinite(data.completed_slots)) {
    serverSundaySummary.value = {
      title: data.title || '',
      week_start: data.week_start || '',
      week_start_day: data.week_start_day || weekStart.value,
      week_end: data.week_end || '',
      completed_slots: Number(data.completed_slots) || 0,
      scheduled_completed_slots: Number(data.scheduled_completed_slots ?? data.completed_slots) || 0,
      unknown_schedule_days: Number(data.unknown_schedule_days) || 0,
      open_slots: data.open_slots,
      missed_slots: Number(data.missed_slots) || 0,
      streak: Number(data.streak) || 0,
      days: Array.isArray(data.days) ? data.days : [],
      weekly_goals: Array.isArray(data.weekly_goals) ? data.weekly_goals : [],
      last_week: data.last_week && typeof data.last_week === 'object' ? data.last_week : null,
      habit_comparisons: data.habit_comparisons && typeof data.habit_comparisons === 'object' ? data.habit_comparisons : {},
      share_text: data.share_text || '',
    };
  }
};

watch([shellTab, reviewDate], ([tab]) => {
  if (tab === 'review') void refreshSundayReview();
});

const availableWallet = computed(() => {
  if (!isGuestActive.value && rewardBalanceFromServer.value !== null) {
    return rewardBalanceFromServer.value;
  }
  const totalEarned = earnedBeforeCurrentMonth.value + monthlyTotalEarned.value;
  const currentMonthRedeemed = (rewardLedger.value || []).reduce((sum, r) => sum + (Number(r.cost) || 0), 0);
  const totalRedeemed = redeemedBeforeCurrentMonth.value + currentMonthRedeemed;
  return Math.max(0, totalEarned - totalRedeemed);
});

const totalPointsEarned = computed(() => {
  if (!isGuestActive.value && rewardEarnedFromServer.value !== null) {
    return rewardEarnedFromServer.value;
  }
  return Math.max(0, earnedBeforeCurrentMonth.value + monthlyTotalEarned.value);
});

const totalPointsSpent = computed(() => {
  if (!isGuestActive.value && rewardSpentFromServer.value !== null) {
    return rewardSpentFromServer.value;
  }
  const currentMonthRedeemed = (rewardLedger.value || []).reduce((sum, r) => sum + (Number(r.cost) || 0), 0);
  return Math.max(0, redeemedBeforeCurrentMonth.value + currentMonthRedeemed);
});

const affordableRewardsCount = computed(() => (
  (rewards.value || []).filter((r) => availableWallet.value >= (Number(r.cost) || 0)).length
));

const rewardNudgeStorageKey = () => `habuilt_reward_nudge_seen:${isGuestActive.value ? 'guest' : (effectiveUserId.value || 'anon')}`;

const readRewardNudgeSeen = () => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(rewardNudgeStorageKey());
    if (raw === null || raw === '') return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

const writeRewardNudgeSeen = (value) => {
  rewardNudgeSeenBalance.value = value;
  if (typeof window === 'undefined') return;
  try {
    if (value === null || value === undefined) window.localStorage.removeItem(rewardNudgeStorageKey());
    else window.localStorage.setItem(rewardNudgeStorageKey(), String(value));
  } catch { /* ignore quota errors */ }
};

const showRewardReadyNudge = computed(() => shouldShowRewardReadyNudge({
  affordableCount: affordableRewardsCount.value,
  availableWallet: availableWallet.value,
  seenBalance: rewardNudgeSeenBalance.value,
  isOnRewardsTab: shellTab.value === 'rewards',
}));

watch([() => isGuestActive.value, () => effectiveUserId.value], () => {
  rewardNudgeSeenBalance.value = readRewardNudgeSeen();
}, { immediate: true });

watch([shellTab, availableWallet], ([tab, wallet]) => {
  if (tab === 'rewards') {
    writeRewardNudgeSeen(wallet);
  }
});

// Streaks & Grade
const systemStreak = computed(() => {
  let current = 0;
  let best = 0;
  let temp = 0;
  const maxDay = props.isCurrentMonth ? props.currentDay : props.monthDays;
  for (let d = 1; d <= maxDay; d++) {
    const pts = getDayTotal(d);
    if (pts > 0) {
      temp++;
      if (temp > best) best = temp;
    } else {
      temp = 0;
    }
  }
  const todayDone = getDayTotal(maxDay) > 0;
  const startDay = (props.isCurrentMonth && !todayDone) ? maxDay - 1 : maxDay;
  for (let d = startDay; d >= 1; d--) {
    if (getDayTotal(d) > 0) current++;
    else break;
  }
  return { current, best: Math.max(best, current) };
});

function ensureTodayMonth() {
  if (shellTab.value !== 'today' || props.isCurrentMonth) return;
  const now = new Date();
  emit('navigate-month', { month: now.getMonth() + 1, year: now.getFullYear() });
}

watch([shellTab, () => props.today], ensureTodayMonth);

watch(shellTab, async (tab) => {
  if (tab !== 'insights') showAdherence.value = false;
  await nextTick();
  syncCalmTabPill(false);
  animateShell(shellFlow.value);
});

const consistencyScore = computed(() => {
  const daysEvaluated = props.isCurrentMonth ? props.currentDay : props.monthDays;
  if (daysEvaluated === 0) return 0;
  let totalScore = 0;
  const t = tierThresholds.value;
  for (let d = 1; d <= daysEvaluated; d++) {
    const pts = getDayTotal(d);
    if (pts >= t.full) totalScore += 100;      // Full Protocol
    else if (pts >= t.half) totalScore += 75;   // Half Protocol
    else if (pts >= t.floor) totalScore += 50;  // Floor Protocol (protected)
    else if (pts > 0) totalScore += 25;
  }
  return Math.min(100, Math.round(totalScore / daysEvaluated));
});

const consistencyGrade = computed(() => ({
  grade: '',
  letter: '',
  class: '',
  text: 'Your check-ins',
}));

const performanceGrade = computed(() => consistencyGrade.value);

// XP & Level (Total Lifetime XP across all historical and current months)
const totalXP = computed(() => (earnedBeforeCurrentMonth.value + monthlyTotalEarned.value) * 10);
const levelData = computed(() => {
  const xp = totalXP.value;
  const level = Math.floor(xp / 500) + 1;
  const xpInLevel = xp % 500;
  const xpForNext = 500;
  const levelPct = Math.round((xpInLevel / xpForNext) * 100);
  return { level, xpInLevel, xpForNext, levelPct };
});
const levelTitle = computed(() => {
  const lv = levelData.value.level;
  if (lv >= 10) return 'Long run';
  if (lv >= 7) return 'Practiced';
  if (lv >= 5) return 'Steady';
  if (lv >= 3) return 'Focused';
  return 'Starting';
});

// Heatmap Data
const heatmapData = computed(() => {
  const keptByDate = new Map();
  for (const row of monthReviewCheckIns.value) {
    if (!keptByDate.has(row.completed_on)) keptByDate.set(row.completed_on, new Set());
    keptByDate.get(row.completed_on).add(String(row.habit_id));
  }
  return days.value.map(day => {
    const key = `${monthScope.value}-${String(day).padStart(2, '0')}`;
    const date = new Date(props.year, props.month - 1, day);
    const definitions = scheduleDefinitionsOnDate(key, reviewDate.value, visibleHabits.value, habitScheduleHistory.value);
    const counts = checkInDayCounts(date, definitions, keptByDate.get(key) ?? new Set());
    const points = getDayTotal(day);
    const pct = counts.scheduled > 0 ? Math.round((counts.scheduledCompleted / counts.scheduled) * 100) : 0;
    let level = 0;
    if (pct > 75) level = 4;
    else if (pct > 50) level = 3;
    else if (pct > 25) level = 2;
    else if (pct > 0) level = 1;
    return {
      day,
      ...counts,
      total: counts.scheduled,
      points,
      pct,
      level,
      isToday: props.isCurrentMonth && day === props.currentDay,
      isFuture: isFutureDay(day),
    };
  });
});
const hoveredHeatmapDay = ref(null);
const hoveredHeatmapCell = computed(() => {
  if (!hoveredHeatmapDay.value) return null;
  return heatmapData.value.find(c => c.day === hoveredHeatmapDay.value) || null;
});

// Milestone Badges
const milestoneBadges = computed(() => [
  { id: 'first_step', label: 'First Step', desc: 'Earn 100 XP', threshold: 100, earned: totalXP.value >= 100 },
  { id: 'bronze_habits', label: 'Bronze Builder', desc: 'Earn 500 XP', threshold: 500, earned: totalXP.value >= 500 },
  { id: 'silver_master', label: 'Silver Habitier', desc: 'Earn 1500 XP', threshold: 1500, earned: totalXP.value >= 1500 },
  { id: 'gold_architect', label: 'Gold Architect', desc: 'Earn 3000 XP', threshold: 3000, earned: totalXP.value >= 3000 },
  { id: 'diamond_legend', label: 'Diamond Legend', desc: 'Earn 5000 XP', threshold: 5000, earned: totalXP.value >= 5000 },
]);

// Top Streaks
const habitStreaks = computed(() => {
  return visibleHabits.value.map(h => {
    let current = 0;
    const maxDay = props.isCurrentMonth ? props.currentDay : props.monthDays;
    const todayDone = hasCompletedDay(h, maxDay);
    const startDay = (props.isCurrentMonth && !todayDone) ? maxDay - 1 : maxDay;
    for (let d = startDay; d >= 1; d--) {
      if (hasCompletedDay(h, d)) current++;
      else break;
    }
    return { id: h.id, name: h.name, current };
  }).sort((a, b) => b.current - a.current);
});

// Day Type & Greetings
const currentDayType = computed({
  get: () => progressiveSettings.value.dayType || 'full',
  set: (val) => {
    progressiveSettings.value.dayType = val;
    saveState();
  },
});
const setDayType = (type) => {
  currentDayType.value = type;
  if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(10);
};

const timeGreeting = computed(() => {
  const now = currentClock.value;
  const h = now.getHours();
  let salute = 'Good morning';
  if (h >= 12 && h < 17) salute = 'Good afternoon';
  else if (h >= 17) salute = 'Good evening';
  const name = displayName.value;
  const quote = "Keep today's list.";
  return { salute, name, quote };
});



function applyLocalHabitCompletion(habit, numDay, nextDone, matchAliases = true, syncLedger = true) {
  if (!localHabits.value || localHabits.value.length === 0) {
    localHabits.value = fallbackHabits.value.map(h => ({ ...h, completed_days: [] }));
  }

  const canonKey = getCanonicalHabitKey(habit.name);
  const matchesHabit = (row) => String(row.id) === String(habit.id)
    || (matchAliases && canonKey && getCanonicalHabitKey(row.name) === canonKey);

  // 1. Update localHabits (both matching ID and canonical equivalents)
  localHabits.value = localHabits.value.map(h => {
    if (matchesHabit(h)) {
      const cd = Array.isArray(h.completed_days) ? h.completed_days.map(Number) : [];
      let newCd = cd.filter(d => d !== numDay);
      if (nextDone) newCd.push(numDay);
      return { ...h, completed_days: newCd };
    }
    return h;
  });

  // 2. Synchronize allHistoricalHabits
  let histFound = false;
  allHistoricalHabits.value = (allHistoricalHabits.value || []).map(h => {
    if (matchesHabit(h)) {
      histFound = true;
      const cd = Array.isArray(h.completed_days) ? h.completed_days.map(Number) : [];
      let newCd = cd.filter(d => d !== numDay);
      if (nextDone) newCd.push(numDay);
      return { ...h, completed_days: newCd };
    }
    return h;
  });

  if (!histFound && nextDone) {
    allHistoricalHabits.value.push({
      id: habit.id,
      name: habit.name,
      points: Number(habit.points) || 1,
      completed_days: [numDay],
      canonicalKey: canonKey,
    });
  }

  saveState();
  if (syncLedger) {
    if (nextDone) noteStoredCheckIn(habit.id, numDay, habit.points || 1);
    else forgetStoredCheckIn(habit.id, numDay);
  }
  syncDueNowNotification?.();
  updateOfflineQueueCount();
}

// Toggle a check-in through the existing guest, API and offline paths.
const toggleHabitForDay = async (habit, day, isUndo = false, requestedState = null) => {
  if (!habit) return;
  const numDay = Number(day || mobileDay.value || props.currentDay || new Date().getDate());

  if (isFutureDay(numDay)) {
    mobileGoToday();
    showToast(`Switched to today (${mobileDayLabel.value}). Tap to mark "${habit.name}" done.`, 3000);
    if (typeof navigator !== 'undefined') navigator.vibrate?.(20);
    return false;
  }

  const isCurrentlyDone = hasCompletedDay(habit, numDay);
  const nextDone = requestedState ?? !isCurrentlyDone;
  const canonKey = getCanonicalHabitKey(habit.name);
  applyLocalHabitCompletion(habit, numDay, nextDone, requestedState === null);
  if (!nextDone) {
    cancelStackFollowUpForParentOrChild(habit, numDay);
  } else if (habit.afterHabitId) {
    clearStackHandoffForHabit(habit.id);
    const dk = `${props.year}-${String(props.month).padStart(2, '0')}-${String(numDay).padStart(2, '0')}`;
    void cancelFollowUpReminder?.({ parentId: String(habit.afterHabitId), childId: String(habit.id), dateKey: dk });
  }

  const signedIn = effectiveUserId.value && effectiveUserId.value !== 'guest';
  const offerUndo = () => {
    if (isUndo) return;
    triggerUndoToast({
      habitId: habit.id,
      habitName: habit.name,
      day: numDay,
      wasDone: isCurrentlyDone,
      points: habit.points || 1,
    });
  };

  if (!signedIn) {
    if (nextDone && !isCurrentlyDone) {
      triggerStackFollowUp(habit, numDay, 'full');
    }
    offerUndo();
  } else {
    const checkInDate = `${props.year}-${String(props.month).padStart(2, '0')}-${String(numDay).padStart(2, '0')}`;
    if (nextDone) {
      const saved = await recordHabitCheckIn({
        userId: effectiveUserId.value,
        habitId: habit.id,
        habitName: habit.name,
        monthKey: monthScope.value,
        day: numDay,
        completedOn: checkInDate,
        canonicalKey: canonKey,
        source: 'web',
      });
      if (saved && typeof saved === 'object' && saved.rejected) {
        cancelStackFollowUpForParentOrChild(habit, numDay);
        return false;
      }
      if (!isCurrentlyDone) {
        triggerStackFollowUp(habit, numDay, 'full');
      }
      offerUndo();

    } else {
      await removeHabitCheckIn({
        userId: effectiveUserId.value,
        habitId: habit.id,
        monthKey: monthScope.value,
        day: numDay,
      });
      offerUndo();
    }
  }

  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    try {
      navigator.vibrate([12]);
    } catch (_) {}
  }
  return true;
};

const toggleTodayHabit = async (habit) => {
  if (!props.isCurrentMonth) return;
  const day = props.currentDay;
  const key = todayRowKey(habit.id, day);
  const status = todayCheckInStatus(habit);
  if (status === 'saving' || status === 'queued') return;

  const stopped = todayStoppedQueue.value.filter(({ type, payload }) => (
    (type === 'INSERT' || type === 'DELETE')
    && payload?.userId === effectiveUserId.value
    && `${payload.monthKey}|${Number(payload.day)}|${String(payload.habitId).toLowerCase()}` === key
  ));
  const kept = stopped.length > 0 ? stopped.at(-1).type === 'INSERT' : status !== 'kept';
  delete todayRejected.value[key];
  todayWriting.value[key] = true;
  try {
    if (!props.isCurrentMonth || props.currentDay !== day || todayRowKey(habit.id, day) !== key) return;
    if (stopped.length > 0) {
      const ids = new Set(stopped.map(({ id }) => id));
      syncEngine.saveDeadLetters(syncEngine.getDeadLetters().filter(({ id }) => !ids.has(id)));
    }
    await toggleHabitForDay(habit, day, true, kept);
  } finally {
    delete todayWriting.value[key];
  }
};

const logHabitProgress = async (habit, day, { progressValue = null, completionTier = 'full', points = null } = {}) => {
  if (!habit) return;
  const numDay = Number(day || mobileDay.value || props.currentDay || new Date().getDate());
  if (isFutureDay(numDay)) {
    mobileGoToday();
    showToast(`Switched to today (${mobileDayLabel.value}).`, 2500);
    return;
  }

  const isKept = completionTier !== 'partial';
  const wasKeptBefore = hasCompletedDay(habit, numDay);
  const rowKey = `${monthScope.value}|${numDay}|${String(habit.id).toLowerCase()}`;
  const checkInDate = `${props.year}-${String(props.month).padStart(2, '0')}-${String(numDay).padStart(2, '0')}`;
  const meta = {
    completionTier,
    progressValue,
    targetValue: habit.targetValue ?? null,
    unit: habit.unit ?? null,
  };
  const fallbackPts = isKept ? (Number.isFinite(Number(points)) ? Number(points) : (Number(habit.points) || 1)) : 0;

  if (!signedInPoints()) {
    guestProgressRows.value = {
      ...guestProgressRows.value,
      [rowKey]: {
        habit_id: String(habit.id),
        month_key: monthScope.value,
        day: numDay,
        points: fallbackPts,
        completion_tier: completionTier,
        progress_value: progressValue,
        target_value: habit.targetValue ?? null,
        unit: habit.unit ?? null,
      },
    };
    applyLocalHabitCompletion(habit, numDay, isKept, false);
    if (isKept && !wasKeptBefore) {
      triggerStackFollowUp(habit, numDay, completionTier);
    }
    if (completionTier === 'floor') showToast(`Floor kept (${fallbackPts} ${fallbackPts === 1 ? 'pt' : 'pts'}).`, 2200);
    else if (completionTier === 'partial' && progressValue != null) {
      showToast(`Logged ${formatProgressValue(progressValue)}${habit.unit ? ` ${habit.unit}` : ''}.`, 1800);
    }
    return;
  }

  const key = todayRowKey(habit.id, numDay);
  todayWriting.value[key] = true;
  try {
    applyLocalHabitCompletion(habit, numDay, isKept, false, false);
    noteStoredCheckIn(habit.id, numDay, fallbackPts, true, meta);
    const saved = await recordHabitCheckIn({
      userId: effectiveUserId.value,
      habitId: habit.id,
      habitName: habit.name,
      monthKey: monthScope.value,
      day: numDay,
      completedOn: checkInDate,
      canonicalKey: getCanonicalHabitKey(habit.name),
      source: 'web',
      progressValue,
      completionTier,
    });
    if (saved === true) {
      if (isKept && !wasKeptBefore) {
        triggerStackFollowUp(habit, numDay, completionTier);
      }
      if (completionTier === 'floor') showToast(`Floor kept (+${fallbackPts} ${fallbackPts === 1 ? 'pt' : 'pts'}).`, 2200);
      else if (completionTier === 'partial' && progressValue != null) {
        showToast(`Saved ${formatProgressValue(progressValue)}${habit.unit ? ` ${habit.unit}` : ''}.`, 1800);
      }
    }
  } finally {
    delete todayWriting.value[key];
  }
};

const handleStepHabitProgress = (habit, day = props.currentDay) => {
  const next = resolveSteppedCheckIn(habit, checkInRowForDay(habit, day));
  return logHabitProgress(habit, day, next);
};

const handleLogHabitFloor = (habit, day = props.currentDay) => {
  const next = resolveFloorCheckIn(habit);
  return logHabitProgress(habit, day, next);
};

const handleLogHabitFull = (habit, day = props.currentDay) => {
  const next = resolveFullCheckIn(habit);
  return logHabitProgress(habit, day, next);
};

const stackHandoff = ref(null);
const habitsByIdMap = computed(() => new Map((localHabits.value || []).filter((h) => h && h.id != null).map((h) => [String(h.id), h])));

const stackAnchorFor = (habit, day = props.currentDay) => {
  const numDay = Number(day || props.currentDay);
  const dateKey = `${props.year}-${String(props.month).padStart(2, '0')}-${String(numDay).padStart(2, '0')}`;
  const dayDate = new Date(props.year, props.month - 1, numDay);
  return resolveStackAnchorMeta(habit, habitsByIdMap.value, {
    dateKey,
    isParentKept: (parent) => hasCompletedDay(parent, numDay),
    isParentDue: (parent) => isHabitDueOnDate(parent, dayDate, visibleHabits.value, [], weekStart.value),
  });
};

const clearStackHandoffForHabit = (habitId) => {
  if (stackHandoff.value && String(stackHandoff.value.childHabit?.id) === String(habitId)) {
    stackHandoff.value = null;
  }
  if (stackHandoff.value && String(stackHandoff.value.parentId) === String(habitId)) {
    stackHandoff.value = null;
  }
};

const triggerStackFollowUp = (parentHabit, day, tier = 'full') => {
  if (!parentHabit || !props.isCurrentMonth || Number(day) !== Number(props.currentDay)) return;
  if (String(tier || 'full').toLowerCase() === 'partial') return;
  const dateKey = `${props.year}-${String(props.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const dayDate = new Date(props.year, props.month - 1, Number(day));
  const children = eligibleFollowUpChildren({
    habits: visibleHabits.value,
    parentHabitId: parentHabit.id,
    dateKey,
    isDue: (child) => isHabitDueOnDate(child, dayDate, visibleHabits.value, sundayReviewCheckIns.value, weekStart.value),
    isKept: (child) => hasCompletedDay(child, Number(day)),
  });
  if (!children.length) return;
  const nextChild = children[0];
  const parentName = String(parentHabit.name || '').replace(/^\d{1,2}:\d{2}\s+(?=\S)/, '').trim() || 'Habit';
  stackHandoff.value = {
    parentId: String(parentHabit.id),
    parentName,
    childHabit: nextChild,
    moreCount: Math.max(0, children.length - 1),
    dateKey,
  };
  const nextTitle = String(nextChild.name || '').replace(/^\d{1,2}:\d{2}\s+(?=\S)/, '').trim() || 'Habit';
  if (shellTab.value !== 'today') {
    showToast(`Next up in stack: ${nextTitle}`);
  }
  for (const child of children) {
    const delay = normalizeFollowUpDelay(child.followUpDelayMinutes);
    if (delay !== null) {
      void scheduleFollowUpReminder?.({
        parentId: String(parentHabit.id),
        childHabit: child,
        delayMinutes: delay,
        dateKey,
      });
    }
  }
};

const cancelStackFollowUpForParentOrChild = (habit, day) => {
  if (!habit) return;
  const dateKey = `${props.year}-${String(props.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  clearStackHandoffForHabit(habit.id);
  if (habit.afterHabitId) {
    void cancelFollowUpReminder?.({ parentId: String(habit.afterHabitId), childId: String(habit.id), dateKey });
  }
  for (const child of visibleHabits.value || []) {
    if (String(child?.afterHabitId || '') === String(habit.id)) {
      void cancelFollowUpReminder?.({ parentId: String(habit.id), childId: String(child.id), dateKey });
    }
  }
};

const handleStartStackedHabit = async (childHabit) => {
  if (!childHabit?.id) return;
  const targetId = String(childHabit.id);
  stackHandoff.value = null;
  await nextTick();
  const el = document.querySelector(`[data-habit-id="${CSS.escape ? CSS.escape(targetId) : targetId}"] [data-today-check-in]`);
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.focus();
  }
};

const handleCheckInSaved = (event) => {
  const { userId, habitId, monthKey, day, kept, points, completionTier, progressValue, targetValue, unit } = event.detail;
  if (userId !== effectiveUserId.value || monthKey !== monthScope.value) return;
  storedCheckInRevision += 1;
  delete todayRejected.value[todayRowKey(habitId, day)];
  const target = localHabits.value.find(h => String(h.id).toLowerCase() === String(habitId).toLowerCase());
  const wasKeptBefore = target ? hasCompletedDay(target, day) : false;
  if (completionTier === 'partial') {
    noteStoredCheckIn(habitId, day, 0, false, { completionTier, progressValue, targetValue, unit });
    if (target) applyLocalHabitCompletion(target, day, false, false, false);
  } else if (kept) {
    noteStoredCheckIn(habitId, day, points, false, completionTier ? { completionTier, progressValue, targetValue, unit } : null);
    if (target && !wasKeptBefore) applyLocalHabitCompletion(target, day, true, false, false);
    if (target) {
      clearStackHandoffForHabit(target.id);
      if (target.afterHabitId) {
        const dk = `${props.year}-${String(props.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        void cancelFollowUpReminder?.({ parentId: String(target.afterHabitId), childId: String(target.id), dateKey: dk });
      }
    }
  } else {
    forgetStoredCheckIn(habitId, day);
    if (target) cancelStackFollowUpForParentOrChild(target, day);
  }
  if (shellTab.value === 'review') void refreshSundayReview();
};

const handleCheckInRejected = (event) => {
  const detail = event?.detail || {};
  if (detail.userId !== effectiveUserId.value || detail.monthKey !== monthScope.value) return;
  storedCheckInRevision += 1;
  todayRejected.value[todayRowKey(detail.habitId, detail.day)] = true;
  if (
    undoToastAction.value
    && String(undoToastAction.value.habitId) === String(detail.habitId)
    && Number(undoToastAction.value.day) === Number(detail.day)
  ) {
    undoToastAction.value = null;
    if (undoToastTimeoutId) clearTimeout(undoToastTimeoutId);
  }
  const habit = (localHabits.value || []).find((row) => String(row.id) === String(detail.habitId));
  if (habit && hasCompletedDay(habit, detail.day)) {
    applyLocalHabitCompletion(habit, Number(detail.day), false, false);
  } else {
    forgetStoredCheckIn(detail.habitId, detail.day);
  }
  if (habit) cancelStackFollowUpForParentOrChild(habit, Number(detail.day));
  showToast('That habit is not on the saved list. The check-in was removed.');
};

if (typeof window !== 'undefined') {
  window.addEventListener(CHECK_IN_REJECTED_EVENT, handleCheckInRejected);
  window.addEventListener(CHECK_IN_SAVED_EVENT, handleCheckInSaved);
}

// Notification check-ins use the same owned-list mutation and confirmation path as Today.
const markHabitCompletedDirectly = async (habitId, day) => {
  const target = visibleHabits.value.find(habit => String(habit.id) === String(habitId));
  const numDay = Number(day);
  if (!target || !Number.isInteger(numDay) || numDay < 1 || isFutureDay(numDay) || !props.isCurrentMonth) return false;
  if (hasCompletedDay(target, numDay)) return true;
  return toggleHabitForDay(target, numDay, true, true);
};

// ── Milestone 3: 1-Tap Batch Routine Quick Action ──
const handleBatchCompleteSlot = async (group) => {
  if (!group || !group.habits || group.habits.length === 0) return;
  const targetDay = Number(mobileDay.value || props.currentDay || new Date().getDate());
  const label = group.meta?.label || group.label || 'this group';
  const pendingInSlot = group.habits.filter(h => !hasCompletedDay(h, targetDay));

  if (pendingInSlot.length === 0) {
    showToast(`All habits in ${label} are already kept.`);
    return;
  }

  const results = await Promise.all(pendingInSlot.map((habit) => toggleHabitForDay(habit, targetDay)));
  const kept = results.filter(Boolean).length;
  if (kept === 0) return;
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate([40, 80, 40, 80]);
  }
  showToast(kept === 1
    ? `Marked 1 habit in ${label} kept.`
    : `Marked ${kept} habits in ${label} kept.`);
};

// ── Milestone 3: Biometric & Metabolic Journaling Handlers ──
const handleUpdateBiomarkers = (updatedBio) => {
  biomarkersState.value = { ...biomarkersState.value, ...updatedBio };
  debouncedSaveState();
  showToast('Today\'s note saved.');

  if (effectiveUserId.value && effectiveUserId.value !== 'guest') {
    const todayDate = new Date();
    const todayIso = `${todayDate.getFullYear()}-${String(todayDate.getMonth() + 1).padStart(2, '0')}-${String(todayDate.getDate()).padStart(2, '0')}`;
    saveUserBiomarker({
      userId: effectiveUserId.value,
      logDate: todayIso,
      stiffnessMinutes: updatedBio.stiffnessMin !== undefined ? updatedBio.stiffnessMin : biomarkersState.value.stiffnessMin,
      hydrationMl: hydrationMlState.value,
      energyLevel: updatedBio.energyRating !== undefined ? updatedBio.energyRating : biomarkersState.value.energyRating,
      notes: updatedBio.note !== undefined ? updatedBio.note : biomarkersState.value.note,
    });
  }
};

const handleUpdateHydration = (amountMl) => {
  hydrationMlState.value = amountMl;
  debouncedSaveState();

  if (effectiveUserId.value && effectiveUserId.value !== 'guest') {
    const todayDate = new Date();
    const todayIso = `${todayDate.getFullYear()}-${String(todayDate.getMonth() + 1).padStart(2, '0')}-${String(todayDate.getDate()).padStart(2, '0')}`;
    saveUserBiomarker({
      userId: effectiveUserId.value,
      logDate: todayIso,
      stiffnessMinutes: biomarkersState.value.stiffnessMin,
      hydrationMl: amountMl,
      energyLevel: biomarkersState.value.energyRating,
      notes: biomarkersState.value.note,
    });
  }
};

// ── Milestone 3: Data Portability & Backup Restore Handler ──
const handleRestoreData = async ({ base, habits }) => {
  if (habitEditSaving.value) return;
  importFeedback.value = '';
  if (habitEditRecord.value) {
    importFeedback.value = 'Finish your pending habit edit before importing this file.';
    return;
  }
  const saved = editDefinitions(habitsReadyToSave());
  if (!sameEditDefinitions(base, saved)) {
    importFeedback.value = 'Your habit list changed. Choose the file again to refresh the preview.';
    return;
  }
  try {
    const next = editDefinitions(habits);
    const submitted = await submitHabitEdit({ base: saved, next, recovering: false });
    if (!submitted) {
      importFeedback.value = 'Couldn’t start the import. Check for a pending habit edit and try again.';
      return;
    }
    isDataBackupModalOpen.value = false;
    if (habitEditRecord.value) showHabitEditNotice();
    else if (sameEditDefinitions(saved, next)) showToast('Your habit list already matches this file.');
    else showToast('Habits imported.');
  } catch (err) {
    console.error('Failed to apply restored data:', err);
    importFeedback.value = 'Couldn’t import habits. Try again.';
  }
};

// Circadian Day Type Cycling Engine (Home, Office Mon/Mid/Fri, Flat, Travel, Rest)
const cycleDayType = () => {
  const nextType = getNextDayType(dayType.value);
  dayType.value = nextType;
  // Re-apply state seamlessly with new fallback preset while PRESERVING all completed_days and historical data
  applyLoadedState({
    habits: localHabits.value,
    allHistoricalHabits: allHistoricalHabits.value,
    dayType: nextType,
  }, false);
  saveState();
  syncDueNowNotification?.();
  const label = getDayTypeLabel(nextType);
  const detail = isOfficeDay(nextType) ? ' (Office day)' : '';
  showToast(`${label}${detail} is the day type.`);
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate(20);
  }
};
const toggleTravelMode = cycleDayType; // Backward-compatible alias

const readLocalReminderPreferences = (ownerId) => {
  if (typeof localStorage === 'undefined') return defaultReminderPreferences();
  try {
    const raw = localStorage.getItem(`habuilt.reminder_preferences.${ownerId || 'guest'}`);
    return normalizeReminderPreferences(raw ? JSON.parse(raw) : null);
  } catch {
    return defaultReminderPreferences();
  }
};

const writeLocalReminderPreferences = (ownerId, prefs) => {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      `habuilt.reminder_preferences.${ownerId || 'guest'}`,
      JSON.stringify(normalizeReminderPreferences(prefs)),
    );
  } catch { /* storage optional */ }
};

const reminderPreferences = ref(readLocalReminderPreferences(effectiveUserId.value));
const reminderPrefsSaving = ref(false);
const reminderPrefsError = ref('');

watch(effectiveUserId, (ownerId) => {
  reminderPreferences.value = readLocalReminderPreferences(ownerId);
});

// ── PWA Due Now Notification & Background 1-Tap Action Hook ──
const {
  isSupported: notificationsSupported,
  isNative: isNativeNotifications,
  deviceEnvironment: reminderDeviceEnvironment,
  isIosSafariTab: reminderIosInstallNeeded,
  permissionState: notificationPermission,
  exactAlarmState,
  notificationsEnabled: dueNowNotificationsEnabled,
  webPushState,
  syncWebPushConfig,
  toggleWebPush,
  snoozeReminder,
  scheduleFollowUpReminder,
  cancelFollowUpReminder,
  recheckPermission: recheckNotificationPermission,
  openExactAlarmSettings,
  armSavedSchedule,
  scheduleDailyHabitAlerts,
  toggleNotifications: toggleDueNowNotifications,
  sendTestNotification,
  syncDueNowNotification,
  dismissDueNowNotification,
  drainQueuedCompletions,
} = useDueNowNotifications({
  upNextHabitInfo,
  habits: visibleHabits,
  currentDay: computed(() => props.currentDay),
  isCurrentMonth: computed(() => props.isCurrentMonth),
  hasCompletedDay,
  onCompleteHabit: markHabitCompletedDirectly,
  onRemoteCompletion: () => syncCloudState(true),
  habitTimeSchedule,
  reminderPreferences,
  userId: effectiveUserId,
  onPreferencesLoaded: (prefs) => {
    if (reminderPrefsSaving.value) return;
    const normalized = normalizeReminderPreferences(prefs);
    reminderPreferences.value = normalized;
    writeLocalReminderPreferences(effectiveUserId.value, normalized);
  },
});

const handleToggleWebPush = async () => {
  const active = await toggleWebPush();
  if (webPushState.error) {
    showToast(webPushState.error);
  } else if (active) {
    showToast('Background Web Push enabled on this browser.');
  } else {
    showToast('Background Web Push paused on this browser.');
  }
};

const handleSaveAppearancePreferences = async (nextPrefs) => {
  const prevWeekStart = weekStart.value;
  const normalized = normalizeAppearancePreferences(nextPrefs ?? DEFAULT_APPEARANCE);
  const weekStartChanged = normalized.weekStart !== prevWeekStart;
  appearanceError.value = '';
  appearancePreferences.value = normalized;
  writeStoredAppearance(normalized);
  applyAppearance(normalized, { broadcast: true });
  setCircadianMode(activeCircadianMode.value);
  if (weekStartChanged) {
    serverSundaySummary.value = null;
    pushToNativeWidget();
  }

  if (!signedInPoints()) {
    return;
  }

  appearanceSaving.value = true;
  const owner = effectiveUserId.value;
  try {
    const res = await callLocalApi('/api/user-settings/appearance', 'POST', normalized, {
      returnError: true,
      expectedUserId: owner,
    });
    if (owner !== effectiveUserId.value) return;
    if (res?.success && res.preferences) {
      const serverNormalized = normalizeAppearancePreferences(res.preferences);
      appearancePreferences.value = serverNormalized;
      writeStoredAppearance(serverNormalized);
      applyAppearance(serverNormalized, { broadcast: true });
      setCircadianMode(activeCircadianMode.value);
      if (weekStartChanged || serverNormalized.weekStart !== prevWeekStart) {
        pushToNativeWidget();
        void refreshSundayReview();
      }
    } else if (res?.offline) {
      appearanceError.value = 'Saved on this device. Will sync when you reconnect.';
    } else {
      appearanceError.value = 'Saved on this device, but couldn’t sync to your account.';
    }
  } finally {
    appearanceSaving.value = false;
  }
};

const handleSaveReminderPreferences = async (nextPrefs) => {
  if (reminderPrefsSaving.value) return;
  const normalized = normalizeReminderPreferences(nextPrefs);
  reminderPrefsError.value = '';
  if (!signedInPoints()) {
    reminderPreferences.value = normalized;
    writeLocalReminderPreferences(effectiveUserId.value, normalized);
    scheduleDailyHabitAlerts?.(true);
    pushToNativeWidget();
    showToast('Reminder rules saved on this device.');
    return;
  }

  reminderPrefsSaving.value = true;
  const owner = effectiveUserId.value;
  try {
    const res = await callLocalApi('/api/user-settings/reminders', 'POST', normalized, { returnError: true, expectedUserId: owner });
    if (owner !== effectiveUserId.value) return;
    if (res?.success && res.preferences) {
      const serverNormalized = normalizeReminderPreferences(res.preferences);
      reminderPreferences.value = serverNormalized;
      writeLocalReminderPreferences(effectiveUserId.value, serverNormalized);
      scheduleDailyHabitAlerts?.(true);
      pushToNativeWidget();
      showToast('Reminder rules saved.');
    } else {
      reminderPrefsError.value = 'Couldn’t save reminder rules to your account. Try again.';
    }
  } finally {
    reminderPrefsSaving.value = false;
  }
};

const handleSnoozeHabit = async ({ habitId, habitName } = {}) => {
  if (!habitId) return;
  const ok = await snoozeReminder(habitId, habitName, 10);
  showToast(ok ? 'Reminder snoozed for 10 minutes.' : 'Could not schedule snooze on this device.');
};

const handleToggleDueNowNotifications = async () => {
  const enabled = await toggleDueNowNotifications();
  if (isWidgetReconciled) {
    pushToNativeWidget();
  }
  if (enabled) {
    showToast('Reminders are on.');
  } else if (notificationPermission.value === 'denied') {
    showToast('Allow notifications in your browser or device settings.');
  } else {
    showToast('Reminders are paused.');
  }
};

const handleRecheckNotificationPermission = async () => {
  const state = await recheckNotificationPermission();
  if (isWidgetReconciled) {
    pushToNativeWidget();
  }
  if (state.permission === 'granted') {
    showToast('Notifications are allowed on this device.');
  } else {
    showToast('Notifications are still blocked in device or browser settings.');
  }
};

const todayReminderSlots = computed(() => {
  const timed = [];
  const now = currentClock.value;
  for (const { habit } of todayChecklist.value.remaining) {
    const offset = effectiveHabitOffsetMinutes(habit, reminderPreferences.value);
    const start = getScheduleForHabit(habit)?.start || '';
    const alert = offset === null ? null : scheduleAlertWithOffset(start, now, offset);
    if (!alert || alert.triggerTimestamp < now.getTime() || isTimestampInQuietHours(alert.triggerTimestamp, reminderPreferences.value)) continue;
    const time = `${String(alert.at.getHours()).padStart(2, '0')}:${String(alert.at.getMinutes()).padStart(2, '0')}`;
    const cleanName = String(habit?.name || 'Habit').replace(/^\d{1,2}:\d{2}\s*/, '').trim() || 'Habit';
    timed.push({ habitId: String(habit.id), time, name: cleanName, at: alert.triggerTimestamp });
  }
  timed.sort((a, b) => a.at - b.at);
  return timed;
});

const todayNextAlertPreview = computed(() => {
  const upcoming = todayReminderSlots.value[0] || null;
  const timedCount = todayScheduledHabits.value.filter((habit) => Boolean(getScheduleForHabit(habit)?.start || habit?.startTime)).length;
  return {
    habitId: upcoming?.habitId || '',
    time: upcoming?.time || '',
    name: upcoming?.name || '',
    timedCount,
  };
});

const todayReminder = computed(() => {
  if (!dueNowNotificationsEnabled.value || notificationPermission.value !== 'granted') return '';
  return todayNextAlertPreview.value.time ? `Reminder at ${todayNextAlertPreview.value.time}` : '';
});

// ── App & Notifications Hub Modal & Desktop PWA Installer ──
const isAppInstallModalOpen = ref(false);
const deferredInstallPrompt = ref(null);
const canInstallPwa = ref(false);

const handleTriggerInstallPwa = async () => {
  const prompt = deferredInstallPrompt.value;
  if (prompt) {
    deferredInstallPrompt.value = null;
    canInstallPwa.value = false;
    try {
      await prompt.prompt();
      const choiceResult = await prompt.userChoice;
      if (choiceResult.outcome === 'accepted') {
        showToast('Habuilt is installed.');
      }
    } catch (e) {
      console.warn('Install prompt error:', e);
    }
  } else {
    showToast('Use the install icon in the address bar.');
  }
};

const reminderTestStatus = ref('');
const reminderTestMessage = computed(() => {
  if (reminderTestStatus.value === 'requested') return 'Test reminder requested. Check your device notifications.';
  if (reminderTestStatus.value === 'failed') return 'Couldn’t send the test reminder. Check notification settings and try again.';
  return '';
});

watch([isProtocolSettingsOpen, dueNowNotificationsEnabled, notificationPermission], () => {
  if (reminderTestStatus.value !== 'pending') reminderTestStatus.value = '';
});

const handleSendTestNotification = async () => {
  if (reminderTestStatus.value === 'pending') return;
  reminderTestStatus.value = 'pending';
  try {
    const requested = await sendTestNotification();
    reminderTestStatus.value = requested ? 'requested' : 'failed';
  } catch {
    reminderTestStatus.value = 'failed';
  }
  if (!isProtocolSettingsOpen.value) showToast(reminderTestMessage.value);
};

// ── Native Android Home Screen Widget Sync Hook ──
const { syncNativeWidget, getNativeWidgetData, drainNativeZoetiQueue } = useNativeWidget();

const buildHabitScheduleMap = () => {
  const map = {};
  for (const h of (localHabits.value || [])) {
    const s = getScheduleForHabit(h);
    if (s) {
      map[String(h.id)] = s;
    }
  }
  return map;
};

const pushToNativeWidget = () => {
  try {
    if (!Capacitor.isNativePlatform() || !props.isCurrentMonth || (signedInPoints() && !storedPointsReady.value)) return;
    const snapshotDate = scheduleDateKey(new Date());
    if (snapshotDate.slice(0, 7) !== monthScope.value) return;
    const scheduleMap = buildHabitScheduleMap();
    const weekKeys = new Set(weekDateKeysForDate(snapshotDate, weekStart.value));
    const enrichedHabits = (localHabits.value || []).map(h => {
      const s = scheduleMap[String(h.id)] || getScheduleForHabit(h);
      const recurring = readHabitSchedule(h);
      const weekCompletedDates = [...completedDatesForHabit(h)].filter(key => weekKeys.has(key)).sort();
      return {
        id: String(h.id),
        name: h.name,
        points: h.points ?? 1,
        completed_days: widgetConfirmedDays(h, monthScope.value, signedInPoints() ? storedCheckInRows.value : null),
        weekCompletedDates,
        weekStart: weekStart.value,
        startTime: h.startTime || s?.start || null,
        endTime: h.endTime || s?.end || null,
        archived: isHabitArchived(h),
        scheduleType: recurring.type,
        weeklyTarget: recurring.type === 'weekly' ? (recurring.weeklyTarget || 3) : null,
        daysOfWeek: recurring.type === 'weekly' ? [] : recurring.days.map(day => day % 7),
        customDays: recurring.type === 'custom' ? recurring.days : null,
        startsOn: h.startsOn || null,
        endsOn: h.endsOn || null,
        pausedUntil: h.pausedUntil || null,
        skippedDates: Array.isArray(h.skippedDates) ? h.skippedDates : [],
        reminderOffsetMinutes: h.reminderOffsetMinutes ?? null,
        reminderMuted: h.reminderMuted === true,
        hint: h.hint || h.instruction || h.description || '',
        isTimed: h.isTimed !== false,
        trackingMode: h.trackingMode || null,
        targetValue: h.targetValue ?? null,
        unit: h.unit || null,
      };
    });

    const streakVal = Number(systemStreak.value?.currentStreak || systemStreak.value?.current || 0);

    syncNativeWidget({
      userId: effectiveUserId.value,
      habits: enrichedHabits,
      schedule: scheduleMap,
      streak: streakVal,
      todayPoints: signedInPoints()
        ? dayTotalFromStoredPoints(storedCheckInRows.value.filter(row => !row.pending), monthScope.value, Number(snapshotDate.slice(-2)))
        : todayPoints.value ?? 0,
      snapshotDate,
      adherenceRate: 0,
      complianceStatus: '',
      clinicalDirective: '',
      notificationsEnabled: dueNowNotificationsEnabled.value && notificationPermission.value !== 'denied',
      reminderPreferences: reminderPreferences.value,
    });
  } catch (e) {
    console.warn('Widget sync error:', e);
  }
};

let isWidgetReconciled = !Capacitor.isNativePlatform();

const reconcileNativeWidget = async () => {
  if (typeof window === 'undefined' || !Capacitor.isNativePlatform()) {
    isWidgetReconciled = true;
    return;
  }
  try {
    // 1. Drain pending native ZoetiCoach events into web queue & flush
    await drainNativeZoetiQueue();

    // 2. Read widget SharedPreferences to synchronize any habits marked done from widget
    const nativeData = await getNativeWidgetData();
    if (nativeData?.userId === effectiveUserId.value) rememberWidgetSync(nativeData);
    if (isGuestActive.value && mergeGuestWidgetDays(localHabits.value, nativeData, effectiveUserId.value, monthScope.value)) {
      writeLocalDashboardCache();
    }
  } catch (err) {
    console.debug('Reconcile native widget note:', err);
  } finally {
    isWidgetReconciled = true;
    if (!signedInPoints()) pushToNativeWidget();
  }
};

watch([localHabits, storedCheckInRows, storedPointsReady, () => props.today, todayPoints, systemStreak, consistencyScore, dayType, activeProtocol, dueNowNotificationsEnabled, notificationPermission], () => {
  if (isWidgetReconciled) {
    pushToNativeWidget();
  }
}, { deep: true });

async function handleRoutineHashFromUrl() {
  if (typeof window === 'undefined' || !window.location.hash) return;
  const encoded = extractRoutineFragment(window.location.hash);
  if (!encoded) return;
  const decoded = await decodeRoutinePayload(encoded);
  try {
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  } catch { /* ignore history error */ }
  if (decoded?.habits?.length) {
    pendingRoutineImport.value = decoded;
    routineShareInitialTab.value = 'import';
    isRoutineShareModalOpen.value = true;
  } else {
    showToast('That shared routine link could not be opened.');
  }
}

onMounted(async () => {
  await reconcileNativeWidget();
  await handleRoutineHashFromUrl();
  if (typeof window !== 'undefined') {
    window.addEventListener('hashchange', handleRoutineHashFromUrl);
  }
  if (typeof window !== 'undefined' && Capacitor.isNativePlatform()) {
    try {
      App.addListener('appStateChange', async ({ isActive }) => {
        if (isActive) {
          await handleAppResume();
        }
      });
    } catch {}
  }
});

const isShareModalOpen = ref(false);

watch(
  [isShareModalOpen, isAppInstallModalOpen, isSpotlightOpen, isDataBackupModalOpen, isCalendarSyncModalOpen, partnerViewOpen, isProtocolWizardOpen, isUniversalPartnerPairModalOpen],
  ([share, install, spotlight, backup, calendar, partner, wizard, pair]) => {
    if (share) lazyModalsLoaded.value.share = true;
    if (install) lazyModalsLoaded.value.install = true;
    if (spotlight) lazyModalsLoaded.value.spotlight = true;
    if (backup) lazyModalsLoaded.value.backup = true;
    if (calendar) lazyModalsLoaded.value.calendar = true;
    if (partner) lazyModalsLoaded.value.partner = true;
    if (wizard) lazyModalsLoaded.value.wizard = true;
    if (pair) lazyModalsLoaded.value.pair = true;
  },
);

const todayCompletedHabitsList = computed(() => {
  const targetDay = mobileDayIsToday.value ? props.currentDay : mobileDay.value;
  return (visibleHabits.value || [])
    .filter(h => hasCompletedDay(h, targetDay))
    .map(h => h.name);
});

const shareDailyScorecard = () => {
  isShareModalOpen.value = true;
};

// ── Quick Productivity Launchers ──
const startQuickFocus = (minutes = 25) => {
  activeMobileTab.value = 'focus';
  startDeepWorkTimer(minutes);
  showToast(`Focus started for ${minutes} minutes.`);
};

// ── State Persistence & Automatic Real-Time Cloud Sync ──
const isSyncingCloud = ref(false);
let lastSyncTimestamp = 0;
let openedWithoutLocalList = false;
let revisionReady = false;
let rememberedUpdatedAt = null;
let latestLedgerRows = [];
let savedListRetryTimer = null;
let savedListRetryAttempt = 0;
let persistChain = Promise.resolve();
let editorWriteVersion = 0;

function reviewWithoutCouple(review) {
  const next = { ...(review || {}) };
  delete next.coupleChecks;
  delete next.coupleReflections;
  return next;
}

function localDashboardPayload() {
  return {
    habits: localHabits.value,
    allHistoricalHabits: allHistoricalHabits.value,
    habitScheduleHistory: habitScheduleHistory.value,
    savedCheckIns: storedPointsReady.value ? storedCheckInRows.value.filter((row) => !row.pending) : null,
    rewards: rewards.value,
    rewardLedger: rewardLedger.value,
    progressiveSettings: progressiveSettings.value,
    enhancedState: enhancedState.value,
    weeklyReview: reviewWithoutCouple(weeklyReview.value),
    dayType: dayType.value,
    darkMode: darkMode.value,
    biomarkers: biomarkersState.value,
    hydration_ml: hydrationMlState.value,
    updated_at: new Date().toISOString(),
  };
}

function writeLocalDashboardCache() {
  try {
    localStorage.setItem(localStateKey.value, JSON.stringify(localDashboardPayload()));
  } catch { /* offline fallback */ }
}

function retryStorageKey() {
  return `habuilt.saved_list_retry.${effectiveUserId.value}`;
}

function readRetryRecord() {
  try {
    const raw = localStorage.getItem(retryStorageKey());
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeRetryRecord(sawRevision, expectedUpdatedAt) {
  try {
    localStorage.setItem(retryStorageKey(), JSON.stringify({
      pending: true,
      sawRevision: sawRevision === true,
      expectedUpdatedAt: expectedUpdatedAt ?? null,
    }));
  } catch { /* the checklist stays in the dashboard cache */ }
}

function clearRetryRecord() {
  try { localStorage.removeItem(retryStorageKey()); } catch { /* ignore */ }
}

function clearSavedListRetryTimer() {
  if (savedListRetryTimer) clearTimeout(savedListRetryTimer);
  savedListRetryTimer = null;
}

function scheduleSavedListRetry() {
  clearSavedListRetryTimer();
  const delay = Math.min(30000, 1000 * (2 ** Math.min(savedListRetryAttempt, 5)));
  savedListRetryAttempt += 1;
  savedListRetryTimer = setTimeout(() => {
    enqueueSavedListPersist({ source: 'retry' });
  }, delay);
}

async function readSavedSettings() {
  const data = await loadUserSettings(effectiveUserId.value);
  if (data == null) {
    return { missing: true, updated_at: null, custom_habits: [], weekly_reviews: {} };
  }
  return data;
}

function installServerHabits(settings, ledgerRows) {
  if (!listIsSaved(settings?.weekly_reviews) || !Array.isArray(settings?.custom_habits)) return false;
  installScheduleHistory(settings);
  localHabits.value = overlayCheckIns(habitsFromDefinitions(settings.custom_habits), ledgerRows);
  weeklyReview.value = applyPersonalReview(weeklyReview.value, settings.weekly_reviews);
  revisionReady = true;
  rememberedUpdatedAt = settings.updated_at ?? null;
  writeLocalDashboardCache();
  return true;
}

function installScheduleHistory(settings) {
  if (!Array.isArray(settings?.habit_schedule_history)) return;
  habitScheduleHistory.value = settings.habit_schedule_history;
  serverSundaySummary.value = null;
}

function showPresetList(ledgerRows) {
  const preset = (fallbackHabits.value || []).map((habit) => ({ ...habit, completed_days: [] }));
  localHabits.value = overlayCheckIns(preset, ledgerRows);
  const review = { ...(weeklyReview.value || {}) };
  delete review.listSaved;
  weeklyReview.value = review;
  writeLocalDashboardCache();
}

function habitsReadyToSave() {
  return (localHabits.value || []).map((habit) => {
    if (!habit) return habit;
    if (isHabitArchived(habit)) {
      return { ...habit, archived: true };
    }
    return habit;
  });
}

async function postHabitList(expectedUpdatedAt) {
  weeklyReview.value = { ...weeklyReview.value, listSaved: true };
  writeLocalDashboardCache();
  writeRetryRecord(true, expectedUpdatedAt);
  const body = settingsColumns(habitsReadyToSave(), weeklyReview.value, expectedUpdatedAt);
  const result = await saveUserSettings(effectiveUserId.value, body);
  if (result?.conflict) {
    console.warn(droppedRetryMessage());
    clearRetryRecord();
    clearSavedListRetryTimer();
    const fresh = (Array.isArray(result.custom_habits) || result.weekly_reviews)
      ? result
      : await readSavedSettings();
    if (!fresh || fresh.error || fresh.offline) return;
    if (!installServerHabits(fresh, latestLedgerRows)) showPresetList(latestLedgerRows);
    revisionReady = true;
    rememberedUpdatedAt = fresh.updated_at ?? null;
    return;
  }
  if (result?.status === 401 || result?.status === 403 || result?.status === 422) {
    clearRetryRecord();
    clearSavedListRetryTimer();
    return;
  }
  if (!result || result.success !== true || result.offline || result.error) {
    scheduleSavedListRetry();
    return;
  }
  clearRetryRecord();
  clearSavedListRetryTimer();
  savedListRetryAttempt = 0;
  revisionReady = true;
  rememberedUpdatedAt = result.updated_at ?? expectedUpdatedAt;
  installScheduleHistory(result);
  writeLocalDashboardCache();
}

async function persistSavedHabitList({ source = 'edit', settings = null, ledgerRows = null, editorVersion } = {}) {
  if (!effectiveUserId.value || effectiveUserId.value === 'guest') return;
  if (editorVersion !== undefined && editorVersion !== editorWriteVersion) return;
  const rows = Array.isArray(ledgerRows) ? ledgerRows : latestLedgerRows;
  if (Array.isArray(ledgerRows)) latestLedgerRows = ledgerRows;

  if (source === 'edit' && revisionReady) {
    await postHabitList(rememberedUpdatedAt);
    return;
  }

  let read = settings && !settings.error && !settings.offline ? settings : null;
  if (!read) read = await readSavedSettings();
  if (!read || read.error || read.offline) {
    if (source === 'edit' || source === 'retry' || openedWithoutLocalList || readRetryRecord()) {
      writeRetryRecord(revisionReady, rememberedUpdatedAt);
      scheduleSavedListRetry();
    }
    return;
  }

  const readAt = read.updated_at ?? null;
  const action = source === 'edit'
    ? (openedWithoutLocalList && listIsSaved(read.weekly_reviews) ? 'load-server' : 'save-local')
    : decideSyncAction({
      openedWithoutLocalList,
      localListSaved: weeklyReview.value?.listSaved === true,
      serverReview: read.weekly_reviews,
      retryRecord: readRetryRecord(),
      readUpdatedAt: readAt,
      guestBlobWaiting: guestBlobIsWaiting(typeof localStorage !== 'undefined' ? localStorage : null),
    });

  if (action === 'drop-and-load') {
    console.warn(droppedRetryMessage());
    clearRetryRecord();
    clearSavedListRetryTimer();
    openedWithoutLocalList = false;
    revisionReady = true;
    rememberedUpdatedAt = readAt;
    if (!installServerHabits(read, rows)) showPresetList(rows);
    return;
  }
  if (action === 'load-server') {
    clearRetryRecord();
    clearSavedListRetryTimer();
    openedWithoutLocalList = false;
    installServerHabits(read, rows);
    revisionReady = true;
    rememberedUpdatedAt = readAt;
    return;
  }
  if (action === 'keep-local') {
    openedWithoutLocalList = false;
    revisionReady = true;
    rememberedUpdatedAt = readAt;
    installScheduleHistory(read);
    writeLocalDashboardCache();
    return;
  }
  if (action === 'wait-guest') {
    return;
  }

  openedWithoutLocalList = false;
  if (action === 'save-preset') showPresetList(rows);
  revisionReady = true;
  rememberedUpdatedAt = readAt;
  await postHabitList(readAt);
}

function enqueueSavedListPersist(options) {
  clearSavedListRetryTimer();
  persistChain = persistChain
    .then(() => persistSavedHabitList(options))
    .catch(() => {
      scheduleSavedListRetry();
    });
  return persistChain;
}

function preservedHabitList(data) {
  const incomingSaved = data?.weeklyReview?.listSaved === true && Array.isArray(data.habits);
  if (incomingSaved) {
    localHabits.value = data.habits.map((habit) => {
      const definition = habitDefinition(habit);
      if (!definition) return null;
      const days = Array.isArray(habit.completed_days) ? habit.completed_days.map(Number) : [];
      return { ...definition, completed_days: days };
    }).filter(Boolean);
    allHistoricalHabits.value = localHabits.value
      .filter((habit) => habit.completed_days.length > 0)
      .map((habit) => ({
        id: habit.id,
        name: habit.name,
        points: Number(habit.points) || 1,
        completed_days: habit.completed_days,
        canonicalKey: getCanonicalHabitKey(habit.name),
      }));
    return true;
  }
  if (weeklyReview.value?.listSaved === true) {
    const incomingDays = new Map();
    for (const habit of Array.isArray(data?.habits) ? data.habits : []) {
      if (!habit?.id || !Array.isArray(habit.completed_days)) continue;
      incomingDays.set(String(habit.id), habit.completed_days.map(Number));
    }
    if (incomingDays.size > 0) {
      localHabits.value = (localHabits.value || []).map((habit) => (
        incomingDays.has(String(habit.id))
          ? { ...habit, completed_days: incomingDays.get(String(habit.id)) }
          : habit
      ));
    }
    return true;
  }
  return false;
}

const applyLoadedState = (data, isRemote = false) => {
  if (!data) return;

  if (!preservedHabitList(data)) {
  const currentFallbacks = fallbackHabits.value || [];
  const systemHabitIds = new Set(currentFallbacks.map(h => String(h.id)));

  // Aggregate all known habits from incoming data, historical store, and current memory
  const incomingHabits = Array.isArray(data.habits) ? data.habits : [];
  const incomingHistorical = Array.isArray(data.allHistoricalHabits) ? data.allHistoricalHabits : [];
  const currentMemoryHabits = Array.isArray(localHabits.value) ? localHabits.value : [];
  const currentMemoryHistorical = Array.isArray(allHistoricalHabits.value) ? allHistoricalHabits.value : [];

  const masterList = [...incomingHabits, ...incomingHistorical, ...currentMemoryHabits, ...currentMemoryHistorical];

  // Build ID completion map and Canonical completion map
  const idCompletedMap = new Map();
  const canonicalCompletedMap = new Map();
  const savedHabitMap = new Map();

  for (const h of masterList) {
    if (!h || !h.id) continue;
    const idStr = String(h.id);
    if (!savedHabitMap.has(idStr)) {
      savedHabitMap.set(idStr, h);
    }
    const days = Array.isArray(h.completed_days) ? h.completed_days.map(Number) : [];

    if (!idCompletedMap.has(idStr)) idCompletedMap.set(idStr, new Set());
    days.forEach(d => idCompletedMap.get(idStr).add(d));

    const canonKey = getCanonicalHabitKey(h.name);
    if (canonKey) {
      if (!canonicalCompletedMap.has(canonKey)) canonicalCompletedMap.set(canonKey, new Set());
      days.forEach(d => canonicalCompletedMap.get(canonKey).add(d));
    }
  }

  // 1. Reconcile active preset system habits
  const mergedSystemHabits = currentFallbacks.map(fallback => {
    const idStr = String(fallback.id);
    const canonKey = getCanonicalHabitKey(fallback.name);
    const daysSet = new Set();

    if (idCompletedMap.has(idStr)) {
      idCompletedMap.get(idStr).forEach(d => daysSet.add(d));
    }
    if (canonKey && canonicalCompletedMap.has(canonKey)) {
      canonicalCompletedMap.get(canonKey).forEach(d => daysSet.add(d));
    }

    const saved = savedHabitMap.get(idStr);
    return {
      ...fallback,
      completed_days: Array.from(daysSet).sort((a, b) => a - b),
      archived: saved ? (saved.archived || false) : false,
      notes: saved ? (saved.notes || '') : '',
    };
  });

  // 2. Preserve custom user-added habits (e.g. starting with 'c-' or unique custom habits)
  const customHabits = masterList
    .filter(h => h && h.id && String(h.id).startsWith('c-') && !systemHabitIds.has(String(h.id)))
    .filter((h, idx, self) => self.findIndex(x => String(x.id) === String(h.id)) === idx)
    .map(h => {
      const idStr = String(h.id);
      const days = idCompletedMap.has(idStr) ? Array.from(idCompletedMap.get(idStr)).sort((a, b) => a - b) : [];
      return { ...h, completed_days: days };
    });

  localHabits.value = applyTaxonomyHabitOrder([...mergedSystemHabits, ...customHabits]);

  // 3. Keep master historical archive of all unique completed habits
  const historicalUniqueMap = new Map();
  for (const h of masterList) {
    if (!h || !h.id) continue;
    const idStr = String(h.id);
    const days = idCompletedMap.has(idStr) ? Array.from(idCompletedMap.get(idStr)).sort((a, b) => a - b) : [];
    if (days.length > 0) {
      historicalUniqueMap.set(idStr, {
        id: h.id,
        name: h.name,
        points: Number(h.points) || 1,
        completed_days: days,
        canonicalKey: getCanonicalHabitKey(h.name),
      });
    }
  }
  allHistoricalHabits.value = Array.from(historicalUniqueMap.values());
  }

  if (Array.isArray(data.rewards)) {
    rewards.value = data.rewards.map((r, idx) => ({
      id: r.id || `rew-saved-${idx}-${Date.now()}`,
      type: r.type || 'Weekly',
      item: r.item || '',
      cost: Number(r.cost) || 10,
      is_favorite: Boolean(r.is_favorite),
    }));
  }
  if (Array.isArray(data.rewardLedger)) rewardLedger.value = data.rewardLedger;
  if (data.progressiveSettings) progressiveSettings.value = { ...progressiveSettings.value, ...data.progressiveSettings };
  if (data.enhancedState) enhancedState.value = { ...enhancedState.value, ...data.enhancedState };
  if (data.weeklyReview && typeof data.weeklyReview === 'object') {
    const defaultRev = createDefaultWeeklyReview();
    const savedReview = reviewWithoutCouple(data.weeklyReview);
    weeklyReview.value = {
      ...defaultRev,
      ...savedReview,
      metrics: {
        ...defaultRev.metrics,
        ...(savedReview.metrics || {}),
      },
      reflections: {
        ...defaultRev.reflections,
        ...(savedReview.reflections || {}),
      },
      checks: Array.isArray(savedReview.checks) ? savedReview.checks : defaultRev.checks,
    };
  }
  if (data.dayType !== undefined) dayType.value = data.dayType;
  else if (data.travelMode !== undefined) dayType.value = data.travelMode ? 'office-mon' : 'home'; // Migrate legacy
  if (data.biomarkers && typeof data.biomarkers === 'object') {
    biomarkersState.value = { ...biomarkersState.value, ...data.biomarkers };
  }
  if (data.hydration_ml !== undefined) {
    hydrationMlState.value = Number(data.hydration_ml) || 0;
  } else if (data.hydrationMl !== undefined) {
    hydrationMlState.value = Number(data.hydrationMl) || 0;
  }

  writeLocalDashboardCache();

  // Drain any queued background actions from notifications once habits are loaded
  setTimeout(() => {
    drainQueuedCompletions?.();
    pushToNativeWidget();
  }, 50);
};

let debouncedSaveTimeout = null;
const debouncedSaveState = (delayMs = 400) => {
  writeLocalDashboardCache();

  if (debouncedSaveTimeout) clearTimeout(debouncedSaveTimeout);
  debouncedSaveTimeout = setTimeout(() => {
    saveState();
  }, delayMs);
};

const saveState = async () => {
  try {
    const signedIn = Boolean(effectiveUserId.value && effectiveUserId.value !== 'guest');
    if (signedIn) {
      weeklyReview.value = { ...weeklyReview.value, listSaved: true };
      writeRetryRecord(revisionReady, rememberedUpdatedAt);
    }
    writeLocalDashboardCache();
    pushToNativeWidget();
    if (signedIn) {
      await enqueueSavedListPersist({ source: 'edit' });
    }
  } catch (err) {
    console.warn('Failed to save dashboard state:', err);
  }
};

const lifetimeData = ref(null);
const historyMonthRows = ref([]);
const lifetimeLedgerRows = ref([]);

function rowsForEarnedTotals() {
  return mergeStoredCheckIns(lifetimeLedgerRows.value, storedCheckInRows.value);
}

function refreshSignedInEarnedTotals() {
  const merged = rowsForEarnedTotals();
  earnedBeforeCurrentMonth.value = sumStoredCheckInPoints(merged, { beforeMonthKey: monthScope.value });
  lifetimeData.value = computeLifetimeStats(historyMonthRows.value, {
    year: props.year,
    month: props.month,
    day: props.currentDay,
    habits: localHabits.value,
  }, merged);
}

// ── Cross-Month Points, Wallet & Lifetime History Calculator ──
const calculateHistoricalTotals = async () => {
  let earnedBefore = 0;
  let redeemedBefore = 0;
  const currentKey = monthScope.value;
  const allMonthlyRows = [];

  // 1. Scan LocalStorage for all months saved for this user
  try {
    const prefix = `habuilt.dashboard.${effectiveUserId.value}.`;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) {
        const monthKey = k.replace(prefix, '');
        if (/^\d{4}-\d{2}$/.test(monthKey)) {
          const raw = localStorage.getItem(k);
          if (raw) {
            try {
              const parsed = JSON.parse(raw);
              allMonthlyRows.push({ month_key: monthKey, state_data: parsed });
            } catch {}
          }
        }
      }
    }
  } catch (e) {
    console.warn('LocalStorage historical scan warning:', e);
  }

  historyMonthRows.value = allMonthlyRows;

  // 3. Redemptions recorded on older month snapshots. Earned points for a signed-in
  // account come from habit_check_ins, not from the habit's current price.
  allMonthlyRows.forEach(row => {
    if (!row || !row.month_key || row.month_key >= currentKey) return;
    const data = row.state_data;
    if (!data) return;
    const ledger = Array.isArray(data.rewardLedger) ? data.rewardLedger : [];
    redeemedBefore += ledger.reduce((sum, r) => sum + (Number(r.cost) || 0), 0);
  });
  redeemedBeforeCurrentMonth.value = redeemedBefore;

  if (signedInPoints()) {
    try {
      const loaded = await loadAllCheckIns(effectiveUserId.value);
      if (Array.isArray(loaded)) lifetimeLedgerRows.value = loaded;
    } catch (e) {
      console.warn('Lifetime check-in load warning:', e);
    }
    try {
      refreshSignedInEarnedTotals();
    } catch (e) {
      console.warn('Lifetime stats computation warning:', e);
    }
    return;
  }

  allMonthlyRows.forEach(row => {
    if (!row || !row.month_key || row.month_key >= currentKey) return;
    const data = row.state_data;
    if (!data) return;
    const habits = getMonthlyHabits(data);
    habits.forEach(h => {
      const pts = Number(h.points) || 1;
      const cd = getHabitCompletedDays(h);
      earnedBefore += pts * cd.length;
    });
  });
  earnedBeforeCurrentMonth.value = earnedBefore;

  try {
    lifetimeData.value = computeLifetimeStats(allMonthlyRows, {
      year: props.year,
      month: props.month,
      day: props.currentDay,
      habits: localHabits.value,
    });
  } catch (e) {
    console.warn('Lifetime stats computation warning:', e);
  }
};

const PRESET_VERSION = '2026-11-02-public-archetypes';

const loadLocalState = () => {
  try {
    const raw = localStorage.getItem(localStateKey.value);
    const lastVersion = localStorage.getItem(`habuilt.preset_version.${effectiveUserId.value}.${monthScope.value}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      openedWithoutLocalList = false;
      applyLoadedState(parsed, false);
      if (Array.isArray(parsed.habitScheduleHistory) && habitScheduleHistory.value.length === 0) {
        habitScheduleHistory.value = parsed.habitScheduleHistory;
      }
      if (Array.isArray(parsed.savedCheckIns) && !storedPointsReady.value) replaceStoredCheckIns(parsed.savedCheckIns);
      armSavedSchedule();
      if (lastVersion !== PRESET_VERSION) {
        localStorage.setItem(`habuilt.preset_version.${effectiveUserId.value}.${monthScope.value}`, PRESET_VERSION);
      }
    } else {
      const alreadySaved = weeklyReview.value?.listSaved === true;
      openedWithoutLocalList = !alreadySaved;
      if (!alreadySaved) {
        localHabits.value = fallbackHabits.value.map(h => ({ ...h, completed_days: [] }));
      }
      localStorage.setItem(`habuilt.preset_version.${effectiveUserId.value}.${monthScope.value}`, PRESET_VERSION);
    }
  } catch {
    openedWithoutLocalList = true;
    localHabits.value = fallbackHabits.value.map(h => ({ ...h, completed_days: [] }));
  }
  calculateHistoricalTotals();
  drainQueuedCompletions?.();
};

watch(fallbackHabits, (newFallbacks) => {
  if (weeklyReview.value?.listSaved === true || openedWithoutLocalList) return;
  if (Array.isArray(newFallbacks) && newFallbacks.length > 0) {
    applyLoadedState({ habits: localHabits.value, allHistoricalHabits: allHistoricalHabits.value }, false);
  }
}, { deep: true });

watch(monthScope, async (newScope, oldScope) => {
  if (newScope && newScope !== oldScope) {
    storedCheckInRows.value = [];
    storedPointsReady.value = false;
    latestLedgerRows = [];
    loadLocalState();
    await calculateHistoricalTotals();
    await syncCloudState(true);
  }
});

const syncCloudState = async (force = false) => {
  const now = Date.now();
  if (!force && now - lastSyncTimestamp < 10000) return;
  if (!effectiveUserId.value || effectiveUserId.value === 'guest') return;

  try {
    isSyncingCloud.value = true;

    // 1. First, attempt to load from normalized habit_check_ins ledger
    const requestedMonth = monthScope.value;
    const checkInRevision = storedCheckInRevision;
    const ledgerRows = await loadMonthCheckIns(effectiveUserId.value, requestedMonth);
    if (monthScope.value !== requestedMonth) return;
    if (Array.isArray(ledgerRows) && checkInRevision === storedCheckInRevision) replaceStoredCheckIns(ledgerRows);
    if (latestLedgerRows.length > 0) {
      const habitDayMap = new Map();
      latestLedgerRows.forEach(row => {
        const hid = String(row.habit_id);
        if (!habitDayMap.has(hid)) habitDayMap.set(hid, new Set());
        habitDayMap.get(hid).add(Number(row.day));
      });

      localHabits.value = (localHabits.value || []).map(h => {
        const hid = String(h.id);
        const canonKey = getCanonicalHabitKey(h.name);
        const set = habitDayMap.get(hid) || new Set();
        return {
          ...h,
          completed_days: Array.from(set).sort((a, b) => a - b),
        };
      });
    }

    // 2. Load user settings & reviews
    const editorVersion = editorWriteVersion;
    const settingsData = await loadUserSettings(effectiveUserId.value);
    if (settingsData?.error || settingsData?.offline) {
      isOffline.value = true;
      await enqueueSavedListPersist({ source: 'sync', settings: settingsData, ledgerRows: latestLedgerRows, editorVersion });
    } else {
      const settingsRow = settingsData || { missing: true, updated_at: null, custom_habits: [], weekly_reviews: {} };
      if (settingsData) {
        if (settingsData.day_type) dayType.value = settingsData.day_type;
        if (!appearanceSaving.value && settingsData.appearance_preferences && typeof settingsData.appearance_preferences === 'object') {
          const syncedAppearance = normalizeAppearancePreferences(settingsData.appearance_preferences);
          appearancePreferences.value = syncedAppearance;
          writeStoredAppearance(syncedAppearance);
          applyAppearance(syncedAppearance, { broadcast: true });
          setCircadianMode(activeCircadianMode.value);
        }
        if (settingsData.progressive_settings) progressiveSettings.value = { ...progressiveSettings.value, ...settingsData.progressive_settings };
        if (Array.isArray(settingsData.rewards)) rewards.value = settingsData.rewards;
        if (Array.isArray(settingsData.reward_ledger)) rewardLedger.value = settingsData.reward_ledger;
        if (settingsData.enhanced_state) enhancedState.value = { ...enhancedState.value, ...settingsData.enhanced_state };
        if (settingsData.biomarkers && typeof settingsData.biomarkers === 'object') biomarkersState.value = { ...biomarkersState.value, ...settingsData.biomarkers };
        if (settingsData.hydration_ml !== undefined) hydrationMlState.value = Number(settingsData.hydration_ml) || 0;
        if (!reminderPrefsSaving.value && settingsData.reminder_preferences && typeof settingsData.reminder_preferences === 'object') {
          reminderPreferences.value = normalizeReminderPreferences(settingsData.reminder_preferences);
          writeLocalReminderPreferences(effectiveUserId.value, reminderPreferences.value);
        }
        armSavedSchedule();
      }
      await enqueueSavedListPersist({ source: 'sync', settings: settingsRow, ledgerRows: latestLedgerRows, editorVersion });
    }
    await syncWebPushConfig();
    await refreshRewardAccount();
    await refreshSundayReview();

    // 3. Load latest daily biomarker from user_biomarkers
    const todayDate = new Date();
    const todayIso = `${todayDate.getFullYear()}-${String(todayDate.getMonth() + 1).padStart(2, '0')}-${String(todayDate.getDate()).padStart(2, '0')}`;
    const latestBio = await loadLatestBiomarker(effectiveUserId.value, todayIso);
    if (latestBio?.error || latestBio?.offline) {
      isOffline.value = true;
    } else if (latestBio) {
      if (latestBio.stiffness_minutes !== undefined) biomarkersState.value.stiffnessMin = Number(latestBio.stiffness_minutes);
      if (latestBio.hydration_ml !== undefined) hydrationMlState.value = Number(latestBio.hydration_ml);
      if (latestBio.energy_level !== undefined) biomarkersState.value.energyRating = Number(latestBio.energy_level);
      if (latestBio.notes) biomarkersState.value.note = latestBio.notes;
    }

    lastSyncTimestamp = Date.now();
    await calculateHistoricalTotals();
  } catch (err) {
    console.warn('Cloud sync on open failed:', err);
  } finally {
    isSyncingCloud.value = false;
  }
};

// Habit Editor Handlers
const editBase = ref([]);
const recoveringHabitEdit = ref(false);
const showStarterOptions = ref(false);
const editListButton = ref(null);
const editNotice = ref(null);
const draftMissingStarters = computed(() => {
  const ids = new Set(habitsDraft.value.map(habit => String(habit.id)));
  return fallbackHabits.value.filter(habit => !ids.has(String(habit.id)));
});
const draftChanged = computed(() => !sameEditDefinitions(editBase.value, habitsDraft.value));

function applyEditedHabits(definitions) {
  const current = new Map(localHabits.value.map(habit => [String(habit.id), habit]));
  const withDays = overlayCheckIns(editDefinitions(definitions), latestLedgerRows);
  localHabits.value = withDays.map(habit => ({
    ...habit,
    completed_days: current.get(String(habit.id))?.completed_days?.slice() || habit.completed_days,
  }));
  enhancedState.value.archivedHabitIds = definitions.filter(habit => habit.archived).map(habit => habit.id);
  writeLocalDashboardCache();
  pushToNativeWidget();
  armSavedSchedule();
  syncDueNowNotification?.();
}

function writeHabitEdit(record) {
  const result = persistChain.then(async () => {
    const { owner, base, next } = record;
    const options = {
      returnError: true,
      expectedUserId: owner,
      signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(12000) : undefined,
    };
    const fresh = await callLocalApi('/api/user-settings', 'GET', null, options);
    if (owner !== effectiveUserId.value || getMemoryUser()?.id !== owner) return 'failed';
    if (fresh?.status >= 400 && fresh.status < 500 && ![408, 425, 429].includes(fresh.status)) return 'failed';
    if (fresh?.error || fresh?.offline || fresh?.status >= 400) return 'queued';
    const exists = Array.isArray(fresh?.custom_habits) && (listIsSaved(fresh.weekly_reviews) || fresh.custom_habits.length > 0);
    const remote = exists ? fresh.custom_habits : base;
    const alreadySaved = exists && sameEditDefinitions(remote, next);
    if (!alreadySaved && !sameEditDefinitions(remote, base)) {
      installEditorAccountList(fresh);
      return 'conflict';
    }
    if (!alreadySaved) {
      const body = settingsColumns(next, fresh?.weekly_reviews || weeklyReview.value, fresh?.updated_at ?? null);
      const response = await callLocalApi('/api/user-settings', 'POST', body, options);
      if (owner !== effectiveUserId.value || getMemoryUser()?.id !== owner) return 'failed';
      if (response?.conflict || response?.status === 409) {
        installEditorAccountList(response);
        return 'conflict';
      }
      if (response?.status >= 400 && response.status < 500 && ![408, 425, 429].includes(response.status)) return 'failed';
      if (!response?.success || response.guest) return 'queued';
      rememberedUpdatedAt = response.updated_at ?? fresh?.updated_at ?? null;
      installScheduleHistory(response);
    } else {
      rememberedUpdatedAt = fresh.updated_at ?? null;
      installScheduleHistory(fresh);
    }
    revisionReady = true;
    openedWithoutLocalList = false;
    editorWriteVersion += 1;
    if (fresh?.weekly_reviews) weeklyReview.value = applyPersonalReview(weeklyReview.value, fresh.weekly_reviews);
    weeklyReview.value = { ...weeklyReview.value, listSaved: true };
    clearRetryRecord();
    clearSavedListRetryTimer();
    applyEditedHabits(next);
    showToast('Habit changes saved.');
    return 'saved';
  });
  persistChain = result.catch(() => {});
  return result;
}

function installEditorAccountList(settings) {
  if (!Array.isArray(settings?.custom_habits)) return;
  installScheduleHistory(settings);
  revisionReady = true;
  openedWithoutLocalList = false;
  rememberedUpdatedAt = settings.updated_at ?? null;
  editorWriteVersion += 1;
  clearRetryRecord();
  clearSavedListRetryTimer();
  weeklyReview.value = applyPersonalReview(weeklyReview.value, settings.weekly_reviews);
  applyEditedHabits(settings.custom_habits);
}

const {
  record: habitEditRecord,
  saving: habitEditSaving,
  message: habitEditMessage,
  submit: submitHabitEdit,
  discard: discardHabitEdit,
} = useAccountEditSave({
  userId: () => effectiveUserId.value,
  storageKey: 'habuilt_habit_edit',
  normalize: editDefinitions,
  equals: sameEditDefinitions,
  isSnapshot: Array.isArray,
  messages: {
    conflict: 'Your list changed on another device. Review your draft.',
    failed: 'Couldn’t save your habit changes. Your draft is available below.',
    queued: 'Habit changes are waiting to sync.',
    temporary: 'Habit changes are waiting. Keep Habuilt open to finish saving.',
  },
  write: writeHabitEdit,
  applyLocal(habits) {
    applyEditedHabits(habits);
    showToast('Habit changes saved on this device.');
  },
});

const reviewDraft = ref(personalReview(weeklyReview.value));
const reviewBase = ref(personalReview(weeklyReview.value));
const reviewConfirmation = ref('');

function writeReviewEdit({ owner, base, next }) {
  const result = persistChain.then(async () => {
    const options = {
      returnError: true,
      expectedUserId: owner,
      signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(12000) : undefined,
    };
    const fresh = await callLocalApi('/api/user-settings', 'GET', null, options);
    if (owner !== effectiveUserId.value || getMemoryUser()?.id !== owner) return 'failed';
    if (fresh?.status >= 400 && fresh.status < 500 && ![408, 425, 429].includes(fresh.status)) return 'failed';
    if (fresh?.error || fresh?.offline || fresh?.status >= 400) return 'queued';
    if (unmarkedEmptyList(fresh?.custom_habits, fresh?.weekly_reviews) && localHabits.value.length) return 'queued';

    const remoteReview = listIsSaved(fresh?.weekly_reviews)
      ? personalReview({ ...fresh.weekly_reviews, checks: fresh.weekly_reviews.checks ?? base.checks })
      : base;
    let revision = fresh?.updated_at ?? null;
    if (!samePersonalReview(remoteReview, next)) {
      if (!samePersonalReview(remoteReview, base)) {
        installEditorAccountList(fresh);
        return 'conflict';
      }
      const response = await callLocalApi('/api/user-settings', 'POST', {
        weekly_reviews: next,
        expected_updated_at: revision,
      }, options);
      if (owner !== effectiveUserId.value || getMemoryUser()?.id !== owner) return 'failed';
      if (response?.status === 409 || response?.conflict) {
        installEditorAccountList(response);
        return 'conflict';
      }
      if (response?.status >= 400 && response.status < 500 && ![408, 425, 429].includes(response.status)) return 'failed';
      if (!response?.success || response.guest) return 'queued';
      revision = response.updated_at ?? revision;
    }
    if (!sameUpdatedAt(rememberedUpdatedAt, fresh?.updated_at) && Array.isArray(fresh?.custom_habits)) {
      installEditorAccountList({ ...fresh, weekly_reviews: next, updated_at: revision });
    } else {
      rememberedUpdatedAt = revision;
      revisionReady = true;
      editorWriteVersion += 1;
      weeklyReview.value = applyPersonalReview(weeklyReview.value, next);
      writeLocalDashboardCache();
    }
    reviewConfirmation.value = 'Notes saved to your account.';
    return 'saved';
  });
  persistChain = result.catch(() => {});
  return result;
}

const {
  record: reviewEditRecord,
  saving: reviewSaving,
  message: reviewEditMessage,
  submit: submitReviewEdit,
} = useAccountEditSave({
  userId: () => effectiveUserId.value,
  storageKey: 'habuilt_review_edit',
  normalize: personalReview,
  equals: samePersonalReview,
  isSnapshot: value => Boolean(value && Array.isArray(value.checks) && value.reflections),
  messages: {
    conflict: 'Your account changed on another device. Save again to apply your edits to the latest notes.',
    failed: 'Couldn’t save notes. Your draft is still here.',
    queued: 'Notes are waiting to sync.',
    temporary: 'Notes are waiting. Keep Habuilt open to finish saving.',
  },
  write: writeReviewEdit,
  applyLocal(next) {
    weeklyReview.value = applyPersonalReview(weeklyReview.value, next);
    resetReviewDraft(weeklyReview.value);
    writeLocalDashboardCache();
    reviewConfirmation.value = 'Notes saved on this device.';
  },
});

function resetReviewDraft(saved) {
  reviewBase.value = personalReview(saved);
  reviewDraft.value = personalReview(saved);
}

watch(weeklyReview, saved => {
  if (!reviewEditRecord.value && samePersonalReview(reviewBase.value, reviewDraft.value)) resetReviewDraft(saved);
});
watch(reviewEditRecord, record => {
  if (record) {
    reviewBase.value = personalReview(record.base);
    reviewDraft.value = personalReview(record.next);
  } else {
    resetReviewDraft(weeklyReview.value);
  }
});

const reviewHasUnsavedChanges = computed(() => !samePersonalReview(reviewBase.value, reviewDraft.value));

const reviewSaveMessage = computed(() => {
  if (reviewSaving.value) return 'Saving notes…';
  if (reviewEditMessage.value) return reviewEditMessage.value;
  return !reviewHasUnsavedChanges.value ? reviewConfirmation.value : '';
});

function saveReviewDraft() {
  const previous = reviewEditRecord.value;
  const base = previous?.status === 'conflict' ? personalReview(weeklyReview.value) : reviewBase.value;
  const merged = previous?.status === 'conflict'
    ? rebasePersonalReview(reviewBase.value, reviewDraft.value, base)
    : reviewDraft.value;
  const next = /^\d{4}-\d{2}-\d{2}$/.test(String(reviewDate.value || ''))
    ? { ...merged, reviewedOn: reviewDate.value }
    : merged;
  return submitReviewEdit({ base, next, recovering: Boolean(previous) });
}

const experimentSaving = ref(false);
const experimentMessage = ref('');
const experimentError = ref(false);

// Release R4: Single Main Focus (4DX D1-D3) — signed-in API + Guest localStorage fallback
const FOCUS_GOAL_GUEST_KEY = 'habuilt_guest_focus_goal_v1';
const focusGoal = ref(null);
const focusReadings = ref([]);
const focusHistory = ref([]);
const focusGoalSaving = ref(false);
const focusGoalError = ref('');

const focusLinkedHabitIds = computed(() => (
  Array.isArray(focusGoal.value?.linked_habit_ids)
    ? focusGoal.value.linked_habit_ids.map((id) => String(id))
    : []
));

const focusLinkedStats = computed(() => {
  const ids = new Set(focusLinkedHabitIds.value);
  let kept = 0;
  let scheduled = 0;
  for (const row of sundayWeekHabits.value || []) {
    if (!row || !ids.has(String(row.id))) continue;
    kept += Math.max(0, Number(row.kept) || 0);
    scheduled += Math.max(0, Number(row.scheduled) || 0);
  }
  return {
    kept,
    scheduled,
    pct: scheduled > 0 ? Math.round((kept / scheduled) * 100) : 0,
  };
});

const focusReviewStripStats = computed(() => {
  const history = Array.isArray(weeklyReview.value?.experimentHistory) ? weeklyReview.value.experimentHistory : [];
  const tweaksKept = history.filter((item) => item?.outcome === 'kept').length;
  const reviewsDone = weeklyReview.value?.reviewedOn ? 1 : 0;
  return { reviewsDone, tweaksKept, tweaksTotal: history.length };
});

function readGuestFocusGoal() {
  if (typeof localStorage === 'undefined') return { active: null, readings: [], history: [] };
  try {
    const raw = localStorage.getItem(FOCUS_GOAL_GUEST_KEY);
    if (!raw) return { active: null, readings: [], history: [] };
    const parsed = JSON.parse(raw);
    return {
      active: parsed?.active || null,
      readings: Array.isArray(parsed?.readings) ? parsed.readings : [],
      history: Array.isArray(parsed?.history) ? parsed.history : [],
    };
  } catch {
    return { active: null, readings: [], history: [] };
  }
}

function writeGuestFocusGoal(payload) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(FOCUS_GOAL_GUEST_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

function applyFocusGoalPayload(data) {
  focusGoal.value = data?.active || null;
  focusReadings.value = Array.isArray(data?.readings) ? data.readings : [];
  focusHistory.value = Array.isArray(data?.history) ? data.history : [];
}

async function loadFocusGoal() {
  if (isGuestActive.value) {
    applyFocusGoalPayload(readGuestFocusGoal());
    return;
  }
  const owner = effectiveUserId.value;
  if (!owner || owner === 'guest') return;
  try {
    const data = await callLocalApi('/api/focus-goal', 'GET', null, { returnError: true, expectedUserId: owner });
    if (data && !data.error && owner === effectiveUserId.value) {
      applyFocusGoalPayload(data);
    }
  } catch {
    // Non-blocking secondary load
  }
}

watch(effectiveUserId, () => { void loadFocusGoal(); }, { immediate: true });

function formatFocusGoalError(res, fallback) {
  if (res?.offline) {
    return 'You appear to be offline. Changes were not saved — try again when reconnected.';
  }
  return res?.error || fallback;
}

async function handleCreateFocusGoal(payload) {
  if (focusGoalSaving.value) return;
  focusGoalError.value = '';
  if (isGuestActive.value) {
    if (focusGoal.value) {
      focusGoalError.value = 'Archive or complete your current Main focus first.';
      return;
    }
    const created = {
      id: `fg-${Date.now()}`,
      status: 'active',
      ...payload,
    };
    const readings = payload.kind === 'numeric'
      ? [{ id: `fr-${Date.now()}`, focus_goal_id: created.id, recorded_on: payload.started_on, value: payload.from_value }]
      : [];
    const next = { active: created, readings, history: focusHistory.value };
    writeGuestFocusGoal(next);
    applyFocusGoalPayload(next);
    showToast('Main focus saved on this device.');
    return;
  }
  focusGoalSaving.value = true;
  try {
    const res = await callLocalApi('/api/focus-goal', 'POST', payload, { returnError: true });
    if (!res || res.error || res.status >= 400) {
      focusGoalError.value = formatFocusGoalError(res, 'Could not save Main focus.');
      return;
    }
    applyFocusGoalPayload(res);
    showToast('Main focus saved.');
  } finally {
    focusGoalSaving.value = false;
  }
}

async function handleAddFocusReading({ value, recorded_on }) {
  if (focusGoalSaving.value || !focusGoal.value) return;
  focusGoalError.value = '';
  if (isGuestActive.value) {
    const nextGoal = { ...focusGoal.value, current_value: value };
    const nextReadings = [...focusReadings.value, { id: `fr-${Date.now()}`, focus_goal_id: nextGoal.id, recorded_on, value }];
    const next = { active: nextGoal, readings: nextReadings, history: focusHistory.value };
    writeGuestFocusGoal(next);
    applyFocusGoalPayload(next);
    showToast('Number updated.');
    return;
  }
  focusGoalSaving.value = true;
  try {
    const res = await callLocalApi('/api/focus-goal/readings', 'POST', { value, recorded_on }, { returnError: true });
    if (!res || res.error || res.status >= 400) {
      focusGoalError.value = formatFocusGoalError(res, 'Could not update number.');
      return;
    }
    applyFocusGoalPayload(res);
    showToast('Number updated.');
  } finally {
    focusGoalSaving.value = false;
  }
}

async function handleToggleFocusMilestone(milestoneId) {
  if (focusGoalSaving.value || !focusGoal.value) return;
  focusGoalError.value = '';
  if (isGuestActive.value) {
    const nextMilestones = (focusGoal.value.milestones || []).map((m) => (
      String(m.id) === String(milestoneId) ? { ...m, done: !m.done } : m
    ));
    const next = { active: { ...focusGoal.value, milestones: nextMilestones }, readings: focusReadings.value, history: focusHistory.value };
    writeGuestFocusGoal(next);
    applyFocusGoalPayload(next);
    return;
  }
  focusGoalSaving.value = true;
  try {
    const res = await callLocalApi(`/api/focus-goal/milestones/${encodeURIComponent(milestoneId)}/toggle`, 'POST', {}, { returnError: true });
    if (!res || res.error || res.status >= 400) {
      focusGoalError.value = formatFocusGoalError(res, 'Could not update milestone.');
      return;
    }
    applyFocusGoalPayload(res);
  } finally {
    focusGoalSaving.value = false;
  }
}

async function handleArchiveFocusGoal(status) {
  if (focusGoalSaving.value || !focusGoal.value) return;
  focusGoalError.value = '';
  if (isGuestActive.value) {
    const closed = { ...focusGoal.value, status, completed_on: status === 'achieved' ? reviewDate.value : null };
    const next = { active: null, readings: [], history: [closed, ...focusHistory.value].slice(0, 10) };
    writeGuestFocusGoal(next);
    applyFocusGoalPayload(next);
    showToast(`Main focus marked ${status}.`);
    return;
  }
  focusGoalSaving.value = true;
  try {
    const res = await callLocalApi('/api/focus-goal/archive', 'POST', { status }, { returnError: true });
    if (!res || res.error || res.status >= 400) {
      focusGoalError.value = formatFocusGoalError(res, 'Could not close Main focus.');
      return;
    }
    applyFocusGoalPayload(res);
    showToast(`Main focus marked ${status}.`);
  } finally {
    focusGoalSaving.value = false;
  }
}

function syncExperimentIntoReviewState(nextExperiment, nextHistory, nextQuietWeek = undefined) {
  const patch = (target) => ({
    ...(target && typeof target === 'object' ? target : {}),
    activeExperiment: nextExperiment,
    experimentHistory: nextHistory,
    ...(nextQuietWeek !== undefined ? { quietWeek: nextQuietWeek } : {}),
  });
  weeklyReview.value = patch(weeklyReview.value);
  reviewBase.value = patch(reviewBase.value);
  reviewDraft.value = patch(reviewDraft.value);
}

async function saveWeeklyExperimentChange({
  nextHabits,
  nextExperiment,
  nextHistory,
  nextQuietWeek = undefined,
  successMessage,
}) {
  if (experimentSaving.value) return;
  experimentSaving.value = true;
  experimentError.value = false;
  experimentMessage.value = '';
  try {
    if (isGuestActive.value) {
      applyEditedHabits(nextHabits);
      syncExperimentIntoReviewState(nextExperiment, nextHistory, nextQuietWeek);
      serverSundaySummary.value = null;
      writeLocalDashboardCache();
      pushToNativeWidget();
      experimentMessage.value = successMessage;
      showToast(successMessage);
      return;
    }

    const owner = effectiveUserId.value;
    const outcome = await (persistChain = persistChain.then(async () => {
      const options = {
        returnError: true,
        expectedUserId: owner,
        signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(12000) : undefined,
      };
      const fresh = await callLocalApi('/api/user-settings', 'GET', null, options);
      if (owner !== effectiveUserId.value || getMemoryUser()?.id !== owner) {
        return { ok: false, message: 'Account changed. Please try again.' };
      }
      if (fresh?.error || fresh?.offline || fresh?.status >= 400) {
        return { ok: false, message: 'Couldn’t reach your account. Reconnect and try again.' };
      }
      const remoteHasList = Array.isArray(fresh?.custom_habits) && (listIsSaved(fresh.weekly_reviews) || fresh.custom_habits.length > 0);
      if (remoteHasList && !sameEditDefinitions(fresh.custom_habits, habitsReadyToSave())) {
        installEditorAccountList(fresh);
        return { ok: false, message: 'Your list changed on another device. Review it and try again.' };
      }
      const remoteReview = listIsSaved(fresh?.weekly_reviews)
        ? personalReview(fresh.weekly_reviews)
        : personalReview(weeklyReview.value);
      const mergedReview = {
        ...remoteReview,
        activeExperiment: nextExperiment,
        experimentHistory: nextHistory,
        ...(nextQuietWeek !== undefined ? { quietWeek: nextQuietWeek } : {}),
        listSaved: true,
      };
      const body = settingsColumns(nextHabits, mergedReview, fresh?.updated_at ?? null);
      const response = await callLocalApi('/api/user-settings', 'POST', body, options);
      if (owner !== effectiveUserId.value || getMemoryUser()?.id !== owner) {
        return { ok: false, message: 'Account changed. Please try again.' };
      }
      if (response?.status === 409 || response?.conflict) {
        installEditorAccountList(response);
        return { ok: false, message: 'Your list changed on another device. Refresh and try again.' };
      }
      if (!response?.success || response.guest) {
        return { ok: false, message: 'Couldn’t save your change. Try again when connected.' };
      }
      rememberedUpdatedAt = response.updated_at ?? fresh?.updated_at ?? null;
      revisionReady = true;
      openedWithoutLocalList = false;
      editorWriteVersion += 1;
      installScheduleHistory(response);
      applyEditedHabits(nextHabits);
      syncExperimentIntoReviewState(nextExperiment, nextHistory, nextQuietWeek);
      serverSundaySummary.value = null;
      writeLocalDashboardCache();
      pushToNativeWidget();
      void refreshSundayReview();
      return { ok: true };
    }).catch(() => ({ ok: false, message: 'Couldn’t save your change. Try again.' })));

    if (outcome?.ok) {
      experimentMessage.value = successMessage;
      showToast(successMessage);
    } else {
      experimentError.value = true;
      experimentMessage.value = outcome?.message || 'Couldn’t save your experiment. Try again.';
    }
  } finally {
    experimentSaving.value = false;
  }
}

function handleApplyExperiment({ nextHabit, experiment }) {
  if (!nextHabit || !experiment) return;
  const current = habitsReadyToSave();
  const nextHabits = current.map((habit) => (String(habit?.id) === String(nextHabit.id) ? nextHabit : habit));
  const nextHistory = Array.isArray(weeklyReview.value?.experimentHistory) ? weeklyReview.value.experimentHistory : [];
  return saveWeeklyExperimentChange({
    nextHabits,
    nextExperiment: experiment,
    nextHistory,
    successMessage: 'Experiment applied. Past check-in points stayed untouched.',
  });
}

function handleKeepExperiment() {
  const active = weeklyReview.value?.activeExperiment;
  if (!active) return;
  const nextHistory = appendExperimentHistory(weeklyReview.value?.experimentHistory, active, 'kept', reviewDate.value);
  return saveWeeklyExperimentChange({
    nextHabits: habitsReadyToSave(),
    nextExperiment: null,
    nextHistory,
    successMessage: 'Change kept and experiment closed.',
  });
}

function handleRevertExperiment() {
  const active = weeklyReview.value?.activeExperiment;
  if (!active) return;
  const { habits: nextHabits, outcome } = applyExperimentRevert(
    habitsReadyToSave(),
    active,
    weeklyReview.value?.quietWeek || null,
  );
  const nextHistory = appendExperimentHistory(weeklyReview.value?.experimentHistory, active, outcome, reviewDate.value);
  const message = outcome === 'deleted'
    ? 'Experiment closed (habit was already removed).'
    : 'Experiment reverted to its prior fields.';
  return saveWeeklyExperimentChange({
    nextHabits,
    nextExperiment: null,
    nextHistory,
    successMessage: message,
  });
}

function handleApplyQuietWeek({ coreHabitIds = [], includeToday = false } = {}) {
  const current = habitsReadyToSave();
  const { nextHabits, quietWeek } = buildQuietWeekDraft(current, coreHabitIds, reviewDate.value, { includeToday });
  const nextExperiment = weeklyReview.value?.activeExperiment || null;
  const nextHistory = Array.isArray(weeklyReview.value?.experimentHistory) ? weeklyReview.value.experimentHistory : [];
  return saveWeeklyExperimentChange({
    nextHabits,
    nextExperiment,
    nextHistory,
    nextQuietWeek: quietWeek,
    successMessage: `Quiet week active through ${quietWeek.endOn}. Past check-ins stayed untouched.`,
  });
}

function handleRestoreQuietWeek() {
  const currentQuiet = weeklyReview.value?.quietWeek;
  if (!currentQuiet) return;
  const nextHabits = restoreQuietWeek(
    habitsReadyToSave(),
    currentQuiet,
    weeklyReview.value?.activeExperiment || null,
  );
  const nextExperiment = weeklyReview.value?.activeExperiment || null;
  const nextHistory = Array.isArray(weeklyReview.value?.experimentHistory) ? weeklyReview.value.experimentHistory : [];
  return saveWeeklyExperimentChange({
    nextHabits,
    nextExperiment,
    nextHistory,
    nextQuietWeek: null,
    successMessage: 'Quiet week ended. Paused dates were cleared.',
  });
}

function showHabitEditNotice() {
  shellTab.value = 'habits';
  nextTick(() => editNotice.value?.focus());
}

function beginHabitDraft() {
  editBase.value = editDefinitions(habitsReadyToSave());
  recoveringHabitEdit.value = false;
}

function startEditingHabits(starters = false) {
  if (habitEditRecord.value) return showHabitEditNotice();
  beginHabitDraft();
  habitsDraft.value = editDefinitions(editBase.value);
  showStarterOptions.value = starters === true;
  habitsEditing.value = true;
}

function cancelEditingHabits() {
  if (habitEditSaving.value) return;
  habitsEditing.value = false;
  habitsDraft.value = [];
  showStarterOptions.value = false;
  nextTick(() => (editListButton.value || document.getElementById('habits-btn-add'))?.focus());
}

async function openHabitsFromCalendar() {
  isCalendarSyncModalOpen.value = false;
  shellTab.value = 'habits';
  if (habitsEditing.value && (draftChanged.value || recoveringHabitEdit.value)) return;
  if (habitsEditing.value) cancelEditingHabits();
  habitsView.value = 'list';
  await nextTick();
  await nextTick();
  habitListPanel.value?.focus();
}

const moveDraftHabit = (from, to) => {
  if (to < 0 || to >= habitsDraft.value.length) return;
  const item = habitsDraft.value.splice(from, 1)[0];
  habitsDraft.value.splice(to, 0, item);
};
function toggleDraftArchive(habit) {
  const row = habitsDraft.value.find(entry => entry.id === habit.id);
  if (row) row.archived = !row.archived;
}

function addStarterHabits(id) {
  const starters = id === undefined ? draftMissingStarters.value : draftMissingStarters.value.filter(habit => habit.id === id);
  habitsDraft.value.push(...editDefinitions(starters));
}

function replaceDraftWithStarters() {
  habitsDraft.value = editDefinitions(fallbackHabits.value);
}

async function saveHabits() {
  const submitted = await submitHabitEdit({
    base: editBase.value, next: habitsDraft.value, recovering: recoveringHabitEdit.value,
  });
  if (!submitted) return;
  cancelEditingHabits();
  if (habitEditRecord.value) showHabitEditNotice();
}

// ── Single Habit Form Modal Handlers (Quick Add & Edit) ──
const isHabitFormModalOpen = ref(false);
const editingHabitTarget = ref(null);
const defaultSlotForNewHabit = ref('morning');
const recoveredHabitList = ref(null);

const openAddHabitModal = (slot = 'morning') => {
  if (habitEditRecord.value) return showHabitEditNotice();
  if (habitsEditing.value) return;
  beginHabitDraft();
  recoveredHabitList.value = null;
  editingHabitTarget.value = null;
  defaultSlotForNewHabit.value = slot || 'morning';
  isHabitFormModalOpen.value = true;
};

const openEditHabitModal = (habit) => {
  if (habitEditRecord.value) return showHabitEditNotice();
  if (habitsEditing.value) return;
  beginHabitDraft();
  recoveredHabitList.value = null;
  editingHabitTarget.value = habit;
  isHabitFormModalOpen.value = true;
};

const closeHabitFormModal = () => {
  if (habitEditSaving.value) return;
  isHabitFormModalOpen.value = false;
  editingHabitTarget.value = null;
  recoveredHabitList.value = null;
};

async function submitSingleHabit(habitId, next) {
  const submitted = await submitHabitEdit({
    base: editBase.value, next, habitId, recovering: recoveringHabitEdit.value,
  });
  if (submitted) {
    closeHabitFormModal();
    if (habitEditRecord.value) showHabitEditNotice();
    else {
      armSavedSchedule({ prompt: true });
      nextTick(() => {
        if (document.activeElement === document.body) document.getElementById('habits-btn-add')?.focus();
      });
    }
  }
}

function cleanUpdatedHabit(existing, patch) {
  const merged = existing ? { ...existing, ...patch } : { ...patch };
  if (patch.pausedUntil === null) delete merged.pausedUntil;
  if (patch.startsOn === null) delete merged.startsOn;
  if (patch.endsOn === null) delete merged.endsOn;
  if (patch.weeklyTarget === null) delete merged.weeklyTarget;
  if (patch.trackingMode === null || patch.trackingMode === 'binary') {
    delete merged.trackingMode;
    delete merged.targetValue;
    delete merged.unit;
    delete merged.stepValue;
    delete merged.floorValue;
  }
  if (patch.targetValue === null) delete merged.targetValue;
  if (patch.unit === null) delete merged.unit;
  if (patch.stepValue === null) delete merged.stepValue;
  if (patch.floorLabel === null) delete merged.floorLabel;
  if (patch.floorValue === null) delete merged.floorValue;
  if (patch.floorPoints === null) delete merged.floorPoints;
  if (patch.skippedDates === null) delete merged.skippedDates;
  if (patch.reminderOffsetMinutes === null) delete merged.reminderOffsetMinutes;
  if (patch.reminderMuted === false) delete merged.reminderMuted;
  if (patch.afterHabitId === null) {
    delete merged.afterHabitId;
    delete merged.followUpDelayMinutes;
  }
  if (patch.followUpDelayMinutes === null) delete merged.followUpDelayMinutes;
  return merged;
}

function handleSaveHabitForm(habitData) {
  let next = editDefinitions(recoveredHabitList.value || editBase.value);
  const index = next.findIndex(habit => String(habit.id) === String(habitData.id));
  if (index < 0) next.push(cleanUpdatedHabit(null, habitData));
  else next[index] = cleanUpdatedHabit(next[index], habitData);
  if (habitData.archived === true) {
    next = clearStackReferences(next, habitData.id);
  }
  return submitSingleHabit(habitData.id, next);
}

function handleDuplicateHabitFromForm(duplicateData) {
  const next = editDefinitions(recoveredHabitList.value || editBase.value);
  next.push(cleanUpdatedHabit(null, duplicateData));
  return submitSingleHabit(duplicateData.id, next);
}

function handleEditHabitById(habitId) {
  const target = (localHabits.value || []).find(habit => String(habit.id) === String(habitId));
  if (target) openEditHabitModal(target);
}

const isRoutineShareModalOpen = ref(false);
const routineShareInitialTab = ref('print');
const pendingRoutineImport = ref(null);

function openRoutineShareModal(tab = 'print') {
  routineShareInitialTab.value = tab;
  isRoutineShareModalOpen.value = true;
}

async function handleApplyRoutineImport({ habits, addedCount, skippedCount, mode }) {
  if (habitEditSaving.value || !Array.isArray(habits)) return;
  if (habitEditRecord.value) {
    showToast('Finish your pending habit edit before importing a routine.');
    return;
  }
  const saved = editDefinitions(habitsReadyToSave());
  const next = editDefinitions(habits);
  const submitted = await submitHabitEdit({ base: saved, next, recovering: false });
  if (!submitted) {
    showToast('Couldn’t import this routine right now. Try again.');
    return;
  }
  isRoutineShareModalOpen.value = false;
  pendingRoutineImport.value = null;
  if (habitEditRecord.value) {
    showHabitEditNotice();
    return;
  }
  const noun = addedCount === 1 ? 'habit' : 'habits';
  if (mode === 'replace') showToast(`Replaced list with ${addedCount} ${noun}.`);
  else if (skippedCount > 0) showToast(`Added ${addedCount} ${noun} (${skippedCount} already on list).`);
  else showToast(`Added ${addedCount} ${noun} to your list.`);
}

function handleDeleteHabitFromForm(habitId) {
  const filtered = (recoveredHabitList.value || editBase.value).filter(habit => String(habit.id) !== String(habitId));
  const next = clearStackReferences(filtered, habitId);
  return submitSingleHabit(habitId, next);
}

function reviewHabitDraft() {
  const record = habitEditRecord.value;
  if (!record || habitEditSaving.value || record.status === 'queued') return;
  beginHabitDraft();
  recoveringHabitEdit.value = true;
  const next = rebaseHabitEdits(record.base, record.next, editBase.value);
  const target = next.find(habit => habit.id === record.habitId);
  if (target) {
    recoveredHabitList.value = next;
    editingHabitTarget.value = target;
    isHabitFormModalOpen.value = true;
  } else {
    habitsDraft.value = next;
    showStarterOptions.value = false;
    habitsEditing.value = true;
  }
}

// Rewards Editor Handlers
const startEditingRewards = () => {
  const source = Array.isArray(rewards.value) ? rewards.value : [];
  rewardsDraft.value = source.map((r, idx) => ({
    id: r.id || `reward-${Date.now()}-${idx}`,
    item: r.item || '',
    cost: Number(r.cost) !== undefined && !isNaN(Number(r.cost)) ? Number(r.cost) : 10,
    is_favorite: Boolean(r.is_favorite),
    kind: r.kind === 'rest' || r.kind === 'active' ? r.kind : null,
  }));
  rewardsEditing.value = true;
  rewardSaveError.value = '';
};

const cancelEditingRewards = () => {
  if (rewardsSaving.value) return;
  rewardsEditing.value = false;
  rewardsDraft.value = [];
  rewardSaveError.value = '';
};

const saveRewardsCatalog = async () => {
  if (rewardsSaving.value) return;
  rewardSaveError.value = '';
  const sanitized = (rewardsDraft.value || [])
    .filter(r => r.item && r.item.trim().length > 0)
    .map(r => ({
      id: r.id || `reward-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      item: r.item.trim(),
      cost: Math.max(1, Number(r.cost) || 10),
      is_favorite: Boolean(r.is_favorite),
      kind: r.kind === 'rest' || r.kind === 'active' ? r.kind : null,
    }));

  if (isGuestActive.value) {
    rewards.value = sanitized;
  } else {
    rewardsSaving.value = true;
    let saved;
    try {
      saved = await saveRewardCatalogToServer(sanitized);
    } catch {
      saved = null;
    } finally {
      rewardsSaving.value = false;
    }
    if (!saved) {
      rewardSaveError.value = 'The reward list could not be saved. Your draft is still here.';
      return;
    }
  }

  cancelEditingRewards();
  saveState();
  showToast('Reward list saved.');
};

const handleQuickAddReward = async (starter) => {
  if (!starter?.item || rewardsSaving.value) return;
  const entry = {
    id: `reward-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    item: String(starter.item).trim(),
    cost: Math.max(1, Number(starter.cost) || 4),
    is_favorite: false,
    kind: starter.kind === 'rest' || starter.kind === 'active' ? starter.kind : null,
  };
  const nextCatalog = [...(rewards.value || []), entry];
  if (isGuestActive.value) {
    rewards.value = nextCatalog;
    saveState();
    showToast(`Added: ${entry.item}`);
    return;
  }
  rewardsSaving.value = true;
  let saved;
  try {
    saved = await saveRewardCatalogToServer(nextCatalog);
  } catch {
    saved = null;
  } finally {
    rewardsSaving.value = false;
  }
  if (!saved) {
    showToast('Could not add that reward right now.');
    return;
  }
  saveState();
  showToast(`Added: ${entry.item}`);
};

const handleQuickAddStarterSet = async () => {
  if (rewardsSaving.value || (rewards.value || []).length > 0) return;
  const starterCatalog = CALM_DEFAULT_REWARDS.map((reward, index) => ({
    id: reward.id || `reward-starter-${index}`,
    item: String(reward.item).trim(),
    cost: Math.max(1, Number(reward.cost) || 4),
    is_favorite: false,
    kind: reward.kind === 'rest' || reward.kind === 'active' ? reward.kind : null,
  }));
  if (isGuestActive.value) {
    rewards.value = starterCatalog;
    saveState();
    showToast(`Added ${starterCatalog.length} starter rewards`);
    return;
  }
  rewardsSaving.value = true;
  let saved;
  try {
    saved = await saveRewardCatalogToServer(starterCatalog);
  } catch {
    saved = null;
  } finally {
    rewardsSaving.value = false;
  }
  if (!saved) {
    showToast('Could not add starter rewards right now.');
    return;
  }
  saveState();
  showToast(`Added ${starterCatalog.length} starter rewards`);
};

const handleToggleRewardFavorite = async (reward) => {
  if (!reward?.id || rewardFavoriteSavingId.value) return;
  const targetId = String(reward.id);
  const previousFav = Boolean(reward.is_favorite);
  const nextFav = !previousFav;
  rewards.value = (rewards.value || []).map((r) => (
    String(r.id) === targetId ? { ...r, is_favorite: nextFav } : r
  ));
  if (isGuestActive.value) {
    saveState();
    return;
  }
  rewardFavoriteSavingId.value = targetId;
  try {
    const result = await callLocalApi(
      `/api/rewards/${encodeURIComponent(targetId)}/favorite`,
      'PATCH',
      { is_favorite: nextFav },
      { returnError: true },
    );
    if (!result || result.error || result.balance === undefined) {
      rewards.value = (rewards.value || []).map((r) => (
        String(r.id) === targetId ? { ...r, is_favorite: previousFav } : r
      ));
      showToast('Could not update favorite right now.');
      return;
    }
    applyRewardPayload(result);
    saveState();
  } catch {
    rewards.value = (rewards.value || []).map((r) => (
      String(r.id) === targetId ? { ...r, is_favorite: previousFav } : r
    ));
    showToast('Could not update favorite right now.');
  } finally {
    rewardFavoriteSavingId.value = '';
  }
};

const restoreDefaultRewards = () => {
  if (rewardsSaving.value) return;
  rewardsDraft.value = defaultRewards.map(reward => ({
    ...reward,
    is_favorite: false,
    kind: reward.kind === 'rest' || reward.kind === 'active' ? reward.kind : null,
  }));
  rewardSaveError.value = '';
};

const addDraftReward = () => {
  rewardsDraft.value.push({
    id: `reward-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    item: '',
    cost: 10,
    is_favorite: false,
    kind: null,
  });
};

const removeDraftReward = (index) => {
  rewardsDraft.value.splice(index, 1);
};

const isRedeemingReward = ref(false);
const handleRedeemReward = async (r) => {
  if (!r || isRedeemingReward.value) return;
  if (isGuestActive.value) {
    showToast('Sign in to redeem a reward.');
    return;
  }
  isRedeemingReward.value = true;
  try {
    const result = await callLocalApi(`/api/rewards/${encodeURIComponent(r.id)}/redeem`, 'POST', {}, { returnError: true });
    if (result?.status === 422) {
      if (result.balance !== undefined) rewardBalanceFromServer.value = Number(result.balance) || 0;
      showToast('Not enough points to redeem that reward.');
      return;
    }
    if (!result || result.error) {
      showToast('That reward could not be redeemed.');
      return;
    }
    applyRewardPayload(result);
    const remaining = Number(result.balance) || 0;
    lastClaimedReward.value = {
      id: `${Date.now()}`,
      name: r.item,
      cost: Number(r.cost) || 0,
      remaining,
    };
    writeRewardNudgeSeen(remaining);
    showToast(`Claimed: ${r.item}`);
  } finally {
    isRedeemingReward.value = false;
  }
};

// Month Navigation
const goToPreviousMonth = () => {
  if (!props.canNavigatePrevMonth) return;
  const target = props.previousMonth;
  try {
    if (typeof window !== 'undefined' && window.__inertia_app) {
      router.visit(`/?month=${target.month}&year=${target.year}`);
      return;
    }
  } catch (e) {
    console.warn('Inertia navigation skipped, using SPA event navigation:', e);
  }
  emit('navigate-month', target);
  if (typeof window !== 'undefined') {
    const url = new URL(window.location.href);
    url.searchParams.set('month', target.month);
    url.searchParams.set('year', target.year);
    window.history.replaceState({}, '', url.toString());
  }
};
const goToNextMonth = () => {
  if (!props.canNavigateNextMonth) return;
  const target = props.nextMonth;
  try {
    if (typeof window !== 'undefined' && window.__inertia_app) {
      router.visit(`/?month=${target.month}&year=${target.year}`);
      return;
    }
  } catch (e) {
    console.warn('Inertia navigation skipped, using SPA event navigation:', e);
  }
  emit('navigate-month', target);
  if (typeof window !== 'undefined') {
    const url = new URL(window.location.href);
    url.searchParams.set('month', target.month);
    url.searchParams.set('year', target.year);
    window.history.replaceState({}, '', url.toString());
  }
};

// SPA URL Tab Synchronization
const syncTabWithUrl = () => {
  try {
    const params = new URLSearchParams(window.location.search);
    const tab = normalizeHabuiltTab(params.get('tab')) || 'today';
    shellTab.value = tab;
    activeMobileTab.value = tab;
  } catch { /* URL param fallback */ }
};

const handlePopState = (e) => {
  const tab = normalizeHabuiltTab(e.state?.tab);
  if (tab) {
    shellTab.value = tab;
    activeMobileTab.value = tab;
  } else {
    syncTabWithUrl();
  }
};

let clockInterval = null;
let cloudSyncInterval = null;
let nativeBackButtonHandle = null;

const handleAppResume = async () => {
  // Refresh time and the current, authorized partner status.
  updateCurrentClock();
  refreshPartnerLiveMetrics();

  // 2. Check if date rolled over midnight
  const now = new Date();
  const currentActualDay = now.getDate();
  const currentActualMonth = now.getMonth() + 1;
  const currentActualYear = now.getFullYear();

  if (props.isCurrentMonth && (props.month === currentActualMonth && props.year === currentActualYear)) {
    if (mobileDayIsToday.value || mobileSelectedDay.value === props.currentDay) {
      mobileSelectedDay.value = currentActualDay;
    }
  }

  // Signed-in widget check-ins are confirmed by the account ledger.
  await reconcileNativeWidget();
  if (!isSyncingCloud.value) syncCloudState(Capacitor.isNativePlatform());
};

const handleVisibilityChange = () => {
  if (document.visibilityState === 'visible') {
    handleAppResume();
  } else {
    refreshPartnerLiveMetrics();
  }
};

onMounted(() => {
  document.body.classList.add('has-calm-tabs');
  const tabs = calmTabs.value;
  if (tabs) {
    calmTabsCtx = createMotionContext(tabs);
    nextTick(() => syncCalmTabPill(true));
  }
  if (tabs && typeof ResizeObserver !== 'undefined') {
    const measureTabs = () => {
      if (getComputedStyle(tabs).position === 'fixed') {
        document.body.style.setProperty('--calm-tab-offset', `${tabs.offsetHeight + 5}px`);
      } else {
        document.body.style.removeProperty('--calm-tab-offset');
      }
      syncCalmTabPill(true);
    };
    calmTabsResize = new ResizeObserver(measureTabs);
    calmTabsResize.observe(tabs);
    measureTabs();
  }
  try {
    if (sessionStorage.getItem('habuilt_open_add_habit') === '1') {
      sessionStorage.removeItem('habuilt_open_add_habit');
      shellTab.value = 'habits';
      openAddHabitModal('morning');
    }
  } catch { /* storage is optional */ }
  nextTick(() => animateToday(shellFlow.value));

  // Check for shared protocol import in URL hash (#import-protocol=base64)
  if (typeof window !== 'undefined' && window.location.hash.includes('#import-protocol=')) {
    try {
      const hashData = window.location.hash.split('#import-protocol=')[1];
      const decoded = decodeProtocolFromHash(hashData);
      if (decoded) {
        importProtocolJson(decoded);
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        showToast(`Imported shared protocol: ${decoded.name}`);
      }
    } catch (e) {
      console.warn('Failed to import protocol from URL hash:', e);
    }
  }

  if (props.isCurrentMonth) {
    mobileSelectedDay.value = props.currentDay;
  }
  loadLocalState();
  syncTabWithUrl();
  ensureTodayMonth();
  syncCloudState(true);

  // High-efficiency reactive clock heartbeat (every 10s)
  clockInterval = setInterval(updateCurrentClock, 10000);
  // Periodic background cloud sync (every 60s)
  cloudSyncInterval = setInterval(() => {
    if (document.visibilityState === 'visible') {
      syncCloudState(false);
    }
  }, 60000);

  window.addEventListener('popstate', handlePopState);
  window.addEventListener('focus', handleAppResume);
  window.addEventListener('pageshow', handleAppResume);
  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);
  window.addEventListener('habuilt:read-failed', handleReadFailed);
  window.addEventListener('habuilt:sync-status', handleSyncStatus);
  window.addEventListener('zoeticoach:event-queued', updateOfflineQueueCount);
  window.addEventListener('zoeticoach:queue-flushed', updateOfflineQueueCount);
  updateOfflineQueueCount();
  window.addEventListener('keydown', handleZenKeyDown);
  document.addEventListener('visibilitychange', handleVisibilityChange);

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', handleSwPeriodicSync);
  }

  // ── Desktop PWA Install Prompt Capture (Chrome / Edge / Windows) ──
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt.value = e;
    canInstallPwa.value = true;
  });
  window.addEventListener('appinstalled', () => {
    canInstallPwa.value = false;
    deferredInstallPrompt.value = null;
    showToast('Habuilt is installed.');
  });

  // ── Realtime Multi-Device Check-In Subscription ──
  if (effectiveUserId.value && effectiveUserId.value !== 'guest') {
    realtimeCheckInsChannel = subscribeToHabitCheckIns(effectiveUserId.value, () => syncCloudState(true));

    // ── Realtime Partner Connection Sync Listener ──
    realtimePartnerChannel = subscribeToPartnerConnection(effectiveUserId.value, async (payload) => {
      if (payload?.new && payload.new.status === 'connected') {
        const partnerName = payload.new.alias || 'Partner';
        showToast(`Connected with ${partnerName}.`, 4500);
        firePartnerCelebration();
        const updated = await getPartnerConnection(effectiveUserId.value);
        if (updated) {
          activePartnerConnection.value = updated;
          refreshPartnerLiveMetrics();
        }
      } else if (payload?.new && payload.new.status === 'revoked') {
        activePartnerConnection.value = null;
        refreshPartnerLiveMetrics();
        showToast('Partner connection unlinked. Switched to Standalone mode.');
      }
    });
  }

  // ── Native Android Hardware / Gesture Back Button Handler ──
  if (typeof window !== 'undefined' && Capacitor.isNativePlatform()) {
    let lastBackPressTime = 0;
    try {
      App.addListener('backButton', () => {
        // 1. Close any open modal dialogs or drawers
        if (isSpotlightOpen.value) {
          isSpotlightOpen.value = false;
          return;
        }
        if (isDataBackupModalOpen.value) {
          if (!habitEditSaving.value) isDataBackupModalOpen.value = false;
          return;
        }
        if (isCalendarSyncModalOpen.value) {
          isCalendarSyncModalOpen.value = false;
          return;
        }
        if (isHabitFormModalOpen.value) {
          closeHabitFormModal();
          return;
        }
        if (habitsEditing.value) {
          habitsEditing.value = false;
          return;
        }
        if (rewardsEditing.value) {
          cancelEditingRewards();
          return;
        }
        if (isAppInstallModalOpen.value) {
          isAppInstallModalOpen.value = false;
          return;
        }
        if (isShareModalOpen.value) {
          isShareModalOpen.value = false;
          return;
        }
        if (partnerViewOpen.value) {
          partnerViewOpen.value = false;
          return;
        }
        if (tierDetailHabitId.value) {
          tierDetailHabitId.value = null;
          return;
        }
        if (habitNotesOpen.value) {
          habitNotesOpen.value = null;
          return;
        }

        // 2. If viewing another mobile tab (Focus, Stats, Rewards), return to Today tab
        if (activeMobileTab.value !== 'today') {
          activeMobileTab.value = 'today';
          return;
        }

        // 3. If navigated to a past day in the checklist, return to Today
        if (props.isCurrentMonth && mobileSelectedDay.value !== props.currentDay) {
          mobileGoToday();
          return;
        }

        // 4. On root Today screen: Double-tap back button within 2 seconds to exit app
        const now = Date.now();
        if (now - lastBackPressTime < 2000) {
          App.exitApp();
        } else {
          lastBackPressTime = now;
          showToast('Press back again to exit Habuilt', 2000);
          if (typeof navigator !== 'undefined' && navigator.vibrate) {
            navigator.vibrate(20);
          }
        }
      }).then(handle => {
        nativeBackButtonHandle = handle;
      }).catch(e => {
        console.warn('Capacitor backButton listener attach error:', e);
      });
    } catch (e) {
      console.warn('Capacitor backButton listener error:', e);
    }
  }
});

onBeforeUnmount(() => {
  clearSavedListRetryTimer();
  calmTabsResize?.disconnect();
  calmTabsCtx?.revert();
  calmTabsCtx = null;
  if (typeof window !== 'undefined') {
    window.removeEventListener('hashchange', handleRoutineHashFromUrl);
  }
  document.body.style.removeProperty('--calm-tab-offset');
  document.body.classList.remove('has-calm-tabs');
  if (nativeBackButtonHandle) {
    try { nativeBackButtonHandle.remove(); } catch {}
    nativeBackButtonHandle = null;
  }
  if (clockInterval) clearInterval(clockInterval);
  if (cloudSyncInterval) clearInterval(cloudSyncInterval);
  ++partnerRead;
  clearTimeout(partnerRefreshTimer);
  if (realtimeCheckInsChannel) {
    try { realtimeCheckInsChannel.unsubscribe(); } catch {}
  }
  if (realtimePartnerChannel) {
    try { realtimePartnerChannel.unsubscribe(); } catch {}
  }
  window.removeEventListener('popstate', handlePopState);
  window.removeEventListener('focus', handleAppResume);
  window.removeEventListener('pageshow', handleAppResume);
  window.removeEventListener('online', handleOnline);
  window.removeEventListener('offline', handleOffline);
  window.removeEventListener('habuilt:read-failed', handleReadFailed);
  window.removeEventListener('habuilt:sync-status', handleSyncStatus);
  window.removeEventListener('zoeticoach:event-queued', updateOfflineQueueCount);
  window.removeEventListener('zoeticoach:queue-flushed', updateOfflineQueueCount);
  window.removeEventListener('keydown', handleZenKeyDown);
  window.removeEventListener('habuilt:open-protocol-settings', handleOpenProtocolSettingsEvent);
  window.removeEventListener(CHECK_IN_REJECTED_EVENT, handleCheckInRejected);
  window.removeEventListener(CHECK_IN_SAVED_EVENT, handleCheckInSaved);
  window.removeEventListener(APPEARANCE_CHANGED_EVENT, handleAppearanceBroadcast);
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.removeEventListener('message', handleSwPeriodicSync);
  }
});
</script>

<template>
  <AppLayout :title="appName">
    <!-- Mobile Compact Bar (Persistent across Today, Focus, Stats & Rewards tabs) -->
    <MobileCompactBar
      :time-greeting="timeGreeting"
      :performance-grade="performanceGrade"
      :system-streak="systemStreak"
      :available-wallet="availableWallet"
      :today-points="todayPoints"
      :today-completed-count="todayCompletedCount"
      :total-habits="todayScheduledCount"
      :is-current-month="props.isCurrentMonth"
      :current-day="props.currentDay"
      :up-next-habit-info="upNextHabitInfo"
      :has-completed-day="hasCompletedDay"
      :display-name="displayName"
      :travel-mode="travelMode"
      :day-type="dayType"
      :day-type-label="getDayTypeLabel(dayType)"
      :zen-mode="zenMode"
      :notifications-supported="notificationsSupported"
      :due-now-notifications-enabled="dueNowNotificationsEnabled"
      :tier-thresholds="tierThresholds"
      :is-guest-active="isGuestActive"
      @toggle-up-next="toggleHabitForDay"
      @toggle-zen="toggleZenMode"
      @toggle-travel="toggleTravelMode"
      @share-scorecard="shareDailyScorecard"
      @toggle-notifications="handleToggleDueNowNotifications"
      @open-spotlight="openSpotlight"
      @open-calendar-sync="isCalendarSyncModalOpen = true"
      @open-partner-sync="partnerViewOpen = true"
      @open-partner-pair="isUniversalPartnerPairModalOpen = true"
      @open-protocol-wizard="isProtocolWizardOpen = true"
      @sign-out="emit('sign-out')"
    />

    <!-- Pinned Floating Deep Work Timer HUD -->
    <div
      v-if="timerState && shellTab !== 'focus'"
      class="deep-timer"
      :class="{
        'deep-timer--running': timerState.running,
        'deep-timer--paused': !timerState.running,
        'deep-timer--break': timerState.isBreak,
      }"
      role="region"
      aria-label="Active Focus Timer HUD"
    >
      <div class="deep-timer__bar">
        <button
          type="button"
          class="deep-timer__left"
          @click="shellTab = 'focus'"
          aria-label="Open Focus timer"
        >
          <span class="deep-timer__pulse" aria-hidden="true"></span>
          <span class="deep-timer__icon"><Timer class="icon-sm" /></span>
          <span class="deep-timer__time mono-num">{{ timerElapsedFormatted }}</span>
          <span class="deep-timer__target mono-num">/ {{ timerState.targetMin }}m</span>
          <span v-if="timerLinkedHabit" class="deep-timer__linked" :title="timerLinkedHabit.name">
            {{ timerLinkedHabit.name }}
          </span>
          <span v-else-if="timerState.isBreak" class="deep-timer__linked deep-timer__linked--break">
            Break
          </span>
        </button>
        <div class="deep-timer__right">
          <div
            class="deep-timer__progress-bar"
            :title="`${timerProgressPct}% complete (${timerRemainingFormatted} remaining)`"
          >
            <div class="deep-timer__progress-fill" :style="{ width: timerProgressPct + '%' }"></div>
          </div>
          <button
            v-if="!timerState.running"
            type="button"
            class="deep-timer__btn"
            @click="resumeDeepWorkTimer"
            title="Resume Focus Timer"
            aria-label="Resume Focus Timer"
          >
            <Play class="icon-xs" />
          </button>
          <button
            v-if="timerState.running"
            type="button"
            class="deep-timer__btn"
            @click="pauseDeepWorkTimer"
            title="Pause Focus Timer"
            aria-label="Pause Focus Timer"
          >
            <Pause class="icon-xs" />
          </button>
          <button
            type="button"
            class="deep-timer__btn deep-timer__btn--danger"
            @click="stopDeepWorkTimer"
            title="Stop & Dismiss Timer"
            aria-label="Stop Timer"
          >
            <X class="icon-xs" />
          </button>
        </div>
      </div>
    </div>

    <!-- Main Dashboard Flow (Multi-view SPA Tab Coordinator) -->
    <div class="dashboard-flow" ref="shellFlow" :class="{ 'dashboard-flow--zen': zenMode }">
      <header class="calm-chrome">
        <HabuiltLogo with-text :show-badge="false" size="sm" />
        <nav ref="calmTabs" class="calm-tabs" aria-label="Habuilt">
          <span ref="calmTabPillRef" class="calm-tab-pill" aria-hidden="true"></span>
          <button
            v-for="tab in primaryTabs"
            :key="tab.id"
            type="button"
            :data-tab="tab.id"
            :aria-current="shellTab === tab.id ? 'page' : undefined"
            :aria-describedby="tab.id === 'rewards' && showRewardReadyNudge ? 'rewards-ready-hint' : undefined"
            @click="shellTab = tab.id"
          >
            <span class="calm-tab-icon">
              <component :is="tab.icon" :size="20" aria-hidden="true" />
              <span v-if="tab.id === 'rewards' && showRewardReadyNudge" class="calm-tab-dot" data-reward-ready-dot aria-hidden="true"></span>
            </span>
            <span>{{ tab.label }}</span>
          </button>
        </nav>
        <div class="calm-header-actions">
          <button
            type="button"
            class="calm-insights-btn"
            :aria-current="shellTab === 'insights' ? 'page' : undefined"
            @click="shellTab = 'insights'"
          >
            <BarChart3 :size="16" aria-hidden="true" /> Insights
          </button>
          <button
            ref="calmAccountBtnRef"
            type="button"
            class="calm-account-btn"
            :aria-expanded="accountMenuOpen ? 'true' : 'false'"
            aria-haspopup="dialog"
            @click="openAccountMenu"
          >
            <UserRound :size="17" aria-hidden="true" /> Account
          </button>
        </div>
      </header>
      <span v-if="showRewardReadyNudge" id="rewards-ready-hint" class="sr-only">
        {{ affordableRewardsCount }} {{ affordableRewardsCount === 1 ? 'reward' : 'rewards' }} ready to redeem
      </span>
      <div
        v-if="habitEditRecord && !habitsEditing && !isHabitFormModalOpen"
        ref="editNotice"
        class="calm-edit-notice"
        tabindex="-1"
      >
        <p role="status">{{ habitEditSaving ? 'Saving habit changes…' : habitEditMessage }}</p>
        <template v-if="!habitEditSaving && habitEditRecord.status !== 'queued'">
          <button type="button" class="btn btn--secondary" @click="reviewHabitDraft">Review draft</button>
          <button type="button" class="btn btn--ghost" @click="discardHabitEdit">Discard draft</button>
        </template>
      </div>
      <TodayPlan
        v-if="shellTab === 'today'"
        :checklist="todayChecklist"
        :date="todayDate"
        :date-key="props.today"
        :loading="!props.isCurrentMonth || (isSyncingCloud && !visibleHabits.length && !weeklyReview.listSaved)"
        :next-is-due="todayNextIsDue"
        :reminder="todayReminder"
        :partner-status="todayPartnerStatus"
        :partner-date="partnerDay?.date"
        :points="todayPoints"
        :thresholds="tierThresholds"
        :habit-start="(habit) => getScheduleForHabit(habit)?.start || ''"
        :habit-phase="todayPhaseForHabit"
        :weekly-progress="weeklyProgressForHabit"
        :check-in-row-for="(habit) => checkInRowForDay(habit, props.currentDay)"
        :stack-anchor-for="(habit) => stackAnchorFor(habit, props.currentDay)"
        :stack-handoff="stackHandoff"
        :focus-habit-ids="focusLinkedHabitIds"
        :category-for="getHabitCategory"
        :category-meta-for="getTaxonomyCategoryMeta"
        @toggle="toggleTodayHabit"
        @start-stacked-habit="handleStartStackedHabit"
        @dismiss-stack-handoff="stackHandoff = null"
        @step-progress="(habit) => handleStepHabitProgress(habit, props.currentDay)"
        @log-floor="(habit) => handleLogHabitFloor(habit, props.currentDay)"
        @log-full="(habit) => handleLogHabitFull(habit, props.currentDay)"
        @add="openAddHabitModal('morning')"
        @schedule="shellTab = 'habits'"
        @open-reminders="isProtocolSettingsOpen = true"
      >
        <template #partner>
          <HouseholdDayCard
            :key="partnerUserId"
            :partner-status="partnerDay?.status"
            :suggested-day-type="dayType"
          />
        </template>
      </TodayPlan>

      <Teleport to="body">
        <div v-if="accountMenuOpen" class="calm-sheet">
          <button type="button" class="calm-sheet__backdrop" aria-label="Close account menu" @click="closeAccountMenu(true)"></button>
          <div
            ref="calmAccountDialogRef"
            class="calm-account"
            role="dialog"
            aria-modal="true"
            aria-label="Account"
            @keydown.tab="handleAccountSheetTab"
          >
            <div class="calm-account__bar">
              <h2>Account</h2>
              <button type="button" class="calm-account__close" aria-label="Close account" @click="closeAccountMenu(true)"><X :size="19" aria-hidden="true" /></button>
            </div>
            <div class="calm-account__group">
              <button type="button" @click="closeAccountMenu(false); shellTab = 'focus'"><Timer :size="18" aria-hidden="true" /> Focus <ChevronRight :size="16" aria-hidden="true" /></button>
              <button type="button" @click="closeAccountMenu(false); shellTab = 'insights'"><BarChart3 :size="18" aria-hidden="true" /> Insights <ChevronRight :size="16" aria-hidden="true" /></button>
            </div>
            <div class="calm-account__group">
              <button type="button" @click="closeAccountMenu(false); isProtocolSettingsOpen = true"><Settings :size="18" aria-hidden="true" /> Settings <ChevronRight :size="16" aria-hidden="true" /></button>
              <button type="button" @click="closeAccountMenu(false); isUniversalPartnerPairModalOpen = true"><Users :size="18" aria-hidden="true" /> Partner <ChevronRight :size="16" aria-hidden="true" /></button>
              <a href="/help" @click="closeAccountMenu(false)"><BookOpen :size="18" aria-hidden="true" /> Help <ChevronRight :size="16" aria-hidden="true" /></a>
              <a href="/changelog" @click="closeAccountMenu(false)"><Sparkles :size="18" aria-hidden="true" /> What’s new <ChevronRight :size="16" aria-hidden="true" /></a>
              <button type="button" @click="startAccountExport"><Download :size="18" aria-hidden="true" /> Export account (JSON)</button>
              <button type="button" @click="closeAccountMenu(false); emit('sign-out')">Sign out</button>
            </div>
          </div>
        </div>
      </Teleport>



      <!-- ── SECTION: DEDICATED DEEP WORK FOCUS STATION (Focus Tab on Mobile) ── -->
      <div v-if="shellTab === 'focus'" data-calm-panel class="calm-focus-wrap">
        <div class="calm-tool-bar calm-tool-bar--compact">
          <button type="button" class="calm-tool-bar__back" @click="shellTab = 'today'">← Back to Today</button>
          <span class="calm-tool-bar__hint">Deep work &amp; soundscapes</span>
        </div>
        <DeepWorkStation
          :timer-state="timerState"
          :timer-launcher-duration="timerLauncherDuration"
          :custom-timer-min="customTimerMin"
          :timer-launcher-habit-id="timerLauncherHabitId"
          :timer-sound-enabled="timerSoundEnabled"
          :timer-goal-text="timerGoalText"
          :timer-ritual-line="timerRitualLine"
          :timer-hide-countdown="timerHideCountdown"
          :last-completed-session-id="lastCompletedSessionId"
          :timer-progress-pct="timerProgressPct"
          :timer-elapsed-formatted="timerElapsedFormatted"
          :timer-remaining-formatted="timerRemainingFormatted"
          :timer-linked-habit="timerLinkedHabit"
          :timer-habit-options="timerHabitOptions"
          :current-day="props.currentDay"
          :has-completed-day="hasCompletedDay"
          :soundscape-type="soundscapeType"
          :soundscape-volume="soundscapeVolume"
          :is-soundscape-playing="isSoundscapePlaying"
          @update:custom-timer-min="val => customTimerMin = val"
          @update:timer-launcher-duration="val => timerLauncherDuration = val"
          @update:timer-launcher-habit-id="val => timerLauncherHabitId = val"
          @update:timer-sound-enabled="val => timerSoundEnabled = val"
          @update:timer-goal-text="val => timerGoalText = val"
          @update:timer-ritual-line="val => timerRitualLine = val"
          @update:timer-hide-countdown="setHideCountdown"
          @set-soundscape-type="setSoundscapeType"
          @update-soundscape-volume="updateSoundscapeVolume"
          @toggle-soundscape-manual="toggleSoundscapeManual"
          @start-timer="startDeepWorkTimer"
          @pause-timer="pauseDeepWorkTimer"
          @resume-timer="resumeDeepWorkTimer"
          @stop-timer="stopDeepWorkTimer"
          @start-break="startBreakTimer"
          @save-feel-check="saveFeelCheck"
          @mark-linked-kept="(hid) => { const h = (localHabits || []).find(item => String(item.id) === String(hid)); if (h && !hasCompletedDay(h, props.currentDay)) toggleHabitForDay(h, props.currentDay); }"
          @back-to-today="shellTab = 'today'"
        />
        <FocusGoalCard
          :goal="focusGoal"
          :readings="focusReadings"
          :history="focusHistory"
          :habits="visibleHabits"
          :today-date="reviewDate"
          :linked-consistency-pct="focusLinkedStats.pct"
          :saving="focusGoalSaving"
          :error-message="focusGoalError"
          @create-goal="handleCreateFocusGoal"
          @add-reading="handleAddFocusReading"
          @toggle-milestone="handleToggleFocusMilestone"
          @archive-goal="handleArchiveFocusGoal"
          @open-calendar-sync="isCalendarSyncModalOpen = true"
        />
      </div>

      <!-- Habits list and calendar -->
      <section
        data-calm-panel
        class="mobile-tab-section calm-page"
        :class="[shellTab === 'habits' ? 'mobile-tab-section--active' : '']"
        id="habits"
      >
        <div v-if="!habitsEditing" class="calm-page__head calm-habits-head">
          <div>
            <h1>Habits</h1>
            <p>Manage your list and see past check-ins.</p>
          </div>
          <div class="section-actions-wrap calm-habits-head__controls">
            <div class="habits-views" role="group" aria-label="Habits view">
              <button type="button" :aria-pressed="habitsView === 'list'" @click="habitsView = 'list'">List</button>
              <button type="button" :aria-pressed="habitsView === 'calendar'" @click="habitsView = 'calendar'">Calendar</button>
            </div>
            <button v-if="localHabits.length" id="habits-btn-edit" ref="editListButton" type="button" class="btn btn--secondary" @click="startEditingHabits()">
              <Edit3 class="icon-sm" aria-hidden="true" /> <span>Manage list</span>
            </button>
            <button id="habits-btn-share" type="button" class="btn btn--secondary" @click="openRoutineShareModal('print')">
              <span>Share &amp; print</span>
            </button>
            <button id="habits-btn-add" type="button" class="btn btn--primary-action" @click="openAddHabitModal('morning')">
              <Plus class="icon-sm" aria-hidden="true" /> <span>Add a habit</span>
            </button>
          </div>
        </div>

        <!-- Habits Editor Modal / Panel -->
        <HabitEditorModal
          v-if="habitsEditing"
          :habits-draft="habitsDraft"
          :saving="habitEditSaving"
          :changed="draftChanged"
          :recovering="recoveringHabitEdit"
          :starter-habits="draftMissingStarters"
          :show-starter-options="showStarterOptions"
          @move-draft-habit="moveDraftHabit"
          @toggle-archive="toggleDraftArchive"
          @add-starters="addStarterHabits"
          @replace-with-starters="replaceDraftWithStarters"
          @open-calendar-sync="isCalendarSyncModalOpen = true"
          @open-routine-share="openRoutineShareModal('print')"
          @cancel="cancelEditingHabits"
          @save="saveHabits"
        />

        <!-- Zen Focus Mode Active Notice & Fast Exit Bar -->
        <div v-if="zenMode" class="dashboard-flow--zen-banner">
          <span><strong>Zen flow is on.</strong> The extra cards are hidden.</span>
          <button
            type="button"
            class="dashboard-flow--zen-banner__btn"
            @click="toggleZenMode"
            title="Exit Zen Mode (Press Z)"
          >
            Exit Zen Mode (Z)
          </button>
        </div>

        <div v-if="!habitsEditing && habitsView === 'list'" ref="habitListPanel" role="region" aria-label="Habit list" tabindex="-1">
          <TodayChecklist
            :mobile-day="mobileDay"
            :mobile-day-label="mobileDayLabel"
            :mobile-day-is-today="mobileDayIsToday"
            :mobile-day-is-future="mobileDayIsFuture"
            :month-days="props.monthDays"
            :month="props.month"
            :year="props.year"
            :is-current-month="props.isCurrentMonth"
            :active-time-filter="activeTimeFilter"
            :time-slot-counts="timeSlotCounts"
            :time-slot-completed="timeSlotCompleted"
            :time-slot-definitions="dynamicTimeSlotDefinitions"
            :get-current-time-block="getCurrentTimeBlock"
            :visible-habits="visibleHabits"
            :missing-default-habits="missingDefaultHabits"
            :timeline-grouped-habits="timelineGroupedHabits"
            :schedule-filter-mode="scheduleFilterMode"
            :today-date="reviewDate"
            :weekly-progress="(habit) => weeklyProgressForHabit(habit, `${props.year}-${String(props.month).padStart(2, '0')}-${String(mobileDay).padStart(2, '0')}`)"
            :check-in-row-for="checkInRowForDay"
            :stack-anchor-for="stackAnchorFor"
            :scheduled-habits-count="scheduledHabitsCount"
            :total-master-habits-count="totalHabits"
            :is-slot-collapsed="isSlotCollapsed"
            :is-habit-up-next="isHabitUpNext"
            :up-next-habit-info="upNextHabitInfo"
            :has-completed-day="hasCompletedDay"
            :pending-cells="pendingCells"
            :key-for="keyFor"
            :get-habit-tier="getHabitTier"
            :get-tier-descriptions="getTierDescriptions"
            :tier-color-class="tierColorClass"
            :get-habit-category="getHabitCategory"
            :get-category-meta="getTaxonomyCategoryMeta"
            :tier-detail-habit-id="tierDetailHabitId"
            :habit-notes-open="habitNotesOpen"
            :get-habit-note="getHabitNote"
            :on-touch-start="onTouchStart"
            :on-touch-end="onTouchEnd"
            :current-day="props.currentDay"
            @prev-day="mobilePrevDay"
            @next-day="mobileNextDay"
            @set-day="setMobileDay"
            @go-today="mobileGoToday"
            @update:active-time-filter="val => activeTimeFilter = val"
            @toggle-schedule-filter="scheduleFilterMode = (scheduleFilterMode === 'scheduled' ? 'all' : 'scheduled')"
            @toggle-travel="toggleTravelMode"
            @restore-defaults="startEditingHabits(true)"
            @toggle-slot-collapse="toggleSlotCollapse"
            @toggle-habit="toggleHabitForDay"
            @step-progress="handleStepHabitProgress"
            @log-floor="handleLogHabitFloor"
            @log-full="handleLogHabitFull"
            @toggle-tier-detail="toggleTierDetail"
            @set-tier="setHabitTier"
            @toggle-note="toggleHabitNote"
            @set-note="setHabitNote"
            @edit-habit="openEditHabitModal"
            @batch-complete-slot="handleBatchCompleteSlot"
            @open-protocol-wizard="isProtocolWizardOpen = true"
          />
        </div>
        <MonthGrid
          v-else-if="!habitsEditing"
          :days="heatmapData"
          :month="props.month"
          :year="props.year"
          :selected-day="mobileDay"
          :week-start="weekStart"
          :can-go-back="props.canNavigatePrevMonth"
          :can-go-forward="props.canNavigateNextMonth && !props.isCurrentMonth && !props.isFutureMonth"
          @previous-month="emit('navigate-month', props.previousMonth)"
          @next-month="emit('navigate-month', props.nextMonth)"
          @select-day="showHabitDay"
        />
      </section>

      <!-- ── SECTION: PERFORMANCE ANALYTICS (Stats Tab on Mobile) ── -->
      <section
        data-calm-panel
        class="mobile-tab-section calm-page"
        :class="[shellTab === 'insights' ? 'mobile-tab-section--active' : '']"
        id="analytics"
      >
        <div class="calm-page__head">
          <h1>Insights</h1>
          <div class="insights-period" role="group" aria-label="Insights month">
            <button type="button" class="btn btn--secondary" aria-label="Previous insights month" :disabled="!props.canNavigatePrevMonth" @click="emit('navigate-month', props.previousMonth)">
              <ChevronLeft :size="18" aria-hidden="true" />
            </button>
            <span aria-live="polite">{{ monthLabel }} {{ props.year }}</span>
            <button type="button" class="btn btn--secondary" aria-label="Next insights month" :disabled="!props.canNavigateNextMonth || props.isCurrentMonth || props.isFutureMonth" @click="emit('navigate-month', props.nextMonth)">
              <ChevronRight :size="18" aria-hidden="true" />
            </button>
          </div>
        </div>
        <PerformanceAnalytics
          v-if="shellTab === 'insights'"
          :heatmap-data="heatmapData"
          :hovered-heatmap-day="hoveredHeatmapDay"
          :hovered-heatmap-cell="hoveredHeatmapCell"
          :habit-streaks="habitStreaks"
          :biomarkers="biomarkersState"
          :hydration-ml="hydrationMlState"
          :month-scope="monthScope"
          :month="props.month"
          :year="props.year"
          :current-day="props.currentDay"
          :habits="localHabits"
          :display-name="displayName"
          :week-start="weekStart"
          :focus-goal="focusGoal"
          :focus-readings="focusReadings"
          :today-date="reviewDate"
          :reviews-done="focusReviewStripStats.reviewsDone"
          :tweaks-kept="focusReviewStripStats.tweaksKept"
          :tweaks-total="focusReviewStripStats.tweaksTotal"
          :linked-habit-kept="focusLinkedStats.kept"
          :linked-habit-scheduled="focusLinkedStats.scheduled"
          :focus-sessions="focusSessions"
          @update:hovered-heatmap-day="val => hoveredHeatmapDay = val"
          @select-heatmap-day="showHabitDay"
          @open-habits="shellTab = 'habits'"
          @open-review="shellTab = 'review'"
          @toast="msg => showToast(msg)"
        />
      </section>

      <details v-if="shellTab === 'insights'" class="calm-page calm-advanced" @toggle="showAdherence = $event.currentTarget.open">
        <summary>Check-in consistency</summary>
        <ZoetiCoachAdherenceHud
          v-if="showAdherence"
          :user-id="effectiveUserId"
          :display-name="displayName"
          :current-day="props.currentDay"
          :consistency-score="consistencyScore"
          :system-streak="systemStreak"
          :today-completed-count="todayCompletedCount"
          :today-scheduled-count="todayScheduledCount"
          :today-habits="todayScheduledHabits"
        />
      </details>

      <details v-if="shellTab === 'insights'" class="calm-page calm-advanced">
        <summary>Audio summary &amp; backups</summary>
        <InsightsToolsCard
          ref="cockpitRef"
          :display-name="displayName"
          :day-type-label="getDayTypeLabel(dayType)"
          :current-day="props.currentDay"
          :today-points="todayPoints"
          :today-habits="todayScheduledHabits"
          :all-habits="localHabits"
          :system-streak="systemStreak"
          :has-completed-day="hasCompletedDay"
          :biomarkers="biomarkersState"
          :hydration-ml="hydrationMlState"
          :tier-thresholds="tierThresholds"
          :week-completed-count="sundaySummary.completed_slots"
          :month="props.month"
          :year="props.year"
          @update-biomarkers="handleUpdateBiomarkers"
          @update-hydration="handleUpdateHydration"
          @open-data-backup="isDataBackupModalOpen = true"
          @toast="msg => showToast(msg)"
        />
      </details>

      <!-- ── SECTION: REWARDS SHOP (Rewards Tab on Mobile) ── -->
      <section
        data-calm-panel
        class="mobile-tab-section calm-page"
        :class="[shellTab === 'rewards' ? 'mobile-tab-section--active' : '']"
        id="rewards"
      >
        <div class="calm-page__head"><div><h1>Rewards</h1><p>Spend your earned points on rewards you choose.</p></div></div>

        <RewardShop
          :available-wallet="availableWallet"
          :monthly-total-earned="monthlyTotalEarned"
          :total-earned="totalPointsEarned"
          :total-spent="totalPointsSpent"
          :rewards-editing="rewardsEditing"
          :rewards-draft="rewardsDraft"
          :rewards-saving="rewardsSaving"
          :reward-save-error="rewardSaveError"
          :active-rewards="rewards"
          :reward-ledger="rewardLedger"
          :is-redeeming="isRedeemingReward"
          :favorite-saving-id="rewardFavoriteSavingId"
          :last-claimed-receipt="lastClaimedReward"
          :can-afford-reward="r => availableWallet >= r.cost"
          @start-editing="startEditingRewards"
          @cancel-editing="cancelEditingRewards"
          @save-rewards="saveRewardsCatalog"
          @restore-default-rewards="restoreDefaultRewards"
          @add-draft-reward="addDraftReward"
          @remove-draft-reward="removeDraftReward"
          @redeem-reward="handleRedeemReward"
          @toggle-favorite="handleToggleRewardFavorite"
          @quick-add-reward="handleQuickAddReward"
          @quick-add-starter-set="handleQuickAddStarterSet"
          @dismiss-receipt="lastClaimedReward = null"
        />
      </section>

      <!-- ── SECTION: SUNDAY REVIEW ── -->
      <section
        data-calm-panel
        class="mobile-tab-section calm-page"
        :class="[shellTab === 'review' ? 'mobile-tab-section--active' : '']"
        id="weekly-review"
      >
        <div class="calm-page__head"><div><h1>Review</h1><p>Look back on the week and decide what to keep doing.</p></div></div>
        <SundayReview
          :weekly-review="reviewDraft"
          :save-message="reviewSaveMessage"
          :save-error="['failed', 'conflict'].includes(reviewEditRecord?.status)"
          :save-disabled="reviewSaving || reviewEditRecord?.status === 'queued'"
          :has-unsaved-changes="reviewHasUnsavedChanges"
          :title="sundaySummary.title"
          :share-text="sundayShareText"
          :completed-slots="sundaySummary.completed_slots"
          :scheduled-completed-slots="sundaySummary.scheduled_completed_slots"
          :unknown-schedule-days="sundaySummary.unknown_schedule_days"
          :open-slots="sundaySummary.open_slots"
          :missed-slots="sundaySummary.missed_slots"
          :streak-days="sundaySummary.streak"
          :week-days="sundayWeekDays"
          :week-habits="sundayWeekHabits"
          :weekly-goals="sundaySummary.weekly_goals || []"
          :last-week="sundaySummary.last_week || null"
          :habit-comparisons="sundaySummary.habit_comparisons || {}"
          :habits="visibleHabits"
          :check-ins="sundayReviewCheckIns"
          :today-date="reviewDate"
          :week-start-day="weekStart"
          :experiment-saving="experimentSaving"
          :quiet-week-saving="experimentSaving"
          :experiment-message="experimentMessage"
          :experiment-error="experimentError"
          :focus-goal="focusGoal"
          :focus-readings="focusReadings"
          :linked-consistency-pct="focusLinkedStats.pct"
          @save-review="saveReviewDraft"
          @edit-habit="handleEditHabitById"
          @apply-experiment="handleApplyExperiment"
          @keep-experiment="handleKeepExperiment"
          @revert-experiment="handleRevertExperiment"
          @apply-quiet-week="handleApplyQuietWeek"
          @restore-quiet-week="handleRestoreQuietWeek"
          @toast="msg => showToast(msg)"
        />
      </section>

      <!-- Offline State & Background Sync Indicator Pill -->
      <transition name="offline-pill-fade">
        <div
          v-if="isOffline || visibleDeadLetterCount > 0"
          id="offline-status-pill"
          class="offline-pill"
          :class="{ 'offline-pill--attention': visibleDeadLetterCount > 0 }"
          role="status"
          aria-live="polite"
        >
          <div class="offline-pill__content">
            <span class="offline-pill__icon" aria-hidden="true">
              <WifiOff class="icon-xs" />
            </span>
            <div class="offline-pill__text">
              <span class="offline-pill__title">{{ visibleDeadLetterCount > 0 ? 'Sync stopped' : 'Offline Mode' }}</span>
              <span class="offline-pill__sub">
                <template v-if="visibleDeadLetterCount > 0">
                  {{ visibleDeadLetterCount }} change{{ visibleDeadLetterCount > 1 ? 's' : '' }} stopped retrying.
                  <template v-if="widgetDeadLetterCount > 0"> {{ widgetDeadLetterCount }} from the phone.</template>
                  {{ deadLetterMessage }}
                </template>
                <template v-else-if="isOffline">
                  {{ offlineQueuedCount > 0 ? `${offlineQueuedCount} action${offlineQueuedCount > 1 ? 's' : ''} queued locally` : 'Changes saved locally' }}
                </template>
              </span>
            </div>
          </div>
          <div v-if="deadLetterCount > 0" class="offline-pill__actions">
            <button
              id="btn-retry-dead-letters"
              type="button"
              class="offline-pill__sync-btn"
              @click="retryStoppedSync"
              aria-label="Retry changes that stopped syncing"
            >
              <RefreshCw class="icon-xs" />
              <span>Retry</span>
            </button>
            <button
              id="btn-discard-dead-letters"
              type="button"
              class="offline-pill__discard-btn"
              @click="discardStoppedSync"
              aria-label="Discard changes that stopped syncing"
            >
              <span>Discard</span>
            </button>
          </div>
        </div>
      </transition>

      <!-- Global Floating Toast Notification & Optimistic Undo Capsule -->
      <transition name="toast-fade">
        <div v-if="undoToastAction" class="habuilt-floating-toast habuilt-floating-toast--undo" role="alert">
          <span class="habuilt-floating-toast__badge">
            <CheckSquare v-if="!undoToastAction.wasDone" class="icon-xs" />
            <RotateCcw v-else class="icon-xs" />
          </span>
          <span class="habuilt-floating-toast__msg">
            <template v-if="!undoToastAction.wasDone">
              Marked <strong>{{ undoToastAction.habitName }}</strong> done (+{{ undoToastAction.points }} pts)
            </template>
            <template v-else>
              Unchecked <strong>{{ undoToastAction.habitName }}</strong>
            </template>
          </span>
          <button
            type="button"
            class="habuilt-floating-toast__undo-btn"
            @click="executeUndo"
            title="Undo this action"
          >
            Undo (5s)
          </button>
          <div class="habuilt-floating-toast__progress-bar">
            <div class="habuilt-floating-toast__progress-fill"></div>
          </div>
        </div>
        <div v-else-if="toastMessage" class="habuilt-floating-toast" role="status" aria-live="polite">
          <span>{{ toastMessage }}</span>
        </div>
      </transition>

      <!-- Share Daily Scorecard Modal (Energetic Creative Image Generator) -->
      <ShareScorecardModal
        v-if="lazyModalsLoaded.share"
        :is-open="isShareModalOpen"
        :display-name="displayName"
        :level-title="levelTitle"
        :level="levelData?.level || 1"
        :streak="systemStreak?.current || 0"
        :wallet="availableWallet || 0"
        :today-points="todayPoints || 0"
        :today-target="15"
        :tier-title="autoProtocolTier?.title || 'Daily Protocol'"
        :completed-count="todayCompletedCount || 0"
        :total-habits="todayScheduledCount || 0"
        :performance-grade="performanceGrade"
        :completed-habits-list="todayCompletedHabitsList"
        :date-label="mobileDayIsToday ? '' : mobileDayLabel"
        :is-partner-paired="isPartnerPaired"
        :partner-display-name="partnerDisplayName"
        :partner-day="partnerDay"
        @close="isShareModalOpen = false"
        @toast="msg => showToast(msg)"
        @open-partner-pair="isUniversalPartnerPairModalOpen = true"
      />

      <!-- Single Habit Add/Edit Modal (Time Pickers, Custom Schedule & Points) -->
      <HabitFormModal
        :is-open="isHabitFormModalOpen"
        :habit="editingHabitTarget"
        :habits="localHabits"
        :habit-timing="getScheduleForHabit(editingHabitTarget)"
        :today-date="reviewDate"
        :week-start="weekStart"
        :saving="habitEditSaving"
        :recovering="recoveringHabitEdit"
        :default-slot="defaultSlotForNewHabit"
        :active-protocol-id="activeProtocolId || activeProtocol?.id || 'default'"
        :user-id="effectiveUserId"
        @close="closeHabitFormModal"
        @save="handleSaveHabitForm"
        @duplicate="handleDuplicateHabitFromForm"
        @archive="handleSaveHabitForm"
        @delete="handleDeleteHabitFromForm"
      />

      <!-- App & Live Notifications Hub Modal (Windows Desktop PWA & Android APK) -->
      <AppInstallModal
        v-if="lazyModalsLoaded.install"
        :is-open="isAppInstallModalOpen"
        :notifications-supported="notificationsSupported"
        :notifications-enabled="dueNowNotificationsEnabled"
        :permission-state="notificationPermission"
        :can-install-pwa="canInstallPwa"
        :background-push-enabled="webPushState.subscribed"
        @close="isAppInstallModalOpen = false"
        @toast="msg => showToast(msg)"
        @trigger-install-pwa="handleTriggerInstallPwa"
        @toggle-notifications="handleToggleDueNowNotifications"
        @test-notification="handleSendTestNotification"
      />

      <!-- Spotlight Command Palette Modal (Cmd+K / Ctrl+K) -->
      <SpotlightCommandModal
        v-if="lazyModalsLoaded.spotlight"
        :is-open="isSpotlightOpen"
        :habits="todayScheduledHabits"
        :has-completed-day="hasCompletedDay"
        :current-day="props.currentDay"
        :day-type="dayType"
        :day-type-label="getDayTypeLabel(dayType)"
        :active-tab="activeMobileTab"
        :due-now-notifications-enabled="dueNowNotificationsEnabled"
        @close="isSpotlightOpen = false"
        @open="isSpotlightOpen = true"
        @toggle-habit="habit => toggleHabitForDay(habit, props.currentDay)"
        @start-timer="(min, hId) => { activeMobileTab = 'focus'; startDeepWorkTimer(min, hId); }"
        @set-tab="tab => activeMobileTab = tab"
        @toggle-zen="toggleZenMode"
        @toggle-travel="toggleTravelMode"
        @open-add-habit="() => openAddHabitModal('morning')"
        @open-share-scorecard="() => isShareModalOpen = true"
        @toggle-notifications="handleToggleDueNowNotifications"
        @trigger-celebration="() => fireTierMilestone('full')"
        @open-backup="isDataBackupModalOpen = true"
        @open-calendar-sync="isCalendarSyncModalOpen = true"
        @open-partner-sync="partnerViewOpen = true"
        @open-partner-pair="isUniversalPartnerPairModalOpen = true"
        @open-protocol-wizard="isProtocolWizardOpen = true"
        @open-protocol-settings="isProtocolSettingsOpen = true"
        @switch-protocol="handleQuickSwitchProtocol"
        @open-clinical-report="activeMobileTab = 'stats'"
        @play-tactical-briefing="handlePlayTacticalBriefingFromSpotlight"
      />

      <!-- Data Portability & Backup Hub Modal (JSON snapshot & RFC 4180 CSV export) -->
      <DataBackupModal
        v-if="lazyModalsLoaded.backup"
        :is-open="isDataBackupModalOpen"
        :local-habits="localHabits"
        :all-historical-habits="allHistoricalHabits"
        :check-ins="storedCheckInRows"
        :month-scope="monthScope"
        :year="props.year"
        :month="props.month"
        :available-wallet="availableWallet"
        :system-streak="systemStreak"
        :weekly-review="weeklyReview"
        :biomarkers="biomarkersState"
        :hydration-ml="hydrationMlState"
        :user-id="effectiveUserId"
        :saving="habitEditSaving"
        :focus-return-target="calmAccountBtnRef"
        :import-feedback="importFeedback"
        @close="isDataBackupModalOpen = false"
        @toast="msg => showToast(msg)"
        @clear-import-feedback="importFeedback = ''"
        @restore-data="handleRestoreData"
      />

      <!-- Calendar schedule export (.ics, Google, Outlook) -->
      <CalendarSyncModal
        v-if="lazyModalsLoaded.calendar"
        :is-open="isCalendarSyncModalOpen"
        :habits="localHabits"
        :time-schedule-map="isCalendarSyncModalOpen ? buildHabitScheduleMap() : {}"
        :today-date="reviewDate"
        :has-list-draft="habitsEditing && (draftChanged || recoveringHabitEdit)"
        :focus-return-target="calmAccountBtnRef"
        @close="isCalendarSyncModalOpen = false"
        @open-habits="openHabitsFromCalendar"
        @toast="msg => showToast(msg)"
      />

      <PartnerSyncModal
        v-if="lazyModalsLoaded.partner"
        :is-open="partnerViewOpen"
        :partner-name="partnerDisplayName"
        :partner-status="partnerDay?.status"
        @close="partnerViewOpen = false"
      />

      <!-- Dynamic Protocol Builder & Onboarding Wizard Modal -->
      <ProtocolWizardModal
        v-if="lazyModalsLoaded.wizard"
        :is-open="isProtocolWizardOpen"
        :current-protocol="activeProtocol"
        @close="isProtocolWizardOpen = false"
        @activate="handleActivateCustomProtocol"
        @toast="msg => showToast(msg)"
      />

      <!-- Protocol Settings & Dynamic Scoring Tiers Modal -->
      <ProtocolSettingsModal
        v-if="settingsRequested"
        :is-open="isProtocolSettingsOpen"
        :focus-return-target="calmAccountBtnRef"
        :notifications-supported="notificationsSupported"
        :notifications-enabled="dueNowNotificationsEnabled"
        :notification-permission="notificationPermission"
        :device-environment="reminderDeviceEnvironment"
        :ios-install-needed="reminderIosInstallNeeded"
        :exact-alarm-state="exactAlarmState"
        :next-reminder-preview="todayNextAlertPreview"
        :reminder-test-message="reminderTestMessage"
        :reminder-test-pending="reminderTestStatus === 'pending'"
        :reminder-preferences="reminderPreferences"
        :reminder-prefs-saving="reminderPrefsSaving"
        :reminder-prefs-error="reminderPrefsError"
        :appearance-preferences="appearancePreferences"
        :appearance-saving="appearanceSaving"
        :appearance-error="appearanceError"
        :web-push-state="webPushState"
        :progressive-settings="progressiveSettings"
        :tier-thresholds="tierThresholds"
        :today-possible-daily-points="todayPossibleDailyPoints"
        :time-slot-definitions="dynamicTimeSlotDefinitions"
        :all-protocols="allProtocols"
        :custom-protocols="customProtocols"
        :active-protocol="activeProtocol"
        :active-protocol-id="activeProtocolId || activeProtocol?.id || 'default'"
        :display-name="displayName"
        :habits="visibleHabits"
        :user-id="effectiveUserId"
        :quiet-week="weeklyReview?.quietWeek || null"
        :today-date="reviewDate"
        :quiet-week-saving="experimentSaving"
        @close="isProtocolSettingsOpen = false"
        @apply-quiet-week="handleApplyQuietWeek"
        @restore-quiet-week="handleRestoreQuietWeek"
        @save-settings="handleSaveProtocolSettings"
        @update-habits="handleUpdateProtocolHabits"
        @switch-protocol="handleQuickSwitchProtocol"
        @create-protocol="handleActivateCustomProtocol"
        @clone-protocol="handleCloneProtocol"
        @delete-protocol="handleDeleteProtocol"
        @import-protocol="handleImportProtocol"
        @open-wizard="isProtocolWizardOpen = true"
        @toggle-notifications="handleToggleDueNowNotifications"
        @test-notification="handleSendTestNotification"
        @recheck-notifications="handleRecheckNotificationPermission"
        @request-exact-alarm="openExactAlarmSettings"
        @toggle-web-push="handleToggleWebPush"
        @save-reminder-preferences="handleSaveReminderPreferences"
        @save-appearance-preferences="handleSaveAppearancePreferences"
        @snooze-habit="handleSnoozeHabit"
        @open-data-backup="isDataBackupModalOpen = true"
        @open-calendar-sync="openCalendarAfterSettings"
        @open-routine-share="openRoutineShareModal('print')"
        @toast="msg => showToast(msg)"
      />

      <RoutineShareModal
        v-if="isRoutineShareModalOpen || pendingRoutineImport"
        :is-open="isRoutineShareModalOpen"
        :initial-tab="routineShareInitialTab"
        :habits="localHabits"
        :week-start="weekStart"
        :incoming-routine="pendingRoutineImport"
        :saving="habitEditSaving"
        @close="isRoutineShareModalOpen = false"
        @clear-incoming="pendingRoutineImport = null"
        @apply-import="handleApplyRoutineImport"
        @toast="msg => showToast(msg)"
      />

      <!-- Partner invitations -->
      <UniversalPartnerPairModal
        v-if="lazyModalsLoaded.pair"
        :is-open="isUniversalPartnerPairModalOpen"
        :focus-return-target="calmAccountBtnRef"
        :user-id="effectiveUserId"
        :display-name="displayName"
        @close="isUniversalPartnerPairModalOpen = false"
        @paired="handlePartnerPaired"
        @unpaired="handlePartnerUnpaired"
        @toast="msg => showToast(msg)"
      />

      <Teleport to="body">
        <div v-if="pendingChecklistConfirm" class="checklist-confirm-backdrop" @click.self="resolveStarterChecklistConfirm(false)">
          <div class="checklist-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="checklist-confirm-title">
            <h2 id="checklist-confirm-title">Replace current checklist?</h2>
            <p>{{ pendingChecklistConfirm.copy }}</p>
            <div class="checklist-confirm-actions">
              <button type="button" class="btn btn--secondary" @click="resolveStarterChecklistConfirm(false)">Keep current list</button>
              <button type="button" class="btn btn--primary-action" @click="resolveStarterChecklistConfirm(true)">Replace list</button>
            </div>
          </div>
        </div>
      </Teleport>

    </div>
  </AppLayout>
</template>

<style scoped>
.dashboard-flow {
  width: min(1080px, calc(100% - 32px));
  min-width: 0;
  margin: 12px auto 40px;
  color: var(--text-primary);
  font-size: 16px;
}
.calm-chrome {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 16px;
  padding: calc(4px + env(safe-area-inset-top, 0px)) 0 14px;
  border-bottom: 1px solid var(--surface-border);
}
.calm-header-actions {
  display: inline-flex;
  justify-self: end;
  align-items: center;
  gap: 8px;
}
.calm-insights-btn {
  display: none;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  min-width: 44px;
  box-sizing: border-box;
  border: 1px solid var(--surface-border);
  background: var(--surface-1);
  border-radius: 999px;
  padding: 10px 15px;
  font: inherit;
  font-size: .875rem;
  font-weight: 600;
  color: var(--ink-1);
  cursor: pointer;
  white-space: nowrap;
  transition: transform 0.14s var(--spring-smooth), background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}
@media (min-width: 1024px) {
  .calm-insights-btn {
    display: inline-flex;
  }
}
.calm-insights-btn:hover {
  border-color: var(--hairline-strong);
}
.calm-insights-btn[aria-current='page'] {
  background: var(--accent);
  border-color: var(--accent-olive-border);
  color: var(--accent-ink);
}
.calm-insights-btn:active {
  transform: scale(0.98);
}
.calm-insights-btn:focus-visible {
  outline: 2px solid var(--ink-1);
  outline-offset: 2px;
}
.calm-account-btn,
.calm-tabs button,
.calm-account button {
  font: inherit;
  color: var(--text-primary);
  cursor: pointer;
}
.calm-account-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 44px;
  min-width: 44px;
  box-sizing: border-box;
  border: 1px solid var(--surface-border);
  background: var(--surface-card);
  border-radius: 999px;
  padding: 10px 16px;
  font-size: .875rem;
  font-weight: 650;
}
.calm-account-btn:hover,
.calm-account button:hover {
  border-color: var(--text-primary, #0C110D);
}
.calm-account-btn:focus-visible,
.calm-tabs button:focus-visible,
.calm-account button:focus-visible,
.calm-account__close:focus-visible {
  outline: 2px solid var(--text-primary, #0C110D);
  outline-offset: 2px;
}
.calm-account-btn:active,
.calm-tabs button:active,
.calm-account button:active {
  transform: scale(0.98);
}
.calm-tabs {
  position: relative;
  display: flex;
  gap: 3px;
  width: fit-content;
  max-width: 100%;
  padding: 4px;
  border: 1px solid var(--surface-border);
  border-radius: 16px;
  background: var(--surface-card);
  box-sizing: border-box;
}
.calm-tab-pill {
  position: absolute;
  top: 0;
  left: 0;
  width: 100px;
  height: 44px;
  border-radius: 11px;
  background: var(--accent);
  transform-origin: 0 0;
  pointer-events: none;
  opacity: 0;
  z-index: 0;
  will-change: transform, opacity;
}
.calm-tabs button {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 44px;
  min-height: 44px;
  box-sizing: border-box;
  border: 0;
  border-radius: 11px;
  background: transparent;
  padding: 10px 16px;
  font-size: .875rem;
  font-weight: 650;
  white-space: nowrap;
}
.calm-tab-icon {
  position: relative;
  display: inline-grid;
  place-items: center;
  color: var(--tab-accent, var(--text-primary));
  transition: transform 0.16s var(--spring-smooth), background-color 0.16s ease, color 0.16s ease;
}
.calm-tab-dot {
  position: absolute;
  top: -2px;
  right: -4px;
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: var(--tier-full);
  border: 1.5px solid var(--surface-card);
  pointer-events: none;
}
.calm-tabs button[data-tab='today'] { --tab-accent: var(--tab-today, #10b981); }
.calm-tabs button[data-tab='habits'] { --tab-accent: var(--tab-habits, #0284c7); }
.calm-tabs button[data-tab='rewards'] { --tab-accent: var(--tab-rewards, #f59e0b); }
.calm-tabs button[data-tab='review'] { --tab-accent: var(--tab-review, #7c3aed); }
.calm-tabs button[aria-current='page'] {
  background: transparent;
  color: var(--accent-ink);
}
.calm-tabs button[aria-current='page'] .calm-tab-icon {
  color: var(--accent-ink);
}
.calm-tabs button:not([aria-current]):hover {
  background: var(--btn-ghost-hover-bg);
}
.calm-tabs button:not([aria-current]):hover .calm-tab-icon {
  transform: translateY(-1px) scale(1.06);
}
.dashboard-flow > .calm-page {
  width: min(100%, 62rem);
  margin: clamp(1.5rem, 4vw, 3.5rem) auto 0;
  background: transparent;
  border: 0;
  padding: 0;
  box-shadow: none;
}
.dashboard-flow > #habits,
.dashboard-flow > #weekly-review { max-width: 52rem; }
.dashboard-flow > #analytics,
.dashboard-flow > .calm-advanced {
  width: min(100%, 64rem);
  max-width: 64rem;
}
.calm-habits-head {
  align-items: center;
  margin-bottom: 1.1rem;
}
.calm-habits-head__controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.habits-views {
  display: inline-flex;
  width: fit-content;
  gap: 3px;
  padding: 2px;
  margin-bottom: 0;
  background: var(--surface-1);
  border: 1px solid var(--hairline);
  border-radius: 12px;
}
.habits-views button {
  min-height: 44px;
  padding-inline: 14px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--ink-2);
  font-weight: 600;
}
.habits-views [aria-pressed='true'] {
  background: var(--accent);
  color: var(--accent-ink);
  font-weight: 650;
}
.habits-views button:focus-visible,
#habits [aria-label='Habit list']:focus-visible { outline: 2px solid var(--ink-1); outline-offset: 2px; }
.calm-page__head {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  justify-content: space-between;
  gap: 14px 24px;
  margin-bottom: 1.65rem;
}
.calm-edit-notice {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 10px 0;
  border-bottom: 1px solid #e0e4d7;
}
.calm-edit-notice p { margin: 0 auto 0 0; color: #50594b; }
.calm-edit-notice .btn { min-height: 44px; }
.calm-page__head h1 {
  margin: 0;
  font: 800 clamp(2.75rem, 7vw, 4.25rem)/1 var(--font-display, Urbanist, sans-serif);
  letter-spacing: -.035em;
}
.calm-page__head p { margin: .45rem 0 0; color: #50594b; line-height: 1.5; }

.insights-period {
  display: flex;
  align-items: center;
  gap: .5rem;
  max-width: 100%;
}

.insights-period .btn {
  display: grid;
  flex: 0 0 auto;
  min-width: 44px;
  min-height: 44px;
  padding: 0;
  place-items: center;
}

.insights-period span {
  min-width: 0;
  font-weight: 650;
  text-align: center;
}
.calm-focus-wrap, .calm-tool { margin-top: 1.5rem; }
.calm-advanced {
  margin-top: 1rem;
  padding: 0.4rem clamp(1.1rem, 3vw, 1.5rem);
  border: 1px solid var(--hairline);
  border-radius: var(--radius-card);
  background: var(--surface-1);
}
.calm-advanced[open] {
  padding-bottom: clamp(1.1rem, 3vw, 1.45rem);
}
.calm-advanced summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.55rem 0;
  min-height: 44px;
  border-radius: 10px;
  color: var(--text-primary);
  font-size: 0.95rem;
  font-weight: 650;
  list-style: none;
  cursor: pointer;
  transition: color 0.15s ease;
}
.calm-advanced summary::-webkit-details-marker { display: none; }
.calm-advanced summary:hover {
  color: var(--text-primary);
}
.calm-advanced summary::after {
  content: '';
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  margin-right: 4px;
  border-right: 2px solid var(--text-secondary);
  border-bottom: 2px solid var(--text-secondary);
  transform: translateY(-2px) rotate(45deg);
  transition: transform 0.18s ease;
}
.calm-advanced[open] summary::after {
  transform: translateY(2px) rotate(-135deg);
}
.checklist-confirm-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1300;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgba(12, 17, 13, 0.56);
}
.checklist-confirm-dialog {
  display: grid;
  gap: 0.75rem;
  width: min(100%, 28rem);
  padding: 1.25rem;
  border: 1px solid var(--surface-border);
  border-radius: 18px;
  background: var(--page-bg);
  color: var(--text-primary);
}
.checklist-confirm-dialog h2,
.checklist-confirm-dialog p {
  margin: 0;
}
.checklist-confirm-dialog p {
  color: var(--text-secondary);
  font-size: 0.92rem;
  line-height: 1.45;
}
.checklist-confirm-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.5rem;
}
.checklist-confirm-actions .btn {
  min-height: 44px;
}
.calm-advanced summary:focus-visible { outline: 2px solid var(--semantic-success, #2F6B3A); outline-offset: 2px; }
.deep-timer__left { border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.deep-timer__left:focus-visible { outline: 2px solid #435a1e; outline-offset: 3px; }
.calm-tool-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px 14px;
  margin-bottom: 16px;
  padding: 10px 14px;
  border: 1px solid var(--surface-border);
  border-radius: 18px;
  background: var(--surface-card);
}
.calm-tool-bar__back,
.calm-tool-bar__action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  min-width: 44px;
  padding: 8px 14px;
  border-radius: 999px;
  border: 1px solid var(--surface-border);
  background: var(--page-bg);
  color: var(--text-primary);
  font: inherit;
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
}
.calm-tool-bar__back:hover,
.calm-tool-bar__action:hover {
  border-color: var(--text-primary);
}
.calm-tool-bar__title {
  display: flex;
  flex-direction: column;
  margin-right: auto;
  min-width: 0;
}
.calm-tool-bar__title strong {
  font-family: var(--font-display, 'Urbanist', sans-serif);
  font-size: 17px;
  font-weight: 650;
  letter-spacing: -0.02em;
}
.calm-tool-bar__title span {
  font-size: 12.5px;
  color: var(--text-secondary);
}
.calm-focus-wrap {
  display: grid;
  gap: 12px;
}
.calm-tool-bar__back:focus-visible,
.calm-tool-bar__action:focus-visible {
  outline: 2px solid var(--text-primary, #0C110D);
  outline-offset: 2px;
}
.calm-sheet {
  position: fixed;
  inset: 0;
  z-index: 260;
  display: flex;
  align-items: flex-end;
  justify-content: center;
}
.calm-sheet__backdrop {
  position: absolute;
  inset: 0;
  border: 0;
  background: rgba(12, 17, 13, 0.36);
}
.calm-account {
  position: relative;
  display: grid;
  gap: 8px;
  width: min(480px, 100%);
  max-height: min(86dvh, calc(100dvh - env(safe-area-inset-top, 0px) - 12px));
  margin: 0;
  padding: 16px 16px calc(16px + env(safe-area-inset-bottom, 0px));
  overflow: auto;
  border: 1px solid var(--surface-border);
  border-radius: 22px 22px 0 0;
  background: var(--surface-card);
  box-sizing: border-box;
}
.calm-account__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 4px;
}
.calm-account__bar h2 {
  margin: 0;
  font-family: var(--font-display, 'Urbanist', sans-serif);
  font-size: 1.9rem;
  letter-spacing: -.035em;
}
.calm-account__close {
  display: inline-flex !important;
  align-items: center;
  justify-content: center;
  width: auto !important;
  min-width: 44px;
  min-height: 44px !important;
  box-sizing: border-box;
  border-radius: 999px !important;
  padding: 10px 16px !important;
  text-align: center !important;
}
.calm-account__group {
  display: grid;
  border: 1px solid #e0e4d7;
  border-radius: 14px;
  overflow: clip;
}
.calm-account__group button,
.calm-account__group a,
.calm-account__close {
  width: 100%;
  min-height: 48px;
  box-sizing: border-box;
  padding: 12px 16px;
  border: 0;
  background: var(--surface-card);
  color: inherit;
  text-decoration: none;
  text-align: left;
  overflow-wrap: anywhere;
}
.calm-account__group button,
.calm-account__group a {
  display: flex;
  align-items: center;
  gap: 12px;
  font-weight: 600;
}
.calm-account__group :is(button, a) + :is(button, a) { border-top: 1px solid #e0e4d7; }
.calm-account__group :is(button, a):hover, .calm-account__close:hover { background: #f4f6ee; }
.calm-account__group :is(button, a):focus-visible { outline-offset: -3px; }
.calm-account__group svg + svg { margin-left: auto; }
@media (min-width: 768px) {
  .dashboard-flow {
    width: min(1080px, calc(100% - clamp(28px, 4vw, 80px)));
    margin-top: 28px;
    container: dashboard / inline-size;
  }
  .calm-sheet {
    align-items: center;
    padding: 24px;
  }
  .calm-account {
    border-radius: 22px;
    max-height: min(80vh, 640px);
    padding: 20px;
  }
}
@container dashboard (max-width: 32rem) {
  .calm-chrome { grid-template-columns: minmax(0, 1fr) auto; }
  .calm-tabs {
    grid-area: 2 / 1 / 3 / -1;
    justify-self: center;
    justify-content: center;
    flex-wrap: wrap;
  }
}
@media (max-width: 767px) {
  .dashboard-flow {
    width: min(100% - 28px, 720px);
    padding-bottom: var(--calm-shell-pad, calc(96px + env(safe-area-inset-bottom, 0px)));
  }
  .calm-chrome { grid-template-columns: minmax(0, 1fr) auto; }
  .calm-tabs {
    position: fixed;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 5.5em), 1fr));
    font-size: .75rem;
    z-index: 70;
    left: 0;
    right: 0;
    bottom: 0;
    width: auto;
    padding: 5px max(10px, env(safe-area-inset-right, 0px)) calc(5px + env(safe-area-inset-bottom, 0px)) max(10px, env(safe-area-inset-left, 0px));
    border: 0;
    border-top: 1px solid var(--surface-border);
    border-radius: 0;
    background: var(--surface-1);
  }
  .calm-tab-pill {
    width: 48px;
    height: 28px;
    border-radius: 999px;
  }
  .calm-tabs button {
    flex-direction: column;
    min-width: 0;
    min-height: 56px;
    gap: 3px;
    padding: 2px 4px;
    font-size: inherit;
    white-space: normal;
    overflow-wrap: anywhere;
    text-align: center;
  }
  .calm-tabs button[aria-current='page'] { background: transparent; color: var(--text-primary); }
  .calm-tab-icon { width: 48px; min-height: 28px; border-radius: 99px; }
  .calm-tabs button[aria-current='page'] .calm-tab-icon {
    background: transparent;
    color: var(--accent-ink);
    box-shadow: none;
  }
  .calm-page__head :deep(.btn) {
    margin: 0;
    min-height: 44px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .calm-tabs button,
  .calm-tab-pill,
  .calm-insights-btn,
  .calm-account button,
  .calm-account-btn,
  .calm-advanced summary,
  .calm-advanced summary::after {
    transition: none;
  }
}
</style>

