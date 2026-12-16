<script setup>
import { ref, computed, defineAsyncComponent, nextTick, onMounted, onUnmounted } from 'vue';
import { bindLandingMotion } from '@/lib/calmMotion';
import {
  authFormError,
  FORGOT_PASSWORD_HASH,
  loginWithPassword,
  registerWithPassword,
  requestPasswordReset,
  resendVerificationEmail,
  startGoogleSignIn,
} from '@/lib/authFlow';
import { NATIVE_API_ORIGIN } from '@/lib/browserSession';
import { APK_DOWNLOAD_URL } from '@/config/appConfig';
import { importGuestListForSignedInUser } from '@/lib/guestImport';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { ArrowUpRight, Check, Download, ShieldCheck } from 'lucide-vue-next';
import HabuiltLogo from '@/Components/Brand/HabuiltLogo.vue';
import CookieConsentBanner from '@/Components/Legal/CookieConsentBanner.vue';
import { resolveCategoryAppearance } from '@/lib/categoryAppearance';

const AppInstallModal = defineAsyncComponent(() => import('@/Components/Modals/AppInstallModal.vue'));

const emit = defineEmits(['login-success']);

const email = ref('');
const emailInput = ref(null);
const password = ref('');
const mode = ref('login');
const loading = ref(false);
const error = ref('');
const successMessage = ref('');
const needsVerification = ref(false);
let nativeBackButtonHandle = null;

const onAuthError = (event) => {
  error.value = event?.detail || 'Google sign-in could not be completed. Try again.';
};

const isAppInstallModalOpen = ref(false);
const installInitialPlatform = ref('');
const installTrigger = ref(null);
const footerInstallTrigger = ref(null);
const heroInstallTrigger = ref(null);
const deferredInstallPrompt = ref(null);
const canInstallPwa = ref(false);
const apkDownloadUrl = APK_DOWNLOAD_URL;
const isNativeApp = typeof window !== 'undefined' && Capacitor.isNativePlatform();
const isAndroidBrowser = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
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

const handleTriggerInstallPwa = async () => {
  if (deferredInstallPrompt.value) {
    try {
      deferredInstallPrompt.value.prompt();
      const { outcome } = await deferredInstallPrompt.value.userChoice;
      if (outcome === 'accepted') {
        canInstallPwa.value = false;
        deferredInstallPrompt.value = null;
      }
    } catch {
      openInstallModal('');
    }
  } else {
    openInstallModal('');
  }
};

const landingRoot = ref(null);
let landingMotion = null;

