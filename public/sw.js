// Habuilt Service Worker — versioned per deploy via ?v=__BUILD_TIME__
const CACHE_NAME = 'habuilt-cache-2026-12-17';
const ACTIVE_CACHE_NAME = (() => {
  try {
    const ver = new URL(self.location.href).searchParams.get('v');
    return ver ? `${CACHE_NAME}-${ver}` : CACHE_NAME;
  } catch {
    return CACHE_NAME;
  }
})();
const SHELL_ASSETS = [
  '/',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/favicon.ico',
  '/fonts/geist-latin.woff2',
  '/fonts/jetbrains-mono-latin.woff2',
  '/icons/icon-192x192.png',
  '/icons/icon-512x512.png',
];

// Install — cache shell, skip waiting immediately
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(ACTIVE_CACHE_NAME).then((cache) =>
      cache.addAll(SHELL_ASSETS).catch(() => {})
    )
  );
  self.skipWaiting();
});

// Activate — claim clients and prune stale non-hashed entries
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names.filter((n) => n !== ACTIVE_CACHE_NAME && n !== 'habuilt-action-queue').map((n) => caches.delete(n))
      );
      await self.clients.claim();
      await armStoredReminders();
    })()
  );
});

// Fetch strategy
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET and cross-origin
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  // Skip API calls, APK downloads, and password reset tokens
  if (url.hostname.includes('supabase') || url.pathname.startsWith('/api/') || url.pathname.startsWith('/downloads/')) return;
  if (url.pathname === '/auth/reset-password') return;

  // HTML pages and Vite manifest — network first, fall back to cache
  if (
    request.mode === 'navigate'
    || request.headers.get('accept')?.includes('text/html')
    || url.pathname === '/build/manifest.json'
  ) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const clone = response.clone();
            caches.open(ACTIVE_CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => caches.match(request, { ignoreSearch: true }).then((cached) => cached || caches.match('/', { ignoreSearch: true })))
    );
    return;
  }

  // Hashed assets — cache first, immutable
  const isHashedAsset = /(?:\/build)?\/assets\/[^/]+-[a-zA-Z0-9_-]{8,}\.\w+$/.test(url.pathname);

  if (
    url.pathname.match(/\.(js|css|png|jpg|jpeg|svg|gif|webp|woff2?|ttf|eot)$/) ||
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/')
  ) {
    if (isHashedAsset) {
      event.respondWith(
        caches.match(request).then((cached) =>
          cached || fetch(request).then((response) => {
            if (response && response.ok && response.type === 'basic') {
              const clone = response.clone();
              caches.open(ACTIVE_CACHE_NAME).then((cache) => cache.put(request, clone));
            }
            return response;
          })
        )
      );
    } else {
      event.respondWith(
        caches.match(request).then((cached) => {
          const networkFetch = fetch(request)
            .then((response) => {
              if (response && response.ok && response.type === 'basic') {
                const clone = response.clone();
                caches.open(ACTIVE_CACHE_NAME).then((cache) => cache.put(request, clone));
              }
              return response;
            })
            .catch(() => cached);
          return cached || networkFetch;
        })
      );
    }
    return;
  }
});

// ══════════════════════════════════════════════════════════════════════
// DUE NOW NOTIFICATION & AUTO-REMOVAL ACTION ENGINE
// ══════════════════════════════════════════════════════════════════════

let activeExpiryTimer = null;
const scheduledAlarms = new Map();
const REMINDER_DB = 'habuilt-reminders';
const REMINDER_STORE = 'alarms';

function openReminderDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(REMINDER_DB, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(REMINDER_STORE)) db.createObjectStore(REMINDER_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function saveReminderList(list) {
  const db = await openReminderDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(REMINDER_STORE, 'readwrite');
    tx.objectStore(REMINDER_STORE).put(list, 'next');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function loadReminderList() {
  try {
    const db = await openReminderDb();
    const list = await new Promise((resolve, reject) => {
      const tx = db.transaction(REMINDER_STORE, 'readonly');
      const request = tx.objectStore(REMINDER_STORE).get('next');
      request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : []);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return list;
  } catch {
    return [];
  }
}

async function readReminderOwner() {
  const db = await openReminderDb();
  return await new Promise((resolve, reject) => {
    const request = db.transaction(REMINDER_STORE, 'readonly').objectStore(REMINDER_STORE).get('owner');
    request.onsuccess = () => { db.close(); resolve(request.result || ''); };
    request.onerror = () => { db.close(); reject(request.error); };
  });
}

async function setReminderOwner(ownerId) {
  const previous = await readReminderOwner();
  if (previous === ownerId) return;
  const db = await openReminderDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(REMINDER_STORE, 'readwrite');
    tx.objectStore(REMINDER_STORE).put(ownerId, 'owner');
    tx.objectStore(REMINDER_STORE).put([], 'next');
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  for (const timer of scheduledAlarms.values()) clearTimeout(timer);
  scheduledAlarms.clear();
  for (const notification of await self.registration.getNotifications()) notification.close();
}

function hasReminderScope(item) {
  return Boolean(item?.ownerId && /^\d{4}-\d{2}-\d{2}$/.test(item.completedOn || ''));
}

function reminderTitle(item) {
  if (item?.title) return item.title;
  const name = item?.habitName || 'Habit';
  const time = item?.time || '';
  return time ? `${name} at ${time}` : name;
}

function buildHabitNotificationActions(item) {
  if (item?.isTest || item?.isGrouped) {
    return [{ action: 'open-dashboard', title: item?.isGrouped ? 'Open Today' : 'Open' }];
  }
  return [
    { action: 'mark-done', title: 'Mark done' },
    { action: 'snooze', title: 'Snooze 10m' },
  ];
}

async function showHabitReminder(item) {
  if (!item.ownerId || item.ownerId !== await readReminderOwner()) return;
  const title = reminderTitle(item);
  const tag = item.tag || `habuilt-habit-${item.habitId}-${item.day || ''}`;
  const existing = await self.registration.getNotifications({ tag }).catch(() => []);
  if (existing.length > 0 && !item?.isSnooze && !item?.isTest) {
    return;
  }
  const options = {
    body: item?.body || 'Starts now.',
    icon: '/icons/icon-192x192.png',
    badge: '/icons/badge-monochrome-96.png',
    tag,
    renotify: Boolean(item?.isSnooze || item?.isTest),
    data: {
      habitId: item.habitId,
      ownerId: item.ownerId,
      habitName: item.habitName || title,
      day: item.day,
      completedOn: item.completedOn || '',
      leadMinutes: item.leadMinutes || 0,
      isGrouped: Boolean(item.isGrouped),
      isTest: Boolean(item.isTest),
      markToken: item.markToken || '',
      snoozeToken: item.snoozeToken || '',
      triggerTimestamp: item.triggerTimestamp || Date.now(),
      url: item.url || '/?tab=today',
    },
    actions: buildHabitNotificationActions(item),
  };
  await self.registration.showNotification(title, options);
}

function alarmKey(item) {
  return `${item.habitId}|${item.triggerTimestamp}`;
}

async function markReminderFired(habitId, triggerTimestamp) {
  const list = await loadReminderList();
  let changed = false;
  const next = list.map((row) => {
    if (row && row.habitId === habitId && row.triggerTimestamp === triggerTimestamp && !row.fired) {
      changed = true;
      return { ...row, fired: true };
    }
    return row;
  });
  if (!changed) return;
  await saveReminderList(next);
  await armStoredReminders();
}

function armAfterShown(item) {
  const key = alarmKey(item);
  if (scheduledAlarms.has(key)) clearTimeout(scheduledAlarms.get(key));
  const delay = Math.max(0, Number(item.triggerTimestamp) - Date.now());
  const timer = setTimeout(() => {
    scheduledAlarms.delete(key);
    markReminderFired(item.habitId, item.triggerTimestamp).catch(() => {});
  }, delay);
  scheduledAlarms.set(key, timer);
}

function armTimeout(item, delay) {
  const key = alarmKey(item);
  if (scheduledAlarms.has(key)) clearTimeout(scheduledAlarms.get(key));
  const timer = setTimeout(async () => {
    try {
      await showHabitReminder(item);
      await markReminderFired(item.habitId, item.triggerTimestamp);
    } catch (err) {
      console.warn('[SW] Error showing scheduled notification:', err);
    } finally {
      scheduledAlarms.delete(key);
    }
  }, delay);
  scheduledAlarms.set(key, timer);
}

async function handToTimestampTrigger(item) {
  if (!hasReminderScope(item) || item.ownerId !== await readReminderOwner()) return;
  await self.registration.showNotification(reminderTitle(item), {
    body: item?.body || 'Starts now.',
    tag: `habuilt-habit-${item.habitId}-${item.day || ''}`,
    showTrigger: new TimestampTrigger(item.triggerTimestamp),
    icon: '/icons/icon-192x192.png',
    badge: '/icons/badge-monochrome-96.png',
    actions: buildHabitNotificationActions(item),
    data: {
      habitId: item.habitId,
      habitName: item.habitName,
      ownerId: item.ownerId,
      completedOn: item.completedOn,
      day: item.day,
      triggerTimestamp: item.triggerTimestamp,
      url: item.url || '/?tab=today',
    },
  });
}

async function armStoredReminders() {
  const list = await loadReminderList();
  const ownerId = await readReminderOwner();
  const now = Date.now();
  const sorted = [...list].sort((a, b) => (a.triggerTimestamp || 0) - (b.triggerTimestamp || 0));
  const pending = [];
  for (const item of sorted) {
    if (!hasReminderScope(item) || item.ownerId !== ownerId || !item.habitId || !item.triggerTimestamp) continue;
    if (item.fired) {
      pending.push(item);
      continue;
    }
    if (item.triggerTimestamp <= now) {
      if (!item.handedOff) {
        try { await showHabitReminder(item); } catch { /* show on the next wake */ }
      }
      pending.push({ ...item, fired: true });
      continue;
    }
    const copy = { ...item };
    pending.push(copy);
    if (copy.handedOff) {
      armAfterShown(copy);
      continue;
    }
    const delay = copy.triggerTimestamp - now;
    let triggered = false;
    if (typeof TimestampTrigger === 'function') {
      try {
        await handToTimestampTrigger(copy);
        copy.handedOff = true;
        triggered = true;
        armAfterShown(copy);
      } catch { /* fall back to a timer while this worker is alive */ }
    }
    if (!triggered && delay < 172800000) armTimeout(copy, delay);
  }
  await saveReminderList(pending);
}

async function closeScheduledHabitNotifications() {
  const read = async (options) => {
    try {
      return await self.registration.getNotifications(options);
    } catch {
      return [];
    }
  };
  const notifications = [
    ...await read({ includeTriggered: true }),
    ...await read(),
  ];
  const seen = new Set();
  for (const notif of notifications) {
    if (!notif || !notif.tag || !String(notif.tag).startsWith('habuilt-habit-')) continue;
    if (seen.has(notif.tag)) continue;
    seen.add(notif.tag);
    try { notif.close(); } catch { /* already gone */ }
  }
}

const dismissDueNowNotifications = async (targetHabitId = null) => {
  try {
    const notifications = await self.registration.getNotifications();
    for (const notif of notifications) {
      if (notif.tag && (notif.tag === 'habuilt-due-now' || notif.tag.startsWith('habuilt-habit-'))) {
        if (!targetHabitId || notif.data?.habitId === targetHabitId) {
          notif.close();
        }
      }
    }
  } catch (err) {
    console.warn('Error dismissing due-now notifications:', err);
  }
};

// Check for expired due-now notifications and auto-remove them
const checkAndPurgeExpiredNotifications = async () => {
  try {
    const notifications = await self.registration.getNotifications();
    const now = Date.now();
    for (const notif of notifications) {
      if (notif.tag && (notif.tag === 'habuilt-due-now' || notif.tag.startsWith('habuilt-habit-'))) {
        if (notif.data?.expiryTimestamp && now >= notif.data.expiryTimestamp) {
          notif.close();
        }
      }
    }
  } catch { /* ignore */ }
};

// Listen for messages from client app
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data) return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }

  if (data.type === 'PING') {
    event.source?.postMessage({ type: 'PONG', timestamp: Date.now() });
  }

  if (data.type === 'SET_REMINDER_OWNER' && typeof data.ownerId === 'string') {
    event.waitUntil(setReminderOwner(data.ownerId).then(() => event.ports[0]?.postMessage({ success: true })));
    return;
  }
  if (data.type === 'CLEAR_REMINDER_OWNER') {
    event.waitUntil((async () => {
      if (await readReminderOwner() === data.ownerId) await setReminderOwner('');
    })());
    return;
  }

  // Show interactive Due Now notification
  if (data.type === 'SHOW_DUE_NOW_NOTIFICATION') {
    const p = data.payload;
    if (!p || !p.habitId || !hasReminderScope(p)) return;

    if (activeExpiryTimer) clearTimeout(activeExpiryTimer);

    const habitTag = `habuilt-habit-${p.habitId}-${p.day || ''}`;
    const title = p.title || (p.timeLabel ? `${p.habitName} at ${p.timeLabel}` : (p.habitName || 'Habit'));
    const options = {
      body: p.customBody || p.body || 'Starts now.',
      icon: '/icons/icon-192x192.png',
      badge: '/icons/badge-monochrome-96.png',
      tag: habitTag,
      renotify: false, // Prevents buzzing/chiming repeatedly for the same task
      requireInteraction: true,
      data: {
        habitId: p.habitId,
        ownerId: p.ownerId,
        completedOn: p.completedOn,
        habitName: p.habitName,
        points: p.points,
        day: p.day,
        expiryTimestamp: p.expiryTimestamp,
        url: '/?tab=today',
      },
      actions: [
        { action: 'mark-done', title: 'Mark done' },
        { action: 'snooze', title: 'Snooze 10m' },
      ],
    };

    // Check if notification for this habit is already shown; if so, do not re-show
    event.waitUntil(
      (async () => {
        if (p.ownerId !== await readReminderOwner()) return;
        const existing = await self.registration.getNotifications({ tag: habitTag });
        if (existing.length > 0) {
          return;
        }
        await self.registration.showNotification(title, options);
      })()
    );

    // Auto-remove notification as soon as the task window finishes!
    if (p.expiryTimestamp && p.expiryTimestamp > Date.now()) {
      const delay = p.expiryTimestamp - Date.now();
      activeExpiryTimer = setTimeout(() => {
        checkAndPurgeExpiredNotifications();
      }, delay + 500);
    }
  }

  // Dismiss notification when habit is completed or timing is over
  if (data.type === 'DISMISS_DUE_NOW_NOTIFICATION') {
    if (activeExpiryTimer) clearTimeout(activeExpiryTimer);
    dismissDueNowNotifications(data.payload?.habitId);
  }

  // Ahead-of-time scheduled habit alarms. Stored so they can fire after the page closes.
  if (data.type === 'SCHEDULE_HABIT_ALERTS') {
    const list = Array.isArray(data.payload) ? data.payload : [];
    event.waitUntil((async () => {
      const ownerId = await readReminderOwner();
      if (data.ownerId !== ownerId) return;
      for (const timer of scheduledAlarms.values()) clearTimeout(timer);
      scheduledAlarms.clear();
      try { await closeScheduledHabitNotifications(); } catch { /* a new schedule replaces the stored list */ }
      const normalized = list
        .filter((item) => hasReminderScope(item) && item.ownerId === ownerId && item.habitId && item.triggerTimestamp)
        .map((item) => ({
          habitId: item.habitId,
          ownerId: item.ownerId,
          completedOn: item.completedOn,
          habitName: item.habitName || 'Habit',
          title: item.title || '',
          body: item.body || 'Starts now.',
          time: item.time || '',
          day: item.day,
          triggerTimestamp: item.triggerTimestamp,
          fired: false,
        }));
      await saveReminderList(normalized);
      await armStoredReminders();
    })());
  }

  if (data.type === 'CANCEL_SCHEDULED_ALERT') {
    const habitId = data.payload?.habitId;
    if (habitId && scheduledAlarms.has(habitId)) {
      clearTimeout(scheduledAlarms.get(habitId));
      scheduledAlarms.delete(habitId);
    }
    dismissDueNowNotifications(habitId);
  }

  if (data.type === 'CHECK_EXPIRED_NOTIFICATIONS') {
    checkAndPurgeExpiredNotifications();
  }

  if (data.type === 'SNOOZE_HABIT_ALERT' && data.payload?.habitId) {
    const item = data.payload;
    event.waitUntil((async () => {
      if (!hasReminderScope(item) || item.ownerId !== await readReminderOwner()) return;
      const list = await loadReminderList();
      list.push({
        habitId: item.habitId,
        ownerId: item.ownerId,
        completedOn: item.completedOn,
        habitName: item.habitName || 'Habit',
        title: item.title || item.habitName || 'Habit',
        body: item.body || 'Snoozed reminder.',
        day: item.day,
        isSnooze: true,
        triggerTimestamp: Number(item.triggerTimestamp) || (Date.now() + 10 * 60000),
        fired: false,
      });
      await saveReminderList(list);
      await armStoredReminders();
    })());
  }
});

