export const REMINDER_OFFSET_OPTIONS = Object.freeze([
  { minutes: 0, label: 'At start' },
  { minutes: 5, label: '5 min before' },
  { minutes: 10, label: '10 min before' },
  { minutes: 15, label: '15 min before' },
]);

const VALID_OFFSETS = new Set(REMINDER_OFFSET_OPTIONS.map((opt) => opt.minutes));

export function defaultReminderPreferences() {
  return {
    leadMinutes: 0,
    quietEnabled: false,
    quietStart: '22:00',
    quietEnd: '06:00',
    hideHabitNames: false,
  };
}

export function normalizeClock(value, fallback) {
  const clock = typeof value === 'string' ? value.trim() : '';
  const match = clock.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!match) return fallback;
  return `${String(Number(match[1])).padStart(2, '0')}:${match[2]}`;
}

export function parseClockMinutes(clock) {
  if (typeof clock !== 'string') return null;
  const match = clock.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function normalizeReminderPreferences(raw) {
  const defaults = defaultReminderPreferences();
  if (!raw || typeof raw !== 'object') return defaults;
  const lead = Number(raw.leadMinutes);
  return {
    leadMinutes: VALID_OFFSETS.has(lead) ? lead : 0,
    quietEnabled: Boolean(raw.quietEnabled),
    quietStart: normalizeClock(raw.quietStart, defaults.quietStart),
    quietEnd: normalizeClock(raw.quietEnd, defaults.quietEnd),
    hideHabitNames: Boolean(raw.hideHabitNames),
  };
}

export function normalizeHabitReminderMode(habit) {
  if (habit?.reminderMuted === true) return 'mute';
  if (habit?.reminderOffsetMinutes == null || habit.reminderOffsetMinutes === '') return 'default';
  const offset = Number(habit?.reminderOffsetMinutes);
  if (Number.isInteger(offset) && VALID_OFFSETS.has(offset)) {
    return String(offset);
  }
  return 'default';
}

export function applyHabitReminderMode(habitPayload, mode) {
  const next = { ...habitPayload };
  if (mode === 'mute') {
    next.reminderMuted = true;
    next.reminderOffsetMinutes = null;
    return next;
  }
  if (mode === 'default') {
    next.reminderMuted = false;
    next.reminderOffsetMinutes = null;
    return next;
  }
  const mins = Number(mode);
  next.reminderMuted = false;
  next.reminderOffsetMinutes = VALID_OFFSETS.has(mins) ? mins : null;
  return next;
}

export function effectiveHabitOffsetMinutes(habit, prefs) {
  if (habit?.reminderMuted === true) return null;
  const override = habit?.reminderOffsetMinutes;
  if (override !== null && override !== undefined && override !== '') {
    const num = Number(override);
    if (VALID_OFFSETS.has(num)) return num;
  }
  const base = Number(prefs?.leadMinutes ?? 0);
  return VALID_OFFSETS.has(base) ? base : 0;
}

export function isMinuteInQuietHours(minuteOfDay, quietEnabled, quietStart, quietEnd) {
  if (!quietEnabled) return false;
  const startMins = parseClockMinutes(quietStart);
  const endMins = parseClockMinutes(quietEnd);
  if (startMins === null || endMins === null || startMins === endMins) return false;
  if (startMins < endMins) {
    return minuteOfDay >= startMins && minuteOfDay < endMins;
  }
  return minuteOfDay >= startMins || minuteOfDay < endMins;
}

export function isTimestampInQuietHours(timestampMs, prefs) {
  if (!prefs?.quietEnabled) return false;
  const at = new Date(timestampMs);
  if (Number.isNaN(at.getTime())) return false;
  const minuteOfDay = at.getHours() * 60 + at.getMinutes();
  return isMinuteInQuietHours(minuteOfDay, true, prefs.quietStart, prefs.quietEnd);
}

export function scheduleAlertWithOffset(startClock, dayDate, offsetMinutes) {
  const startMins = parseClockMinutes(startClock);
  if (startMins === null || !(dayDate instanceof Date) || Number.isNaN(dayDate.getTime())) return null;
  const offset = VALID_OFFSETS.has(Number(offsetMinutes)) ? Number(offsetMinutes) : 0;
  const startDate = new Date(
    dayDate.getFullYear(),
    dayDate.getMonth(),
    dayDate.getDate(),
    Math.floor(startMins / 60),
    startMins % 60,
    0,
    0,
  );
  const at = new Date(startDate.getTime() - offset * 60000);
  return {
    at,
    triggerTimestamp: at.getTime(),
    leadMinutes: offset,
    startTime: normalizeClock(startClock, '00:00'),
  };
}

export function formatReminderCopy({ habitName, startTime, leadMinutes = 0, snoozed = false, hideHabitNames = false }) {
  const cleanName = String(habitName || 'Habit').trim() || 'Habit';
  const time = typeof startTime === 'string' ? startTime.trim() : '';
  const visibleName = hideHabitNames ? 'Scheduled habit' : cleanName;
  const title = time ? `${visibleName} at ${time}` : visibleName;
  const body = snoozed
    ? 'Snoozed reminder.'
    : leadMinutes > 0
      ? `Starts in ${leadMinutes} min.`
      : 'Starts now.';
  return { title, body, visibleName };
}

export function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const output = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    output[i] = rawData.charCodeAt(i);
  }
  return output;
}

export function detectBrowserDeviceLabel(userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '') {
  const ua = String(userAgent || '');
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Firefox\//.test(ua)
      ? 'Firefox'
      : /Chrome\/|CriOS\//.test(ua)
        ? 'Chrome'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Browser';
  const platform = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua)
      ? 'iPhone/iPad'
      : /Windows/i.test(ua)
        ? 'Windows'
        : /Macintosh|Mac OS/i.test(ua)
          ? 'Mac'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Device';
  return `${browser} on ${platform}`;
}
