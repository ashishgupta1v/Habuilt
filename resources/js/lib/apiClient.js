import { dispatchZoetiCoachEvent } from './zoetiCoachBridge.js';
import { syncEngine, enqueueOfflineMutation, flushOfflineMutationQueue } from './syncEngine.js';
import { isRetryableAccountId } from './syncQueuePolicy.js';
import { apiUrl, getMemoryAccessToken, getMemoryUser, isNativeApp, purgeLegacyAuthStorage, restoreBrowserSession } from './browserSession.js';
import { settingsReadFromBody } from './followUpGates.js';
import { CHECK_IN_REJECTED_EVENT, CHECK_IN_SAVED_EVENT, classifyCheckInWrite } from './checkInWrite.js';

purgeLegacyAuthStorage();

const collectAccountIds = (endpoint, body) => {
  const ids = [];
  if (body && typeof body === 'object') {
    for (const key of ['user_id', 'userId', 'partner_user_id']) {
      if (body[key] !== undefined && body[key] !== null && String(body[key]) !== '') {
        ids.push(String(body[key]));
      }
    }
  }
  if (typeof endpoint === 'string') {
    try {
      const url = new URL(endpoint, 'http://habuilt.local');
      for (const key of ['user_id', 'partner_user_id']) {
        const value = url.searchParams.get(key);
        if (value) ids.push(value);
      }
    } catch {}
  }
  return ids;
};

export const callLocalApi = async (endpoint, method = 'GET', body = null, options = null) => {
  if (typeof window === 'undefined') return null;
  const returnError = Boolean(options && options.returnError);
  if (options?.expectedUserId && getMemoryUser()?.id !== options.expectedUserId) {
    return { success: false, status: 401 };
  }

  // Guest and other non-account ids stay on this device.
  if (collectAccountIds(endpoint, body).some((id) => !isRetryableAccountId(id))) {
    return { success: true, guest: true };
  }

  try {
    const opts = {
      method,
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        ...(options?.headers || {}),
      },
    };

    const token = getMemoryAccessToken();
    if (token) {
      opts.headers.Authorization = `Bearer ${token}`;
    }
    opts.credentials = isNativeApp() ? 'omit' : 'same-origin';
    if (options?.signal) opts.signal = options.signal;

    if (body) {
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(apiUrl(endpoint), opts);
    if (res.status === 401 && !(options && options.retried)) {
      const restored = await restoreBrowserSession();
      if (restored && getMemoryAccessToken()) {
        return callLocalApi(endpoint, method, body, { ...(options || {}), retried: true });
      }
    }
    if (!res.ok) {
      if (returnError) {
        try {
          const parsed = await res.json();
          if (parsed && typeof parsed === 'object') return { ...parsed, status: res.status };
        } catch { /* the status is still useful */ }
        return { success: false, error: `HTTP ${res.status}`, status: res.status };
      }
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } catch (err) {
    console.warn(`[Local KVM API] ${method} ${endpoint} note:`, err.message);
    if (returnError) {
      return { success: false, error: 'offline', offline: true };
    }
    return null;
  }
};

/**
 * Permanently purge user account and all personal data.
 * Complies with Apple App Store Guideline 5.1.1(v) & GDPR Right to Erasure.
 */
export const purgeUserAccount = async (userId, options = null) => {
  if (!isRetryableAccountId(typeof userId === 'string' ? userId : '')) {
    return { success: false, guest: true };
  }
  try {
    const stepUpToken = typeof options?.stepUpToken === 'string' ? options.stepUpToken.trim() : '';
    const body = stepUpToken ? { user_id: userId, step_up_token: stepUpToken } : { user_id: userId };
    const headers = stepUpToken ? { 'X-Habuilt-Step-Up': stepUpToken } : undefined;
    const res = await callLocalApi('/api/user-account', 'DELETE', body, { returnError: true, headers });
    if (!res || res.success !== true) {
      return {
        success: false,
        code: typeof res?.code === 'string' ? res.code : undefined,
        status: res?.status,
        error: res?.error || 'Account data was not deleted.',
      };
    }
    return res;
  } catch (e) {
    console.error('[PurgeAccount] Error:', e);
    return { success: false, error: 'Account data was not deleted.' };
  }
};

// Cross-tab broadcast channel for instant zero-latency UI synchronization
const tabSyncChannel = typeof window !== 'undefined' && window.BroadcastChannel
  ? new BroadcastChannel('habuilt-local-sync-channel')
  : null;

// ═══════════════════════════════════════════════════════════════════════════════
// 1. ATOMIC ROW-LEVEL CHECK-IN LEDGER (Hostinger KVM 2 PostgreSQL)
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Inserts a habit check-in record into the normalized ledger.
 */
export const recordHabitCheckIn = async ({
  userId,
  habitId,
  habitName = '',
  monthKey,
  day,
  completedOn,
  canonicalKey = '',
  source = 'web',
  recordedAt = null,
  progressValue = null,
  completionTier = null,
}, skipQueue = false) => {
  if (!userId || !habitId || !monthKey || !day) return false;

  const dateStr = completedOn || `${monthKey}-${String(day).padStart(2, '0')}`;
  const coachRecordedAt = recordedAt || (skipQueue ? null : new Date().toISOString());

  // Guest check-ins stay on this device. The server uses the bearer subject, not a client user id.
  if (!isRetryableAccountId(String(userId))) {
    return true;
  }

  const body = {
    user_id: userId,
    habit_id: String(habitId),
    habit_name: habitName,
    month_key: monthKey,
    day: Number(day),
    completed_on: dateStr,
    canonical_key: canonicalKey || null,
    source: source,
  };
  if (progressValue !== null && progressValue !== undefined && Number.isFinite(Number(progressValue))) {
    body.progress_value = Number(progressValue);
  }
  if (completionTier === 'partial' || completionTier === 'floor' || completionTier === 'full') {
    body.completion_tier = completionTier;
  }

  const localRes = await callLocalApi('/api/habits/check-ins', 'POST', body, { returnError: true });

  if (classifyCheckInWrite(localRes) === 'rejected') {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CHECK_IN_REJECTED_EVENT, {
        detail: {
          userId,
          habitId: String(habitId),
          monthKey,
          day: Number(day),
          error: localRes?.error || 'Unknown habit',
        },
      }));
    }
    return { rejected: true, error: localRes?.error || 'Unknown habit' };
  }

  if (localRes?.guest) {
    return true;
  }

  if (localRes && localRes.success) {
    const resolvedTier = localRes.completion_tier || completionTier || 'full';
    const isKept = resolvedTier !== 'partial';
    window.dispatchEvent(new CustomEvent(CHECK_IN_SAVED_EVENT, {
      detail: {
        userId,
        habitId,
        monthKey,
        day,
        kept: isKept,
        points: localRes.points,
        completionTier: resolvedTier,
        progressValue: localRes.progress_value ?? (progressValue !== null ? Number(progressValue) : null),
        targetValue: localRes.target_value ?? null,
        unit: localRes.unit ?? null,
      },
    }));
    if (tabSyncChannel) {
      tabSyncChannel.postMessage({ type: 'CHECKINS_CHANGED' });
    }

    if (coachRecordedAt && isKept) void dispatchZoetiCoachEvent({
      externalParticipantId: userId,
      eventType: 'habit_completed',
      eventValue: habitName,
      habitId: habitId,
      occurredAt: dateStr,
      recordedAt: coachRecordedAt,
      source: source,
    }).catch(() => {});

    return true;
  }

  // The Laravel API is the only writer. A failure stays in the offline queue.
  if (!skipQueue) {
    enqueueOfflineMutation('INSERT', {
      userId,
      habitId: String(habitId),
      habitName,
      monthKey,
      day: Number(day),
      completedOn: dateStr,
      canonicalKey,
      source,
      recordedAt: coachRecordedAt,
      ...(progressValue !== null && progressValue !== undefined ? { progressValue: Number(progressValue) } : {}),
      ...(completionTier ? { completionTier } : {}),
    });
  }
  return false;
};

