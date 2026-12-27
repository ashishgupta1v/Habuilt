/**
 * Pure helpers for Phase 5C-2b:
 * - Stateless /#routine=... link encoding/decoding (definitions only, zero server storage)
 * - QR length cap & canonical origin handling for Android/localhost wrappers
 * - Safe import preview remapping with cycle breaking & case-insensitive dedupe
 * - Curated starter library reusing PROTOCOL_ARCHETYPES + 3 small starter packs
 */

export const ROUTINE_SHARE_PREFIX_RAW = 'j.';
export const ROUTINE_SHARE_PREFIX_ZIP = 'z.';
export const ROUTINE_QR_MAX_CHARS = 2200;
export const ROUTINE_MAX_HABITS = 50;
export const ROUTINE_PRODUCTION_ORIGIN = 'https://habuilt.com';

const ALLOWED_CATEGORIES = new Set(['fitness', 'nutrition', 'work', 'family', 'rest', 'ops']);
const ALLOWED_SLOTS = new Set(['morning', 'work', 'evening', 'anytime']);
const ALLOWED_SCHEDULES = new Set(['daily', 'all', 'weekdays', 'weekends', 'custom', 'weekly']);
const ALLOWED_TRACKING_MODES = new Set(['count', 'duration']);

export const SMALL_STARTER_PACKS = Object.freeze([
  {
    id: 'starter-morning-reset',
    title: 'Morning reset',
    badge: '3 habits',
    description: 'Hydrate, step outside for light, and pick your one priority before opening messages.',
    habits: [
      { id: 'mr-1', name: 'Drink a glass of water', points: 1, category: 'nutrition', isTimed: true, startTime: '07:00', endTime: '07:10', timeSlot: 'morning', scheduleType: 'daily', hint: 'Leave a glass on the counter the night before.' },
      { id: 'mr-2', name: '10-minute morning walk', points: 2, category: 'fitness', isTimed: true, startTime: '07:15', endTime: '07:25', timeSlot: 'morning', scheduleType: 'daily', afterHabitId: 'mr-1', hint: 'Right after finishing water.' },
      { id: 'mr-3', name: 'Write today’s top priority', points: 1, category: 'work', isTimed: true, startTime: '07:30', endTime: '07:35', timeSlot: 'morning', scheduleType: 'daily', afterHabitId: 'mr-2', hint: 'One clear line before checking email.' },
    ],
  },
  {
    id: 'starter-workday-focus',
    title: 'Workday focus',
    badge: '3 habits',
    description: 'One protected focus block, a short midday reset, and a calm end-of-day shutdown.',
    habits: [
      { id: 'wf-1', name: 'Focus block (45 min)', points: 2, category: 'work', isTimed: true, startTime: '09:30', endTime: '10:15', timeSlot: 'work', scheduleType: 'weekdays', trackingMode: 'duration', targetValue: 45, unit: 'min', stepValue: 15, hint: 'Silence notifications first.' },
      { id: 'wf-2', name: 'Post-lunch walk (10 min)', points: 1, category: 'fitness', isTimed: true, startTime: '13:30', endTime: '13:40', timeSlot: 'work', scheduleType: 'weekdays', hint: 'Step away from your screen after eating.' },
      { id: 'wf-3', name: 'Close tabs & list tomorrow’s first step', points: 1, category: 'work', isTimed: true, startTime: '17:30', endTime: '17:40', timeSlot: 'evening', scheduleType: 'weekdays', hint: 'When I close my laptop.' },
    ],
  },
  {
    id: 'starter-evening-winddown',
    title: 'Evening wind-down',
    badge: '3 habits',
    description: 'Tidy one small space, read a few pages, and park devices outside the bedroom.',
    habits: [
      { id: 'ew-1', name: 'Five-minute tidy', points: 1, category: 'rest', isTimed: true, startTime: '20:30', endTime: '20:35', timeSlot: 'evening', scheduleType: 'daily', hint: 'Clear one surface before sitting down.' },
      { id: 'ew-2', name: 'Read 10 pages', points: 2, category: 'rest', isTimed: true, startTime: '21:15', endTime: '21:35', timeSlot: 'evening', scheduleType: 'daily', afterHabitId: 'ew-1', floorLabel: 'Read 1 page', floorPoints: 1, hint: 'Paper book on the nightstand.' },
      { id: 'ew-3', name: 'Charge phone outside bedroom', points: 1, category: 'rest', isTimed: true, startTime: '22:00', endTime: '22:05', timeSlot: 'evening', scheduleType: 'daily', afterHabitId: 'ew-2', hint: 'Right after reading.' },
    ],
  },
  {
    id: 'starter-create-before-scroll',
    title: 'Create before scrolling',
    badge: '5 habits',
    description: 'Start with a few quiet breaths, one line written, and fresh air before checking feeds.',
    habits: [
      { id: 'cb-1', name: '6 slow breaths before news', points: 1, category: 'rest', isTimed: true, startTime: '07:00', endTime: '07:05', timeSlot: 'morning', scheduleType: 'daily', floorLabel: '2 slow breaths', floorPoints: 1, hint: 'Before unlocking any news or social app.' },
      { id: 'cb-2', name: 'Write 1 line before feeds', points: 1, category: 'work', isTimed: true, startTime: '07:05', endTime: '07:10', timeSlot: 'morning', scheduleType: 'daily', afterHabitId: 'cb-1', hint: 'One plain sentence on paper or notes.' },
      { id: 'cb-3', name: '5 min fresh air', points: 1, category: 'fitness', isTimed: true, startTime: '07:15', endTime: '07:20', timeSlot: 'morning', scheduleType: 'daily', afterHabitId: 'cb-2', floorLabel: 'Open window for 1 min', floorPoints: 1, hint: 'Step outside with no earbuds.' },
      { id: 'cb-4', name: 'Clear 1 surface before bed', points: 1, category: 'rest', isTimed: true, startTime: '21:15', endTime: '21:20', timeSlot: 'evening', scheduleType: 'daily', hint: 'Reset one desk or counter for tomorrow.' },
      { id: 'cb-5', name: 'Quiet audio wind-down (5 min)', points: 1, category: 'rest', isTimed: true, startTime: '21:30', endTime: '21:35', timeSlot: 'evening', scheduleType: 'daily', hint: 'Calm music or silence before sleep.' },
    ],
  },
  {
    id: 'starter-screen-free-minds',
    title: 'Screen-free minds',
    badge: '4 habits',
    description: 'Small offline prompts for recall, writing, noticing, and everyday family stories.',
    habits: [
      { id: 'sf-1', name: 'Recall 3 details from yesterday', points: 1, category: 'rest', isTimed: false, timeSlot: 'anytime', scheduleType: 'daily', hint: 'Pause for 1 minute before checking your phone.' },
      { id: 'sf-2', name: 'Write 1 short paragraph offline', points: 1, category: 'work', isTimed: false, timeSlot: 'anytime', scheduleType: 'daily', floorLabel: 'Write 1 sentence', floorPoints: 1, hint: 'Notebook and pen on the table.' },
      { id: 'sf-3', name: 'Notice 1 pattern outside', points: 1, category: 'fitness', isTimed: false, timeSlot: 'anytime', scheduleType: 'daily', hint: 'Light, trees, or sounds during any walk.' },
      { id: 'sf-4', name: 'Ask 1 family story', points: 1, category: 'family', isTimed: true, startTime: '19:30', endTime: '19:40', timeSlot: 'evening', scheduleType: 'daily', hint: 'One open question at dinner or a call.' },
    ],
  },
  {
    id: 'starter-relationship-household',
    title: 'Relationship & household',
    badge: '3 habits',
    description: 'Small daily touchpoints for listening closely, appreciation, and calm hellos.',
    habits: [
      { id: 'rh-1', name: '10-min uninterrupted check-in', points: 2, category: 'family', isTimed: true, startTime: '19:00', endTime: '19:10', timeSlot: 'evening', scheduleType: 'daily', floorLabel: '2-min phone-free check-in', floorPoints: 1, hint: 'Phones away; reflect back what you heard before replying.' },
      { id: 'rh-2', name: '1 honest thank-you note', points: 1, category: 'family', isTimed: false, timeSlot: 'anytime', scheduleType: 'daily', hint: 'Name one specific small thing someone did.' },
      { id: 'rh-3', name: 'Unhurried hello or hug', points: 1, category: 'family', isTimed: true, startTime: '18:15', endTime: '18:20', timeSlot: 'evening', scheduleType: 'daily', hint: 'Pause at the door for ten full seconds.' },
    ],
  },
]);

