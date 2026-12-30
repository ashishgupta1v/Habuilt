<script setup>
import { ref, computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, useId } from 'vue';
import { bindLandingMotion } from '@/lib/calmMotion';
import {
  authFormError,
  FORGOT_PASSWORD_HASH,
  loginWithPasskey,
  loginWithPassword,
  pollGoogleSignIn,
  registerWithPassword,
  requestPasswordReset,
  resendVerificationEmail,
  startGoogleSignInFlow,
} from '@/lib/authFlow';
import { formatWebAuthnError, isWebAuthnSupported } from '@/lib/webauthn';
import { NATIVE_API_ORIGIN } from '@/lib/browserSession';
import { APK_DOWNLOAD_URL } from '@/config/appConfig';
import { importGuestListForSignedInUser } from '@/lib/guestImport';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import {
  ArrowUpRight,
  Bell,
  BookOpen,
  Check,
  Clock,
  Download,
  Eye,
  EyeOff,
  Gift,
  Heart,
  KeyRound,
  Lock,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-vue-next';
import HabuiltLogo from '@/Components/Brand/HabuiltLogo.vue';
import CookieConsentBanner from '@/Components/Legal/CookieConsentBanner.vue';
import { resolveCategoryAppearance } from '@/lib/categoryAppearance';

const AppInstallModal = defineAsyncComponent(() => import('@/Components/Modals/AppInstallModal.vue'));

const emit = defineEmits(['login-success']);

const email = ref('');
const emailInput = ref(null);
const password = ref('');
const showPassword = ref(false);
const mode = ref('login');
const loading = ref(false);
const error = ref('');
const successMessage = ref('');
const needsVerification = ref(false);
let nativeBackButtonHandle = null;
let googlePollTimer = null;
let googlePollAppHandle = null;
let googlePollInFlight = false;
let googlePollAttempts = 0;

const stopGooglePolling = () => {
  if (googlePollTimer) {
    clearInterval(googlePollTimer);
    googlePollTimer = null;
  }
  if (googlePollAppHandle) {
    try { googlePollAppHandle.remove(); } catch { /* already removed */ }
    googlePollAppHandle = null;
  }
  googlePollInFlight = false;
  googlePollAttempts = 0;
};

const onAuthError = (event) => {
  stopGooglePolling();
  error.value = event?.detail || 'Google sign-in could not be completed. Try again.';
};

const onAuthCompleted = () => {
  stopGooglePolling();
};

const isAppInstallModalOpen = ref(false);
const installInitialPlatform = ref('');
const installTrigger = ref(null);
const footerInstallTrigger = ref(null);
const heroInstallTrigger = ref(null);
const archInstallTrigger = ref(null);
const allDevicesTrigger = ref(null);
const deferredInstallPrompt = ref(null);
const canInstallPwa = ref(false);
const apkDownloadUrl = APK_DOWNLOAD_URL;
const isNativeApp = typeof window !== 'undefined' && Capacitor.isNativePlatform();
const isAndroidBrowser = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
const isIosBrowser = typeof navigator !== 'undefined' && (/iPad|iPhone|iPod/i.test(navigator.userAgent)
  || (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
const installToastMessage = ref('');
let installToastTimer = null;

const showInstallToast = (message) => {
  installToastMessage.value = message;
  if (installToastTimer) clearTimeout(installToastTimer);
  installToastTimer = setTimeout(() => {
    installToastMessage.value = '';
  }, 3200);
};

const openInstallModal = (platform = '', triggerEl = null) => {
  if (triggerEl) installTrigger.value = triggerEl;
  installInitialPlatform.value = platform;
  isAppInstallModalOpen.value = true;
};

const onBeforeInstallPrompt = (e) => {
  e.preventDefault();
  deferredInstallPrompt.value = e;
  canInstallPwa.value = true;
};
const onAppInstalled = () => {
  canInstallPwa.value = false;
  deferredInstallPrompt.value = null;
};

const handleTriggerInstallPwa = async () => {
  const prompt = deferredInstallPrompt.value;
  if (prompt) {
    deferredInstallPrompt.value = null;
    canInstallPwa.value = false;
    try {
      await prompt.prompt();
      const { outcome } = await prompt.userChoice;
      if (outcome === 'accepted') showInstallToast('Habuilt is installed.');
    } catch {
      showInstallToast('Use the browser menu to install Habuilt.');
    }
  } else {
    openInstallModal('');
  }
};

const landingRoot = ref(null);
let landingMotion = null;

// Interactive multi-mode workspace preview (strictly in-memory; never writes to check-in storage)
const stageTabs = [
  { id: 'today', label: 'Today', icon: Check },
  { id: 'partner', label: 'Shared day', icon: Heart },
  { id: 'rewards', label: 'Rewards', icon: Gift },
  { id: 'review', label: 'Review', icon: BookOpen },
  { id: 'focus', label: 'Focus', icon: Clock },
];
const activeStageTab = ref(stageTabs[0].id);
const stageId = useId();

function selectStageTab(id) {
  activeStageTab.value = id;
  document.getElementById(`${stageId}-tab-${id}`)?.focus();
}

function navigateStageTabs(event) {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const current = stageTabs.findIndex((tab) => tab.id === activeStageTab.value);
  const count = stageTabs.length;
  let next;
  if (event.key === 'ArrowRight') next = (current + 1) % count;
  else if (event.key === 'ArrowLeft') next = (current + count - 1) % count;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = count - 1;
  else return;
  event.preventDefault();
  selectStageTab(stageTabs[next].id);
}

const previewItems = ref([
  { id: 'sample-1', label: 'Morning water', category: 'nutrition', time: '07:30', points: 1, kept: true },
  { id: 'sample-2', label: 'Walk outside', category: 'fitness', time: '12:30', points: 2, kept: false },
  { id: 'sample-3', label: 'Deep focus sprint', category: 'work', time: '15:00', points: 3, kept: false },
  { id: 'sample-4', label: 'Read a few pages', category: 'rest', time: '21:30', points: 2, kept: false },
]);

const getSampleCategory = (catId) => resolveCategoryAppearance(catId);
const previewKeptCount = computed(() => previewItems.value.filter((item) => item.kept).length);
const previewEarnedPoints = computed(() =>
  previewItems.value.reduce((sum, item) => sum + (item.kept ? item.points : 0), 0),
);
const previewTotalPoints = computed(() =>
  previewItems.value.reduce((sum, item) => sum + item.points, 0),
);
const phoneHeroLabel = computed(() => `${previewKeptCount.value} of ${previewItems.value.length} kept`);
const allSampleKept = computed(() => previewKeptCount.value === previewItems.value.length);
const nextUpSampleHabit = computed(() => previewItems.value.find((item) => !item.kept) || null);
const currentTierLabel = computed(() => {
  if (previewEarnedPoints.value >= previewTotalPoints.value) return 'Full';
  if (previewEarnedPoints.value >= 4) return 'Solid';
  if (previewEarnedPoints.value >= 2) return 'Light';
  return 'Starting';
});

const claimedSampleRewards = ref([]);
const sampleRewardNotice = ref('');
const sampleRewards = [
  { id: 'rew-1', title: 'Thirty minutes unhurried reading', cost: 2 },
  { id: 'rew-2', title: 'Afternoon espresso outside', cost: 4 },
];
const sampleSpentPoints = computed(() =>
  sampleRewards
    .filter((reward) => claimedSampleRewards.value.includes(reward.id))
    .reduce((sum, reward) => sum + reward.cost, 0),
);
const sampleAvailablePoints = computed(() => Math.max(0, previewEarnedPoints.value - sampleSpentPoints.value));

const toggleSampleReward = (reward) => {
  sampleRewardNotice.value = '';
  if (claimedSampleRewards.value.includes(reward.id)) {
    claimedSampleRewards.value = claimedSampleRewards.value.filter((id) => id !== reward.id);
    return;
  }
  if (sampleAvailablePoints.value >= reward.cost) {
    claimedSampleRewards.value = [...claimedSampleRewards.value, reward.id];
  }
};

const sampleReviewDays = [
  { day: 'Mon', status: 'full' },
  { day: 'Tue', status: 'full' },
  { day: 'Wed', status: 'solid' },
  { day: 'Thu', status: 'full' },
  { day: 'Fri', status: 'light' },
  { day: 'Sat', status: 'rest' },
  { day: 'Sun', status: 'today' },
];

const selectedFocusPreset = ref(25);
const focusSounds = [
  { id: 'off', label: 'Silent' },
  { id: 'rain', label: 'Gentle Rain' },
  { id: 'brown_noise', label: 'Brown Noise' },
];
const selectedFocusSound = ref('off');

const productDetails = [
  {
    tag: 'Points',
    tone: 'work',
    title: 'Saved point history',
    copy: 'Keep the points you already earned when you edit or pause a habit.',
  },
  {
    tag: 'Offline',
    tone: 'fitness',
    title: 'Check in offline',
    copy: 'Keep checking off saved habits while offline. Habuilt syncs them when you reconnect.',
  },
  {
    tag: 'Privacy',
    tone: 'family',
    title: 'Share only today’s status',
    copy: 'A connected partner sees Kept or Not yet for your current local day. Your habit names and notes stay private.',
  },
  {
    tag: 'Account',
    tone: 'rest',
    title: 'Download your data',
    copy: 'Export your account as JSON from Settings, or download saved observations as CSV from Insights.',
  },
  {
    tag: 'Android',
    tone: 'nutrition',
    title: 'Habits on your Android home screen',
    copy: 'Install the Android app for habit reminders and the Due Now widget.',
  },
];

const togglePreviewItem = (id) => {
  previewItems.value = previewItems.value.map((item) =>
    item.id === id ? { ...item, kept: !item.kept } : item
  );
  const previousClaimCount = claimedSampleRewards.value.length;
  let spent = 0;
  claimedSampleRewards.value = claimedSampleRewards.value.filter((rewardId) => {
    const reward = sampleRewards.find((item) => item.id === rewardId);
    if (!reward || spent + reward.cost > previewEarnedPoints.value) return false;
    spent += reward.cost;
    return true;
  });
  const removed = previousClaimCount - claimedSampleRewards.value.length;
  sampleRewardNotice.value = removed
    ? `${removed === 1 ? 'A sample claim was' : `${removed} sample claims were`} undone when your points changed.`
    : '';
};

onMounted(() => {
  if (typeof window !== 'undefined') {
    window.addEventListener('habuilt-auth-error', onAuthError);
    window.addEventListener('habuilt-auth-completed', onAuthCompleted);
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);

    const lastErr = localStorage.getItem('habuilt_auth_last_error');
    if (lastErr) {
      error.value = lastErr;
      localStorage.removeItem('habuilt_auth_last_error');
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get('verified') === '1') {
      successMessage.value = 'Email verified. Sign in with your password.';
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.hash);
    } else if (params.get('verify_error') === '1') {
      error.value = 'This confirmation link is invalid or has expired.';
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.hash);
    }

    landingMotion = bindLandingMotion(landingRoot.value);
    if (window.location.hash === FORGOT_PASSWORD_HASH && !Capacitor.isNativePlatform()) {
      setAuthMode('recovery');
    }

    if (Capacitor.isNativePlatform()) {
      try {
        App.addListener('backButton', () => {
          if (mode.value !== 'login') {
            mode.value = 'login';
            error.value = '';
            successMessage.value = '';
          } else {
            App.exitApp();
          }
        }).then(handle => {
          nativeBackButtonHandle = handle;
        }).catch(() => {});
      } catch { /* native back button is optional */ }
    }
  }
});

