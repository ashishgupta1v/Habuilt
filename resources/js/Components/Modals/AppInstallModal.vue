<script setup>
import { computed, onMounted, ref, useId, watch } from 'vue';
import { Bell, Check, Copy, Download, Monitor, QrCode, Share2, Smartphone, X } from 'lucide-vue-next';
import { APK_DOWNLOAD_URL } from '@/config/appConfig';
import { useDialogFocus } from '@/Composables/useDialogFocus';

const props = defineProps({
  isOpen: { type: Boolean, default: false },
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
const activePlatform = ref('desktop');
const titleId = useId();
const browserInstallButton = ref(null);
const reminderActions = ref(null);
const { dialog, initialFocus, keepTabInside } = useDialogFocus(() => props.isOpen, () => props.focusReturnTarget);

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
  const { userAgent, maxTouchPoints } = navigator;
  if (/iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) {
    activePlatform.value = 'ios';
  } else if (/Android/.test(userAgent)) {
    activePlatform.value = 'android';
  }
});

const apkDownloadUrl = APK_DOWNLOAD_URL;
const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=8&data=${encodeURIComponent(apkDownloadUrl)}`;
const isCopied = ref(false);
const copyLink = async () => {
  try {
    await navigator.clipboard.writeText(apkDownloadUrl);
    isCopied.value = true;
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
        <button v-for="platform in platforms" :key="platform.id" type="button"
          class="app-hub-tab" :class="{ 'app-hub-tab--active': activePlatform === platform.id }"
          :aria-pressed="activePlatform === platform.id" @click="activePlatform = platform.id">
          <component :is="platform.icon" class="icon-xs" aria-hidden="true" />
          {{ platform.label }}
        </button>
      </div>

      <div class="modal-body app-hub-body">
        <div v-if="activePlatform === 'desktop'" class="windows-action-box">
          <h4 class="windows-box-title">Install on desktop</h4>
          <button v-if="canInstallPwa" ref="browserInstallButton" type="button"
            class="btn btn--primary-action btn--pwa-install" @click="emit('trigger-install-pwa')">
            <Download class="icon-sm" aria-hidden="true" />
            1-Click Install to Desktop
          </button>
          <p v-else class="windows-box-desc">In Chrome or Edge, choose Install in the address bar or browser menu.</p>
        </div>

        <template v-else-if="activePlatform === 'android'">
          <div class="apk-download-section">
            <div class="apk-download-left">
              <h4 class="apk-action-title">Install on Android</h4>
              <p class="apk-action-desc">Open Habuilt in Chrome and choose Install app or Add to Home screen from the browser menu.</p>
              <div v-if="canInstallPwa || apkDownloadUrl" class="apk-actions-row">
                <button v-if="canInstallPwa" ref="browserInstallButton" type="button"
                  class="btn btn--primary-action btn--apk-download" @click="emit('trigger-install-pwa')">
                  <Download class="icon-sm" aria-hidden="true" />
                  1-Tap PWA Install (Chrome)
                </button>
                <a v-if="apkDownloadUrl" :href="apkDownloadUrl" target="_blank" rel="noopener noreferrer" class="btn btn--secondary">
                  Download APK
                </a>
                <button v-if="apkDownloadUrl" type="button" class="btn btn--secondary btn--apk-copy" @click="copyLink">
                  <Check v-if="isCopied" class="icon-xs" aria-hidden="true" />
                  <Copy v-else class="icon-xs" aria-hidden="true" />
                  {{ isCopied ? 'Link copied' : 'Copy APK link' }}
                </button>
              </div>
            </div>
            <div v-if="apkDownloadUrl" class="apk-download-right">
              <div class="apk-qr-card">
                <img :src="qrCodeUrl" alt="Scan to download the Android APK" class="apk-qr-image" loading="lazy" />
                <span class="apk-qr-hint"><QrCode class="icon-xs" aria-hidden="true" /> Scan to download</span>
              </div>
            </div>
          </div>
          <details v-if="apkDownloadUrl" class="app-steps-card">
            <summary>APK and widget setup</summary>
            <ol>
              <li>Open the downloaded APK and follow the Android install prompt.</li>
              <li>On your home screen, touch and hold an empty space, then choose Widgets and Habuilt.</li>
            </ol>
          </details>
        </template>

        <div v-else class="app-steps-card">
          <h4 class="windows-box-title">Install on iPhone or iPad</h4>
          <ol class="install-ios-steps">
            <li>Open in Safari</li>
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