async function postSignedPushAction(token) {
  if (!token) return false;
  try {
    const response = await fetch('/api/push/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ token }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function scheduleLocalSnoozeFallback(data) {
  const habitId = data.habitId || 'snoozed';
  const triggerTimestamp = Date.now() + 10 * 60000;
  const list = await loadReminderList();
  list.push({
    habitId,
    ownerId: data.ownerId,
    completedOn: data.completedOn,
    habitName: data.habitName || 'Habit',
    title: data.habitName || 'Habit',
    body: 'Snoozed reminder.',
    day: data.day,
    isSnooze: true,
    triggerTimestamp,
    fired: false,
  });
  await saveReminderList(list);
  await armStoredReminders();
}

// ══════════════════════════════════════════════════════════════════════
// WEB PUSH RECEIVE, SUBSCRIPTION ROTATION & INTERACTIVE ACTIONS
// ══════════════════════════════════════════════════════════════════════
self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let payload = {};
    try {
      payload = event.data ? event.data.json() : {};
    } catch {
      payload = { title: 'Habuilt reminder', body: event.data?.text() || 'Scheduled habit starts soon.' };
    }
    if (!payload || typeof payload !== 'object') return;
    await showHabitReminder({
      habitId: payload.habitId || 'push',
      ownerId: payload.ownerId,
      habitName: payload.habitName || payload.title || 'Habit',
      title: payload.title || 'Habuilt reminder',
      body: payload.body || 'Starts now.',
      tag: payload.tag || undefined,
      day: payload.day,
      completedOn: payload.completedOn || '',
      isGrouped: Boolean(payload.isGrouped),
      isTest: Boolean(payload.isTest),
      markToken: payload.markToken || '',
      snoozeToken: payload.snoozeToken || '',
      url: payload.url || '/?tab=today',
    });
  })());
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    const ownerId = await readReminderOwner();
    if (!ownerId) return;
    let subscription = null;
    try {
      const key = event.oldSubscription?.options?.applicationServerKey;
      if (key && self.registration?.pushManager) {
        subscription = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: key,
        });
      }
    } catch {
      subscription = null;
    }
    const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of allClients) {
      client.postMessage({
        type: 'PUSH_SUBSCRIPTION_CHANGED',
        ownerId,
        subscription: subscription ? subscription.toJSON() : null,
      });
    }
  })());
});