onUnmounted(() => {
  stopGooglePolling();
  if (nativeBackButtonHandle) {
    try { nativeBackButtonHandle.remove(); } catch { /* already removed */ }
    nativeBackButtonHandle = null;
  }
  if (installToastTimer) {
    clearTimeout(installToastTimer);
    installToastTimer = null;
  }
  landingMotion?.revert();
  landingMotion = null;
  if (typeof window !== 'undefined') {
    window.removeEventListener('habuilt-auth-error', onAuthError);
    window.removeEventListener('habuilt-auth-completed', onAuthCompleted);
    window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.removeEventListener('appinstalled', onAppInstalled);
  }
});

const finishSignIn = async (user) => {
  try { localStorage.removeItem('habuilt_guest_mode'); } catch { /* guest flag is optional */ }
  if (!user || !user.id) {
    throw new Error('Could not start a secure session. Try again.');
  }
  try {
    await importGuestListForSignedInUser(user.id, localStorage);
  } catch {
    console.warn('Dropped guest import');
  }
  emit('login-success', user);
  if (!Capacitor.isNativePlatform() && ['/auth', '/login', '/landing'].includes(window.location.pathname)) {
    window.location.assign('/');
  }
};

const handleResendVerification = async () => {
  if (loading.value) return;
  const cleanEmail = (email.value || '').trim();
  if (!cleanEmail) {
    error.value = 'Enter your email address first.';
    return;
  }
  loading.value = true;
  error.value = '';
  successMessage.value = '';
  try {
    await resendVerificationEmail({ email: cleanEmail });
    needsVerification.value = false;
    successMessage.value = 'If your account still needs confirmation, a fresh confirmation link has been sent.';
  } catch (e) {
    error.value = authFormError(e);
  } finally {
    loading.value = false;
  }
};

const handleAuth = async () => {
  if (loading.value) return;
  loading.value = true;
  error.value = '';
  successMessage.value = '';
  needsVerification.value = false;
  const cleanEmail = (email.value || '').trim();
  const cleanPassword = password.value;
  try {
    if (mode.value === 'recovery') {
      await requestPasswordReset({ email: cleanEmail });
      successMessage.value = 'If that email is registered, you’ll receive a reset link. Check your inbox and spam folder.';
      return;
    }
    if (mode.value === 'signup' && cleanPassword.length < 6) {
      error.value = 'Use at least 6 characters.';
      return;
    }
    if (mode.value === 'signup') {
      const res = await registerWithPassword({ email: cleanEmail, password: cleanPassword });
      successMessage.value = res?.message || 'Account created. Check your email to confirm, then sign in.';
      mode.value = 'login';
      password.value = '';
      showPassword.value = false;
    } else {
      const user = await loginWithPassword({ email: cleanEmail, password: cleanPassword });
      await finishSignIn(user);
    }
  } catch (e) {
    if (e?.code === 'email_not_confirmed') {
      needsVerification.value = true;
    }
    error.value = mode.value === 'recovery' ? 'We couldn’t request a reset link. Try again in a moment.' : authFormError(e);
  } finally {
    loading.value = false;
  }
};

const setAuthMode = async (nextMode) => {
  if (loading.value) return;
  mode.value = nextMode;
  password.value = '';
  showPassword.value = false;
  error.value = '';
  successMessage.value = '';
  needsVerification.value = false;
  await nextTick();
  emailInput.value?.focus();
};

const openPasswordRecovery = async () => {
  if (!Capacitor.isNativePlatform()) {
    await setAuthMode('recovery');
    return;
  }
  try {
    const { Browser } = await import('@capacitor/browser');
    await Browser.open({ url: new URL('/auth' + FORGOT_PASSWORD_HASH, NATIVE_API_ORIGIN).href });
  } catch {
    error.value = 'Open Habuilt on the web to reset your password.';
  }
};

const canUsePasskeys = computed(() => isNativeApp || isWebAuthnSupported());

const handlePasskeySignIn = async () => {
  if (loading.value) return;
  error.value = '';
  successMessage.value = '';
  needsVerification.value = false;
  loading.value = true;
  try {
    const isNative = typeof window !== 'undefined' && Capacitor.isNativePlatform();
    if (isNative) {
      const { Browser } = await import('@capacitor/browser');
      const url = new URL('/auth/passkey?mode=login', NATIVE_API_ORIGIN).href;
      await Browser.open({ url, windowName: '_self' });
    } else {
      const user = await loginWithPasskey();
      await finishSignIn(user);
    }
  } catch (e) {
    const msg = formatWebAuthnError(e, 'Passkey verification failed. Try again, or use email or Google.');
    if (msg) error.value = msg;
  } finally {
    loading.value = false;
  }
};

const startNativeGooglePoll = async (pollToken) => {
  stopGooglePolling();
  if (!pollToken) return;
  const { Browser } = await import('@capacitor/browser');

  const checkOnce = async () => {
    if (googlePollInFlight) return;
    googlePollAttempts += 1;
    if (googlePollAttempts > 65) {
      stopGooglePolling();
      return;
    }
    googlePollInFlight = true;
    try {
      const res = await pollGoogleSignIn({ pollToken });
      if (res.status === 'authenticated' && res.user) {
        stopGooglePolling();
        try { await Browser.close(); } catch { /* already closed */ }
        await finishSignIn(res.user);
      } else if (res.status === 'error' || res.status === 'expired') {
        stopGooglePolling();
        try { await Browser.close(); } catch { /* already closed */ }
        error.value = res.error || 'Google sign-in could not be completed. Try again.';
      }
    } catch {
      // Transient offline hiccup while switching apps — keep polling until TTL.
    } finally {
      googlePollInFlight = false;
    }
  };

  googlePollTimer = window.setInterval(checkOnce, 2000);
  try {
    googlePollAppHandle = await App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        void checkOnce();
      }
    });
  } catch { /* polling interval still covers fallback */ }
};

