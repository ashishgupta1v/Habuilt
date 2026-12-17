import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCalendarBlocks,
  buildGoogleCalendarUrl,
  buildHabitsIcs,
  buildOutlookCalendarUrl,
  habitRrule,
  resolveCalendarTimeZone,
} from '../../resources/js/lib/calendarExport.js';

test('buildCalendarBlocks uses real timed active habits and maps recurrence rules cleanly', () => {
  const habits = [
    {
      id: 'archived-1',
      name: 'Old block',
      startTime: '06:00',
      endTime: '06:30',
      archived: true,
    },
    {
      id: 'anytime-1',
      name: 'Read 10 pages',
      startTime: null,
      timeSlot: 'anytime',
    },
    {
      id: 'walk-1',
      name: '09:30 Morning walk',
      startTime: '09:30',
      endTime: '10:00',
      scheduleType: 'weekdays',
      daysOfWeek: [1, 2, 3, 4, 5],
      hint: 'Sunlight, water; no phone',
    },
    {
      id: 'focus-1',
      name: 'Deep work sprint',
      startTime: '08:00',
      endTime: '09:15',
      scheduleType: 'daily',
      pausedUntil: '2026-12-10',
    },
  ];

  // Tested on Saturday 2026-12-12 -> weekday habit starts Monday 2026-12-14; daily resumed 2026-12-10 starts Saturday 2026-12-12
  const blocks = buildCalendarBlocks({
    habits,
    todayKey: '2026-12-12',
  });

  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].id, 'focus-1');
  assert.equal(blocks[0].duration, '1h 15m');
  assert.equal(blocks[0].rrule, 'RRULE:FREQ=DAILY');
  assert.equal(blocks[0].startDateKey, '2026-12-12');

  assert.equal(blocks[1].id, 'walk-1');
  assert.equal(blocks[1].title, 'Morning walk');
  assert.equal(blocks[1].duration, '30m');
  assert.equal(blocks[1].rrule, 'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR');
  assert.equal(blocks[1].startDateKey, '2026-12-14');
});

test('habitRrule shifts first date for active pause windows and builds valid RFC 5545 ICS and deep links', () => {
  const pausedHabit = {
    id: 'stretch',
    name: 'Stretch break',
    startTime: '15:00',
    scheduleType: 'custom',
    days: [1, 3, 5],
    daysOfWeek: [1, 3, 5],
    customDays: [1, 3, 5],
    pausedUntil: '2026-12-16',
    hint: 'Back, hips\\knees; gentle',
  };

  assert.equal(habitRrule(pausedHabit), 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR');

  const blocks = buildCalendarBlocks({
    habits: [pausedHabit],
    todayKey: '2026-12-12',
  });
  assert.equal(blocks[0].startDateKey, '2026-12-16'); // Wednesday on resume date
  assert.equal(blocks[0].endTime, '15:30'); // 30m default

  const ics = buildHabitsIcs({
    blocks,
    timeZone: 'America/New_York',
    dtStampDate: '2026-12-12',
  });
  assert.match(ics, /X-WR-TIMEZONE:America\/New_York/);
  assert.match(ics, /DTSTART;TZID=America\/New_York:20261216T150000/);
  assert.match(ics, /DTEND;TZID=America\/New_York:20261216T153000/);
  assert.match(ics, /RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR/);
  assert.match(ics, /DESCRIPTION:Back\\, hips\\\\knees\\; gentle/);
  assert.ok(!ics.includes('Warrior Cockpit'));
  assert.ok(!ics.includes('Sadhana'));

  const gUrl = buildGoogleCalendarUrl(blocks[0], 'America/New_York');
  assert.match(gUrl, /ctz=America%2FNew_York/);
  assert.match(gUrl, /recur=RRULE%3AFREQ%3DWEEKLY%3BBYDAY%3DMO%2CWE%2CFR/);

  const oUrl = buildOutlookCalendarUrl(blocks[0]);
  assert.match(oUrl, /startdt=2026-12-16T15%3A00%3A00/);
  assert.equal(resolveCalendarTimeZone('Invalid/Zone') !== 'Invalid/Zone', true);
});