/**
 * Removes a habit check-in record from the normalized ledger.
 */
export const removeHabitCheckIn = async ({ userId, habitId, monthKey, day, recordedAt = null }, skipQueue = false) => {
  if (!userId || !habitId || !monthKey || !day) return false;
  const coachRecordedAt = recordedAt || (skipQueue ? null : new Date().toISOString());

  if (!isRetryableAccountId(String(userId))) {
    return true;
  }

  const localRes = await callLocalApi('/api/habits/check-ins', 'DELETE', {
    user_id: userId,
    habit_id: String(habitId),
    month_key: monthKey,
    day: Number(day),
  });

  if (localRes?.guest) {
    return true;
  }

  if (localRes && localRes.success) {
    window.dispatchEvent(new CustomEvent(CHECK_IN_SAVED_EVENT, {
      detail: { userId, habitId, monthKey, day, kept: false },
    }));
    if (tabSyncChannel) {
      tabSyncChannel.postMessage({ type: 'CHECKINS_CHANGED' });
    }

    if (coachRecordedAt) void dispatchZoetiCoachEvent({
      externalParticipantId: userId,
      eventType: 'habit_unmarked',
      eventValue: String(habitId),
      habitId: habitId,
      occurredAt: `${monthKey}-${String(day).padStart(2, '0')}`,
      recordedAt: coachRecordedAt,
      source: 'web',
    }).catch(() => {});

    return true;
  }

  if (!skipQueue) {
    enqueueOfflineMutation('DELETE', {
      userId,
      habitId: String(habitId),
      monthKey,
      day: Number(day),
      recordedAt: coachRecordedAt,
    });
  }
  return false;
};

/**
 * Fetches all normalized check-ins for a user in a specific month.
 */
export const loadMonthCheckIns = async (userId, monthKey) => {
  if (!userId || !monthKey) return [];
  if (!isRetryableAccountId(String(userId))) return [];

  const localData = await callLocalApi(`/api/habits/check-ins?month_key=${encodeURIComponent(monthKey)}`);
  if (Array.isArray(localData)) {
    return localData;
  }

  return null;
};

