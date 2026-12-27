import { callLocalApi } from '@/lib/apiClient';
import { partnerAcceptPayload, partnerConnectionFromAccept } from '@/lib/followUpGates';

const LOCAL_PAIR_PREFIX = 'habuilt_partner_connection_';

/**
 * Generate a new invite using the device random number generator.
 */
export function generateRandomCode() {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const rand = Array.from(bytes, byte => chars[byte % chars.length]).join('');
  return `HAB-${rand}`;
}

const isGuestUser = (uid) => {
  if (typeof window === 'undefined') return false;
  return (localStorage.getItem('habuilt_guest_mode') === 'true' && uid === 'guest') || uid === 'guest';
};

/**
 * Get or create a pending invite code along with expiry metadata.
 */
export async function getOrCreateInviteDetails(userId) {
  if (!userId || isGuestUser(userId)) return { code: '', expiresAt: null, isExpired: false };
  const records = await callLocalApi(`/api/partner-connections?user_id=${encodeURIComponent(userId)}`);
  if (!Array.isArray(records)) throw new Error('Go online to load an invite.');
  const own = records.find(row => row.user_id === userId && row.status === 'pending' && row.invite_code && !row.is_expired);
  if (own) {
    return {
      code: own.invite_code,
      expiresAt: own.expires_at || null,
      isExpired: Boolean(own.is_expired),
    };
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = generateRandomCode();
    const created = await callLocalApi('/api/partner-connections', 'POST', {
      user_id: userId, invite_code: code,
    }, { returnError: true });
    if (created?.success && !created.guest) {
      const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
      return { code, expiresAt, isExpired: false };
    }
    if (created?.status !== 403 && created?.status !== 409) break;
  }
  throw new Error('Could not create an invite. Please try again.');
}

/**
 * Get or create an invite code for the current user.
 */
export async function getOrCreateInviteCode(userId) {
  const details = await getOrCreateInviteDetails(userId);
  return details.code;
}

/**
 * Cancel only the caller's pending invite code(s).
 */
export async function cancelPendingInvite(userId) {
  if (!userId || isGuestUser(userId)) return { success: false };
  const result = await callLocalApi('/api/partner-connections/cancel-invite', 'POST', {}, { returnError: true });
  if (!result?.success || result.guest) throw new Error('Could not cancel invite. Try again when online.');
  return result;
}

/**
 * Revoke previous pending invite(s) and create a fresh 7-day code.
 */
export async function regenerateInviteCode(userId) {
  await cancelPendingInvite(userId);
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = generateRandomCode();
    const created = await callLocalApi('/api/partner-connections', 'POST', {
      user_id: userId, invite_code: code,
    }, { returnError: true });
    if (created?.success && !created.guest) {
      return { code, expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(), isExpired: false };
    }
    if (created?.status !== 403 && created?.status !== 409) break;
  }
  throw new Error('Could not regenerate invite. Please try again.');
}

export async function getPartnerSignals() {
  return callLocalApi('/api/partner-signals', 'GET', null, { returnError: true });
}

export async function sendPartnerSignal(kind, code) {
  return callLocalApi('/api/partner-signals', 'POST', { kind, code }, { returnError: true });
}

export async function dismissPartnerSignal(id) {
  return callLocalApi(`/api/partner-signals/${encodeURIComponent(id)}/dismiss`, 'POST', {}, { returnError: true });
}

export async function getPartnerPreferences() {
  return callLocalApi('/api/partner-preferences', 'GET', null, { returnError: true });
}

export async function updatePartnerPreferences(partnerNudgesEnabled) {
  return callLocalApi('/api/partner-preferences', 'PATCH', {
    partner_nudges_enabled: Boolean(partnerNudgesEnabled),
  }, { returnError: true });
}

/**
 * Accept an invite code to pair with a partner.
 */
export async function pairWithInviteCode(currentUserId, rawCode, partnerAlias = '') {
  if (!currentUserId || !rawCode) {
    throw new Error('Both User ID and invite code are required.');
  }

  const cleanCode = rawCode.trim().toUpperCase();
  if (isGuestUser(currentUserId)) {
    throw new Error('An account is required.');
  }

  const accepted = await callLocalApi(
    '/api/partner-connections/accept',
    'POST',
    partnerAcceptPayload(cleanCode, partnerAlias || ''),
    { returnError: true },
  );
  const decision = partnerConnectionFromAccept({ isGuest: false, response: accepted });
  if (!decision.connected) {
    throw new Error(decision.message);
  }

  localStorage.setItem(`${LOCAL_PAIR_PREFIX}${currentUserId}`, JSON.stringify(decision.connection));
  return decision.connection;
}

/**
 * Retrieve active partner connection status
 */
