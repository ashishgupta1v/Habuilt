/**
 * Pure deterministic Private Review Assistant (Release 2).
 * Reads aggregate check-in counts and habit definitions ONLY.
 * Never reads private reflection notes, never calls any network or AI service.
 */

const PRESET_LABELS = Object.freeze({
  trim_or_floor: 'Trim target or add a floor',
  weekly_frequency: 'Set a weekly goal',
  shift_time: 'Shift start time +30 min',
  pause_week: 'Pause for 1 week',
});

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