// Interactive sample preview (in-memory only; never writes to user check-in storage)
const previewItems = ref([
  { id: 'sample-1', label: 'Morning water', category: 'nutrition', slotLabel: 'Morning', time: '07:30', points: 1, kept: true },
  { id: 'sample-2', label: 'Walk outside', category: 'fitness', slotLabel: 'Midday', time: '12:30', points: 2, kept: false },
  { id: 'sample-3', label: 'Read a few pages', category: 'rest', slotLabel: 'Evening', time: '21:30', points: 2, kept: false },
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

const togglePreviewItem = (id) => {
  previewItems.value = previewItems.value.map((item) =>
    item.id === id ? { ...item, kept: !item.kept } : item
  );
};

onMounted(() => {
  if (typeof window !== 'undefined') {
    window.addEventListener('habuilt-auth-error', onAuthError);
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', () => {
      canInstallPwa.value = false;
      deferredInstallPrompt.value = null;
    });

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
    window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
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
  mode.value = nextMode;
  password.value = '';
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

const handleGoogle = async () => {
  error.value = '';
  needsVerification.value = false;
  loading.value = true;
  try {
    const isNative = typeof window !== 'undefined' && Capacitor.isNativePlatform();
    const url = await startGoogleSignIn();
    if (isNative) {
      const { Browser } = await import('@capacitor/browser');
      await Browser.open({ url, windowName: '_self' });
    } else {
      window.location.assign(url);
    }
  } catch (e) {
    error.value = authFormError(e) || 'Google authentication error.';
  } finally {
    loading.value = false;
  }
};

const startWithHabit = () => {
  const station = typeof document !== 'undefined' ? document.getElementById('auth-station') : null;
  if (station && typeof station.scrollIntoView === 'function') {
    station.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
};
</script>

<template>
  <div class="calm-landing" ref="landingRoot">
    <header class="calm-landing__bar">
      <HabuiltLogo with-text :show-badge="false" size="sm" />
      <nav class="calm-landing__nav" aria-label="Landing">
        <a class="calm-landing__nav-link" href="#how-it-works">How it works</a>
        <a class="calm-landing__nav-link" href="#calm-preview">Preview</a>
        <a class="calm-btn calm-btn--quiet" href="#auth-station">Sign in</a>
      </nav>
    </header>

    <main>
      <section class="calm-landing__hero">
        <div class="calm-landing__copy">
          <h1 data-calm-reveal>Keep today’s habits.</h1>
          <p class="calm-landing__lead" data-calm-reveal>
            See today’s list, check habits off, and review your week.
          </p>
          <div class="calm-landing__actions" data-calm-reveal>
            <a class="calm-btn" href="#auth-station">
              <span>Sign in</span>
              <ArrowUpRight :size="17" aria-hidden="true" />
            </a>
            <a
              v-if="!isNativeApp && apkDownloadUrl && isAndroidBrowser"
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
            <a class="calm-btn calm-btn--quiet" href="#calm-preview">Try preview</a>
          </div>
        </div>
        <div id="calm-preview" class="calm-landing__phone-col">
          <aside class="calm-phone" data-calm-phone aria-label="Sample Today screen">
            <div class="calm-phone__island" aria-hidden="true"></div>
            <div class="calm-phone__screen">
              <div class="calm-phone__top">
                <p class="calm-phone__mark" :class="{ 'is-celebrating': allSampleKept }">
                  {{ allSampleKept ? 'All 3 kept' : 'Sample day' }}
                </p>
                <span class="calm-phone__pts mono-num">{{ previewEarnedPoints }}/{{ previewTotalPoints }} pts</span>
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

              <button
                class="calm-btn calm-phone__cta"
                type="button"
                @click="startWithHabit"
              >
                Start your list
              </button>
            </div>
          </aside>
        </div>
      </section>

      <section id="how-it-works" class="calm-landing__facts" data-calm-section aria-label="What Habuilt keeps">
        <article class="calm-fact calm-fact--accent calm-fact--today">
          <div class="calm-fact__head">
            <h2>Today</h2>
            <span class="calm-fact__tag">Checklist</span>
          </div>
          <p>See what’s scheduled and mark each habit as kept.</p>
          <div class="calm-fact__sample" aria-hidden="true">
            <span class="calm-fact__check is-done"><Check :size="12" stroke-width="2.8" /></span>
            <span class="calm-fact__sample-name">Morning routine</span>
            <span class="calm-fact__status">+2 pts · Kept</span>
          </div>
        </article>
        <article class="calm-fact calm-fact--partner">
          <div class="calm-fact__head">
            <h2>Partner</h2>
            <span class="calm-fact__tag calm-fact__tag--partner">Shared day</span>
          </div>
          <p>After pairing, see Kept or Not yet for your partner’s local day.</p>
          <div class="calm-fact__chips" aria-hidden="true">
            <span class="is-on">Kept</span>
            <span class="is-pending">Not yet</span>
          </div>
        </article>
        <article class="calm-fact calm-fact--review">
          <div class="calm-fact__head">
            <h2>Review</h2>
            <span class="calm-fact__tag calm-fact__tag--review">Weekly</span>
          </div>
          <p>Compare habits kept and missed. Make a private note for next week.</p>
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
      </section>

      <section id="auth-station" class="calm-auth" data-calm-section>
        <div class="calm-auth__intro">
          <h2>
            {{ mode === 'recovery' ? 'Reset your password' : mode === 'signup' ? 'Create an account' : 'Sign in' }}
          </h2>
          <p class="calm-auth__sub">
            {{ mode === 'recovery' ? 'Enter your email to receive a password reset link.' : 'Open your saved habit list on this device.' }}
          </p>
          <div class="calm-auth__trust">
            <ShieldCheck :size="16" aria-hidden="true" />
            <span>Syncs calmly across browser, installed app, and Android with offline check-ins.</span>
          </div>
        </div>

        <div class="calm-auth__panel">
          <p v-if="error" class="calm-auth__error" role="alert">{{ error }}</p>
          <p v-if="successMessage" class="calm-auth__ok" role="status">{{ successMessage }}</p>

          <form @submit.prevent="handleAuth">
            <label class="calm-auth__field">
              <span>Email</span>
              <input ref="emailInput" v-model="email" type="email" autocomplete="email" required />
            </label>
            <label v-if="mode !== 'recovery'" class="calm-auth__field">
              <span>Password</span>
              <input v-model="password" type="password" :autocomplete="mode === 'signup' ? 'new-password' : 'current-password'" :minlength="mode === 'signup' ? 6 : undefined" :aria-describedby="mode === 'signup' ? 'signup-password-hint' : undefined" required />
            </label>
            <p v-if="mode === 'signup'" id="signup-password-hint" class="calm-auth__hint">Use at least 6 characters.</p>
            <button class="calm-btn calm-auth__submit" type="submit" :disabled="loading">
              {{ loading ? 'Working…' : mode === 'recovery' ? 'Send reset link' : 'Continue' }}
            </button>
          </form>

          <div v-if="mode === 'recovery'" class="calm-auth__alts">
            <button type="button" class="calm-auth__alt-link" :disabled="loading" @click="setAuthMode('login')">Back to sign in</button>
          </div>
          <div v-else class="calm-auth__alts">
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
  --pub-phone-bezel: color-mix(in srgb, var(--text-primary) 94%, var(--surface-line));
  --pub-fact-tone: var(--cat-fitness);
  --pub-fact-ink: var(--cat-fitness-ink);
  min-height: 100vh;
  min-height: 100dvh;
  background:
    radial-gradient(640px 360px at 84% 12%, color-mix(in srgb, var(--cat-fitness) 10%, transparent), transparent 72%),
    radial-gradient(520px 320px at 14% 24%, color-mix(in srgb, var(--accent) 16%, transparent), transparent 74%),
    var(--page-bg);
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
  border: 1px solid var(--pub-line);
  border-radius: 12px;
  background: var(--pub-surface);
  color: var(--pub-ink);
  font-size: 1rem;
  transition: border-color 0.16s ease, background-color 0.16s ease;
}

.calm-auth__panel .calm-auth__field input:focus-visible {
  outline: 2px solid var(--pub-success);
  outline-offset: 2px;
  border-color: var(--pub-ink);
}

.calm-landing__bar,
.calm-landing__hero,
.calm-landing__facts,
.calm-landing__consent,
footer {
  width: min(1120px, calc(100% - (var(--calm-page-gutter, 20px) * 2)));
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
  background: color-mix(in srgb, var(--page-bg) 88%, transparent);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border-bottom: 1px solid color-mix(in srgb, var(--pub-border) 75%, transparent);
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
  border-radius: 12px;
  color: var(--pub-muted);
  font-size: 14px;
  font-weight: 500;
  text-decoration: none;
  white-space: nowrap;
  transition: color 0.18s ease, background-color 0.18s ease;
}

.calm-landing__nav-link:hover {
  color: var(--pub-ink);
  background: color-mix(in srgb, var(--pub-surface) 88%, transparent);
}

@media (min-width: 768px) {
  .calm-landing__nav-link {
    display: inline-flex;
  }
}

.calm-landing__hero {
  display: grid;
  grid-template-columns: minmax(0, 34rem) minmax(240px, 320px);
  justify-content: center;
  gap: clamp(24px, 4vw, 56px);
  align-items: center;
  padding: clamp(20px, 4vw, 44px) 0 clamp(36px, 5vw, 64px);
}

.calm-landing__copy h1,
.calm-landing__facts h2,
.calm-auth h2 {
  font-family: var(--font-display);
  letter-spacing: -0.04em;
  text-wrap: balance;
}

.calm-landing__copy h1 {
  margin: 0 0 16px;
  max-width: 12ch;
  font-size: var(--type-fluid-display, clamp(2.5rem, 1.35rem + 3.6vw, 5.15rem));
  font-weight: 650;
  line-height: 0.94;
  overflow-wrap: break-word;
}

.calm-landing__lead {
  max-width: 38rem;
  margin: 0;
  color: var(--pub-muted);
  font-size: clamp(16px, 1.55vw, 18px);
  line-height: 1.55;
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
  border-radius: 999px;
  background: var(--pub-accent);
  padding: 12px 20px;
  font-weight: 650;
  text-decoration: none;
  white-space: nowrap;
  transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), background-color 0.2s ease, border-color 0.2s ease;
}

.calm-btn:hover {
  background: color-mix(in srgb, var(--pub-accent) 78%, var(--pub-surface));
}

.calm-btn--quiet {
  background: var(--pub-surface);
  border: 1px solid var(--pub-border);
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

.calm-btn--google {
  width: 100%;
  background: var(--pub-surface);
  border: 1px solid var(--pub-border-strong);
  color: var(--pub-ink);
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
  border-radius: 14px;
  background: var(--pub-ink);
  color: var(--page-bg);
  font-size: 14px;
  font-weight: 600;
}

.calm-landing__phone-col {
  align-self: start;
}

.calm-phone {
  position: relative;
  width: min(320px, 100%);
  margin-inline: auto;
  padding: 12px;
  border-radius: 40px;
  background: var(--pub-phone-bezel);
  box-shadow: 0 28px 60px -24px color-mix(in srgb, var(--pub-ink) 32%, transparent);
  will-change: transform;
}

.calm-phone__island {
  width: 72px;
  height: 16px;
  margin: 0 auto 8px;
  border-radius: 12px;
  background: var(--pub-ink);
}

.calm-phone__screen {
  display: flex;
  flex-direction: column;
  min-height: 492px;
  padding: 16px;
  border-radius: 30px;
  background: var(--page-bg);
  color: var(--pub-ink);
}

.calm-phone__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 16px;
}

.calm-phone__mark {
  display: inline-flex;
  margin: 0;
  padding: 4px 12px;
  border-radius: 10px;
  background: var(--pub-accent);
  color: var(--pub-ink);
  font-size: 12px;
  font-weight: 700;
}

.calm-phone__mark.is-celebrating {
  background: color-mix(in srgb, var(--cat-fitness) 22%, var(--pub-accent));
  color: var(--cat-fitness-ink);
}

.calm-phone__pts {
  padding: 4px 8px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--reward-warm) 18%, var(--pub-surface));
  border: 1px solid color-mix(in srgb, var(--reward-warm) 36%, var(--pub-border));
  color: var(--reward-warm-ink);
  font-size: 12px;
  font-weight: 700;
}

