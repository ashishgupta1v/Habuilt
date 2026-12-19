import { habitWeeklyTarget, isHabitScheduledOnDate, isIsoDateKey, scheduleDateKey } from './habitSchedule.js';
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
  const clamped = Math.round(totalMins) % 1440;
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatDurationLabel(minutes) {
  const mins = Math.round(minutes);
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

function addDays(dateKey, days) {
  const date = parseDateKey(dateKey);
  date.setDate(date.getDate() + days);
  return scheduleDateKey(date);
}

export function cleanCalendarHabitName(rawName) {
  const stripped = String(rawName || '').replace(/^\d{1,2}:\d{2}\s*/, '').trim();
  return stripped || String(rawName || '').trim() || 'Habit';
}

export function habitRrule(habit) {
  const { type, days } = readHabitSchedule(habit);
  if (type === 'weekly') return '';
  let base = '';
  if (type === 'all') {
    base = 'RRULE:FREQ=DAILY';
  } else {
    const codes = days.map(day => BYDAY_CODES[day]).filter(Boolean);
    if (!codes.length) return '';
    base = `RRULE:FREQ=WEEKLY;BYDAY=${codes.join(',')}`;
  }
  const endsOn = String(habit?.endsOn || '').trim();
  if (isIsoDateKey(endsOn)) {
    return `${base};UNTIL=${endsOn.replace(/-/g, '')}T235959Z`;
  }
  return base;
}

export function habitScheduleSummary(habit) {
  const { type, days, weeklyTarget } = readHabitSchedule(habit);
  if (type === 'weekly') return `${weeklyTarget || 3}× per week`;
  if (type === 'all') return 'Every day';
  if (type === 'weekdays') return 'Weekdays';
  if (type === 'weekends') return 'Weekends';
  const names = days.map(day => DAY_NAMES[day]).filter(Boolean);
  return names.length ? names.join(', ') : 'Custom schedule';
}

function firstActiveDateKey(habit, todayKey) {
  const today = parseDateKey(todayKey);
  const paused = String(habit?.pausedUntil || '').trim();
  const startsOn = String(habit?.startsOn || '').trim();
  const endsOn = String(habit?.endsOn || '').trim();
  let baseKey = scheduleDateKey(today);
  if (isIsoDateKey(paused) && paused > baseKey) baseKey = paused;
  if (isIsoDateKey(startsOn) && startsOn > baseKey) baseKey = startsOn;
  if (isIsoDateKey(endsOn) && baseKey > endsOn) return null;
  const base = parseDateKey(baseKey);

  const skipCount = Array.isArray(habit.skippedDates) ? habit.skippedDates.length : 0;
  for (let offset = 0; offset <= 7 * (skipCount + 1); offset += 1) {
    const candidate = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset);
    const key = scheduleDateKey(candidate);
    if (isIsoDateKey(endsOn) && key > endsOn) return null;
    if (isHabitScheduledOnDate(habit, candidate)) {
      return key;
    }
  }
  return null;
}

export function buildCalendarBlocks({ habits = [], timeScheduleMap = {}, todayKey = '' } = {}) {
  const referenceDateKey = /^\d{4}-\d{2}-\d{2}$/.test(String(todayKey || '').trim())
    ? String(todayKey).trim()
    : scheduleDateKey(new Date());

  const blocks = [];
  for (const habit of Array.isArray(habits) ? habits : []) {
    if (!habit || !habit.id || habit.archived || habit.isTimed === false) continue;
    if (habitWeeklyTarget(habit) !== null) continue;
    const mapped = timeScheduleMap?.[habit.id] || null;
    const nameClockMatch = String(habit.name || '').trim().match(/^(\d{1,2}:\d{2})/);
    const rawStart = habit.startTime || mapped?.start || (parseClockMinutes(habit.time) !== null ? habit.time : '') || nameClockMatch?.[1] || '';
    const startMins = parseClockMinutes(rawStart);
    if (startMins === null) continue;

    const rawEnd = habit.endTime || mapped?.end || '';
    const parsedEnd = parseClockMinutes(rawEnd);
    const durationMins = parsedEnd !== null && parsedEnd !== startMins ? (parsedEnd - startMins + 1440) % 1440 : 30;
    const endMins = startMins + durationMins;

    const startTime = formatClockFromMinutes(startMins);
    const endTime = formatClockFromMinutes(endMins);
    const slotKey = String(habit.timeSlot || habit.slot || '').toLowerCase();
    const phaseLabel = PHASE_LABELS[slotKey] || (startMins < 12 * 60 ? 'Morning' : startMins < 17 * 60 ? 'Midday' : 'Evening');
    const rrule = habitRrule(habit);
    if (!rrule) continue;
    const startDateKey = firstActiveDateKey(habit, referenceDateKey);
    if (!startDateKey) continue;
    const { skippedDates: ignoredSkips, ...recurring } = habit;
    const skippedDates = [...new Set(Array.isArray(habit.skippedDates) ? habit.skippedDates : [])]
      .filter(date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && date > startDateKey
        && scheduleDateKey(parseDateKey(date)) === date && isHabitScheduledOnDate(recurring, parseDateKey(date)))
      .sort();

    const pausedUntil = /^\d{4}-\d{2}-\d{2}$/.test(String(habit.pausedUntil || '').trim())
      && String(habit.pausedUntil).trim() > referenceDateKey
      ? String(habit.pausedUntil).trim()
      : '';

    const endsOn = isIsoDateKey(String(habit.endsOn || '').trim()) ? String(habit.endsOn).trim() : '';
    blocks.push({
      id: String(habit.id),
      title: cleanCalendarHabitName(habit.name),
      startTime,
      endTime,
      startMins,
      duration: formatDurationLabel(durationMins),
      phase: phaseLabel,
      scheduleSummary: habitScheduleSummary(habit),
      rrule,
      startDateKey,
      endDateKey: addDays(startDateKey, Math.floor(endMins / 1440)),
      endsOn,
      overnight: endMins >= 1440,
      skippedDates,
      pausedUntil,
      description: String(habit.hint || habit.instruction || habit.description || '').trim(),
    });
  }

  return blocks.sort((left, right) => left.startMins - right.startMins || left.title.localeCompare(right.title));
}

