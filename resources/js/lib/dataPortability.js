import { habitDefinition } from './savedHabitList.js';
import { csvCell } from './biomarkerExport.js';

const habitKey = (id) => String(id ?? '').trim().toLowerCase();

function normalizeIsoDate(row) {
  if (row?.completed_on) {
    const m = String(row.completed_on).match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1];
  }
  if (row?.month_key && row?.day) {
    const dayNum = Number(row.day);
    if (/^\d{4}-\d{2}$/.test(String(row.month_key)) && Number.isInteger(dayNum) && dayNum >= 1 && dayNum <= 31) {
      return `${String(row.month_key).slice(0, 7)}-${String(dayNum).padStart(2, '0')}`;
    }
  }
  return '';
}

/**
 * Serialize recorded habit check-ins into RFC 4180 CSV without inventing unlogged days.
 */
export function buildHabitHistoryCsv({ checkIns = [], habits = [] }) {
  const habitById = new Map();
  for (const habit of habits || []) {
    if (!habit || habit.id == null) continue;
    habitById.set(habitKey(habit.id), habit);
  }

  const rows = Array.isArray(checkIns)
    ? checkIns.filter(row => row && !row.pending).map((row) => {
      const tier = String(row.completion_tier || 'full').trim().toLowerCase();
      return {
        date: normalizeIsoDate(row),
        habitId: String(row.habit_id ?? row.habitId ?? ''),
        habitName: row.habit_name || row.habitName,
        points: row.points != null && row.points !== '' && Number.isFinite(Number(row.points)) ? Number(row.points) : null,
        status: tier === 'partial' ? 'partial' : 'kept',
        progress: row.progress_value != null && row.progress_value !== '' && Number.isFinite(Number(row.progress_value)) ? Number(row.progress_value) : '',
        target: row.target_value != null && row.target_value !== '' && Number.isFinite(Number(row.target_value)) ? Number(row.target_value) : '',
        unit: row.unit || '',
        tier: tier || 'full',
      };
    }).filter((entry) => entry.date && entry.habitId)
    : [];

  rows.sort((a, b) => a.date.localeCompare(b.date) || a.habitId.localeCompare(b.habitId));

  const header = ['Date', 'HabitID', 'HabitName', 'Points', 'Status', 'Progress', 'Target', 'Unit', 'Tier'];
  const lines = [header.join(',')];
  for (const row of rows) {
    const def = habitById.get(habitKey(row.habitId));
    lines.push([
      csvCell(row.date),
      csvCell(row.habitId),
      csvCell(row.habitName || def?.name || row.habitId),
      csvCell(row.points),
      csvCell(row.status),
      csvCell(row.progress),
      csvCell(row.target),
      csvCell(row.unit),
      csvCell(row.tier),
    ].join(','));
  }
  return lines.join('\r\n');
}

function csvRecords(rawText) {
  const text = String(rawText || '').replace(/^\uFEFF/, '');
  const records = [];
  let row = [];
  let cell = '';
  let quoted = false;
  let closedQuote = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
        closedQuote = true;
      } else cell += ch;
    } else if (ch === '"' && !cell && !closedQuote) {
      quoted = true;
    } else if (ch === ',' || ch === '\r' || ch === '\n') {
      row.push(cell);
      cell = '';
      closedQuote = false;
      if (ch !== ',') {
        if (ch === '\r' && text[i + 1] === '\n') i += 1;
        if (row.some(value => value.trim())) records.push(row);
        row = [];
      }
    } else {
      if (closedQuote || ch === '"') throw new Error('CSV has an invalid quoted field.');
      cell += ch;
    }
  }
  if (quoted) throw new Error('CSV has an unfinished quoted field.');
  row.push(cell);
  if (row.some(value => value.trim())) records.push(row);
  return records;
}

