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
  getOrCreateInviteDetails,
  cancelPendingInvite,
  regenerateInviteCode,
  pairWithInviteCode,
  getPartnerConnection,
  disconnectPartner,
  getPartnerPreferences,
  updatePartnerPreferences,
} from '@/lib/partnerPairing';
import {
  REDACTED_HIDDEN_FIELDS,
  formatInviteExpiry,
} from '@/lib/partnerRefinements';
import { isNativeApp, NATIVE_API_ORIGIN } from '@/lib/browserSession';
import { useDialogFocus } from '@/Composables/useDialogFocus';

const props = defineProps({
  isOpen: { type: Boolean, default: false },
  focusReturnTarget: { type: Object, default: null },
  userId: { type: String, default: 'guest' },
  displayName: { type: String, default: 'You' },
  isAshish: { type: Boolean, default: false },
  isJyoti: { type: Boolean, default: false }
});

const emit = defineEmits(['close', 'paired', 'unpaired', 'toast']);
const { dialog, initialFocus, keepTabInside } = useDialogFocus(() => props.isOpen, () => props.focusReturnTarget);

const activeTab = ref('invite'); // 'invite' | 'join'
const inviteCode = ref('');
const inviteExpiresAt = ref(null);
const inviteCanceled = ref(false);
const busyInviteAction = ref(false);
const loadingInvite = ref(false);
const showInviteLink = ref(false);
const inviteLinkInput = ref(null);
const isCopiedCode = ref(false);
const isCopiedLink = ref(false);
const isSubmitting = ref(false);
const partnerInputCode = ref('');
const partnerInputAlias = ref('');
const activeConnection = ref(null);
const confirmUnpairOpen = ref(false);
const partnerNudgesEnabled = ref(false);
const savingPrefs = ref(false);

const expiryLabel = computed(() => formatInviteExpiry(inviteExpiresAt.value));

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
  inviteExpiresAt.value = null;
  inviteCanceled.value = false;
  confirmUnpairOpen.value = false;
  try {
    const connection = await getPartnerConnection(props.userId);
    activeConnection.value = connection;
    if (!connection && !isGuestAccount.value) {
      const details = await getOrCreateInviteDetails(props.userId);
      inviteCode.value = details.code;
      inviteExpiresAt.value = details.expiresAt;
    }
    if (!isGuestAccount.value) {
      const prefs = await getPartnerPreferences();
      if (prefs && typeof prefs.partner_nudges_enabled === 'boolean') {
        partnerNudgesEnabled.value = prefs.partner_nudges_enabled;
      }
    }
  } catch (e) {
    console.warn('[PartnerModal] Error loading state:', e);
  } finally {
    loadingInvite.value = false;
  }
};

const handleRegenerateInvite = async () => {
  if (busyInviteAction.value || isGuestAccount.value) return;
  busyInviteAction.value = true;
  try {
    const details = await regenerateInviteCode(props.userId);
    inviteCode.value = details.code;
    inviteExpiresAt.value = details.expiresAt;
    inviteCanceled.value = false;
    showInviteLink.value = false;
    emit('toast', 'New 7-day invite code created. Previous code closed.');
  } catch (err) {
    emit('toast', err.message || 'Could not regenerate invite.');
  } finally {
    busyInviteAction.value = false;
  }
};

const handleCancelInvite = async () => {
  if (busyInviteAction.value || isGuestAccount.value) return;
  busyInviteAction.value = true;
  try {
    await cancelPendingInvite(props.userId);
    inviteCode.value = '';
    inviteExpiresAt.value = null;
    inviteCanceled.value = true;
    showInviteLink.value = false;
    emit('toast', 'Pending invite canceled.');
  } catch (err) {
    emit('toast', err.message || 'Could not cancel invite.');
  } finally {
    busyInviteAction.value = false;
  }
};

