import { isHabitScheduledOnDate, scheduleDateKey } from './habitSchedule.js';
import { readHabitSchedule } from './habitEditing.js';

const BYDAY_CODES = {
  1: 'MO',
  2: 'TU',
  3: 'WE',
  4: 'TH',
  5: 'FR',
  6: 'SA',
  7: 'SU',
};

const DAY_NAMES = {
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
  7: 'Sun',
};

const PHASE_LABELS = {
  morning: 'Morning',
  afternoon: 'Midday',
  midday: 'Midday',
  evening: 'Evening',
  anytime: 'Anytime',
};

export function resolveCalendarTimeZone(preferredTimeZone = '') {
  const candidate = String(preferredTimeZone || '').trim();
  if (candidate) {
    try {
      Intl.DateTimeFormat(undefined, { timeZone: candidate });
      return candidate;
    } catch {
      // Fall through to device timezone.
    }
  }
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (resolved) return resolved;
  } catch {
    // Environment has no Intl timezone info.
  }
  return 'UTC';
}

function parseClockMinutes(clock) {
  const match = String(clock || '').trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function formatClockFromMinutes(totalMins) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMins)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatDurationLabel(minutes) {
  const mins = Math.max(15, Math.round(minutes));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

function parseDateKey(dateKey) {
  const match = String(dateKey || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return new Date();
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function cleanCalendarHabitName(rawName) {
  const stripped = String(rawName || '').replace(/^\d{1,2}:\d{2}\s*/, '').trim();
  return stripped || String(rawName || '').trim() || 'Habit';
}

export function habitRrule(habit) {
  const { type, days } = readHabitSchedule(habit);
  if (type === 'all') return 'RRULE:FREQ=DAILY';
  const codes = days.map(day => BYDAY_CODES[day]).filter(Boolean);
  if (!codes.length) return '';
  return `RRULE:FREQ=WEEKLY;BYDAY=${codes.join(',')}`;
}

export function habitScheduleSummary(habit) {
  const { type, days } = readHabitSchedule(habit);
  if (type === 'all') return 'Every day';
  if (type === 'weekdays') return 'Weekdays';
  if (type === 'weekends') return 'Weekends';
  const names = days.map(day => DAY_NAMES[day]).filter(Boolean);
  return names.length ? names.join(', ') : 'Custom schedule';
}

function firstActiveDateKey(habit, todayKey) {
  const today = parseDateKey(todayKey);
  const paused = String(habit?.pausedUntil || '').trim();
  const base = /^\d{4}-\d{2}-\d{2}$/.test(paused) && paused > scheduleDateKey(today)
    ? parseDateKey(paused)
    : today;

  for (let offset = 0; offset < 14; offset += 1) {
    const candidate = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset);
    if (isHabitScheduledOnDate(habit, candidate)) {
      return scheduleDateKey(candidate);
    }
  }
  return scheduleDateKey(base);
}

export function buildCalendarBlocks({ habits = [], timeScheduleMap = {}, todayKey = '' } = {}) {
  const referenceDateKey = /^\d{4}-\d{2}-\d{2}$/.test(String(todayKey || '').trim())
    ? String(todayKey).trim()
    : scheduleDateKey(new Date());

  const blocks = [];
  for (const habit of Array.isArray(habits) ? habits : []) {
    if (!habit || !habit.id || habit.archived) continue;
    const mapped = timeScheduleMap?.[habit.id] || null;
    const nameClockMatch = String(habit.name || '').trim().match(/^(\d{1,2}:\d{2})/);
    const rawStart = habit.startTime || mapped?.start || (parseClockMinutes(habit.time) !== null ? habit.time : '') || nameClockMatch?.[1] || '';
    const startMins = parseClockMinutes(rawStart);
    if (startMins === null) continue;

    const rawEnd = habit.endTime || mapped?.end || '';
    const parsedEnd = parseClockMinutes(rawEnd);
    const durationMins = parsedEnd !== null && parsedEnd > startMins ? parsedEnd - startMins : 30;
    const endMins = Math.min(23 * 60 + 59, startMins + durationMins);

    const startTime = formatClockFromMinutes(startMins);
    const endTime = formatClockFromMinutes(endMins);
    const slotKey = String(habit.timeSlot || habit.slot || '').toLowerCase();
    const phaseLabel = PHASE_LABELS[slotKey] || (startMins < 12 * 60 ? 'Morning' : startMins < 17 * 60 ? 'Midday' : 'Evening');
    const rrule = habitRrule(habit);
    if (!rrule) continue;

    const pausedUntil = /^\d{4}-\d{2}-\d{2}$/.test(String(habit.pausedUntil || '').trim())
      && String(habit.pausedUntil).trim() > referenceDateKey
      ? String(habit.pausedUntil).trim()
      : '';

    blocks.push({
      id: String(habit.id),
      title: cleanCalendarHabitName(habit.name),
      startTime,
      endTime,
      startMins,
      duration: formatDurationLabel(endMins - startMins),
      phase: phaseLabel,
      scheduleSummary: habitScheduleSummary(habit),
      rrule,
      startDateKey: firstActiveDateKey(habit, referenceDateKey),
      pausedUntil,
      description: String(habit.hint || habit.instruction || habit.description || '').trim() || `Scheduled in Habuilt (${habitScheduleSummary(habit)}).`,
    });
  }

  return blocks.sort((left, right) => left.startMins - right.startMins || left.title.localeCompare(right.title));
}

export function escapeIcsText(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function toIcsDateTime(dateKey, clock) {
  return `${String(dateKey).replace(/-/g, '')}T${String(clock).replace(':', '')}00`;
}

export function buildHabitsIcs({ blocks = [], timeZone = 'UTC', dtStampDate = '' } = {}) {
  const safeZone = resolveCalendarTimeZone(timeZone);
  const stamp = /^\d{4}-\d{2}-\d{2}$/.test(dtStampDate)
    ? `${dtStampDate.replace(/-/g, '')}T000000Z`
    : `${scheduleDateKey(new Date()).replace(/-/g, '')}T000000Z`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Habuilt//Schedule Export//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Habuilt Habits',
    `X-WR-TIMEZONE:${escapeIcsText(safeZone)}`,
  ];

  for (const block of blocks) {
    const startVal = toIcsDateTime(block.startDateKey, block.startTime);
    const endVal = toIcsDateTime(block.startDateKey, block.endTime);
    const safeId = String(block.id).replace(/[^a-zA-Z0-9._-]/g, '-');
    lines.push(
      'BEGIN:VEVENT',
      `UID:habuilt-${safeId}@habuilt.com`,
      `DTSTAMP:${stamp}`,
      `DTSTART;TZID=${escapeIcsText(safeZone)}:${startVal}`,
      `DTEND;TZID=${escapeIcsText(safeZone)}:${endVal}`,
    );
    if (block.rrule) {
      lines.push(block.rrule);
    }
    lines.push(
      `SUMMARY:${escapeIcsText(block.title)}`,
      `DESCRIPTION:${escapeIcsText(block.description)}`,
      'STATUS:CONFIRMED',
      'BEGIN:VALARM',
      'TRIGGER:-PT10M',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(`${block.title} starts in 10 minutes.`)}`,
      'END:VALARM',
      'END:VEVENT',
    );
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

export function buildGoogleCalendarUrl(block, timeZone) {
  const safeZone = resolveCalendarTimeZone(timeZone);
  const startStr = toIcsDateTime(block.startDateKey, block.startTime);
  const endStr = toIcsDateTime(block.startDateKey, block.endTime);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: block.title,
    details: `${block.description}\n\nScheduled in Habuilt (${block.scheduleSummary}).`,
    dates: `${startStr}/${endStr}`,
    ctz: safeZone,
  });
  if (block.rrule) {
    params.set('recur', block.rrule);
  }
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildOutlookCalendarUrl(block) {
  const params = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject: block.title,
    body: `${block.description}\n\nScheduled in Habuilt (${block.scheduleSummary}).`,
    startdt: `${block.startDateKey}T${block.startTime}:00`,
    enddt: `${block.startDateKey}T${block.endTime}:00`,
  });
  return `https://outlook.live.com/calendar/0/deeplink/compose?${params.toString()}`;
}
