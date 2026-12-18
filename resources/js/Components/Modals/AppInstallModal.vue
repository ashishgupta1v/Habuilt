<script setup>
import { computed, ref, useId, watch } from 'vue';
import { Bell, Check, Copy, Download, Monitor, QrCode, Share2, Smartphone, X } from 'lucide-vue-next';
import { APK_DOWNLOAD_URL } from '@/config/appConfig';
import { useDialogFocus } from '@/Composables/useDialogFocus';

const props = defineProps({
  isOpen: { type: Boolean, default: false },
  initialPlatform: { type: String, default: '' },
  focusReturnTarget: { type: Object, default: null },
  notificationsSupported: { type: Boolean, default: null },
  notificationsEnabled: { type: Boolean, default: false },
  permissionState: { type: String, default: 'prompt' },
  canInstallPwa: { type: Boolean, default: false },
  backgroundPushEnabled: Boolean,
});
const emit = defineEmits(['close', 'toast', 'trigger-install-pwa', 'toggle-notifications', 'test-notification']);

const platforms = [
  { id: 'desktop', label: 'Windows / Mac Desktop', icon: Monitor, tone: 'ops' },
  { id: 'android', label: 'Android (App / PWA)', icon: Smartphone, tone: 'fitness' },
  { id: 'ios', label: 'iPhone / iPad (iOS)', icon: Share2, tone: 'family' },
];

const detectDefaultPlatform = () => {
  if (typeof navigator === 'undefined') return 'desktop';
  const { userAgent, maxTouchPoints } = navigator;
  if (/iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) {
    return 'ios';
  }
  if (/Android/.test(userAgent)) {
    return 'android';
  }
  return 'desktop';
};

const activePlatform = ref(props.initialPlatform || detectDefaultPlatform());
const titleId = useId();
const browserInstallButton = ref(null);
const reminderActions = ref(null);
const { dialog, initialFocus, keepTabInside } = useDialogFocus(() => props.isOpen, () => props.focusReturnTarget);

const apkDownloadUrl = APK_DOWNLOAD_URL;
const qrCodeDataUrl = ref('');
const isCopied = ref(false);
let qrCodeLoading = false;

const ensureQrCode = async () => {
  if (qrCodeDataUrl.value || qrCodeLoading || !apkDownloadUrl) return;
  qrCodeLoading = true;
  try {
    const { default: QRCode } = await import('qrcode');
    qrCodeDataUrl.value = await QRCode.toDataURL(apkDownloadUrl, {
      width: 240,
      margin: 1,
      color: { dark: '#0C110D', light: '#F7F8F2' },
    });
  } catch {
    qrCodeDataUrl.value = '';
  } finally {
    qrCodeLoading = false;
  }
};

const canChangeReminders = computed(() => props.notificationsSupported === true && props.permissionState !== 'denied');
const remindersOn = computed(() => props.notificationsEnabled && props.permissionState === 'granted');
const reminderStatus = computed(() => {
  if (props.notificationsSupported === null) return 'Open Account → Settings in Habuilt to set up reminders.';
  if (!props.notificationsSupported) return 'Reminders aren’t available in this browser.';
  if (props.permissionState === 'denied') return 'Allow notifications in your device or browser settings, then return to Habuilt.';
  if (remindersOn.value) return 'Reminders are on for this device.';
  if (props.permissionState === 'granted') return 'Reminders are off for this device.';
  return 'Enable reminders and allow notifications when your device asks.';
});

watch(() => [props.isOpen, props.initialPlatform], ([open]) => {
  if (!open) return;
  activePlatform.value = props.initialPlatform || detectDefaultPlatform();
  if (activePlatform.value === 'android') {
    void ensureQrCode();
  }
}, { immediate: true });

watch(activePlatform, (platform) => {
  if (props.isOpen && platform === 'android') {
    void ensureQrCode();
  }
});

