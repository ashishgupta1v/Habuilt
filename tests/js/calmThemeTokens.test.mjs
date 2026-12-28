import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../resources/css/design-system/tokens.css', import.meta.url), 'utf8');

test('calm tokens use lime fills and charcoal text', () => {
  assert.match(css, /--text-primary:\s*(?:#0C110D|var\(--ink-1\))/i);
  assert.match(css, /--accent:\s*#D9F27A/i);
  assert.match(css, /--btn-primary-bg:\s*#D9F27A/i);
  assert.match(css, /--btn-primary-text:\s*#0C110D/i);
  assert.match(css, /--font-display:\s*'Geist'/);
  assert.match(css, /--font-base:\s*'Geist'/);
  assert.doesNotMatch(css, /--btn-primary-text:\s*#fff/i);
});

test('restyled surfaces drop teal and navy', () => {
  const files = [
    '../../resources/css/app.css',
    '../../resources/css/design-system/framer-bento.css',
    '../../resources/js/Components/Legal/CookieConsentBanner.vue',
    '../../resources/js/Components/Modals/AppInstallModal.vue',
    '../../resources/js/Components/Modals/ProtocolSettingsModal.vue',
    '../../resources/js/Components/Modals/ProtocolWizardModal.vue',
    '../../resources/js/Components/Modals/HabitFormModal.vue',
    '../../resources/js/Components/Focus/DeepWorkStation.vue',
    '../../resources/js/Components/Intelligence/ZoetiCoachAdherenceHud.vue',
    '../../resources/js/Components/Checklist/TodayPlan.vue',
    '../../resources/js/Components/Onboarding/FirstRunOnboarding.vue',
    '../../resources/js/Components/Recovery/ErrorBoundary.vue',
    '../../android/app/src/main/res/drawable/widget_pill_gold.xml',
    '../../android/app/src/main/res/drawable/widget_pill_teal.xml',
  ];
  const banned = /#0d9488|#00B4A0|#00E5C9|#07111D|#090d16|#07090e|rgba\(\s*15\s*,\s*20\s*,\s*31/i;
  for (const file of files) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.doesNotMatch(source, banned, file);
  }
  const gold = readFileSync(new URL('../../android/app/src/main/res/drawable/widget_pill_gold.xml', import.meta.url), 'utf8');
  const teal = readFileSync(new URL('../../android/app/src/main/res/drawable/widget_pill_teal.xml', import.meta.url), 'utf8');
  assert.match(gold, /#FBEA86/i);
  assert.match(teal, /#D9F27A/i);
  assert.doesNotMatch(gold, /#FF6B35|#5C2310/i);
  const offline = readFileSync(new URL('../../resources/css/app.css', import.meta.url), 'utf8');
  const pill = offline.match(/\.offline-pill \{[^}]+\}/);
  assert.ok(pill, 'offline pill exists');
  assert.match(pill[0], /bottom:/);
  assert.doesNotMatch(pill[0], /top:\s*calc/);
});

test('ProtocolWizardModal uses calm theme dialog structure without raw Tailwind classes or auto-popup', () => {
  const wizard = readFileSync(
    new URL('../../resources/js/Components/Modals/ProtocolWizardModal.vue', import.meta.url),
    'utf8',
  );
  const dashboard = readFileSync(new URL('../../resources/js/Pages/Dashboard.vue', import.meta.url), 'utf8');

  assert.match(wizard, /role="dialog"/);
  assert.match(wizard, /aria-modal="true"/);
  assert.match(wizard, /useDialogFocus/);
  assert.match(wizard, /\.calm-wizard__head\b/);
  assert.match(wizard, /\.calm-wizard__body\b/);
  assert.match(wizard, /\.calm-wizard__foot\b/);
  assert.doesNotMatch(wizard, /\b(?:bg-\[|grid-cols-|space-y-|text-gold|bg-gold)\b/);
  assert.doesNotMatch(dashboard, /habuilt_onboarded_/);
});

test('Habits list unifies day card chrome and matching row action targets', () => {
  const checklist = readFileSync(
    new URL('../../resources/js/Components/Checklist/TodayChecklist.vue', import.meta.url),
    'utf8',
  );
  const card = readFileSync(
    new URL('../../resources/js/Components/Checklist/HabitCard.vue', import.meta.url),
    'utf8',
  );
  const dashboard = readFileSync(new URL('../../resources/js/Pages/Dashboard.vue', import.meta.url), 'utf8');

  assert.match(dashboard, /calm-habits-head__controls[\s\S]*habits-views/);
  assert.match(checklist, /habits-day-card/);
  assert.match(checklist, /habits-day-card__meter/);
  assert.doesNotMatch(checklist, /mobile-daily__nav/);
  assert.match(card, /habit-meta-pill/);
  assert.match(card, /width:\s*44px\s*!important;\s*height:\s*44px\s*!important;/);
});

test('HabitFormModal follows Calm Ivory tokens, flat timing, and accessible controls', () => {
  const modal = readFileSync(
    new URL('../../resources/js/Components/Modals/HabitFormModal.vue', import.meta.url),
    'utf8',
  );

  assert.match(modal, /timed-pickers-grid/);
  assert.match(modal, /habit-form-pair/);
  assert.match(modal, /<textarea[\s\S]*id="habit-cue"/);
  assert.doesNotMatch(modal, /timed-pickers-card/);
  assert.doesNotMatch(modal, /transition:\s*all\b/);
  assert.match(modal, /prefers-reduced-motion:\s*reduce/);
});

test('SundayReview uses Calm Ivory tokens, daily week strip, and accessible save/checklist controls', () => {
  const review = [
    'SundayReview.vue',
    'ReviewHeroCard.vue',
    'ReviewExperimentCard.vue',
    'ReviewNotesCard.vue',
  ].map((file) => readFileSync(new URL(`../../resources/js/Components/Review/${file}`, import.meta.url), 'utf8')).join('\n');
  const dashboard = readFileSync(new URL('../../resources/js/Pages/Dashboard.vue', import.meta.url), 'utf8');

  assert.match(review, /week-summary__days/);
  assert.match(review, /week-checklist-disclosure__chevron/);
  assert.match(review, /week-card__footer/);
  assert.match(review, /week-share__preview/);
  assert.match(review, /prefers-reduced-motion:\s*reduce/);
  assert.doesNotMatch(review, /transition:\s*all\b/);
  assert.doesNotMatch(dashboard, /Full\/Half\/Floor|18:30 hard stop/);
});

test('Insights components use Calm Ivory tokens, Mon-Sun grid, and drop fake partner placeholders', () => {
  const pa = readFileSync(
    new URL('../../resources/js/Components/Analytics/PerformanceAnalytics.vue', import.meta.url),
    'utf8',
  );
  const hud = readFileSync(
    new URL('../../resources/js/Components/Intelligence/ZoetiCoachAdherenceHud.vue', import.meta.url),
    'utf8',
  );
  const cockpit = readFileSync(
    new URL('../../resources/js/Components/Intelligence/InsightsToolsCard.vue', import.meta.url),
    'utf8',
  );

  assert.match(pa, /pa-calendar__weekdays/);
  assert.match(pa, /pa-biomarkers/);
  assert.match(hud, /Sharing with ZoetiCoach/);
  assert.doesNotMatch(hud, /Streak Velocity|Habit Cloud Ledger|transition:\s*all\b/);
  assert.doesNotMatch(cockpit, /Shared Protocol Anchors|🤝|warrior-partner-card/);
});

test('ProtocolSettingsModal uses Calm sidebar navigation, inline editors, and accessible controls', () => {
  const modal = readFileSync(
    new URL('../../resources/js/Components/Modals/ProtocolSettingsModal.vue', import.meta.url),
    'utf8',
  );

  assert.match(modal, /pset-sidebar/);
  assert.match(modal, /pset-mobile-nav/);
  assert.match(modal, /pset-diagnostics/);
  assert.match(modal, /prefers-reduced-motion:\s*reduce/);
  assert.doesNotMatch(modal, /Floor Tier|Half Protocol|Production Error Monitoring|Send Test Anomaly|proto-cat-form-overlay|transition:\s*all\b/);
});

test('TodayPlan uses Calm Ivory tokens, daily goal summary, phase grouping, and accessible states', () => {
  const plan = readFileSync(
    new URL('../../resources/js/Components/Checklist/TodayPlan.vue', import.meta.url),
    'utf8',
  );
  const indicator = readFileSync(
    new URL('../../resources/js/Components/Checklist/CheckInIndicator.vue', import.meta.url),
    'utf8',
  );

  assert.match(plan, /today-plan__summary/);
  assert.match(plan, /today-plan__phase-head/);
  assert.match(plan, /groupRemainingHabits/);
  assert.match(plan, /describeTodayGoalProgress/);
  assert.match(plan, /prefers-reduced-motion:\s*reduce/);
  assert.doesNotMatch(plan, /#fff\b|#ffffff\b|transition:\s*(?:all|width)\b/i);
  assert.doesNotMatch(indicator, /#fff\b|#ffffff\b/i);
});

test('Settings Reminders upgrades Android/PWA reliability, status facts, and recovery controls', () => {
  const modal = readFileSync(
    new URL('../../resources/js/Components/Modals/ProtocolSettingsModal.vue', import.meta.url),
    'utf8',
  );

  assert.match(modal, /proto-toggle-reminders-btn/);
  assert.match(modal, /proto-test-reminder-btn/);
  assert.match(modal, /proto-recheck-reminder-btn/);
  assert.match(modal, /proto-exact-alarm-btn/);
  assert.match(modal, /pset-reminder-facts/);
  assert.match(modal, /safe-area-inset-top/);
  assert.doesNotMatch(modal, /#fff\b|#ffffff\b|transition:\s*(?:all|width)\b/i);
});

test('Today, Habits, Calendar, and Rewards use Warm Multi-Accent Calm tokens cleanly', () => {
  assert.match(css, /--cat-fitness:/);
  assert.match(css, /--phase-morning:/);
  assert.match(css, /--tier-light:/);
  assert.match(css, /--reward-warm:/);

  const files = [
    '../../resources/js/Components/Checklist/TodayPlan.vue',
    '../../resources/js/Components/Checklist/TodayChecklist.vue',
    '../../resources/js/Components/Checklist/TimeSlotAccordion.vue',
    '../../resources/js/Components/Checklist/HabitCard.vue',
    '../../resources/js/Components/Grid/MonthGrid.vue',
    '../../resources/js/Components/Rewards/RewardShop.vue',
  ];
  const forbidden = /#fff\b|#ffffff\b|#0d9488|#00B4A0|#00E5C9|#07111D|#090d16|transition:\s*(?:all|width)\b/i;
  for (const file of files) {
    const src = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.doesNotMatch(src, forbidden, file);
    assert.match(src, /prefers-reduced-motion:\s*reduce/, file);
  }

  const appCss = readFileSync(new URL('../../resources/css/app.css', import.meta.url), 'utf8');
  assert.match(appCss, /--brand-amber:\s*#FBEA86/i);

  const todayPlan = readFileSync(new URL('../../resources/js/Components/Checklist/TodayPlan.vue', import.meta.url), 'utf8');
  const rewardShop = readFileSync(new URL('../../resources/js/Components/Rewards/RewardShop.vue', import.meta.url), 'utf8');
  assert.match(todayPlan, /today-plan__tiers/);
  assert.match(todayPlan, /today-plan__filters/);
  assert.match(todayPlan, /\.today-plan__next\s*\{[\s\S]*var\(--surface-card\)/);
  assert.match(rewardShop, /reward-shop__filters/);
  assert.match(rewardShop, /reward-catalog-progress/);
});

test('Review and Insights use Warm Multi-Accent Calm tokens and native progress meters', () => {
  const files = [
    '../../resources/js/Components/Review/SundayReview.vue',
    '../../resources/js/Components/Review/ReviewHeroCard.vue',
    '../../resources/js/Components/Review/ReviewExperimentCard.vue',
    '../../resources/js/Components/Review/ReviewNotesCard.vue',
    '../../resources/js/Components/Analytics/PerformanceAnalytics.vue',
    '../../resources/js/Components/Intelligence/ZoetiCoachAdherenceHud.vue',
    '../../resources/js/Components/Intelligence/InsightsToolsCard.vue',
  ];
  const forbidden = /#fff\b|#ffffff\b|#0d9488|#00B4A0|#00E5C9|#07111D|#090d16|transition:\s*(?:all|width)\b/i;
  for (const file of files) {
    const src = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.doesNotMatch(src, forbidden, file);
    assert.match(src, /prefers-reduced-motion:\s*reduce/, file);
  }

  const review = [
    'SundayReview.vue',
    'ReviewHeroCard.vue',
    'ReviewExperimentCard.vue',
    'ReviewNotesCard.vue',
  ].map((file) => readFileSync(new URL(`../../resources/js/Components/Review/${file}`, import.meta.url), 'utf8')).join('\n');
  const pa = readFileSync(new URL('../../resources/js/Components/Analytics/PerformanceAnalytics.vue', import.meta.url), 'utf8');
  const hud = readFileSync(new URL('../../resources/js/Components/Intelligence/ZoetiCoachAdherenceHud.vue', import.meta.url), 'utf8');
  const cockpit = readFileSync(new URL('../../resources/js/Components/Intelligence/InsightsToolsCard.vue', import.meta.url), 'utf8');

  assert.match(review, /<progress[\s\S]*class="week-summary__bar"/);
  assert.match(review, /week-summary__day-callout/);
  assert.match(review, /week-field--wins/);
  assert.match(pa, /pa-metric--rate/);
  assert.match(pa, /pa-streaks__meter/);
  assert.match(pa, /pa-stat-chip/);
  assert.match(hud, /<progress[\s\S]*class="consistency-track"/);
  assert.match(cockpit, /<progress[\s\S]*id="hydration-track-bar"/);
  assert.match(cockpit, /tools-energy-pill/);
});

test('Focus station and Shared day use Warm Multi-Accent Calm tokens cleanly', () => {
  const focus = readFileSync(new URL('../../resources/js/Components/Focus/DeepWorkStation.vue', import.meta.url), 'utf8');
  const household = readFileSync(new URL('../../resources/js/Components/Household/HouseholdDayCard.vue', import.meta.url), 'utf8');
  const forbidden = /#fff\b|#ffffff\b|#607630|#0d9488|#00B4A0|#00E5C9|#07111D|#090d16|rgba\(\s*79\s*,\s*211\s*,\s*190|transition:\s*(?:all|width)\b/i;

  for (const [label, src] of [['DeepWorkStation', focus], ['HouseholdDayCard', household]]) {
    assert.doesNotMatch(src, forbidden, label);
    assert.match(src, /prefers-reduced-motion:\s*reduce/, label);
  }

  assert.match(focus, /focus-deck__presets/);
  assert.match(focus, /focus-deck__sounds/);
  assert.match(focus, /var\(--focus-ring-start\)/);
  assert.match(household, /household-day__person--partner/);
  assert.match(household, /household-day__anchor--violet/);
});

test('Phase 4 onboarding and modals use Warm Multi-Accent Calm tokens cleanly', () => {
  const wizard = readFileSync(new URL('../../resources/js/Components/Modals/ProtocolWizardModal.vue', import.meta.url), 'utf8');
  const onboarding = readFileSync(new URL('../../resources/js/Components/Onboarding/FirstRunOnboarding.vue', import.meta.url), 'utf8');
  const habitModal = readFileSync(new URL('../../resources/js/Components/Modals/HabitFormModal.vue', import.meta.url), 'utf8');
  const settingsModal = readFileSync(new URL('../../resources/js/Components/Modals/ProtocolSettingsModal.vue', import.meta.url), 'utf8');

  const forbidden = /#fff\b|#ffffff\b|#0d9488|#00B4A0|#00E5C9|#07111D|#090d16|from-amber-|text-emerald-|transition:\s*(?:all|width)\b/i;
  for (const [label, src] of [
    ['ProtocolWizardModal', wizard],
    ['FirstRunOnboarding', onboarding],
    ['HabitFormModal', habitModal],
    ['ProtocolSettingsModal', settingsModal],
  ]) {
    assert.doesNotMatch(src, forbidden, label);
    assert.match(src, /prefers-reduced-motion:\s*reduce/, label);
  }

  assert.match(wizard, /calm-wizard__arch-option--work/);
  assert.match(wizard, /calm-wizard__cat-chip/);
  assert.match(wizard, /calm-wizard__pill--cat/);
  assert.doesNotMatch(wizard, /calm-wizard__arch-card|calm-wizard__summary-card/);
  assert.match(onboarding, /var\(--surface-card\)/);
  assert.match(onboarding, /onboarding-habit-name/);
  assert.match(onboarding, /Save and open Today/);
  assert.match(habitModal, /habit-cat-chips/);
  assert.match(habitModal, /habit-modal__cat-pill/);
  assert.match(habitModal, /habit-points-badge/);
  assert.match(settingsModal, /pset-nav-btn__icon-wrap/);
  assert.match(settingsModal, /pset-tier-badge/);
  assert.match(settingsModal, /pset-routine-icon/);
});

test('Phase 5 landing, install modal, and privacy banner use Warm Multi-Accent Calm tokens cleanly', () => {
  const auth = readFileSync(new URL('../../resources/js/Pages/Auth.vue', import.meta.url), 'utf8');
  const installModal = readFileSync(new URL('../../resources/js/Components/Modals/AppInstallModal.vue', import.meta.url), 'utf8');
  const banner = readFileSync(new URL('../../resources/js/Components/Legal/CookieConsentBanner.vue', import.meta.url), 'utf8');

  const forbidden = /#fff\b|#ffffff\b|#0d9488|#00B4A0|#00E5C9|#07111D|#090d16|transition:\s*(?:all|width)\b/i;
  for (const [label, src] of [
    ['Auth', auth],
    ['AppInstallModal', installModal],
    ['CookieConsentBanner', banner],
  ]) {
    assert.doesNotMatch(src, forbidden, label);
    assert.match(src, /prefers-reduced-motion:\s*reduce/, label);
  }

  assert.match(auth, /<progress[\s\S]*class="calm-phone__meter"/);
  assert.match(auth, /calm-phone__item-cat/);
  assert.match(auth, /calm-stage/);
  assert.match(auth, /calm-workflow/);
  assert.match(auth, /calm-pillar--partner/);
  assert.match(auth, /calm-arch-section/);
  assert.match(auth, /calm-spec-list/);
  assert.match(auth, /calm-btn--google/);
  assert.match(auth, /calm-auth__pw-toggle/);
  assert.doesNotMatch(auth, /calm-phone__island/);
  assert.match(installModal, /apk-qr-box/);
  assert.match(installModal, /app-hub-tab__icon/);
  assert.match(installModal, /app-hub-status/);
  assert.doesNotMatch(installModal, /apk-qr-card|app-steps-card|windows-notif-card/);
});

test('Phase 2 unifies slot labels, promotes primary CTAs, and aligns copy across surfaces', () => {
  const habitsState = readFileSync(new URL('../../resources/js/Composables/useHabitsState.js', import.meta.url), 'utf8');
  const dynamicProtocols = readFileSync(new URL('../../resources/js/Composables/useDynamicProtocols.js', import.meta.url), 'utf8');
  const todayChecklist = readFileSync(new URL('../../resources/js/Components/Checklist/TodayChecklist.vue', import.meta.url), 'utf8');
  const todayPlan = readFileSync(new URL('../../resources/js/Components/Checklist/TodayPlan.vue', import.meta.url), 'utf8');
  const focus = readFileSync(new URL('../../resources/js/Components/Focus/DeepWorkStation.vue', import.meta.url), 'utf8');
  const review = [
    'SundayReview.vue',
    'ReviewHeroCard.vue',
    'ReviewExperimentCard.vue',
    'ReviewNotesCard.vue',
  ].map((file) => readFileSync(new URL(`../../resources/js/Components/Review/${file}`, import.meta.url), 'utf8')).join('\n');
  const rewards = readFileSync(new URL('../../resources/js/Components/Rewards/RewardShop.vue', import.meta.url), 'utf8');
  const installModal = readFileSync(new URL('../../resources/js/Components/Modals/AppInstallModal.vue', import.meta.url), 'utf8');
  const householdDay = readFileSync(new URL('../../resources/js/Components/Household/HouseholdDayCard.vue', import.meta.url), 'utf8');
  const insights = readFileSync(new URL('../../resources/js/Components/Analytics/PerformanceAnalytics.vue', import.meta.url), 'utf8');
  const settingsModal = readFileSync(new URL('../../resources/js/Components/Modals/ProtocolSettingsModal.vue', import.meta.url), 'utf8');
  const dashboard = readFileSync(new URL('../../resources/js/Pages/Dashboard.vue', import.meta.url), 'utf8');
  const tokens = readFileSync(new URL('../../resources/css/design-system/tokens.css', import.meta.url), 'utf8');

  for (const src of [habitsState, dynamicProtocols]) {
    assert.match(src, /label:\s*'Morning'/);
    assert.match(src, /label:\s*'Midday'/);
    assert.match(src, /label:\s*'Evening'/);
    assert.match(src, /label:\s*'Anytime'/);
    assert.match(src, /label:\s*'Weekly'/);
    assert.doesNotMatch(src, /Morning Routine|Deep Work & Ops|Evening & Family|Health & Mindset/);
  }
  assert.doesNotMatch(dashboard, /Weekend Focus & Family/);

  assert.match(todayChecklist, /\.mobile-daily \.time-filter-bar[\s\S]*flex-wrap:\s*wrap;/);
  assert.match(todayPlan, /today-plan__tiers-label/);
  assert.match(todayPlan, /Point targets/);

  const startIdx = focus.indexOf('id="focus-btn-start"');
  const optionsIdx = focus.indexOf('<details class="focus-deck__options">');
  assert.ok(startIdx > -1 && optionsIdx > -1 && startIdx < optionsIdx, 'Focus start CTA sits above details options');
  assert.match(focus, /focus-deck__quick-row/);
  assert.match(focus, /activeSoundscape\.name/);

  assert.match(review, /week-hero__hint/);
  const nextWeekIdx = review.indexOf('weeklyReview.reflections.nextWeekFocus');
  const extraNotesIdx = review.indexOf('class="week-checklist-disclosure week-notes-disclosure"');
  assert.ok(nextWeekIdx > -1 && extraNotesIdx > -1 && nextWeekIdx < extraNotesIdx, 'Next-week prompt sits above extra notes disclosure');
  assert.match(review, /extraNotesCount/);

  assert.match(rewards, /reward-shop__empty-card/);
  assert.match(rewards, /Add a reward/);
  assert.match(rewards, /reward-catalog-balance/);
  assert.match(rewards, /left after redeeming/);

  assert.match(dashboard, /Export account \(JSON\)/);
  assert.match(settingsModal, /Export account \(JSON\)/);
  assert.doesNotMatch(settingsModal, /Download JSON export/);
  assert.match(installModal, /Signed APK/);
  assert.match(installModal, /APK_DOWNLOAD_URL/);
  assert.doesNotMatch(installModal, /APP_CONFIG\.version/);
  assert.match(householdDay, /localDayLabel/);
  assert.match(insights, /'open-habits'/);
  assert.match(insights, /'open-review'/);
  assert.match(insights, /Open Habits/);
  assert.match(insights, /Open Review/);
  assert.match(insights, /Export observations \(CSV\)/);
  assert.match(tokens, /--calm-cookie-stack:\s*88px;/);
});

test('Phase 3 supports onboarding starter chips, pause/skip, duplicate, search, review drilldown, and backup preview', () => {
  const onboarding = readFileSync(new URL('../../resources/js/Components/Onboarding/FirstRunOnboarding.vue', import.meta.url), 'utf8');
  const scheduleLib = readFileSync(new URL('../../resources/js/lib/habitSchedule.js', import.meta.url), 'utf8');
  const savedList = readFileSync(new URL('../../resources/js/lib/savedHabitList.js', import.meta.url), 'utf8');
  const habitForm = readFileSync(new URL('../../resources/js/Components/Modals/HabitFormModal.vue', import.meta.url), 'utf8');
  const todayChecklist = readFileSync(new URL('../../resources/js/Components/Checklist/TodayChecklist.vue', import.meta.url), 'utf8');
  const review = [
    'SundayReview.vue',
    'ReviewHeroCard.vue',
    'ReviewExperimentCard.vue',
    'ReviewNotesCard.vue',
  ].map((file) => readFileSync(new URL(`../../resources/js/Components/Review/${file}`, import.meta.url), 'utf8')).join('\n');
  const backup = readFileSync(new URL('../../resources/js/Components/Modals/DataBackupModal.vue', import.meta.url), 'utf8');
  const appCss = readFileSync(new URL('../../resources/css/app.css', import.meta.url), 'utf8');

  const forbidden = /#fff\b|#ffffff\b|#16161f\b|#0d9488|transition:\s*(?:all|width)\b/i;
  for (const [label, src] of [
    ['FirstRunOnboarding', onboarding],
    ['HabitFormModal', habitForm],
    ['TodayChecklist', todayChecklist],
    ['SundayReview', review],
    ['DataBackupModal', backup],
  ]) {
    assert.doesNotMatch(src, forbidden, label);
    assert.match(src, /prefers-reduced-motion:\s*reduce/, label);
  }

  assert.match(onboarding, /starterExamples/);
  assert.match(onboarding, /onb-starter-chip/);
  assert.match(scheduleLib, /pausedUntil/);
  assert.match(scheduleLib, /skippedDates/);
  assert.match(savedList, /'pausedUntil'/);
  assert.match(savedList, /'skippedDates'/);
  assert.match(habitForm, /habit-pause-until/);
  assert.match(habitForm, /Duplicate habit/);
  assert.match(habitForm, /Skip today/);
  assert.doesNotMatch(habitForm, /·/);
  assert.match(todayChecklist, /aria-label="Search habits"/);
  assert.match(review, /Week by habit/);
  assert.match(review, /Use as draft/);
  assert.match(review, /Adjust habit/);
  assert.doesNotMatch(backup, /[✓⚠]/);
  assert.match(backup, /Export account \(JSON\)/);
  assert.match(backup, /Habit history \(CSV\)/);
  assert.match(backup, /Export observations \(CSV\)/);
  assert.match(backup, /Import with preview/);
  assert.match(backup, /Confirm import/);
  assert.doesNotMatch(appCss, /\.backup-modal-overlay\s*\{/);
});

test('Phase 4A upgrades Android widget parity, Asset Links, and Calm CalendarSyncModal', () => {
  const calendarModal = readFileSync(new URL('../../resources/js/Components/Modals/CalendarSyncModal.vue', import.meta.url), 'utf8');
  const calendarLib = readFileSync(new URL('../../resources/js/lib/calendarExport.js', import.meta.url), 'utf8');
  const settingsModal = readFileSync(new URL('../../resources/js/Components/Modals/ProtocolSettingsModal.vue', import.meta.url), 'utf8');
  const editorModal = readFileSync(new URL('../../resources/js/Components/Modals/HabitEditorModal.vue', import.meta.url), 'utf8');
  const appCss = readFileSync(new URL('../../resources/css/app.css', import.meta.url), 'utf8');
  const assetLinks = readFileSync(new URL('../../public/.well-known/assetlinks.json', import.meta.url), 'utf8');
  const androidManifest = readFileSync(new URL('../../android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8');
  const scheduleFilterKt = readFileSync(new URL('../../android/app/src/main/java/com/habuilt/app/widget/HabitScheduleFilter.kt', import.meta.url), 'utf8');
  const dueNowWidgetKt = readFileSync(new URL('../../android/app/src/main/java/com/habuilt/app/widget/HabuiltDueNowWidget.kt', import.meta.url), 'utf8');
  const compactWidgetKt = readFileSync(new URL('../../android/app/src/main/java/com/habuilt/app/widget/HabuiltCompactWidget.kt', import.meta.url), 'utf8');
  const reminderSchedulerKt = readFileSync(new URL('../../android/app/src/main/java/com/habuilt/app/widget/HabitReminderScheduler.kt', import.meta.url), 'utf8');
  const widgetLayout = readFileSync(new URL('../../android/app/src/main/res/layout/widget_due_now_layout.xml', import.meta.url), 'utf8');
  const compactLayout = readFileSync(new URL('../../android/app/src/main/res/layout/widget_compact_layout.xml', import.meta.url), 'utf8');

  const forbidden = /#fff\b|#ffffff\b|#16161f\b|#0d9488|#4f46e5|#6366f1|Warrior Cockpit|Sadhana|transition:\s*(?:all|width)\b/i;
  assert.doesNotMatch(calendarModal, forbidden);
  assert.match(calendarModal, /prefers-reduced-motion:\s*reduce/);
  assert.match(calendarModal, /<Teleport to="body">/);
  assert.match(calendarModal, /useDialogFocus/);
  assert.doesNotMatch(calendarModal, /Asia\/Kolkata|[📅⚠️🎯]/);
  assert.match(calendarLib, /resolveCalendarTimeZone/);
  assert.doesNotMatch(appCss, /\.modal-card--calendar-sync\s*\{/);
  assert.match(settingsModal, /Calendar export \(\.ics\)/);
  assert.match(editorModal, /Calendar \(\.ics\)/);

  const parsedAssetLinks = JSON.parse(assetLinks);
  assert.equal(parsedAssetLinks[0].target.package_name, 'com.habuilt.app');
  assert.ok(parsedAssetLinks[0].relation.includes('delegate_permission/common.handle_all_urls'));
  assert.ok(parsedAssetLinks[0].relation.includes('delegate_permission/common.get_login_creds'));
  assert.doesNotMatch(androidManifest, /habuilt\.vercel\.app/);
  assert.match(androidManifest, /HabuiltCompactWidget/);

  assert.match(scheduleFilterKt, /pausedUntil/);
  assert.match(scheduleFilterKt, /skippedDates/);
  assert.match(dueNowWidgetKt, /HabitScheduleFilter\.selectToday/);
  assert.match(compactWidgetKt, /HabitScheduleFilter\.selectToday/);
  assert.match(reminderSchedulerKt, /HabitScheduleFilter\.nextStart/);
  assert.match(scheduleFilterKt, /isScheduledOnDate\(habit, day\)/);
  assert.doesNotMatch(dueNowWidgetKt, /Morning Focus Block|⭐|🔥|⏰|🎯/);
  assert.doesNotMatch(widgetLayout, /⭐|🔥|⏰|🎯|✓|💡|Open Dashboard|MARK DONE/);
  assert.match(compactLayout, /btn_compact_keep/);
});
