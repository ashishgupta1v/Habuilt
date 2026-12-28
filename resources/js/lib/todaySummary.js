import { isHabitScheduledOnDate } from './habitSchedule.js';
import { normalizeAfterHabitId, orderHabitsWithStacks } from './habitStacking.js';

export function buildTodaySummary(input) {
  const due = Number(input.habitsDue) || 0;
  const kept = Number(input.habitsKept) || 0;
  const streak = Number(input.streakDays) || 0;
  const reminder = String(input.nextReminderLabel || '').trim();
  const partnerState = input.partnerState || 'none';
  return {
    hero: due === 0 ? 'Nothing scheduled today' : `${kept} of ${due} kept today`,
    streak: streak === 0 ? 'No streak yet' : `${streak} day streak`,
    reminder: reminder === '' ? 'No reminder yet' : reminder,
    partner: partnerState === 'accepted_kept'
      ? 'Kept'
      : partnerState === 'accepted_not_yet'
        ? 'Not yet'
        : partnerState === 'connected_waiting'
          ? 'Partner'
          : 'No partner yet',
    showAddHabit: due === 0,
  };
}

export function buildTodayChecklist({ dueHabits, hasHabits, nextHabitId, statusFor }) {
  const remaining = [];
  const kept = [];

  for (const habit of dueHabits) {
    const status = statusFor(habit);
    (status === 'kept' ? kept : remaining).push({ habit, status });
  }

  const next = remaining.findIndex(({ habit, status }) => (
    status === 'open' && String(habit.id) === String(nextHabitId)
  ));
  const firstAction = next >= 0 ? next : remaining.findIndex(({ status }) => status === 'open' || status === 'failed');
  if (firstAction > 0) remaining.unshift(...remaining.splice(firstAction, 1));

  const state = dueHabits.length === 0
    ? (hasHabits ? 'rest' : 'empty')
    : (remaining.length === 0 ? 'complete' : 'active');
  return {
    state,
    remaining,
    kept,
    nextHabitId: firstAction >= 0 ? remaining[0].habit.id : null,
  };
}

const PHASE_BUCKETS = [
  { id: 'morning', label: 'Morning' },
  { id: 'midday', label: 'Midday' },
  { id: 'evening', label: 'Evening' },
  { id: 'anytime', label: 'Anytime' },
];

/**
 * Resolve a start time (`HH:MM`) into its Calm daily rhythm phase.
 */
export function habitPhaseForStart(startTime) {
  const match = String(startTime || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return PHASE_BUCKETS[3];
  const hour = Number(match[1]);
  if (!Number.isFinite(hour) || hour < 0 || hour > 23) return PHASE_BUCKETS[3];
  if (hour < 12) return PHASE_BUCKETS[0];
  if (hour < 17) return PHASE_BUCKETS[1];
  return PHASE_BUCKETS[2];
}

function startSortMinutes(habit, startFn) {
  const candidates = [
    startFn(habit),
    habit?.startTime,
    habit?.time,
  ];
  for (const raw of candidates) {
    const match = String(raw || '').trim().match(/^(\d{1,2}):(\d{2})$/);
    if (match) {
      const hour = Number(match[1]);
      const minute = Number(match[2]);
      if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) return hour * 60 + minute;
    }
  }
  const nameMatch = String(habit?.name || '').trim().match(/^(\d{1,2}):(\d{2})\b/);
  if (nameMatch) {
    const hour = Number(nameMatch[1]);
    const minute = Number(nameMatch[2]);
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) return hour * 60 + minute;
  }
  return Number.POSITIVE_INFINITY;
}

/**
 * Keep the active spotlight item first for fast primary focus and group remaining
 * open items into Morning, Midday, Evening, and Anytime blocks.
 */
