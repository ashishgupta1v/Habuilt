import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHabuiltDeepLink, applyHabuiltTabLink } from '../../resources/js/lib/habuiltDeepLink.js';

test('only Habuilt app routes and OAuth callback URLs are accepted', () => {
  assert.deepEqual(parseHabuiltDeepLink('https://www.habuilt.com/?tab=REVIEW'), { tab: 'review' });
  assert.deepEqual(parseHabuiltDeepLink('habuilt://auth/callback?code=fixture'), { code: 'fixture', error: null });
  assert.deepEqual(parseHabuiltDeepLink('habuilt://auth/callback?passkey=registered'), { code: null, error: null, passkey: 'registered' });
  assert.deepEqual(parseHabuiltDeepLink('com.habuilt.app://auth/callback?error=denied'), { code: null, error: 'denied' });
  assert.deepEqual(parseHabuiltDeepLink('https://habuilt.com/?tab=stats'), { tab: 'review' });
  for (const url of ['https://outside.example/?tab=review', 'https://habuilt.com/?tab=invalid', 'https://habuilt.com/?code=fixture', 'https://habuilt.com@outside.example/auth/callback?code=fixture']) {
    assert.equal(parseHabuiltDeepLink(url), null);
  }
});

test('internal app links retain the active app history state and dispatch it to the router', () => {
  const previousWindow = globalThis.window;
  const previousPopStateEvent = globalThis.PopStateEvent;
  let replaced;
  let dispatched;
  globalThis.window = {
    location: { href: 'https://habuilt.com/?month=12' },
    history: { state: { app: true, extra: 'kept' }, replaceState: (...args) => { replaced = args; } },
    dispatchEvent: event => { dispatched = event; },
  };
  globalThis.PopStateEvent = class { constructor(type, options) { this.type = type; this.state = options.state; } };
  try {
    assert.equal(applyHabuiltTabLink('review', 'app'), true);
    assert.deepEqual(replaced, [{ app: true, extra: 'kept' }, '', '/?month=12&tab=review']);
    assert.deepEqual(dispatched.state, replaced[0]);
    assert.equal(applyHabuiltTabLink('invalid', 'app'), false);
  } finally {
    globalThis.window = previousWindow;
    globalThis.PopStateEvent = previousPopStateEvent;
  }
});