self.addEventListener('notificationclick', (event) => {
  const action = event.action;
  const notif = event.notification;
  const data = notif.data || {};

  if (data.habitId && data.triggerTimestamp) {
    event.waitUntil((async () => {
      if (data.ownerId && data.ownerId === await readReminderOwner()) await markReminderFired(data.habitId, data.triggerTimestamp);
    })());
  }

  notif.close();

  if (action === 'dismiss') return;

  // 1. Snooze 10 minutes
  if (action === 'snooze') {
    event.waitUntil((async () => {
      if (!hasReminderScope(data) || data.ownerId !== await readReminderOwner()) return;
      const syncedRemote = data.snoozeToken ? await postSignedPushAction(data.snoozeToken) : false;
      if (data.snoozeToken && !syncedRemote) {
        await self.registration.showNotification('Could not snooze reminder', { body: 'Open Habuilt to try again.', tag: 'habuilt-snooze-toast', data: { url: '/?tab=today' } });
        return;
      }
      if (!data.snoozeToken) {
        await scheduleLocalSnoozeFallback(data);
      }
      const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of allClients) {
        client.postMessage({
          type: 'HABIT_SNOOZED_VIA_NOTIFICATION',
          habitId: data.habitId,
          habitName: data.habitName,
          day: data.day,
          minutes: 10,
        });
      }
      await self.registration.showNotification('Reminder snoozed 10 min', {
        body: `${data.habitName || 'Habit'} will remind you again in 10 minutes.`,
        icon: '/icons/icon-192x192.png',
        badge: '/icons/badge-monochrome-96.png',
        tag: 'habuilt-snooze-toast',
        renotify: false,
        data: { url: '/?tab=today' },
      });
      setTimeout(async () => {
        try {
          const toasts = await self.registration.getNotifications({ tag: 'habuilt-snooze-toast' });
          for (const t of toasts) t.close();
        } catch { /* ignore */ }
      }, 3500);
    })());
    return;
  }

  // Signed push actions always use the original account's server capability.
  if (action === 'mark-done') {
    event.waitUntil((async () => {
      if (!hasReminderScope(data) || data.ownerId !== await readReminderOwner()) return;
      const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (data.markToken) {
        const saved = await postSignedPushAction(data.markToken);
        if (saved) {
          for (const client of allClients) client.postMessage({ type: 'PUSH_CHECKIN_SAVED', ownerId: data.ownerId, completedOn: data.completedOn });
        }
        await self.registration.showNotification(saved ? 'Habit kept' : 'Could not save check-in', {
          body: saved ? 'Your account is up to date.' : 'Open Habuilt to check in.',
          tag: 'habuilt-completion-toast', data: { url: '/?tab=today' },
        });
        return;
      }
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      if (data.completedOn > today) return;
      try {
        const cache = await caches.open('habuilt-action-queue');
        const existing = await cache.match('/queued-completions');
        const stored = existing ? await existing.json() : [];
        const list = Array.isArray(stored) ? stored : [];
        if (!list.some(item => item.ownerId === data.ownerId && item.habitId === data.habitId && item.completedOn === data.completedOn)) {
          list.push({ ownerId: data.ownerId, habitId: data.habitId, completedOn: data.completedOn });
        }
        await cache.put('/queued-completions', new Response(JSON.stringify(list), { headers: { 'Content-Type': 'application/json' } }));
        for (const client of allClients) client.postMessage({ type: 'HABIT_CHECKIN_QUEUED', ownerId: data.ownerId });
        await self.registration.showNotification('Check-in queued', { body: 'Habuilt will sync it when you open your account.', tag: 'habuilt-completion-toast', data: { url: '/?tab=today' } });
      } catch {
        await self.registration.showNotification('Could not save check-in', { body: 'Open Habuilt to try again.', tag: 'habuilt-completion-toast', data: { url: '/?tab=today' } });
      }
    })());
    return;
  }

  // 2. Open Dashboard Action or Direct Body Click
  const url = data.url || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});

