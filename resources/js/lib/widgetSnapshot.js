export function widgetConfirmedDays(habit, monthKey, rows) {
  if (!Array.isArray(rows)) return habit.completed_days || [];
  const id = String(habit.id).toLowerCase();
  return [...new Set(rows.filter(row => !row.pending && row.month_key === monthKey
    && String(row.completion_tier || 'full').toLowerCase() !== 'partial'
    && String(row.habit_id).toLowerCase() === id).map(row => Number(row.day)))].sort((a, b) => a - b);
}

export function mergeGuestWidgetDays(habits, nativeData, owner, monthKey) {
  if (!nativeData?.habitsJson || nativeData.userId !== owner || nativeData.snapshotDate?.slice(0, 7) !== monthKey) return false;
  const widgetHabits = JSON.parse(nativeData.habitsJson);
  if (!Array.isArray(widgetHabits)) return false;
  let changed = false;
  for (const habit of habits) {
    const widget = widgetHabits.find(item => String(item?.id) === String(habit.id));
    if (!Array.isArray(widget?.completed_days)) continue;
    const existing = new Set((habit.completed_days || []).map(Number));
    for (const day of widget.completed_days.map(Number)) {
      if (!Number.isInteger(day) || day < 1 || day > 31 || existing.has(day)) continue;
      existing.add(day);
      changed = true;
    }
    habit.completed_days = [...existing].sort((a, b) => a - b);
  }
  return changed;
}