/**
 * Fetches all check-ins across all months for a user (lifetime analytics & streaks).
 */
export const loadAllCheckIns = async (userId) => {
  if (!userId) return [];
  if (!isRetryableAccountId(String(userId))) return [];

  const localData = await callLocalApi('/api/habits/check-ins');
  if (Array.isArray(localData)) {
    return localData;
  }

  return [];
};

// ═══════════════════════════════════════════════════════════════════════════════
// 2. USER SETTINGS & REVIEWS STORE (Hostinger KVM 2 PostgreSQL)
// ═══════════════════════════════════════════════════════════════════════════════

export const saveUserSettings = async (userId, settingsPayload) => {
  if (!userId) return { success: false };
  if (!isRetryableAccountId(String(userId))) return { success: true, guest: true };

  const source = settingsPayload && typeof settingsPayload === 'object' ? settingsPayload : {};
  const body = {};
  if (Object.prototype.hasOwnProperty.call(source, 'custom_habits')) {
    body.custom_habits = source.custom_habits;
  }
  if (Object.prototype.hasOwnProperty.call(source, 'weekly_reviews')) {
    body.weekly_reviews = source.weekly_reviews;
  }
  if (Object.prototype.hasOwnProperty.call(source, 'expected_updated_at')) {
    body.expected_updated_at = source.expected_updated_at;
  }

  const localRes = await callLocalApi('/api/user-settings', 'POST', body, { returnError: true });
  if (!localRes) return { success: false, offline: true };
  return localRes;
};

export const loadUserSettings = async (userId) => {
  if (!userId) return null;

  const localData = await callLocalApi(`/api/user-settings?user_id=${encodeURIComponent(userId)}`, 'GET', null, { returnError: true });
  if (localData == null) return settingsReadFromBody(null);
  if (localData.offline || localData.error || (localData.status && localData.status >= 400)) {
    return { error: true, offline: true };
  }
  return localData;
};

// ═══════════════════════════════════════════════════════════════════════════════
// 3. Cross-tab refresh. Fetch account data with each tab's authenticated session.
// ═══════════════════════════════════════════════════════════════════════════════

export const subscribeToHabitCheckIns = (userId, reload) => {
  const listener = (event) => {
    if (event.data?.type === 'CHECKINS_CHANGED' || event.data?.type === 'CHECKIN_MUTATION') reload();
  };
  if (userId) tabSyncChannel?.addEventListener('message', listener);
  return { unsubscribe: () => tabSyncChannel?.removeEventListener('message', listener) };
};

// ═══════════════════════════════════════════════════════════════════════════════
// 4. OFFLINE QUEUE & SYNC ENGINE BRIDGE
// ═══════════════════════════════════════════════════════════════════════════════

syncEngine.registerExecutor('INSERT', async (payload) => {
  return await recordHabitCheckIn(payload, true /* skipQueue to prevent re-enqueue loop */);
});

syncEngine.registerExecutor('DELETE', async (payload) => {
  return await removeHabitCheckIn(payload, true /* skipQueue to prevent re-enqueue loop */);
});

export const queueOfflineAction = (action) => {
  if (!action || !action.type) return;
  enqueueOfflineMutation(action.type, action.payload);
};

export const flushOfflineQueue = async () => {
  return await flushOfflineMutationQueue();
};

// ═══════════════════════════════════════════════════════════════════════════════
// 5. USER BIOMARKERS & WELLNESS LOGS (Hostinger KVM 2 PostgreSQL)
// ═══════════════════════════════════════════════════════════════════════════════

export const saveUserBiomarker = async ({
  userId,
  logDate,
  stiffnessMinutes = 0,
  hydrationMl = 0,
  energyLevel = null,
  sleepHours = 0,
  notes = '',
}) => {
  if (!userId || !logDate) return false;

  const payload = {
    user_id: userId,
    log_date: logDate,
    stiffness_minutes: Number(stiffnessMinutes) || 0,
    hydration_ml: Number(hydrationMl) || 0,
    energy_level: energyLevel ? Number(energyLevel) : null,
    sleep_hours: Number(sleepHours) || 0,
    notes: notes || null,
  };

  const localRes = await callLocalApi('/api/user-biomarkers', 'POST', payload);
  return Boolean(localRes && localRes.success);
};

export const loadUserBiomarkers = async (userId, limit = 30) => {
  if (!userId) return [];

  const localData = await callLocalApi(`/api/user-biomarkers?user_id=${encodeURIComponent(userId)}`, 'GET', null, { returnError: true });
  if (Array.isArray(localData)) return localData;
  return { error: true, offline: true };
};

export const loadLatestBiomarker = async (userId, logDate) => {
  if (!userId || !logDate) return null;

  const localData = await callLocalApi(
    `/api/user-biomarkers?user_id=${encodeURIComponent(userId)}&latest=true`,
    'GET',
    null,
    { returnError: true },
  );
  if (!localData) return null;
  if (localData.offline || localData.error || (localData.status && localData.status >= 400)) {
    return { error: true, offline: true };
  }
  return localData;
};