const handleGoogle = async () => {
  error.value = '';
  needsVerification.value = false;
  loading.value = true;
  try {
    const isNative = typeof window !== 'undefined' && Capacitor.isNativePlatform();
    const { url, pollToken } = await startGoogleSignInFlow();
    if (isNative) {
      const { Browser } = await import('@capacitor/browser');
      if (pollToken) {
        void startNativeGooglePoll(pollToken);
      }
      await Browser.open({ url, windowName: '_self' });
    } else {
      window.location.assign(url);
    }
  } catch (e) {
    stopGooglePolling();
    error.value = authFormError(e) || 'Google authentication error.';
  } finally {
    loading.value = false;
  }
};

const openSignup = () => setAuthMode('signup');
</script>

<template>
  <div class="calm-landing" ref="landingRoot">
    <header class="calm-landing__bar">
      <HabuiltLogo with-text :show-badge="false" size="sm" />
      <nav class="calm-landing__nav" aria-label="Landing">
        <a class="calm-landing__nav-link" href="#how-it-works">How it works</a>
        <a class="calm-landing__nav-link" href="#architecture">Privacy &amp; access</a>
        <a class="calm-landing__nav-link" href="#calm-preview">Preview</a>
        <a class="calm-btn calm-btn--quiet calm-btn--nav" href="#auth-station" @click.prevent="setAuthMode('login')">Sign in</a>
      </nav>
    </header>

    <main>
      <section class="calm-landing__hero">
        <div class="calm-landing__copy">
          <h1 data-calm-reveal>Keep today’s habits.</h1>
          <p class="calm-landing__lead" data-calm-reveal>
            Check off a small daily list, earn rewards you choose, and see what worked this week.
          </p>
          <div class="calm-landing__actions" data-calm-reveal>
            <button class="calm-btn" type="button" @click="openSignup">
              <span>Create account</span>
              <ArrowUpRight :size="17" aria-hidden="true" />
            </button>
            <button v-if="!isNativeApp && isIosBrowser" ref="heroInstallTrigger" type="button" class="calm-btn calm-btn--android" aria-haspopup="dialog" @click="openInstallModal('ios', heroInstallTrigger)">
              <Smartphone :size="17" aria-hidden="true" />
              <span>Install on iPhone or iPad</span>
            </button>
            <a
              v-else-if="!isNativeApp && apkDownloadUrl && isAndroidBrowser"
              class="calm-btn calm-btn--android"
              :href="apkDownloadUrl"
              download="Habuilt.apk"
            >
              <Download :size="17" aria-hidden="true" />
              <span>Download Android app</span>
            </a>
            <button
              v-else-if="!isNativeApp && apkDownloadUrl"
              ref="heroInstallTrigger"
              type="button"
              class="calm-btn calm-btn--android"
              aria-haspopup="dialog"
              @click="openInstallModal('android', heroInstallTrigger)"
            >
              <Download :size="17" aria-hidden="true" />
              <span>Download Android app</span>
            </button>
          </div>

        </div>

        <div id="calm-preview" class="calm-landing__stage-col">
          <aside class="calm-stage" data-calm-phone aria-label="Interactive Habuilt workspace preview">
            <div class="calm-stage__tabs" role="tablist" aria-label="Workspace views" @keydown="navigateStageTabs">
              <button
                v-for="tab in stageTabs"
                :id="`${stageId}-tab-${tab.id}`"
                :key="tab.id"
                type="button"
                role="tab"
                class="calm-stage__tab"
                :class="{ 'is-active': activeStageTab === tab.id }"
                :aria-selected="activeStageTab === tab.id"
                :aria-controls="`${stageId}-panel-${tab.id}`"
                :tabindex="activeStageTab === tab.id ? 0 : -1"
                @click="selectStageTab(tab.id)"
              >
                <component :is="tab.icon" :size="14" aria-hidden="true" />
                <span>{{ tab.label }}</span>
              </button>
            </div>

            <div
              v-for="tab in stageTabs"
              v-show="activeStageTab === tab.id"
              :id="`${stageId}-panel-${tab.id}`"
              :key="tab.id"
              class="calm-stage__body"
              role="tabpanel"
              :aria-labelledby="`${stageId}-tab-${tab.id}`"
              tabindex="0"
            >
              <template v-if="tab.id === 'today'">
                <div class="calm-phone__top">
                  <p class="calm-phone__mark" :class="{ 'is-celebrating': allSampleKept }">
                    {{ allSampleKept ? 'All 4 kept' : 'Sample day' }}
                  </p>
                  <div class="calm-phone__badges">
                    <span class="calm-phone__tier">{{ currentTierLabel }} tier</span>
                    <span class="calm-phone__pts mono-num">{{ previewEarnedPoints }}/{{ previewTotalPoints }} pts</span>
                  </div>
                </div>

                <p class="calm-phone__hero" role="status">{{ phoneHeroLabel }}</p>
                <progress
                  class="calm-phone__meter"
                  :value="previewKeptCount"
                  :max="previewItems.length"
                  aria-hidden="true"
                ></progress>

                <div class="calm-phone__checklist" role="group" aria-label="Interactive sample habits">
                  <button
                    v-for="item in previewItems"
                    :key="item.id"
                    type="button"
                    class="calm-phone__item"
                    :class="{ 'is-kept': item.kept }"
                    :style="{
                      '--sample-cat': getSampleCategory(item.category).accentVar,
                      '--sample-ink': getSampleCategory(item.category).inkVar,
                    }"
                    :aria-pressed="item.kept ? 'true' : 'false'"
                    @click="togglePreviewItem(item.id)"
                  >
                    <span class="calm-phone__check" aria-hidden="true">
                      <Check v-if="item.kept" :size="14" stroke-width="2.6" />
                    </span>
                    <span class="calm-phone__item-copy">
                      <strong>{{ item.label }}</strong>
                      <span class="calm-phone__item-meta">
                        <span class="calm-phone__item-cat">{{ getSampleCategory(item.category).label }}</span>
                        <span class="mono-num">{{ item.time }}</span>
                      </span>
                    </span>
                    <span class="calm-phone__item-pts mono-num">+{{ item.points }}</span>
                  </button>
                </div>

                <div class="calm-stage__foot">
                  <div class="calm-due-pill">
                    <Smartphone :size="14" aria-hidden="true" />
                    <span v-if="nextUpSampleHabit">Due now: {{ nextUpSampleHabit.label }}</span>
                    <span v-else>Due now widget clear</span>
                  </div>
                  <button class="calm-btn calm-stage__cta" type="button" @click="openSignup">
                    Create account
                  </button>
                </div>
              </template>

              <template v-else-if="tab.id === 'partner'">
                <div class="calm-stage__panel-head">
                  <div>
                    <h2 class="calm-stage__panel-title">Shared day status</h2>
                    <p class="calm-stage__panel-sub">Household view without exposing habit titles.</p>
                  </div>
                  <span class="calm-stage__tag calm-stage__tag--family">Private link</span>
                </div>

                <div class="calm-stage__partner-grid">
                  <div class="calm-stage__partner-box calm-stage__partner-box--partner">
                    <span class="calm-stage__partner-role">Partner today</span>
                    <strong class="calm-stage__partner-state is-kept">Kept</strong>
                    <span class="calm-stage__partner-note">Titles stay hidden</span>
                  </div>
                  <div class="calm-stage__partner-box">
                    <span class="calm-stage__partner-role">Your list</span>
                    <strong class="calm-stage__partner-state" :class="{ 'is-kept': allSampleKept }">
                      {{ allSampleKept ? 'Kept' : 'Not yet' }}
                    </strong>
                    <span class="calm-stage__partner-note mono-num">{{ phoneHeroLabel }}</span>
                  </div>
                </div>

                <div class="calm-stage__boundary">
                  <Lock :size="15" aria-hidden="true" />
                  <span>Your partner sees Kept or Not yet for your current local day. Your habits and notes stay private.</span>
                </div>

                <div class="calm-stage__foot">
                  <button class="calm-btn calm-btn--quiet" type="button" @click="selectStageTab('today')">
                    Back to sample list
                  </button>
                  <button class="calm-btn calm-stage__cta" type="button" @click="openSignup">
                    Create account
                  </button>
                </div>
              </template>

              <template v-else-if="tab.id === 'rewards'">
                <div class="calm-stage__panel-head">
                  <div>
                    <h2 class="calm-stage__panel-title">Personal reward shop</h2>
                    <p class="calm-stage__panel-sub">Try spending the points you earn in the sample checklist.</p>
                  </div>
                  <span class="calm-phone__pts mono-num">{{ sampleAvailablePoints }} {{ sampleAvailablePoints === 1 ? 'pt' : 'pts' }} ready</span>
                </div>

                <div class="calm-stage__rewards-list">
                  <div v-for="rew in sampleRewards" :key="rew.id" class="calm-stage__reward-row" role="group" :aria-label="rew.title">
                    <div class="calm-stage__reward-copy">
                      <strong>{{ rew.title }}</strong>
                      <span class="mono-num">{{ rew.cost }} pts</span>
                    </div>
                    <button
                      type="button"
                      class="calm-btn calm-stage__mini-btn"
                      :class="{ 'calm-btn--quiet': claimedSampleRewards.includes(rew.id) }"
                      :disabled="!claimedSampleRewards.includes(rew.id) && sampleAvailablePoints < rew.cost"
                      @click="toggleSampleReward(rew)"
                    >
                      {{ claimedSampleRewards.includes(rew.id) ? 'Undo claim' : 'Claim' }}
                    </button>
                  </div>
                </div>

                <div class="calm-stage__boundary">
                  <Sparkles :size="15" aria-hidden="true" />
                  <span role="status">{{ sampleRewardNotice || 'Tick habits on the Today tab to earn points for sample rewards here.' }}</span>
                </div>

                <div class="calm-stage__foot">
                  <button class="calm-btn calm-btn--quiet" type="button" @click="selectStageTab('today')">
                    Earn points in Today
                  </button>
                  <button class="calm-btn calm-stage__cta" type="button" @click="openSignup">
                    Create account
                  </button>
                </div>
              </template>

              <template v-else-if="tab.id === 'review'">
                <div class="calm-stage__panel-head">
                  <div>
                    <h2 class="calm-stage__panel-title">Sunday review cadence</h2>
                    <p class="calm-stage__panel-sub">Seven-day consistency paired with private weekly notes.</p>
                  </div>
                  <span class="calm-stage__tag calm-stage__tag--rest">Weekly strip</span>
                </div>

                <div class="calm-stage__week-grid" role="img" aria-label="Sample week: Monday and Tuesday all kept, Wednesday steady, Thursday all kept, Friday light, Saturday rest, Sunday open.">
                  <div v-for="day in sampleReviewDays" :key="day.day" class="calm-stage__week-col">
                    <span class="calm-stage__week-bar" :class="`is-${day.status}`"></span>
                    <span class="calm-stage__week-day">{{ day.day }}</span>
                  </div>
                </div>

                <div class="calm-stage__review-note">
                  <strong>Reflection prompt</strong>
                  <p>What worked smoothly this week, and what time window should shift on Monday?</p>
                </div>

                <div class="calm-stage__foot">
                  <span class="calm-stage__foot-note">Private to your account</span>
                  <button class="calm-btn calm-stage__cta" type="button" @click="openSignup">
                    Create account
                  </button>
                </div>
              </template>

              <template v-else>
                <div class="calm-stage__panel-head">
                  <div>
                    <h2 class="calm-stage__panel-title">Focus timer</h2>
                    <p class="calm-stage__panel-sub">Choose a sample duration and sound. Start a real session from Account.</p>
                  </div>
                  <span class="calm-stage__tag calm-stage__tag--work mono-num">{{ selectedFocusPreset }}:00</span>
                </div>

                <div class="calm-stage__focus-controls" role="group" aria-label="Sample focus duration">
                  <button
                    v-for="mins in [25, 50, 90]"
                    :key="mins"
                    type="button"
                    class="calm-stage__pill-btn mono-num"
                    :class="{ 'is-selected': selectedFocusPreset === mins }"
                    :aria-pressed="selectedFocusPreset === mins ? 'true' : 'false'"
                    @click="selectedFocusPreset = mins"
                  >
                    {{ mins }} min
                  </button>
                </div>

                <div class="calm-stage__focus-controls" role="group" aria-label="Sample ambient sound">
                  <button
                    v-for="sound in focusSounds"
                    :key="sound.id"
                    type="button"
                    class="calm-stage__pill-btn"
                    :class="{ 'is-selected': selectedFocusSound === sound.id }"
                    :aria-pressed="selectedFocusSound === sound.id ? 'true' : 'false'"
                    @click="selectedFocusSound = sound.id"
                  >
                    {{ sound.label }}
                  </button>
                </div>

                <div class="calm-stage__partner-grid">
                  <div class="calm-stage__partner-box">
                    <span class="calm-stage__partner-role">Selected timer</span>
                    <strong class="calm-stage__partner-state is-kept mono-num">{{ selectedFocusPreset }} min</strong>
                  </div>
                  <div class="calm-stage__partner-box">
                    <span class="calm-stage__partner-role">Sound channel</span>
                    <strong class="calm-stage__focus-sound">
                      {{ focusSounds.find(sound => sound.id === selectedFocusSound)?.label }}
                    </strong>
                  </div>
                </div>

                <div class="calm-stage__boundary">
                  <Bell :size="15" aria-hidden="true" />
                  <span>Set quiet hours in Reminders when you need uninterrupted time.</span>
                </div>

                <div class="calm-stage__foot">
                  <span class="calm-stage__foot-note">Sample settings</span>
                  <button class="calm-btn calm-stage__cta" type="button" @click="openSignup">
                    Create account
                  </button>
                </div>
              </template>
            </div>
          </aside>
        </div>
      </section>

      <section id="how-it-works" class="calm-workflow" data-calm-section aria-labelledby="workflow-heading">
        <div class="calm-section-head">
          <h2 id="workflow-heading">From daily habits to weekly progress</h2>
        </div>

        <div class="calm-bento">
          <article class="calm-pillar calm-pillar--today">
            <div class="calm-pillar__top">
              <h3>Today and daily goals</h3>
              <span class="calm-pillar__tag">Checklist</span>
            </div>
            <p>See what’s next, keep your daily habits, and watch your points add up.</p>
            <div class="calm-pillar__preview" aria-hidden="true">
              <div class="calm-pillar__row is-done">
                <span class="calm-fact__check is-done"><Check :size="12" stroke-width="2.8" /></span>
                <span>Morning movement</span>
                <span class="calm-pillar__score mono-num">+2 pts</span>
              </div>
              <div class="calm-pillar__tiers">
                <span class="tier-light">Light 2</span>
                <span class="tier-solid">Solid 4</span>
                <span class="tier-full">Full 8</span>
              </div>
            </div>
          </article>

          <article class="calm-pillar calm-pillar--partner">
            <div class="calm-pillar__top">
              <h3>Shared day privacy</h3>
              <span class="calm-pillar__tag calm-pillar__tag--family">Partner view</span>
            </div>
            <p>Check in with a partner while keeping your routine private.</p>
            <div class="calm-fact__chips" aria-hidden="true">
              <span class="is-on">Kept</span>
              <span class="is-pending">Not yet</span>
            </div>
          </article>

          <article class="calm-pillar calm-pillar--rewards">
            <div class="calm-pillar__top">
              <h3>Reward shop</h3>
              <span class="calm-pillar__tag calm-pillar__tag--reward">Point wallet</span>
            </div>
            <p>Use points from your check-ins to claim rewards you set for yourself.</p>
          </article>

          <article class="calm-pillar calm-pillar--review">
            <div class="calm-pillar__top">
              <h3>Sunday review and Focus</h3>
              <span class="calm-pillar__tag calm-pillar__tag--rest">Weekly loop</span>
            </div>
            <p>See how the week went, write a private note, or start a focus timer.</p>
            <div class="calm-fact__dots" aria-hidden="true">
              <span class="is-on"></span>
              <span class="is-on"></span>
              <span class="is-on"></span>
              <span class="is-on"></span>
              <span class="is-mid"></span>
              <span></span>
              <span></span>
            </div>
          </article>
        </div>
      </section>

      <section id="architecture" class="calm-arch-section" data-calm-section aria-labelledby="arch-heading">
        <div class="calm-arch-layout">
          <div class="calm-arch-intro">
            <h2 id="arch-heading">Privacy, offline use, and access</h2>
            <p>Use Habuilt in your browser or install it on supported devices.</p>
            <div class="calm-arch-actions">
              <button v-if="!isNativeApp && isIosBrowser" ref="archInstallTrigger" type="button" class="calm-btn calm-btn--android" aria-haspopup="dialog" @click="openInstallModal('ios', archInstallTrigger)">
                <Smartphone :size="17" aria-hidden="true" />
                <span>Install on iPhone or iPad</span>
              </button>
              <a
                v-else-if="!isNativeApp && apkDownloadUrl && isAndroidBrowser"
                class="calm-btn calm-btn--android"
                :href="apkDownloadUrl"
                download="Habuilt.apk"
              >
                <Download :size="17" aria-hidden="true" />
                <span>Install on Android</span>
              </a>
              <button
                v-else-if="!isNativeApp && apkDownloadUrl"
                ref="archInstallTrigger"
                type="button"
                class="calm-btn calm-btn--android"
                aria-haspopup="dialog"
                @click="openInstallModal('android', archInstallTrigger)"
              >
                <Download :size="17" aria-hidden="true" />
                <span>Install on Android</span>
              </button>
              <button
                ref="allDevicesTrigger"
                type="button"
                class="calm-btn calm-btn--quiet"
                aria-haspopup="dialog"
                @click="openInstallModal('', allDevicesTrigger)"
              >
                <span>All devices</span>
              </button>
            </div>
          </div>

          <ul class="calm-spec-list">
            <li
              v-for="spec in productDetails"
              :key="spec.title"
              class="calm-spec-row"
              :class="`calm-spec-row--${spec.tone}`"
            >
              <div class="calm-spec-copy">
                <div class="calm-spec-head">
                  <h3>{{ spec.title }}</h3>
                  <span class="calm-spec-tag">{{ spec.tag }}</span>
                </div>
                <p>{{ spec.copy }}</p>
              </div>
            </li>
          </ul>
        </div>
      </section>

      <section id="auth-station" class="calm-auth" data-calm-section>
        <div class="calm-auth__intro">
          <h2>
            {{ mode === 'recovery' ? 'Reset your password' : mode === 'signup' ? 'Create an account' : 'Sign in' }}
          </h2>
          <p class="calm-auth__sub">
            <template v-if="mode === 'recovery'">Enter your email to receive a password reset link.</template>
            <template v-else-if="mode === 'signup'">Save your habit list and check-ins across devices.</template>
            <template v-else>Open your saved habit list on this device.</template>
          </p>
          <div class="calm-auth__trust">
            <ShieldCheck :size="16" aria-hidden="true" />
            <span>Check in offline. Your list syncs when you’re back online.</span>
          </div>
        </div>

        <div class="calm-auth__panel">
          <p v-if="error" class="calm-auth__error" role="alert">{{ error }}</p>
          <p v-if="successMessage" class="calm-auth__ok" role="status">{{ successMessage }}</p>

          <form @submit.prevent="handleAuth">
            <label class="calm-auth__field">
              <span>Email</span>
              <input ref="emailInput" v-model="email" type="email" :autocomplete="mode === 'login' ? 'email webauthn' : 'email'" required />
            </label>
            <div v-if="mode !== 'recovery'" class="calm-auth__field">
              <label :for="`${stageId}-password`">Password</label>
              <div class="calm-auth__pw-row">
                <input
                  :id="`${stageId}-password`"
                  v-model="password"
                  :type="showPassword ? 'text' : 'password'"
                  :autocomplete="mode === 'signup' ? 'new-password' : 'current-password'"
                  :minlength="mode === 'signup' ? 6 : undefined"
                  :aria-describedby="mode === 'signup' ? 'signup-password-hint' : undefined"
                  required
                />
                <button
                  type="button"
                  class="calm-auth__pw-toggle"
                  :aria-label="showPassword ? 'Hide password' : 'Show password'"
                  :aria-pressed="showPassword"
                  @click="showPassword = !showPassword"
                >
                  <EyeOff v-if="showPassword" :size="18" aria-hidden="true" />
                  <Eye v-else :size="18" aria-hidden="true" />
                </button>
              </div>
            </div>
            <p v-if="mode === 'signup'" id="signup-password-hint" class="calm-auth__hint">Use at least 6 characters.</p>
            <button class="calm-btn calm-auth__submit" type="submit" :disabled="loading">
              {{ loading ? 'Working…' : mode === 'recovery' ? 'Send reset link' : mode === 'signup' ? 'Create account' : 'Continue' }}
            </button>
          </form>

          <div v-if="mode === 'recovery'" class="calm-auth__alts">
            <button type="button" class="calm-auth__alt-link" :disabled="loading" @click="setAuthMode('login')">Back to sign in</button>
          </div>
          <div v-else class="calm-auth__alts">
            <button
              v-if="mode === 'login' && canUsePasskeys"
              id="auth-passkey-signin-btn"
              type="button"
              class="calm-btn calm-btn--passkey calm-auth__passkey"
              :disabled="loading"
              @click="handlePasskeySignIn"
            >
              <KeyRound :size="17" aria-hidden="true" />
              <span>Sign in with a passkey</span>
            </button>
            <button type="button" class="calm-btn calm-btn--google calm-auth__google" :disabled="loading" @click="handleGoogle">
              <svg class="calm-auth__g-icon" viewBox="0 0 18 18" width="16" height="16" aria-hidden="true">
                <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z"/>
                <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"/>
                <path fill="#FBBC05" d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"/>
                <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"/>
              </svg>
              <span>Continue with Google</span>
            </button>
            <div class="calm-auth__links">
              <button v-if="needsVerification" type="button" class="calm-auth__alt-link" :disabled="loading" @click="handleResendVerification">Resend verification</button>
              <button v-if="mode === 'login'" type="button" class="calm-auth__alt-link" :disabled="loading" @click="openPasswordRecovery">Forgot password?</button>
              <button type="button" class="calm-auth__alt-link" :disabled="loading" @click="setAuthMode(mode === 'signup' ? 'login' : 'signup')">
                {{ mode === 'signup' ? 'Sign in instead' : 'Create account' }}
              </button>
            </div>
          </div>
        </div>
      </section>
    </main>

    <div class="calm-landing__consent">
      <CookieConsentBanner />
    </div>

    <footer>
      <a href="/help">Help</a>
      <a href="/changelog">What’s new</a>
      <a href="/privacy">Privacy</a>
      <a href="/terms">Terms</a>
      <a href="/disclaimer">Disclaimer</a>
      <button ref="footerInstallTrigger" type="button" aria-haspopup="dialog" @click="openInstallModal('', footerInstallTrigger)">Install</button>
    </footer>

    <p v-if="installToastMessage" class="calm-landing__toast" role="status">{{ installToastMessage }}</p>

    <AppInstallModal
      :is-open="isAppInstallModalOpen"
      :initial-platform="installInitialPlatform"
      :focus-return-target="installTrigger"
      :can-install-pwa="canInstallPwa"
      @close="isAppInstallModalOpen = false"
      @toast="showInstallToast"
      @trigger-install-pwa="handleTriggerInstallPwa"
    />
  </div>
