import assert from 'node:assert/strict';
import test from 'node:test';
import { clearMemorySession, readSessionResponse } from '../../resources/js/lib/browserSession.js';
import {
  dispatchZoetiCoachEvent, flushZoetiCoachQueue, getZoetiCoachConnection, getZoetiCoachQueueCount,
} from '../../resources/js/lib/zoetiCoachBridge.js';

const QUEUE_KEY = 'habuilt_zoeticoach_offline_queue';

test('offline coach events stay with their owner through account changes and retryable failures', async (t) => {
  const storage = new Map();
  const network = { onLine: false };
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: network });
  const previousStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  t.after(() => {
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
    else delete globalThis.navigator;
    if (previousStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previousStorage;
    clearMemorySession();
  });

  const signIn = (id) => readSessionResponse(Response.json({ access_token: id + '-test', user: { id } }));
  const sent = [];
  let respondWith = 429;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/connection')) {
      return Response.json({ available: true, enabled: options.headers.Authorization === 'Bearer alice-test' });
    }
    sent.push([options.headers.Authorization, JSON.parse(options.body).habit_id]);
    return Response.json({ skipped: respondWith === 200 }, { status: respondWith });
  });

  storage.set(QUEUE_KEY, JSON.stringify([{ id: 'legacy', payload: { habit_id: 'unknown-owner' } }]));
  await signIn('alice');
  assert.equal(await dispatchZoetiCoachEvent({ externalParticipantId: 'alice', habitId: 'before-connection' }), false);
  network.onLine = true;
  await getZoetiCoachConnection('alice');
  network.onLine = false;
  await dispatchZoetiCoachEvent({ externalParticipantId: 'alice', habitId: 'walk' });
  assert.equal(getZoetiCoachQueueCount(), 1);
  await signIn('bob');
  network.onLine = true;
  assert.equal(await dispatchZoetiCoachEvent({ externalParticipantId: 'bob', habitId: 'journal' }), false);
  assert.deepEqual(await flushZoetiCoachQueue(), { flushed: 0, pending: 0 });
  assert.deepEqual(sent, []);

  await signIn('alice');
  assert.deepEqual(await flushZoetiCoachQueue(), { flushed: 0, pending: 1 });
  respondWith = 200;
  assert.deepEqual(await flushZoetiCoachQueue(), { flushed: 0, pending: 0 });
  assert.deepEqual(sent, [['Bearer alice-test', 'walk'], ['Bearer alice-test', 'walk']]);
  assert.equal(storage.has(QUEUE_KEY), false);
});