function stripClockPrefix(name) {
  const raw = String(name || '').trim();
  const match = raw.match(/^(\d{1,2}:\d{2})\s+(.+)$/);
  return match ? { time: match[1].padStart(5, '0'), title: match[2].trim() } : { time: '', title: raw };
}

function normalizeClock(value) {
  const match = String(value || '').trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!match) return '';
  return `${String(Number(match[1])).padStart(2, '0')}:${match[2]}`;
}

function addMinutesClock(clock, mins = 30) {
  const norm = normalizeClock(clock);
  if (!norm) return '';
  const [h, m] = norm.split(':').map(Number);
  const total = ((h * 60 + m + mins) % 1440 + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function resolveShareOrigin(loc = typeof window !== 'undefined' ? window.location : null) {
  if (!loc || typeof loc.origin !== 'string' || !loc.origin) return ROUTINE_PRODUCTION_ORIGIN;
  const origin = loc.origin.trim();
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return ROUTINE_PRODUCTION_ORIGIN;
  if (/^(capacitor|ionic|file):/i.test(origin) || origin === 'null') return ROUTINE_PRODUCTION_ORIGIN;
  return origin.replace(/\/+$/, '');
}

/**
 * Extract clean, shareable definitions only (never check-ins, notes, pauses, skips, or account metadata).
 */
export function pickShareableDefinitions(habits, title = 'Habuilt routine') {
  const safeTitle = String(title || 'Habuilt routine').trim().slice(0, 80) || 'Habuilt routine';
  const rawList = Array.isArray(habits) ? habits : [];
  const cleanList = [];

  for (const habit of rawList) {
    if (!habit || typeof habit !== 'object' || habit.archived === true) continue;
    const rawId = String(habit.id || '').trim().slice(0, 80);
    const parsed = stripClockPrefix(habit.name);
    const name = (parsed.title || String(habit.name || '')).trim().slice(0, 120);
    if (!name) continue;

    const startTime = normalizeClock(habit.startTime || (habit.isTimed === false ? '' : habit.time) || parsed.time);
    const isTimed = habit.isTimed === false ? false : Boolean(startTime);
    const endTime = isTimed ? (normalizeClock(habit.endTime) || addMinutesClock(startTime, 30)) : '';
    const pointsNum = Number(habit.points);
    const points = Number.isFinite(pointsNum) ? Math.max(1, Math.min(100, Math.round(pointsNum))) : 1;
    const category = ALLOWED_CATEGORIES.has(String(habit.category || '').toLowerCase())
      ? String(habit.category).toLowerCase()
      : 'ops';
    const timeSlot = ALLOWED_SLOTS.has(String(habit.timeSlot || '').toLowerCase())
      ? String(habit.timeSlot).toLowerCase()
      : (isTimed ? 'morning' : 'anytime');

    const rawSched = String(habit.scheduleType || habit.schedule || 'daily').toLowerCase();
    const scheduleType = ALLOWED_SCHEDULES.has(rawSched)
      ? (rawSched === 'all' ? 'daily' : rawSched)
      : 'daily';

    const def = {
      id: rawId || `s-${cleanList.length + 1}`,
      name,
      points,
      category,
      isTimed,
      timeSlot,
      scheduleType,
    };
    if (isTimed && startTime) {
      def.startTime = startTime;
      def.endTime = endTime && endTime !== startTime ? endTime : addMinutesClock(startTime, 30);
    }
    if (scheduleType === 'custom' && Array.isArray(habit.customDays)) {
      const days = [...new Set(habit.customDays.map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))].sort((a, b) => a - b);
      if (days.length > 0) def.customDays = days;
      else def.scheduleType = 'daily';
    }
    if (scheduleType === 'weekly') {
      const wt = Number(habit.weeklyTarget);
      def.weeklyTarget = Number.isInteger(wt) ? Math.max(1, Math.min(6, wt)) : 3;
    }
    const hint = String(habit.hint || '').trim().slice(0, 180);
    if (hint) def.hint = hint;

    const mode = String(habit.trackingMode || '').toLowerCase();
    const targetVal = Number(habit.targetValue);
    if (ALLOWED_TRACKING_MODES.has(mode) && Number.isFinite(targetVal) && targetVal > 0 && targetVal <= 999999) {
      def.trackingMode = mode;
      def.targetValue = Math.round(targetVal * 100) / 100;
      const unit = String(habit.unit || (mode === 'duration' ? 'min' : 'times')).trim().slice(0, 32);
      if (unit) def.unit = unit;
      const stepVal = Number(habit.stepValue);
      if (Number.isFinite(stepVal) && stepVal > 0 && stepVal <= def.targetValue) {
        def.stepValue = Math.round(stepVal * 100) / 100;
      }
      const floorVal = Number(habit.floorValue);
      if (Number.isFinite(floorVal) && floorVal > 0 && floorVal <= def.targetValue) {
        def.floorValue = Math.round(floorVal * 100) / 100;
      }
    }
    const floorLabel = String(habit.floorLabel || '').trim().slice(0, 80);
    if (floorLabel) def.floorLabel = floorLabel;
    const floorPts = Number(habit.floorPoints);
    if (Number.isInteger(floorPts) && floorPts >= 1) {
      def.floorPoints = Math.min(points, floorPts);
    }
    const afterId = String(habit.afterHabitId || '').trim().slice(0, 80);
    if (afterId) def.afterHabitId = afterId;

    cleanList.push(def);
    if (cleanList.length >= ROUTINE_MAX_HABITS) break;
  }

  // Strip dangling, self, or cyclic afterHabitId links inside the shared batch.
  const idSet = new Set(cleanList.map((h) => h.id));
  const parentById = new Map(cleanList.filter((h) => h.afterHabitId && idSet.has(h.afterHabitId) && h.afterHabitId !== h.id).map((h) => [h.id, h.afterHabitId]));
  for (const h of cleanList) {
    if (!h.afterHabitId) continue;
    if (!parentById.has(h.id)) {
      delete h.afterHabitId;
      continue;
    }
    const visited = new Set([h.id]);
    let cursor = h.afterHabitId;
    let cyclic = false;
    while (cursor && parentById.has(cursor)) {
      if (visited.has(cursor)) {
        cyclic = true;
        break;
      }
      visited.add(cursor);
      cursor = parentById.get(cursor);
    }
    if (cyclic) {
      delete h.afterHabitId;
      parentById.delete(h.id);
    }
  }

  return { v: 1, title: safeTitle, habits: cleanList };
}

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 = typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(text) {
  const padded = String(text || '').replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(String(text || '').length / 4) * 4, '=');
  if (typeof atob === 'function') {
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(padded, 'base64'));
}

