<script setup>
import { ref, onMounted, onUnmounted, computed, defineAsyncComponent } from 'vue';
import { callLocalApi, supabase, isSupabaseConfigured, updateAuthUser } from '@/lib/supabase';
import { describeOAuthExchangeError } from '@/lib/authFlow';
import { clearNativeWidgetSession, refreshNativeWidgetToken } from '@/Composables/useNativeWidget';
import { importGuestListForSignedInUser } from '@/lib/guestImport';
import { settingsColumns, unmarkedEmptyList } from '@/lib/savedHabitList';
import { telemetry } from '@/lib/telemetry';
import {
  clearBrowserSession,
  clearMemorySession,
  getMemoryUser,
  handoffRefreshToken,
  isGuestMode,
  restoreBrowserSession,
} from '@/lib/browserSession';
import Auth from './Auth.vue';
import HabuiltLogo from '@/Components/Brand/HabuiltLogo.vue';
import ErrorBoundary from '@/Components/Recovery/ErrorBoundary.vue';
import { LogOut, Download, Share2, AlertTriangle } from 'lucide-vue-next';

const Dashboard = defineAsyncComponent(() => import('./Dashboard.vue'));
const FirstRunOnboarding = defineAsyncComponent(() => import('@/Components/Onboarding/FirstRunOnboarding.vue'));
const Privacy = defineAsyncComponent(() => import('./Privacy.vue'));
const Terms = defineAsyncComponent(() => import('./Terms.vue'));
const Disclaimer = defineAsyncComponent(() => import('./Disclaimer.vue'));

const props = defineProps({
  appName: { type: String, default: 'Habuilt' },
  today: { type: String, default: '' },
  month: { type: Number, default: 0 },
  year: { type: Number, default: 0 },
  monthDays: { type: Number, default: 31 },
  currentDay: { type: Number, default: 1 },
  isCurrentMonth: { type: Boolean, default: true },
  isFutureMonth: { type: Boolean, default: false },
  canNavigatePrevMonth: { type: Boolean, default: true },
  canNavigateNextMonth: { type: Boolean, default: true },
  previousMonth: { type: Object, default: () => ({ month: 1, year: 2026 }) },
  nextMonth: { type: Object, default: () => ({ month: 1, year: 2026 }) },
  userId: { type: String, default: '' },
  userEmail: { type: String, default: '' },
  wallet: { type: Number, default: 0 },
  habits: { type: Array, default: () => [] },
  staticPreview: { type: Boolean, default: false },
});

const authLoading = ref(true);

// Client-side routing for public legal views (Privacy, Terms, Disclaimer)
const currentPath = ref(typeof window !== 'undefined' ? window.location.pathname : '/');

// PWA Install prompt
const deferredPrompt = ref(null);
const showInstallBtn = ref(false);
const isIOS = ref(false);
const showIOSInstructions = ref(false);

// ── Exit-confirmation dialog ───────────────────────────────────────
// Shown when back-button is pressed while inside the app
const showExitDialog = ref(false);

const checkIOS = () => {
  const ua = navigator.userAgent;
  isIOS.value = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS.value && !window.matchMedia('(display-mode: standalone)').matches) {
    showInstallBtn.value = true;
  }
};

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt.value = e;
  showInstallBtn.value = true;
});

window.addEventListener('appinstalled', () => {
  showInstallBtn.value = false;
  deferredPrompt.value = null;
});

const handleInstall = async () => {
  if (isIOS.value) { showIOSInstructions.value = true; return; }
  if (!deferredPrompt.value) return;
  deferredPrompt.value.prompt();
  const { outcome } = await deferredPrompt.value.userChoice;
  if (outcome === 'accepted') showInstallBtn.value = false;
  deferredPrompt.value = null;
};

