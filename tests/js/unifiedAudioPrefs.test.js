import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  AUDIO_PREFS_STORAGE_KEY,
  getAudioPrefs,
  getFeedbackMode,
  isHapticEnabled,
  isSoundEnabled,
  setFeedbackMode,
  setSoundEnabled,
  setSoundProfile,
  setSoundVolume,
  triggerSafeVibrate,
} from '../../resources/js/lib/soundEffects.js';
import { VOICE_PERSONAS } from '../../resources/js/lib/geminiHabitCoach.js';

function withMockStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  const prevStorage = globalThis.localStorage;
  const prevNavigator = globalThis.navigator;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  return {
    store,
    restore: () => {
      globalThis.localStorage = prevStorage;
      if (prevNavigator === undefined) delete globalThis.navigator;
      else Object.defineProperty(globalThis, 'navigator', { value: prevNavigator, configurable: true });
    },
  };
}

test('getAudioPrefs migrates legacy split keys into unified store cleanly', () => {
  const env = withMockStorage({
    'habuilt.sound_effects.enabled': 'false',
    'habuilt.sound_effects.volume': '0.4',
    'habuilt.sound_effects.profile': 'zen',
    habuilt_sound_profile: 'bubble',
  });
  try {
    const prefs = getAudioPrefs();
    assert.deepEqual(prefs, {
      mode: 'haptic',
      volume: 0.4,
      profile: 'zen',
      feedbackProfile: 'bubble',
    });
    assert.equal(isSoundEnabled(), false);
    assert.equal(isHapticEnabled(), true);

    setFeedbackMode('silent');
    assert.equal(isSoundEnabled(), false);
    assert.equal(isHapticEnabled(), false);
    assert.equal(getFeedbackMode(), 'silent');
    assert.ok(env.store.has(AUDIO_PREFS_STORAGE_KEY));

    setSoundEnabled(false);
    assert.equal(getFeedbackMode(), 'silent', 'muting audio preserves silent mode');

    setSoundVolume(0.25);
    setSoundProfile('calm');
    assert.deepEqual(getAudioPrefs(), {
      mode: 'silent',
      volume: 0.25,
      profile: 'zen',
      feedbackProfile: 'bubble',
    });
  } finally {
    env.restore();
  }
});

test('triggerSafeVibrate blocks vibration in silent mode and vibrates otherwise', () => {
  const env = withMockStorage();
  const calls = [];
  Object.defineProperty(globalThis, 'navigator', {
    value: { vibrate: (p) => calls.push(p) },
    configurable: true,
  });
  try {
    setFeedbackMode('silent');
    assert.equal(triggerSafeVibrate([12, 50]), false);
    assert.equal(calls.length, 0);

    setFeedbackMode('haptic');
    assert.equal(triggerSafeVibrate([12, 50]), true);
    assert.deepEqual(calls, [[12, 50]]);
  } finally {
    env.restore();
  }
});

test('R1 cleanup removes dead Gemini fetch, renames VOICE_PERSONAS and Steady hum, and fixes labels', () => {
  const coach = fs.readFileSync('resources/js/lib/geminiHabitCoach.js', 'utf8');
  assert.doesNotMatch(coach, /generateAIBriefing|generativelanguage|getGeminiApiKey|isAshish|isJyoti|stiffnessMinutes/);
  assert.deepEqual(Object.keys(VOICE_PERSONAS).sort(), ['brief', 'calm', 'clear']);

  const timer = fs.readFileSync('resources/js/Composables/useDeepWorkTimer.js', 'utf8');
  assert.match(timer, /isSoundEnabled\(\)/);
  assert.match(timer, /triggerSafeVibrate/);
  assert.doesNotMatch(timer, /setSoundscapeType\('binaural_40hz'\)/);

  const station = fs.readFileSync('resources/js/Components/Focus/DeepWorkStation.vue', 'utf8');
  assert.match(station, /Steady hum/);
  assert.doesNotMatch(station, /40Hz Binaural/);

  const household = fs.readFileSync('resources/js/Components/Household/HouseholdDayCard.vue', 'utf8');
  assert.match(household, /Your private day rhythm/);
  assert.doesNotMatch(household, /Shared day anchors/);

  const tools = fs.readFileSync('resources/js/Components/Intelligence/InsightsToolsCard.vue', 'utf8');
  assert.match(tools, /defineExpose\(\{[\s\S]*toggleAudioBriefing/);
  assert.doesNotMatch(tools, /isAshish|isJyoti|performanceGrade|04:45|3,000 ml/);
  assert.equal(fs.existsSync('resources/js/Components/Intelligence/WarriorIntelligenceCockpit.vue'), false);

  const dashCtrl = fs.readFileSync('src/Application/Http/Controllers/DashboardController.php', 'utf8');
  assert.doesNotMatch(dashCtrl, /Warrior Tracker/);

  const product = fs.readFileSync('PRODUCT.md', 'utf8');
  assert.match(product, /strictly opt-in and respect quiet hours/);
});
