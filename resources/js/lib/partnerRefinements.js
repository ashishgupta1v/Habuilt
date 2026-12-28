/**
 * Pure helpers for Phase 5D-2 (Partner refinements).
 * Zero free text; keeps the strict current-day Kept / Not yet privacy boundary.
 */

export const PARTNER_REACTION_PRESETS = Object.freeze([
  { kind: 'reaction', code: 'nice_work', label: 'Nice work' },
  { kind: 'reaction', code: 'cheering', label: 'Cheering you on' },
  { kind: 'reaction', code: 'with_you', label: 'Right there with you' },
]);

export const PARTNER_NUDGE_PRESET = Object.freeze({
  kind: 'nudge',
  code: 'check_in',
  label: 'Checking in — no rush today.',
});

export const PARTNER_WEEKLY_CHECK_IN_PRESET = Object.freeze({
  kind: 'weekly',
  code: 'weekly_check_in',
  label: 'Checked in for the week',
});

export const REDACTED_HIDDEN_FIELDS = Object.freeze([
  'Habit names',
  'Private notes',
  'Points & rewards',
  'Past history',
]);

export function formatInviteExpiry(expiresAt, nowMs = Date.now()) {
  if (!expiresAt) return '';
  const targetMs = Date.parse(String(expiresAt));
  if (!Number.isFinite(targetMs)) return '';
  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) return 'Expired';
  const hours = Math.ceil(diffMs / 3_600_000);
  if (hours <= 24) return 'Expires today';
  const days = Math.ceil(hours / 24);
  return `Expires in ${days} ${days === 1 ? 'day' : 'days'}`;
}
