import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import {
  ATTENTION_OPTIONS,
  CHALLENGE_OPTIONS,
  buildFocusPatternSummary,
  createFocusSessionRecord,
  describeFeelCheckFeedback,
  formatTimeOfDaySummary,
  labelForAttention,
  labelForChallenge,
  reconcilePersistedTimer,
  serializeTimerState,
  updateFocusSessionFeelCheck,
} from '../../resources/js/lib/focusSessions.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('reconcilePersistedTimer preserves active timer and marks expired timer silently on reload', () => {
  const start = 1_700_000_000_000;
  const serialized = serializeTimerState({
    targetMin: 25,
    startedAt: start,
    elapsedBeforePause: 0,
    linkedHabitId: 'h-1',
    running: true,
    goalText: 'Draft spec',
    hideCountdown: true,
  });
  assert.equal(serialized.hideCountdown, true);

  const stillRunning = reconcilePersistedTimer(serialized, start + 60_000);
  assert.equal(stillRunning.running, true);
  assert.equal(stillRunning.expiredOnReload, false);

  const expired = reconcilePersistedTimer(serialized, start + 26 * 60_000);
  assert.equal(expired.running, false);
  assert.equal(expired._autoCompleted, true);
  assert.equal(expired.expiredOnReload, true);
  assert.equal(expired.elapsedBeforePause, 25 * 60);
});

test('describeFeelCheckFeedback covers full 3x3 matrix with calm single sentences and no scores', () => {
  for (const c of CHALLENGE_OPTIONS) {
    for (const a of ATTENTION_OPTIONS) {
      const text = describeFeelCheckFeedback(c.id, a.id);
      assert.ok(text.length >= 20, `Missing feedback for ${c.id}:${a.id}`);
      assert.doesNotMatch(text, /\b(HRV|cortisol|xps|score|flow %|alpha|theta)\b/i);
    }
  }
});

test('buildFocusPatternSummary enforces >=5 Feel-Check threshold and emits disclaimer', () => {
  const few = [1, 2, 3, 4].map((i) => createFocusSessionRecord({
    id: `s-${i}`,
    challengeTag: 'stretch',
    attentionTag: 'steady',
  }));
  const hidden = buildFocusPatternSummary(few);
  assert.equal(hidden.ready, false);
  assert.equal(hidden.count, 4);

  const enough = [
    ...few,
    createFocusSessionRecord({ id: 's-5', challengeTag: 'stretch', attentionTag: 'absorbed' }),
  ];
  const ready = buildFocusPatternSummary(enough);
  assert.equal(ready.ready, true);
  assert.equal(ready.count, 5);
  assert.equal(ready.topChallenge, 'stretch');
  assert.equal(ready.topAttention, 'steady');
  assert.equal(labelForChallenge(ready.topChallenge), 'Good stretch');
  assert.equal(labelForAttention(ready.topAttention), 'Steady');
  assert.equal(
    formatTimeOfDaySummary({ morning: 3, midday: 1, evening: 1, night: 0 }),
    'Morning 3 · Midday 1 · Evening 1 · Night 0',
  );
  assert.match(ready.disclaimer, /No estimated health or energy scores/);
});

test('updateFocusSessionFeelCheck persists tags into storage without mutating unrelated fields', () => {
  const storage = memoryStorage();
  const rec = createFocusSessionRecord({ id: 'sess-1', plannedMin: 25, actualMin: 25, completed: true });
  storage.setItem('habuilt_focus_sessions', JSON.stringify([rec]));
  const updated = updateFocusSessionFeelCheck('sess-1', { challengeTag: 'heavy', attentionTag: 'steady' }, storage);
  assert.equal(updated[0].challengeTag, 'heavy');
  assert.equal(updated[0].attentionTag, 'steady');
  assert.equal(updated[0].plannedMin, 25);
});

test('DeepWorkStation obeys calm tokens, device-only voice copy, and RECORD_AUDIO manifest permission', () => {
  const vue = fs.readFileSync('resources/js/Components/Focus/DeepWorkStation.vue', 'utf8');
  assert.doesNotMatch(vue, /#(?:fff|ffffff)\b/i);
  assert.doesNotMatch(vue, /transition\s*:\s*(?:all|width)\b/i);
  assert.match(vue, /Stored only on this device — never uploaded\./);
  assert.match(vue, /Only for you — this isn’t a health score|only for you — this isn’t a health score/i);
  assert.match(vue, /Settle first/);
  assert.match(vue, /Mark habit kept/);
  const manifest = fs.readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');
  assert.match(manifest, /android\.permission\.RECORD_AUDIO/);
});
