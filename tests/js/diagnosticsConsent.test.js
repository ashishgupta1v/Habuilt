import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('automatic diagnostics uploads require an explicit choice for this browser', async (t) => {
  const storage = new Map();
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true }));
  const previousDescriptors = ['window', 'localStorage', 'navigator'].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]);
  t.after(() => {
    for (const [key, descriptor] of previousDescriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  globalThis.window = { location: { origin: 'http://localhost', pathname: '/', href: 'http://localhost/' } };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } });
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  const { telemetry } = await import('../../resources/js/lib/telemetry.js');
  const example = () => telemetry.captureException(new Error('Fixture only'));

  storage.set('habuilt_privacy_consent', 'accepted');
  example();
  assert.equal(fetch.mock.callCount(), 0);
  storage.set('habuilt_privacy_consent', 'diagnostics');
  example();
  assert.equal(fetch.mock.callCount(), 1);
  storage.set('habuilt_privacy_consent', 'essential');
  example();
  assert.equal(fetch.mock.callCount(), 1);
});

test('homepage privacy notice renders compact pre-footer strip and dismisses on selection', () => {
  const banner = readFileSync(
    new URL('../../resources/js/Components/Legal/CookieConsentBanner.vue', import.meta.url),
    'utf8',
  );
  const auth = readFileSync(new URL('../../resources/js/Pages/Auth.vue', import.meta.url), 'utf8');

  assert.match(banner, /privacy-preferences--compact/);
  assert.match(banner, /if \(!props\.editable\)\s*\{\s*visible\.value = false;\s*\}/);
  assert.match(banner, /Essential storage for sign-in &amp; check-ins/);
  assert.match(auth, /class="calm-landing__consent">\s*<CookieConsentBanner \/>\s*<\/div>/);
  assert.ok(
    auth.indexOf('<CookieConsentBanner />') > auth.indexOf('</main>'),
    'homepage privacy strip sits below main content near footer',
  );
});
