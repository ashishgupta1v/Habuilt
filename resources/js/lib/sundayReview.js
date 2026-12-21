/**
 * Weekly review counts from loaded check-ins.
 * An unchecked habit stays open on its scheduled day. Only past days can add misses.
 * Historical schedules and saved check-ins are independent.
 */

import { habitWeeklyTarget, isHabitActiveOnDate, isHabitScheduledOnDate } from './habitSchedule.js';

function parseDay(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function dayKey(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function weekStartOf(date, weekStart = 'mon') {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const weekday = copy.getDay(); // Sun=0..Sat=6
  const distance = String(weekStart).toLowerCase() === 'sun' ? weekday : (weekday === 0 ? 6 : weekday - 1);
  copy.setDate(copy.getDate() - distance);
  return copy;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function weekReviewTitle(weekStart, weekEnd) {
  const start = parseDay(weekStart);
  const end = parseDay(weekEnd);
  if (!start || !end) return 'This week';
  if (dayKey(start) === dayKey(end)) return `Week of ${start.getDate()} ${MONTHS[start.getMonth()]}`;
  if (start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()) {
    return `Week of ${start.getDate()}-${end.getDate()} ${MONTHS[start.getMonth()]}`;
  }
  return `Week of ${start.getDate()} ${MONTHS[start.getMonth()]}-${end.getDate()} ${MONTHS[end.getMonth()]}`;
}

export function scheduleDefinitionsOnDate(date, currentDate, habits, history) {
  if (date >= currentDate) return habits;
  for (let index = history.length - 1; index >= 0; index -= 1) {
    if (history[index].from <= date) return history[index].habits;
  }
  return null;
}

export function checkInDayCounts(date, definitions, keptIds) {
  const scheduled = new Set();
  for (const habit of definitions || []) {
    const rawId = typeof habit === 'object' ? habit?.id ?? habit?.habit_id : habit;
    const id = String(rawId ?? '').trim();
    if (id && habit?.archived !== true && habitWeeklyTarget(habit) === null && isHabitScheduledOnDate(habit, date)) {
      scheduled.add(id);
    }
  }
  return {
    scheduled: scheduled.size,
    completed: keptIds.size,
    scheduledCompleted: [...keptIds].filter((id) => scheduled.has(id)).length,
    scheduleKnown: definitions !== null,
  };
}

function summarizeWindow({ done, sourceHabits, anchorDate, weekStart, history, currentDate }) {
  const anchorText = dayKey(anchorDate);
  let completed = 0;
  let scheduledCompleted = 0;
  let unknownDays = 0;
  let open = 0;
  let missed = 0;
  const days = [];
  const weeklyTrackers = new Map();
  const byHabit = {};

  for (let offset = 0; offset < 7; offset += 1) {
    const dayDate = new Date(weekStart);
    dayDate.setDate(dayDate.getDate() + offset);
    const key = dayKey(dayDate);
    const isToday = key === anchorText;
    const isFuture = key > anchorText;
    const definitions = scheduleDefinitionsOnDate(key, currentDate, sourceHabits, history);
    for (const habit of definitions || []) {
      if (!habit || typeof habit !== 'object' || habit.archived === true) continue;
      const id = String(habit.id ?? habit.habit_id ?? '').trim();
      if (!id) continue;
      const target = habitWeeklyTarget(habit);
      if (target !== null) {
        if (!weeklyTrackers.has(id)) {
          weeklyTrackers.set(id, { id, name: String(habit.name || id), target, activeDays: 0, activeDaysLeft: 0, scheduleKnown: definitions !== null });
        } else {
          const current = weeklyTrackers.get(id);
          current.target = target;
          current.scheduleKnown = current.scheduleKnown && (definitions !== null);
          if (habit.name) current.name = String(habit.name);
        }
        const tracker = weeklyTrackers.get(id);
        if (isHabitActiveOnDate(habit, dayDate)) {
          tracker.activeDays += 1;
          const keptOnDay = !isFuture && Boolean(done.get(key)?.has(id));
          if ((isFuture || isToday) && !keptOnDay) tracker.activeDaysLeft += 1;
        }
        continue;
      }
      if (!isFuture && isHabitScheduledOnDate(habit, dayDate)) {
        if (!byHabit[id]) byHabit[id] = { kept: 0, scheduled: 0, missed: 0, scheduleKnown: true };
        byHabit[id].scheduled += 1;
        if (done.get(key)?.has(id)) byHabit[id].kept += 1;
        else if (!isToday) byHabit[id].missed += 1;
      }
    }
    const counts = checkInDayCounts(dayDate, definitions, done.get(key) ?? new Set());
    if (!isFuture) {
      completed += counts.completed;
      scheduledCompleted += counts.scheduledCompleted;
      if (!counts.scheduleKnown) unknownDays += 1;
      const unkept = counts.scheduled - counts.scheduledCompleted;
      if (isToday) open += unkept;
      else missed += unkept;
    }

    days.push({
      date: key,
      label: DAYS[dayDate.getDay()],
      day: dayDate.getDate(),
      ...counts,
      isToday,
      isFuture,
    });
  }

  const weeklyGoals = [];
  for (const tracker of weeklyTrackers.values()) {
    let keptThisWeek = 0;
    for (let offset = 0; offset < 7; offset += 1) {
      const d = new Date(weekStart);
      d.setDate(d.getDate() + offset);
      const k = dayKey(d);
      if (k <= anchorText && done.get(k)?.has(tracker.id)) keptThisWeek += 1;
    }
    const effectiveTarget = Math.min(tracker.target, Math.max(tracker.activeDays, Math.min(tracker.target, keptThisWeek)));
    const remaining = Math.max(0, effectiveTarget - keptThisWeek);
    const openForHabit = Math.min(remaining, tracker.activeDaysLeft);
    const missedForHabit = Math.max(0, remaining - tracker.activeDaysLeft);
    scheduledCompleted += Math.min(keptThisWeek, effectiveTarget);
    open += openForHabit;
    missed += missedForHabit;
    if (effectiveTarget > 0 || keptThisWeek > 0) {
      weeklyGoals.push({
        id: tracker.id,
        name: tracker.name,
        target: tracker.target,
        effective_target: effectiveTarget,
        kept: keptThisWeek,
        remaining,
        open: openForHabit,
        missed: missedForHabit,
        met: remaining === 0,
        active_days_left: tracker.activeDaysLeft,
      });
      byHabit[tracker.id] = {
        kept: keptThisWeek,
        scheduled: effectiveTarget,
        missed: missedForHabit,
        scheduleKnown: tracker.scheduleKnown,
      };
    }
  }

  return { completed, scheduledCompleted, unknownDays, open, missed, days, weeklyGoals, byHabit };
}

export function summarizeSundayReview({ checkIns = [], habitIds = [], habits = null, today, history = [], currentDate = today, weekStart: weekStartPref = 'mon' }) {
  const todayDate = parseDay(today) || new Date();
  const todayText = dayKey(todayDate);
  const weekStart = weekStartOf(todayDate, weekStartPref);
  const start = dayKey(weekStart);
  const sourceHabits = habits ?? habitIds;
  const done = new Map();
  for (const row of checkIns) {
    if (String(row?.completion_tier || 'full').toLowerCase() === 'partial') continue;
    const date = String(row?.completed_on || row?.completedOn || '').slice(0, 10);
    const habitId = String(row?.habit_id || row?.habitId || '').trim();
    if (!date || !habitId || date > todayText) continue;
    if (!done.has(date)) done.set(date, new Set());
    done.get(date).add(habitId);
  }

  const current = summarizeWindow({ done, sourceHabits, anchorDate: todayDate, weekStart, history, currentDate: currentDate || todayText });
  const lastWeekStart = new Date(weekStart);
  lastWeekStart.setDate(lastWeekStart.getDate() - 7);
  const lastSameDay = new Date(todayDate);
  lastSameDay.setDate(lastSameDay.getDate() - 7);
  const lastSame = summarizeWindow({ done, sourceHabits, anchorDate: lastSameDay, weekStart: lastWeekStart, history, currentDate: currentDate || todayText });
  const lastFullEnd = new Date(lastWeekStart);
  lastFullEnd.setDate(lastFullEnd.getDate() + 6);
  const lastFull = summarizeWindow({ done, sourceHabits, anchorDate: lastFullEnd, weekStart: lastWeekStart, history, currentDate: currentDate || todayText });
  const elapsedDays = Math.round((todayDate.getTime() - weekStart.getTime()) / 86400000) + 1;

  let streak = 0;
  const cursor = new Date(todayDate);
  if (!done.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (done.has(dayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
    if (streak > 3660) break;
  }

  const title = weekReviewTitle(start, todayText);
  const coverage = current.unknownDays ? `\nSchedule history unavailable for ${current.unknownDays} ${current.unknownDays === 1 ? 'day' : 'days'}` : '';
  return {
    title,
    week_start: start,
    week_end: todayText,
    completed_slots: current.completed,
    scheduled_completed_slots: current.scheduledCompleted,
    unknown_schedule_days: current.unknownDays,
    open_slots: current.open,
    missed_slots: current.missed,
    streak,
    days: current.days,
    weekly_goals: current.weeklyGoals,
    last_week: {
      week_start: dayKey(lastWeekStart),
      week_end: dayKey(lastSameDay),
      elapsed_days: elapsedDays,
      completed_slots: lastSame.completed,
      scheduled_completed_slots: lastSame.scheduledCompleted,
      open_slots: lastSame.open,
      missed_slots: lastSame.missed,
      unknown_schedule_days: lastSame.unknownDays,
      full_week_completed_slots: lastFull.completed,
      full_week_scheduled_completed_slots: lastFull.scheduledCompleted,
    },
    habit_comparisons: lastSame.byHabit,
    share_text: `${title}\nCompleted: ${current.completed}\nOpen today: ${current.open}\nMissed: ${current.missed}\nStreak: ${streak} days${coverage}`,
  };
}

export function checkInsFromHabits(habits, year, month) {
  const rows = [];
  const monthKey = `${year}-${String(month).padStart(2, '0')}`;
  for (const habit of habits || []) {
    const habitId = String(habit?.id || '');
    if (!habitId) continue;
    for (const day of habit.completed_days || []) {
      const dayNumber = Number(day);
      if (!dayNumber) continue;
      rows.push({
        habit_id: habitId,
        completed_on: `${monthKey}-${String(dayNumber).padStart(2, '0')}`,
      });
    }
  }
  return rows;
}

export function summarizeWeekByHabit({ checkIns = [], habits = [], today, history = [], currentDate = today, weekStart: weekStartPref = 'mon' }) {
  const todayDate = parseDay(today) || new Date();
  const todayText = dayKey(todayDate);
  const weekStart = weekStartOf(todayDate, weekStartPref);
  const doneByHabit = new Map();
  const cutoffDate = dayKey(weekStart);

  for (const row of checkIns) {
    if (String(row?.completion_tier || 'full').toLowerCase() === 'partial') continue;
    const date = String(row?.completed_on || row?.completedOn || '').slice(0, 10);
    const habitId = String(row?.habit_id || row?.habitId || '').trim();
    if (!date || !habitId || date < cutoffDate || date > todayText) continue;
    if (!doneByHabit.has(habitId)) doneByHabit.set(habitId, new Set());
    doneByHabit.get(habitId).add(date);
  }

  const byHabit = new Map();
  const weeklyTrackers = new Map();
  for (const habit of habits || []) {
    const id = String(habit?.id ?? '').trim();
    if (!id || habit?.archived === true) continue;
    byHabit.set(id, { id, name: String(habit.name || id), kept: 0, scheduled: 0, missed: 0, openToday: 0 });
  }

  for (let offset = 0; offset < 7; offset += 1) {
    const dayDate = new Date(weekStart);
    dayDate.setDate(dayDate.getDate() + offset);
    const key = dayKey(dayDate);
    const isFuture = key > todayText;
    const definitions = scheduleDefinitionsOnDate(key, currentDate || todayText, habits, history) || [];
    for (const def of definitions) {
      const id = String(typeof def === 'object' ? def?.id ?? def?.habit_id : def).trim();
      const target = byHabit.get(id);
      if (!target || def?.archived === true) continue;
      const wTarget = habitWeeklyTarget(def);
      if (wTarget !== null) {
        if (!weeklyTrackers.has(id)) weeklyTrackers.set(id, { target: wTarget, activeDays: 0, activeDaysLeft: 0 });
        else weeklyTrackers.get(id).target = wTarget;
        const tr = weeklyTrackers.get(id);
        if (isHabitActiveOnDate(def, dayDate)) {
          tr.activeDays += 1;
          const keptOnDay = !isFuture && Boolean(doneByHabit.get(id)?.has(key));
          if ((isFuture || key === todayText) && !keptOnDay) tr.activeDaysLeft += 1;
        }
        continue;
      }
      if (isFuture || !isHabitScheduledOnDate(def, dayDate)) continue;
      target.scheduled += 1;
      if (doneByHabit.get(id)?.has(key)) target.kept += 1;
      else if (key === todayText) target.openToday += 1;
      else target.missed += 1;
    }
  }

  for (const [id, tr] of weeklyTrackers.entries()) {
    const target = byHabit.get(id);
    if (!target) continue;
    const kept = doneByHabit.get(id)?.size || 0;
    const effectiveTarget = Math.min(tr.target, Math.max(tr.activeDays, Math.min(tr.target, kept)));
    const remaining = Math.max(0, effectiveTarget - kept);
    target.kept = kept;
    target.scheduled = effectiveTarget;
    target.openToday = Math.min(remaining, tr.activeDaysLeft);
    target.missed = Math.max(0, remaining - tr.activeDaysLeft);
    target.isWeeklyQuota = true;
  }

  return [...byHabit.values()]
    .filter((entry) => entry.scheduled > 0)
    .map((entry) => ({
      ...entry,
      ratio: entry.kept + entry.missed > 0 ? entry.kept / (entry.kept + entry.missed) : 1,
    }))
    .sort((a, b) => a.ratio - b.ratio || b.missed - a.missed || a.name.localeCompare(b.name));
}
