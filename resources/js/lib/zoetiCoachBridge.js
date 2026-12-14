import { apiUrl, getMemoryAccessToken, getMemoryUser, isGuestMode } from './browserSession.js';

const OFFLINE_QUEUE_KEY = 'habuilt_zoeticoach_offline_queue';
const MAX_QUEUE_SIZE = 250;
const EVENTS_PATH = '/api/zoeticoach/events';
const ADHERENCE_PATH = '/api/zoeticoach/adherence';
const CONNECTION_PATH = '/api/zoeticoach/connection';
const CONNECTION_CACHE_MS = 300_000;
const connections = new Map();
let isFlushingQueue = false;

const currentOwner = () => isGuestMode() ? '' : (getMemoryUser()?.id || '');

async function postProxy(path, method, body, owner) {
  const token = getMemoryAccessToken();
  if (!owner || currentOwner() !== owner || !token) {
    return { ok: false, status: 401 };
  }

  const response = await fetch(apiUrl(path), {
    method,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, skipped: Boolean(data?.skipped || data?.disabled), data };
}

async function sharingAllowed(owner) {
  if (!owner || currentOwner() !== owner) return false;
  const saved = connections.get(owner);
  const offline = typeof navigator !== 'undefined' && !navigator.onLine;
  if (saved && (offline || Date.now() - saved.checkedAt < CONNECTION_CACHE_MS)) {
    return saved.available && saved.enabled;
  }
  if (offline) return false;
  const connection = await getZoetiCoachConnection(owner);
  return connection.available && connection.enabled;
}

function readQueue() {
  if (typeof localStorage === 'undefined') return [];
  try {
    const entries = JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]');
    return Array.isArray(entries) ? entries.filter((item) => item?.owner && item.id && item.payload) : [];
  } catch {
    return [];
  }
}

function saveQueue(queue) {
  if (typeof localStorage === 'undefined') return;
  try {
    if (queue.length) {
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue.slice(-MAX_QUEUE_SIZE)));
    } else {
      localStorage.removeItem(OFFLINE_QUEUE_KEY);
    }
  } catch {
    // Browser storage may be unavailable.
  }
}

function notify(name, detail) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(name, { detail }));
}

export const getZoetiCoachQueueCount = () => readQueue().filter((item) => item.owner === currentOwner()).length;

export function clearZoetiCoachQueue(owner) {
  if (owner) saveQueue(readQueue().filter((item) => item.owner !== owner));
}

export function enqueueZoetiCoachEvent(payload, owner) {
  if (!owner) return;
  const id = `queue_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  saveQueue([...readQueue(), { id, owner, payload }]);
  notify('zoeticoach:event-queued', { queueCount: getZoetiCoachQueueCount() });
}

export async function flushZoetiCoachQueue() {
  if (isFlushingQueue || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return { flushed: 0, pending: getZoetiCoachQueueCount() };
  }

  const owner = currentOwner();
  const queue = readQueue().filter((item) => item.owner === owner);
  if (!queue.length) return { flushed: 0, pending: 0 };
  isFlushingQueue = true;
  let flushed = 0;
  try {
    if (!await sharingAllowed(owner)) {
      clearZoetiCoachQueue(owner);
      if (owner === currentOwner()) notify('zoeticoach:queue-flushed', { flushedCount: 0, pendingCount: 0 });
      return { flushed, pending: getZoetiCoachQueueCount() };
    }
    for (const item of queue) {
      if (!readQueue().some((pending) => pending.id === item.id)) continue;
      try {
        const response = await postProxy(EVENTS_PATH, 'POST', item.payload, owner);
        if (response.status === 401 || response.status === 429 || response.status >= 500) break;
        saveQueue(readQueue().filter((pending) => pending.id !== item.id));
        if (response.ok && !response.skipped) flushed++;
      } catch {
        break;
      }
    }

    const pending = getZoetiCoachQueueCount();
    if (currentOwner() === owner) {
      notify('zoeticoach:queue-flushed', { flushedCount: flushed, pendingCount: pending });
      if (flushed) notify('zoeticoach:event-synced', { flushedCount: flushed });
    }
    return { flushed, pending };
  } catch {
    return { flushed, pending: getZoetiCoachQueueCount() };
  } finally {
    isFlushingQueue = false;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { void flushZoetiCoachQueue(); });
  setInterval(() => {
    if (getZoetiCoachQueueCount()) void flushZoetiCoachQueue();
  }, 60000);
}

export function zoetiEventPayload({
  eventType = 'habit_completed',
  eventValue = '',
  habitId = '',
  storedPoints = null,
  unit = 'session',
  occurredAt = null,
  recordedAt = null,
  source = 'web',
  metadata = {},
} = {}) {
  const payload = {
    event_type: eventType,
    event_value: eventValue || habitId || 'Habit Completed',
    habit_id: String(habitId),
    unit,
    occurred_at: occurredAt || new Date().toISOString(),
    source,
    metadata,
  };
  if (recordedAt) payload.recorded_at = recordedAt;
  if (storedPoints !== null && storedPoints !== undefined && storedPoints !== '') {
    const numeric = Number(storedPoints);
    if (Number.isFinite(numeric)) payload.points = numeric;
  }
  return payload;
}

export async function dispatchZoetiCoachEvent({ externalParticipantId, ...event }) {
  const owner = String(externalParticipantId || '');
  if (!owner || owner.startsWith('guest')) return false;
  const payload = zoetiEventPayload(event);

  let allowed;
  try {
    allowed = await sharingAllowed(owner);
  } catch {
    return false;
  }
  if (!allowed || owner !== currentOwner()) return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    enqueueZoetiCoachEvent(payload, owner);
    return { queued: true };
  }

  try {
    const response = await postProxy(EVENTS_PATH, 'POST', payload, owner);
    if (response.status === 401 || response.status === 429 || response.status >= 500) {
      enqueueZoetiCoachEvent(payload, owner);
      return { queued: true };
    }
    if (!response.ok || response.skipped) return false;
    if (owner === currentOwner()) {
      notify('zoeticoach:event-synced', { payload, success: true });
      if (getZoetiCoachQueueCount()) void flushZoetiCoachQueue();
    }
    return true;
  } catch {
    enqueueZoetiCoachEvent(payload, owner);
    return { queued: true };
  }
}

export async function fetchZoetiCoachAdherence(owner, days = 30) {
  if (!owner) return null;
  const boundedDays = Math.max(1, Math.min(365, Number(days) || 30));
  try {
    if (!await sharingAllowed(owner)) return null;
    const response = await postProxy(`${ADHERENCE_PATH}?days=${boundedDays}`, 'GET', undefined, owner);
    return response.ok && !response.skipped ? response.data?.data || null : null;
  } catch {
    return null;
  }
}

export async function getZoetiCoachConnection(owner) {
  const result = await postProxy(CONNECTION_PATH, 'GET', undefined, owner);
  if (!result.ok || typeof result.data?.available !== 'boolean' || typeof result.data?.enabled !== 'boolean') {
    throw new Error('Could not check ZoetiCoach sharing');
  }
  connections.set(owner, { ...result.data, checkedAt: Date.now() });
  return result.data;
}

export async function saveZoetiCoachConnection(owner, enabled) {
  const result = await postProxy(CONNECTION_PATH, 'POST', { enabled }, owner);
  if (!result.ok) throw new Error('Could not update ZoetiCoach sharing');
  connections.set(owner, { ...result.data, checkedAt: Date.now() });
  if (!result.data.enabled) clearZoetiCoachQueue(owner);
  return result.data;
}