watch(() => props.canInstallPwa, (available) => {
  if (!available && browserInstallButton.value === document.activeElement) {
    initialFocus.value?.focus({ preventScroll: true });
  }
});

watch(canChangeReminders, (available) => {
  if (!available && reminderActions.value?.contains(document.activeElement)) {
    initialFocus.value?.focus({ preventScroll: true });
  }
});

const copyLink = async () => {
  try {
    await navigator.clipboard.writeText(apkDownloadUrl);
    isCopied.value = true;
    emit('toast', 'Download link copied.');
    setTimeout(() => { isCopied.value = false; }, 2500);
  } catch {
    emit('toast', 'Couldn’t copy the download link.');
  }
};
</script>

<template>
  <div v-if="isOpen" class="modal-overlay" @click.self="emit('close')">
    <div
      ref="dialog"
      class="modal-card modal-card--app-hub"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="titleId"
      @keydown.stop
      @keydown.tab="keepTabInside"
      @keydown.escape.prevent="emit('close')"
    >
      <div class="modal-head">
        <div class="app-hub-head-brand">
          <span class="app-hub-head-badge" :class="`app-hub-tone--${activePlatform === 'android' ? 'fitness' : activePlatform === 'ios' ? 'family' : 'ops'}`" aria-hidden="true">
            <component :is="platforms.find((p) => p.id === activePlatform)?.icon || Monitor" class="icon-xs" />
          </span>
          <h3 :id="titleId" class="modal-title">Install Habuilt</h3>
        </div>
        <button ref="initialFocus" type="button" class="modal-close-btn app-hub-close" aria-label="Close modal" @click="emit('close')">
          <X class="icon-sm" aria-hidden="true" />
        </button>
      </div>

      <div class="app-hub-tabs" role="group" aria-label="Choose a device">
        <button
          v-for="platform in platforms"
          :key="platform.id"
          type="button"
          class="app-hub-tab"
          :class="[
            `app-hub-tone--${platform.tone}`,
            { 'app-hub-tab--active': activePlatform === platform.id },
          ]"
          :aria-pressed="activePlatform === platform.id"
          @click="activePlatform = platform.id"
        >
          <span class="app-hub-tab__icon" aria-hidden="true">
            <component :is="platform.icon" class="icon-xs" />
          </span>
          <span class="app-hub-tab__label">{{ platform.label }}</span>
        </button>
      </div>

      <div class="modal-body app-hub-body">
        <div v-if="activePlatform === 'desktop'" class="windows-action-box app-hub-box--ops">
          <h4 class="windows-box-title">Install on desktop</h4>
          <button
            v-if="canInstallPwa"
            ref="browserInstallButton"
            type="button"
            class="btn btn--primary-action btn--pwa-install app-hub-btn"
            @click="emit('trigger-install-pwa')"
          >
            <Download class="icon-sm" aria-hidden="true" />
            <span>Install Habuilt</span>
          </button>
          <p v-else class="windows-box-desc">In Chrome or Edge, choose Install in the address bar or browser menu.</p>
        </div>

        <template v-else-if="activePlatform === 'android'">
          <div class="apk-download-section app-hub-box--fitness">
            <div class="apk-download-left">
              <div class="apk-heading-row">
                <h4 class="apk-action-title">Android app (APK)</h4>
                <div class="apk-heading-pills">
                  <span class="app-hub-pill">Signed APK</span>
                </div>
              </div>
              <p class="apk-action-desc">
                The Android app includes home-screen widgets and device reminders. You can also install Habuilt as a web app from Chrome.
              </p>
              <div v-if="apkDownloadUrl || canInstallPwa" class="apk-actions-row">
                <a
                  v-if="apkDownloadUrl"
                  :href="apkDownloadUrl"
                  download="Habuilt.apk"
                  class="btn btn--primary-action btn--apk-download app-hub-btn"
                >
                  <Download class="icon-sm" aria-hidden="true" />
                  <span>Download APK</span>
                </a>
                <button
                  v-if="apkDownloadUrl"
                  type="button"
                  class="btn btn--secondary btn--apk-copy app-hub-btn"
                  @click="copyLink"
                >
                  <Check v-if="isCopied" class="icon-xs" aria-hidden="true" />
                  <Copy v-else class="icon-xs" aria-hidden="true" />
                  <span>{{ isCopied ? 'Link copied' : 'Copy APK link' }}</span>
                </button>
                <button
                  v-if="canInstallPwa"
                  ref="browserInstallButton"
                  type="button"
                  class="btn btn--secondary app-hub-btn"
                  @click="emit('trigger-install-pwa')"
                >
                  <span>Install web app</span>
                </button>
              </div>
            </div>
            <div v-if="apkDownloadUrl && qrCodeDataUrl" class="apk-download-right">
              <div class="apk-qr-box">
                <div class="apk-qr-image-wrap">
                  <img :src="qrCodeDataUrl" alt="Scan to download the Habuilt Android APK" class="apk-qr-image" />
                </div>
                <span class="apk-qr-hint"><QrCode class="icon-xs" aria-hidden="true" /> Scan on Android</span>
              </div>
            </div>
          </div>

          <details v-if="apkDownloadUrl" class="app-steps-panel">
            <summary>APK and widget setup</summary>
            <ol>
              <li>Download <strong>Habuilt.apk</strong> and open it from your notifications or Files app.</li>
              <li>If Android prompts, allow app installs from your browser once and tap <strong>Install</strong>.</li>
              <li>For the home screen widget, touch and hold your home screen, choose <strong>Widgets</strong>, and pick <strong>Habuilt</strong>.</li>
            </ol>
          </details>
        </template>

        <div v-else class="app-steps-panel app-hub-box--family">
          <h4 class="windows-box-title">Install on iPhone or iPad</h4>
          <ol class="install-ios-steps">
            <li>Open in Safari.</li>
            <li>Tap Share, then Add to Home Screen.</li>
            <li>Tap Add and open Habuilt from your Home Screen.</li>
          </ol>
          <p class="windows-box-desc">For reminders, open the installed app and enable them in Settings.</p>
        </div>

        <section class="windows-notif-panel" aria-label="Reminders">
          <div class="apk-heading-row">
            <h4 class="windows-notif-title">
              <span class="windows-notif-icon" aria-hidden="true"><Bell class="icon-xs" /></span>
              <span>Reminders</span>
            </h4>
            <span class="app-hub-status" :class="{ 'is-on': remindersOn }">
              {{ notificationsSupported === null ? 'Device setup' : !notificationsSupported ? 'Unavailable' : remindersOn ? 'On' : 'Paused' }}
            </span>
          </div>
          <p class="windows-notif-desc" role="status">{{ reminderStatus }}</p>
          <p v-if="notificationsSupported !== false" class="windows-notif-desc">
            {{ backgroundPushEnabled ? 'Background Web Push is enabled on this browser.' : 'Supported browsers can enable optional background Web Push in Account Settings. Local browser reminders work best while Habuilt is open.' }}
          </p>
          <div v-if="canChangeReminders" ref="reminderActions" class="install-reminders__actions">
            <button type="button" class="btn btn--secondary btn--sm app-hub-btn" @click="emit('toggle-notifications')">
              {{ remindersOn ? 'Pause reminders' : 'Enable reminders' }}
            </button>
            <button v-if="remindersOn" type="button" class="btn btn--secondary btn--sm app-hub-btn" @click="emit('test-notification')">
              Send test reminder
            </button>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-card--app-hub {
  --hub-tone: var(--cat-ops);
  --hub-ink: var(--cat-ops-ink);
  --hub-surface: color-mix(in srgb, var(--surface-card) 94%, var(--page-bg));
  background: var(--hub-surface);
}