export function groupRemainingHabits({ remaining, nextHabitId, startTimeFor, phaseForHabit }) {
  if (!Array.isArray(remaining) || remaining.length === 0) return [];
  const startFn = typeof startTimeFor === 'function' ? startTimeFor : ((habit) => habit?.startTime || '');
  const hasSpotlight = nextHabitId != null && String(remaining[0]?.habit?.id) === String(nextHabitId);
  const sections = [];

  if (hasSpotlight) {
    sections.push({
      id: 'next',
      label: '',
      isNext: true,
      rows: [remaining[0]],
    });
  }

  const tail = hasSpotlight ? remaining.slice(1) : remaining;
  if (tail.length === 0) return sections;

  const grouped = new Map(PHASE_BUCKETS.map((bucket) => [bucket.id, []]));
  const phaseById = new Map();
  for (const row of tail) {
    const id = String(row?.habit?.id ?? '');
    if (id) phaseById.set(id, phaseForHabit?.(row.habit) ?? habitPhaseForStart(startFn(row.habit)).id);
  }
  for (let i = 0; i < tail.length; i += 1) {
    const row = tail[i];
    let phase = phaseForHabit?.(row.habit) ?? habitPhaseForStart(startFn(row.habit)).id;
    // Let an Anytime stacked child join its open parent's phase directly.
    if (phase === 'anytime') {
      const parentId = normalizeAfterHabitId(row?.habit?.afterHabitId);
      const parentPhase = parentId ? phaseById.get(parentId) : null;
      if (parentPhase && parentPhase !== 'anytime') {
        phase = parentPhase;
      }
    }
    grouped.get(phase).push({ row, index: i, sortMin: startSortMinutes(row.habit, startFn) });
  }

  for (const bucket of PHASE_BUCKETS) {
    const entries = grouped.get(bucket.id);
    if (entries && entries.length > 0) {
      entries.sort((a, b) => (a.sortMin - b.sortMin) || (a.index - b.index));
      sections.push({
        id: bucket.id,
        label: bucket.label,
        isNext: false,
        rows: orderHabitsWithStacks(entries.map((entry) => entry.row)),
      });
    }
  }

  return sections;
}

function normalizeTodayThresholds(thresholds) {
  const fullNum = Number(thresholds?.full);
  if (!thresholds || !Number.isFinite(fullNum) || fullNum <= 0) return null;
  const floor = Math.max(1, Number(thresholds.floor) || 1);
  const half = Math.max(floor + 1, Number(thresholds.half) || floor + 1);
  const full = Math.max(half + 1, fullNum);
  return { floor, half, full };
}

/**
 * Summarize today's earned points alongside Light, Solid, and Full goal thresholds.
 */
export function describeTodayGoalProgress({ points, thresholds }) {
  const pts = Math.max(0, Math.round(Number(points) || 0));
  const pointsLabel = `${pts} ${pts === 1 ? 'pt' : 'pts'}`;
  const limits = normalizeTodayThresholds(thresholds);

  if (!limits) {
    return { pointsLabel, badgeText: '', tone: 'neutral' };
  }

  const { floor, half, full } = limits;

  if (pts >= full) {
    return { pointsLabel, badgeText: 'Full goal met', tone: 'full' };
  }
  if (pts >= half) {
    return { pointsLabel, badgeText: `Solid met (Full ${full})`, tone: 'solid' };
  }
  if (pts >= floor) {
    return { pointsLabel, badgeText: `Light met (Solid ${half})`, tone: 'light' };
  }
  return { pointsLabel, badgeText: `Light goal ${floor} pts`, tone: 'open' };
}

/**
 * Return segmented Light/Solid/Full milestone pills with completion state for Today progress UI.
 */
export function buildTodayTierSteps({ points, thresholds }) {
  const limits = normalizeTodayThresholds(thresholds);
  if (!limits) return [];
  const pts = Math.max(0, Math.round(Number(points) || 0));
  return [
    { id: 'light', label: 'Light', target: limits.floor, reached: pts >= limits.floor },
    { id: 'solid', label: 'Solid', target: limits.half, reached: pts >= limits.half },
    { id: 'full', label: 'Full', target: limits.full, reached: pts >= limits.full },
  ];
}

