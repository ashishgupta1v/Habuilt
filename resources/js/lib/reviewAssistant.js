/**
 * Pure deterministic Private Review Assistant (Release 2).
 * Reads aggregate check-in counts and habit definitions ONLY.
 * Never reads private reflection notes, never calls any network or AI service.
 */

const PRESET_LABELS = Object.freeze({
  trim_or_floor: 'Trim target or add a floor',
  raise_slightly: 'Raise slightly',
  weekly_frequency: 'Set a weekly goal',
  shift_time: 'Shift start time +30 min',
  pause_week: 'Pause for 1 week',
});

function parseIsoDay(value) {
  const match = String(value || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function daysBetween(startDate, endDate) {
  if (!startDate || !endDate) return null;
  return Math.floor((endDate.getTime() - startDate.getTime()) / 86400000);
}

/**
 * Four-path drift tip (Silva Ch. 20, calm framing).
 * Flags when 4+ active habits started in the last 14 days while kept rate < 50%.
 */
export function detectDriftTip({ habits = [], weekHabits = [], today = '' } = {}) {
  const todayObj = parseIsoDay(today);
  if (!todayObj) return null;
  const recentAdded = (Array.isArray(habits) ? habits : []).filter((habit) => {
    if (!habit || habit.archived === true) return false;
    const rawOrigin = String(habit.startsOn || habit.createdAt || habit.created_at || '').slice(0, 10);
    const origin = parseIsoDay(rawOrigin);
    if (!origin) return false;
    const age = daysBetween(origin, todayObj);
    return age !== null && age >= 0 && age <= 14;
  });
  if (recentAdded.length < 4) return null;
  let kept = 0;
  let missed = 0;
  for (const row of Array.isArray(weekHabits) ? weekHabits : []) {
    if (!row) continue;
    kept += Math.max(0, Number(row.kept) || 0);
    missed += Math.max(0, Number(row.missed) || 0);
  }
  const total = kept + missed;
  if (total < 4 || kept / total >= 0.5) return null;
  return {
    kind: 'drift',
    recentCount: recentAdded.length,
    message: 'You added several habits recently and less than half were kept this week. Consider steadying what you have before adding more.',
  };
}

/**
 * Graceful 14-day re-entry helper.
 * Never reads private reflection notes or currentSeason.
 */
export function detectReentryHabits({ habits = [], checkIns = [], today = '' } = {}) {
  const todayObj = parseIsoDay(today);
  if (!todayObj) return [];
  const todayKey = `${todayObj.getFullYear()}-${String(todayObj.getMonth() + 1).padStart(2, '0')}-${String(todayObj.getDate()).padStart(2, '0')}`;
  const lastKeptByHabit = new Map();
  for (const row of Array.isArray(checkIns) ? checkIns : []) {
    if (!row) continue;
    if (String(row.completion_tier || 'full').trim().toLowerCase() === 'partial') continue;
    const id = String(row.habit_id ?? row.habitId ?? '').trim();
    const dayStr = String(row.completed_on || '').slice(0, 10);
    if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(dayStr)) continue;
    const prev = lastKeptByHabit.get(id);
    if (!prev || dayStr > prev) lastKeptByHabit.set(id, dayStr);
  }

  const out = [];
  for (const habit of Array.isArray(habits) ? habits : []) {
    if (!habit || !habit.id || habit.archived === true) continue;
    if (String(habit.pausedUntil || '').slice(0, 10) >= todayKey) continue;
    if (Array.isArray(habit.skippedDates) && habit.skippedDates.includes(todayKey)) continue;
    const id = String(habit.id);
    const referenceStr = lastKeptByHabit.get(id) || String(habit.startsOn || habit.createdAt || habit.created_at || '').slice(0, 10);
    const refDate = parseIsoDay(referenceStr);
    if (!refDate) continue;
    const quietDays = daysBetween(refDate, todayObj);
    if (quietDays === null || quietDays < 14) continue;
    out.push({
      id,
      name: String(habit.name || id),
      quietDays,
      options: ['restart_small', 'move_time', 'archive'],
    });
  }
  return out
    .sort((a, b) => b.quietDays - a.quietDays || a.name.localeCompare(b.name))
    .slice(0, 3);
}

function isQuantHabit(habit) {
  if (!habit) return false;
  const mode = String(habit.trackingMode || '').toLowerCase();
  return (mode === 'count' || mode === 'duration') && Number(habit.targetValue) > 1;
}

function isDailyOrHighFreq(habit) {
  if (!habit) return false;
  const type = String(habit.scheduleType || habit.schedule || 'daily').toLowerCase();
  if (type === 'daily' || type === 'all' || type === 'weekdays') return true;
  if (type === 'custom' && Array.isArray(habit.customDays) && habit.customDays.length >= 5) return true;
  return false;
}

function isTimedHabit(habit) {
  return Boolean(habit && habit.isTimed !== false && /^\d{1,2}:\d{2}$/.test(String(habit.startTime || habit.time || '').trim()));
}

/**
 * Choose one concrete, reversible experiment recommendation from aggregate week stats.
 * Returns { headline, kind: 'suggest'|'steady'|'empty', recommendation: {...}|null }.
 */
export function buildPrivateReviewInsight({
  completedSlots = 0,
  scheduledCompletedSlots = 0,
  openSlots = 0,
  missedSlots = 0,
  unknownScheduleDays = 0,
  weekHabits = [],
  lastWeek = null,
  habitComparisons = {},
  habits = [],
} = {}) {
  const kept = Math.max(0, Number(scheduledCompletedSlots) || 0);
  const open = Math.max(0, Number(openSlots) || 0);
  const missed = Math.max(0, Number(missedSlots) || 0);
  const total = kept + open + missed;

  // Compute week-over-week headline delta only when schedules are comparable
  let deltaText = '';
  if (
    unknownScheduleDays === 0
    && lastWeek
    && Number.isFinite(lastWeek.completed_slots)
    && Number.isFinite(lastWeek.missed_slots)
  ) {
    const prevTotal = (Number(lastWeek.scheduled_completed_slots ?? lastWeek.completed_slots) || 0)
      + (Number(lastWeek.open_slots) || 0)
      + (Number(lastWeek.missed_slots) || 0);
    if (prevTotal > 0 && total > 0) {
      const curRate = Math.round((kept / total) * 100);
      const prevRate = Math.round(((Number(lastWeek.scheduled_completed_slots ?? lastWeek.completed_slots) || 0) / prevTotal) * 100);
      const diff = curRate - prevRate;
      if (diff > 0) deltaText = ` (+${diff}% vs last week)`;
      else if (diff < 0) deltaText = ` (${diff}% vs last week)`;
      else deltaText = ' (steady vs last week)';
    }
  }

  let headline = 'A fresh week is ready.';
  if (total > 0) {
    headline = `${kept} of ${total} scheduled check-ins kept so far${deltaText}.`;
  } else if (completedSlots > 0) {
    headline = `${completedSlots} check-ins recorded this week.`;
  }

  const habitById = new Map(
    (Array.isArray(habits) ? habits : [])
      .filter((h) => h && h.id && h.archived !== true)
      .map((h) => [String(h.id), h]),
  );

  const candidates = (Array.isArray(weekHabits) ? weekHabits : [])
    .filter((entry) => entry && Number(entry.missed) > 0 && habitById.has(String(entry.id)))
    .map((entry) => {
      const id = String(entry.id);
      const habit = habitById.get(id);
      const prev = habitComparisons?.[id] || null;
      const curKept = Math.max(0, Number(entry.kept) || 0);
      const curMissed = Math.max(0, Number(entry.missed) || 0);
      const curRate = (curKept + curMissed) > 0 ? curKept / (curKept + curMissed) : 0;
      const prevTotal = prev && prev.scheduleKnown ? (Number(prev.kept) || 0) + (Number(prev.missed) || 0) : 0;
      const prevRate = prevTotal > 0 ? (Number(prev.kept) || 0) / prevTotal : null;
      const droppedFromLastWeek = prevRate !== null ? (prevRate - curRate) : 0;
      const score = curMissed * 2 + Math.max(0, droppedFromLastWeek * 3) + (curKept === 0 ? 1 : 0);
      return { id, name: entry.name || habit.name || 'Habit', habit, curKept, curMissed, prev, prevRate, droppedFromLastWeek, score };
    })
    .sort((a, b) => b.score - a.score || b.curMissed - a.curMissed || a.name.localeCompare(b.name));

  if (!candidates.length) {
    if (kept >= 3 && missed === 0) {
      return {
        headline,
        kind: 'steady',
        recommendation: null,
        summary: 'Nothing needs changing this week — your current schedule is holding steady.',
      };
    }
    return {
      headline,
      kind: 'empty',
      recommendation: null,
      summary: 'Keep checking in as usual. A tailored suggestion appears once a pattern shows up.',
    };
  }

  const top = candidates[0];
  let preset = 'shift_time';
  let suggestion = `Try shifting "${top.name}" by 30 minutes to an easier slot.`;

  if (isQuantHabit(top.habit)) {
    preset = 'trim_or_floor';
    suggestion = `Try trimming "${top.name}" or setting a smaller minimum floor.`;
  } else if (isDailyOrHighFreq(top.habit) && top.curMissed >= 3 && top.curKept > 0) {
    preset = 'weekly_frequency';
    suggestion = `Try switching "${top.name}" to a calmer weekly target.`;
  } else if (top.curKept === 0 && top.prev && (top.prev.kept === 0 || (top.prevRate !== null && top.prevRate <= 0.3))) {
    preset = 'pause_week';
    suggestion = `Try pausing "${top.name}" for one week so you can reset without pressure.`;
  } else if (isTimedHabit(top.habit) && top.curMissed >= 2) {
    preset = 'shift_time';
    suggestion = `Try moving "${top.name}" 30 minutes later.`;
  } else if (top.curKept === 0) {
    preset = 'pause_week';
    suggestion = `Try pausing "${top.name}" for one week to lighten your load.`;
  } else {
    preset = 'trim_or_floor';
    suggestion = `Try a smaller floor version for "${top.name}" on busy days.`;
  }

  const reasonParts = [`Missed ${top.curMissed} ${top.curMissed === 1 ? 'time' : 'times'} this week`];
  if (top.prev && top.prev.scheduleKnown && top.droppedFromLastWeek > 0.05) {
    reasonParts.push(`down from ${top.prev.kept} of ${(Number(top.prev.kept) || 0) + (Number(top.prev.missed) || 0)} last week`);
  } else if (top.curKept > 0) {
    reasonParts.push(`kept ${top.curKept}`);
  }

  return {
    headline,
    kind: 'suggest',
    summary: suggestion,
    recommendation: {
      habitId: top.id,
      habitName: top.name,
      preset,
      presetLabel: PRESET_LABELS[preset] || 'Try a small change',
      reason: `${reasonParts.join(' · ')}.`,
      missed: top.curMissed,
      kept: top.curKept,
    },
  };
}
