import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  authFormError,
  describeOAuthExchangeError,
  exchangeOAuthCode,
  pollGoogleSignIn,
  startGoogleSignIn,
  startGoogleSignInFlow,
} from '../../resources/js/lib/authFlow.js';
import {
  readSessionResponse,
  clearMemorySession,
  configureNativeSessionForTests,
  NATIVE_API_ORIGIN,
} from '../../resources/js/lib/browserSession.js';

test('auth flows use Laravel endpoints and zero Supabase client imports', () => {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  assert.equal(pkg.dependencies['@supabase/supabase-js'], undefined);

  const authVue = fs.readFileSync('resources/js/Pages/Auth.vue', 'utf8');
  assert.match(authVue, /handleGoogle/);
  assert.match(authVue, /loginWithPassword/);
  assert.match(authVue, /requestPasswordReset/);
  assert.doesNotMatch(authVue, /@supabase\/supabase-js/);
  assert.doesNotMatch(authVue, /Continue as guest/);
  assert.doesNotMatch(authVue, /handleApple/);

  const mainVue = fs.readFileSync('resources/js/Pages/Main.vue', 'utf8');
  assert.match(mainVue, /exchangeOAuthCode/);
  assert.doesNotMatch(mainVue, /supabase/);

  const resetVue = fs.readFileSync('resources/js/Pages/PasswordReset.vue', 'utf8');
  assert.match(resetVue, /completePasswordReset/);
  assert.doesNotMatch(resetVue, /supabase/);
});