.app-hub-tone--ops {
  --hub-tone: var(--cat-ops);
  --hub-ink: var(--cat-ops-ink);
}

.app-hub-tone--fitness {
  --hub-tone: var(--cat-fitness);
  --hub-ink: var(--cat-fitness-ink);
}

.app-hub-tone--family {
  --hub-tone: var(--cat-family);
  --hub-ink: var(--cat-family-ink);
}

.app-hub-head-brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.app-hub-head-badge,
.app-hub-tab__icon,
.windows-notif-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--hub-tone) 16%, var(--hub-surface));
  color: var(--hub-ink);
  flex-shrink: 0;
}

.windows-notif-icon {
  background: color-mix(in srgb, var(--phase-morning) 18%, var(--hub-surface));
  color: var(--phase-morning-ink);
}

.app-hub-tab {
  gap: 8px;
  white-space: nowrap;
  transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease, transform 0.12s var(--spring-smooth);
}

.app-hub-tab:hover:not(.app-hub-tab--active) {
  background: color-mix(in srgb, var(--hub-tone) 8%, var(--hub-surface));
  color: var(--text-primary);
}

.app-hub-tab--active {
  background: color-mix(in srgb, var(--hub-tone) 14%, var(--hub-surface));
  border-color: color-mix(in srgb, var(--hub-tone) 38%, var(--surface-border));
  color: var(--text-primary);
}

