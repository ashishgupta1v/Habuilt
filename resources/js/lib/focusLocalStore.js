/**
 * Device-only IndexedDB wrapper for Focus bedside notes & <=90s own-voice clips.
 * Stored strictly on this device — zero uploads, zero server calls.
 */

const DB_NAME = 'habuilt_focus_local_v1';
const DB_VERSION = 1;
const STORE_NOTES = 'bedside_notes';
const STORE_CLIPS = 'voice_clips';
const BEDSIDE_KEY = 'habuilt_focus_bedside_note';

function hasIndexedDb() {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openDb() {
  return new Promise((resolve, reject) => {
    if (!hasIndexedDb()) {
      reject(new Error('Device storage unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NOTES)) {
        db.createObjectStore(STORE_NOTES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_CLIPS)) {
        db.createObjectStore(STORE_CLIPS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Could not open device storage'));
  });
}

function readNoteFallback() {
  if (typeof localStorage === 'undefined') return '';
  try {
    return localStorage.getItem(BEDSIDE_KEY) || '';
  } catch {
    return '';
  }
}

function writeNoteFallback(text) {
  if (typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(BEDSIDE_KEY, String(text || '').slice(0, 2000));
    return true;
  } catch {
    return false;
  }
}

export async function loadBedsideNote() {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NOTES, 'readonly');
      const req = tx.objectStore(STORE_NOTES).get(BEDSIDE_KEY);
      req.onsuccess = () => resolve(String(req.result?.text || ''));
      req.onerror = () => resolve(readNoteFallback());
    });
  } catch {
    return readNoteFallback();
  }
}

export async function saveBedsideNote(text) {
  const clean = String(text || '').slice(0, 2000);
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NOTES, 'readwrite');
      tx.objectStore(STORE_NOTES).put({
        id: BEDSIDE_KEY,
        text: clean,
        updatedAt: new Date().toISOString(),
      });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error || new Error('Could not save note'));
    });
    return { ok: true };
  } catch (err) {
    const saved = writeNoteFallback(clean);
    return saved ? { ok: true, fallback: true } : { ok: false, error: err?.message || 'Storage full or unavailable.' };
  }
}

export async function listVoiceClips() {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_CLIPS, 'readonly');
      const req = tx.objectStore(STORE_CLIPS).getAll();
      req.onsuccess = () => {
        const items = Array.isArray(req.result) ? req.result : [];
        items.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        resolve(items);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export function addDaysIso(days = 3, baseDate = new Date()) {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export async function saveVoiceClip({ title = '', blob, mimeType = 'audio/webm', durationSec = 0, replayAfterDate = '' } = {}) {
  if (!blob) return { ok: false, error: 'No audio recorded.' };
  const clippedDuration = Math.min(90, Math.max(1, Math.round(Number(durationSec) || 1)));
  const record = {
    id: `vc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: String(title || 'Voice note').trim().slice(0, 80) || 'Voice note',
    blob,
    mimeType: String(mimeType || blob.type || 'audio/webm'),
    durationSec: clippedDuration,
    createdAt: new Date().toISOString(),
    replayAfterDate: /^\d{4}-\d{2}-\d{2}$/.test(String(replayAfterDate || '')) ? replayAfterDate : addDaysIso(3),
  };
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CLIPS, 'readwrite');
      tx.objectStore(STORE_CLIPS).put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error || new Error('Could not save clip'));
    });
    return { ok: true, clip: record };
  } catch (err) {
    return { ok: false, error: err?.message || 'Device storage is full or unavailable in private mode.' };
  }
}

export async function deleteVoiceClip(id) {
  if (!id) return { ok: false };
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CLIPS, 'readwrite');
      tx.objectStore(STORE_CLIPS).delete(String(id));
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error || new Error('Could not delete clip'));
    });
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export function downloadVoiceClip(clip) {
  if (!clip?.blob || typeof document === 'undefined' || typeof URL === 'undefined') return false;
  const ext = String(clip.mimeType || '').includes('mp4') ? 'm4a' : 'webm';
  const safeName = String(clip.title || 'focus-note').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'focus-note';
  const url = URL.createObjectURL(clip.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.${ext}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
