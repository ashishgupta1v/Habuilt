/**
 * Pure helpers for Phase 5C-2a Habit Stacking, Anchors & Follow-up Nudges.
 * Anchors are soft links: children stay due on their own schedule, cycles are forbidden,
 * and visual grouping caps indentation at 1 level for calm mobile scannability.
 */

export const FOLLOW_UP_DELAYS = Object.freeze([0, 5, 15]);

export const FOLLOW_UP_DELAY_OPTIONS = Object.freeze([
  { value: '', label: 'In-app only' },
  { value: '0', label: 'Right after' },
  { value: '5', label: '5 min later' },
  { value: '15', label: '15 min later' },
]);

export const ANCHOR_CUE_CHIPS = Object.freeze([
  'After morning coffee',
  'Right after lunch',
  'After brushing teeth',
  'When I close my laptop',
]);

export const APPROACH_CUE_CHIPS = Object.freeze([
  'Start by taking 3 slow breaths',
  'Keep tools visible where I start',
  'Notice how I feel right after',
]);

export const CRAFT_LADDER_CHIPS = Object.freeze([
  'Add one quiet detail',
  'Focus on smooth form first',
  'Trim distractions for the first 2 min',
]);

export const STUCK_HELP_OPTIONS = Object.freeze([
  { id: 'too_big', label: 'Too big?', suggestion: '2-minute version' },
  { id: 'wrong_time', label: 'Wrong time?', suggestion: '+30 min' },
  { id: 'need_rest', label: 'Need rest?', suggestion: 'pause_7d' },
]);

export function normalizeAfterHabitId(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  return text ? text.slice(0, 120) : null;
}

export function normalizeFollowUpDelay(value) {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isInteger(num) && FOLLOW_UP_DELAYS.includes(num) ? num : null;
}

export function wouldCreateStackCycle(habits, childId, candidateParentId) {
  const child = String(childId || '').trim();
  const parent = String(candidateParentId || '').trim();
  if (!parent) return false;
  if (child && parent === child) return true;
  const parentById = new Map();
  for (const habit of Array.isArray(habits) ? habits : []) {
    if (!habit || habit.id == null) continue;
    const afterId = normalizeAfterHabitId(habit.afterHabitId);
    if (afterId) parentById.set(String(habit.id), afterId);
  }
  const visited = new Set(child ? [child] : []);
  let cursor = parent;
  while (cursor) {
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    cursor = parentById.get(cursor) || '';
  }
  return false;
}

export function availableAnchorHabits(habits, currentHabitId = '') {
  const selfId = String(currentHabitId || '').trim();
  const list = Array.isArray(habits) ? habits : [];
  return list.filter((habit) => {
    if (!habit || habit.id == null || habit.archived === true) return false;
    const hid = String(habit.id);
    if (selfId && hid === selfId) return false;
    return !wouldCreateStackCycle(list, selfId, hid);
  });
}

export function clearStackReferences(habits, removedOrArchivedId) {
  const target = String(removedOrArchivedId || '').trim();
  if (!target) return Array.isArray(habits) ? habits : [];
  return (Array.isArray(habits) ? habits : []).map((habit) => {
    if (!habit || normalizeAfterHabitId(habit.afterHabitId) !== target) return habit;
    const next = { ...habit };
    delete next.afterHabitId;
    delete next.followUpDelayMinutes;
    return next;
  });
}

function cleanDisplayTitle(name) {
  const raw = String(name || '').trim();
  const stripped = raw.replace(/^\d{1,2}:\d{2}\s+(?=\S)/, '').trim();
  return stripped || raw || 'Habit';
}

