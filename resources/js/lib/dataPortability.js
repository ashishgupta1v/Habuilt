import { habitDefinition } from './savedHabitList.js';

function csvCell(value) {
  if (value === null || value === undefined) return '';
  return `"${String(value).replace(/"/g, '""')}"`;
}

function normalizeIsoDate(row) {
  if (row?.completed_on) {
    const m = String(row.completed_on).match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1];
  }
  if (row?.month_key && row?.day) {
    const dayNum = Number(row.day);
    if (Number.isFinite(dayNum) && dayNum >= 1 && dayNum <= 31) {
      return `${String(row.month_key).slice(0, 7)}-${String(dayNum).padStart(2, '0')}`;
    }
  }
  return '';
}

/**
 * Serialize recorded habit check-ins into RFC 4180 CSV without inventing unlogged days.
 */
export function buildHabitHistoryCsv({ checkIns = [], habits = [], fallbackMonthScope = '' }) {
  const habitById = new Map();
  for (const habit of habits || []) {
    if (!habit || habit.id == null) continue;
    habitById.set(String(habit.id), habit);
  }

  let rows = Array.isArray(checkIns) && checkIns.length > 0
    ? checkIns.map((row) => ({
      date: normalizeIsoDate(row),
      habitId: String(row.habit_id ?? row.habitId ?? ''),
      points: Number(row.points ?? habitById.get(String(row.habit_id ?? row.habitId ?? ''))?.points ?? 1) || 1,
    })).filter((entry) => entry.date && entry.habitId)
    : [];

  if (rows.length === 0 && fallbackMonthScope) {
    for (const habit of habits || []) {
      const id = String(habit?.id ?? '');
      if (!id || !Array.isArray(habit.completed_days)) continue;
      for (const day of habit.completed_days) {
        const dayNum = Number(day);
        if (!Number.isFinite(dayNum) || dayNum < 1 || dayNum > 31) continue;
        rows.push({
          date: `${fallbackMonthScope}-${String(dayNum).padStart(2, '0')}`,
          habitId: id,
          points: Number(habit.points) || 1,
        });
      }
    }
  }

  rows.sort((a, b) => a.date.localeCompare(b.date) || a.habitId.localeCompare(b.habitId));

  const header = ['Date', 'HabitID', 'HabitName', 'Points', 'Status'];
  const lines = [header.join(',')];
  for (const row of rows) {
    const def = habitById.get(row.habitId);
    lines.push([
      csvCell(row.date),
      csvCell(row.habitId),
      csvCell(def?.name || row.habitId),
      csvCell(row.points),
      csvCell('kept'),
    ].join(','));
  }
  return lines.join('\r\n');
}

function parseCsvRows(rawText) {
  const lines = String(rawText || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim() !== '');
  if (lines.length < 2) {
    throw new Error('CSV file needs a header row and at least one data row.');
  }

  const splitLine = (line) => {
    const out = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current);
    return out;
  };

  const headers = splitLine(lines[0]).map((h) => h.trim().toLowerCase());
  const idIdx = headers.indexOf('habitid');
  const nameIdx = headers.indexOf('habitname');
  const pointsIdx = headers.indexOf('points');
  if (idIdx < 0 && nameIdx < 0) {
    throw new Error('CSV header must include HabitID or HabitName columns.');
  }

  const map = new Map();
  let rowCount = 0;
  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitLine(lines[i]);
    const id = (idIdx >= 0 ? cols[idIdx] : cols[nameIdx] || '').trim();
    const name = (nameIdx >= 0 ? cols[nameIdx] : id || '').trim();
    if (!id && !name) continue;
    rowCount += 1;
    const key = id || name.toLowerCase();
    if (!map.has(key)) {
      const pts = pointsIdx >= 0 ? Number(cols[pointsIdx]) : 1;
      map.set(key, habitDefinition({
        id: id || `csv-${map.size + 1}`,
        name: name || id,
        points: Number.isFinite(pts) && pts >= 1 ? Math.min(100, Math.round(pts)) : 1,
        timeSlot: 'anytime',
        scheduleType: 'all',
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
    if (h.id != null) byId.add(String(h.id).trim());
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
  let weeklyReview = null;

  if (looksCsv) {
    format = 'csv';
    const csvParsed = parseCsvRows(trimmed);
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
  for (const item of rawHabits || []) {
    const def = habitDefinition(item);
    if (!def || !String(def.name || '').trim()) continue;
    const key = String(def.id);
    if (seenImported.has(key)) continue;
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
    const idMatch = byId.has(String(habit.id).trim());
    const nameMatch = byName.has(String(habit.name).trim().toLowerCase());
    if (idMatch || nameMatch) {
      duplicateCount += 1;
    } else {
      newHabits.push(habit);
    }
  }

  return {
    format,
    totalHabits: normalized.length,
    newCount: newHabits.length,
    duplicateCount,
    checkInCount,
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
