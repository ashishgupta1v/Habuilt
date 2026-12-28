/**
 * Pure local-first helpers for Release R3 (Account -> Focus).
 * Zero second scores, zero health claims, zero network calls.
 */

export const FOCUS_TIMER_STORAGE_KEY = 'habuilt_focus_timer_state';
export const FOCUS_SESSIONS_STORAGE_KEY = 'habuilt_focus_sessions';
export const FOCUS_SETTLING_SCRIPT_KEY = 'habuilt_focus_settling_script';
export const FOCUS_MAX_SESSIONS = 120;
export const FOCUS_MAX_VOICE_SECONDS = 90;

export const CHALLENGE_OPTIONS = Object.freeze([
  { id: 'light', label: 'Too light' },
  { id: 'stretch', label: 'Good stretch' },
  { id: 'heavy', label: 'Too heavy' },
]);

export const ATTENTION_OPTIONS = Object.freeze([
  { id: 'scattered', label: 'Scattered' },
  { id: 'steady', label: 'Steady' },
  { id: 'absorbed', label: 'Absorbed' },
]);

export const CHALLENGE_LABELS = Object.freeze(
  Object.fromEntries(CHALLENGE_OPTIONS.map((opt) => [opt.id, opt.label])),
);

export const ATTENTION_LABELS = Object.freeze(
  Object.fromEntries(ATTENTION_OPTIONS.map((opt) => [opt.id, opt.label])),
);

export const TIME_OF_DAY_LABELS = Object.freeze({
  morning: 'Morning',
  midday: 'Midday',
  evening: 'Evening',
  night: 'Night',
});

export function labelForChallenge(id) {
  return CHALLENGE_LABELS[String(id || '').trim()] || String(id || '').trim();
}

export function labelForAttention(id) {
  return ATTENTION_LABELS[String(id || '').trim()] || String(id || '').trim();
}

export function formatTimeOfDaySummary(byTimeOfDay = {}) {
  const counts = byTimeOfDay && typeof byTimeOfDay === 'object' ? byTimeOfDay : {};
  return Object.entries(TIME_OF_DAY_LABELS)
    .map(([key, label]) => `${label} ${Number(counts[key]) || 0}`)
    .join(' · ');
}

export const SETTLING_PRESETS = Object.freeze([
  { id: '5', label: '5 → 1', count: 5, seconds: 15, hint: '~15 s' },
  { id: '10', label: '10 → 1', count: 10, seconds: 30, hint: '~30 s' },
  { id: '25', label: '25 → 1', count: 25, seconds: 75, hint: '~75 s' },
]);

export const DEFAULT_SETTLING_SCRIPT = Object.freeze({
  start: 'Sit comfortably, soften your jaw, and slowly count down from the number above. Return gently whenever your mind wanders.',
  exit: 'Open your eyes slowly, note one clear next step, and begin when you feel ready.',
});

const FEEL_FEEDBACK = Object.freeze({
  'light:scattered': 'Easy work with drifting focus — try trimming distractions or shrinking the block.',
  'light:steady': 'That felt comfortable — consider one slightly deeper step next time.',
  'light:absorbed': 'Smooth and easy — you can safely stretch this block by 5–10 minutes.',
  'stretch:scattered': 'Right level of challenge, noisy attention — try phone out of reach first.',
  'stretch:steady': 'Good stretch and steady attention — keep this pace for your next block.',
  'stretch:absorbed': 'Right challenge and absorbed focus — note what helped you start cleanly.',
  'heavy:scattered': 'Heavy task and scattered focus — break the first step into a 5-minute piece.',
  'heavy:steady': 'Challenging block held steadily — take a real break before starting again.',
  'heavy:absorbed': 'Deep effort on a hard task — rest well and avoid stacking another heavy block.',
});

export function describeFeelCheckFeedback(challengeTag, attentionTag) {
  const c = String(challengeTag || '').trim();
  const a = String(attentionTag || '').trim();
  return FEEL_FEEDBACK[`${c}:${a}`] || '';
}

export function timeOfDayBucket(dateObj = new Date()) {
  const h = dateObj instanceof Date ? dateObj.getHours() : new Date().getHours();
  if (h < 12) return 'morning';
  if (h < 17) return 'midday';
  if (h < 21) return 'evening';
  return 'night';
}

