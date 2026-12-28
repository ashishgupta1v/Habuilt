/**
 * Curated plain-language release notes and Help Center FAQ items (Phase 5D-3).
 * Bundled locally so /help and /changelog work offline and on Capacitor without API calls.
 */

export const CHANGELOG_ENTRIES = Object.freeze([
  {
    id: '2026-12-28-polish-contrast-r6',
    date: 'December 28, 2026',
    title: 'Dark-mode contrast, chronological Today order, and polish pass',
    summary: 'Sharper Charcoal-Moss Dark readability, cleaner controls, and tighter accessibility across every tab.',
    items: [
      'Fixed Charcoal-Moss Dark contrast on bright lime buttons, pills, streak badges, and section headings across Review, Insights, Rewards, and Focus.',
      'Sorted Today habits chronologically within each phase, aligned floor quick-actions under habit titles, and refined Insights disclosure cards, checkboxes, and sliders.',
      'Replaced static Focus goal IDs with unique accessible IDs, removed the unused PRO logo badge, updated Terms wording, and removed the unused Gemini origin from CSP.',
    ],
  },
  {
    id: '2026-12-28-insights-partner-r5',
    date: 'December 28, 2026',
    title: 'Focus session patterns, full streaks toggle, and weekly partner check-in',
    summary: 'See gentle patterns from your own Feel Checks and optionally send a zero-text weekly partner check-in.',
    items: [
      'Insights now shows Focus sessions logged once you record 5 or more Feel Checks — no health or energy estimates.',
      'Habit streaks adds a Show all toggle whenever more than 5 active streaks exist.',
      'Optional partner cards add a zero-text Checked in for the week signal (once per day, respects quiet hours and opt-in).',
    ],
  },
  {
    id: '2026-12-27-main-focus-r4',
    date: 'December 27, 2026',
    title: 'Single Main focus and calm pace chart',
    summary: 'Track one optional Main focus linked to 1–2 existing habits with an inline pace view.',
    items: [
      'Create one active Main focus (From X to Y by When or Milestones) in Account → Focus, with a subtle Focus tag on linked habits on Today.',
      'See a calm 5-second pace chart in Focus, Review, and Insights, plus a plain 4-row consistency summary without any extra score.',
      'Includes full export/account deletion support and keeps all focus details strictly off Partner views.',
    ],
  },
  {
    id: '2026-12-27-focus-upgrade-r3',
    date: 'December 27, 2026',
    title: 'Calmer Focus timer, settling pause, and device-only voice memos',
    summary: 'Account → Focus now keeps running across reloads and adds optional quiet tools stored strictly on your device.',
    items: [
      'Focus timers survive reloads; expired-while-away timers open quietly with a 2-tap Feel Check and explicit Mark habit kept button.',
      'Optional session goal, pre-block ritual line, Hide countdown quiet timer, and 60–90s Settle first pause (respects unified mute).',
      'Optional Bedside note & up to 90s own-voice clips stored locally via IndexedDB — never uploaded.',
    ],
  },
  {
    id: '2026-12-27-calm-core-r2',
    date: 'December 27, 2026',
    title: 'Calm Review, Quiet week, and Rest / Active rewards',
    summary: 'Gentler weekly adjustments, calmer onboarding options, and optional reward tags.',
    items: [
      'Review now flows in three calm steps with an optional Current season line, Raise slightly preset, 1–2 weekly actions, and monthly alignment check.',
      'Quiet week / Bare minimum pauses non-core habits for 7 days while protecting 1–3 essentials — past check-ins and points stay untouched.',
      'Add habit More options now includes approach cues, Why I chose this, craft ideas, and edit-only Stuck? helpers; Today floor buttons read “Just start with: …”.',
      'Rewards adds optional Rest / Active tags with a quiet monthly count, plus 3 new calm starter packs and onboarding More options.',
    ],
  },
  {
    id: '2026-12-27-calm-cleanup-audio',
    date: 'December 27, 2026',
    title: 'Unified mute controls and clearer labels',
    summary: 'Quieter, more consistent sound settings and calmer wording across Focus, Insights, and Partner.',
    items: [
      'Timer chimes and vibrations now follow your single Sound & Haptic / Haptic Only / Silent preference.',
      'Renamed the Focus ambient tone label to Steady hum and updated the private day rhythm label.',
      'Removed unused background summary code and improved week-total counts across month boundaries.',
    ],
  },
  {
    id: '2026-12-27-private-review-assistant',
    date: 'December 27, 2026',
    title: 'Private review assistant',
    summary: 'Get one calm, optional weekly adjustment suggestion calculated strictly on your device.',
    items: [
      'Review now shows one grounded suggestion above the weekly experiment builder using check-in totals only — your private reflection notes are never read.',
      'Select Use suggestion to pre-fill the reversible experiment builder for your review without applying any change automatically.',
      'Select Dismiss for this week to hide the card for the rest of the week on your browser.',
    ],
  },
  {
    id: '2026-12-27-natural-habit-setup',
    date: 'December 27, 2026',
    title: 'Describe a habit in plain language',
    summary: 'Add a habit by typing one simple sentence — parsed completely on your device.',
    items: [
      'Inside Add habit, type something like “Walk 20 minutes after lunch on weekdays, or at least 5 minutes” and press Enter or Fill draft.',
      'See parsed chips right away and use Undo fill to restore your previous draft before creating the habit.',
      'Runs 100% locally with zero network calls or AI services.',
    ],
  },
  {
    id: '2026-12-27-partner',
    date: 'December 27, 2026',
    title: 'Partner invite expiry, gentle pings, and privacy preview',
    summary: 'Clearer controls and boundaries for optional partner sharing.',
    items: [
      'Pending partner invite codes expire after 7 days, with one-tap Regenerate and Cancel invite controls.',
      'Disconnecting now uses an inline confirmation inside the Partner dialog.',
      'Send a calm preset reaction when your partner marks Kept, or one gentle check-in when they have not yet.',
      'Optional partner notifications stay off by default and always respect quiet hours.',
      'A live “What your partner sees” card confirms habit names, private notes, points, and history stay hidden.',
    ],
  },
  {
    id: '2026-12-27-rewards',
    date: 'December 27, 2026',
    title: 'Calm reward defaults, favorites, and confirmation',
    summary: 'Rewards are simpler to start, pin, and redeem without accidental taps.',
    items: [
      'Replaced legacy sample rewards with five attainable defaults and four one-tap starter ideas when your list is empty.',
      'Star favorite rewards to pin them first and focus your hero progress target.',
      'Redeeming now asks for an inline confirmation showing the exact points remaining afterward.',
      'A quiet dot on the Rewards tab clears once you check in, and redemption history shows earned, spent, and available totals.',
    ],
  },
  {
    id: '2026-12-27-routine-sharing',
    date: 'December 27, 2026',
    title: 'Printable routine cards, QR sharing, and starter packs',
    summary: 'Share or print habit definitions without sharing check-ins or private notes.',
    items: [
      'Print an ink-friendly daily checklist or 7-day grid matching your Monday or Sunday week start.',
      'Generate a private share link and QR code containing definitions only, with a preview before importing.',
      'Browse quick 3-habit packs and full-day starter routines from Habits or Settings.',
    ],
  },
  {
    id: '2026-12-26-habit-stacking',
    date: 'December 26, 2026',
    title: 'Habit stacking and follow-up nudges',
    summary: 'Pair a small habit right after another habit you already do.',
    items: [
      'Link any habit to follow another habit on your schedule.',
      'Stacked habits indent gently in Today and show a calm next-step suggestion after you check in.',
      'Removing or archiving an anchor habit clears links cleanly so nothing breaks.',
    ],
  },
  {
    id: '2026-12-24-weekly-experiment',
    date: 'December 24, 2026',
    title: 'Weekly experiment and week-over-week review',
    summary: 'Spot what changed this week and try one reversible adjustment.',
    items: [
      'Compare this week against last week using the same elapsed days.',
      'Try one small change from Review — keep it or revert it back with a single tap.',
      'Pause a single habit for a week without disturbing past check-in points.',
    ],
  },
  {
    id: '2026-12-22-appearance',
    date: 'December 22, 2026',
    title: 'Dark mode, high contrast, text size, and week start',
    summary: 'Tune Habuilt to feel comfortable on every screen.',
    items: [
      'Choose Light, Dark, or follow your device setting, plus a High Contrast option and larger text sizing.',
      'Pick Monday or Sunday as the start of your week across Habits, Calendar, and Review.',
    ],
  },
  {
    id: '2026-12-20-goals',
    date: 'December 20, 2026',
    title: 'Flexible weekly goals, counts, and minimum floors',
    summary: 'Track habits that are not strictly yes-or-no every day.',
    items: [
      'Set weekly targets like 3 times a week, plus optional start and end dates.',
      'Track counts or minutes with step progress and a smaller “minimum kept” option on busy days.',
    ],
  },
  {
    id: '2026-12-18-passkeys',
    date: 'December 18, 2026',
    title: 'Passkeys, active sessions, and reminder controls',
    summary: 'Stronger sign-in security and clearer notification preferences.',
    items: [
      'Add a passkey for one-tap sign-in and optional extra protection before sensitive account actions.',
      'Review signed-in devices in Settings and sign out any session you no longer use.',
      'Use quiet hours, lead-time offsets, and snooze actions to keep reminders calm.',
    ],
  },
]);

