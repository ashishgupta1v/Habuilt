import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildRoutineShareUrl,
  buildStarterCatalog,
  decodeRoutinePayload,
  encodeRoutinePayload,
  extractRoutineFragment,
  parseRoutineJsonInput,
  pickShareableDefinitions,
  prepareRoutineImport,
  resolveShareOrigin,
  ROUTINE_PRODUCTION_ORIGIN,
  ROUTINE_QR_MAX_CHARS,
  SMALL_STARTER_PACKS,
} from '../../resources/js/lib/routineSharing.js';

test('resolveShareOrigin forces habuilt.com for Capacitor and localhost origins', () => {
  assert.equal(resolveShareOrigin({ origin: 'http://localhost:5173' }), ROUTINE_PRODUCTION_ORIGIN);
  assert.equal(resolveShareOrigin({ origin: 'https://127.0.0.1:8000' }), ROUTINE_PRODUCTION_ORIGIN);
  assert.equal(resolveShareOrigin({ origin: 'capacitor://localhost' }), ROUTINE_PRODUCTION_ORIGIN);
  assert.equal(resolveShareOrigin({ origin: 'https://habuilt.com' }), 'https://habuilt.com');
  assert.equal(resolveShareOrigin({ origin: 'https://staging.habuilt.com/' }), 'https://staging.habuilt.com');
});

test('pickShareableDefinitions strips private/transient fields and breaks cyclic stack links', () => {
  const clean = pickShareableDefinitions([
    {
      id: 'h1',
      name: '07:00 Morning walk',
      points: 2,
      category: 'fitness',
      startTime: '07:00',
      endTime: '07:30',
      completed_days: [1, 2, 3],
      pausedUntil: '2026-12-30',
      skippedDates: ['2026-12-27'],
      startsOn: '2026-12-01',
      endsOn: '2026-12-31',
      reminderMuted: true,
      reminderOffsetMinutes: 10,
      afterHabitId: 'h2',
      hint: 'Lace shoes at night',
    },
    { id: 'h2', name: 'Stretch', points: 1, category: 'rest', afterHabitId: 'h1' },
    { id: 'h3', name: 'Old archived', points: 1, archived: true },
  ], 'My test routine');

  assert.equal(clean.habits.length, 2);
  const first = clean.habits[0];
  assert.equal(first.name, 'Morning walk');
  assert.equal(first.startTime, '07:00');
  assert.equal(first.endTime, '07:30');
  for (const forbidden of ['completed_days', 'pausedUntil', 'skippedDates', 'startsOn', 'endsOn', 'reminderMuted', 'reminderOffsetMinutes']) {
    assert.equal(Object.hasOwn(first, forbidden), false);
  }
  // Cycle h1 <-> h2 must be broken cleanly (first node dropped, valid back-edge remains).
  assert.equal(Object.hasOwn(first, 'afterHabitId'), false);
  assert.equal(clean.habits[1].afterHabitId, 'h1');
});

test('encode/decode round-trips routine URLs and enforces 2,200-char QR cap', async () => {
  const habits = [
    { id: 'w1', name: 'Drink water', points: 1, category: 'nutrition', isTimed: true, startTime: '07:00', endTime: '07:10', timeSlot: 'morning', scheduleType: 'daily' },
    { id: 'w2', name: 'Read 10 pages', points: 2, category: 'rest', isTimed: true, startTime: '21:00', endTime: '21:20', timeSlot: 'evening', scheduleType: 'daily', afterHabitId: 'w1' },
  ];
  const encoded = await encodeRoutinePayload({ title: 'Simple day', habits });
  assert.equal(encoded.startsWith('z.') || encoded.startsWith('j.'), true);

  const built = await buildRoutineShareUrl(habits, 'Simple day', { origin: 'https://habuilt.com' });
  assert.equal(built.fitsQr, true);
  assert.equal(built.length <= ROUTINE_QR_MAX_CHARS, true);

  const fragment = extractRoutineFragment(new URL(built.url).hash);
  const decoded = await decodeRoutinePayload(fragment);
  assert.equal(decoded.title, 'Simple day');
  assert.equal(decoded.habits.length, 2);
  assert.equal(decoded.habits[1].afterHabitId, 'w1');

  const huge = Array.from({ length: 50 }, (_, idx) => {
    const entropy = `${(idx * 7919).toString(36)}-${(idx * 104729 + 31).toString(36)}-${((idx + 17) * 2654435761 >>> 0).toString(16)}`;
    return {
      id: `h-${idx}-${entropy}`,
      name: `Routine step ${entropy} ${idx * 13}`,
      points: (idx % 9) + 1,
      category: ['work', 'fitness', 'nutrition', 'rest', 'family', 'ops'][idx % 6],
      isTimed: true,
      startTime: `${String(6 + (idx % 16)).padStart(2, '0')}:${String((idx * 7) % 60).padStart(2, '0')}`,
      endTime: `${String(7 + (idx % 16)).padStart(2, '0')}:${String((idx * 11) % 60).padStart(2, '0')}`,
      hint: `Unique setup cue ${entropy} ${((idx + 3) * 48271 % 999999).toString(36)} ${((idx + 9) * 16807 % 999999).toString(36)} ${idx.toString(2)}`,
    };
  });
  const hugeBuilt = await buildRoutineShareUrl(huge, 'Huge list', { origin: 'https://habuilt.com' });
  assert.equal(hugeBuilt.fitsQr, false);
});