export function formatIsoDayLocal(dateObj = new Date()) {
  const d = dateObj instanceof Date ? dateObj : new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function serializeTimerState(state) {
  if (!state || typeof state !== 'object') return null;
  const targetMin = Number(state.targetMin);
  if (!Number.isFinite(targetMin) || targetMin <= 0) return null;
  return {
    targetMin: Math.min(300, Math.max(1, targetMin)),
    startedAt: typeof state.startedAt === 'number' && Number.isFinite(state.startedAt) ? state.startedAt : null,
    elapsedBeforePause: Math.max(0, Number(state.elapsedBeforePause) || 0),
    linkedHabitId: state.linkedHabitId ? String(state.linkedHabitId).slice(0, 120) : null,
    running: Boolean(state.running),
    isBreak: Boolean(state.isBreak),
    _autoCompleted: Boolean(state._autoCompleted),
    goalText: String(state.goalText || '').trim().slice(0, 120),
    ritualLine: String(state.ritualLine || '').trim().slice(0, 120),
    hideCountdown: Boolean(state.hideCountdown),
    sessionId: state.sessionId ? String(state.sessionId).slice(0, 80) : null,
    expiredOnReload: Boolean(state.expiredOnReload),
  };
}

/**
 * Reconcile a saved timer against current wall-clock time.
 * If the timer expired while closed, returns a silently completed state
 * (running: false, _autoCompleted: true, expiredOnReload: true).
 */
export function reconcilePersistedTimer(raw, nowMs = Date.now()) {
  const clean = serializeTimerState(raw);
  if (!clean) return null;
  const totalSec = clean.targetMin * 60;
  if (clean.running && clean.startedAt !== null) {
    const elapsed = clean.elapsedBeforePause + Math.max(0, Math.floor((nowMs - clean.startedAt) / 1000));
    if (elapsed >= totalSec) {
      return {
        ...clean,
        running: false,
        startedAt: null,
        elapsedBeforePause: totalSec,
        _autoCompleted: true,
        expiredOnReload: true,
      };
    }
    return clean;
  }
  if (clean.elapsedBeforePause >= totalSec) {
    return {
      ...clean,
      running: false,
      startedAt: null,
      elapsedBeforePause: totalSec,
      _autoCompleted: true,
    };
  }
  return clean;
}

export function createFocusSessionRecord({
  id = '',
  dateObj = new Date(),
  habitId = null,
  goalText = '',
  plannedMin = 25,
  actualMin = 0,
  completed = false,
  challengeTag = null,
  attentionTag = null,
} = {}) {
  const safeDate = dateObj instanceof Date && Number.isFinite(dateObj.getTime()) ? dateObj : new Date();
  const validChallenge = ['light', 'stretch', 'heavy'].includes(challengeTag) ? challengeTag : null;
  const validAttention = ['scattered', 'steady', 'absorbed'].includes(attentionTag) ? attentionTag : null;
  return {
    id: String(id || `fs-${safeDate.getTime()}-${Math.random().toString(36).slice(2, 7)}`).slice(0, 80),
    date: formatIsoDayLocal(safeDate),
    timeOfDay: timeOfDayBucket(safeDate),
    habitId: habitId ? String(habitId).slice(0, 120) : null,
    goalText: String(goalText || '').trim().slice(0, 120),
    plannedMin: Math.max(1, Math.min(300, Math.round(Number(plannedMin) || 25))),
    actualMin: Math.max(0, Math.min(300, Math.round((Number(actualMin) || 0) * 10) / 10)),
    completed: Boolean(completed),
    challengeTag: validChallenge,
    attentionTag: validAttention,
  };
}

export function readFocusSessions(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(FOCUS_SESSIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, FOCUS_MAX_SESSIONS) : [];
  } catch {
    return [];
  }
}

export function writeFocusSessions(sessions, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return false;
  try {
    const capped = (Array.isArray(sessions) ? sessions : []).slice(0, FOCUS_MAX_SESSIONS);
    storage.setItem(FOCUS_SESSIONS_STORAGE_KEY, JSON.stringify(capped));
    return true;
  } catch {
    return false;
  }
}

export function appendFocusSession(session, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  const existing = readFocusSessions(storage);
  const next = [session, ...existing.filter((item) => item?.id !== session.id)].slice(0, FOCUS_MAX_SESSIONS);
  writeFocusSessions(next, storage);
  return next;
}

export function updateFocusSessionFeelCheck(
  sessionId,
  { challengeTag = null, attentionTag = null } = {},
  storage = typeof localStorage !== 'undefined' ? localStorage : null,
) {
  const target = String(sessionId || '');
  if (!target) return readFocusSessions(storage);
  const validChallenge = ['light', 'stretch', 'heavy'].includes(challengeTag) ? challengeTag : null;
  const validAttention = ['scattered', 'steady', 'absorbed'].includes(attentionTag) ? attentionTag : null;
  const next = readFocusSessions(storage).map((item) => (
    String(item?.id) === target
      ? { ...item, challengeTag: validChallenge, attentionTag: validAttention }
      : item
  ));
  writeFocusSessions(next, storage);
  return next;
}

/**
 * Calm aggregate summary from logged Feel Checks (>=5 threshold).
 * Never synthesizes health, energy, HRV, or stress scores.
 */
export function buildFocusPatternSummary(sessions = []) {
  const withFeel = (Array.isArray(sessions) ? sessions : []).filter(
    (s) => s && (s.challengeTag || s.attentionTag),
  );
  if (withFeel.length < 5) {
    return {
      ready: false,
      count: withFeel.length,
      byTimeOfDay: { morning: 0, midday: 0, evening: 0, night: 0 },
      topChallenge: null,
      topAttention: null,
      disclaimer: 'From your own session check-ins. No estimated health or energy scores.',
    };
  }
  const byTimeOfDay = { morning: 0, midday: 0, evening: 0, night: 0 };
  const challengeCounts = {};
  const attentionCounts = {};
  for (const s of withFeel) {
    const tod = ['morning', 'midday', 'evening', 'night'].includes(s.timeOfDay) ? s.timeOfDay : 'midday';
    byTimeOfDay[tod] += 1;
    if (s.challengeTag) challengeCounts[s.challengeTag] = (challengeCounts[s.challengeTag] || 0) + 1;
    if (s.attentionTag) attentionCounts[s.attentionTag] = (attentionCounts[s.attentionTag] || 0) + 1;
  }
  const pickTop = (counts) => {
    const entries = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    return entries.length ? entries[0][0] : null;
  };
  return {
    ready: true,
    count: withFeel.length,
    byTimeOfDay,
    topChallenge: pickTop(challengeCounts),
    topAttention: pickTop(attentionCounts),
    disclaimer: 'From your own session check-ins. No estimated health or energy scores.',
  };
}