.calm-phone__hero {
  margin: 0 0 12px;
  font-family: var(--font-display);
  font-size: clamp(1.55rem, 3.6vw, 2.25rem);
  font-weight: 650;
  line-height: 1.04;
  letter-spacing: -0.04em;
  font-variant-numeric: tabular-nums;
  text-wrap: balance;
  overflow-wrap: break-word;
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
  background: linear-gradient(90deg, var(--cat-fitness), var(--pub-accent));
  border-radius: 8px;
}

.calm-phone__meter::-moz-progress-bar {
  background: linear-gradient(90deg, var(--cat-fitness), var(--pub-accent));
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
  border-radius: 16px;
  background: var(--pub-surface);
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
  transform: scale(0.985);
}

.calm-phone__item.is-kept {
  background: color-mix(in srgb, var(--sample-cat, var(--pub-accent)) 12%, color-mix(in srgb, var(--pub-accent) 26%, var(--pub-surface)));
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
  border-radius: 10px;
  background: color-mix(in srgb, var(--sample-cat, var(--reward-warm)) 14%, var(--page-bg));
  color: var(--sample-ink, var(--pub-ink));
  font-size: 12px;
  font-weight: 700;
}

.calm-phone__cta {
  margin-top: auto;
  width: 100%;
  justify-content: center;
}

