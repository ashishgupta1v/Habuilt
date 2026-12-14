<script setup>
import { ref } from 'vue';
import HabuiltLogo from '@/Components/Brand/HabuiltLogo.vue';
import { FORGOT_PASSWORD_HASH } from '@/lib/authFlow';
import { supabase } from '@/lib/supabase';

const url = typeof window === 'undefined' ? null : new URL(window.location.href);
const fragment = new URLSearchParams(url?.hash.slice(1));
const tokenHash = fragment.get('type') === 'recovery' ? fragment.get('token_hash') : null;
const code = url?.searchParams.get('code');
const flowId = url?.searchParams.get('sb_flow_id') || undefined;
if (url?.search || url?.hash) {
  window.history.replaceState(window.history.state, '', url.pathname);
}

const requestLink = '/auth' + FORGOT_PASSWORD_HASH;
const expiredMessage = 'This reset link is invalid or has expired.';
const invalidLink = ref(!tokenHash && !code);
const password = ref('');
const confirmation = ref('');
const error = ref('');
const saving = ref(false);
const updated = ref(false);
let verified = false;

const savePassword = async () => {
  if (saving.value || invalidLink.value) return;
  error.value = '';
  if (password.value !== confirmation.value) {
    error.value = 'The passwords do not match.';
    return;
  }

  saving.value = true;
  try {
    if (!verified) {
      const { data, error: recoveryError } = tokenHash
        ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' })
        : await supabase.auth.exchangeCodeForSession(code, flowId);
      if (recoveryError?.name === 'AuthRetryableFetchError' || recoveryError?.status >= 500) {
        error.value = 'We couldn’t verify the link. Check your connection and try again.';
        return;
      }
      if (!data?.session || (!tokenHash && data.redirectType !== 'recovery')) {
        if (data?.session) await supabase.auth.signOut({ scope: 'local' });
        invalidLink.value = true;
        return;
      }
      verified = true;
    }

    const { error: updateError } = await supabase.auth.updateUser({ password: password.value });
    if (updateError) {
      if (updateError.code === 'same_password') {
        error.value = 'Choose a password different from your current one.';
      } else if (updateError.code === 'weak_password') {
        error.value = 'Choose a stronger password, then try again.';
      } else if (updateError.status === 401 || updateError.code === 'session_not_found') {
        invalidLink.value = true;
      } else {
        error.value = 'We couldn’t save your password. Try again in a moment.';
      }
      return;
    }

    updated.value = true;
    password.value = '';
    confirmation.value = '';
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  } catch {
    error.value = 'We couldn’t complete the reset. Check your connection and try again.';
  } finally {
    saving.value = false;
  }
};
</script>

<template>
  <main class="password-recovery">
    <section class="password-recovery__card" aria-labelledby="reset-title">
      <HabuiltLogo with-text :show-badge="false" size="sm" />
      <h1 id="reset-title">{{ updated ? 'Password updated' : 'Choose a new password' }}</h1>

      <template v-if="updated">
        <p role="status">Password updated. Sign in to Habuilt with your new password.</p>
        <a class="btn btn--primary-action" href="/#auth-station">Back to sign in</a>
      </template>
      <template v-else-if="invalidLink">
        <p role="alert">{{ expiredMessage }}</p>
        <a class="btn btn--primary-action" :href="requestLink">Request a new link</a>
      </template>
      <form v-else @submit.prevent="savePassword">
        <p id="password-reset-hint">Use at least 6 characters.</p>
        <label>
          New password
          <input v-model="password" type="password" autocomplete="new-password" minlength="6" required
            aria-describedby="password-reset-hint" :disabled="saving" />
        </label>
        <label>
          Confirm password
          <input v-model="confirmation" type="password" autocomplete="new-password" minlength="6" required
            :aria-describedby="error ? 'password-reset-error' : undefined" :disabled="saving" />
        </label>
        <p v-if="error" id="password-reset-error" class="password-recovery__error" role="alert">{{ error }}</p>
        <button class="btn btn--primary-action" type="submit" :disabled="saving">{{ saving ? 'Saving…' : 'Save password' }}</button>
      </form>
    </section>
  </main>
</template>

<style scoped>
.password-recovery {
  display: grid;
  align-items: center;
  justify-items: center;
  min-height: 100dvh;
  padding: 24px 16px;
  color: #24291d;
  background: #f7f8f2;
}

.password-recovery__card {
  display: grid;
  gap: 16px;
  width: min(100%, 28rem);
  padding: clamp(20px, 5vw, 36px);
  background: #fff;
  border: 1px solid #dce1d3;
  border-radius: 22px;
}

h1 { margin: 0; line-height: 1.15; font-size: clamp(1.6rem, 5vw, 2.2rem); }
p { margin: 0; }
form, label { display: grid; gap: 8px; }
form { gap: 14px; }
input { width: 100%; min-height: 44px; padding: 8px 10px; border: 1px solid #66705c; border-radius: 8px; font: inherit; }
input:focus-visible { outline: 2px solid #435a1e; outline-offset: 2px; }
.password-recovery__error { color: #8f251e; }
</style>
