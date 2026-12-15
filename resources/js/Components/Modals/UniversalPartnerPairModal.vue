<script setup>
import { ref, computed, nextTick, watch } from 'vue';
import {
  X,
  Users,
  Copy,
  Check,
  Link2,
  Heart,
  Sparkles,
  ShieldCheck,
  Trash2,
  RefreshCw
} from 'lucide-vue-next';
import {
  getOrCreateInviteCode,
  pairWithInviteCode,
  getPartnerConnection,
  disconnectPartner
} from '@/lib/partnerPairing';
import { isNativeApp, NATIVE_API_ORIGIN } from '@/lib/browserSession';
import { useDialogFocus } from '@/Composables/useDialogFocus';

const props = defineProps({
  isOpen: { type: Boolean, default: false },
  focusReturnTarget: { type: Object, default: null },
  userId: { type: String, default: 'guest' },
  displayName: { type: String, default: 'Sovereign' },
  isAshish: { type: Boolean, default: false },
  isJyoti: { type: Boolean, default: false }
});

const emit = defineEmits(['close', 'paired', 'unpaired', 'toast']);
const { dialog, initialFocus, keepTabInside } = useDialogFocus(() => props.isOpen, () => props.focusReturnTarget);

const activeTab = ref('invite'); // 'invite' | 'join'
const inviteCode = ref('');
const loadingInvite = ref(false);
const showInviteLink = ref(false);
const inviteLinkInput = ref(null);
const isCopiedCode = ref(false);
const isCopiedLink = ref(false);
const isSubmitting = ref(false);
const partnerInputCode = ref('');
const partnerInputAlias = ref('');
const activeConnection = ref(null);

const pairUrl = computed(() => {
  if (typeof window === 'undefined' || !inviteCode.value) return '';
  const page = isNativeApp() ? `${NATIVE_API_ORIGIN}/` : `${window.location.origin}${window.location.pathname}`;
  return `${page}#pair=${encodeURIComponent(inviteCode.value)}`;
});

const isGuestAccount = computed(() => props.userId === 'guest');

const isPaired = computed(() => {
  return !isGuestAccount.value
    && activeConnection.value?.confirmed === true
    && activeConnection.value?.status === 'connected';
});

const partnerName = computed(() => {
  if (activeConnection.value?.alias) return activeConnection.value.alias;
  return 'Partner';
});

const loadState = async () => {
  if (loadingInvite.value) return;
  loadingInvite.value = true;
  inviteCode.value = '';
  try {
    const connection = await getPartnerConnection(props.userId);
    activeConnection.value = connection;
    inviteCode.value = !connection && !isGuestAccount.value ? await getOrCreateInviteCode(props.userId) : '';
  } catch (e) {
    console.warn('[PartnerModal] Error loading state:', e);
  } finally {
    loadingInvite.value = false;
  }
};

async function retryInvite() {
  await loadState();
  await nextTick();
  const nextControl = dialog.value?.querySelector(inviteCode.value ? '#btn-copy-link' : '#btn-retry-invite');
  (nextControl || initialFocus.value)?.focus({ preventScroll: true });
}

watch(() => props.isOpen, (open) => {
  if (open) {
    activeTab.value = 'invite';
    showInviteLink.value = false;
    loadState();
  }
}, { immediate: true });

const handleCopyCode = async () => {
  if (!inviteCode.value) return;
  try {
    await navigator.clipboard.writeText(inviteCode.value);
    isCopiedCode.value = true;
    emit('toast', 'Invite code copied to clipboard!');
    setTimeout(() => { isCopiedCode.value = false; }, 2000);
  } catch (_) {
    emit('toast', 'Code: ' + inviteCode.value);
  }
};

const handleCopyLink = async () => {
  if (!inviteCode.value) return;
  try {
    await navigator.clipboard.writeText(pairUrl.value);
    isCopiedLink.value = true;
    emit('toast', 'Instant pairing link copied to clipboard!');
    setTimeout(() => { isCopiedLink.value = false; }, 2000);
  } catch (_) {
    showInviteLink.value = true;
    await nextTick();
    inviteLinkInput.value?.focus();
    inviteLinkInput.value?.select();
  }
};