.calm-landing__facts {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  padding: 12px 0 64px;
}

.calm-fact {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 24px;
  border: 1px solid color-mix(in srgb, var(--pub-fact-tone) 24%, var(--pub-border));
  border-radius: 24px;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--pub-fact-tone) 8%, var(--pub-surface)) 0%,
    var(--pub-surface) 58%
  );
  transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.22s ease;
}

.calm-fact:hover {
  transform: translateY(-2px);
  border-color: var(--pub-fact-tone);
}

.calm-fact--today {
  --pub-fact-tone: var(--cat-fitness);
  --pub-fact-ink: var(--cat-fitness-ink);
}

.calm-fact--partner {
  --pub-fact-tone: var(--cat-family);
  --pub-fact-ink: var(--cat-family-ink);
}

.calm-fact--review {
  --pub-fact-tone: var(--cat-rest);
  --pub-fact-ink: var(--cat-rest-ink);
}

.calm-fact__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.calm-fact__tag {
  padding: 4px 12px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--pub-fact-tone) 16%, var(--pub-surface));
  border: 1px solid color-mix(in srgb, var(--pub-fact-tone) 30%, var(--pub-border));
  color: var(--pub-fact-ink);
  font-size: 12px;
  font-weight: 700;
}

.calm-landing__facts h2 {
  margin: 0;
  font-size: 28px;
  font-weight: 650;
}

