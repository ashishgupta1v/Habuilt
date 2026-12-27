/**
 * Deterministic, 100% local natural-language habit parser (Pilot).
 * Zero network calls, zero AI APIs, zero telemetry.
 * Converts a plain English sentence into an editable Habuilt habit draft + summary chips.
 */

const DAY_PATTERNS = [
  { regex: /\b(?:mon(?:day)?s?)\b/i, id: 1, short: 'Mon' },
  { regex: /\b(?:tue(?:s|sday)?s?)\b/i, id: 2, short: 'Tue' },
  { regex: /\b(?:wed(?:nesday)?s?)\b/i, id: 3, short: 'Wed' },
  { regex: /\b(?:thu(?:r|rs|rsday)?s?)\b/i, id: 4, short: 'Thu' },
  { regex: /\b(?:fri(?:day)?s?)\b/i, id: 5, short: 'Fri' },
  { regex: /\b(?:sat(?:urday)?s?)\b/i, id: 6, short: 'Sat' },
  { regex: /\b(?:sun(?:day)?s?)\b/i, id: 7, short: 'Sun' },
];

const CATEGORY_KEYWORDS = [
  { category: 'fitness', regex: /\b(walk|run|jog|stretch|yoga|gym|workout|lift|train|swim|cycle|bike|exercise|plank|mobility|cardio|hiit|push[- ]?ups?|squats?|steps?)\b/i },
  { category: 'nutrition', regex: /\b(water|hydrat\w*|drink|meal|breakfast|lunch|dinner|protein|veggies?|vegetables?|fruit|vitamin|electrolytes?|tea|coffee|fast|salad)\b/i },
  { category: 'rest', regex: /\b(read|book|pages?|journal|meditat\w*|breath\w*|sleep|nap|bed|lights? out|tidy|clean|wind[- ]?down|unplug|screen|stretch|gratitude|pray)\b/i },
  { category: 'work', regex: /\b(focus|deep work|write|email|inbox|plan|review|study|code|learn|notes?|priority|priorities|shutdown|tabs?|draft|practice)\b/i },
  { category: 'family', regex: /\b(family|kids?|child\w*|partner|wife|husband|mom|mother|dad|father|parents?|call\s+\w+|dinner together|bedtime story)\b/i },
];

const DAYPART_DEFAULTS = {
  morning: { start: '07:30', slot: 'morning', label: 'Morning (07:30)' },
  afternoon: { start: '13:30', slot: 'work', label: 'Afternoon (13:30)' },
  midday: { start: '12:30', slot: 'work', label: 'Midday (12:30)' },
  evening: { start: '20:00', slot: 'evening', label: 'Evening (20:00)' },
  night: { start: '21:30', slot: 'evening', label: 'Night (21:30)' },
  bedtime: { start: '21:30', slot: 'evening', label: 'Bedtime (21:30)' },
};

const UNIT_ALIASES = new Map([
  ['m', 'min'],
  ['min', 'min'],
  ['mins', 'min'],
  ['minute', 'min'],
  ['minutes', 'min'],
  ['h', 'hr'],
  ['hr', 'hr'],
  ['hrs', 'hr'],
  ['hour', 'hr'],
  ['hours', 'hr'],
  ['page', 'pages'],
  ['pages', 'pages'],
  ['glass', 'glasses'],
  ['glasses', 'glasses'],
  ['cup', 'cups'],
  ['cups', 'cups'],
  ['ml', 'ml'],
  ['l', 'L'],
  ['liter', 'L'],
  ['liters', 'L'],
  ['litre', 'L'],
  ['litres', 'L'],
  ['km', 'km'],
  ['rep', 'reps'],
  ['reps', 'reps'],
  ['set', 'sets'],
  ['sets', 'sets'],
  ['step', 'steps'],
  ['steps', 'steps'],
  ['time', 'times'],
  ['times', 'times'],
]);

