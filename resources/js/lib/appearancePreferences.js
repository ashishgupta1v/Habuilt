export const APPEARANCE_STORAGE_KEY = 'habuilt.appearance';
export const APPEARANCE_CHANGED_EVENT = 'habuilt:appearance-changed';

export const THEME_MODES = ['light', 'dark', 'system'];
export const TEXT_SIZES = ['md', 'lg', 'xl'];
export const WEEK_STARTS = ['mon', 'sun'];

export const DEFAULT_APPEARANCE = Object.freeze({
  themeMode: 'light',
  highContrast: false,
  textSize: 'md',
  weekStart: 'mon',
});

export function normalizeWeekStart(raw) {
  return String(raw ?? 'mon').trim().toLowerCase() === 'sun' ? 'sun' : 'mon';
}

export function normalizeAppearancePreferences(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const rawMode = String(input.themeMode ?? input.theme_mode ?? 'light').trim().toLowerCase();
  const themeMode = THEME_MODES.includes(rawMode) ? rawMode : 'light';
  const rawSize = String(input.textSize ?? input.text_size ?? 'md').trim().toLowerCase();
  const textSize = TEXT_SIZES.includes(rawSize) ? rawSize : 'md';
  const weekStart = normalizeWeekStart(input.weekStart ?? input.week_start);
  const highContrast = Boolean(input.highContrast ?? input.high_contrast ?? false);
  return { themeMode, highContrast, textSize, weekStart };
}

export function readStoredAppearance(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return { ...DEFAULT_APPEARANCE };
  try {
    const raw = storage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_APPEARANCE };
    return normalizeAppearancePreferences(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_APPEARANCE };
  }
}

export function writeStoredAppearance(prefs, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  const normalized = normalizeAppearancePreferences(prefs);
  if (storage) {
    try {
      storage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Storage unavailable (private mode / quota)
    }
  }
  return normalized;
}

export function resolveEffectiveTheme(themeMode, win = typeof window !== 'undefined' ? window : null) {
  if (themeMode === 'dark') return 'dark';
  if (themeMode === 'system' && win && typeof win.matchMedia === 'function') {
    try {
      return win.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  }
  return 'light';
}

export function themeSurfaceColor(effectiveTheme, highContrast = false) {
  if (effectiveTheme === 'dark') {
    return highContrast ? '#080A08' : '#111512';
  }
  return highContrast ? '#FFFFFF' : '#F7F8F2';
}

export function applyAppearance(
  prefs,
  {
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null,
    broadcast = false,
  } = {},
) {
  const normalized = normalizeAppearancePreferences(prefs);
  const effectiveTheme = resolveEffectiveTheme(normalized.themeMode, win);
  const bgColor = themeSurfaceColor(effectiveTheme, normalized.highContrast);

  if (doc?.documentElement) {
    const root = doc.documentElement;
    root.dataset.theme = effectiveTheme;
    root.dataset.contrast = normalized.highContrast ? 'high' : 'normal';
    root.dataset.textSize = normalized.textSize;
    root.style.colorScheme = effectiveTheme;
    const meta = doc.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', bgColor);
  }

  if (broadcast && win && typeof win.dispatchEvent === 'function') {
    try {
      win.dispatchEvent(new CustomEvent(APPEARANCE_CHANGED_EVENT, {
        detail: { ...normalized, effectiveTheme, bgColor },
      }));
    } catch {
      // CustomEvent unavailable
    }
  }

  return { ...normalized, effectiveTheme, bgColor };
}

export function watchSystemTheme(onChange, win = typeof window !== 'undefined' ? window : null) {
  if (!win || typeof win.matchMedia !== 'function') return () => {};
  const media = win.matchMedia('(prefers-color-scheme: dark)');
  const handler = (event) => onChange(Boolean(event?.matches));
  if (typeof media.addEventListener === 'function') {
    media.addEventListener('change', handler);
    return () => media.removeEventListener('change', handler);
  }
  if (typeof media.addListener === 'function') {
    media.addListener(handler);
    return () => media.removeListener(handler);
  }
  return () => {};
}