.calm-landing__facts p {
  margin: 0;
  color: var(--pub-muted);
  line-height: 1.5;
}

.calm-fact__sample {
  margin-top: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--pub-accent) 20%, var(--pub-surface));
  border: 1px solid color-mix(in srgb, var(--cat-fitness) 28%, var(--pub-border));
  font-size: 13px;
  font-weight: 550;
}

.calm-fact__sample-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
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

.calm-fact__status {
  margin-left: auto;
  font-size: 12px;
  font-weight: 700;
  color: var(--cat-fitness-ink);
  white-space: nowrap;
}

.calm-fact__chips {
  margin-top: auto;
  display: flex;
  gap: 8px;
}

.calm-fact__chips span {
  padding: 8px 12px;
  border-radius: 12px;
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
  grid-template-columns: repeat(7, 1fr);
  gap: 8px;
  padding-top: 8px;
}

.calm-fact__dots span {
  height: 12px;
  border-radius: 6px;
  background: var(--pub-border);
}

.calm-fact__dots span.is-on {
  background: linear-gradient(180deg, var(--cat-fitness), var(--pub-accent));
}

.calm-fact__dots span.is-mid {
  background: color-mix(in srgb, var(--cat-work) 62%, var(--pub-surface));
}

.calm-auth {
  width: min(880px, calc(100% - (var(--calm-page-gutter, 16px) * 2)));
  margin: 0 auto 48px;
  padding: clamp(20px, 3vw, 32px);
  border: 1px solid color-mix(in srgb, var(--cat-work) 20%, var(--pub-border));
  border-radius: 28px;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--pub-accent) 10%, var(--pub-surface)) 0%,
    var(--pub-surface) 40%
  );
  box-sizing: border-box;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr);
  gap: clamp(20px, 4vw, 48px);
  align-items: start;
}

.calm-auth__intro h2 {
  margin: 0 0 12px;
  font-size: 36px;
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
  border-radius: 16px;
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

@media (min-width: 768px) {
  .calm-landing__phone-col {
    position: sticky;
    top: 96px;
  }
}

@media (max-width: 767px) {
  .calm-landing__hero {
    grid-template-columns: minmax(0, 1fr);
    gap: 28px;
    padding-top: 12px;
    padding-bottom: 32px;
  }

  .calm-landing__copy h1 {
    max-width: 12ch;
  }

  .calm-phone {
    width: min(300px, 100%);
  }

  .calm-phone__screen {
    min-height: 0;
  }

  .calm-landing__actions {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }

  .calm-landing__actions .calm-btn {
    width: 100%;
    justify-content: center;
  }

  .calm-landing__facts {
    grid-template-columns: 1fr;
    gap: 16px;
    padding-bottom: 40px;
  }

  .calm-auth {
    grid-template-columns: 1fr;
    gap: 20px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .calm-landing [data-calm-reveal],
  .calm-landing [data-calm-section],
  .calm-phone,
  .calm-phone__item,
  .calm-phone__check,
  .calm-fact,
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
