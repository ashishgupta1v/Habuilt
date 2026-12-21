/**
 * Pure helpers for Phase 5C-1 Weekly Experiments and week-over-week comparisons.
 * Keeps snapshots field-scoped so Revert never clobbers unrelated edits.
 */

export const EXPERIMENT_PRESETS = ['shift_time', 'weekly_frequency', 'trim_or_floor', 'pause_week'];
export const EXPERIMENT_HISTORY_LIMIT = 10;

const SCHEDULE_KEYS = ['schedule', 'scheduleType', 'weeklyTarget', 'days', 'daysOfWeek', 'customDays'];
const TIME_KEYS = ['isTimed', 'startTime', 'endTime', 'time', 'timeSlot'];
const FLOOR_TRIM_KEYS = ['trackingMode', 'targetValue', 'unit', 'stepValue', 'floorValue', 'floorLabel', 'floorPoints'];

function cloneValue(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

function parseIsoDate(value) {
  const match = String(value || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function formatIsoDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function addDays(isoDate, offset) {
  const date = parseIsoDate(isoDate);
  if (!date) return String(isoDate || '').slice(0, 10);
  date.setDate(date.getDate() + offset);
  return formatIsoDate(date);
}

function parseClockMinutes(clock) {
  const match = String(clock || '').trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function formatClockMinutes(totalMinutes) {
  const wrapped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`;
}

function timeSlotForMinutes(mins) {
  if (mins < 12 * 60) return 'morning';
  if (mins < 17 * 60) return 'work';
  return 'evening';
}

function normalizeSnapshot(obj, keys) {
  const out = {};
  for (const key of keys) {
    if (obj && Object.hasOwn(obj, key) && obj[key] !== undefined) {
      out[key] = { present: true, value: cloneValue(obj[key]) };
    } else {
      out[key] = { present: false };
    }
  }
  return out;
}

function readHabitField(habit, key) {
  return habit && Object.hasOwn(habit, key) && habit[key] !== undefined
    ? { present: true, value: cloneValue(habit[key]) }
    : { present: false };
}

function sameSnapshotEntry(left, right) {
  const a = left?.present ? { present: true, value: left.value ?? null } : { present: false };
  const b = right?.present ? { present: true, value: right.value ?? null } : { present: false };
  return JSON.stringify(a) === JSON.stringify(b);
}

export function sanitizeExperimentState(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const id = String(raw.id || '').trim().slice(0, 80);
  const habitId = String(raw.habitId || '').trim().slice(0, 120);
  const preset = String(raw.preset || '').trim();
  const startedOn = String(raw.startedOn || '').trim();
  if (!id || !habitId || !EXPERIMENT_PRESETS.includes(preset) || !/^\d{4}-\d{2}-\d{2}$/.test(startedOn)) {
    return null;
  }
  const baselineRaw = raw.baseline && typeof raw.baseline === 'object' ? raw.baseline : {};
  const allowed = new Set([...TIME_KEYS, ...SCHEDULE_KEYS, ...FLOOR_TRIM_KEYS, 'skippedDates']);
  const cleanMap = (map) => {
    const out = {};
    if (!map || typeof map !== 'object' || Array.isArray(map)) return out;
    for (const [k, entry] of Object.entries(map)) {
      if (!allowed.has(k) || !entry || typeof entry !== 'object') continue;
      out[k] = entry.present === true
        ? { present: true, value: cloneValue(entry.value ?? null) }
        : { present: false };
    }
    return out;
  };
  const addedSkippedDates = Array.isArray(raw.addedSkippedDates)
    ? [...new Set(raw.addedSkippedDates.map((d) => String(d || '').trim()).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].slice(0, 14)
    : [];
  return {
    id,
    habitId,
    habitName: String(raw.habitName || habitId).trim().slice(0, 160),
    preset,
    summary: String(raw.summary || '').trim().slice(0, 240),
    startedOn,
    weekStartDay: raw.weekStartDay === 'sun' ? 'sun' : 'mon',
    baseline: {
      kept: Math.max(0, Number(baselineRaw.kept) || 0),
      scheduled: Math.max(0, Number(baselineRaw.scheduled) || 0),
      missed: Math.max(0, Number(baselineRaw.missed) || 0),
      scheduleKnown: baselineRaw.scheduleKnown !== false,
    },
    before: cleanMap(raw.before),
    after: cleanMap(raw.after),
    addedSkippedDates,
  };
}

export function sanitizeExperimentHistory(raw) {
  if (!Array.isArray(raw)) return [];
  const allowedOutcomes = new Set(['kept', 'reverted', 'deleted']);
  const out = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const id = String(entry.id || '').trim().slice(0, 80);
    const habitId = String(entry.habitId || '').trim().slice(0, 120);
    const preset = String(entry.preset || '').trim();
    const outcome = String(entry.outcome || '').trim();
    const startedOn = String(entry.startedOn || '').trim();
    const closedOn = String(entry.closedOn || '').trim();
    if (!id || !habitId || !EXPERIMENT_PRESETS.includes(preset) || !allowedOutcomes.has(outcome)) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startedOn) || !/^\d{4}-\d{2}-\d{2}$/.test(closedOn)) continue;
    out.push({
      id,
      habitId,
      habitName: String(entry.habitName || habitId).trim().slice(0, 160),
      preset,
      summary: String(entry.summary || '').trim().slice(0, 240),
      startedOn,
      closedOn,
      outcome,
    });
    if (out.length >= EXPERIMENT_HISTORY_LIMIT) break;
  }
  return out;
}

export function sameExperimentState(left, right) {
  const a = sanitizeExperimentState(left?.activeExperiment ?? left);
  const b = sanitizeExperimentState(right?.activeExperiment ?? right);
  const ha = sanitizeExperimentHistory(left?.experimentHistory ?? []);
  const hb = sanitizeExperimentHistory(right?.experimentHistory ?? []);
  return JSON.stringify([a, ha]) === JSON.stringify([b, hb]);
}

export function defaultStartTimeForExperiment(habit) {
  const current = parseClockMinutes(habit?.startTime || habit?.time);
  if (habit?.isTimed !== false && current !== null) {
    return formatClockMinutes(current + 30);
  }
  return '09:00';
}

export function defaultWeeklyTargetForExperiment(habit) {
  if (habit?.scheduleType === 'weekly' || habit?.schedule === 'weekly') {
    return Math.max(1, Math.min(6, (Number(habit?.weeklyTarget) || 3) - 1));
  }
  if (habit?.scheduleType === 'weekdays' || habit?.schedule === 'weekdays') return 4;
  if (habit?.scheduleType === 'weekends' || habit?.schedule === 'weekends') return 1;
  const days = Array.isArray(habit?.customDays) ? habit.customDays : (Array.isArray(habit?.daysOfWeek) ? habit.daysOfWeek : []);
  if ((habit?.scheduleType === 'custom' || habit?.schedule === 'custom') && days.length > 0) {
    return Math.max(1, Math.min(6, days.length - 1));
  }
  return 5;
}

export function defaultTrimTargetForExperiment(habit) {
  const current = Number(habit?.targetValue);
  if (!Number.isFinite(current) || current <= 0) return 1;
  const scaled = current * 0.75;
  if (current <= 4) return Math.max(1, Math.round(scaled * 2) / 2);
  if (current >= 20) return Math.max(1, Math.round(scaled / 5) * 5);
  return Math.max(1, Math.round(scaled));
}

export function buildExperimentDraft({
  habit,
  preset,
  today,
  weekStartDay = 'mon',
  params = {},
  baseline = null,
}) {
  if (!habit || !habit.id) return null;
  if (!EXPERIMENT_PRESETS.includes(preset)) return null;
  const safeToday = /^\d{4}-\d{2}-\d{2}$/.test(String(today || '')) ? String(today) : formatIsoDate(new Date());
  const nextHabit = cloneValue(habit);
  let before = {};
  let after = {};
  let addedSkippedDates = [];
  let summary = '';

  if (preset === 'shift_time') {
    const startClock = parseClockMinutes(params.startTime) !== null
      ? formatClockMinutes(parseClockMinutes(params.startTime))
      : defaultStartTimeForExperiment(habit);
    const startMins = parseClockMinutes(startClock);
    const oldStartMins = parseClockMinutes(habit.startTime || habit.time);
    const oldEndMins = parseClockMinutes(habit.endTime);
    const duration = (oldStartMins !== null && oldEndMins !== null && oldEndMins > oldStartMins)
      ? Math.min(240, oldEndMins - oldStartMins)
      : 30;
    const endClock = formatClockMinutes(startMins + duration);
    const slot = timeSlotForMinutes(startMins);

    before = normalizeSnapshot(habit, TIME_KEYS);
    nextHabit.isTimed = true;
    nextHabit.startTime = startClock;
    nextHabit.endTime = endClock;
    nextHabit.time = startClock;
    nextHabit.timeSlot = slot;
    after = normalizeSnapshot(nextHabit, TIME_KEYS);
    summary = habit.isTimed !== false && habit.startTime
      ? `Move start from ${habit.startTime} to ${startClock}`
      : `Schedule at ${startClock}`;
  } else if (preset === 'weekly_frequency') {
    const rawTarget = Number(params.weeklyTarget ?? defaultWeeklyTargetForExperiment(habit));
    const target = Math.max(1, Math.min(6, Math.round(Number.isFinite(rawTarget) ? rawTarget : 3)));
    before = normalizeSnapshot(habit, SCHEDULE_KEYS);
    nextHabit.schedule = 'weekly';
    nextHabit.scheduleType = 'weekly';
    nextHabit.weeklyTarget = target;
    nextHabit.days = [];
    nextHabit.daysOfWeek = [];
    delete nextHabit.customDays;
    after = normalizeSnapshot(nextHabit, SCHEDULE_KEYS);
    summary = `Set flexible target to ${target}× per week`;
  } else if (preset === 'trim_or_floor') {
    const mode = String(habit.trackingMode || 'binary').toLowerCase();
    const isQuant = (mode === 'count' || mode === 'duration') && Number(habit.targetValue) > 0;
    const subMode = isQuant && params.mode !== 'floor' ? 'trim' : 'floor';
    before = normalizeSnapshot(habit, FLOOR_TRIM_KEYS);

    if (subMode === 'trim') {
      const currentTarget = Number(habit.targetValue);
      const rawNext = Number(params.targetValue ?? defaultTrimTargetForExperiment(habit));
      const trimmed = Math.max(1, Math.round(Math.min(currentTarget, rawNext > 0 ? rawNext : defaultTrimTargetForExperiment(habit)) * 100) / 100);
      nextHabit.targetValue = trimmed;
      const unitLabel = habit.unit || (mode === 'duration' ? 'min' : 'times');
      summary = `Trim target from ${currentTarget} to ${trimmed} ${unitLabel}`;
    } else {
      const maxPts = Math.max(1, Math.round(Number(habit.points) || 1));
      const floorLabel = String(params.floorLabel || '2-minute version').trim().slice(0, 80) || '2-minute version';
      const defaultFloorPts = maxPts <= 1 ? 1 : Math.max(1, Math.ceil(maxPts / 2));
      const floorPoints = Math.max(1, Math.min(maxPts, Math.round(Number(params.floorPoints ?? defaultFloorPts) || defaultFloorPts)));
      nextHabit.floorLabel = floorLabel;
      nextHabit.floorPoints = floorPoints;
      summary = `Add floor version: "${floorLabel}" (+${floorPoints} ${floorPoints === 1 ? 'pt' : 'pts'})`;
    }
    after = normalizeSnapshot(nextHabit, FLOOR_TRIM_KEYS);
  } else if (preset === 'pause_week') {
    const existingSkipped = Array.isArray(habit.skippedDates)
      ? [...new Set(habit.skippedDates.map((d) => String(d || '').trim()).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))]
      : [];
    const nextSkipped = [...existingSkipped];
    for (let offset = 1; offset <= 7; offset += 1) {
      const dayKey = addDays(safeToday, offset);
      if (!existingSkipped.includes(dayKey)) {
        addedSkippedDates.push(dayKey);
        nextSkipped.push(dayKey);
      }
    }
    nextSkipped.sort();
    before = {};
    after = {};
    nextHabit.skippedDates = nextSkipped;
    const firstPause = addDays(safeToday, 1);
    const lastPause = addDays(safeToday, 7);
    summary = `Pause 7 days (${firstPause} to ${lastPause}); today stays active`;
  }

  const experiment = sanitizeExperimentState({
    id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    habitId: String(habit.id),
    habitName: String(habit.name || habit.id),
    preset,
    summary,
    startedOn: safeToday,
    weekStartDay: weekStartDay === 'sun' ? 'sun' : 'mon',
    baseline: baseline || { kept: 0, scheduled: 0, missed: 0, scheduleKnown: true },
    before,
    after,
    addedSkippedDates,
  });

  return { nextHabit, experiment };
}

export function detectRevertConflicts(habit, experiment) {
  const exp = sanitizeExperimentState(experiment);
  if (!exp) return { missingHabit: true, fields: [] };
  if (!habit) return { missingHabit: true, fields: [] };
  const fields = [];
  if (exp.preset === 'pause_week') {
    const currentSkipped = Array.isArray(habit.skippedDates) ? habit.skippedDates : [];
    const missingDates = exp.addedSkippedDates.filter((d) => !currentSkipped.includes(d));
    if (missingDates.length > 0) {
      fields.push('skippedDates');
    }
    return { missingHabit: false, fields };
  }
  for (const [key, expected] of Object.entries(exp.after)) {
    const current = readHabitField(habit, key);
    if (!sameSnapshotEntry(current, expected)) {
      fields.push(key);
    }
  }
  return { missingHabit: false, fields };
}

export function applyExperimentRevert(habits, experiment) {
  const exp = sanitizeExperimentState(experiment);
  const list = Array.isArray(habits) ? habits : [];
  if (!exp) return { habits: list, outcome: 'reverted' };
  const index = list.findIndex((h) => String(h?.id) === exp.habitId);
  if (index === -1) {
    return { habits: list, outcome: 'deleted' };
  }

  const current = cloneValue(list[index]);
  if (exp.preset === 'pause_week') {
    const removeSet = new Set(exp.addedSkippedDates);
    const remaining = (Array.isArray(current.skippedDates) ? current.skippedDates : [])
      .filter((d) => !removeSet.has(String(d || '').trim()));
    if (remaining.length > 0) {
      current.skippedDates = remaining;
    } else {
      delete current.skippedDates;
    }
  } else {
    for (const [key, prior] of Object.entries(exp.before)) {
      if (prior?.present) {
        current[key] = cloneValue(prior.value);
      } else {
        delete current[key];
      }
    }
  }

  const nextHabits = list.slice();
  nextHabits[index] = current;
  return { habits: nextHabits, outcome: 'reverted' };
}

export function appendExperimentHistory(history, experiment, outcome, closedOn) {
  const exp = sanitizeExperimentState(experiment);
  const existing = sanitizeExperimentHistory(history);
  if (!exp) return existing;
  const entry = {
    id: exp.id,
    habitId: exp.habitId,
    habitName: exp.habitName,
    preset: exp.preset,
    summary: exp.summary,
    startedOn: exp.startedOn,
    closedOn: /^\d{4}-\d{2}-\d{2}$/.test(String(closedOn || '')) ? String(closedOn) : exp.startedOn,
    outcome: ['kept', 'reverted', 'deleted'].includes(outcome) ? outcome : 'kept',
  };
  return [entry, ...existing.filter((item) => item.id !== entry.id)].slice(0, EXPERIMENT_HISTORY_LIMIT);
}

export function pickKeepDoingHabit(weekHabits) {
  const candidates = (Array.isArray(weekHabits) ? weekHabits : []).filter((entry) => {
    if (!entry) return false;
    const kept = Number(entry.kept) || 0;
    const scheduled = Number(entry.scheduled) || 0;
    if (entry.isWeeklyQuota) return kept >= 2;
    return scheduled >= 3 && kept > 0;
  });
  if (!candidates.length) return null;
  candidates.sort((a, b) => {
    const ratioA = Number.isFinite(a.ratio) ? a.ratio : (a.kept / Math.max(1, a.kept + (a.missed || 0)));
    const ratioB = Number.isFinite(b.ratio) ? b.ratio : (b.kept / Math.max(1, b.kept + (b.missed || 0)));
    if (ratioB !== ratioA) return ratioB - ratioA;
    if ((b.kept || 0) !== (a.kept || 0)) return (b.kept || 0) - (a.kept || 0);
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
  return candidates[0];
}

export function compareWeekCounts(current, lastWeek) {
  if (!lastWeek || typeof lastWeek !== 'object') return null;
  const curKept = Number(current?.completed_slots) || 0;
  const curSchedKept = Number(current?.scheduled_completed_slots) || 0;
  const curTotal = curSchedKept + (Number(current?.open_slots) || 0) + (Number(current?.missed_slots) || 0);
  const curUnknown = Number(current?.unknown_schedule_days) || 0;

  const prevKept = Number(lastWeek.completed_slots) || 0;
  const prevSchedKept = Number(lastWeek.scheduled_completed_slots) || 0;
  const prevTotal = prevSchedKept + (Number(lastWeek.open_slots) || 0) + (Number(lastWeek.missed_slots) || 0);
  const prevUnknown = Number(lastWeek.unknown_schedule_days) || 0;

  const ratesComparable = curUnknown === 0 && prevUnknown === 0 && curTotal > 0 && prevTotal > 0;
  const curRate = ratesComparable ? Math.round((curSchedKept / curTotal) * 100) : null;
  const prevRate = ratesComparable ? Math.round((prevSchedKept / prevTotal) * 100) : null;

  return {
    elapsedDays: Number(lastWeek.elapsed_days) || 1,
    currentKept: curKept,
    previousKept: prevKept,
    keptDelta: curKept - prevKept,
    ratesComparable,
    currentRate: curRate,
    previousRate: prevRate,
    rateDelta: ratesComparable ? curRate - prevRate : null,
    fullWeekKept: Number(lastWeek.full_week_completed_slots ?? prevKept) || 0,
    unknownScheduleDays: prevUnknown + curUnknown,
  };
}