export function resolveStackAnchorMeta(habit, habitsById, context = {}) {
  const parentId = normalizeAfterHabitId(habit?.afterHabitId);
  if (!parentId || !(habitsById instanceof Map)) return null;
  const parent = habitsById.get(parentId);
  if (!parent || parent.archived === true) return null;

  const dateKey = typeof context.dateKey === 'string' ? context.dateKey : '';
  const isPaused = dateKey && typeof parent.pausedUntil === 'string' && parent.pausedUntil.trim() > dateKey;
  const isSkipped = dateKey && Array.isArray(parent.skippedDates) && parent.skippedDates.includes(dateKey);
  const isKept = typeof context.isParentKept === 'function' ? Boolean(context.isParentKept(parent)) : false;
  const isDue = typeof context.isParentDue === 'function' ? Boolean(context.isParentDue(parent)) : true;

  let contextLabel = '';
  if (isKept) contextLabel = 'kept';
  else if (isPaused) contextLabel = 'paused';
  else if (isSkipped) contextLabel = 'skipped today';
  else if (!isDue) contextLabel = 'not scheduled today';

  return {
    parentId,
    parentName: cleanDisplayTitle(parent.name),
    contextLabel,
  };
}

/**
 * Reorder a phase's rows so stacked children sit immediately beneath their parent
 * (capped at 1 indent level even for multi-step chains).
 */
export function orderHabitsWithStacks(rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (list.length <= 1) {
    return list.map((row) => ({ ...row, stackDepth: 0 }));
  }
  const byId = new Map();
  const orderIndex = new Map();
  for (let i = 0; i < list.length; i += 1) {
    const id = String(list[i]?.habit?.id ?? '');
    if (!id) continue;
    byId.set(id, list[i]);
    orderIndex.set(id, i);
  }

  const childrenByParent = new Map();
  const isNested = new Set();
  for (const row of list) {
    const childId = String(row?.habit?.id ?? '');
    const parentId = normalizeAfterHabitId(row?.habit?.afterHabitId);
    if (!childId || !parentId || parentId === childId || !byId.has(parentId)) continue;
    isNested.add(childId);
    if (!childrenByParent.has(parentId)) childrenByParent.set(parentId, []);
    childrenByParent.get(parentId).push(row);
  }

  if (isNested.size === 0) {
    return list.map((row) => ({ ...row, stackDepth: 0 }));
  }

  const emitted = new Set();
  const result = [];
  const appendWithChildren = (row, depth) => {
    const id = String(row?.habit?.id ?? '');
    if (!id || emitted.has(id)) return;
    emitted.add(id);
    result.push({ ...row, stackDepth: Math.min(1, depth) });
    const children = (childrenByParent.get(id) || [])
      .slice()
      .sort((a, b) => (orderIndex.get(String(a.habit.id)) ?? 0) - (orderIndex.get(String(b.habit.id)) ?? 0));
    for (const child of children) {
      appendWithChildren(child, 1);
    }
  };

  for (const row of list) {
    const id = String(row?.habit?.id ?? '');
    if (id && !isNested.has(id)) appendWithChildren(row, 0);
  }
  // Safety net if input somehow contained an unsanitized cycle.
  for (const row of list) {
    appendWithChildren(row, 0);
  }
  return result;
}

function clockSortValue(habit) {
  const raw = String(habit?.startTime || habit?.time || '').trim();
  const match = raw.match(/^(\d{1,2}):(\d{2})$/) || String(habit?.name || '').trim().match(/^(\d{1,2}):(\d{2})\b/);
  if (!match) return 24 * 60 + 1;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function eligibleFollowUpChildren({ habits, parentHabitId, dateKey, isDue, isKept }) {
  const parentId = String(parentHabitId || '').trim();
  if (!parentId) return [];
  const list = Array.isArray(habits) ? habits : [];
  return list
    .map((habit, index) => ({ habit, index }))
    .filter(({ habit }) => {
      if (!habit || habit.id == null || habit.archived === true) return false;
      if (normalizeAfterHabitId(habit.afterHabitId) !== parentId) return false;
      if (dateKey && typeof habit.pausedUntil === 'string' && habit.pausedUntil.trim() > dateKey) return false;
      if (dateKey && Array.isArray(habit.skippedDates) && habit.skippedDates.includes(dateKey)) return false;
      if (typeof isDue === 'function' && !isDue(habit)) return false;
      if (typeof isKept === 'function' && isKept(habit)) return false;
      return true;
    })
    .sort((a, b) => {
      const diff = clockSortValue(a.habit) - clockSortValue(b.habit);
      return diff !== 0 ? diff : a.index - b.index;
    })
    .map(({ habit }) => habit);
}
