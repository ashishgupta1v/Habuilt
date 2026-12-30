import {
  adoptSessionResponse,
  apiUrl,
  getMemoryAccessToken,
  isNativeApp,
} from './browserSession.js';
import { getPasskeyAssertion } from './webauthn.js';

export const PASSWORD_RESET_PATH = '/auth/reset-password';
export const FORGOT_PASSWORD_HASH = '#forgot-password';

async function postAuth(path, body = {}) {
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (isNativeApp()) headers['X-Habuilt-Client'] = 'native';

  const response = await fetch(apiUrl(path), {
    method: 'POST',
    credentials: isNativeApp() ? 'omit' : 'same-origin',
    headers,
    body: JSON.stringify(body),
  });

  if (response.redirected) {
    return { response, data: null };
  }

  let data = null;
  try {
    const contentType = response.headers?.get?.('content-type') || '';
    if (!contentType || contentType.toLowerCase().includes('application/json')) {
      data = await response.json();
    }
  } catch {
    data = null;
  }

  return { response, data };
}

function makeAuthError(data, status, fallback) {
  const err = new Error(data?.error || data?.message || fallback);
  if (typeof data?.code === 'string') err.code = data.code;
  err.status = status;
  return err;
}

export async function loginWithPassword({ email, password }) {
  const { response, data } = await postAuth('/api/auth/login', { email, password });
  if (response.redirected || !response.ok) {
    throw makeAuthError(data, response.status, 'Invalid email or password.');
  }
  const user = await adoptSessionResponse(new Response(JSON.stringify(data), {
    status: response.status,
    headers: { 'content-type': 'application/json' },
  }));
  if (!user) {
    throw new Error('Could not start a secure session. Try again.');
  }
  return user;
}

export async function registerWithPassword({ email, password }) {
  const { response, data } = await postAuth('/api/auth/register', { email, password });
  if (!response.ok) {
    throw makeAuthError(data, response.status, 'Could not create the account.');
  }
  return data;
}

export async function resendVerificationEmail({ email }) {
  const { response, data } = await postAuth('/api/auth/resend-verification', { email });
  if (!response.ok) {
    throw makeAuthError(data, response.status, 'The confirmation email could not be sent just now. Wait a little, then try again.');
  }
  return data;
}

export async function requestPasswordReset({ email }) {
  const { response, data } = await postAuth('/api/auth/forgot-password', { email });
  if (!response.ok) {
    throw makeAuthError(data, response.status, 'We couldn’t request a reset link. Try again in a moment.');
  }
  return data;
}

export async function completePasswordReset({ token, password, passwordConfirmation }) {
  const { response, data } = await postAuth('/api/auth/reset-password', {
    token,
    password,
    password_confirmation: passwordConfirmation,
  });
  if (!response.ok) {
    throw makeAuthError(data, response.status, 'We couldn’t save your password. Try again in a moment.');
  }
  return data;
}

export async function startGoogleSignInFlow() {
  const { response, data } = await postAuth('/api/auth/google/start', { native: isNativeApp() });
  if (!response.ok || typeof data?.url !== 'string' || !data.url) {
    throw makeAuthError(data, response.status, 'Google authentication error.');
  }
  return {
    url: data.url,
    pollToken: typeof data?.poll_token === 'string' && data.poll_token.length >= 32 ? data.poll_token : '',
  };
}

export async function startGoogleSignIn() {
  const { url } = await startGoogleSignInFlow();
  return url;
}

export async function pollGoogleSignIn({ pollToken }) {
  if (!pollToken || typeof pollToken !== 'string') {
    return { status: 'expired', error: 'Google sign-in expired. Start it again from the app.' };
  }
  const { response, data } = await postAuth('/api/auth/google/poll', { poll_token: pollToken });
  if (response.status === 202 || data?.status === 'pending') {
    return { status: 'pending' };
  }
  if (response.ok && !response.redirected) {
    const user = await adoptSessionResponse(new Response(JSON.stringify(data), {
      status: response.status,
      headers: { 'content-type': 'application/json' },
    }));
    if (user) return { status: 'authenticated', user };
  }
  if (response.status === 410 || data?.status === 'expired') {
    return { status: 'expired', error: data?.error || 'Google sign-in expired. Start it again from the app.' };
  }
  if (response.status === 401 || data?.status === 'error') {
    return { status: 'error', error: data?.error || 'Google sign-in could not be completed. Try again.' };
  }
  return { status: 'pending' };
}