const todayDate = ref(new Date());
let localDateTimer;
const refreshLocalDate = () => {
  const now = new Date();
  if (now.toDateString() !== todayDate.value.toDateString()) todayDate.value = now;
};
const urlParams = new URLSearchParams(window.location.search);
const qMonth = Number.parseInt(urlParams.get('month') ?? '', 10);
const qYear  = Number.parseInt(urlParams.get('year')  ?? '', 10);

const month = ref(Number.isInteger(qMonth) && qMonth >= 1 && qMonth <= 12 ? qMonth : todayDate.value.getMonth() + 1);
const year  = ref(Number.isInteger(qYear)  && qYear  >= 2000 && qYear  <= 2100 ? qYear  : todayDate.value.getFullYear());

const monthDays      = computed(() => new Date(year.value, month.value, 0).getDate());
const isCurrentMonth = computed(() => year.value === todayDate.value.getFullYear() && month.value === todayDate.value.getMonth() + 1);
const isFutureMonth  = computed(() => year.value * 100 + month.value > todayDate.value.getFullYear() * 100 + todayDate.value.getMonth() + 1);
const currentDay     = computed(() => isCurrentMonth.value ? todayDate.value.getDate() : monthDays.value);
const todayKey = computed(() => {
  const date = todayDate.value;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
});

const previousMonth = computed(() => {
  let m = month.value - 1, y = year.value;
  if (m < 1) { m = 12; y--; }
  return { month: m, year: y };
});
const nextMonth = computed(() => {
  let m = month.value + 1, y = year.value;
  if (m > 12) { m = 1; y++; }
  return { month: m, year: y };
});

const isGuestActive = ref(false);
const activeUser = ref(null);

const userDisplayName = computed(() => {
  return activeUser.value?.user_metadata?.full_name ||
    activeUser.value?.user_metadata?.name ||
    (activeUser.value?.email ? activeUser.value.email.split('@')[0] : 'You');
});

const userInitial = computed(() => {
  return userDisplayName.value.trim().charAt(0).toUpperCase() || 'W';
});

const userTrackLabel = computed(() => {
  return `${userDisplayName.value}'s list`;
});

// ── First-Run Onboarding Flow Gate ────────────────────────────────
const checkIsOnboardingComplete = (user) => {
  if (!user) return true;
  const uid = user.id || 'guest';
  if (typeof window === 'undefined') return true;

  if (localStorage.getItem(`habuilt_onboarding_completed_${uid}`) === 'true') {
    return true;
  }
  if (user.user_metadata?.onboarding_completed === true) {
    return true;
  }
  return false;
};

const isOnboardingComplete = ref(checkIsOnboardingComplete(activeUser.value));
const onboardingSaving = ref(false);
const onboardingSaveError = ref('');

async function saveStartingList(userId, habits) {
  const options = {
    returnError: true,
    expectedUserId: userId,
    signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(12000) : undefined,
  };
  const current = await callLocalApi('/api/user-settings', 'GET', null, options);
  if (current?.error || current?.offline || current?.status >= 400) return false;
  if (!unmarkedEmptyList(current?.custom_habits, current?.weekly_reviews)) return true;

  const body = settingsColumns(habits, current?.weekly_reviews, current?.updated_at);
  const result = await callLocalApi('/api/user-settings', 'POST', body, options);
  if (result?.status === 409 || result?.conflict) {
    return !unmarkedEmptyList(result.custom_habits, result.weekly_reviews);
  }
  return result?.success === true && !result.guest;
}