const handleToggleNudges = async () => {
  if (savingPrefs.value || isGuestAccount.value) return;
  const previous = partnerNudgesEnabled.value;
  const next = !previous;
  partnerNudgesEnabled.value = next;
  savingPrefs.value = true;
  try {
    const res = await updatePartnerPreferences(next);
    if (!res || res.error || typeof res.partner_nudges_enabled !== 'boolean') {
      partnerNudgesEnabled.value = previous;
      emit('toast', 'Could not update partner notification preference.');
      return;
    }
    partnerNudgesEnabled.value = res.partner_nudges_enabled;
    emit('toast', res.partner_nudges_enabled ? 'Gentle partner pings enabled.' : 'Gentle partner pings turned off.');
  } catch {
    partnerNudgesEnabled.value = previous;
    emit('toast', 'Could not update partner notification preference.');
  } finally {
    savingPrefs.value = false;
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
  try {
    await disconnectPartner(props.userId);
  } catch (error) {
    emit('toast', error.message);
    return;
  }
  confirmUnpairOpen.value = false;
  activeConnection.value = null;
  inviteCode.value = '';
  inviteExpiresAt.value = null;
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
      @keydown.stop @keydown.tab="keepTabInside" @keydown.escape.prevent="confirmUnpairOpen ? (confirmUnpairOpen = false) : emit('close')"
    >
      <!-- Modal Header -->
      <div class="modal-header">
        <div class="modal-header__title-wrap">
          <div class="modal-header__icon-badge partner-icon-badge">
            <Heart class="icon-md partner-heart-icon" aria-hidden="true" />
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
      <div v-if="isPaired" class="partner-connected-stack">
        <div class="partner-connected-pill">
          <div class="partner-connected-info">
            <Sparkles class="icon-xs" aria-hidden="true" />
            <span>Active Partner Link: <strong>{{ partnerName }}</strong></span>
          </div>
          <button
            v-if="!confirmUnpairOpen"
            type="button"
            class="btn-unpair partner-tap-target"
            @click="confirmUnpairOpen = true"
            title="Disconnect Partner"
          >
            <Trash2 class="icon-xs" aria-hidden="true" /> Unpair
          </button>
        </div>

        <div v-if="confirmUnpairOpen" class="partner-unpair-confirm" role="group" aria-label="Confirm unpair">
          <p>Disconnect from <strong>{{ partnerName }}</strong>? Neither of you will see each other’s daily status.</p>
          <div class="partner-unpair-confirm__actions">
            <button type="button" class="btn btn--secondary partner-tap-target" @click="confirmUnpairOpen = false">Cancel</button>
            <button type="button" class="btn partner-confirm-unpair-btn partner-tap-target" @click="handleDisconnect">Confirm unpair</button>
          </div>
        </div>

        <section class="partner-redacted-preview" aria-label="What your partner sees">
          <div class="partner-redacted-head">
            <ShieldCheck :size="16" aria-hidden="true" />
            <strong>What your partner sees</strong>
          </div>
          <div class="partner-redacted-card">
            <span class="partner-redacted-date">Today (your local day)</span>
            <span class="partner-redacted-state">Kept <span aria-hidden="true">·</span> Not yet</span>
          </div>
          <ul class="partner-hidden-list" aria-label="Always kept private">
            <li v-for="field in REDACTED_HIDDEN_FIELDS" :key="field">{{ field }} — hidden</li>
          </ul>
        </section>

        <label class="partner-prefs-row">
          <input
            type="checkbox"
            role="switch"
            :checked="partnerNudgesEnabled"
            :aria-checked="partnerNudgesEnabled"
            :disabled="savingPrefs"
            @change="handleToggleNudges"
          />
          <span>
            <strong>Allow gentle partner pings</strong>
            <small>Optional push for daily check-ins or encouragement. Off by default; quiet hours always apply.</small>
          </span>
        </label>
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
          <p v-else-if="inviteCanceled" role="status">Invite canceled. Generate a new 7-day code whenever you’re ready.</p>
          <p v-else-if="!inviteCode" role="status">Invite unavailable. Try again when connected.</p>

          <div class="partner-pair-link-row">
            <button id="btn-copy-link" type="button" class="btn-copy-link partner-tap-target" :disabled="!inviteCode"
              aria-label="Copy invite link" @click="handleCopyLink">
              <Copy class="icon-xs" aria-hidden="true" />
              {{ isCopiedLink ? 'Copied' : 'Copy invite link' }}
            </button>
            <button v-if="!inviteCode && !inviteCanceled" id="btn-retry-invite" type="button" class="btn btn--secondary partner-tap-target"
              :disabled="loadingInvite" @click="retryInvite">
              Try again
            </button>
          </div>

          <div v-if="showInviteLink && inviteCode">
            <label for="partner-share-link">Copy this invite link</label>
            <input id="partner-share-link" ref="inviteLinkInput" type="text" readonly :value="pairUrl" class="partner-pair-input" />
          </div>

          <div v-if="inviteCode" class="partner-pair-code-card">
            <div class="partner-pair-code-head">
              <span class="partner-pair-code-label">Invite code</span>
              <span v-if="expiryLabel" class="partner-expiry-pill">{{ expiryLabel }}</span>
            </div>
            <div class="partner-pair-code-pill">
              <span class="partner-code-value partner-pair-code-val">{{ inviteCode }}</span>
              <button id="btn-copy-code" type="button" class="partner-copy-btn partner-tap-target" aria-label="Copy invite code" @click="handleCopyCode">
                <Check v-if="isCopiedCode" class="icon-xs partner-copied-icon" aria-hidden="true" />
                <Copy v-else class="icon-xs" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div class="partner-invite-lifecycle">
            <button
              id="btn-regenerate-invite"
              type="button"
              class="btn btn--secondary partner-tap-target"
              :disabled="busyInviteAction || loadingInvite"
              @click="handleRegenerateInvite"
            >
              <RefreshCw :size="14" aria-hidden="true" />
              <span>{{ inviteCode ? 'Regenerate code' : 'Generate new code' }}</span>
            </button>
            <button
              v-if="inviteCode"
              id="btn-cancel-invite"
              type="button"
              class="btn partner-cancel-invite-btn partner-tap-target"
              :disabled="busyInviteAction || loadingInvite"
              @click="handleCancelInvite"
            >
              Cancel invite
            </button>
          </div>

          <section class="partner-redacted-preview" aria-label="What your partner sees">
            <div class="partner-redacted-head">
              <ShieldCheck :size="16" aria-hidden="true" />
              <strong>What your partner sees</strong>
            </div>
            <div class="partner-redacted-card">
              <span class="partner-redacted-date">Today (your local day)</span>
              <span class="partner-redacted-state">Kept <span aria-hidden="true">·</span> Not yet</span>
            </div>
            <ul class="partner-hidden-list" aria-label="Always kept private">
              <li v-for="field in REDACTED_HIDDEN_FIELDS" :key="field">{{ field }} — hidden</li>
            </ul>
          </section>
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
.partner-icon-badge {
  background: color-mix(in srgb, var(--cat-family) 16%, var(--surface-card));
  color: var(--cat-family-ink);
}
.partner-heart-icon,
.fill-current {
  color: var(--cat-family-ink);
  fill: currentColor;
}
.partner-copied-icon {
  color: var(--tier-full-ink);
}
.partner-tap-target {
  min-height: 44px;
  min-width: 44px;
}
.partner-connected-stack {
  display: grid;
  gap: 0.75rem;
  padding: 0 1.25rem 0.75rem;
}
.partner-unpair-confirm {
  display: grid;
  gap: 0.6rem;
  padding: 0.75rem 0.9rem;
  border: 1px solid color-mix(in srgb, var(--danger) 40%, var(--surface-line));
  border-radius: 12px;
  background: var(--surface-card);
  color: var(--text-primary);
  font-size: 0.85rem;
}
.partner-unpair-confirm p {
  margin: 0;
}
.partner-unpair-confirm__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.partner-confirm-unpair-btn {
  border: 1px solid color-mix(in srgb, var(--danger) 55%, var(--surface-line));
  background: color-mix(in srgb, var(--danger) 12%, var(--surface-card));
  color: var(--danger);
  font-weight: 700;
}
.partner-pair-code-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.partner-expiry-pill {
  padding: 0.15rem 0.5rem;
  border-radius: 999px;
  border: 1px solid var(--surface-line);
  background: var(--page-bg);
  color: var(--text-secondary);
  font-size: 0.74rem;
  font-weight: 650;
}
.partner-invite-lifecycle {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.partner-cancel-invite-btn {
  border: 1px solid var(--surface-line);
  background: var(--surface-card);
  color: var(--text-secondary);
  font-weight: 600;
}
.partner-redacted-preview {
  display: grid;
  gap: 0.55rem;
  padding: 0.8rem 0.9rem;
  border: 1px solid color-mix(in srgb, var(--cat-family) 24%, var(--surface-line));
  border-radius: 14px;
  background: color-mix(in srgb, var(--cat-family) 5%, var(--surface-card));
}
.partner-redacted-head {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--text-primary);
  font-size: 0.84rem;
}
.partner-redacted-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.4rem;
  padding: 0.55rem 0.7rem;
  border: 1px solid var(--surface-line);
  border-radius: 10px;
  background: var(--surface-card);
  font-size: 0.82rem;
}
.partner-redacted-date {
  color: var(--text-secondary);
}
.partner-redacted-state {
  font-weight: 700;
  color: var(--text-primary);
}
.partner-hidden-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 0.75rem;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 0.76rem;
  color: var(--text-secondary);
}
.partner-prefs-row {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  min-height: 44px;
  padding: 0.65rem 0.8rem;
  border: 1px solid var(--surface-line);
  border-radius: 12px;
  background: var(--surface-card);
  font-size: 0.84rem;
  cursor: pointer;
}
.partner-prefs-row span {
  display: grid;
  gap: 0.15rem;
}
.partner-prefs-row small {
  color: var(--text-secondary);
  font-size: 0.76rem;
}
.animate-spin { animation: partner-spin 1s linear infinite; }
@keyframes partner-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
@media (prefers-reduced-motion: reduce) {
  .animate-spin { animation: none; }
}
</style>
