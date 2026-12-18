import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

test('signed notification clicks contact the signed endpoint even when another tab is open', async () => {
  const handlers = new Map();
  const requests = [];
  const messages = [];
  const notifications = [];
  const context = {
    URL, Date, Response, console, setTimeout, clearTimeout,
    self: {
      location: { href: 'https://habuilt.com/sw.js', origin: 'https://habuilt.com' },
      addEventListener: (name, handler) => handlers.set(name, handler),
      registration: { showNotification: async (title, options) => notifications.push({ title, options }) },
      clients: { matchAll: async () => [{ postMessage: message => messages.push(message) }] },
    },
    fetch: async (url, options) => { requests.push({ url, body: JSON.parse(options.body) }); return { ok: true }; },
  };
  runInNewContext(readFileSync('public/sw.js', 'utf8'), context);
  context.readReminderOwner = async () => 'owner-a';
  const click = async data => {
    const waits = [];
    handlers.get('notificationclick')({ action: 'mark-done', notification: { data, close() {} }, waitUntil: promise => waits.push(promise) });
    await Promise.all(waits);
  };
  await click({ ownerId: 'other-owner', habitId: 'water', completedOn: '2026-12-17', markToken: 'other-token' });
  assert.equal(requests.length, 0);
  await click({ ownerId: 'owner-a', habitId: 'water', completedOn: '2026-12-17', markToken: 'signed-token' });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/api/push/action');
  assert.equal(requests[0].body.token, 'signed-token');
  assert.equal(messages[0].type, 'PUSH_CHECKIN_SAVED');
  assert.equal(messages[0].ownerId, 'owner-a');
  assert.equal(notifications[0].title, 'Habit kept');
});