const handleOnboardingComplete = async (payload) => {
  const uid = activeUser.value?.id;
  if (!uid || onboardingSaving.value) return;
  onboardingSaveError.value = '';
  if (uid !== 'guest') {
    onboardingSaving.value = true;
    try {
      const saved = await saveStartingList(uid, payload.startingHabits);
      if (activeUser.value?.id !== uid) return;
      if (!saved) {
        onboardingSaveError.value = 'Couldn’t save your starting list. Try again when connected.';
        return;
      }
    } finally {
      onboardingSaving.value = false;
    }
  }

  if (typeof window !== 'undefined') {
    localStorage.setItem(`habuilt_onboarding_completed_${uid}`, 'true');
    localStorage.setItem(`habuilt_user_name_${uid}`, payload.displayName);
    localStorage.setItem(`habuilt_active_protocol_id_${uid}`, payload.archetypeId);
    if (payload.circadian) {
      localStorage.setItem(`habuilt_circadian_${uid}`, JSON.stringify(payload.circadian));
    }
  }

  if (activeUser.value) {
    const updated = {
      ...activeUser.value,
      user_metadata: {
        ...(activeUser.value.user_metadata || {}),
        full_name: payload.displayName,
        onboarding_completed: true,
        preferred_archetype: payload.archetypeId,
        focus_goal: payload.goal,
      }
    };
    activeUser.value = updated;
  }

  isOnboardingComplete.value = true;

  if (isSupabaseConfigured() && activeUser.value?.id && activeUser.value.id !== 'guest') {
    updateAuthUser({
      data: {
        full_name: payload.displayName,
        onboarding_completed: true,
        preferred_archetype: payload.archetypeId,
        focus_goal: payload.goal,
      },
    }).catch(() => {});
  }
};

const handleOnboardingSkip = () => {
  if (onboardingSaving.value) return;
  const uid = activeUser.value?.id || 'guest';
  if (typeof window !== 'undefined') {
    localStorage.setItem(`habuilt_onboarding_completed_${uid}`, 'true');
  }
  isOnboardingComplete.value = true;
};

const handleNavigateMonth = (target) => {
  if (typeof target === 'number') {
    let newMonth = month.value + target, newYear = year.value;
    if (newMonth > 12) { newMonth = 1; newYear++; }
    if (newMonth < 1) { newMonth = 12; newYear--; }
    month.value = newMonth;
    year.value = newYear;
  } else if (target && typeof target === 'object' && target.month && target.year) {
    month.value = Number(target.month);
    year.value = Number(target.year);
  }
  if (typeof window !== 'undefined') {
    const url = new URL(window.location.href);
    url.searchParams.set('month', month.value);
    url.searchParams.set('year', year.value);
    window.history.replaceState({}, '', url.toString());
  }
};

// ── History / Back-button management ─────────────────────────────
// When user enters the app (guest or auth), push a sentinel history
// entry so that browser back-button is intercepted.
const APP_HISTORY_KEY = 'habuilt-app-state';

const pushAppHistoryEntry = () => {
  if (typeof window === 'undefined') return;
  if (window.history.state?.[APP_HISTORY_KEY]) return;
  try {
    window.history.pushState({ [APP_HISTORY_KEY]: true }, '', window.location.href);
  } catch {}
};

const handlePopState = (event) => {
  if (typeof window !== 'undefined') {
    currentPath.value = window.location.pathname;
  }
  if (!activeUser.value) return; // Not inside app — let it navigate freely

  // If popping to an internal app state (e.g. mobile tab switch), do not show exit modal
  if (event.state?.[APP_HISTORY_KEY]) {
    return;
  }

  // Popped off app state to landing/external history. Re-push app state to keep primed.
  try {
    window.history.pushState({ [APP_HISTORY_KEY]: true }, '', window.location.href);
  } catch {}
  showExitDialog.value = true;
};

// Confirm exit / sign-out from dialog
const confirmSignOut = async () => {
  showExitDialog.value = false;
  await handleSignOut();
};

const dismissExitDialog = () => {
  showExitDialog.value = false;
};

const handleKeydown = (e) => {
  if (e.key === 'Escape' && showExitDialog.value) {
    dismissExitDialog();
  }
};

const reportDeviceZone = () => {
  const owner = getMemoryUser()?.id;
  if (!owner || owner !== activeUser.value?.id || isGuestMode() || document.hidden) return;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (zone) void callLocalApi('/api/user-settings/time-zone', 'POST', { user_id: owner, time_zone: zone });
};