export async function exchangeOAuthCode({ code }) {
  const { response, data } = await postAuth('/api/auth/exchange', { code });
  if (response.redirected || !response.ok) {
    throw makeAuthError(data, response.status, 'Google sign-in could not be completed. Try again.');
  }
  const user = await adoptSessionResponse(new Response(JSON.stringify(data), {
    status: response.status,
    headers: { 'content-type': 'application/json' },
  }));
  if (!user) {
    throw new Error('Sign-in did not start a session.');
  }
  return user;
}

export async function startPasskeySignIn() {
  const { response, data } = await postAuth('/api/auth/passkey/login/options', {});
  if (!response.ok || !data?.challengeToken || !data?.publicKey) {
    throw makeAuthError(data, response.status, 'Passkey sign-in is temporarily unavailable.');
  }
  return data;
}

export async function finishPasskeySignIn({ challengeToken, credential, native = false }) {
  const { response, data } = await postAuth('/api/auth/passkey/login/verify', {
    challengeToken,
    credential,
    native: Boolean(native),
  });
  if (response.redirected || !response.ok) {
    throw makeAuthError(data, response.status, 'Passkey verification failed. Try again, or use email or Google.');
  }
  if (native) {
    if (typeof data?.redirectUrl !== 'string' || !data.redirectUrl) {
      throw new Error('Passkey sign-in could not return to Habuilt.');
    }
    return { redirectUrl: data.redirectUrl };
  }
  const user = await adoptSessionResponse(new Response(JSON.stringify(data), {
    status: response.status,
    headers: { 'content-type': 'application/json' },
  }));
  if (!user) {
    throw new Error('Sign-in did not start a session.');
  }
  return user;
}

export async function loginWithPasskey(options = {}) {
  const { challengeToken, publicKey } = await startPasskeySignIn();
  const credential = await getPasskeyAssertion(publicKey, options);
  return finishPasskeySignIn({ challengeToken, credential, native: false });
}

export async function updateAccountProfile(metadata) {
  const token = getMemoryAccessToken();
  if (!token) {
    return { data: null, error: { message: 'Sign in before updating the account.' } };
  }

  try {
    const res = await fetch(apiUrl('/api/auth/profile'), {
      method: 'PATCH',
      credentials: isNativeApp() ? 'omit' : 'same-origin',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ data: metadata || {} }),
    });
    const parsed = await res.json().catch(() => null);
    if (!res.ok) {
      return { data: null, error: { message: parsed?.error || 'Could not update the account.' } };
    }
    return { data: parsed, error: null };
  } catch (err) {
    return { data: null, error: { message: err?.message || 'Could not update the account.' } };
  }
}

export function authFormError(error) {
  const raw = typeof error === 'string' ? error : (typeof error?.message === 'string' ? error.message : '');
  const code = typeof error?.code === 'string' ? error.code : '';
  const msg = `${code} ${raw}`.toLowerCase();
  if (msg.includes('invalid login credentials') || msg.includes('invalid_credentials')) {
    return 'Invalid email or password. If you signed up with Google, use Google.';
  }
  if (msg.includes('email not confirmed') || msg.includes('email_not_confirmed')) {
    return 'Your email is not confirmed yet. Check your inbox, or continue with Google.';
  }
  if (msg.includes('email_address_invalid') || (msg.includes('email address') && msg.includes('invalid'))) {
    return 'That email address cannot be used. Try another.';
  }
  if (msg.includes('rate limit') || msg.includes('over_email_send_rate_limit') || msg.includes('mail_delivery_failed') || Number(error?.status) === 429) {
    return 'The confirmation email could not be sent just now. Wait a little, then try again.';
  }
  if (msg.includes('weak_password') || msg.includes('at least 6') || msg.includes('password should be')) {
    return 'Use at least 6 characters.';
  }
  if (msg.includes('already registered') || msg.includes('user already exists') || msg.includes('user_exists')) {
    return 'An account with that email already exists. Sign in, or use Google.';
  }
  const message = raw.trim();
  return message || 'Authentication error.';
}

export function describeOAuthExchangeError(error, fallback = 'Google sign-in could not be completed. Try again.') {
  const raw = typeof error === 'string' ? error : (typeof error?.message === 'string' ? error.message : '');
  const message = raw.trim();
  if (!message) return fallback;
  if (/code verifier|both auth code and code verifier/i.test(message)) {
    return 'Google sign-in could not be completed. Start it again from this page.';
  }
  if (/unexpected token|valid json|syntaxerror|<!doctype/i.test(message)) {
    return 'Authentication service temporarily unavailable. Please try again.';
  }
  return message;
}
