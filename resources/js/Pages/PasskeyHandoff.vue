<script setup>
import { computed, ref } from 'vue';
import { ArrowUpRight, CheckCircle2, KeyRound, ShieldCheck } from 'lucide-vue-next';
import HabuiltLogo from '@/Components/Brand/HabuiltLogo.vue';
import { finishPasskeySignIn, startPasskeySignIn } from '@/lib/authFlow';
import {
  createPasskeyCredential,
  formatWebAuthnError,
  getPasskeyAssertion,
  isWebAuthnSupported,
} from '@/lib/webauthn';

const params = typeof window !== 'undefined'
  ? new URLSearchParams(window.location.search)
  : new URLSearchParams();

const ticket = String(params.get('ticket') || '').trim();
const mode = ticket ? 'register' : 'login';

const initialLabel = String(params.get('label') || '').trim() || 'Habuilt Android';
const passkeyLabel = ref(initialLabel);
const loading = ref(false);
const error = ref('');
const statusMessage = ref('');
const completedRedirectUrl = ref('');

let cachedRegChallenge = null;

const supported = computed(() => isWebAuthnSupported());
const titleText = computed(() => (
  mode === 'register' ? 'Save a passkey to Habuilt' : 'Sign in with a passkey'
));
const subtitleText = computed(() => (
  mode === 'register'
    ? 'Create a passkey for your Habuilt account, then Chrome will return you to the Android app.'
    : 'Verify with your saved passkey on habuilt.com, then Chrome will sign you into the Android app.'
));

const runHandoff = async () => {
  if (loading.value) return;
  error.value = '';
  statusMessage.value = '';

  if (!supported.value) {
    error.value = 'Passkeys are not supported in this browser.';
    return;
  }

  loading.value = true;
  try {
    if (mode === 'register') {
      if (!cachedRegChallenge) {
        const res = await fetch('/api/auth/passkeys/native/register/options', {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({ ticket }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.challengeToken || !data?.publicKey) {
          throw new Error(data?.error || 'That passkey setup link has expired. Start again from Habuilt Settings.');
        }
        cachedRegChallenge = { challengeToken: data.challengeToken, publicKey: data.publicKey };
        if (typeof data.defaultLabel === 'string' && data.defaultLabel.trim() && !params.get('label')) {
          passkeyLabel.value = data.defaultLabel.trim();
        }
      }

      const credential = await createPasskeyCredential(cachedRegChallenge.publicKey);
      const label = passkeyLabel.value.trim() || 'Habuilt Android';
      const verifyRes = await fetch('/api/auth/passkeys/native/register/verify', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeToken: cachedRegChallenge.challengeToken,
          credential,
          label,
        }),
      });
      const verifyData = await verifyRes.json().catch(() => null);
      if (!verifyRes.ok || !verifyData?.redirectUrl) {
        cachedRegChallenge = null;
        throw new Error(verifyData?.error || 'Could not save that passkey. Start again from Habuilt Settings.');
      }

      cachedRegChallenge = null;
      completedRedirectUrl.value = verifyData.redirectUrl;
      statusMessage.value = 'Passkey saved. Returning to Habuilt…';
      window.location.replace(verifyData.redirectUrl);
      return;
    }

    const { challengeToken, publicKey } = await startPasskeySignIn();
    const credential = await getPasskeyAssertion(publicKey);
    const { redirectUrl } = await finishPasskeySignIn({
      challengeToken,
      credential,
      native: true,
    });
    completedRedirectUrl.value = redirectUrl;
    statusMessage.value = 'Verified. Returning to Habuilt…';
    window.location.replace(redirectUrl);
  } catch (err) {
    error.value = formatWebAuthnError(err, mode === 'register'
      ? 'Could not save the passkey. Try again.'
      : 'Passkey sign-in failed. Try again, or use email or Google.');
  } finally {
    loading.value = false;
  }
};
</script>