export function todayMutationIds(items, userId, monthKey, day) {
  const ids = new Set();
  for (const { type, payload } of items) {
    if ((type === 'INSERT' || type === 'DELETE')
      && payload?.userId === userId && payload.monthKey === monthKey
      && Number(payload.day) === Number(day) && payload.habitId != null) {
      ids.add(String(payload.habitId).toLowerCase());
    }
  }
  return ids;
}

function dayNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function habitDueOnDate(habit, date) {
  if (!habit || habit.archived) return false;
  return isHabitScheduledOnDate(habit, date);
}

function completedOnDay(habit, day) {
  return Array.isArray(habit?.completed_days) && habit.completed_days.some((value) => dayNumber(value) === day);
}

function clockLabel(habit) {
  if (habit?.startTime) return String(habit.startTime);
  const match = String(habit?.name || '').match(/\b(\d{1,2}:\d{2})\b/);
  return match ? match[1] : '';
}

function nextReminderLabel(habits, now) {
  const minutesNow = now.getHours() * 60 + now.getMinutes();
  const slots = habits.map((habit) => {
    const label = clockLabel(habit);
    const match = label.match(/(\d{1,2}):(\d{2})/);
    if (!match) return null;
    return { label, minutes: Number(match[1]) * 60 + Number(match[2]) };
  }).filter(Boolean).sort((a, b) => a.minutes - b.minutes);
  const upcoming = slots.find((slot) => slot.minutes >= minutesNow) || slots[0];
  return upcoming ? upcoming.label : '';
}

export function summarizeDashboardState(state, date = new Date(), partnerState = 'none') {
  const habits = Array.isArray(state?.habits) ? state.habits : [];
  const day = date.getDate();
  const due = habits.filter((habit) => habitDueOnDate(habit, date));
  const kept = due.filter((habit) => completedOnDay(habit, day));
  let streak = 0;
  for (let cursor = kept.length > 0 ? day : day - 1; cursor >= 1; cursor -= 1) {
    const cursorDate = new Date(date.getFullYear(), date.getMonth(), cursor);
    const keptThatDay = habits.some((habit) => habitDueOnDate(habit, cursorDate) && completedOnDay(habit, cursor));
    if (!keptThatDay) break;
    streak += 1;
  }
  return buildTodaySummary({
    habitsDue: due.length,
    habitsKept: kept.length,
    streakDays: streak,
    nextReminderLabel: nextReminderLabel(due.filter((habit) => !completedOnDay(habit, day)), date),
    partnerState,
  });
}

function partnerStateFromStorage(storage) {
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (!key || !key.startsWith('habuilt_partner_connection_')) continue;
    try {
      const row = JSON.parse(storage.getItem(key) || 'null');
      const status = String(row?.status || '').toLowerCase();
      if (status === 'connected' || status === 'accepted' || status === 'active') return 'accepted_not_yet';
    } catch {
      /* a damaged partner row stays unread */
    }
  }
  return 'none';
}

function readDashboardState(storage, date) {
  const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  let current = null;
  let currentStamp = '';
  let newest = null;
  let newestStamp = '';
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (!key || !key.startsWith('habuilt.dashboard.')) continue;
    let parsed = null;
    try { parsed = JSON.parse(storage.getItem(key) || 'null'); } catch { parsed = null; }
    if (!parsed || typeof parsed !== 'object') continue;
    const stamp = String(parsed.updated_at || '');
    if (key.endsWith(`.${month}`) && stamp >= currentStamp) {
      current = parsed;
      currentStamp = stamp;
    }
    if (stamp >= newestStamp) {
      newest = parsed;
      newestStamp = stamp;
    }
  }
  return current || newest;
}

export function readStoredTodaySummary(storage, date = new Date()) {
  const empty = buildTodaySummary({
    habitsDue: 0,
    habitsKept: 0,
    streakDays: 0,
    nextReminderLabel: '',
    partnerState: 'none',
  });
  if (!storage || typeof storage.key !== 'function') return empty;
  try {
    return summarizeDashboardState(readDashboardState(storage, date) || {}, date, partnerStateFromStorage(storage));
  } catch {
    return empty;
  }
}