const handleConnect = async () => {
  if (isGuestAccount.value) {
    emit('toast', 'An account is required.');
    return;
  }
  if (!partnerInputCode.value.trim()) {
    emit('toast', 'Please enter a valid partner code.');
    return;
  }

  isSubmitting.value = true;
  try {
    const conn = await pairWithInviteCode(
      props.userId,
      partnerInputCode.value.trim(),
      partnerInputAlias.value.trim()
    );
    activeConnection.value = conn;
    partnerInputCode.value = '';
    emit('paired', conn);
    emit('toast', `❤️ Successfully connected with ${partnerName.value}!`);
    await nextTick();
    initialFocus.value?.focus({ preventScroll: true });
  } catch (err) {
    emit('toast', err.message || 'Failed to connect. Check code.');
  } finally {
    isSubmitting.value = false;
  }
};

const handleDisconnect = async () => {
  if (!confirm('Are you sure you want to disconnect from your partner?')) return;

  try {
    await disconnectPartner(props.userId);
  } catch (error) {
    emit('toast', error.message);
    return;
  }
  activeConnection.value = null;
  inviteCode.value = '';
  emit('unpaired');
  await loadState();
  await nextTick();
  initialFocus.value?.focus({ preventScroll: true });
  emit('toast', 'Partner disconnected.');
};
</script>

