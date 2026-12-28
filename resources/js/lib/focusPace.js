/**
 * Pure geometry and status helpers for Release R4 (Single Main Focus, 4DX D1-D3).
 * Computes a calm 5-second inline SVG pace chart, stalled-focus check, and active-only milestones.
 * Zero second scores (never emits 0-4 XPS or health scores).
 */

export const FOCUS_OPTIMIZING_QUESTIONS = Object.freeze([
  'Are your 1–2 linked habits still the highest-leverage actions for this focus?',
  'Did the habits happen on the days you planned, or did friction get in the way?',
  'Is the target number still measuring what actually matters?',
  'Is there one small blocker you can remove before next week?',
  'Would narrowing this focus or extending the target date make it more realistic?',
]);

function parseIsoDate(value) {
  const match = String(value || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function diffDays(startIso, endIso) {
  const a = parseIsoDate(startIso);
  const b = parseIsoDate(endIso);
  if (!a || !b) return 0;
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

/**
 * Expected pace fraction [0..1] at day t out of totalDays.
 * With rampUp enabled, the first 21 days (or 35% if shorter) ease in diagonally at half slope.
 */
export function expectedPaceFraction(elapsedDays, totalDays, rampUp = false) {
  const total = Math.max(1, Number(totalDays) || 1);
  const t = Math.max(0, Math.min(total, Number(elapsedDays) || 0));
  if (!rampUp || total < 14) {
    return t / total;
  }
  const rampDays = Math.min(21, Math.round(total * 0.35));
  if (rampDays <= 0 || rampDays >= total) return t / total;
  const rampShare = (rampDays * 0.5) / (total - rampDays * 0.5);
  if (t <= rampDays) {
    return (t / rampDays) * rampShare;
  }
  return rampShare + ((t - rampDays) / (total - rampDays)) * (1 - rampShare);
}

export function buildPaceChartGeometry({
  goal,
  readings = [],
  today = '',
  width = 320,
  height = 110,
  padding = 12,
} = {}) {
  if (!goal || goal.kind !== 'numeric') return null;
  const from = Number(goal.from_value ?? goal.fromValue ?? 0);
  const to = Number(goal.to_value ?? goal.toValue ?? 0);
  const current = Number(goal.current_value ?? goal.currentValue ?? from);
  const startedOn = String(goal.started_on ?? goal.startedOn ?? '').slice(0, 10);
  const targetDate = String(goal.target_date ?? goal.targetDate ?? '').slice(0, 10);
  const rampUp = Boolean(goal.ramp_up ?? goal.rampUp);
  if (!startedOn || !targetDate || !Number.isFinite(from) || !Number.isFinite(to) || from === to) {
    return null;
  }
  const totalDays = Math.max(1, diffDays(startedOn, targetDate));
  const safeToday = /^\d{4}-\d{2}-\d{2}$/.test(String(today || '').slice(0, 10))
    ? String(today).slice(0, 10)
    : startedOn;
  const elapsedDays = Math.max(0, Math.min(totalDays, diffDays(startedOn, safeToday)));

  const innerW = Math.max(1, width - padding * 2);
  const innerH = Math.max(1, height - padding * 2);
  const xAt = (dayOffset) => padding + (Math.max(0, Math.min(totalDays, dayOffset)) / totalDays) * innerW;
  const norm = (val) => {
    const frac = (val - from) / (to - from);
    return Math.max(0, Math.min(1, frac));
  };
  const yAt = (frac) => padding + (1 - Math.max(0, Math.min(1, frac))) * innerH;

  // Pace path (2 segments if ramp-up, 1 straight line otherwise)
  const paceCoords = [];
  let rampAreaPath = '';
  if (rampUp && totalDays >= 14) {
    const rampDays = Math.min(21, Math.round(totalDays * 0.35));
    const rx = xAt(rampDays);
    const ry = yAt(expectedPaceFraction(rampDays, totalDays, true));
    paceCoords.push([xAt(0), yAt(0)]);
    paceCoords.push([rx, ry]);
    paceCoords.push([xAt(totalDays), yAt(1)]);
    const baseY = yAt(0);
    rampAreaPath = `M${xAt(0).toFixed(1)},${baseY.toFixed(1)} L${rx.toFixed(1)},${ry.toFixed(1)} L${rx.toFixed(1)},${baseY.toFixed(1)} Z`;
  } else {
    paceCoords.push([xAt(0), yAt(0)]);
    paceCoords.push([xAt(totalDays), yAt(1)]);
  }
  const pacePath = paceCoords
    .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ');

  // Actual readings path
  const rawPoints = (Array.isArray(readings) ? readings : [])
    .map((r) => ({
      date: String(r?.recorded_on ?? r?.recordedOn ?? '').slice(0, 10),
      value: Number(r?.value),
    }))
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && Number.isFinite(r.value))
    .sort((a, b) => a.date.localeCompare(b.date));

  const actualCoords = [[xAt(0), yAt(0)]];
  const actualPoints = [{
    date: startedOn,
    value: from,
    x: Number(xAt(0).toFixed(1)),
    y: Number(yAt(0).toFixed(1)),
    pct: 0,
  }];
  for (const pt of rawPoints) {
    const frac = norm(pt.value);
    const px = Number(xAt(diffDays(startedOn, pt.date)).toFixed(1));
    const py = Number(yAt(frac).toFixed(1));
    actualCoords.push([px, py]);
    actualPoints.push({
      date: pt.date,
      value: pt.value,
      x: px,
      y: py,
      pct: Math.round(frac * 100),
    });
  }
  if (!rawPoints.length && current !== from) {
    const frac = norm(current);
    const px = Number(xAt(elapsedDays).toFixed(1));
    const py = Number(yAt(frac).toFixed(1));
    actualCoords.push([px, py]);
    actualPoints.push({
      date: safeToday,
      value: current,
      x: px,
      y: py,
      pct: Math.round(frac * 100),
    });
  }
  const actualPath = actualCoords
    .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ');
  const lastActual = actualCoords[actualCoords.length - 1];

  const gridLines = [0, 0.5, 1].map((frac) => ({
    y: Number(yAt(frac).toFixed(1)),
    label: `${Math.round(frac * 100)}%`,
  }));

  const milestonePoints = (Array.isArray(goal.milestones) ? goal.milestones : [])
    .filter((m) => m && m.id && /^\d{4}-\d{2}-\d{2}$/.test(String(m.due_date || '')))
    .map((m) => {
      const offset = diffDays(startedOn, String(m.due_date));
      const pFrac = expectedPaceFraction(offset, totalDays, rampUp);
      return {
        id: String(m.id),
        label: String(m.label || ''),
        dueDate: String(m.due_date).slice(0, 10),
        done: Boolean(m.done),
        overdue: !m.done && String(m.due_date).slice(0, 10) < safeToday,
        x: Number(xAt(offset).toFixed(1)),
        y: Number(yAt(pFrac).toFixed(1)),
      };
    });

  const expectedFrac = expectedPaceFraction(elapsedDays, totalDays, rampUp);
  const actualFrac = norm(current);
  const deltaDays = Math.round((actualFrac - expectedFrac) * totalDays);
  let status = 'on_pace';
  let statusLabel = 'On pace';
  if (actualFrac >= 1) {
    status = 'achieved';
    statusLabel = 'Goal reached';
  } else if (deltaDays >= 2) {
    status = 'ahead';
    statusLabel = `${deltaDays}d ahead of pace`;
  } else if (deltaDays <= -2) {
    status = 'behind';
    statusLabel = `${Math.abs(deltaDays)}d behind pace`;
  }

  return {
    width,
    height,
    padding,
    startedOn,
    targetDate,
    pacePath,
    rampAreaPath,
    actualPath,
    gridLines,
    actualPoints,
    milestonePoints,
    todayX: Number(xAt(elapsedDays).toFixed(1)),
    lastActualX: Number(lastActual[0].toFixed(1)),
    lastActualY: Number(lastActual[1].toFixed(1)),
    expectedPercent: Math.round(expectedFrac * 100),
    actualPercent: Math.round(actualFrac * 100),
    deltaDays,
    status,
    statusLabel,
  };
}

/**
 * Keep incomplete milestones visible (including overdue ones), hiding completed items.
 */
export function filterActiveMilestones(milestones = [], today = '') {
  const safeToday = /^\d{4}-\d{2}-\d{2}$/.test(String(today || '').slice(0, 10))
    ? String(today).slice(0, 10)
    : '';
  return (Array.isArray(milestones) ? milestones : [])
    .filter((m) => m && m.id && m.done !== true)
    .map((m) => ({
      ...m,
      overdue: Boolean(safeToday && /^\d{4}-\d{2}-\d{2}$/.test(String(m.due_date || '')) && String(m.due_date) < safeToday),
    }))
    .sort((a, b) => String(a.due_date || '9999-12-31').localeCompare(String(b.due_date || '9999-12-31')));
}

/**
 * Detect when linked habits stayed >=80% consistent for 21+ days while numeric readings stayed flat.
 */
export function isFocusStalled({
  goal,
  readings = [],
  linkedConsistencyPct = 0,
  today = '',
} = {}) {
  if (!goal || goal.status !== 'active' || goal.kind !== 'numeric') return false;
  if (Number(linkedConsistencyPct) < 80) return false;
  const startedOn = String(goal.started_on ?? '').slice(0, 10);
  const safeToday = String(today || '').slice(0, 10);
  if (!startedOn || !safeToday || diffDays(startedOn, safeToday) < 21) return false;

  const sorted = (Array.isArray(readings) ? readings : [])
    .filter((r) => r && /^\d{4}-\d{2}-\d{2}$/.test(String(r.recorded_on || '').slice(0, 10)) && Number.isFinite(Number(r.value)))
    .sort((a, b) => String(a.recorded_on).localeCompare(String(b.recorded_on)));
  if (sorted.length < 2) return true;
  const recent = sorted.filter((r) => diffDays(String(r.recorded_on).slice(0, 10), safeToday) <= 21);
  if (recent.length < 2) return true;
  const firstVal = Number(recent[0].value);
  const lastVal = Number(recent[recent.length - 1].value);
  const span = Math.abs(Number(goal.to_value ?? 0) - Number(goal.from_value ?? 0)) || 1;
  return Math.abs(lastVal - firstVal) / span < 0.05;
}

/**
 * Build plain 4-row raw consistency strip (zero 0-4 XPS score).
 */
export function buildRawConsistencyStrip({
  reviewsDone = 0,
  reviewsPossible = 4,
  tweaksKept = 0,
  tweaksTotal = 0,
  linkedHabitKept = 0,
  linkedHabitScheduled = 0,
  focusLabel = '',
} = {}) {
  return [
    { id: 'reviews', label: 'Weekly reviews', value: `${Math.max(0, reviewsDone)}/${Math.max(1, reviewsPossible)}` },
    { id: 'tweaks', label: 'Weekly tweaks kept', value: tweaksTotal > 0 ? `${Math.max(0, tweaksKept)}/${tweaksTotal}` : 'None yet' },
    { id: 'lead', label: 'Focus habit consistency', value: linkedHabitScheduled > 0 ? `${Math.max(0, linkedHabitKept)}/${linkedHabitScheduled}` : 'No linked habit' },
    { id: 'lag', label: 'Focus progress', value: focusLabel || 'No active focus' },
  ];
}