export async function getPartnerConnection(userId) {
  if (!userId || isGuestUser(userId)) return null;

  const cached = localStorage.getItem(`${LOCAL_PAIR_PREFIX}${userId}`);
  let localConnection = null;
  if (cached) {
    try {
      localConnection = JSON.parse(cached);
    } catch (_) {}
  }
  const confirmedLocal = localConnection?.confirmed === true && localConnection?.status === 'connected'
    ? localConnection
    : null;

  try {
    const records = await callLocalApi(`/api/partner-connections?user_id=${encodeURIComponent(userId)}`, 'GET', null, { returnError: true });
    if (records && (records.offline || records.error)) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('habuilt:read-failed'));
      }
      return confirmedLocal;
    }
    if (Array.isArray(records)) {
      const connected = records.find((row) => row.status === 'connected' || row.status === 'accepted');
      if (connected) {
        const isHost = connected.user_id === userId;
        const connection = {
          user_id: userId,
          partner_user_id: isHost ? connected.partner_user_id : connected.user_id,
          invite_code: connected.invite_code,
          status: 'connected',
          alias: connected.alias || 'Partner',
          updated_at: connected.updated_at,
          confirmed: true,
        };
        localStorage.setItem(`${LOCAL_PAIR_PREFIX}${userId}`, JSON.stringify(connection));
        return connection;
      }
      localStorage.removeItem(`${LOCAL_PAIR_PREFIX}${userId}`);
      return null;
    }
  } catch (_) {}

  return confirmedLocal;
}

/**
 * Disconnect/Unpair partner
 */
export async function disconnectPartner(userId) {
  if (!userId) return;

  if (!isGuestUser(userId)) {
    const result = await callLocalApi('/api/partner-connections/revoke', 'POST', { user_id: userId }, { returnError: true });
    if (!result?.success || result.guest) throw new Error('Could not disconnect. Try again when online.');
  }
  localStorage.removeItem(`${LOCAL_PAIR_PREFIX}${userId}`);
}

/**
 * Subscribes to realtime updates on partner_connections.
 */
export function subscribeToPartnerConnection() {
  return { unsubscribe() {} };
}

/**
 * Today's kept / not-yet status for an accepted partner.
 * The response has no habit rows, and this client does not cache or rebuild them.
 */
export async function loadPartnerLiveMetrics(partnerUserId) {
  if (!partnerUserId || isGuestUser(partnerUserId)) {
    return { ok: false, date: null, status: null };
  }

  try {
    const data = await callLocalApi(
      `/api/partner-metrics?partner_user_id=${encodeURIComponent(partnerUserId)}`,
      'GET',
      null,
      { returnError: true },
    );
    if (data?.date && !data.error && !data.offline && (data.status === 'kept' || data.status === 'not_yet')) {
      return { ok: true, date: data.date, status: data.status };
    }
  } catch (e) {
    console.warn('[PartnerPairing] loadPartnerLiveMetrics online fetch warning:', e);
  }

  return { ok: false, date: null, status: null };
}

/**
 * Dynamically computes couple shared anchors and calculates live alignment %
 */
export function computeSharedAnchorsStatus(userHabits = [], partnerMetrics = null, isAshish = false, isJyoti = false, currentDay = 1) {
  const curDay = Number(currentDay) || 1;
  const partnerCompletedIds = new Set(partnerMetrics?.todayCompletedHabitIds || []);

  const isHabitCompletedByUser = (habitIds) => {
    const ids = Array.isArray(habitIds) ? habitIds : [habitIds];
    return (userHabits || []).some(h => {
      if (ids.includes(String(h.id))) {
        const cds = Array.isArray(h.completed_days) ? h.completed_days.map(Number) : [];
        return cds.includes(curDay);
      }
      return false;
    });
  };

  const isHabitCompletedByPartner = (habitIds) => {
    const ids = Array.isArray(habitIds) ? habitIds : [habitIds];
    return ids.some(id => partnerCompletedIds.has(String(id)));
  };

  const candidateHabits = (userHabits || []).filter(h => {
    const n = (h.name || '').toLowerCase();
    return n.includes('shared') || n.includes('walk') || n.includes('lunch') || n.includes('dinner') || n.includes('family');
  }).slice(0, 4);

  let rawAnchors = [];
  if (candidateHabits.length > 0) {
    rawAnchors = candidateHabits.map((h) => ({
      id: `custom-anchor-${h.id}`,
      time: 'Daily Shared',
      title: h.name,
      subtitle: h.hint || 'Shared commitment with your partner',
      badge: 'Shared Goal',
      userHabitIds: [String(h.id)],
      partnerHabitIds: [String(h.id)],
    }));
  } else {
    rawAnchors = [
      {
        id: 'anchor-generic-focus',
        time: 'Morning Focus',
        title: 'Daily Primary Anchor',
        subtitle: 'Synchronized morning execution and focus block',
        badge: 'Focus',
        userHabitIds: [(userHabits[0]?.id || '1')],
        partnerHabitIds: [(userHabits[0]?.id || '1')],
      }
    ];
  }

  const computedAnchors = rawAnchors.map(anchor => {
    const completedByUser = isHabitCompletedByUser(anchor.userHabitIds);
    const completedByPartner = isHabitCompletedByPartner(anchor.partnerHabitIds);
    const completedTogether = completedByUser && completedByPartner;

    return {
      ...anchor,
      completedByUser,
      completedByPartner,
      completedTogether,
    };
  });

  const total = computedAnchors.length;
  const completedTogetherCount = computedAnchors.filter(a => a.completedTogether).length;
  const userCompletedCount = computedAnchors.filter(a => a.completedByUser).length;
  const partnerCompletedCount = computedAnchors.filter(a => a.completedByPartner).length;

  const alignmentPercentage = total > 0 ? Math.round((completedTogetherCount / total) * 100) : 0;

  return {
    anchors: computedAnchors,
    totalAnchors: total,
    completedTogetherCount,
    userCompletedCount,
    partnerCompletedCount,
    alignmentPercentage,
  };
}