<template>
  <div v-if="isOpen" class="modal-backdrop" @click.self="emit('close')">
    <div
      ref="dialog"
      class="modal-card modal-card--partner-pair"
      role="dialog"
      aria-modal="true"
      aria-labelledby="partner-pair-title"
      @keydown.stop @keydown.tab="keepTabInside" @keydown.escape.prevent="emit('close')"
    >
      <!-- Modal Header -->
      <div class="modal-header">
        <div class="modal-header__title-wrap">
          <div class="modal-header__icon-badge modal-icon-badge--rose">
            <Heart class="icon-md text-rose-500 fill-rose-100" />
          </div>
          <div>
            <div class="modal-title-row">
              <h3 id="partner-pair-title" class="modal-header__title">Partner</h3>
              <span
                class="partner-status-pill"
                :class="isPaired ? 'partner-status-pill--connected' : 'partner-status-pill--standalone'"
              >
                {{ isGuestAccount ? 'Account required' : (isPaired ? 'Connected' : 'Not paired') }}
              </span>
            </div>
            <p class="modal-header__sub">Each of you shares only Kept or Not yet for your own local day.</p>
          </div>
        </div>
        <button
          ref="initialFocus"
          type="button"
          class="modal-close-btn modal-head-close-btn"
          @click="emit('close')"
          aria-label="Close"
        >
          <X class="icon-sm" />
        </button>
      </div>

      <!-- Active Connection Status Banner (if connected) -->
      <div v-if="isPaired" class="partner-connected-pill">
        <div class="partner-connected-info">
          <Sparkles class="icon-xs" />
          <span>Active Partner Link: <strong>{{ partnerName }}</strong></span>
        </div>
        <button
          type="button"
          class="btn-unpair"
          @click="handleDisconnect"
          title="Disconnect Partner"
        >
          <Trash2 class="icon-xs" /> Unpair
        </button>
      </div>

      <!-- Tabs Navigation -->
      <div v-if="!isPaired && !isGuestAccount" class="partner-pair-tabs">
        <button
          id="tab-invite"
          type="button"
          class="partner-pair-tab"
          :class="{ 'partner-pair-tab--active': activeTab === 'invite' }"
          :aria-pressed="activeTab === 'invite'"
          @click="activeTab = 'invite'"
        >
          <Link2 class="icon-xs" />
          <span>Invite</span>
        </button>
        <button
          id="tab-join"
          type="button"
          class="partner-pair-tab"
          :class="{ 'partner-pair-tab--active': activeTab === 'join' }"
          :aria-pressed="activeTab === 'join'"
          @click="activeTab = 'join'"
        >
          <Users class="icon-xs" />
          <span>Enter a code</span>
        </button>
      </div>

      <!-- Tab Content Area (Scrollable Body) -->
      <p v-if="isGuestAccount" class="partner-pair-join-sub" role="status">An account is required.</p>
      <div v-if="!isPaired && !isGuestAccount" class="partner-pair-body">
        <div v-if="activeTab === 'invite'" class="partner-pair-tab-content">
          <p v-if="loadingInvite" role="status">Loading your invitation…</p>
          <p v-else-if="!inviteCode" role="status">Invite unavailable. Try again when connected.</p>

          <div class="partner-pair-link-row">
            <button id="btn-copy-link" type="button" class="btn-copy-link" :disabled="!inviteCode"
              aria-label="Copy invite link" @click="handleCopyLink">
              <Copy class="icon-xs" aria-hidden="true" />
              {{ isCopiedLink ? 'Copied' : 'Copy invite link' }}
            </button>
            <button v-if="!inviteCode" id="btn-retry-invite" type="button" class="btn btn--secondary"
              :disabled="loadingInvite" @click="retryInvite">
              Try again
            </button>
          </div>

          <div v-if="showInviteLink && inviteCode">
            <label for="partner-share-link">Copy this invite link</label>
            <input id="partner-share-link" ref="inviteLinkInput" type="text" readonly :value="pairUrl" class="partner-pair-input" />
          </div>

          <div v-if="inviteCode" class="partner-pair-code-card">
            <div class="partner-pair-code-label">Invite code</div>
            <div class="partner-pair-code-pill">
              <span class="partner-code-value partner-pair-code-val">{{ inviteCode }}</span>
              <button id="btn-copy-code" type="button" class="partner-copy-btn" aria-label="Copy invite code" @click="handleCopyCode">
                <Check v-if="isCopiedCode" class="icon-xs icon-emerald" aria-hidden="true" />
                <Copy v-else class="icon-xs" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        <div v-if="activeTab === 'join'" class="partner-pair-tab-content">
          <div class="partner-pair-join-header">
            <h4 class="partner-pair-join-title">Enter an invite code</h4>
            <p class="partner-pair-join-sub">Type the code displayed on your partner's Habuilt screen to pair your accounts instantly.</p>
          </div>

          <div class="partner-pair-form">
            <div class="partner-pair-form-group">
              <label for="partner-input-code" class="partner-pair-form-label">Invite code</label>
              <input
                id="partner-input-code"
                v-model="partnerInputCode"
                type="text"
                placeholder="e.g. HAB-8942"
                autocapitalize="characters"
                autocomplete="off"
                autocorrect="off"
                spellcheck="false"
                class="partner-pair-code-input"
              />
            </div>

            <div class="partner-pair-form-group">
              <label for="partner-input-alias" class="partner-pair-form-label">Partner's Name / Alias (Optional)</label>
              <input
                id="partner-input-alias"
                v-model="partnerInputAlias"
                type="text"
                placeholder="e.g. Alex, Partner"
                class="partner-pair-text-input"
              />
            </div>

            <button
              id="btn-pair-connect"
              type="button"
              class="btn-pair-connect"
              :disabled="isSubmitting || isGuestAccount"
              @click="handleConnect"
            >
              <RefreshCw v-if="isSubmitting" class="icon-sm animate-spin" />
              <Heart v-else class="icon-sm fill-current" />
              <span>{{ isSubmitting ? 'Connecting...' : 'Connect' }}</span>
            </button>
          </div>

          <div class="partner-pair-privacy-pill">
            <div class="partner-pair-privacy-title">
              <ShieldCheck class="icon-xs" />
              <span>Peer Privacy Guarantee</span>
            </div>
            <p>You each see Kept or Not yet for today.</p>
          </div>
        </div>
      </div>

      <!-- Modal Footer -->
      <div class="modal-footer">
        <button
          type="button"
          class="btn btn-secondary modal-close-action"
          @click="emit('close')"
        >
          Done
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.text-rose-500 { color: #e11d48; }
.fill-rose-100 { fill: #ffe4e6; }
.fill-current { fill: currentColor; }
.animate-spin { animation: partner-spin 1s linear infinite; }
@keyframes partner-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
</style>
