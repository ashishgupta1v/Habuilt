import test from 'node:test';
import assert from 'node:assert/strict';
import * as today from '../../resources/js/lib/todaySummary.js';

const { buildTodaySummary, summarizeDashboardState } = today;

test('Today distinguishes a first habit from a scheduled rest day', () => {
  assert.equal(today.buildTodayChecklist({ dueHabits: [], hasHabits: false }).state, 'empty');
  assert.equal(today.buildTodayChecklist({ dueHabits: [], hasHabits: true }).state, 'rest');
});

test('Today keeps every scheduled habit and brings the next actionable habit forward', () => {
  const dueHabits = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id }));
  const list = today.buildTodayChecklist({
    dueHabits, hasHabits: true, nextHabitId: 'f',
    statusFor: (habit) => habit.id === 'b' ? 'kept' : 'open',
  });
  assert.deepEqual(list.remaining.map(({ habit }) => habit.id), ['f', 'a', 'c', 'd', 'e']);
  assert.deepEqual(list.kept.map(({ habit }) => habit.id), ['b']);
  assert.equal(list.nextHabitId, 'f');
});

test('Today counts confirmed check-ins and leaves unresolved changes in view', () => {
  const dueHabits = [{ id: 'waiting' }, { id: 'saving' }, { id: 'kept' }, { id: 'failed' }];
  const list = today.buildTodayChecklist({
    dueHabits, hasHabits: true, nextHabitId: 'waiting',
    statusFor: (habit) => ({ waiting: 'queued', saving: 'saving', kept: 'kept', failed: 'failed' })[habit.id],
  });
  assert.equal(list.state, 'active');
  assert.equal(list.nextHabitId, 'failed');
  assert.equal(list.kept.length, 1);
  assert.deepEqual(list.remaining.map(({ status }) => status), ['failed', 'queued', 'saving']);
  assert.equal(today.buildTodayChecklist({
    dueHabits, hasHabits: true, statusFor: () => 'kept',
  }).state, 'complete');
});

test('Today matches queued check-ins by owner, month, day and habit ID', () => {
  const payload = { userId: 'alice', monthKey: '2026-12', day: 7 };
  const item = (habitId, extra = {}) => ({ type: 'INSERT', payload: { ...payload, habitId, ...extra } });
  const ids = today.todayMutationIds([
    item('Walk'), item('old', { day: 6 }), item('other', { userId: 'bob' }),
    item('last-month', { monthKey: '2026-11' }), { type: 'OTHER', payload: { ...payload, habitId: 'unrelated' } },
    { ...item('Stretch'), type: 'DELETE' },
  ], 'alice', '2026-12', 7);
  assert.deepEqual([...ids], ['walk', 'stretch']);
});

test('a new guest sees empty copy and an add action', () => {
  const summary = buildTodaySummary({
    habitsDue: 0,
    habitsKept: 0,
    streakDays: 0,
    nextReminderLabel: '',
    partnerState: 'none',
  });
  assert.equal(summary.hero, 'Nothing scheduled today');
  assert.equal(summary.streak, 'No streak yet');
  assert.equal(summary.reminder, 'No reminder yet');
  assert.equal(summary.partner, 'No partner yet');
  assert.equal(summary.showAddHabit, true);
});

test('pending partner is not kept', () => {
  const summary = buildTodaySummary({
    habitsDue: 2,
    habitsKept: 1,
    streakDays: 3,
    nextReminderLabel: '7:00',
    partnerState: 'pending',
  });
  assert.equal(summary.hero, '1 of 2 kept today');
  assert.equal(summary.partner, 'No partner yet');
});

test('accepted partner reports kept or not yet', () => {
  assert.equal(buildTodaySummary({
    habitsDue: 1, habitsKept: 1, streakDays: 2, nextReminderLabel: '7:00', partnerState: 'accepted_kept',
  }).partner, 'Kept');
  assert.equal(buildTodaySummary({
    habitsDue: 1, habitsKept: 0, streakDays: 2, nextReminderLabel: '7:00', partnerState: 'accepted_not_yet',
  }).partner, 'Not yet');
});

test('a stored monday list drives the phone summary', () => {
  const now = new Date(2026, 10, 9, 8, 0, 0);
  const summary = summarizeDashboardState({
    habits: [
      { id: 'water', name: '07:30 Water', completed_days: [9], daysOfWeek: [1] },
      { id: 'walk', name: '18:00 Walk', completed_days: [], daysOfWeek: [1] },
      { id: 'weekend', name: 'Weekend reset', scheduleType: 'weekends', completed_days: [] },
    ],
  }, now, 'none');
  assert.equal(summary.hero, '1 of 2 kept today');
  assert.equal(summary.reminder, '18:00');
  assert.equal(summary.showAddHabit, false);
});