export async function encodeRoutinePayload(payload) {
  const clean = pickShareableDefinitions(payload?.habits, payload?.title);
  const jsonBytes = new TextEncoder().encode(JSON.stringify(clean));
  const rawEncoded = ROUTINE_SHARE_PREFIX_RAW + bytesToBase64Url(jsonBytes);

  if (typeof CompressionStream === 'function') {
    try {
      const stream = new Blob([jsonBytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
      const zipEncoded = ROUTINE_SHARE_PREFIX_ZIP + bytesToBase64Url(compressed);
      if (zipEncoded.length < rawEncoded.length) return zipEncoded;
    } catch {
      /* fallback to uncompressed base64url JSON */
    }
  }
  return rawEncoded;
}

export async function decodeRoutinePayload(encoded) {
  const text = String(encoded || '').trim();
  if (!text) return null;
  let bytes;
  try {
    if (text.startsWith(ROUTINE_SHARE_PREFIX_ZIP)) {
      if (typeof DecompressionStream !== 'function') return null;
      const compressed = base64UrlToBytes(text.slice(ROUTINE_SHARE_PREFIX_ZIP.length));
      const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    } else if (text.startsWith(ROUTINE_SHARE_PREFIX_RAW)) {
      bytes = base64UrlToBytes(text.slice(ROUTINE_SHARE_PREFIX_RAW.length));
    } else {
      return null;
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.habits)) return null;
    const clean = pickShareableDefinitions(parsed.habits, parsed.title);
    return clean.habits.length > 0 ? clean : null;
  } catch {
    return null;
  }
}

export function extractRoutineFragment(hash = '') {
  const match = String(hash || '').match(/(?:^#|&|#)routine=([^&]+)/);
  return match ? decodeURIComponent(match[1]) : '';
}

export async function buildRoutineShareUrl(habits, title = 'Habuilt routine', loc = undefined) {
  const origin = resolveShareOrigin(loc);
  const payload = pickShareableDefinitions(habits, title);
  const encoded = await encodeRoutinePayload(payload);
  const url = `${origin}/#routine=${encodeURIComponent(encoded)}`;
  return {
    payload,
    encoded,
    url,
    length: url.length,
    fitsQr: payload.habits.length > 0 && url.length <= ROUTINE_QR_MAX_CHARS,
  };
}

export function parseRoutineJsonInput(rawText) {
  try {
    const parsed = JSON.parse(String(rawText || '').trim());
    const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.habits) ? parsed.habits : null);
    if (!list) return null;
    const clean = pickShareableDefinitions(list, parsed?.title || 'Shared routine');
    return clean.habits.length > 0 ? clean : null;
  } catch {
    return null;
  }
}

function makeFreshId(index) {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `c-${crypto.randomUUID()}`;
  }
  return `c-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`;
}

