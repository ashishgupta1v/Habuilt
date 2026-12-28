# Habuilt Real-Device QA Checklist

Run this checklist after major releases on physical devices against `https://habuilt.com`. Keep personal habit titles and notes out of bug reports or screenshots.

Build / commit tested: `________________`  Date: `____-__-__`  Tester: `________________`

---

## 1. Android (Pixel / modern Android Chrome + Signed APK)

### Install, App Links & Sign-in Handoff
- [ ] Download signed APK from `https://habuilt.com/` (`Download Android app`) and from `/help#install`.
- [ ] Verify APK installs over an existing build without signature mismatch (`com.habuilt.app`).
- [ ] Google Sign-In opens Custom Tab and returns cleanly into the app signed in.
- [ ] Opening `https://habuilt.com/auth/passkey` or a deep link hands off to the app without staying stuck in the browser (`assetlinks.json` verified).
- [ ] Register a passkey in **Settings → Account**, rename it, and confirm one-tap sign-in works after signing out.
- [ ] Verify active session list shows this device and revoking a different session signs that device out immediately.

### Home Screen Widget & Local Reminders
- [ ] Add the Habuilt home screen widget and confirm today's kept count matches **Today**.
- [ ] Confirm Monday vs. Sunday **Week start** setting reflects accurately on the widget and in **Habits / Review**.
- [ ] Check in a habit from the widget, reopen the app, and confirm state reconciles with no duplicate check-ins.
- [ ] Enable local reminders in **Settings → Reminders**, set a 5-min lead offset, test **Send test alert**, and confirm quiet hours suppress delivery.

### Offline Check-in & Recovery
- [ ] Toggle Airplane Mode, check in a habit on **Today**, confirm **Waiting to sync** appears.
- [ ] Force-close and reopen the app offline; confirm pending check-in persists.
- [ ] Restore connectivity; confirm pending state clears automatically and server count matches.

---

## 2. iPhone / iPad (Safari + Add to Home Screen Web App)

- [ ] Open `https://habuilt.com` in Safari, check first fold clarity, and verify `/help` and `/changelog` links in the footer.
- [ ] Tap **Share → Add to Home Screen**, launch the standalone Home Screen app, and confirm safe-area insets (notch / Home indicator) do not clip bottom tabs.
- [ ] Sign in with Google or email/password; confirm session persists after closing and reopening.
- [ ] Register Face ID / Touch ID passkey in **Settings → Account** and confirm autofill / one-tap sign-in on `/auth`.
- [ ] Enable Web Push inside the Home Screen app (**Settings → Reminders**), confirm iOS permission prompt appears, and receive a test push.
- [ ] Confirm quiet hours block test/scheduled Web Push overnight and **Allow gentle partner pings** stays OFF by default.
- [ ] Confirm offline check-in persists in Airplane Mode and syncs on reconnect.

---

## 3. Desktop (Chrome / Edge / Safari / Firefox)

### Core Flows & New Features (Phases 5C → Release R5)
- [ ] **Insights & weekly partner signal (Release R5):** Log 5+ Feel Checks and confirm **Focus sessions logged** appears in **Insights** with the disclaimer *"From your own session check-ins. No estimated health or energy scores."* With 6+ active streaks, verify **Show all / Show fewer**. On a paired Partner card, confirm **Checked in for the week** sends cleanly with zero free text, respects quiet hours, and caps at once per day.
- [ ] **Single Main focus (Release R4):** Open **Account → Focus**, create one Main focus (`From X to Y by When` or `Milestones`) linked to 1–2 habits, log a reading, check the inline SVG pace card in **Review Step 2** and **Insights** (plus raw 4-row consistency summary), confirm tiny **Focus** tag on Today, and verify **Mark achieved / Archive** frees the slot.
- [ ] **Account → Focus (Release R3):** Start a timer, reload mid-session (verify catch-up), toggle **Hide clock** (`In session`), run **Settle first** (`5→1` / `10→1` / `25→1`, verify mute silences optional chime), finish a block and log a 2-tap **Feel Check**, save a local **Bedside note**, and test `MediaRecorder` own-voice record / playback / download / delete on Android WebView (`RECORD_AUDIO` prompt) and iOS Home Screen Safari.
- [ ] **Calm Core R2a/R2b:** Open **Review** and check the stacked `1 → 2 → 3` flow, **Current season**, **Raise slightly**, **Quiet week / Bare minimum** (also in **Settings → Schedule & daylight**), **Monthly alignment & balance check**. Check **Today** floor button reads `Just start with: …`, **Rewards** supports optional **Rest / Active** tags, **Add habit → More options** shows approach cues / `Why I chose this` / edit-only `Stuck?`, **Habits → Share & print** shows all 6 small starter packs, and onboarding **More options** exposes `Week starts on` (`Mon / Sun`).
- [ ] **Private review assistant (Release 2):** Open **Review** with at least one missed habit and verify the **Private review assistant** card appears above the weekly experiment builder with *"Based on check-in totals only. Your private notes are never read."* Confirm **Use suggestion** pre-fills the habit and preset without auto-applying, and **Dismiss for this week** stays hidden after reloading.
- [ ] **Natural-language habit setup:** Open **Add habit**, type `"Walk 20 minutes after lunch on weekdays, or at least 5 minutes"`, press `Enter` (does **not** submit form), inspect chips, click **Undo fill**, refill, and click **Create habit**.
- [ ] **Edit guard:** Open **Edit habit** and confirm `"Describe a habit"` is hidden.
- [ ] **Routine print & QR share:** Open **Habits → Share & print**, toggle **7-day grid**, trigger Print Preview (clean black-on-white sheet), copy share link, open `/#routine=...` in an incognito window, confirm Import preview opens without `"Sign out?"` popup, and import additively.
- [ ] **Rewards (5D-1):** Star a favorite reward, verify it moves first and sets **Pinned target**; click **Redeem now**, cancel with `Escape`, then confirm redeem; verify calm receipt banner, updated balance, ledger `Earned / Spent / Available` totals, and quiet nav dot clearing on visit.
- [ ] **Partner (5D-2):** Generate invite code, verify 7-day expiry pill, **Regenerate code**, **Cancel invite**, inspect **What your partner sees** preview. When paired, verify inline **Confirm unpair** (no browser `confirm()`), opt-in push switch, preset reactions (`Kept`), and neutral nudge (`Not yet`).
- [ ] **Help & Changelog (5D-3):** Open `/help` (test `Kept / Not yet` toggle + FAQ search + clear) and `/changelog` (confirm zero jargon).

### Appearance & Accessibility
- [ ] Test **Light**, **Dark (Charcoal-Moss)**, **High Contrast AAA**, and **125% text size** across **Today**, **Habits**, **Rewards**, **Review**, **Settings**, and **Add habit**.
- [ ] Tab through dialogs (`Add habit`, `Settings`, `Share & print`, `Partner`) and confirm focus stays trapped and returns to the trigger on `Escape`.
- [ ] Verify `prefers-reduced-motion: reduce` disables receipt halo pulse and card hover motion.

---

## Sign-off Notes

| Area | Pass / Fail | Device / OS / Browser | Notes |
| --- | --- | --- | --- |
| Android APK & Widget | | | |
| iPhone Home Screen & Push | | | |
| Passkeys & Sessions | | | |
| Offline Sync & Recovery | | | |
| Sharing, Rewards, Partner | | | |
| Appearance & A11y | | | |
