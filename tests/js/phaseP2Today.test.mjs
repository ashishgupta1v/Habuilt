import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ref } from 'vue';
import { useHabitScheduler } from '../../resources/js/Composables/useHabitScheduler.js';

const todayPlan = readFileSync(new URL('../../resources/js/Components/Checklist/TodayPlan.vue', import.meta.url), 'utf8');
const indicator = readFileSync(new URL('../../resources/js/Components/Checklist/CheckInIndicator.vue', import.meta.url), 'utf8');
const household = readFileSync(new URL('../../resources/js/Components/Household/HouseholdDayCard.vue', import.meta.url), 'utf8');

test('calculateUpNextHabit sorts uncompleted chronologically before choosing due, upcoming, or fallback', () => {
  const clock = ref(new Date(2026, 11, 28, 6, 30, 0));
  const { calculateUpNextHabit } = useHabitScheduler(clock);
  const habits = [
    { id: 'evening', name: 'Read', startTime: '21:00', endTime: '21:30' },
    { id: 'untimed', name: 'Journal', isTimed: false },
    { id: 'midday', name: 'Walk', startTime: '12:30', endTime: '13:00' },
    { id: 'morning', name: 'Water', startTime: '07:00', endTime: '07:10' },
  ];
  const nextUpcoming = calculateUpNextHabit(habits, 28, true, () => true, () => false);
  assert.equal(nextUpcoming.habit.id, 'morning');
  assert.equal(nextUpcoming.status, 'upcoming');

  clock.value = new Date(2026, 11, 28, 12, 40, 0);
  const due = calculateUpNextHabit(habits, 28, true, () => true, () => false);
  assert.equal(due.habit.id, 'midday');
  assert.equal(due.status, 'due');

  clock.value = new Date(2026, 11, 28, 22, 30, 0);
  const fallback = calculateUpNextHabit(habits, 28, true, () => true, () => false);
  assert.equal(fallback.habit.id, 'morning');
  assert.equal(fallback.status, 'next');
});

test('TodayPlan uses hairline phase cards, 6px category dot, mono time, notched meter, and lazy Flip', () => {
  assert.match(todayPlan, /import\('gsap\/Flip'\)/);
  assert.match(todayPlan, /today-plan__list--phase/);
  assert.match(todayPlan, /today-plan__cat-dot/);
  assert.match(todayPlan, /today-plan__meter-notch/);
  assert.match(todayPlan, /font-family:\s*var\(--font-mono\)/);
  assert.match(todayPlan, /prefers-reduced-motion:\s*reduce/);
  assert.doesNotMatch(todayPlan, /#(?:fff|ffffff)\b/i);
  assert.doesNotMatch(todayPlan, /transition:\s*(?:all|width)\b/i);
});

test('CheckInIndicator draws SVG tick with reduced-motion guard', () => {
  assert.match(indicator, /<svg/);
  assert.match(indicator, /stroke-dasharray:\s*22/);
  assert.match(indicator, /stroke-dashoffset:\s*0/);
  assert.match(indicator, /prefers-reduced-motion:\s*reduce/);
  assert.doesNotMatch(indicator, /#(?:fff|ffffff)\b/i);
});

test('HouseholdDayCard uses symmetric calm stone/sage hairline tokens without pink or blue washes', () => {
  assert.match(household, /household-day__chip--weekly/);
  assert.match(household, /background:\s*var\(--surface-1\);/);
  assert.match(household, /background:\s*var\(--surface-2\);/);
  assert.doesNotMatch(household, /--cat-family|--cat-work/);
  assert.match(household, /prefers-reduced-motion:\s*reduce/);
});