.app-hub-box--ops {
  background: color-mix(in srgb, var(--cat-ops) 8%, var(--page-bg));
  border-color: color-mix(in srgb, var(--cat-ops) 26%, var(--surface-border));
}

.app-hub-box--fitness {
  background: color-mix(in srgb, var(--cat-fitness) 8%, var(--page-bg));
  border-color: color-mix(in srgb, var(--cat-fitness) 26%, var(--surface-border));
}

.app-hub-box--family {
  background: color-mix(in srgb, var(--cat-family) 8%, var(--page-bg));
  border-color: color-mix(in srgb, var(--cat-family) 26%, var(--surface-border));
}

.apk-heading-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.apk-heading-pills {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.app-hub-pill {
  padding: 4px 8px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--cat-fitness) 16%, var(--hub-surface));
  border: 1px solid color-mix(in srgb, var(--cat-fitness) 30%, var(--surface-border));
  color: var(--cat-fitness-ink);
  font-size: 0.72rem;
  font-weight: 700;
}

.app-hub-status {
  padding: 4px 8px;
  border-radius: 8px;
  background: var(--page-bg);
  border: 1px solid var(--surface-border);
  color: var(--text-secondary);
  font-size: 0.72rem;
  font-weight: 700;
}

.app-hub-status.is-on {
  background: color-mix(in srgb, var(--cat-fitness) 16%, var(--hub-surface));
  border-color: color-mix(in srgb, var(--cat-fitness) 34%, var(--surface-border));
  color: var(--cat-fitness-ink);
}

.app-hub-btn {
  white-space: nowrap;
  transition: transform 0.14s var(--spring-smooth), background-color 0.16s ease, border-color 0.16s ease;
}

.windows-action-box { grid-template-columns: minmax(0, 1fr); justify-items: start; }
.windows-notif-title, .install-ios-steps { margin: 0; }
.install-ios-steps { padding-inline-start: 1.25rem; }
.install-reminders__actions { display: flex; flex-wrap: wrap; gap: 8px; }

.modal-card--app-hub :is(button, a, summary):focus-visible {
  outline: 2px solid var(--semantic-success);
  outline-offset: 2px;
}

.modal-card--app-hub :is(button, a):active:not(:disabled) {
  transform: scale(0.98);
}

.modal-card--app-hub button:disabled {
  background: var(--surface-wash);
  border-color: var(--surface-border);
  color: var(--text-secondary);
  opacity: 0.55;
  cursor: not-allowed;
}

@media (prefers-reduced-motion: reduce) {
  .app-hub-tab,
  .app-hub-btn,
  .app-hub-close {
    transition: none;
    transform: none;
  }
}
</style>