export const HELP_FAQ_ITEMS = Object.freeze([
  {
    id: 'unstuck-recall',
    topic: 'Focus & rhythm',
    question: 'What if I feel stuck on a habit or forgot a step I practiced before?',
    answer: 'Use a quick unstuck recall: pause for a breath, picture the setting where it went smoothly last time, and do just the first tiny step. Mastering one simple step before adding the next keeps momentum steady.',
  },
  {
    id: 'faq-offline',
    topic: 'Offline & syncing',
    question: 'What happens if I check in without internet?',
    answer: 'Your check-in saves on your device right away and shows as pending until you reconnect. When your connection returns, Habuilt syncs it automatically so you do not lose the day.',
  },
  {
    id: 'faq-reminders',
    topic: 'Reminders',
    question: 'Why did a habit reminder not arrive?',
    answer: 'Check Settings > Reminders to confirm notifications are allowed on this device, quiet hours are not active, and your current time zone matches your phone or laptop. On iPhone, reminders require adding Habuilt to your Home Screen first.',
  },
  {
    id: 'faq-backups',
    topic: 'Backups & exports',
    question: 'Can I download or restore my data?',
    answer: 'Yes. Open Account > Export account (JSON) or Settings > Backups for a full backup of your habits, check-ins, and notes, and import safely with a preview first. You can also export saved observations as CSV from Insights.',
  },
  {
    id: 'faq-passkeys',
    topic: 'Sign-in & devices',
    question: 'How do passkeys and active sessions work?',
    answer: 'In Settings > Account you can add a passkey stored securely on your device, require it before deleting your account, and sign out other browsers or phones from your active session list.',
  },
  {
    id: 'faq-sharing',
    topic: 'Routine sharing',
    question: 'What gets included when I share or print a routine?',
    answer: 'Only your habit definitions (names, times, schedules, cues, and links). Your past check-ins, earned points, private notes, and pauses always stay private on your account.',
  },
  {
    id: 'faq-partner',
    topic: 'Partner pairing',
    question: 'Can my partner see my habit names or scores?',
    answer: 'No. Pairing shares only two states for each person’s current local day: Kept or Not yet. Habit titles, notes, points, rewards, and past days are never shared. Either person can unpair at any time.',
  },
  {
    id: 'faq-rewards',
    topic: 'Rewards',
    question: 'How do points and rewards stay accurate?',
    answer: 'Your earned points, spent points, and remaining balance are tracked securely by your account. Redeeming asks for a confirmation first, and past redemptions remain in your history so totals always add up.',
  },
]);

export function filterHelpFaq(items, query = '') {
  const list = Array.isArray(items) ? items : [];
  const trimmed = String(query || '').trim().toLowerCase();
  if (!trimmed) return list;
  return list.filter((item) => (
    `${item.topic || ''} ${item.question || ''} ${item.answer || ''}`.toLowerCase().includes(trimmed)
  ));
}
