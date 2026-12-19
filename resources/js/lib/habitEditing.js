import { habitWeeklyTarget, isHabitScheduledOnDate } from './habitSchedule.js';
import { habitDefinition } from './savedHabitList.js';

export function editDefinitions(habits) {
  const definitions = (habits || []).map(habitDefinition).filter(Boolean);
  return JSON.parse(JSON.stringify(definitions.map(habit =>
    Object.fromEntries(Object.keys(habit).sort().map(key => [key, habit[key]]))
  )));
}

export function sameEditDefinitions(left, right) {
  return JSON.stringify(editDefinitions(left)) === JSON.stringify(editDefinitions(right));
}

export function readHabitSchedule(habit) {
  const weeklyTarget = habitWeeklyTarget(habit);
  if (weeklyTarget !== null) {
    return { type: 'weekly', days: [], weeklyTarget };
  }
  const { pausedUntil, skippedDates, startsOn, endsOn, ...recurring } = habit || {};
  const days = [1, 2, 3, 4, 5, 6, 7].filter(day =>
    isHabitScheduledOnDate(recurring, new Date(2024, 0, day))
  );
  const weekdays = days.join(',') === '1,2,3,4,5';
  const weekends = days.join(',') === '6,7';
  const type = days.length === 7 ? 'all' : weekdays ? 'weekdays' : weekends ? 'weekends' : 'custom';
  return { type, days };
}

export function rebaseHabitEdits(base, draft, remote) {
  const key = habit => String(habit.id);
  const original = new Map(editDefinitions(base).map(habit => [key(habit), habit]));
  const edited = new Map(editDefinitions(draft).map(habit => [key(habit), habit]));
  const current = new Map(editDefinitions(remote).map(habit => [key(habit), habit]));

  for (const id of original.keys()) {
    if (!edited.has(id)) current.delete(id);
  }

  for (const [id, habit] of edited) {
    const before = original.get(id);
    if (!before) {
      current.set(id, habit);
      continue;
    }
    const changes = [...new Set([...Object.keys(before), ...Object.keys(habit)])].filter(field =>
      JSON.stringify(habit[field]) !== JSON.stringify(before[field])
    );
    if (!changes.length) continue;
    const merged = { ...(current.get(id) || before) };
    for (const field of changes) {
      if (Object.hasOwn(habit, field)) merged[field] = habit[field];
      else delete merged[field];
    }
    current.set(id, merged);
  }

  // Preserve additions from the account and only reorder if the draft moved existing rows.
  const retained = [...original.keys()].filter(id => edited.has(id) && current.has(id));
  const reordered = [...edited.keys()].filter(id => retained.includes(id));
  if (retained.some((id, index) => id !== reordered[index])) {
    let index = 0;
    const retainedIds = new Set(retained);
    return [...current.keys()].map(id => current.get(retainedIds.has(id) ? reordered[index++] : id));
  }
  return [...current.values()];
}