</template>

<style scoped>
.calm-landing {
  --pub-surface: color-mix(in srgb, var(--surface-card) 94%, var(--page-bg));
  --pub-border: var(--surface-border);
  --pub-border-strong: color-mix(in srgb, var(--text-primary) 24%, var(--surface-border));
  --pub-line: var(--surface-line);
  --pub-ink: var(--text-primary);
  --pub-muted: var(--text-secondary);
  --pub-accent: var(--accent);
  --pub-success: var(--semantic-success);
  --pub-fact-tone: var(--cat-fitness);
  --pub-fact-ink: var(--cat-fitness-ink);
  min-height: 100dvh;
  background: var(--page-bg);
  color: var(--pub-ink);
  font-family: var(--font-base);
  font-size: 16px;
  overflow-x: clip;
}

.calm-auth__panel .calm-auth__field {
  display: grid;
  gap: 8px;
  min-height: unset;
  padding: 0;
  border: 0;
  background: transparent;
  font-size: 0.875rem;
  font-weight: 650;
}

.calm-auth__panel .calm-auth__field input {
  box-sizing: border-box;
  width: 100%;
  min-height: 48px;
  padding: 12px 16px;
  border: 1px solid var(--pub-border-strong);
  border-radius: 12px;
  background: var(--page-bg);
  color: var(--pub-ink);
  font-size: 1rem;
  transition: border-color 0.16s ease, background-color 0.16s ease;
}