test('Google OAuth start and code exchange use Laravel API endpoints for web and native', async () => {
  const calls = [];
  const originalFetch = global.fetch;
  const store = {
    value: '',
    async get() { return this.value; },
    async set(next) { this.value = String(next); },
    async remove() { this.value = ''; },
  };
  configureNativeSessionForTests({ native: true, store });

  global.fetch = async (url, init) => {
    calls.push([url, init]);
    if (url.endsWith('/api/auth/google/start')) {
      return new Response(JSON.stringify({ url: 'https://accounts.google.com/o/oauth2/v2/auth?state=s1' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({
      access_token: 'jwt-access',
      refresh_token: 'native-refresh',
      expires_in: 3600,
      user: { id: 'usr_google', email: 'g@example.com', user_metadata: {} },
    }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  try {
    const redirectUrl = await startGoogleSignIn();
    assert.match(redirectUrl, /^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth/);
    assert.equal(calls[0][0], `${NATIVE_API_ORIGIN}/api/auth/google/start`);
    assert.equal(JSON.parse(calls[0][1].body).native, true);

    const user = await exchangeOAuthCode({ code: 'one-time-exchange-code' });
    assert.equal(user.id, 'usr_google');
    assert.equal(store.value, 'native-refresh');
    assert.equal(calls[1][0], `${NATIVE_API_ORIGIN}/api/auth/exchange`);
  } finally {
    global.fetch = originalFetch;
    configureNativeSessionForTests(null);
    clearMemorySession();
  }
});

test('sign-up and sign-in errors use a sentence instead of the provider code', () => {
  assert.equal(
    authFormError({ message: 'Invalid login credentials', code: 'invalid_credentials' }),
    'Invalid email or password. If you signed up with Google, use Google.',
  );
  assert.equal(
    authFormError({ message: 'Email address "a@example.com" is invalid', code: 'email_address_invalid' }),
    'That email address cannot be used. Try another.',
  );
  assert.equal(
    authFormError({ message: 'email rate limit exceeded', code: 'over_email_send_rate_limit' }),
    'The confirmation email could not be sent just now. Wait a little, then try again.',
  );
  assert.equal(
    authFormError({ message: 'Password should be at least 6 characters.', code: 'weak_password' }),
    'Use at least 6 characters.',
  );
  assert.equal(authFormError({ message: '' }), 'Authentication error.');
});

test('a missing verifier is explained without the raw auth error', () => {
  assert.equal(
    describeOAuthExchangeError({ message: 'both auth code and code verifier should be non-empty' }),
    'Google sign-in could not be completed. Start it again from this page.',
  );
  assert.equal(
    describeOAuthExchangeError({ message: 'PKCE code verifier not found in storage' }),
    'Google sign-in could not be completed. Start it again from this page.',
  );
  assert.equal(
    describeOAuthExchangeError(null, 'Sign-in did not start a session.'),
    'Sign-in did not start a session.',
  );
});

test('HTML responses or redirects to readSessionResponse fail safely without throwing', async () => {
  clearMemorySession();

  const redirectedResponse = {
    ok: true,
    redirected: true,
    headers: new Headers({ 'content-type': 'text/html' }),
    json: async () => { throw new SyntaxError("Unexpected token '<'"); },
  };
  assert.equal(await readSessionResponse(redirectedResponse), null);

  const htmlResponse = {
    ok: true,
    redirected: false,
    headers: new Headers({ 'content-type': 'text/html; charset=UTF-8' }),
    json: async () => { throw new SyntaxError("Unexpected token '<'"); },
  };
  assert.equal(await readSessionResponse(htmlResponse), null);

  const malformedResponse = {
    ok: true,
    redirected: false,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => { throw new SyntaxError("Unexpected token '<', \"<!DOCTYPE \"... is not valid JSON"); },
  };
  assert.equal(await readSessionResponse(malformedResponse), null);

  assert.equal(await readSessionResponse(null), null);
  assert.equal(await readSessionResponse({ ok: false }), null);

  const validResponse = {
    ok: true,
    redirected: false,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => ({
      access_token: 'fake-access-token',
      expires_in: 3600,
      user: { id: 'usr_123', email: 'test@example.com' },
    }),
  };
  const user = await readSessionResponse(validResponse);
  assert.deepEqual(user, {
    id: 'usr_123',
    email: 'test@example.com',
    user_metadata: {},
  });

  clearMemorySession();
});

test('raw JSON parse and HTML errors are sanitized with user-friendly copy', () => {
  assert.equal(
    describeOAuthExchangeError(new SyntaxError('Unexpected token \'<\', "<!DOCTYPE "... is not valid JSON')),
    'Authentication service temporarily unavailable. Please try again.',
  );
  assert.equal(
    describeOAuthExchangeError({ message: 'SyntaxError: Unexpected end of JSON input' }),
    'Authentication service temporarily unavailable. Please try again.',
  );
  assert.equal(
    describeOAuthExchangeError('Unexpected token < in JSON at position 0'),
    'Authentication service temporarily unavailable. Please try again.',
  );
  assert.equal(
    describeOAuthExchangeError('<!DOCTYPE html><html><body>Error</body></html>'),
    'Authentication service temporarily unavailable. Please try again.',
  );
});

test('native Google sign-in flow supports polling fallback', async () => {
  const originalFetch = global.fetch;
  const store = {
    value: '',
    async get() { return this.value; },
    async set(next) { this.value = String(next); },
    async remove() { this.value = ''; },
  };
  configureNativeSessionForTests({ native: true, store });
  let step = 0;

  global.fetch = async (url) => {
    if (url.endsWith('/api/auth/google/start')) {
      return new Response(JSON.stringify({
        url: 'https://accounts.google.com/o/oauth2/v2/auth?state=s1',
        poll_token: 'p'.repeat(64),
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    step += 1;
    if (step === 1) {
      return new Response(JSON.stringify({ status: 'pending' }), {
        status: 202, headers: { 'content-type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({
      access_token: 'jwt-polled',
      refresh_token: 'refresh-polled',
      expires_in: 3600,
      user: { id: 'usr_poll', email: 'poll@example.com', user_metadata: {} },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  try {
    const flow = await startGoogleSignInFlow();
    assert.equal(flow.pollToken.length, 64);
    assert.deepEqual(await pollGoogleSignIn({ pollToken: flow.pollToken }), { status: 'pending' });
    const done = await pollGoogleSignIn({ pollToken: flow.pollToken });
    assert.equal(done.status, 'authenticated');
    assert.equal(done.user.id, 'usr_poll');
    assert.equal(store.value, 'refresh-polled');
  } finally {
    global.fetch = originalFetch;
    configureNativeSessionForTests(null);
    clearMemorySession();
  }
});
