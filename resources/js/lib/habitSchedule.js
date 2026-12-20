/**
 * One schedule rule for the checklist, reminders, calendar, and weekly review.
 * Fields match the habit definition: schedule, scheduleType, daysOfWeek, days,
 * customDays, weeklyTarget, startsOn, endsOn, pausedUntil, skippedDates.
 * Sunday is 0. A custom list may use 7 for Sunday.
 */

export function isIsoDateKey(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

export function scheduleDateKey(date) {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

export function parseScheduleDate(dateKey) {
  const match = String(dateKey || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return scheduleDateKey(date) === `${match[1]}-${match[2]}-${match[3]}` ? date : null;
}

export function habitWeeklyTarget(habit) {
  if (!habit || typeof habit !== 'object') return null;
  const type = habit.scheduleType || habit.schedule || null;
  if (type !== 'weekly') return null;
  const num = Number(habit.weeklyTarget);
  if (!Number.isInteger(num) || num < 1) return 3;
  return Math.min(6, num);
}

export function isWeeklyQuotaHabit(habit) {
  return habitWeeklyTarget(habit) !== null;
}

export function isHabitWithinDateBounds(habit, dateKey) {
  if (!habit || !isIsoDateKey(dateKey)) return true;
  const startsOn = typeof habit.startsOn === 'string' ? habit.startsOn.trim() : '';
  if (isIsoDateKey(startsOn) && dateKey < startsOn) return false;
  const endsOn = typeof habit.endsOn === 'string' ? habit.endsOn.trim() : '';
  if (isIsoDateKey(endsOn) && dateKey > endsOn) return false;
  return true;
}

export function isHabitActiveOnDate(habit, date) {
  if (!habit || !(date instanceof Date) || Number.isNaN(date.getTime())) return true;
  const dateKey = scheduleDateKey(date);
  if (!isHabitWithinDateBounds(habit, dateKey)) {
    return false;
  }
  const pausedUntil = typeof habit.pausedUntil === 'string' ? habit.pausedUntil.trim() : '';
  if (isIsoDateKey(pausedUntil) && dateKey < pausedUntil) {
    return false;
  }
  if (Array.isArray(habit.skippedDates) && habit.skippedDates.includes(dateKey)) {
    return false;
  }
  return true;
}

export function isHabitScheduledOnDate(habit, date) {
  if (!habit || !(date instanceof Date) || Number.isNaN(date.getTime())) return true;
  if (!isHabitActiveOnDate(habit, date)) {
    return false;
  }
  if (isWeeklyQuotaHabit(habit)) {
    return true;
  }
  const dow = date.getDay();
  const scheduleType = habit.scheduleType || habit.schedule || null;
  const daysOfWeek = Array.isArray(habit.daysOfWeek) && habit.daysOfWeek.length > 0
    ? habit.daysOfWeek.map(Number)
    : null;
  const customDays = Array.isArray(habit.customDays) && habit.customDays.length > 0
    ? habit.customDays.map(Number)
    : (scheduleType === 'custom' && Array.isArray(habit.days) ? habit.days.map(Number) : null);
  const days = Array.isArray(habit.days) && habit.days.length > 0 ? habit.days.map(Number) : null;

  if (daysOfWeek) return daysOfWeek.includes(dow);
  if (scheduleType === 'weekdays') return dow >= 1 && dow <= 5;
  if (scheduleType === 'weekends') return dow === 0 || dow === 6;
  if (scheduleType === 'custom' && customDays) {
    const customDow = dow === 0 ? 7 : dow;
    return customDays.includes(customDow) || customDays.includes(dow);
  }
  if (!habit.scheduleType && !habit.daysOfWeek && days) {
    return days.includes(dow);
  }
  return true;
}

export function isHabitScheduledForDayNumber(habit, dayNum, year, month) {
  const day = Number(dayNum);
  const y = Number(year);
  const m = Number(month);
  if (!day || !y || !m) return true;
  return isHabitScheduledOnDate(habit, new Date(y, m - 1, day));
}

export function weekDateKeysForDate(date, weekStart = 'mon') {
  const base = date instanceof Date ? new Date(date.getFullYear(), date.getMonth(), date.getDate()) : parseScheduleDate(date);
  if (!base || Number.isNaN(base.getTime())) return [];
  const weekday = base.getDay(); // Sun=0..Sat=6
  const distance = String(weekStart).toLowerCase() === 'sun' ? weekday : (weekday === 0 ? 6 : weekday - 1);
  const start = new Date(base.getFullYear(), base.getMonth(), base.getDate() - distance);
  const keys = [];
  for (let offset = 0; offset < 7; offset += 1) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset);
    keys.push(scheduleDateKey(d));
  }
  return keys;
}

export function habitWeeklyProgress(habit, date, completedDates, weekStart = 'mon') {
  const target = habitWeeklyTarget(habit);
  if (target === null) return null;
  const targetDate = date instanceof Date ? date : parseScheduleDate(date);
  if (!targetDate) return null;
  const dateKey = scheduleDateKey(targetDate);
  const weekKeys = weekDateKeysForDate(targetDate, weekStart);
  const doneSet = completedDates instanceof Set ? completedDates : new Set(completedDates || []);

  let keptThisWeek = 0;
  let activeDaysInWeek = 0;
  for (const key of weekKeys) {
    const d = parseScheduleDate(key);
    if (d && isHabitActiveOnDate(habit, d)) {
      activeDaysInWeek += 1;
    }
    if (doneSet.has(key)) {
      keptThisWeek += 1;
    }
  }
  const effectiveTarget = Math.min(target, Math.max(activeDaysInWeek, keptThisWeek > 0 ? Math.min(target, keptThisWeek) : 0));
  const keptOnDate = doneSet.has(dateKey);
  const quotaMet = effectiveTarget > 0 ? keptThisWeek >= effectiveTarget : true;
  return {
    target,
    effectiveTarget: effectiveTarget || target,
    keptThisWeek,
    keptOnDate,
    quotaMet,
    remainingThisWeek: Math.max(0, (effectiveTarget || target) - keptThisWeek),
    weekKeys,
  };
}

export function isHabitDueOnDate(habit, date, completedDates, weekStart = 'mon') {
  if (!isHabitScheduledOnDate(habit, date)) return false;
  if (!isWeeklyQuotaHabit(habit)) return true;
  const progress = habitWeeklyProgress(habit, date, completedDates, weekStart);
  if (!progress) return true;
  return progress.keptOnDate || !progress.quotaMet;
}