.calm-auth__panel .calm-auth__field input:focus-visible {
  outline: 2px solid var(--pub-success);
  outline-offset: 2px;
  border-color: var(--pub-ink);
  background: var(--pub-surface);
}

.calm-auth__pw-row {
  position: relative;
  display: flex;
  align-items: center;
}

.calm-auth__panel .calm-auth__pw-row input {
  padding-right: 52px;
}

.calm-auth__pw-toggle {
  position: absolute;
  right: 4px;
  top: 0;
  bottom: 0;
  margin-block: auto;
  height: 44px;
  min-width: 44px;
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--pub-muted);
  cursor: pointer;
}

.calm-auth__pw-toggle:hover {
  color: var(--pub-ink);
}

.calm-auth__pw-toggle:focus-visible {
  outline: 2px solid var(--pub-success);
  outline-offset: 2px;
}

.calm-landing__bar,
.calm-landing__hero,
.calm-workflow,
.calm-arch-section,
.calm-auth,
.calm-landing__consent,
footer {
  width: min(1184px, calc(100% - (var(--calm-page-gutter, 24px) * 2)));
  margin-inline: auto;
}

.calm-landing__bar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  padding: calc(16px + env(safe-area-inset-top, 0px)) 0 16px;
  background: color-mix(in srgb, var(--page-bg) 92%, transparent);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--pub-line);
}