<template>
  <div class="handoff-shell">
    <main class="handoff-card" aria-labelledby="handoff-title">
      <div class="handoff-brand">
        <HabuiltLogo with-text :show-badge="false" size="sm" />
        <span class="handoff-pill">
          <ShieldCheck :size="14" aria-hidden="true" />
          habuilt.com
        </span>
      </div>

      <h1 id="handoff-title" class="handoff-title">{{ titleText }}</h1>
      <p class="handoff-lead">{{ subtitleText }}</p>

      <div v-if="mode === 'register' && !completedRedirectUrl" class="handoff-field">
        <label for="handoff-passkey-label">Passkey name</label>
        <input
          id="handoff-passkey-label"
          v-model="passkeyLabel"
          type="text"
          maxlength="120"
          autocomplete="off"
          placeholder="e.g. Pixel Phone or Tablet"
          :disabled="loading"
        />
      </div>

      <p v-if="error" class="handoff-alert handoff-alert--error" role="alert">{{ error }}</p>
      <p v-if="statusMessage" class="handoff-alert handoff-alert--ok" role="status">
        <CheckCircle2 :size="16" aria-hidden="true" />
        <span>{{ statusMessage }}</span>
      </p>

      <div class="handoff-actions">
        <button
          v-if="!completedRedirectUrl"
          type="button"
          class="handoff-btn"
          :disabled="loading || !supported"
          @click="runHandoff"
        >
          <KeyRound :size="17" aria-hidden="true" />
          <span>{{ loading ? 'Waiting for passkey…' : mode === 'register' ? 'Create passkey' : 'Continue with passkey' }}</span>
        </button>

        <a
          v-if="completedRedirectUrl"
          class="handoff-btn"
          :href="completedRedirectUrl"
        >
          <span>Open Habuilt app</span>
          <ArrowUpRight :size="17" aria-hidden="true" />
        </a>

        <a
          class="handoff-link"
          href="habuilt://auth/callback?error=cancelled"
        >
          Back to Habuilt app
        </a>
      </div>
    </main>
  </div>
</template>

<style scoped>
.handoff-shell {
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px 16px;
  background: var(--page-bg, #f6f7f2);
  color: var(--ink, #171713);
  font-family: var(--font-sans, 'Plus Jakarta Sans', system-ui, sans-serif);
}

.handoff-card {
  width: min(440px, 100%);
  padding: 28px 24px;
  border-radius: 20px;
  border: 1px solid var(--border-subtle, #e2e3d8);
  background: var(--surface, rgb(255, 255, 255));
  box-shadow: 0 18px 42px -28px rgba(20, 20, 14, 0.28);
  display: grid;
  gap: 16px;
}

.handoff-brand {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.handoff-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 999px;
  border: 1px solid var(--border-subtle, #e2e3d8);
  background: var(--page-bg, #f6f7f2);
  font-size: 0.78rem;
  font-weight: 650;
  color: var(--muted, #5c6055);
}

.handoff-title {
  margin: 0;
  font-family: var(--font-display, 'Space Grotesk', system-ui, sans-serif);
  font-size: 1.45rem;
  font-weight: 700;
  line-height: 1.2;
}

.handoff-lead {
  margin: 0;
  font-size: 0.94rem;
  line-height: 1.5;
  color: var(--muted, #5c6055);
}

.handoff-field {
  display: grid;
  gap: 6px;
}

.handoff-field label {
  font-size: 0.85rem;
  font-weight: 650;
}

.handoff-field input {
  min-height: 44px;
  padding: 10px 14px;
  border-radius: 12px;
  border: 1px solid var(--border-strong, #cfd1c2);
  background: var(--page-bg, #f6f7f2);
  color: var(--ink, #171713);
  font: inherit;
}

.handoff-alert {
  margin: 0;
  padding: 10px 12px;
  border-radius: 12px;
  font-size: 0.88rem;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 8px;
}

.handoff-alert--error {
  background: rgba(180, 35, 24, 0.08);
  border: 1px solid rgba(180, 35, 24, 0.28);
  color: #9e2118;
}

.handoff-alert--ok {
  background: rgba(21, 115, 71, 0.09);
  border: 1px solid rgba(21, 115, 71, 0.26);
  color: #165e3d;
}

.handoff-actions {
  display: grid;
  gap: 10px;
}

.handoff-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 46px;
  padding: 12px 18px;
  border-radius: 12px;
  border: 1.5px solid var(--ink, #171713);
  background: var(--accent, #dcf86e);
  color: var(--ink, #171713);
  font: inherit;
  font-weight: 650;
  text-decoration: none;
  cursor: pointer;
}

.handoff-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.handoff-link {
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--ink, #171713);
  font-size: 0.9rem;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 3px;
}
</style>