function parseCsvRows(rawText, existingHabits) {
  const [header, ...rows] = csvRecords(rawText);
  if (!header || !rows.length) throw new Error('CSV file needs a header row and at least one data row.');
  const headers = header.map(h => h.trim().toLowerCase());
  const idIdx = headers.indexOf('habitid');
  const nameIdx = headers.indexOf('habitname');
  const pointsIdx = headers.indexOf('points');
  const dateIdx = headers.indexOf('date');
  const statusIdx = headers.indexOf('status');
  const targetIdx = headers.indexOf('target');
  const unitIdx = headers.indexOf('unit');
  if (idIdx < 0 && nameIdx < 0) {
    throw new Error('CSV header must include HabitID or HabitName columns.');
  }

  const map = new Map();
  const allocated = new Set((existingHabits || []).map(h => habitKey(h?.id)));
  for (const cols of rows) if (idIdx >= 0) allocated.add(habitKey(cols[idIdx]));
  let sequence = 0;
  let rowCount = 0;
  for (const cols of rows) {
    if (cols.length !== header.length) throw new Error('CSV rows must match the header columns.');
    const id = idIdx >= 0 ? cols[idIdx].trim() : '';
    const name = nameIdx >= 0 ? cols[nameIdx].trim() : id;
    if (!id && !name) throw new Error('CSV contains a habit without a name or ID.');
    if (dateIdx >= 0 && /^\d{4}-\d{2}-\d{2}$/.test(cols[dateIdx].trim())
        && (statusIdx < 0 || cols[statusIdx].trim().toLowerCase() === 'kept')) rowCount += 1;
    const key = id ? `id:${habitKey(id)}` : `name:${name.toLowerCase()}`;
    if (!map.has(key)) {
      const pts = pointsIdx >= 0 ? Number(cols[pointsIdx]) : 1;
      let newId = id;
      if (!newId) {
        do { newId = `csv-${++sequence}`; } while (allocated.has(habitKey(newId)));
        allocated.add(habitKey(newId));
      }
      const rawTarget = targetIdx >= 0 ? Number(cols[targetIdx]) : NaN;
      const rawUnit = unitIdx >= 0 ? cols[unitIdx].trim() : '';
      const hasTarget = Number.isFinite(rawTarget) && rawTarget > 0;
      map.set(key, habitDefinition({
        id: newId,
        name: name || id,
        points: Number.isFinite(pts) && pts >= 1 ? Math.min(100, Math.round(pts)) : 1,
        timeSlot: 'anytime',
        scheduleType: 'all',
        ...(hasTarget ? {
          trackingMode: rawUnit.toLowerCase().startsWith('min') ? 'duration' : 'count',
          targetValue: rawTarget,
          unit: rawUnit || 'times',
        } : {}),
      }));
    }
  }
  return { habits: [...map.values()].filter(Boolean), checkInCount: rowCount };
}

function normalizeExistingMatcher(existingHabits) {
  const byId = new Set();
  const byName = new Set();
  for (const h of existingHabits || []) {
    if (!h) continue;
    if (h.id != null) byId.add(habitKey(h.id));
    if (h.name) byName.add(String(h.name).trim().toLowerCase());
  }
  return { byId, byName };
}

/**
 * Parse a .json or .csv export into an explicit import preview without mutating app state.
 */