const enterUserSession = (user) => {
  if (!user || user.id === 'guest') return;
  try { localStorage.removeItem('habuilt_guest_mode'); } catch { /* the guest flag must not keep the app open */ }
  isGuestActive.value = false;
  activeUser.value = user;
  reportDeviceZone();
  isOnboardingComplete.value = checkIsOnboardingComplete(user);
  telemetry.setUserContext({ id: user.id, email: user.email });
  pushAppHistoryEntry();
};

const importGuestList = async (user) => {
  if (!user?.id || user.id === 'guest') return;
  try {
    await importGuestListForSignedInUser(user.id, localStorage);
  } catch {
    console.warn('Dropped guest import');
  }
};

const handleLoginSuccess = async (user) => {
  await importGuestList(user);
  enterUserSession(user);
};

const adoptSupabaseSession = async (session) => {
  try { localStorage.removeItem('habuilt_guest_mode'); } catch { /* guest flag is optional */ }
  isGuestActive.value = false;
  const refresh = session?.refresh_token;
  const user = await handoffRefreshToken(refresh);
  try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* cookie holds the refresh token */ }
  if (!user) return null;
  await importGuestList(user);
  enterUserSession(user);
  return user;
};

const handleSignOut = async () => {
  const wasGuest = isGuestMode() || activeUser.value?.id === 'guest';
  localStorage.removeItem('habuilt_guest_mode');
  localStorage.removeItem('habuilt_cached_user');
  isGuestActive.value = false;
  activeUser.value = null;
  showExitDialog.value = false;
  telemetry.setUserContext(null);
  if (!wasGuest) {
    try {
      await clearBrowserSession();
    } catch {}
  } else {
    clearMemorySession();
  }
  try {
    await clearNativeWidgetSession({ wipeDisplay: false });
  } catch {}
  try {
    await supabase.auth.signOut({ scope: 'local' });
  } catch {}
  // Reset history state to clean landing page
  try {
    window.history.replaceState({ [APP_HISTORY_KEY]: false }, '', '/');
  } catch {}
};