// ── Background Sync Event (Replay Offline Check-Ins) ──
self.addEventListener('sync', (event) => {
  if (event.tag === 'habuilt-sync-queue' || event.tag === 'habuilt-offline-checkins') {
    event.waitUntil(
      (async () => {
        const allClients = await self.clients.matchAll({ includeUncontrolled: true });
        for (const client of allClients) {
          client.postMessage({ type: 'FLUSH_OFFLINE_QUEUE' });
        }
      })()
    );
  }
});

// ── Periodic Background Sync Event (Partner Presence & Habit Checklists) ──
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'habuilt-habit-reminder' || event.tag === 'habuilt-periodic-sync') {
    event.waitUntil(
      (async () => {
        console.debug('[SW] Periodic background sync running:', event.tag);
        const allClients = await self.clients.matchAll({ includeUncontrolled: true });

        // 1. Dispatch periodic sync wakeup to any running or idle clients
        for (const client of allClients) {
          client.postMessage({
            type: 'HABUILT_PERIODIC_SYNC',
            timestamp: Date.now(),
            tag: event.tag,
          });
        }

        try { await armStoredReminders(); } catch { /* reminder store may be empty */ }

        // 2. Offline Action Queue Drain & Check-In Reconciliation
        try {
          const cache = await caches.open('habuilt-action-queue');
          const queued = await cache.match('/queued-completions');
          if (queued) {
            for (const client of allClients) {
              client.postMessage({ type: 'FLUSH_OFFLINE_QUEUE' });
            }
          }
        } catch (e) {
          console.debug('[SW] Periodic sync cache access fallback:', e);
        }
      })()
    );
  }
});


