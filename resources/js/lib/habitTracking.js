export function normalizeTrackingMode(habit) {
  if (!habit || typeof habit !== 'object') return 'binary';
  const raw = String(habit.trackingMode || 'binary').trim().toLowerCase();
  if (raw === 'count' || raw === 'duration') {
    const target = Number(habit.targetValue);
    if (Number.isFinite(target) && target > 0) return raw;
  }
  return 'binary';
}

export function isQuantitativeHabit(habit) {
  return normalizeTrackingMode(habit) !== 'binary';
}

export function habitTargetValue(habit) {
  if (!isQuantitativeHabit(habit)) return null;
  const target = Number(habit.targetValue);
  return Number.isFinite(target) && target > 0 ? Math.min(999999, Math.round(target * 100) / 100) : null;
}

export function habitUnitLabel(habit) {
  const mode = normalizeTrackingMode(habit);
  if (mode === 'binary') return '';
  const unit = String(habit.unit || '').trim().slice(0, 32);
  if (unit) return unit;
  return mode === 'duration' ? 'min' : 'times';
}

export function habitStepValue(habit) {
  const mode = normalizeTrackingMode(habit);
  const target = habitTargetValue(habit);
  if (mode === 'binary' || target === null) return 1;
  const raw = Number(habit.stepValue);
  if (Number.isFinite(raw) && raw > 0) {
    return Math.min(target, Math.round(raw * 100) / 100);
  }
  const unit = habitUnitLabel(habit).toLowerCase();
  if (mode === 'duration') return target >= 10 ? 5 : 1;
  if (unit === 'ml' && target >= 500) return 250;
  return 1;
}

export function habitFloorValue(habit) {
  if (!isQuantitativeHabit(habit)) return null;
  const target = habitTargetValue(habit);
  const raw = Number(habit.floorValue);
  if (!Number.isFinite(raw) || raw <= 0 || target === null) return null;
  return Math.min(target, Math.round(raw * 100) / 100);
}

export function habitFloorLabel(habit) {
  return String(habit?.floorLabel || '').trim().slice(0, 80);
}

export function habitHasFloor(habit) {
  if (!habit || typeof habit !== 'object') return false;
  if (habitFloorLabel(habit) !== '') return true;
  if (habitFloorValue(habit) !== null) return true;
  const fp = Number(habit.floorPoints);
  return Number.isFinite(fp) && fp >= 1;
}

export function habitFloorPoints(habit) {
  const full = Math.max(1, Math.min(100, Math.round(Number(habit?.points) || 1)));
  const configured = Number(habit?.floorPoints);
  if (Number.isFinite(configured) && configured >= 1) {
    return Math.max(1, Math.min(full, Math.round(configured)));
  }
  return full <= 1 ? 1 : Math.max(1, Math.ceil(full / 2));
}

export function isKeptCheckInRow(row) {
  if (!row || typeof row !== 'object') return false;
  const tier = String(row.completion_tier || 'full').trim().toLowerCase();
  return tier !== 'partial';
}

export function formatProgressValue(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  if (Math.abs(num - Math.round(num)) < 1e-6) return String(Math.round(num));
  return String(Math.round(num * 100) / 100);
}

export function formatHabitTargetSummary(habit) {
  const target = habitTargetValue(habit);
  if (target === null) return '';
  return `${formatProgressValue(target)} ${habitUnitLabel(habit)}`;
}

export function formatRowProgressText(habit, row) {
  const target = habitTargetValue(habit) ?? (row?.target_value != null ? Number(row.target_value) : null);
  const unit = habitUnitLabel(habit) || String(row?.unit || '').trim();
  const progress = row?.progress_value != null && Number.isFinite(Number(row.progress_value))
    ? Number(row.progress_value)
    : null;
  const tier = String(row?.completion_tier || '').toLowerCase();

  if (target !== null && target > 0 && progress !== null) {
    const base = `${formatProgressValue(progress)} / ${formatProgressValue(target)}${unit ? ` ${unit}` : ''}`;
    if (tier === 'floor') return `Floor · ${base}`;
    return base;
  }
  if (tier === 'floor') {
    return habitFloorLabel(habit) ? `Floor · ${habitFloorLabel(habit)}` : 'Floor kept';
  }
  return '';
}

export function resolveSteppedCheckIn(habit, currentRow) {
  const target = habitTargetValue(habit);
  if (target === null) {
    return {
      progressValue: null,
      completionTier: 'full',
      points: Math.max(1, Math.round(Number(habit?.points) || 1)),
    };
  }
  const current = currentRow?.progress_value != null && Number.isFinite(Number(currentRow.progress_value))
    ? Number(currentRow.progress_value)
    : 0;
  const step = habitStepValue(habit);
  const nextVal = Math.min(target, Math.round((current + step) * 100) / 100);
  const floorVal = habitFloorValue(habit);
  const fullPts = Math.max(1, Math.round(Number(habit?.points) || 1));

  if (nextVal >= target) {
    return { progressValue: nextVal, completionTier: 'full', points: fullPts };
  }
  if (floorVal !== null && nextVal >= floorVal) {
    return { progressValue: nextVal, completionTier: 'floor', points: habitFloorPoints(habit) };
  }
  return { progressValue: nextVal, completionTier: 'partial', points: 0 };
}

export function resolveFloorCheckIn(habit) {
  const floorVal = habitFloorValue(habit);
  return {
    progressValue: isQuantitativeHabit(habit) ? floorVal : null,
    completionTier: 'floor',
    points: habitFloorPoints(habit),
  };
}

export function resolveFullCheckIn(habit) {
  return {
    progressValue: habitTargetValue(habit),
    completionTier: 'full',
    points: Math.max(1, Math.round(Number(habit?.points) || 1)),
  };
}