onMounted(async () => {
  localDateTimer = window.setInterval(refreshLocalDate, 15000);
  document.addEventListener('visibilitychange', refreshLocalDate);
  document.addEventListener('visibilitychange', reportDeviceZone);
  window.addEventListener('online', reportDeviceZone);
  // If user was already logged in (page refresh), push the sentinel
  if (activeUser.value) {
    pushAppHistoryEntry();
  }

  window.addEventListener('popstate', handlePopState);
  window.addEventListener('keydown', handleKeydown);

  // Configure Native Status Bar
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setBackgroundColor({ color: '#F7F8F2' });
  } catch { /* non-native */ }

  const publishAuthError = (error, fallback) => {
    const message = describeOAuthExchangeError(error, fallback);
    try { localStorage.setItem('habuilt_auth_last_error', message); } catch { /* the sign-in form still opens */ }
    try { window.history.replaceState({}, document.title, '/'); } catch { /* the code must not stay in the address bar */ }
    try { window.dispatchEvent(new CustomEvent('habuilt-auth-error', { detail: message })); } catch { /* Auth reads the stored message on mount */ }
  };

  // ── URL OAuth & Deep Link Handlers ──
  const processUrlAuthTokens = async () => {
    if (typeof window === 'undefined') return false;

    // 1. Process URL Hash (#access_token=...&refresh_token=... or #error=...)
    const rawHash = window.location.hash ? window.location.hash.replace(/^#/, '') : '';
    if (rawHash) {
      const hashParams = new URLSearchParams(rawHash);
      const accessToken = hashParams.get('access_token');
      const refreshToken = hashParams.get('refresh_token');
      const errorDesc = hashParams.get('error_description') || hashParams.get('error');

      if (accessToken && refreshToken) {
        try {
          const user = await adoptSupabaseSession({ refresh_token: refreshToken });
          if (user) {
            window.history.replaceState({}, document.title, '/');
            return true;
          }
          publishAuthError(null, 'Sign-in did not start a session.');
        } catch (err) {
          console.warn('[MainAuth] Error setting session from hash:', err);
          publishAuthError(err, 'Sign-in did not start a session.');
        }
      } else if (errorDesc) {
        console.warn('[MainAuth] OAuth error in hash:', errorDesc);
        publishAuthError({ message: errorDesc }, errorDesc);
      }
    }

    // 2. Process URL Query (?code=... or ?error=...)
    const rawSearch = window.location.search;
    if (rawSearch) {
      const searchParams = new URLSearchParams(rawSearch);
      const code = searchParams.get('code');
      const errorDesc = searchParams.get('error_description') || searchParams.get('error');

      if (code) {
        try {
          const { data, error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) throw error;
          const user = await adoptSupabaseSession(data?.session);
          if (user) {
            window.history.replaceState({}, document.title, '/');
            return true;
          }
          publishAuthError(null, 'Sign-in did not start a session.');
        } catch (err) {
          console.warn('[MainAuth] Error exchanging code for session:', err);
          publishAuthError(err, 'Google sign-in could not be completed. Try again.');
        }
      } else if (errorDesc) {
        console.warn('[MainAuth] OAuth error in query:', errorDesc);
        publishAuthError({ message: errorDesc }, errorDesc);
      }
    }

    return false;
  };

  // 1. Check if returning with OAuth tokens or code in URL
  const hasAuthParams = typeof window !== 'undefined' && (
    (window.location.hash && (window.location.hash.includes('access_token=') || window.location.hash.includes('error='))) ||
    (window.location.search && (window.location.search.includes('code=') || window.location.search.includes('error=')))
  );

  if (hasAuthParams) {
    authLoading.value = true;
    const handled = await processUrlAuthTokens();
    if (!handled) {
      try { localStorage.removeItem('habuilt_guest_mode'); } catch { /* guest flag is optional */ }
      isGuestActive.value = false;
      if (activeUser.value?.id === 'guest') activeUser.value = null;
    }
    if (handled) {
      authLoading.value = false;
      return;
    }
  }

  // 2. Restore the session. A leftover guest flag does not open the app.
  try {
    const user = await restoreBrowserSession();
    if (user) {
      await importGuestList(user);
      enterUserSession(user);
      refreshNativeWidgetToken().catch(() => {});
    } else if (!activeUser.value) {
      activeUser.value = null;
    }
  } catch (err) {
    console.debug('[MainAuth] Session check note:', err);
  } finally {
    authLoading.value = false;
  }

  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT' && !getMemoryUser()) {
      activeUser.value = null;
      isGuestActive.value = false;
    }
  });

  try {
    const { App } = await import('@capacitor/app');
    App.addListener('appStateChange', async ({ isActive }) => {
      if (!isActive || !getMemoryUser()) return;
      try {
        const user = await restoreBrowserSession();
        if (user) await refreshNativeWidgetToken();
      } catch { /* a closed app keeps the last encrypted token */ }
    });
  } catch { /* browser sessions do not refresh a widget token */ }

  // ── Native Deep Link Handler for OAuth Callback ──
  try {
    const { App } = await import('@capacitor/app');
    const { Browser } = await import('@capacitor/browser');

    const handleDeepLinkUrl = async (url) => {
      if (!url) return;
      try { await Browser.close(); } catch { /* ignore */ }

      let searchStr = '';
      let hashStr = '';
      try {
        const rawUrl = url
          .replace('habuilt://', 'https://www.habuilt.com/')
          .replace('com.habuilt.app://', 'https://www.habuilt.com/');
        const parsed = new URL(rawUrl);
        searchStr = parsed.search.replace(/^\?/, '');
        hashStr = parsed.hash.replace(/^#/, '');
      } catch {}

      if (!searchStr && !hashStr) {
        const queryIdx = url.indexOf('?');
        const hashIdx = url.indexOf('#');
        if (queryIdx !== -1) searchStr = url.substring(queryIdx + 1).split('#')[0];
        if (hashIdx !== -1) hashStr = url.substring(hashIdx + 1);
      }

      const hashParams = new URLSearchParams(hashStr);
      const searchParams = new URLSearchParams(searchStr);
      const accessToken = hashParams.get('access_token') || searchParams.get('access_token');
      const refreshToken = hashParams.get('refresh_token') || searchParams.get('refresh_token');
      const code = searchParams.get('code') || hashParams.get('code');
      const errorDesc = hashParams.get('error_description') || searchParams.get('error_description') || hashParams.get('error') || searchParams.get('error');

      if (accessToken && refreshToken) {
        try {
          const user = await adoptSupabaseSession({ refresh_token: refreshToken });
          if (!user) publishAuthError(null, 'Sign-in did not start a session.');
        } catch (e) {
          console.warn('[MainDeepLink] Error setting session:', e);
          publishAuthError(e, 'Sign-in did not start a session.');
        }
      } else if (code) {
        try {
          const { data, error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) throw error;
          const user = await adoptSupabaseSession(data?.session);
          if (!user) publishAuthError(null, 'Sign-in did not start a session.');
        } catch (e) {
          console.warn('[MainDeepLink] Error exchanging code:', e);
          publishAuthError(e, 'Google sign-in could not be completed. Try again.');
        }
      } else if (errorDesc) {
        console.warn('[MainDeepLink] OAuth error:', errorDesc);
        publishAuthError({ message: errorDesc }, errorDesc);
      }
    };

    // Cold-start deep link (when app is launched by OS via intent)
    const launchUrl = await App.getLaunchUrl();
    if (launchUrl?.url) {
      await handleDeepLinkUrl(launchUrl.url);
    }

    // Warm deep link listener
    App.addListener('appUrlOpen', async (event) => {
      await handleDeepLinkUrl(event?.url);
    });
  } catch { /* non-native */ }

  checkIOS();
  window.addEventListener('popstate', handlePopState);
});