.calm-landing__nav {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.calm-landing__nav-link {
  display: none;
  align-items: center;
  min-height: 44px;
  padding: 0 12px;
  border-radius: 10px;
  color: var(--pub-muted);
  font-size: 14px;
  font-weight: 500;
  text-decoration: none;
  white-space: nowrap;
  transition: color 0.18s ease, background-color 0.18s ease;
}

.calm-landing__nav-link:hover {
  color: var(--pub-ink);
  background: var(--pub-surface);
}

@media (min-width: 768px) {
  .calm-landing__nav-link {
    display: inline-flex;
  }
}

.calm-landing__hero {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
  gap: clamp(28px, 4vw, 56px);
  align-items: center;
  padding: clamp(24px, 3.5vw, 44px) 0 clamp(44px, 5vw, 64px);
}

.calm-landing__copy h1,
.calm-section-head h2,
.calm-arch-intro h2,
.calm-auth h2 {
  font-family: var(--font-display);
  letter-spacing: -0.04em;
  text-wrap: balance;
}

.calm-landing__copy h1 {
  margin: 0 0 16px;
  max-width: 11ch;
  font-size: clamp(2.6rem, 1.35rem + 3.2vw, 4.4rem);
  font-weight: 650;
  line-height: 0.96;
  overflow-wrap: break-word;
}

.calm-landing__lead {
  max-width: 38ch;
  margin: 0;
  color: var(--pub-muted);
  font-size: clamp(16px, 1.5vw, 18px);
  line-height: 1.5;
}

.calm-landing__actions,
.calm-auth__alts,
footer {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.calm-landing__actions {
  margin-top: 24px;
}

.calm-btn,
.calm-auth__alt-link,
footer button {
  font: inherit;
  color: var(--pub-ink);
  cursor: pointer;
}

.calm-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  min-width: 44px;
  box-sizing: border-box;
  border: 1.5px solid var(--pub-ink);
  border-radius: 12px;
  background: var(--pub-accent);
  padding: 12px 20px;
  font-weight: 650;
  text-decoration: none;
  white-space: nowrap;
  transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), background-color 0.2s ease, border-color 0.2s ease;
}

.calm-btn--nav {
  padding: 8px 16px;
}

.calm-btn:hover {
  background: color-mix(in srgb, var(--pub-accent) 78%, var(--pub-surface));
}

.calm-btn--quiet {
  background: var(--pub-surface);
  border: 1px solid var(--pub-border-strong);
}

.calm-btn--quiet:hover {
  background: var(--pub-surface);
  border-color: var(--pub-ink);
}

.calm-btn--android {
  background: color-mix(in srgb, var(--cat-fitness) 14%, var(--pub-surface));
  border: 1px solid color-mix(in srgb, var(--cat-fitness) 38%, var(--pub-border));
  color: var(--cat-fitness-ink);
}

.calm-btn--android:hover {
  background: color-mix(in srgb, var(--cat-fitness) 22%, var(--pub-surface));
  border-color: var(--cat-fitness);
}

.calm-btn--passkey,
.calm-btn--google {
  width: 100%;
  background: var(--pub-surface);
  border: 1px solid var(--pub-border-strong);
  color: var(--pub-ink);
}

.calm-btn--passkey:hover:not(:disabled) {
  background: color-mix(in srgb, var(--pub-accent) 28%, var(--pub-surface));
  border-color: var(--pub-ink);
}

.calm-btn--google:hover:not(:disabled) {
  background: color-mix(in srgb, var(--cat-work) 8%, var(--pub-surface));
  border-color: var(--pub-ink);
}

.calm-auth__g-icon {
  flex-shrink: 0;
}

.calm-btn:active,
.calm-auth__alt-link:active {
  transform: scale(0.98);
}

.calm-landing__toast {
  position: fixed;
  left: 50%;
  bottom: max(20px, env(safe-area-inset-bottom, 20px));
  transform: translateX(-50%);
  z-index: 60;
  margin: 0;
  padding: 12px 16px;
  border-radius: 12px;
  background: var(--pub-ink);
  color: var(--page-bg);
  font-size: 14px;
  font-weight: 600;
}

.calm-landing__stage-col {
  align-self: start;
  min-width: 0;
}

.calm-stage {
  border: 1.5px solid var(--pub-border-strong);
  border-radius: 20px;
  background: var(--pub-surface);
  overflow: hidden;
  will-change: transform;
}

.calm-stage__tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 12px 16px;
  background: color-mix(in srgb, var(--page-bg) 72%, var(--pub-surface));
  border-bottom: 1px solid var(--pub-line);
}

.calm-stage__tab {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: transparent;
  color: var(--pub-muted);
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.16s ease, color 0.16s ease, border-color 0.16s ease;
}

.calm-stage__tab:hover {
  color: var(--pub-ink);
  background: var(--pub-surface);
}

.calm-stage__tab.is-active {
  background: var(--pub-accent);
  border-color: var(--pub-ink);
  color: var(--pub-ink);
}

.calm-stage__body {
  padding: 20px 24px 24px;
  min-height: 444px;
  display: flex;
  flex-direction: column;
}

.calm-stage__body:focus-visible {
  outline: 2px solid var(--pub-ink);
  outline-offset: -2px;
}

.calm-phone__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 16px;
}

.calm-phone__badges {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.calm-phone__mark {
  display: inline-flex;
  margin: 0;
  padding: 4px 12px;
  border-radius: 8px;
  background: var(--pub-accent);
  color: var(--pub-ink);
  font-size: 12px;
  font-weight: 700;
}

.calm-phone__mark.is-celebrating {
  background: color-mix(in srgb, var(--cat-fitness) 22%, var(--pub-accent));
  color: var(--cat-fitness-ink);
}

.calm-phone__tier {
  padding: 4px 12px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--cat-work) 14%, var(--page-bg));
  border: 1px solid color-mix(in srgb, var(--cat-work) 28%, var(--pub-border));
  color: var(--cat-work-ink);
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
}

.calm-phone__pts {
  padding: 4px 8px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--reward-warm) 18%, var(--page-bg));
  border: 1px solid color-mix(in srgb, var(--reward-warm) 36%, var(--pub-border));
  color: var(--reward-warm-ink);
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
}

.calm-phone__hero {
  margin: 0 0 12px;
  font-family: var(--font-display);
  font-size: clamp(1.55rem, 2.8vw, 2.1rem);
  font-weight: 650;
  line-height: 1.04;
  letter-spacing: -0.04em;
  font-variant-numeric: tabular-nums;
  text-wrap: balance;
}

.calm-phone__meter {
  appearance: none;
  width: 100%;
  height: 8px;
  border: 0;
  border-radius: 8px;
  background: var(--pub-border);
  overflow: hidden;
  margin-bottom: 16px;
}

.calm-phone__meter::-webkit-progress-bar {
  background: var(--pub-border);
  border-radius: 8px;
}

.calm-phone__meter::-webkit-progress-value {
  background: var(--cat-fitness);
  border-radius: 8px;
}

.calm-phone__meter::-moz-progress-bar {
  background: var(--cat-fitness);
  border-radius: 8px;
}

.calm-phone__checklist {
  display: grid;
  gap: 8px;
  margin-bottom: 16px;
}

.calm-phone__item {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 48px;
  padding: 12px;
  border: 1px solid color-mix(in srgb, var(--sample-cat, var(--pub-border)) 28%, var(--pub-border));
  border-radius: 12px;
  background: var(--page-bg);
  color: var(--pub-ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.18s ease, background-color 0.18s ease, transform 0.18s cubic-bezier(0.16, 1, 0.3, 1);
}

.calm-phone__item:hover {
  border-color: var(--sample-cat, var(--pub-ink));
}

.calm-phone__item:active {
  transform: scale(0.99);
}

.calm-phone__item.is-kept {
  background: color-mix(in srgb, var(--sample-cat, var(--pub-accent)) 12%, color-mix(in srgb, var(--pub-accent) 24%, var(--pub-surface)));
  border-color: color-mix(in srgb, var(--sample-cat, var(--pub-ink)) 46%, var(--pub-ink));
}

.calm-phone__check {
  width: 24px;
  height: 24px;
  border-radius: 8px;
  border: 1.5px solid var(--pub-line);
  background: var(--pub-surface);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: background-color 0.18s ease, border-color 0.18s ease, transform 0.16s cubic-bezier(0.16, 1, 0.3, 1);
}

.calm-phone__item.is-kept .calm-phone__check {
  background: var(--pub-accent);
  border-color: var(--pub-ink);
  color: var(--pub-ink);
  transform: scale(1.04);
}

.calm-phone__item-copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  flex: 1;
}

