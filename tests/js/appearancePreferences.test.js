import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  APPEARANCE_CHANGED_EVENT,
  DEFAULT_APPEARANCE,
  applyAppearance,
  normalizeAppearancePreferences,
  readStoredAppearance,
  resolveEffectiveTheme,
  themeSurfaceColor,
  writeStoredAppearance,
} from '../../resources/js/lib/appearancePreferences.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

test('appearancePreferences normalizes, persists, resolves system theme, and applies DOM state', () => {
  assert.deepEqual(normalizeAppearancePreferences({ themeMode: 'invalid', highContrast: 1, textSize: 'tiny' }), {
    themeMode: 'light',
    highContrast: true,
    textSize: 'md',
    weekStart: 'mon',
  });
  assert.equal(normalizeAppearancePreferences({ weekStart: 'sun' }).weekStart, 'sun');
  assert.equal(normalizeAppearancePreferences({ weekStart: 'sat' }).weekStart, 'mon');

  const storage = memoryStorage();
  assert.deepEqual(readStoredAppearance(storage), DEFAULT_APPEARANCE);

  writeStoredAppearance({ themeMode: 'system', highContrast: true, textSize: 'xl', weekStart: 'sun' }, storage);
  assert.deepEqual(readStoredAppearance(storage), {
    themeMode: 'system',
    highContrast: true,
    textSize: 'xl',
    weekStart: 'sun',
  });

  const darkWin = {
    matchMedia: () => ({ matches: true }),
    dispatched: [],
    dispatchEvent(evt) { this.dispatched.push(evt); },
  };
  assert.equal(resolveEffectiveTheme('system', darkWin), 'dark');
  assert.equal(themeSurfaceColor('light', false), '#F7F8F2');
  assert.equal(themeSurfaceColor('light', true), '#FFFFFF');
  assert.equal(themeSurfaceColor('dark', false), '#111512');
  assert.equal(themeSurfaceColor('dark', true), '#080A08');

  let metaColor = '#F7F8F2';
  const doc = {
    documentElement: { dataset: {}, style: {} },
    querySelector: (sel) => (sel === 'meta[name="theme-color"]' ? { setAttribute: (_, v) => { metaColor = v; } } : null),
  };

  const applied = applyAppearance(
    { themeMode: 'system', highContrast: true, textSize: 'xl' },
    { doc, win: darkWin, broadcast: true },
  );
  assert.equal(applied.effectiveTheme, 'dark');
  assert.equal(doc.documentElement.dataset.theme, 'dark');
  assert.equal(doc.documentElement.dataset.contrast, 'high');
  assert.equal(doc.documentElement.dataset.textSize, 'xl');
  assert.equal(doc.documentElement.style.colorScheme, 'dark');
  assert.equal(metaColor, '#080A08');
  assert.equal(darkWin.dispatched.length, 1);
  assert.equal(darkWin.dispatched[0].type, APPEARANCE_CHANGED_EVENT);
});

test('tokens.css defines Calm Charcoal-Moss Dark, High Contrast AAA, and rem text scaling', () => {
  const tokens = readFileSync(new URL('../../resources/css/design-system/tokens.css', import.meta.url), 'utf8');
  assert.match(tokens, /--font-size-md:\s*0\.90625rem;/);
  assert.match(tokens, /html\[data-text-size='lg'\]\s*\{\s*font-size:\s*112\.5%;\s*\}/);
  assert.match(tokens, /html\[data-text-size='xl'\]\s*\{\s*font-size:\s*125%;\s*\}/);
  assert.match(tokens, /html\[data-theme='dark'\]/);
  assert.match(tokens, /--page-bg:\s*#111512;/);
  assert.match(tokens, /html\[data-contrast='high'\]/);
  assert.match(tokens, /html\[data-theme='dark'\]\[data-contrast='high'\]/);
  assert.match(tokens, /--page-bg:\s*#080A08;/);
});
