/**
 * Weekly review counts from loaded check-ins.
 * An unchecked habit stays open on its scheduled day. Only past days can add misses.
 * Historical schedules and saved check-ins are independent.
 */

import { isHabitScheduledOnDate } from './habitSchedule.js';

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

function mondayOf(date) {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const weekday = copy.getDay();
  const distance = weekday === 0 ? 6 : weekday - 1;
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
    if (id && habit?.archived !== true && isHabitScheduledOnDate(habit, date)) scheduled.add(id);
  }
  return {
    scheduled: scheduled.size,
    completed: keptIds.size,
    scheduledCompleted: [...keptIds].filter((id) => scheduled.has(id)).length,
    scheduleKnown: definitions !== null,
  };
}

export function summarizeSundayReview({ checkIns = [], habitIds = [], habits = null, today, history = [], currentDate = today }) {
  const todayDate = parseDay(today) || new Date();
  const todayText = dayKey(todayDate);
  const weekStart = mondayOf(todayDate);
  const start = dayKey(weekStart);
  const done = new Map();
  for (const row of checkIns) {
    const date = String(row?.completed_on || row?.completedOn || '').slice(0, 10);
    const habitId = String(row?.habit_id || row?.habitId || '').trim();
    if (!date || !habitId || date > todayText) continue;
    if (!done.has(date)) done.set(date, new Set());
    done.get(date).add(habitId);
  }

  let completed = 0;
  let scheduledCompleted = 0;
  let unknownDays = 0;
  let open = 0;
  let missed = 0;
  const days = [];
  for (let offset = 0; offset < 7; offset += 1) {
    const dayDate = new Date(weekStart);
    dayDate.setDate(dayDate.getDate() + offset);
    const key = dayKey(dayDate);
    const isToday = key === todayText;
    const isFuture = key > todayText;
    const definitions = scheduleDefinitionsOnDate(key, currentDate || todayText, habits ?? habitIds, history);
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

  let streak = 0;
  const cursor = new Date(todayDate);
  if (!done.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (done.has(dayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
    if (streak > 3660) break;
  }

  const title = weekReviewTitle(start, todayText);
  const coverage = unknownDays ? `\nSchedule history unavailable for ${unknownDays} ${unknownDays === 1 ? 'day' : 'days'}` : '';
  return {
    title,
    week_start: start,
    week_end: todayText,
    completed_slots: completed,
    scheduled_completed_slots: scheduledCompleted,
    unknown_schedule_days: unknownDays,
    open_slots: open,
    missed_slots: missed,
    streak,
    days,
    share_text: `${title}\nCompleted: ${completed}\nOpen today: ${open}\nMissed: ${missed}\nStreak: ${streak} days${coverage}`,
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

export function summarizeWeekByHabit({ checkIns = [], habits = [], today, history = [], currentDate = today }) {
  const todayDate = parseDay(today) || new Date();
  const todayText = dayKey(todayDate);
  const weekStart = mondayOf(todayDate);
  const doneByHabit = new Map();
  const cutoffDate = dayKey(weekStart);

  for (const row of checkIns) {
    const date = String(row?.completed_on || row?.completedOn || '').slice(0, 10);
    const habitId = String(row?.habit_id || row?.habitId || '').trim();
    if (!date || !habitId || date < cutoffDate || date > todayText) continue;
    if (!doneByHabit.has(habitId)) doneByHabit.set(habitId, new Set());
    doneByHabit.get(habitId).add(date);
  }

  const byHabit = new Map();
  for (const habit of habits || []) {
    const id = String(habit?.id ?? '').trim();
    if (!id || habit?.archived === true) continue;
    byHabit.set(id, { id, name: String(habit.name || id), kept: 0, scheduled: 0, missed: 0, openToday: 0 });
  }

  for (let offset = 0; offset < 7; offset += 1) {
    const dayDate = new Date(weekStart);
    dayDate.setDate(dayDate.getDate() + offset);
    const key = dayKey(dayDate);
    if (key > todayText) break;
    const definitions = scheduleDefinitionsOnDate(key, currentDate || todayText, habits, history) || [];
    for (const def of definitions) {
      const id = String(typeof def === 'object' ? def?.id ?? def?.habit_id : def).trim();
      const target = byHabit.get(id);
      if (!target || def?.archived === true || !isHabitScheduledOnDate(def, dayDate)) continue;
      target.scheduled += 1;
      if (doneByHabit.get(id)?.has(key)) target.kept += 1;
      else if (key === todayText) target.openToday += 1;
      else target.missed += 1;
    }
  }

  return [...byHabit.values()]
    .filter((entry) => entry.scheduled > 0)
    .map((entry) => ({
      ...entry,
      ratio: entry.kept + entry.missed > 0 ? entry.kept / (entry.kept + entry.missed) : 1,
    }))
    .sort((a, b) => a.ratio - b.ratio || b.missed - a.missed || a.name.localeCompare(b.name));
}