export function escapeIcsText(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function toIcsDateTime(dateKey, clock) {
  return `${String(dateKey).replace(/-/g, '')}T${String(clock).replace(':', '')}00`;
}

function foldIcsLine(line) {
  const encoder = new TextEncoder();
  let result = '';
  let bytes = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (bytes + size > 75) {
      result += '\r\n ';
      bytes = 1;
    }
    result += character;
    bytes += size;
  }
  return result;
}

export async function buildHabitsIcs({ blocks = [], timeZone = 'UTC', dtStampDate = '' } = {}) {
  const safeZone = resolveCalendarTimeZone(timeZone);
  const { tzlib_get_ical_block } = await import('timezones-ical-library');
  const [zoneBlock, tzid] = tzlib_get_ical_block(safeZone) || [];
  if (!zoneBlock || !tzid) throw new Error('Calendar timezone is unavailable.');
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
    ...zoneBlock.split('\r\n'),
  ];

  for (const block of blocks) {
    const startVal = toIcsDateTime(block.startDateKey, block.startTime);
    const endVal = toIcsDateTime(block.endDateKey || block.startDateKey, block.endTime);
    const safeId = encodeURIComponent(String(block.id));
    lines.push(
      'BEGIN:VEVENT',
      `UID:habuilt-${safeId}@habuilt.com`,
      `DTSTAMP:${stamp}`,
      `DTSTART;${tzid}:${startVal}`,
      `DTEND;${tzid}:${endVal}`,
    );
    if (block.rrule) {
      lines.push(block.rrule);
    }
    if (block.skippedDates?.length) {
      lines.push(`EXDATE;${tzid}:${block.skippedDates.map(date => toIcsDateTime(date, block.startTime)).join(',')}`);
    }
    lines.push(
      `SUMMARY:${escapeIcsText(block.title)}`,
      `DESCRIPTION:${escapeIcsText(block.description || `Scheduled in Habuilt (${block.scheduleSummary}).`)}`,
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
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

export function buildGoogleCalendarUrl(block, timeZone) {
  const safeZone = resolveCalendarTimeZone(timeZone);
  const startStr = toIcsDateTime(block.startDateKey, block.startTime);
  const endStr = toIcsDateTime(block.endDateKey || block.startDateKey, block.endTime);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: block.title,
    details: [block.description, `Scheduled in Habuilt (${block.scheduleSummary}).`].filter(Boolean).join('\n\n'),
    dates: `${startStr}/${endStr}`,
    ctz: safeZone,
  });
  if (block.rrule) {
    params.set('recur', block.rrule);
  }
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function localTimeAsUtc(dateKey, clock, timeZone) {
  const wallTime = Date.parse(`${dateKey}T${clock}:00Z`);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: resolveCalendarTimeZone(timeZone), year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  const offsetAt = instant => {
    const parts = Object.fromEntries(formatter.formatToParts(instant).map(({ type, value }) => [type, Number(value)]));
    return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - instant;
  };
  const before = offsetAt(wallTime - 86400000);
  const after = offsetAt(wallTime + 86400000);
  const candidates = [wallTime - before, wallTime - after].filter(instant => instant + offsetAt(instant) === wallTime);
  return new Date(candidates.length ? Math.min(...candidates) : wallTime - before).toISOString();
}

export function buildOutlookCalendarUrl(block, timeZone) {
  const params = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject: block.title,
    body: [block.description, `Scheduled in Habuilt (${block.scheduleSummary}).`].filter(Boolean).join('\n\n'),
    startdt: localTimeAsUtc(block.startDateKey, block.startTime, timeZone),
    enddt: localTimeAsUtc(block.endDateKey || block.startDateKey, block.endTime, timeZone),
  });
  return `https://outlook.live.com/calendar/0/deeplink/compose?${params.toString()}`;
}