export function parseBackupPreview(rawText, existingHabits = [], filename = '') {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    throw new Error('Selected file is empty.');
  }

  const looksCsv = filename.toLowerCase().endsWith('.csv') || (!trimmed.startsWith('{') && !trimmed.startsWith('['));
  let format = 'backup-json';
  let rawHabits = [];
  let checkInCount = 0;
  let focusGoalsCount = 0;
  let focusSessionsCount = 0;
  let weeklyReview = null;

  if (looksCsv) {
    format = 'csv';
    const csvParsed = parseCsvRows(trimmed, existingHabits);
    rawHabits = csvParsed.habits;
    checkInCount = csvParsed.checkInCount;
  } else {
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error('File is not valid JSON or CSV.');
    }
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Invalid backup structure.');
    }
    if (parsed.app && parsed.app.user_settings) {
      format = 'account-json';
      const settingsHabits = parsed.app.user_settings.custom_habits;
      rawHabits = typeof settingsHabits === 'string'
        ? JSON.parse(settingsHabits)
        : (Array.isArray(settingsHabits) ? settingsHabits : []);
      checkInCount = Array.isArray(parsed.app.habit_check_ins) ? parsed.app.habit_check_ins.length : 0;
      focusGoalsCount = Array.isArray(parsed.app.user_focus_goals) ? parsed.app.user_focus_goals.length : 0;
      focusSessionsCount = Array.isArray(parsed.app.focus_sessions) ? parsed.app.focus_sessions.length : 0;
      const rawReview = parsed.app.user_settings.weekly_reviews;
      weeklyReview = typeof rawReview === 'string' ? JSON.parse(rawReview) : (rawReview || null);
    } else {
      rawHabits = Array.isArray(parsed.habits)
        ? parsed.habits
        : (Array.isArray(parsed.state_data?.habits) ? parsed.state_data.habits : []);
      weeklyReview = parsed.weeklyReview || null;
      checkInCount = rawHabits.reduce(
        (sum, h) => sum + (Array.isArray(h?.completed_days) ? h.completed_days.length : 0),
        0,
      );
    }
  }

  const normalized = [];
  const seenImported = new Set();
  if (!Array.isArray(rawHabits)) throw new Error('Invalid habit list in this file.');
  for (const item of rawHabits) {
    if (!item || !['string', 'number'].includes(typeof item.id) || !String(item.id).trim()
        || typeof item.name !== 'string' || !item.name.trim()) throw new Error('A habit in this file has an invalid ID or name.');
    if (String(item.id).trim().length > 255 || item.name.trim().length > 120) {
      throw new Error('Habit IDs must be at most 255 characters and names at most 120 characters.');
    }
    if (item.points != null && (!['number', 'string'].includes(typeof item.points)
        || !Number.isInteger(Number(item.points)) || Number(item.points) < 1 || Number(item.points) > 100)) {
      throw new Error('Habit points must be whole numbers from 1 to 100.');
    }
    const def = habitDefinition({ ...item, id: String(item.id).trim(), name: item.name.trim(), points: item.points ?? 1 });
    const key = habitKey(def.id);
    if (seenImported.has(key)) throw new Error('The file contains duplicate habit IDs.');
    seenImported.add(key);
    normalized.push(def);
  }

  if (normalized.length === 0) {
    throw new Error('No valid habit definitions found in this file.');
  }
  if (normalized.length > 500) {
    throw new Error('Import file exceeds the 500-habit safety limit.');
  }

  const { byId, byName } = normalizeExistingMatcher(existingHabits);
  const newHabits = [];
  let duplicateCount = 0;
  for (const habit of normalized) {
    const idMatch = byId.has(habitKey(habit.id));
    const nameMatch = byName.has(String(habit.name).trim().toLowerCase());
    if (idMatch || nameMatch) {
      duplicateCount += 1;
    } else {
      newHabits.push(habit);
      byId.add(habitKey(habit.id));
      byName.add(habit.name.trim().toLowerCase());
    }
  }

  return {
    format,
    totalHabits: normalized.length,
    newCount: newHabits.length,
    duplicateCount,
    checkInCount,
    focusGoalsCount,
    focusSessionsCount,
    hasWeeklyReview: Boolean(weeklyReview && typeof weeklyReview === 'object'),
    habits: normalized,
    newHabits,
    weeklyReview,
  };
}

/**
 * Produce the next habit list for either safe additive merge or verified list replacement.
 */
export function applyBackupImport({ existingHabits = [], preview, mode = 'merge' }) {
  if (!preview || !Array.isArray(preview.habits)) return existingHabits;
  if (mode === 'replace') {
    return preview.habits.map(habitDefinition).filter(Boolean);
  }
  const base = (existingHabits || []).map(habitDefinition).filter(Boolean);
  return [...base, ...(preview.newHabits || []).map(habitDefinition).filter(Boolean)];
}