export function prepareRoutineImport({ incomingHabits, existingHabits = [], mode = 'merge' }) {
  const sanitized = pickShareableDefinitions(incomingHabits, 'Imported routine').habits;
  const activeNames = new Set(
    (Array.isArray(existingHabits) ? existingHabits : [])
      .filter((h) => h && h.archived !== true && h.name)
      .map((h) => stripClockPrefix(h.name).title.trim().toLowerCase()),
  );

  const selected = [];
  let skippedCount = 0;
  for (const habit of sanitized) {
    const normName = stripClockPrefix(habit.name).title.trim().toLowerCase();
    if (mode === 'merge' && activeNames.has(normName)) {
      skippedCount += 1;
      continue;
    }
    selected.push(habit);
  }

  const idMap = new Map();
  selected.forEach((habit, idx) => {
    idMap.set(habit.id, makeFreshId(idx));
  });

  const remapped = selected.map((habit) => {
    const newId = idMap.get(habit.id);
    const schedule = habit.scheduleType === 'weekly'
      ? {
        schedule: 'weekly',
        scheduleType: 'weekly',
        weeklyTarget: habit.weeklyTarget || 3,
        days: [],
        daysOfWeek: [],
      }
      : habit.scheduleType === 'custom' && Array.isArray(habit.customDays)
        ? {
          schedule: 'custom',
          scheduleType: 'custom',
          customDays: [...habit.customDays],
          days: habit.customDays.map((d) => d % 7).sort((a, b) => a - b),
          daysOfWeek: habit.customDays.map((d) => d % 7).sort((a, b) => a - b),
        }
        : habit.scheduleType === 'weekdays'
          ? { schedule: 'weekdays', scheduleType: 'weekdays', days: [1, 2, 3, 4, 5], daysOfWeek: [1, 2, 3, 4, 5] }
          : habit.scheduleType === 'weekends'
            ? { schedule: 'weekends', scheduleType: 'weekends', days: [0, 6], daysOfWeek: [0, 6] }
            : { schedule: 'all', scheduleType: 'all', days: [0, 1, 2, 3, 4, 5, 6], daysOfWeek: [0, 1, 2, 3, 4, 5, 6] };

    const out = {
      id: newId,
      name: habit.name,
      points: habit.points,
      category: habit.category,
      isTimed: Boolean(habit.isTimed),
      timeSlot: habit.timeSlot,
      time: habit.isTimed && habit.startTime ? habit.startTime : habit.timeSlot,
      ...schedule,
      archived: false,
    };
    if (habit.isTimed && habit.startTime) {
      out.startTime = habit.startTime;
      out.endTime = habit.endTime || addMinutesClock(habit.startTime, 30);
    }
    if (habit.hint) out.hint = habit.hint;
    if (habit.trackingMode && habit.targetValue) {
      out.trackingMode = habit.trackingMode;
      out.targetValue = habit.targetValue;
      if (habit.unit) out.unit = habit.unit;
      if (habit.stepValue) out.stepValue = habit.stepValue;
      if (habit.floorValue) out.floorValue = habit.floorValue;
    }
    if (habit.floorLabel) out.floorLabel = habit.floorLabel;
    if (habit.floorPoints) out.floorPoints = habit.floorPoints;
    if (habit.afterHabitId && idMap.has(habit.afterHabitId)) {
      out.afterHabitId = idMap.get(habit.afterHabitId);
    }
    return out;
  });

  const nextHabits = mode === 'replace'
    ? remapped
    : [...(Array.isArray(existingHabits) ? existingHabits : []), ...remapped];

  return {
    habits: nextHabits,
    addedCount: remapped.length,
    skippedCount,
  };
}