function pad2(n) {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

function addMinutesClock(clock, mins) {
  const match = String(clock || '').match(/^(\d{2}):(\d{2})$/);
  if (!match) return '06:30';
  const total = ((Number(match[1]) * 60 + Number(match[2]) + mins) % 1440 + 1440) % 1440;
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
}

function normalizeHabitTitle(value) {
  return String(value || '')
    .replace(/^\d{1,2}:\d{2}\s+/, '')
    .trim()
    .toLowerCase();
}

function parseExplicitClock(text) {
  // Matches: "at 7am", "at 7:30 pm", "at 19:00", or standalone "07:30" / "7:30pm"
  // Scan all candidates so plain numbers like "10 pages" don't shadow a later "at 9:30 pm".
  const regex = /\b(?:at\s+)?([01]?\d|2[0-3])(?::([0-5]\d))?\s*(am|pm)?\b/gi;
  for (const match of text.matchAll(regex)) {
    const full = match[0];
    const hasColon = Boolean(match[2]);
    const hasMeridiem = Boolean(match[3]);
    const hasAt = /^at\s+/i.test(full);
    if (!hasColon && !hasMeridiem && !hasAt) continue;

    let hour = Number(match[1]);
    const minute = Number(match[2] || 0);
    const meridiem = (match[3] || '').toLowerCase();
    if (hour > 23 || (hasMeridiem && (hour < 1 || hour > 12))) continue;
    if (meridiem === 'pm' && hour < 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;

    return {
      clock: `${pad2(hour)}:${pad2(minute)}`,
      matched: full,
    };
  }
  return null;
}

function parseFloor(text) {
  // Matches: ", or at least 5 minutes", "or at least 1 page", "at least 5 min", "min 2 pages"
  const pattern = /(?:,?\s*\bor\s+)?\b(?:at\s+least|minimum(?:\s+of)?|min\.?)\s+(\d+(?:\.\d+)?)\s*(minutes?|mins?|min|hours?|hrs?|hr|pages?|glasses?|cups?|ml|liters?|litres?|l|km|reps?|sets?|steps?|times?)?\b/i;
  const match = text.match(pattern);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  const rawUnit = (match[2] || '').toLowerCase();
  const unit = UNIT_ALIASES.get(rawUnit) || '';
  const floorValue = unit === 'hr' ? Math.round(value * 60) : value;
  const displayUnit = unit === 'hr' ? 'min' : unit;
  return {
    floorValue,
    floorLabel: displayUnit ? `At least ${floorValue} ${displayUnit}` : `At least ${floorValue}`,
    matched: match[0],
  };
}

function parseSchedule(text) {
  // Weekly quota: "3 times a week", "3x/wk", "4x per week", "twice a week", "once a week"
  const wordNum = { once: 1, twice: 2 };
  const weeklyWord = text.match(/\b(once|twice)\s+(?:a|per)\s+week\b/i);
  if (weeklyWord) {
    const target = wordNum[weeklyWord[1].toLowerCase()];
    return { scheduleType: 'weekly', weeklyTarget: target, customDays: null, label: `${target}×/week`, matched: weeklyWord[0] };
  }
  const weeklyMatch = text.match(/\b([1-6])\s*(?:x|times?)\s*(?:\/|a|per)\s*(?:wk|week)\b/i);
  if (weeklyMatch) {
    const target = Number(weeklyMatch[1]);
    return { scheduleType: 'weekly', weeklyTarget: target, customDays: null, label: `${target}×/week`, matched: weeklyMatch[0] };
  }

  const weekdaysMatch = text.match(/\b(?:on\s+)?weekdays?\b/i);
  if (weekdaysMatch) {
    return { scheduleType: 'weekdays', weeklyTarget: null, customDays: [1, 2, 3, 4, 5], label: 'Weekdays', matched: weekdaysMatch[0] };
  }

  const weekendsMatch = text.match(/\b(?:on\s+)?weekends?\b/i);
  if (weekendsMatch) {
    return { scheduleType: 'weekends', weeklyTarget: null, customDays: [6, 7], label: 'Weekends', matched: weekendsMatch[0] };
  }

  const dailyMatch = text.match(/\b(?:every\s+day|everyday|daily)\b/i);
  if (dailyMatch) {
    return { scheduleType: 'all', weeklyTarget: null, customDays: [1, 2, 3, 4, 5, 6, 7], label: 'Every day', matched: dailyMatch[0] };
  }

  // Specific day list: "on Mon/Wed/Fri", "Mon, Wed and Fri", "tues and thurs"
  const matchedDays = [];
  for (const day of DAY_PATTERNS) {
    if (day.regex.test(text)) matchedDays.push(day);
  }
  if (matchedDays.length > 0) {
    const unique = [...new Map(matchedDays.map((d) => [d.id, d])).values()].sort((a, b) => a.id - b.id);
    const ids = unique.map((d) => d.id);
    const label = unique.map((d) => d.short).join('/');
    // Remove day-list clause cleanly from title
    const dayStrip = /\b(?:on\s+)?(?:(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:day|sday|nesday|rsday|urday)?s?(?:\s*(?:,|\/|and|&)\s*|\s+))*(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:day|sday|nesday|rsday|urday)?s?\b/i;
    const stripped = text.match(dayStrip);
    return {
      scheduleType: ids.length === 7 ? 'all' : 'custom',
      weeklyTarget: null,
      customDays: ids,
      label,
      matched: stripped ? stripped[0] : '',
    };
  }

  return null;
}

function parseQuantitative(text) {
  // Matches: "for 20 minutes", "20 min", "1 hour", "10 pages", "3 glasses", "500 ml"
  const pattern = /\b(?:for\s+)?(\d+(?:\.\d+)?)\s*(minutes?|mins?|min|hours?|hrs?|hr|pages?|glasses?|cups?|ml|liters?|litres?|l|km|reps?|sets?|steps?|times?)\b/i;
  const match = text.match(pattern);
  if (!match) return null;
  const rawValue = Number(match[1]);
  if (!Number.isFinite(rawValue) || rawValue <= 0) return null;
  const canonicalUnit = UNIT_ALIASES.get(match[2].toLowerCase()) || match[2].toLowerCase();
  const isDuration = canonicalUnit === 'min' || canonicalUnit === 'hr';
  const targetValue = canonicalUnit === 'hr' ? Math.round(rawValue * 60) : rawValue;
  const unit = canonicalUnit === 'hr' ? 'min' : canonicalUnit;
  const stepValue = isDuration
    ? (targetValue >= 30 ? 10 : Math.min(5, targetValue))
    : (unit === 'ml' ? 250 : 1);
  return {
    trackingMode: isDuration ? 'duration' : 'count',
    targetValue,
    unit,
    stepValue: stepValue > 0 && stepValue <= targetValue ? stepValue : 1,
    durationMinutes: isDuration ? Math.max(5, Math.min(360, Math.round(targetValue))) : null,
    label: `${targetValue} ${unit}`,
    matched: match[0],
  };
}

function parseAfterClause(text, existingHabits = []) {
  const afterMatch = text.match(/\bafter\s+([^,.;]+?)(?=\s+(?:on\s+weekdays?|on\s+weekends?|weekdays?|weekends?|every\s+day|everyday|daily|at\s+\d|or\s+at\s+least|at\s+least|min\.?\b|\d+\s*(?:x|times?)\b|for\s+\d)|[,.;]|$)/i);
  if (!afterMatch) return null;
  const rawCue = afterMatch[1].trim();
  if (!rawCue) return null;

  const cueNorm = rawCue.toLowerCase();
  const candidates = (Array.isArray(existingHabits) ? existingHabits : [])
    .filter((h) => h && h.id && h.archived !== true && h.name);

  let matchedHabit = candidates.find((h) => normalizeHabitTitle(h.name) === cueNorm);
  if (!matchedHabit) {
    matchedHabit = candidates.find((h) => {
      const title = normalizeHabitTitle(h.name);
      return title.length >= 3 && (title.includes(cueNorm) || cueNorm.includes(title));
    });
  }

  // Also check if cue itself implies a rough start time when no explicit clock exists
  let cueDefaultStart = null;
  if (/\blunch\b/i.test(rawCue)) cueDefaultStart = { start: '13:30', slot: 'work' };
  else if (/\bbreakfast\b/i.test(rawCue)) cueDefaultStart = { start: '08:30', slot: 'morning' };
  else if (/\bdinner\b/i.test(rawCue)) cueDefaultStart = { start: '19:30', slot: 'evening' };
  else if (/\bwak(?:e|ing)(?:\s+up)?\b/i.test(rawCue)) cueDefaultStart = { start: '07:00', slot: 'morning' };

  return {
    afterHabitId: matchedHabit ? String(matchedHabit.id) : '',
    afterHabitName: matchedHabit ? String(matchedHabit.name).replace(/^\d{1,2}:\d{2}\s+/, '').trim() : '',
    hint: `After ${rawCue}`,
    cueDefaultStart,
    matched: afterMatch[0],
  };
}

function guessCategory(text) {
  for (const entry of CATEGORY_KEYWORDS) {
    if (entry.regex.test(text)) return entry.category;
  }
  return 'ops';
}

function cleanHabitName(original, piecesToStrip) {
  let cleaned = original;
  for (const piece of piecesToStrip) {
    if (piece) {
      cleaned = cleaned.replace(piece, ' ');
    }
  }
  cleaned = cleaned
    .replace(/\b(?:every|on|at|for|in\s+the|or)\s*$/i, '')
    .replace(/^\s*(?:to|i\s+will|i'll)\s+/i, '')
    .replace(/[,;]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^\s*(?:and|or|after|at|on|for)\s+/i, '')
    .trim();

  if (!cleaned) return original.trim().slice(0, 120);
  return (cleaned.charAt(0).toUpperCase() + cleaned.slice(1)).slice(0, 120);
}

/**
 * Parse a single plain-English sentence into an editable habit draft.
 * Returns { draft, chips, matchedAny }.
 */
export function parseNaturalHabit(rawInput, { existingHabits = [] } = {}) {
  const original = String(rawInput || '').trim();
  if (!original) {
    return { draft: null, chips: [], matchedAny: false };
  }

  let working = original;
  const chips = [];
  const piecesToStrip = [];

  // 1. Minimum floor first so "or at least 5 minutes" isn't consumed as the main duration
  const floor = parseFloor(working);
  if (floor) {
    working = working.replace(floor.matched, ' ');
    piecesToStrip.push(floor.matched);
    chips.push({ kind: 'floor', label: `Floor: ${floor.floorLabel.replace(/^At least\s+/i, '')}` });
  }

  // 2. Schedule
  const schedule = parseSchedule(working);
  if (schedule) {
    if (schedule.matched) {
      working = working.replace(schedule.matched, ' ');
      piecesToStrip.push(schedule.matched);
    }
    chips.push({ kind: 'schedule', label: schedule.label });
  }

  // 3. Explicit clock
  const clock = parseExplicitClock(working);
  if (clock) {
    working = working.replace(clock.matched, ' ');
    piecesToStrip.push(clock.matched);
    chips.push({ kind: 'time', label: clock.clock });
  }

  // 4. After cue / existing habit stack match
  const after = parseAfterClause(working, existingHabits);
  if (after) {
    working = working.replace(after.matched, ' ');
    piecesToStrip.push(after.matched);
    chips.push({
      kind: after.afterHabitId ? 'stack' : 'cue',
      label: after.afterHabitId ? `After ${after.afterHabitName}` : after.hint,
    });
  }

  // 5. Duration / count target
  const quant = parseQuantitative(working);
  if (quant) {
    if (quant.durationMinutes) {
      working = working.replace(quant.matched, ' ');
      piecesToStrip.push(quant.matched);
    }
    chips.push({ kind: 'target', label: quant.label });
  }

  // 6. Daypart fallback when no explicit clock or after-meal cue was given
  let isTimed = Boolean(clock);
  let startTime = clock ? clock.clock : '';
  let timeSlot = 'anytime';
  let daypartMatched = '';

  if (/\banytime\b/i.test(working)) {
    isTimed = false;
    timeSlot = 'anytime';
    daypartMatched = working.match(/\b(?:at\s+)?anytime\b/i)?.[0] || '';
    if (daypartMatched) piecesToStrip.push(daypartMatched);
    chips.push({ kind: 'time', label: 'Anytime' });
  } else if (!clock) {
    for (const [key, cfg] of Object.entries(DAYPART_DEFAULTS)) {
      const re = new RegExp(`\\b(?:in\\s+the\\s+|at\\s+)?${key}\\b`, 'i');
      const m = working.match(re);
      if (m) {
        isTimed = true;
        startTime = cfg.start;
        timeSlot = cfg.slot;
        daypartMatched = m[0];
        // Keep morning/evening in title only when it feels core; strip "in the morning" phrasing
        if (/^(?:in\s+the|at)\s+/i.test(m[0])) piecesToStrip.push(m[0]);
        chips.push({ kind: 'time', label: cfg.label });
        break;
      }
    }
    if (!isTimed && after?.cueDefaultStart) {
      isTimed = true;
      startTime = after.cueDefaultStart.start;
      timeSlot = after.cueDefaultStart.slot;
      chips.push({ kind: 'time', label: startTime });
    }
  } else {
    const [h, m] = startTime.split(':').map(Number);
    const total = h * 60 + m;
    timeSlot = total >= 240 && total < 510 ? 'morning' : (total >= 510 && total < 1110 ? 'work' : 'evening');
  }

  const endTime = isTimed
    ? addMinutesClock(startTime, quant?.durationMinutes || 30)
    : '';

  const category = guessCategory(original);
  const name = cleanHabitName(original, piecesToStrip);

  const draft = {
    name,
    category,
    isTimed,
    startTime: isTimed ? startTime : null,
    endTime: isTimed ? endTime : null,
    timeSlot,
    ...(schedule ? {
      scheduleType: schedule.scheduleType,
      ...(schedule.customDays ? { customDays: schedule.customDays } : {}),
      ...(schedule.weeklyTarget ? { weeklyTarget: schedule.weeklyTarget } : {}),
    } : {}),
    ...(quant ? {
      trackingMode: quant.trackingMode,
      targetValue: quant.targetValue,
      unit: quant.unit,
      stepValue: quant.stepValue,
    } : {}),
    ...(floor ? {
      floorValue: floor.floorValue,
      floorLabel: floor.floorLabel,
    } : {}),
    ...(after ? {
      hint: after.hint,
      afterHabitId: after.afterHabitId || '',
    } : {}),
  };

  return {
    draft,
    chips,
    matchedAny: chips.length > 0,
  };
}