test('prepareRoutineImport remaps IDs, keeps internal stacks, dedupes in merge mode, and builds starter catalog', () => {
  const existing = [{ id: 'ex-1', name: 'Drink water', points: 1, category: 'nutrition', scheduleType: 'daily' }];
  const incoming = [
    { id: 's-1', name: 'drink water', points: 1, category: 'nutrition', scheduleType: 'daily' },
    { id: 's-2', name: 'Morning walk', points: 2, category: 'fitness', isTimed: true, startTime: '07:15', endTime: '07:35', scheduleType: 'daily' },
    { id: 's-3', name: 'Top priority', points: 1, category: 'work', isTimed: true, startTime: '07:45', endTime: '07:55', scheduleType: 'daily', afterHabitId: 's-2' },
  ];

  const merged = prepareRoutineImport({ incomingHabits: incoming, existingHabits: existing, mode: 'merge' });
  assert.equal(merged.addedCount, 2);
  assert.equal(merged.skippedCount, 1);
  assert.equal(merged.habits.length, 3);
  const walk = merged.habits.find((h) => h.name === 'Morning walk');
  const priority = merged.habits.find((h) => h.name === 'Top priority');
  assert.notEqual(walk.id, 's-2');
  assert.equal(priority.afterHabitId, walk.id);

  const replaced = prepareRoutineImport({ incomingHabits: incoming, existingHabits: existing, mode: 'replace' });
  assert.equal(replaced.addedCount, 3);
  assert.equal(replaced.habits.length, 3);

  const parsedJson = parseRoutineJsonInput(JSON.stringify({ title: 'Pasted', habits: incoming }));
  assert.equal(parsedJson.title, 'Pasted');
  assert.equal(parsedJson.habits.length, 3);
  assert.equal(parseRoutineJsonInput('not json'), null);

  const catalog = buildStarterCatalog({
    founder: { id: 'arch-f', habits: [{ id: 'f1', name: '08:00 Focus', points: 2, category: 'work' }] },
    longevity: { id: 'arch-l', habits: [{ id: 'l1', name: '06:00 Walk', points: 1, category: 'fitness' }] },
    postpartum: { id: 'arch-p', habits: [{ id: 'p1', name: 'Rest', points: 1, category: 'rest' }] },
    athlete: { id: 'arch-a', habits: [{ id: 'a1', name: 'Train', points: 2, category: 'fitness' }] },
  });
  assert.equal(catalog.length, 10); // 6 small packs + 4 archetypes
  assert.equal(SMALL_STARTER_PACKS.length, 6);
  const titles = SMALL_STARTER_PACKS.map((p) => p.title);
  assert.ok(titles.includes('Create before scrolling'));
  assert.ok(titles.includes('Screen-free minds'));
  assert.ok(titles.includes('Relationship & household'));
  for (const pack of SMALL_STARTER_PACKS) {
    assert.ok(pack.habits.length <= 6, `Pack too large: ${pack.title}`);
  }
});
