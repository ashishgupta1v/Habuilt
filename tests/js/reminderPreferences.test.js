import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  REMINDER_OFFSET_OPTIONS,
  normalizeReminderPreferences,
  normalizeHabitReminderMode,
  applyHabitReminderMode,
  effectiveHabitOffsetMinutes,
  isMinuteInQuietHours,
  scheduleAlertWithOffset,
  formatReminderCopy,
  detectBrowserDeviceLabel,
} from '../../resources/js/lib/reminderPreferences.js';

test('reminder preferences handle overnight and daytime quiet hours cleanly', () => {
  assert.equal(isMinuteInQuietHours(23 * 60 + 30, true, '22:00', '06:00'), true);
  assert.equal(isMinuteInQuietHours(5 * 60 + 59, true, '22:00', '06:00'), true);
  assert.equal(isMinuteInQuietHours(6 * 60, true, '22:00', '06:00'), false);
  assert.equal(isMinuteInQuietHours(13 * 60, true, '12:00', '14:00'), true);
  assert.equal(isMinuteInQuietHours(15 * 60, true, '12:00', '14:00'), false);
  assert.equal(isMinuteInQuietHours(23 * 60, false, '22:00', '06:00'), false);
  assert.equal(isMinuteInQuietHours(23 * 60, true, '22:00', '22:00'), false);
});

test('per-habit reminder overrides resolve default, explicit offset, and mute cleanly', () => {
  const global = normalizeReminderPreferences({ leadMinutes: 10 });
  assert.equal(effectiveHabitOffsetMinutes({ id: 'a' }, global), 10);
  assert.equal(effectiveHabitOffsetMinutes({ id: 'a', reminderOffsetMinutes: 5 }, global), 5);
  assert.equal(effectiveHabitOffsetMinutes({ id: 'a', reminderOffsetMinutes: 0 }, global), 0);
  assert.equal(effectiveHabitOffsetMinutes({ id: 'a', reminderMuted: true, reminderOffsetMinutes: 5 }, global), null);

  assert.equal(normalizeHabitReminderMode({ reminderMuted: true }), 'mute');
  assert.equal(normalizeHabitReminderMode({ reminderOffsetMinutes: 15 }), '15');
  assert.equal(normalizeHabitReminderMode({}), 'default');
  assert.equal(normalizeHabitReminderMode({ reminderOffsetMinutes: null }), 'default');
  assert.equal(normalizeHabitReminderMode({ reminderOffsetMinutes: '' }), 'default');

  const updated = applyHabitReminderMode({ id: 'a' }, '5');
  assert.equal(updated.reminderMuted, false);
  assert.equal(updated.reminderOffsetMinutes, 5);
  const muted = applyHabitReminderMode(updated, 'mute');
  assert.equal(muted.reminderMuted, true);
  assert.equal(muted.reminderOffsetMinutes, null);
});

test('lead-time offset shifts local alarm timestamp and privacy masking hides habit name', () => {
  assert.deepEqual(REMINDER_OFFSET_OPTIONS.map((o) => o.minutes), [0, 5, 10, 15]);
  const day = new Date(2026, 11, 17, 12, 0, 0);
  const sched = scheduleAlertWithOffset('07:30', day, 10);
  assert.equal(sched.at.getHours(), 7);
  assert.equal(sched.at.getMinutes(), 20);
  assert.equal(sched.leadMinutes, 10);

  const visible = formatReminderCopy({ habitName: 'Walk outside', startTime: '07:30', leadMinutes: 10, hideHabitNames: false });
  assert.equal(visible.title, 'Walk outside at 07:30');
  assert.equal(visible.body, 'Starts in 10 min.');

  const hidden = formatReminderCopy({ habitName: 'Journal personal thought', startTime: '21:00', hideHabitNames: true });
  assert.equal(hidden.title, 'Scheduled habit at 21:00');
  assert.equal(hidden.body, 'Starts now.');

  const snoozed = formatReminderCopy({ habitName: 'Walk', startTime: '09:00', snoozed: true });
  assert.equal(snoozed.body, 'Snoozed reminder.');
});

test('service worker exposes push, pushsubscriptionchange, and snooze action handlers', () => {
  const sw = readFileSync('public/sw.js', 'utf8');
  assert.match(sw, /addEventListener\('push'/);
  assert.match(sw, /addEventListener\('pushsubscriptionchange'/);
  assert.match(sw, /action === 'snooze'/);
  assert.match(sw, /\/api\/push\/action/);
  assert.match(detectBrowserDeviceLabel('Mozilla/5.0 (Windows NT 10.0) Chrome/131.0'), /Chrome on Windows/);
});