.calm-phone__item-copy strong {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.25;
}

.calm-phone__item-meta {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--pub-muted);
  white-space: nowrap;
}

.calm-phone__item-cat {
  color: var(--sample-ink, var(--pub-muted));
  font-weight: 650;
}

.calm-phone__item-pts {
  flex-shrink: 0;
  padding: 4px 8px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--sample-cat, var(--reward-warm)) 14%, var(--pub-surface));
  color: var(--sample-ink, var(--pub-ink));
  font-size: 12px;
  font-weight: 700;
}

.calm-stage__foot {
  margin-top: auto;
  padding-top: 16px;
  border-top: 1px solid var(--pub-line);
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}

.calm-due-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--cat-fitness) 12%, var(--page-bg));
  border: 1px solid color-mix(in srgb, var(--cat-fitness) 28%, var(--pub-border));
  color: var(--cat-fitness-ink);
  font-size: 12.5px;
  font-weight: 600;
}

.calm-stage__cta {
  padding: 12px 16px;
}

.calm-stage__panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 20px;
}

.calm-stage__panel-title {
  margin: 0 0 4px;
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 650;
  letter-spacing: -0.03em;
  line-height: 1.15;
}

.calm-stage__panel-sub {
  margin: 0;
  font-size: 14px;
  color: var(--pub-muted);
  line-height: 1.45;
}

.calm-stage__tag {
  flex-shrink: 0;
  padding: 4px 12px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
}

.calm-stage__tag--family {
  background: color-mix(in srgb, var(--cat-family) 16%, var(--page-bg));
  border: 1px solid color-mix(in srgb, var(--cat-family) 32%, var(--pub-border));
  color: var(--cat-family-ink);
}

.calm-stage__tag--rest {
  background: color-mix(in srgb, var(--cat-rest) 16%, var(--page-bg));
  border: 1px solid color-mix(in srgb, var(--cat-rest) 32%, var(--pub-border));
  color: var(--cat-rest-ink);
}

.calm-stage__tag--work {
  background: color-mix(in srgb, var(--cat-work) 16%, var(--page-bg));
  border: 1px solid color-mix(in srgb, var(--cat-work) 32%, var(--pub-border));
  color: var(--cat-work-ink);
}

.calm-stage__partner-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 16px;
}

.calm-stage__partner-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px;
  border-radius: 12px;
  border: 1px solid var(--pub-border);
  background: var(--page-bg);
}

.calm-stage__partner-box--partner {
  border-color: color-mix(in srgb, var(--cat-family) 36%, var(--pub-border));
}

.calm-stage__partner-role {
  font-size: 12.5px;
  font-weight: 650;
  color: var(--pub-muted);
}

.calm-stage__partner-state {
  font-family: var(--font-display);
  font-size: 28px;
  font-weight: 650;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
  color: var(--reward-warm-ink);
}

.calm-stage__partner-state.is-kept {
  color: var(--cat-fitness-ink);
}

.calm-stage__partner-note {
  font-size: 12.5px;
  color: var(--pub-muted);
}

.calm-stage__boundary {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 12px 16px;
  border-radius: 12px;
  border: 1px solid var(--pub-line);
  background: var(--page-bg);
  font-size: 13.5px;
  line-height: 1.45;
  color: var(--pub-muted);
  margin-bottom: 16px;
}

.calm-stage__boundary svg {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--pub-ink);
}

.calm-stage__rewards-list {
  display: grid;
  gap: 12px;
  margin-bottom: 16px;
}

.calm-stage__reward-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--reward-warm) 32%, var(--pub-border));
  background: var(--page-bg);
}

.calm-stage__reward-copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.calm-stage__reward-copy strong {
  font-size: 14px;
  font-weight: 650;
  line-height: 1.3;
}

.calm-stage__reward-copy span {
  font-size: 12.5px;
  font-weight: 650;
  color: var(--reward-warm-ink);
}

.calm-stage__mini-btn {
  padding: 8px 16px;
  font-size: 13px;
}

.calm-stage__week-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 8px;
  align-items: end;
  height: 144px;
  padding: 16px;
  border-radius: 12px;
  border: 1px solid var(--pub-border);
  background: var(--page-bg);
  margin-bottom: 16px;
}

.calm-stage__week-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  height: 100%;
}

.calm-stage__week-bar {
  width: 100%;
  max-width: 28px;
  border-radius: 8px;
  background: var(--pub-border);
  height: 28%;
}

.calm-stage__week-bar.is-full {
  height: 92%;
  background: var(--cat-fitness);
}

.calm-stage__week-bar.is-solid {
  height: 68%;
  background: var(--pub-accent);
  border: 1px solid var(--pub-ink);
}

.calm-stage__week-bar.is-light {
  height: 44%;
  background: var(--cat-work);
}

.calm-stage__week-bar.is-rest {
  height: 28%;
  background: var(--cat-rest);
}

.calm-stage__week-bar.is-today {
  height: 76%;
  background: var(--pub-accent);
  border: 1.5px solid var(--pub-ink);
}

.calm-stage__week-day {
  font-size: 12px;
  font-weight: 650;
  color: var(--pub-muted);
}

.calm-stage__review-note {
  padding: 12px 16px;
  border-radius: 12px;
  border: 1px solid var(--pub-line);
  background: var(--page-bg);
  margin-bottom: 16px;
}

.calm-stage__review-note strong {
  display: block;
  font-size: 13px;
  margin-bottom: 4px;
}

.calm-stage__review-note p {
  margin: 0;
  font-size: 13.5px;
  color: var(--pub-muted);
  line-height: 1.45;
}

.calm-stage__foot-note {
  font-size: 13px;
  color: var(--pub-muted);
  font-weight: 550;
}

.calm-stage__focus-controls {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.calm-stage__focus-sound {
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 650;
  letter-spacing: -0.02em;
  color: var(--pub-ink);
}

.calm-stage__pill-btn {
  min-height: 44px;
  padding: 8px 16px;
  border-radius: 10px;
  border: 1px solid var(--pub-border-strong);
  background: var(--page-bg);
  color: var(--pub-ink);
  font: inherit;
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.16s ease, border-color 0.16s ease;
}

.calm-stage__pill-btn:hover {
  border-color: var(--pub-ink);
}

.calm-stage__pill-btn.is-selected {
  background: var(--pub-accent);
  border: 1.5px solid var(--pub-ink);
  font-weight: 700;
}

.calm-workflow {
  border-top: 1px solid var(--pub-line);
  padding: clamp(44px, 6vw, 72px) 0;
}

.calm-section-head {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
  gap: clamp(16px, 3vw, 48px);
  align-items: end;
  margin-bottom: 32px;
}

.calm-section-head h2 {
  margin: 0;
  font-size: clamp(1.75rem, 1.2rem + 1.8vw, 2.75rem);
  font-weight: 650;
  line-height: 1.05;
}

.calm-bento {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: 16px;
}

.calm-pillar {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 24px;
  border-radius: 16px;
  border: 1px solid color-mix(in srgb, var(--pillar-tone, var(--pub-border)) 28%, var(--pub-border));
  background: var(--pub-surface);
  transition: border-color 0.2s ease, transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

.calm-pillar:hover {
  border-color: var(--pillar-tone, var(--pub-ink));
  transform: translateY(-2px);
}

.calm-pillar--today {
  grid-column: span 7;
  --pillar-tone: var(--cat-fitness);
  --pillar-ink: var(--cat-fitness-ink);
}

.calm-pillar--partner {
  grid-column: span 5;
  --pillar-tone: var(--cat-family);
  --pillar-ink: var(--cat-family-ink);
}

.calm-pillar--rewards {
  grid-column: span 5;
  --pillar-tone: var(--reward-warm);
  --pillar-ink: var(--reward-warm-ink);
}

.calm-pillar--review {
  grid-column: span 7;
  --pillar-tone: var(--cat-rest);
  --pillar-ink: var(--cat-rest-ink);
}

.calm-pillar__top {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: 12px;
}

.calm-pillar__top h3 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 650;
  letter-spacing: -0.03em;
}

.calm-pillar p {
  margin: 0;
  color: var(--pub-muted);
  font-size: 15px;
  line-height: 1.5;
}

.calm-pillar__tag {
  padding: 4px 12px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--pillar-tone, var(--cat-fitness)) 16%, var(--page-bg));
  border: 1px solid color-mix(in srgb, var(--pillar-tone, var(--cat-fitness)) 30%, var(--pub-border));
  color: var(--pillar-ink, var(--cat-fitness-ink));
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
}

.calm-pillar__preview {
  margin-top: auto;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-radius: 12px;
  border: 1px solid var(--pub-line);
  background: var(--page-bg);
}