export function buildStarterCatalog(protocolArchetypes = {}) {
  const packs = SMALL_STARTER_PACKS.map((pack) => ({
    ...pack,
    group: 'quick',
    habits: pickShareableDefinitions(pack.habits, pack.title).habits,
  }));
  const archetypeLabels = {
    founder: { title: 'Focused work', description: 'Deep focus blocks, calm mornings, steady hydration, and evening shutdown.' },
    longevity: { title: 'Daily well-being', description: 'Mobility, breathwork, cardio, lighter meals, and evening quiet.' },
    postpartum: { title: 'Family time', description: 'Protected morning rest, gentle recovery, hydration, and flexible family windows.' },
    athlete: { title: 'Training & recovery', description: 'Structured workouts, aerobic recovery, whole-food fuel, and steady sleep.' },
  };
  const archetypes = Object.keys(archetypeLabels)
    .map((key) => {
      const arch = protocolArchetypes?.[key];
      if (!arch || !Array.isArray(arch.habits)) return null;
      const clean = pickShareableDefinitions(arch.habits, archetypeLabels[key].title).habits;
      return {
        id: arch.id || `arch-${key}`,
        title: archetypeLabels[key].title,
        badge: `${clean.length} habits`,
        description: archetypeLabels[key].description,
        group: 'full',
        habits: clean,
      };
    })
    .filter(Boolean);
  return [...packs, ...archetypes];
}