onUnmounted(() => {
  clearInterval(localDateTimer);
  document.removeEventListener('visibilitychange', refreshLocalDate);
  document.removeEventListener('visibilitychange', reportDeviceZone);
  window.removeEventListener('online', reportDeviceZone);
  window.removeEventListener('popstate', handlePopState);
  window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
  <!-- Public Legal & Compliance Views (GDPR / CCPA / App Store Mandate) -->
  <template v-if="currentPath === '/privacy'">
    <Privacy />
  </template>
  <template v-else-if="currentPath === '/terms'">
    <Terms />
  </template>
  <template v-else-if="currentPath === '/disclaimer'">
    <Disclaimer />
  </template>

  <div v-else-if="authLoading" class="app-loading">
    <div class="app-spinner">
      <HabuiltLogo size="xl" animated />
      <div class="loading-text">Loading Habuilt Workspace...</div>
    </div>
  </div>

  <template v-else>
    <template v-if="activeUser">
      <!-- First-Run Guided Onboarding Flow -->
      <FirstRunOnboarding
        v-if="!isOnboardingComplete"
        :initial-name="userDisplayName"
        :user-email="activeUser.email"
        :user-id="activeUser.id"
        :saving="onboardingSaving"
        :save-error="onboardingSaveError"
        @complete="handleOnboardingComplete"
        @skip="handleOnboardingSkip"
      />

      <!-- Main Habit Matrix & Workspace -->
      <div v-else class="app-root">
        <main class="app-main-content">
          <nav class="app-nav">
            <div class="app-nav__container">
              <div class="app-nav__left">
                <HabuiltLogo size="md" :with-text="true" />
                <!-- Guest mode indicator -->
                <span v-if="isGuestActive" class="guest-mode-pill">
                  Guest Preview
                </span>
              </div>

              <div class="app-nav__right">
                <!-- PWA Install Button -->
                <button
                  v-if="showInstallBtn"
                  @click="handleInstall"
                  class="btn btn--install"
                  :title="isIOS ? 'Install on iOS' : 'Install Habuilt App'"
                >
                  <Download v-if="!isIOS" class="icon-sm" />
                  <Share2 v-else class="icon-sm" />
                  <span class="install-text">Install App</span>
                </button>

                <div
                  class="user-badge"
                  :title="isGuestActive ? 'Guest Mode Active' : activeUser.email"
                >
                  <div class="user-avatar user-avatar--generic">
                    {{ userInitial }}
                  </div>
                  <span class="user-badge__text">{{ activeUser.email }}</span>
                  <span class="user-track-pill user-track-pill--generic">
                    {{ userTrackLabel }}
                  </span>
                </div>

                <button @click="handleSignOut" class="btn btn--logout" title="Sign out of Habuilt">
                  <LogOut class="icon-sm" />
                  <span class="logout-text">{{ isGuestActive ? 'Exit Guest' : 'Sign Out' }}</span>
                </button>
              </div>
            </div>
          </nav>

          <!-- iOS Install Instructions -->
          <div v-if="showIOSInstructions" class="ios-install-banner">
            <div class="ios-install-content">
              <p class="ios-install-title">Install Habuilt on iOS</p>
              <ol class="ios-install-steps">
                <li>Tap the <strong>Share</strong> button <Share2 style="width:14px;height:14px;vertical-align:middle;" /> in Safari</li>
                <li>Scroll down and tap <strong>"Add to Home Screen"</strong></li>
                <li>Tap <strong>"Add"</strong> to install</li>
              </ol>
              <button @click="showIOSInstructions = false" class="btn btn--ios-dismiss">Got it</button>
            </div>
          </div>

          <ErrorBoundary>
            <Dashboard
              :key="activeUser ? activeUser.id : 'guest'"
              v-bind="props"
              :userId="activeUser.id"
              :userEmail="activeUser.email"
              :month="month"
              :year="year"
              :monthDays="monthDays"
              :today="todayKey"
              :currentDay="currentDay"
              :isCurrentMonth="isCurrentMonth"
              :isFutureMonth="isFutureMonth"
              :canNavigatePrevMonth="true"
              :canNavigateNextMonth="true"
              :previousMonth="previousMonth"
              :nextMonth="nextMonth"
              @navigate-month="handleNavigateMonth"
              @sign-out="handleSignOut"
            />
          </ErrorBoundary>
        </main>
      </div>
    </template>

    <Auth v-else @login-success="handleLoginSuccess" />
  </template>

  <!-- ── Exit / Sign-out Confirmation Dialog ─────────────────────── -->
  <Teleport to="body">
    <Transition name="exit-dialog">
      <div v-if="showExitDialog" class="exit-overlay" @click.self="dismissExitDialog">
        <div class="exit-dialog" role="dialog" aria-modal="true" aria-labelledby="exit-dialog-title">
          <div class="exit-dialog__icon">
            <AlertTriangle class="exit-dialog__icon-svg" />
          </div>
          <h2 id="exit-dialog-title" class="exit-dialog__title">
            {{ isGuestActive ? 'Exit Guest Mode?' : 'Sign out?' }}
          </h2>
          <p class="exit-dialog__body">
            <template v-if="isGuestActive">
              Your guest session will be ended and you'll return to the landing page. Create a free account to save your habits permanently.
            </template>
            <template v-else>
              You'll be returned to the sign-in screen. Your habits and streaks are safely synced to the cloud.
            </template>
          </p>
          <div class="exit-dialog__actions">
            <button class="exit-dialog__btn exit-dialog__btn--cancel" @click="dismissExitDialog">
              Stay in app
            </button>
            <button class="exit-dialog__btn exit-dialog__btn--confirm" @click="confirmSignOut">
              <LogOut class="exit-dialog__btn-icon" />
              {{ isGuestActive ? 'Exit to Landing Page' : 'Sign out' }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>

</template>