test('a day with no due habits stays empty', () => {
  const now = new Date(2026, 10, 9, 8, 0, 0);
  const summary = summarizeDashboardState({
    habits: [{ id: 'weekend', name: 'Weekend reset', scheduleType: 'weekends', completed_days: [] }],
  }, now, 'accepted_kept');
  assert.equal(summary.hero, 'Nothing scheduled today');
  assert.equal(summary.showAddHabit, true);
  assert.equal(summary.partner, 'Kept');
});

test('Today groups remaining habits into spotlight plus Morning, Midday, Evening, and Anytime blocks', () => {
  const remaining = [
    { habit: { id: 'walk', startTime: '09:00' }, status: 'open' },
    { habit: { id: 'water', startTime: '05:30' }, status: 'open' },
    { habit: { id: 'lunch', startTime: '13:00' }, status: 'open' },
    { habit: { id: 'stretch', startTime: '' }, status: 'open' },
    { habit: { id: 'read', startTime: '20:30' }, status: 'open' },
  ];
  const sections = today.groupRemainingHabits({
    remaining,
    nextHabitId: 'walk',
    startTimeFor: (habit) => habit.startTime,
  });
  assert.deepEqual(
    sections.map((s) => [s.id, s.isNext, s.rows.map((r) => r.habit.id)]),
    [
      ['next', true, ['walk']],
      ['morning', false, ['water']],
      ['midday', false, ['lunch']],
      ['evening', false, ['read']],
      ['anytime', false, ['stretch']],
    ],
  );
  assert.equal(today.habitPhaseForStart('05:00').id, 'morning');
  assert.equal(today.habitPhaseForStart('14:30').id, 'midday');
  assert.equal(today.habitPhaseForStart('19:00').id, 'evening');
  assert.equal(today.habitPhaseForStart('').id, 'anytime');
});

test('Today sorts timed habits chronologically within each phase while keeping stacks adjacent', () => {
  const remaining = [
    { habit: { id: 'spot', startTime: '06:00' }, status: 'open' },
    { habit: { id: 'read', startTime: '21:00' }, status: 'open' },
    { habit: { id: 'journal', startTime: '21:30' }, status: 'open' },
    { habit: { id: 'clear', startTime: '20:30' }, status: 'open' },
    { habit: { id: 'stretch', startTime: '', afterHabitId: 'clear' }, status: 'open' },
    { habit: { id: 'untimed-eve', name: 'Quiet lamp' }, status: 'open' },
  ];
  const sections = today.groupRemainingHabits({
    remaining,
    nextHabitId: 'spot',
    startTimeFor: (habit) => habit.startTime || '',
    phaseForHabit: (habit) => (habit.id === 'untimed-eve' ? 'evening' : today.habitPhaseForStart(habit.startTime || '').id),
  });
  assert.deepEqual(
    sections.map((s) => [s.id, s.rows.map((r) => [r.habit.id, r.stackDepth])]),
    [
      ['next', [['spot', undefined]]],
      ['evening', [['clear', 0], ['stretch', 1], ['read', 0], ['journal', 0], ['untimed-eve', 0]]],
    ],
  );
});

test('Today summarizes earned points and Light/Solid/Full goal progress cleanly', () => {
  const thresholds = { floor: 4, half: 8, full: 15 };
  assert.deepEqual(today.describeTodayGoalProgress({ points: 0, thresholds }), {
    pointsLabel: '0 pts',
    badgeText: 'Light goal 4 pts',
    tone: 'open',
  });
  assert.deepEqual(today.describeTodayGoalProgress({ points: 1, thresholds }), {
    pointsLabel: '1 pt',
    badgeText: 'Light goal 4 pts',
    tone: 'open',
  });
  assert.deepEqual(today.describeTodayGoalProgress({ points: 5, thresholds }), {
    pointsLabel: '5 pts',
    badgeText: 'Light met (Solid 8)',
    tone: 'light',
  });
  assert.deepEqual(today.describeTodayGoalProgress({ points: 9, thresholds }), {
    pointsLabel: '9 pts',
    badgeText: 'Solid met (Full 15)',
    tone: 'solid',
  });
  assert.deepEqual(today.describeTodayGoalProgress({ points: 15, thresholds }), {
    pointsLabel: '15 pts',
    badgeText: 'Full goal met',
    tone: 'full',
  });
});

test('Today computes Light, Solid, and Full segmented tier steps cleanly', () => {
  assert.deepEqual(today.buildTodayTierSteps({ points: 0, thresholds: null }), []);
  assert.deepEqual(
    today.buildTodayTierSteps({ points: 9, thresholds: { floor: 4, half: 8, full: 15 } }),
    [
      { id: 'light', label: 'Light', target: 4, reached: true },
      { id: 'solid', label: 'Solid', target: 8, reached: true },
      { id: 'full', label: 'Full', target: 15, reached: false },
    ],
  );
});