.calm-pillar__row {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13.5px;
  font-weight: 600;
}

.calm-pillar__score {
  color: var(--cat-fitness-ink);
  font-weight: 700;
}

.calm-pillar__tiers {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 8px;
}

.calm-pillar__tiers span {
  padding: 4px 8px;
  border-radius: 8px;
  border: 1px solid var(--pub-border);
  background: var(--pub-surface);
  font-size: 12px;
  font-weight: 650;
  white-space: nowrap;
}

.calm-pillar__tiers .tier-full {
  background: var(--pub-accent);
  border-color: var(--pub-ink);
}

.calm-fact__check {
  width: 20px;
  height: 20px;
  border-radius: 6px;
  background: var(--pub-accent);
  border: 1px solid var(--pub-ink);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.calm-fact__chips {
  margin-top: auto;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.calm-fact__chips span {
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid var(--pub-border);
  background: var(--page-bg);
  font-size: 12.5px;
  font-weight: 650;
  color: var(--pub-muted);
}

.calm-fact__chips span.is-on {
  background: color-mix(in srgb, var(--cat-fitness) 18%, var(--pub-surface));
  border-color: color-mix(in srgb, var(--cat-fitness) 42%, var(--pub-border));
  color: var(--cat-fitness-ink);
}

.calm-fact__chips span.is-pending {
  background: color-mix(in srgb, var(--reward-warm) 16%, var(--pub-surface));
  border-color: color-mix(in srgb, var(--reward-warm) 36%, var(--pub-border));
  color: var(--reward-warm-ink);
}

.calm-fact__dots {
  margin-top: auto;
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 8px;
  padding-top: 8px;
}

.calm-fact__dots span {
  height: 12px;
  border-radius: 8px;
  background: var(--pub-border);
}

.calm-fact__dots span.is-on {
  background: var(--cat-fitness);
}

.calm-fact__dots span.is-mid {
  background: color-mix(in srgb, var(--cat-work) 62%, var(--pub-surface));
}

.calm-arch-section {
  border-top: 1px solid var(--pub-line);
  padding: clamp(44px, 6vw, 72px) 0;
}

.calm-arch-layout {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
  gap: clamp(28px, 4vw, 56px);
  align-items: start;
}

.calm-arch-intro h2 {
  margin: 0 0 12px;
  font-size: clamp(1.75rem, 1.2rem + 1.8vw, 2.75rem);
  font-weight: 650;
  line-height: 1.05;
}

.calm-arch-intro p {
  margin: 0 0 24px;
  color: var(--pub-muted);
  font-size: 16px;
  line-height: 1.55;
}

.calm-arch-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.calm-spec-list {
  list-style: none;
  margin: 0;
  padding: 0;
  border: 1px solid var(--pub-border-strong);
  border-radius: 16px;
  background: var(--pub-surface);
  overflow: hidden;
}

.calm-spec-row {
  padding: 20px 24px;
  border-bottom: 1px solid var(--pub-line);
}

.calm-spec-row:last-child {
  border-bottom: 0;
}

.calm-spec-head {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: 12px;
  margin-bottom: 4px;
}

.calm-spec-tag {
  display: inline-flex;
  justify-content: center;
  padding: 4px 12px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--spec-tone, var(--cat-work)) 16%, var(--page-bg));
  border: 1px solid color-mix(in srgb, var(--spec-tone, var(--cat-work)) 32%, var(--pub-border));
  color: var(--spec-ink, var(--cat-work-ink));
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
}

.calm-spec-row--work {
  --spec-tone: var(--cat-work);
  --spec-ink: var(--cat-work-ink);
}

.calm-spec-row--fitness {
  --spec-tone: var(--cat-fitness);
  --spec-ink: var(--cat-fitness-ink);
}

.calm-spec-row--family {
  --spec-tone: var(--cat-family);
  --spec-ink: var(--cat-family-ink);
}

.calm-spec-row--rest {
  --spec-tone: var(--cat-rest);
  --spec-ink: var(--cat-rest-ink);
}

.calm-spec-row--nutrition {
  --spec-tone: var(--cat-nutrition);
  --spec-ink: var(--cat-nutrition-ink);
}

.calm-spec-copy h3 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 650;
  letter-spacing: -0.02em;
}

.calm-spec-copy p {
  margin: 0;
  color: var(--pub-muted);
  font-size: 14.5px;
  line-height: 1.5;
}

.calm-auth {
  padding: clamp(24px, 4vw, 44px);
  margin: 0 auto 48px;
  border: 1.5px solid var(--pub-border-strong);
  border-radius: 20px;
  background: var(--pub-surface);
  box-sizing: border-box;
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
  gap: clamp(24px, 4vw, 56px);
  align-items: start;
}

.calm-auth__intro h2 {
  margin: 0 0 12px;
  font-size: clamp(1.75rem, 1.2rem + 1.6vw, 2.35rem);
  font-weight: 650;
}

.calm-auth__sub {
  margin: 0 0 16px;
  color: var(--pub-muted);
  line-height: 1.5;
}

.calm-auth__trust {
  display: inline-flex;
  align-items: flex-start;
  gap: 8px;
  padding: 12px 16px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--cat-work) 8%, var(--page-bg));
  border: 1px solid color-mix(in srgb, var(--cat-work) 24%, var(--pub-border));
  color: var(--cat-work-ink);
  font-size: 13.5px;
  line-height: 1.45;
}

.calm-auth__trust svg {
  color: var(--cat-work-ink);
  flex-shrink: 0;
  margin-top: 2px;
}

.calm-auth form {
  display: grid;
  gap: 12px;
}

.calm-auth__submit {
  width: 100%;
  justify-content: center;
}

.calm-btn:focus-visible,
.calm-landing__nav-link:focus-visible,
.calm-stage__tab:focus-visible,
.calm-stage__pill-btn:focus-visible,
.calm-phone__item:focus-visible,
.calm-auth input:focus-visible,
.calm-auth__alt-link:focus-visible,
footer a:focus-visible,
footer button:focus-visible {
  outline: 2px solid var(--pub-success);
  outline-offset: 2px;
}

.calm-btn:disabled,
.calm-auth__alt-link:disabled {
  background: var(--surface-wash);
  border-color: var(--pub-border);
  color: var(--pub-muted);
  opacity: 0.55;
  cursor: not-allowed;
}

.calm-auth input {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--pub-ink);
  font: inherit;
}

.calm-auth__hint {
  margin: 0;
  color: var(--pub-muted);
  font-size: 13px;
}

.calm-auth__error {
  margin: 0 0 12px;
  color: var(--danger);
  font-weight: 600;
}

.calm-auth__ok {
  margin: 0 0 12px;
  color: var(--pub-success);
  font-weight: 600;
}

.calm-auth__alts {
  display: grid;
  gap: 12px;
  margin-top: 16px;
}

.calm-auth__links {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.calm-auth__alt-link,
footer a,
footer button {
  border: 0;
  background: transparent;
  color: var(--pub-ink);
  text-decoration: underline;
  text-underline-offset: 3px;
  min-height: 44px;
  min-width: 44px;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 8px 4px;
  white-space: nowrap;
}

footer {
  align-items: center;
  justify-content: flex-start;
  padding: 8px 0 calc(32px + env(safe-area-inset-bottom, 0px));
}

@media (max-width: 960px) {
  .calm-landing__hero,
  .calm-section-head,
  .calm-arch-layout,
  .calm-auth {
    grid-template-columns: minmax(0, 1fr);
    gap: 28px;
  }

  .calm-pillar--today,
  .calm-pillar--partner,
  .calm-pillar--rewards,
  .calm-pillar--review {
    grid-column: span 12;
  }
}

@media (max-width: 767px) {
  .calm-landing__hero {
    padding-top: 16px;
    padding-bottom: 32px;
  }

  .calm-landing__copy h1 {
    max-width: 12ch;
  }

  .calm-stage__body {
    min-height: 0;
    padding: 16px;
  }

  .calm-stage__partner-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }

  .calm-spec-row {
    padding: 16px;
  }

  .calm-landing__actions {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }

  .calm-landing__actions .calm-btn {
    width: 100%;
    justify-content: center;
  }
}

@media (prefers-reduced-motion: reduce) {
  .calm-landing [data-calm-reveal],
  .calm-landing [data-calm-section],
  .calm-stage,
  .calm-pillar,
  .calm-phone__item,
  .calm-phone__check,
  .calm-stage__tab,
  .calm-stage__pill-btn,
  .calm-btn,
  .calm-landing__nav-link,
  .calm-auth__alt-link {
    opacity: 1 !important;
    visibility: visible !important;
    transform: none !important;
    transition: none;
    animation: none;
  }
}
</style>
