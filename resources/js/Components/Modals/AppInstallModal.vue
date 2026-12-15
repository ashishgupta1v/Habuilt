<script setup>
import { computed, onMounted, ref, useId, watch } from 'vue';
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
});
const emit = defineEmits(['close', 'toast', 'trigger-install-pwa', 'toggle-notifications', 'test-notification']);

const platforms = [
  { id: 'desktop', label: 'Windows / Mac Desktop', icon: Monitor },
  { id: 'android', label: 'Android (App / PWA)', icon: Smartphone },
  { id: 'ios', label: 'iPhone / iPad (iOS)', icon: Share2 },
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

const ensureQrCode = async () => {
  if (qrCodeDataUrl.value || !apkDownloadUrl) return;
  try {
    const { default: QRCode } = await import('qrcode');
    qrCodeDataUrl.value = await QRCode.toDataURL(apkDownloadUrl, {
      width: 240,
      margin: 1,
      color: { dark: '#0C110D', light: '#FFFFFF' },
    });
  } catch {
    qrCodeDataUrl.value = '';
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

watch(() => props.isOpen, (open) => {
  if (!open) return;
  activePlatform.value = props.initialPlatform || detectDefaultPlatform();
  if (activePlatform.value === 'android') {
    void ensureQrCode();
  }
});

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

onMounted(() => {
  if (props.isOpen && activePlatform.value === 'android') {
    void ensureQrCode();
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
        <h3 :id="titleId" class="modal-title">Install Habuilt</h3>
        <button ref="initialFocus" type="button" class="modal-close-btn" aria-label="Close modal" @click="emit('close')">
          <X class="icon-sm" aria-hidden="true" />
        </button>
      </div>

      <div class="app-hub-tabs" role="group" aria-label="Choose a device">
        <button
          v-for="platform in platforms"
          :key="platform.id"
          type="button"
          class="app-hub-tab"
          :class="{ 'app-hub-tab--active': activePlatform === platform.id }"
          :aria-pressed="activePlatform === platform.id"
          @click="activePlatform = platform.id"
        >
          <component :is="platform.icon" class="icon-xs" aria-hidden="true" />
          {{ platform.label }}
        </button>
      </div>

      <div class="modal-body app-hub-body">
        <div v-if="activePlatform === 'desktop'" class="windows-action-box">
          <h4 class="windows-box-title">Install on desktop</h4>
          <button
            v-if="canInstallPwa"
            ref="browserInstallButton"
            type="button"
            class="btn btn--primary-action btn--pwa-install"
            @click="emit('trigger-install-pwa')"
          >
            <Download class="icon-sm" aria-hidden="true" />
            1-Click Install to Desktop
          </button>
          <p v-else class="windows-box-desc">In Chrome or Edge, choose Install in the address bar or browser menu.</p>
        </div>

        <template v-else-if="activePlatform === 'android'">
          <div class="apk-download-section">
            <div class="apk-download-left">
              <h4 class="apk-action-title">Android app (APK)</h4>
              <p class="apk-action-desc">
                Download the signed Android app for offline check-ins, reminders, and the Due Now home screen widget—or install from Chrome.
              </p>
              <div v-if="apkDownloadUrl || canInstallPwa" class="apk-actions-row">
                <a
                  v-if="apkDownloadUrl"
                  :href="apkDownloadUrl"
                  download="Habuilt.apk"
                  class="btn btn--primary-action btn--apk-download"
                >
                  <Download class="icon-sm" aria-hidden="true" />
                  Download APK
                </a>
                <button
                  v-if="apkDownloadUrl"
                  type="button"
                  class="btn btn--secondary btn--apk-copy"
                  @click="copyLink"
                >
                  <Check v-if="isCopied" class="icon-xs" aria-hidden="true" />
                  <Copy v-else class="icon-xs" aria-hidden="true" />
                  {{ isCopied ? 'Link copied' : 'Copy APK link' }}
                </button>
                <button
                  v-if="canInstallPwa"
                  ref="browserInstallButton"
                  type="button"
                  class="btn btn--secondary"
                  @click="emit('trigger-install-pwa')"
                >
                  Install web app
                </button>
              </div>
            </div>
            <div v-if="apkDownloadUrl && qrCodeDataUrl" class="apk-download-right">
              <div class="apk-qr-card">
                <div class="apk-qr-image-wrap">
                  <img :src="qrCodeDataUrl" alt="Scan to download the Habuilt Android APK" class="apk-qr-image" />
                </div>
                <span class="apk-qr-hint"><QrCode class="icon-xs" aria-hidden="true" /> Scan on Android</span>
              </div>
            </div>
          </div>

          <details v-if="apkDownloadUrl" class="app-steps-card">
            <summary>APK and widget setup</summary>
            <ol>
              <li>Download <strong>Habuilt.apk</strong> and open it from your notifications or Files app.</li>
              <li>If Android prompts, allow app installs from your browser once and tap <strong>Install</strong>.</li>
              <li>For the home screen widget, touch and hold your home screen, choose <strong>Widgets</strong>, and pick <strong>Habuilt</strong>.</li>
            </ol>
          </details>
        </template>

        <div v-else class="app-steps-card">
          <h4 class="windows-box-title">Install on iPhone or iPad</h4>
          <ol class="install-ios-steps">
            <li>Open in Safari.</li>
            <li>Tap Share, then Add to Home Screen.</li>
            <li>Tap Add and open Habuilt from your Home Screen.</li>
          </ol>
        </div>

        <section class="windows-notif-card" aria-label="Reminders">
          <h4 class="windows-notif-title"><Bell class="icon-xs" aria-hidden="true" /> Reminders</h4>
          <p class="windows-notif-desc" role="status">{{ reminderStatus }}</p>
          <p v-if="notificationsSupported !== false" class="windows-notif-desc">
            Background delivery depends on your browser and device settings. Keep Habuilt open for the most reliable browser reminders.
          </p>
          <div v-if="canChangeReminders" ref="reminderActions" class="install-reminders__actions">
            <button type="button" class="btn btn--secondary btn--sm" @click="emit('toggle-notifications')">
              {{ remindersOn ? 'Pause reminders' : 'Enable reminders' }}
            </button>
            <button v-if="remindersOn" type="button" class="btn btn--secondary btn--sm" @click="emit('test-notification')">
              Send test reminder
            </button>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.windows-action-box { grid-template-columns: minmax(0, 1fr); justify-items: start; }
.windows-notif-title, .install-ios-steps { margin: 0; }
.install-ios-steps { padding-inline-start: 1.25rem; }
.install-reminders__actions { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
