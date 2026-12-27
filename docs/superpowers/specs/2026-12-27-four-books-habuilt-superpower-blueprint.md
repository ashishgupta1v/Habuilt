# Four-Book Habuilt Superpower Blueprint & Phased Spec

Date: 2026-12-27  
Status: Understanding locked — awaiting explicit go-ahead before Phase 1 implementation  
Source Books Analyzed End-to-End:
1. Jose Silva & Philip Miele, *The Silva Mind Control Method* (1977 / Pocket Books 1978) — 204 PDF pp., full text read
2. Dawson Church, *Mind to Matter* (Hay House 2018) — 403 PDF pp. (`pp. 1–332` read in full; References/Bio audited)
3. Chris McChesney, Sean Covey & Jim Huling, *The 4 Disciplines of Execution* (2nd ed., 2021) — 333 PDF pp., full text read
4. Mihaly Csikszentmihalyi, *Flow: The Psychology of Optimal Experience* (1990) — 314 PDF pp., Ch. 1–10 + key Notes read

Codebase Grounding: Audited against `PRODUCT.md`, all 9 specs in `docs/superpowers/specs/`, and live `main` (`c05b7bd`).

---

## 1. Understanding Lock

### Understanding Summary
- **Goal:** Extract every evidence-backed, high-leverage behavioral method, mental model, and execution mechanism from all four books and translate them into a cohesive, calm, privacy-first roadmap for **Habuilt**.
- **Voice & Science Boundary:** Grounded behavioral psychology and execution science **only** — zero psychic/ESP, quantum, DNA-reprogramming, manifestation, medical-cure, or fabricated biometric claims.
- **Today Stays Minimal:** **Today** remains the ruthlessly calm checklist; new powers live cleanly in **Account → Focus**, **Account → Insights**, **Habits**, **Review**, **Rewards**, and existing **Partner** controls.
- **No Second Score / Immutable Ledger:** Server owns check-in points; past check-in points never rewrite. Zero composite `0–4` XPS grades, Flow %, HRV, Alpha, vitality, or stress scores — show plain raw counts and optional user self-reports only.
- **Cleanup First, Additive Storage Later:** Phase 1 pays down verified `PRODUCT.md` debt (dead Gemini fetch, legacy `Warrior`/`isAshish`/`isJyoti`/`stiffness`/`3000 ml` cockpit code, split sound/mute prefs, neutral `binaural_40hz` label, confusing Partner anchor copy) and ships zero-migration wins. New PostgreSQL tables (`user_focus_goals`, `user_focus_readings`, optional `focus_sessions` sync) arrive only in Phase 2–3.
- **Strict Privacy Wall:** Partners continue to see **only `Kept` or `Not yet`** (zero habit names, focus titles, moods, notes, audio clips, or points). Bedside notes and own-voice study clips stay device-local in IndexedDB.
- **Deliverable Scope:** Durable Markdown blueprint with embedded Mermaid architecture, decision matrices, and anti-pattern PR review gates (standalone offline HTML Atlas vaults via `book-to-visual-skill` remain an optional follow-up if requested).

### Explicit Assumptions
1. Existing calm visual tokens (`#F7F8F2` ground, `#0C110D` ink, `#D9F27A` fill only, `Urbanist` display / `Inter` UI, sentence case, `>=44px` tap targets, `prefers-reduced-motion: reduce`) and startup budgets (homepage `<280,000 B`, `Today` `<440,000 B`) remain non-negotiable.
2. Recent locked specs (`weeklyExperiment.js`, `reviewAssistant.js`, `naturalHabitParser.js`, `habitStacking.js`, `routineSharing.js`, Phase 5D-1 Rewards, Phase 5D-2 Partner) are extended rather than duplicated.
3. `PRODUCT.md` still reflects an older pre-Phase-5D-2 line (`"No email, SMS, or push subscription"`), even though opt-in Web Push reminders and quiet-hours-aware partner pings already shipped. Phase 1 reconciles that documentation drift honestly while keeping email/SMS excluded and push strictly opt-in.
4. No third-party AI/LLM APIs are added to `reviewAssistant.js`, `naturalHabitParser.js`, or any new Focus/Review surface — every heuristic runs deterministically on-device.

### Decision Log

| # | Decision | Alternatives Rejected | Rationale |
| --- | --- | --- | --- |
| D1 | Evidence-backed & calm only (`PRODUCT.md` strict) | Opt-in metaphysical/visualization framing; relaxing `PRODUCT.md` | Preserves trust, avoids harmful medical/woo claims, matches brand voice |
| D2 | Keep **Today** ruthlessly minimal | Adding WIG scoreboard/Flow widgets/priming cards directly on Today | Protects core daily check-in speed, calm feel, and `<440 KB` startup budget |
| D3 | Optional `0–1` active **Main focus** (`From X to Y by When` or milestones) linked to `1–2` existing habits; raw counts only | Habits-only Review; 2–3 concurrent goals; composite `0–4` XPS grade | Honors 4DX 2nd ed. strict 1-goal rule without inventing a second score |
| D4 | Full **Account → Focus** upgrade (persisted timer + history, unified audio/mute, 60–90s Settling Pause, session goal, hidden clock, 2-tap Feel Check, local IndexedDB own-voice clip) | Minimal reload fix only; skipping voice recorder | Captures the highest-value convergence of Silva, Mind to Matter, Flow, and verified timer gaps with zero server storage cost for audio |
| D5 | Bundle Phase 1 legacy cleanup (`Warrior`/personal props, dead Gemini fetch, split audio prefs, `binaural_40hz` rename, `PRODUCT.md` sync) | Deferring cleanup indefinitely | Removes `PRODUCT.md` violations and real silent-mode bugs before building on top |
| D6 | Zero new DB tables in Phase 1; additive tables only in Phase 2+ | All client JSON forever; full schema including voice clips up front | Smallest safe slice first; audio stays private & zero-cost on device |
| D7 | Include lightweight Rewards (`Rest`/`Active` tag), Onboarding (optional `More options` + `weekStart`), and Partner (label fix + optional zero-text Sunday `weekly_check_in`) | Limiting scope to Focus/Habits/Review/Insights | Closes small high-impact loops across every surface without breaking locked specs |
| D8 | Embed Mermaid mental model, decision tables, and anti-pattern gates inside this spec | Standalone 4-book HTML Atlas vaults now; plain prose only | Gives immediate engineering/design clarity while leaving Atlas export available later |

---

## 2. Cross-Book Mental Model (Visual Architecture)

```mermaid
flowchart LR
  subgraph Foundations["Book Foundations (Evidence-Backed Core)"]
    SIL["Silva 1977: Progressive Entry, Cue Anchors, Micro-Windows, Reference Points"]
    MTM["Mind to Matter: State-First Reset, 20-min Stress Clearance, Cue Stacking, Producer Hygiene"]
    FDX["4DX 2nd ed.: 1 Focus Goal, Lead Habits, 5-Sec Pace Line, Weekly Cadence"]
    FLW["Flow 1990: Challenge-Skill Fit, Clear Goals, Quiet Clock, Active vs Rest, Life Theme"]
  end

  subgraph DecisionGates["Translation & Evidence Gates"]
    EVID["Tier-1 Behavioral Science Filter"]
    PROD["PRODUCT.md Calm & No-Second-Score Gate"]
    PRIV["Privacy Wall: Partner Kept / Not Yet Only"]
  end

  subgraph HabuiltSurfaces["Habuilt Surfaces (Zero Bloat on Today)"]
    TODAY["Today: Minimal List, Floor Start-Small, Focus Tag"]
    HABITS["Habits & Onboarding: One Window, Approach Cue, Natural Input"]
    FOCUS["Account -> Focus: Settling Pause, Quiet Clock, Feel Check, Local Voice"]
    REVIEW["Review: 3-Step Cadence, raise_slightly, Season Theme, Guided Prompts"]
    INSIGHTS["Account -> Insights: 5-Sec Pace Card, Raw Counts, Feel Patterns"]
    REWARDS["Rewards: Rest vs Active Tags, Immutable Points"]
    PARTNER["Partner: Clarity Fix, Optional Zero-Text Sunday Check-In"]
  end

  subgraph Guardrails["Hard Anti-Pattern Exclusions"]
    NO_WOO["No ESP, Alpha/Theta Cures, Quantum, Manifestation"]
    NO_FAKE["No HRV, Vitality, Flow %, or 0-4 XPS Scores"]
    NO_CORP["No Warrior/Executive Copy, OKR Trees, Leaderboards"]
    NO_LEAK["No Partner Names/Notes/Focus/Mood Exposure"]
  end

  SIL --> EVID
  MTM --> EVID
  FDX --> EVID
  FLW --> EVID
  EVID --> PROD
  PROD --> PRIV

  PRIV --> TODAY
  PRIV --> HABITS
  PRIV --> FOCUS
  PRIV --> REVIEW
  PRIV --> INSIGHTS
  PRIV --> REWARDS
  PRIV --> PARTNER

  NO_WOO -. blocks .-> EVID
  NO_FAKE -. blocks .-> INSIGHTS
  NO_CORP -. blocks .-> REVIEW
  NO_LEAK -. blocks .-> PARTNER
```

### Weekly Operating Loop (How Every Surface Reinforces One Calm Cycle)

```mermaid
flowchart TD
  SUN["Sunday Review (5-10 min): 1 Check last tweak -> 2 Glance at week + Focus pace -> 3 Pick 1-2 tweaks"]
  MON["Daily Today: Check in kept habits (or floor start-small) in calm morning/midday/evening bands"]
  BLK["When scattered or starting deep work: Account -> Focus (60-90s pause -> goal -> optional quiet clock)"]
  END["After Focus block: Optional 2-tap Feel Check (Challenge x Attention) -> back to checklist"]
  CAL["Over weeks: Account -> Insights shows raw counts, actual vs pace, and Feel-Check patterns"]
  GRAD["Mastered goal or 100% stale habit: Graduate to baseline or run raise_slightly tweak"]

  SUN --> MON
  MON --> BLK
  BLK --> END
  END --> MON
  MON --> CAL
  CAL --> SUN
  CAL --> GRAD
  GRAD --> SUN
```

---

## 3. Source-Fidelity Corrections & Scientific Boundary Audit

Reading the full source texts surfaced critical gaps and errors commonly misquoted in summaries — recorded here so Habuilt never builds on inaccurate claims:

### Source-Fidelity Corrections
- ***The Silva Mind Control Method* (1977):**
  - The famous **3-to-1 countdown**, **blue vs. white frame**, and step-by-step **Mirror of the Mind**, **Glass of Water**, **Sleep Control**, **Headache Control**, and **full 1–30 Memory Pegs** scripts are **not** printed as protocols in this 1977 edition (most are only named in Appendix I's 4-day course outline or absent). This book actually teaches a **progressive countdown** (`100→5` morning, `50→5` daytime), a **fixed `1→5` exit script**, **Three Fingers**, **Mental Screen**, **left-to-right 3-step problem solving**, **own-voice Speed Learning**, **weight-loss approach imagery**, **hour-by-hour smoking liberation**, and **Beta breaks**.
  - High-school, psychiatric (`n=189` uncontrolled), and alcohol (`n=15`) anecdotes suffer from self-selection, concurrent therapy, and no randomized controls. Trinity Univ. EEG studies (`n=10/group`) do **not** validate eye-angle Alpha switches, ESP, or healing.
- ***Mind to Matter* (2018):**
  - Exact step-by-step verbatim scripts for **EcoMeditation** (7 steps), **Clinical EFT**, and **HeartMath Quick Coherence** are **omitted** and deferred to external sites/books. **TPN** and **RAS** are never named in the text; **DMN** appears once (`p. 31`).
  - Contains material scientific/citation errors: nuclear physics errors (`U-238`, `Fr-223`, `Am-241` alpha vs. electrons, `pp. 212, 215`), a **reversed cancer-gene citation** (`RND1` / `Xiang et al., 2016`, `p. 187` vs. `p. 351`), animal/device-to-human leaps (`40 Hz` mouse LEDs `p. 172`), scalp EEG artifact magnitudes (`p. 120, 174`), un-replicated Bem precognition (`p. 235`), `n=4` dissertation (`Maharaj 2016`), blog/magazine citations, and **zero references for Chapter 7**.
- ***The 4 Disciplines of Execution* (2nd ed., 2021):**
  - Enforces **no more than ONE WIG per individual or frontline team** (not "1–2 max"; `pp. 38, 41, 46, 49`).
  - Contains no formal "solo self-WIG session" script (we adapt the 3-step cadence respectfully for solo + optional non-leaking partner).
  - Has an internal milestone spacing discrepancy (`2–6 weeks` in Ch. 9 `p. 163` vs. `>=6 weeks` in Ch. 13 `p. 235`) — Habuilt adopts `2–6 weeks` for personal milestones.
- ***Flow* (1990):**
  - **Ch. 3 Notes (`p. 252`)** revise the original 1975 Flow Channel: flow requires *balanced challenge and skill above the person's accustomed weekly mean*. Low challenge + low skill is **apathy**, not flow.
  - Explicitly notes **microflow deprivation** (`p. 252`) and warns against the **mechanistic fallacy** (`pp. 75–76`) — structuring an app like a game cannot force flow; only *subjective* fit counts.

### Evidence Tier Matrix

| Tier | Principles Safe / Unsafe for Habuilt | Book Grounding |
| --- | --- | --- |
| **Tier 1 — Adapt Directly** | Progressive low-friction entry; invariant start/exit cues; cue-conditioned anchors; approach goals vs. avoidance/ironic rebound; hour-by-hour micro-windows; mastery/reference points; spaced + read-aloud recall; short breaks; state-first calm down-regulation before effort; chronic rumination sustaining cortisol (~20 min clearance); morning/evening transitions; producer vs. consumer attention hygiene; active listening & prosocial micro-habits; environmental cue stacking; **1-goal focus**, predictive/influenceable lead habits, 5-sec pace-vs-actual visual, weekly 3-step cadence, anti-staleness commitment limit; **clear session goals**, challenge–skill balance, quiet clock, ESM subjective self-report, Rest vs. Active reward awareness, *vita contemplativa* reflection | Silva Ch. 3–6, 9, 20; MtM Ch. 1, 3, 5, 6; 4DX Ch. 1–5, 9–15; Flow Ch. 2–10 & p. 252 |
| **Tier 2 — Use Cautiously (Zero Overclaiming)** | EFT/tapping-inspired brief somatic grounding (stress distraction/exposure, not meridian magic); slow ~6 breaths/min paced breathing (no HRV % claim); positive reframing (avoid toxic forced affirmations); mood contagion in close pairs (keep binary & pressure-free); 0–10 subjective tension check (explicitly *not* a health score) | Silva Ch. 8; MtM Ch. 3, 5, 6 |
| **Tier 3 — Hard Exclude** | ESP, remote viewing, precognition, lotteries/stock picks, dream prophecy; psychic/absent healing, stopping meds, tumor/myopia/allergy/wound cures; water memory, Emoto crystals, Am-241 decay, quantum observer/entanglement manifestation, DNA reprogramming, Schumann/earthing, auras, "Higher Intelligence," fake Alpha/Theta/HRV/cortisol/telomere scores, corporate/war metaphors | Silva Ch. 7, 10–15, 17–20; MtM Ch. 1–7 (metaphysical claims); 4DX org-chart/rank layers |

### Verified Existing Codebase Inventory & Drift to Clean Up (from Audit of `c05b7bd`)

| Area | Already Built (Reuse — Do Not Duplicate) | Real Gaps / `PRODUCT.md` Drift |
| --- | --- | --- |
| **Focus & Audio** | `DeepWorkStation.vue`, `useDeepWorkTimer.js` (25/50m pills, 15–120m presets, custom, break mode, habit link, 3 procedural soundscapes, `visibilitychange` catch-up). `soundEffects.js` & `useAudioHapticFeedback.js`. | Reload loses running timer; `"Finish & Log"` logs **no history**; raw `AudioContext` + `navigator.vibrate` bypass mute/silent prefs; **2 separate sound pref stores** (`habuilt.sound_effects.*` vs `habuilt_sound_profile`); `playPartnerHighFive/Emote/Nudge` unused live; `'binaural_40hz'` label implies brainwave effect. |
| **Briefings / AI / Review** | `ledgerBriefing.js`, `reviewAssistant.js` (local deterministic, ignores private notes), `weeklyExperiment.js` (`shift_time`, `weekly_frequency`, `trim_or_floor`, `pause_week`, revert, max-10 history). | Dead `generateAIBriefing` (direct `gemini-1.5-flash` browser fetch) + unused `getGeminiApiKey`/`setGeminiApiKey`/`buildBriefingContext`/`LOCAL_BRIEFING_CACHE_PREFIX` in `geminiHabitCoach.js`. `VOICE_PERSONAS` uses `executive/spartan/zen`. `WarriorIntelligenceCockpit.vue` drops prior-month days in `weekCompletedCount`. |
| **Today** | `TodayPlan.vue`, `todaySummary.js` (kept/total, Light/Solid/Full tiers, spotlight `nextHabitId`, phase filters, 1-level `stackDepth`, inline `+step`/`Floor`/`Full`/`Upgrade`, weekly quota, collapsible `Kept today`). | `hint` shows only on single spotlight row; placeholder `'Added in your routine builder'` filtered manually; legacy `localStorage` fallback keys remain. |
| **Insights / Cockpit** | `PerformanceAnalytics.vue` (monthly heatmap, 4 KPIs, day detail, top-5 streaks, saved observations CSV). `WarriorIntelligenceCockpit.vue` inside collapsed `<details>`. | Legacy props (`isAshish`, `isJyoti`, `stiffnessMinutes`, hardcoded `3000 ml`, `04:45–08:30`, `"Floor/Steady"`, `performanceGrade.grade`). No multi-week/tier/time-of-day trends, no focus-session insights, streaks capped at 5. |
| **Partner** | `HouseholdDayCard.vue`, `partnerRefinements.js` (strict `Kept`/`Not yet`, 3 reactions + 1 nudge, zero free text, 7-day TTL, opt-in quiet-hours push). | `aria-label="Shared day anchors"` contradicts `"Your day type and selected anchors are private"`. No Sunday zero-text check-in preset. |
| **Rewards** | `RewardShop.vue` (calm defaults, starter chips, favorites, inline 2-step confirm, calm receipt, append-only ledger totals, quiet nav dot). | No `Rest` vs. `Active` tag or factual monthly split. |
| **Onboarding** | `FirstRunOnboarding.vue` (1-step single habit name + 3 chips). | Hardcodes `points: 1`, `anytime`, `daily`; doesn't expose existing `naturalHabitParser.js`, `STARTER_PACKS`, floor, or `weekStart`. |

---

## 4. Complete Surface-by-Surface Feature Specification

### 4.1 `Account → Focus` (`DeepWorkStation.vue` + `useDeepWorkTimer.js` + Unified Audio)
Combines **Silva Ch. 3, 6, 7, App. I** + **Mind to Matter Ch. 3, 5** + **Flow Ch. 3, 4, 7** + auditor fixes:

1. **Unified Audio & Mute Engine (Phase 1):**
   - Route `DeepWorkStation.vue` timer chime, `navigator.vibrate`, and optional partner signal sounds through **one** audio/haptic preferences controller (single `silent/haptic/rich` mode + global volume scaling oscillator gain).
   - Rename `'binaural_40hz'` UI label neutrally to **`Steady hum`** (or **`Low hum`**) — remove any implied gamma/40 Hz medical/focus-enhancement claim. Keep `brown_noise` (`Brown noise`) and `rain` (`Soft rain`).
   - Stop auto-starting `'binaural_40hz'` when toggled on from `'off'` — remember user's last choice or default to `Soft rain` / `Brown noise`.
2. **Active Timer Persistence & Session Log (Phase 2):**
   - Persist active timer state (`startedAt`, `targetMs`, `mode`, `habitId`, `goalText`, `hiddenClock`) in `localStorage` so reloads/app switches resume accurately.
   - Persist completed focus sessions (`id`, `date`, `timeOfDay`, `habitId?`, `goalText?`, `plannedMin`, `actualMin`, `completed`, `challengeTag?`, `attentionTag?`) — local-first in Phase 2, optional server table sync in Phase 3. Never mint competing points automatically; user chooses `"Back to Today"` or `"Mark habit kept"` (fires normal check-in endpoint/queue).
   - Include `"Break"` pacing note echoing Silva's Beta breaks (*"Stand, drink water, look away from screens"*).
3. **Optional 60–90s Settling Pause (Phase 2):**
   - Reachable via a quiet `"Settle first"` action inside Focus (never blocking Today's checkbox).
   - Counts `5→1` (~15 s), `10→1` (~30 s), or `25→1` (~60–90 s) at calm pace with a `#D9F27A` fill progress ring, one optional body-unclench cue (*"Relax jaw, shoulders, and hands"*), and user-editable **consistent start/exit lines** (Silva Ch. 3 fixed transition script).
   - Optional ephemeral **0–10 self-check** pre/post (*"How tense or scattered right now?"* → *"And now?"*) clearly labeled: *"Only for you — this isn't a health score."* Discarded or kept privately on-device, never averaged.
   - Zero points awarded for pauses; zero brainwave/Alpha wording.
4. **Clear Session Goal & Optional Quiet Clock (Phase 2):**
   - Single-line optional input above Start: **`One thing to finish in this block`** (Flow Ch. 3 clear goals). Shown subtly beneath the ring while running.
   - Collapsible pre-start cue: *"Set phone aside and close extra tabs before starting."*
   - Toggle in Options: **`Hide countdown while running`** (displays calm arc + `"In session"`, rings chime at end; visible clock remains default for users who pace themselves like surgeons).
5. **Post-Session 2-Tap Feel Check — Personal ESM (Phase 2):**
   - Appears gently beside `5m Break`, `15m Break`, and `Finish` (completely skippable):
     - *How did the task feel?* `Too light` · `Good stretch` · `Too heavy`
     - *How steady was your attention?* `Scattered` · `Steady` · `Absorbed`
   - One grounded sentence pointing straight to next action (e.g., `Too heavy` + `Scattered` → *"Try trimming the scope or using your small-start version next time."*). Zero composite Flow Score.
6. **Local-Only Bedside Note & Own-Voice Study Clip (Phase 2):**
   - **Evening / bedside note:** 1-field local scratchpad (*"Tomorrow's note"*) stored in IndexedDB/localStorage. Optional quiet single-line recall next morning inside Focus/Review — zero dream-interpretation or sleep score.
   - **Own-voice clip (optional, Silva Ch. 6 Speed Learning):** Record up to `90 s` via `MediaRecorder` into **IndexedDB** (`Blob`, timestamp, optional `"Replay in 3 days"` flag). Playback after settling pause. Explicit plain warning: *"Saved on this device only. Clearing browser data deletes clips, and they are not sent to the server or included in account backup."* Includes individual audio file download + delete button.

### 4.2 `Today` (`TodayPlan.vue` + `HabitCard.vue`) — Ruthlessly Minimal
Strictly honors Decision D2 (no new cards, charts, banners, or scores on Today):
- Reframe existing `floor` trigger copy gently to **`Just start with: [floorLabel]`** (Flow micro-flow entry; logs honest server-owned `floorPoints`).
- Add a quiet, small **`Focus`** text tag (no loud neon pill) **only** on the `1–2` habits linked to an active Main focus (Phase 3).
- Keep `hint` cue cleanly visible on the spotlight row (and optionally inside row expand/detail — showing `"Cue"` + optional `"Pause: Do I want this now?"` line without bloating collapsed rows).
- Post-tick confirmation stays one quiet factual line quoting stored points (`"Kept · +2 pts saved"`) with calm `300ms` settle — zero confetti or hype.
- Surface a single quiet muted reference-point line inside expanded/unstarted rows when helpful (e.g., `"Kept 4 times last week"` from real stored check-ins; Silva Ch. 4).

### 4.3 `Habits` & `Onboarding` (`HabitFormModal.vue` + `HabitEditorModal.vue` + `FirstRunOnboarding.vue`)
1. **Habit Form Refinements (`More options`, Phase 1):**
   - **Approach-goal cue chips** feeding existing `hint` (no schema change): `"After morning coffee"`, `"Keep shoes by the door"`, `"Open to the bookmark"`, plus helper prompt: *"Write one small thing that makes starting obvious — describe what you get, not what to avoid."* (Silva Ch. 9 + MtM Ch. 6).
   - **`One window` helper** (Silva Ch. 9 hour-by-hour ramp): quick toggle/text suggestion for replacing unwanted routines by liberating *one specific hour first* (e.g., `07:30–08:30`) + optional **realistic target date** note inside the edit sheet.
   - **Optional `"Pause line"` cue** (*"Do I really want this right now?"*) for breaking automatic loops cleanly inside the `hint` / expand sheet.
   - **Optional `"Why I chose this"` (1 line, `purposeNote`)** separate from how-to `hint` (Flow Ch. 10 self-authored goals; max `120` chars).
   - **`"Stuck?"` gentle friction prompt** (MtM Byron Katie inquiry adapted cleanly — zero therapy claim): inside `HabitEditorModal` / overflow menu for repeatedly missed habits: `Too big?` (shrink target/floor) · `Wrong time?` (edit time) · `Need rest?` (pause/skip).
   - **`"Create before scrolling"` secular starter pack** (reusing `STARTER_PACKS` in `RoutineShareModal.vue` / `Habits`): 6 calm `<5 min` habits (*6 slow breaths before news*, *Write 1 line before feeds*, *5 min fresh air*, *1 short thank-you note*, *Clear 1 surface before bed*, *10 min uninterrupted check-in*).
2. **Onboarding (`FirstRunOnboarding.vue`, Phase 1):**
   - Keep the ultra-clean 1-step default (`Start with one habit` + 3 chips + `Save and open Today`).
   - Add a **collapsed `<details>` `"More options"`** toggle surfacing: existing **`naturalHabitParser.js`** (*"Describe a habit"*), time/schedule quick chips, optional `floor` (`2-minute version`), and **Monday / Sunday `Week start`** picker.

### 4.4 `Review` (`SundayReview.vue` + `weeklyExperiment.js` + `reviewAssistant.js`)
Upgrades Habuilt's strongest existing loop into the full **4DX D4 + Silva 3-Step + Flow *Vita Contemplativa* + MtM** weekly ritual:

1. **Calm 3-Step Structure (Phase 1, zero new DB tables):**
   - **Step 1 — Check last week's tweak (`Account`):** If an active `weeklyExperiment` or custom weekly action exists, show 3 calm options: **`Kept`** · **`Partially kept`** · **`Busy week`** (4DX respect-first; zero shame). Add `"Try again"` or `"Shrink it"` on missed tweaks.
   - **Step 2 — Glance at your week (`Scoreboard`):** Existing `weekDays` + delta + `Keep doing` highlight + (Phase 3) compact 5-second **Main focus** pace-vs-actual card + calm high-lead/flat-lag prompt (*"Keeping the habit, goal not moving? Consider trying a different lever."* — 4DX Ch. 10).
   - **Step 3 — Pick 1–2 tweaks for next week (`Plan`):** Existing `Private review assistant` + `weeklyExperiment.js` builder + **`raise_slightly` preset** (increments quantitative `targetValue` by 1 step for 100%-kept stale habits — Flow `A1→A4` loop; fully reversible via Revert!). Plus optional `1–2` plain weekly obstacle-clearing actions (e.g., *"Set shoes by the door Sunday night"*).
   - **Anti-staleness guard (4DX p. 269):** If the exact same custom weekly action is entered **3 weeks in a row**, display a calm inline hint: *"Picked 3 weeks running — make it a regular habit or try a smaller tweak."*
2. **Optional Context & Reflection Prompts (Phase 1):**
   - **Current season theme line** (optional, `<=80` chars, e.g., *"Build steady mornings and finish my workbench."* — Flow Ch. 10) shown quietly at top of Review, plus `"Do these habits still fit your current focus?"`.
   - **3 secular collapsible prompts** inside Private Notes:
     1. *Which habit felt easiest or made you glad afterward this week?* (Flow intrinsic enjoyment + MtM emotional reward encoding)
     2. *What kept getting in the way — and what one project tweak would help?* (Silva *"problems into projects"*)
     3. *One small bright moment worth noticing* (MtM `"S"` review habit) + optional *One unstructured block worth planning* (Flow Ch. 8 solitude).
   - All notes remain 100% private on Review (never read by `reviewAssistant.js`, never shared with partners).

### 4.5 `Account → Insights` (`PerformanceAnalytics.vue` + Legacy Cockpit Cleanup)
1. **Phase 1 Cleanup (retiring `PRODUCT.md` drift):**
   - Remove dead `generateAIBriefing` direct-Gemini browser fetch, unused `getGeminiApiKey`/`setGeminiApiKey`/`buildBriefingContext`, and `LOCAL_BRIEFING_CACHE_PREFIX` from `geminiHabitCoach.js`.
   - Rename `VOICE_PERSONAS` keys away from `executive/spartan/zen` to calm names (`calm/clear/brief`).
   - Refactor/rename `WarriorIntelligenceCockpit.vue` internals: strip unused legacy props (`isAshish`, `isJyoti`, `stiffnessMinutes`, hardcoded `3000 ml`, `04:45–08:30`, `"Floor/Steady"`, `performanceGrade.grade`); fix `weekCompletedCount` cross-month bug by reusing `sundayReview.js`. Rename outward copy away from `"biomarker"` / `"Warrior"` to **`Saved observations`** / **`Tools & audio`**.
   - Keep `ledgerBriefing.js` + `speechController` (client Web Speech API) cleanly accessible for optional spoken weekly/daily summary.
2. **Phase 3 — 5-Second Focus Pace Card (`4DX D3`) & Raw Consistency Strip (`XPS` adapted):**
   - Max 4 elements, readable in `<5 seconds` (hidden if no active Main focus):
     1. Focus statement (`From X to Y by When` or active milestone)
     2. Minimal inline SVG trend line: solid `#0C110D` actual vs. dashed expected pace (`On pace` / `Ahead` in `#D9F27A` fill; behind in neutral outline — **zero** harsh red panic!) + single-tap `"Update current number"` with `"Updated N days ago"` timestamp.
     3. Linked habit #1 weekly adherence (`5 / 6 kept`).
     4. Linked habit #2 weekly adherence (if linked).
   - **Plain 4-row Consistency Strip (NO `0–4` composite score!):**
     - `Weekly reviews`: e.g. `3 / 4 Sundays`
     - `Weekly tweaks kept`: e.g. `3 / 4 kept`
     - `Focus habit consistency`: e.g. `18 / 24 scheduled`
     - `Focus progress`: `On pace` / `2 behind pace` / `No focus set`
     - Each row links back to Review, Focus, or Habits (`PRODUCT.md`: *"Summaries point back to the checklist"*).
3. **Phase 4 — Focus Feel-Check Summary & All-Habits Streaks:**
   - Once `>=5` optional Feel Checks are logged, render factual counts by time-of-day (*"6 of 9 morning blocks felt like a good stretch. 3 evening blocks felt too heavy."*) with disclaimer *"From your own session check-ins. No estimated health or energy scores."*
   - Add `"Show all"` toggle on `Habit streaks` (currently capped at 5).

### 4.6 `Rewards` (`RewardShop.vue`)
- Optional 2-choice tag on reward create/edit: **`Rest`** (recharging comfort: nap, movie, tea) vs. **`Active`** (engaging/growth: book, hobby supplies, walk/hike, new recipe) — honoring Flow Ch. 3 pleasure vs. enjoyment with zero moralizing and **zero** point discounts or ledger changes.
- Add calm low-cost active starter chips alongside existing `STARTER_REWARD_CHIPS` (e.g., *"30 min uninterrupted reading"*, *"Cook a new recipe"*, *"Solo walk, no podcasts"*).
- When tagged rewards are redeemed this month, show one quiet factual line in history summary: **`This month: 3 rest · 2 active claimed.`**

### 4.7 `Partner` (`HouseholdDayCard.vue` + `partnerRefinements.js`)
- **Phase 1:** Fix misleading `aria-label="Shared day anchors"` to match the actual privacy copy (`"Your private day rhythm"`), clarifying unambiguously what is private vs. shared.
- **Phase 4 (optional):** Add one zero-free-text preset signal code **`weekly_check_in`** (`"Checked in for the week"`) gated behind existing `partner_nudges_enabled` + quiet hours, and an optional **`Shared hour`** rhythm label — zero habit names, focus titles, moods, notes, points, or history ever leave the account.

---

## 5. Decision Comparison Matrices

| Design Choice | Option A (Chosen) | Option B (Rejected) | Choose A When | Cost / Risk | Source |
| --- | --- | --- | --- | --- | --- |
| **Active Main Focus cap** | Hard cap `0` or `1` active goal | `2–3` concurrent goals | People want breakthroughs that survive busy weeks | Users must defer secondary goals ("circling planes") | 4DX 2nd ed. Ch. 2 (`pp. 38–49`) |
| **Lead measures** | Link `1–2` existing Habuilt habits | Separate duplicate metric tracker | Single checklist source of truth matters | Requires habit to already exist or be created | 4DX Ch. 3 (`pp. 62–69`) |
| **Execution consistency display** | 4 independent raw ratios | Composite `0.0–4.0` XPS score | Honesty and `PRODUCT.md` "no second score" rule apply | Less headline "gamification" (intentional) | 4DX Ch. 10 (`p. 169`) + `PRODUCT.md` |
| **Flow calibration** | Optional 2-tap subjective ESM tags | Automated "Flow %" from timer/heart | Avoiding fake biometrics & mechanistic fallacy | Only populates when user taps (graceful empty state) | Flow Ch. 3–4, Notes (`p. 252`) |
| **Own-voice audio clips** | Device-local IndexedDB only (`<=90s`) | Server upload + S3/disk storage | Zero server cost, max privacy, offline playback | Lost if browser data cleared (mitigated by clear warning + file download) | Silva Ch. 6 (`pp. 47–48`) |
| **Focus clock visibility** | Visible default + optional `"Hide countdown"` | Always hidden or always visible | Respects both time-paced and clock-sensitive tasks | Small toggle state in Focus options | Flow Ch. 3 (`p. 66`) |
| **Phase 1 persistence** | Existing settings/review JSON + `localStorage` | Immediate new DB migrations | Fast, low-risk, zero downtime, easy rollback | Multi-device sync for Focus history waits until Phase 3 | Project delivery hygiene |

---

## 6. Minimal Additive Data Model (Phase 2+)

> **Hard invariant:** `habit_check_ins.points` and `reward_ledger` are **never** mutated retroactively by any feature below.

- **Phase 1 (zero new tables):**
  - Store `currentSeason`, `weeklyCommitments` (`max 2`, `{ id, text, status, repeatCount }`), `reviewedOn`, and `raise_slightly` experiment snapshots inside existing `user_settings.weekly_reviews` JSON (exported automatically in `dataPortability.js`).
  - Store optional `purposeNote` (`<=120` chars) and `targetDate` on habit definitions in `custom_habits` JSON.
  - Store optional `kind: 'rest' | 'active' | null` on PostgreSQL `user_reward_items` (nullable column migration + `ProductTables::ensure()` + preserve-on-omit in `AccountProductController::saveRewards()`).
  - Unify audio/haptic preferences cleanly with backward-compatible read migration.
- **Phase 2 (client/IndexedDB only for audio & bedside notes; local-first Focus sessions):**
  - `localStorage` / IndexedDB keys: `habuilt_focus_timer_state`, `habuilt_focus_sessions`, `habuilt_focus_bedside_note`, `habuilt_focus_voice_clips` (IndexedDB `Blob` store, `<=90s` per clip).
  - Never include IndexedDB blobs in Partner payloads or silent auto-uploads.
- **Phase 3 (minimal additive PostgreSQL migrations):**
  - **`user_focus_goals`** (partial unique index: max 1 `status = 'active'` row per `user_id`): `id`, `user_id`, `status` (`active|achieved|paused|archived`), `kind` (`numeric|milestone`), `title` (`<=120`), `from_value`, `to_value`, `current_value`, `unit` (`<=32`), `started_on`, `target_date`, `linked_habit_ids` (JSON, max 2 validated user habit IDs), `milestones_json` (JSON, max 6 items, `2–6 wk` spacing), `completed_on`, timestamps.
  - **`user_focus_readings`** (append-only trend points): `id`, `focus_goal_id`, `user_id`, `recorded_on`, `value`, `created_at`.
  - **`focus_sessions`** (optional account sync for timer history & Feel Check — zero audio blobs): `id`, `user_id`, `started_at`, `ended_at`, `planned_min`, `actual_min`, `completed`, `habit_id?`, `goal_text?` (`<=120`), `challenge_tag?` (`light|stretch|heavy`), `attention_tag?` (`scattered|steady|absorbed`), timestamps.
  - **Portability & Privacy:** Serialize all 3 tables in `dataPortability.js` account export; **strictly exclude** all 3 (plus `purposeNote`, `currentSeason`, `weeklyCommitments`, `focus_sessions`) from every Partner API endpoint and `REDACTED_HIDDEN_FIELDS`.

---

## 7. Phased Roadmap

| Phase | Scope | New DB Tables? | Startup Budget Risk | Exit Criteria |
| --- | --- | --- | --- | --- |
| **Phase 1: Cleanup & Calm Core** | Retire dead Gemini fetch & `Warrior`/personal legacy props; unify sound/mute prefs; neutral `Steady hum` rename; sync `PRODUCT.md` push wording; fix `HouseholdDayCard` anchor aria-label; add `raise_slightly` preset, 3-step Sunday Review, 3-week repeat hint, `Current season` line, secular journaling prompts; `user_reward_items.kind` nullable column + `Rest`/`Active` tags; habit cue/`One window`/`"Stuck?"`/`purposeNote` + `"Just start with"` copy; Onboarding `More options` (`naturalHabitParser` + `weekStart`) | **1 tiny column** (`user_reward_items.kind`) | **Low** (net-negative JS after deleting dead Gemini/legacy code!) | All unit + PHPUnit + Playwright `390/800/1440px` pass; `Today` `<440 KB`; zero `#fff`/`transition: all` drift |
| **Phase 2: `Account → Focus` Upgrade** | Persist running timer across reload; session log; 60–90s **Settling Pause** + fixed exit wording + optional ephemeral `0–10` self-check; session goal input + pre-start cue; optional **Hide countdown**; skippable **2-tap Feel Check**; IndexedDB bedside note + `<=90s` **own-voice clip** with device-only warning & file download; `"Create before scrolling"` starter pack | **None** (localStorage + IndexedDB) | **Very low** (`DeepWorkStation` is already `defineAsyncComponent` lazy-loaded!) | Reload restores timer cleanly; mute silences chimes + vibration; audio clip records/plays/downloads offline; Feel Check never changes points |
| **Phase 3: Single Main Focus (`4DX D1–D3`)** | Additive migrations (`user_focus_goals`, `user_focus_readings`, optional `focus_sessions` sync); `0–1` active Focus builder (`numeric` + `milestone`, max 2 linked habits); 5-sec inline SVG actual-vs-pace card in Insights & Review Step 2; quiet `Focus` tag on Today's 1–2 linked habits; plain 4-row raw consistency strip; graduation prompt; account export + partner redaction tests | **Yes (3 additive tables)** | **Low** (SVG card lives in lazy Insights + Review; Today adds only 1 small label) | Partial unique index enforces max 1 active goal; server rejects unknown linked habit IDs; partner endpoint leaks zero Focus/Review/Session fields |
| **Phase 4: Pattern Polish & Optional Extras** | Insights Feel-Check breakdown (`>=5` logged sessions); `"Show all"` streaks toggle; optional zero-text `weekly_check_in` partner signal + `Shared hour` anchor; optional standalone `book-to-visual-skill` offline HTML Atlas vaults if desired | **None** (uses existing `partner_signals`) | **Negligible** | Zero composite scores; partner payload tests verify zero free text; `real-device-checklist.md` updated |

---

## 8. Mandatory Anti-Pattern & PR Review Gate

Every PR implementing Phases 1–4 must pass all 12 checks before merge:

| # | Anti-Pattern / Smell | Why It Fails / Source | Required Fix / Guardrail |
| --- | --- | --- | --- |
| 1 | Adding ESP, Alpha/Theta brainwaves, Schumann, DNA, water memory, quantum, or cure wording | Unverified/harmful pseudoscience (Silva Ch. 7, 10–15; MtM Ch. 1–7) | Ground copy in plain behavioral terms only; cite Tier-1 mechanisms |
| 2 | Adding any composite `Flow %`, `0–4 XPS`, `Vitality`, `HRV`, `Cortisol`, or `Stress` score | Violates `PRODUCT.md` ("no second score") & Flow mechanistic fallacy | Show raw counts, dates, actual-vs-pace, or optional self-reported tags only |
| 3 | Cluttering **Today** with trend charts, Focus panels, reward banners, or mood nags | Violates `D2`, `PRODUCT.md` ("Today's list is the product"), `<440 KB` budget | Put deep tools in `Account → Focus`, `Insights`, `Review`, `Habits` |
| 4 | Allowing `>1` active Main focus or `>2` linked lead habits | Breaks 4DX 2nd ed. strict focus rule (`pp. 38–49`) | Enforce partial unique index (`active` cap = 1) and soft/hard `max 2` habit links |
| 5 | Repeating the same weekly custom action `>=3` weeks without a prompt | Stale routine erodes D4 momentum (4DX `p. 269`) | Show gentle *"make it a habit or try a smaller tweak"* hint at week 3 |
| 6 | Treating missed tweaks/habits with red alarm banners, guilt, or streak punishment | Triggers double-bind shame & abandonment (MtM `p. 191`; 4DX `pp. 270–272`) | Respect-first 3-option toggle (`Kept` / `Partially kept` / `Busy week`) |
| 7 | Exposing habit names, focus titles, moods, notes, Feel Checks, or voice clips to partners | Violates strict `PRODUCT.md` privacy wall & Silva Ch. 14 privacy principle | Assert redacted payloads in PHPUnit (`Kept`/`Not yet` + zero-text presets only) |
| 8 | Silently uploading own-voice audio clips or calling external LLM APIs | Breaks offline/privacy promise & adds unbounded server cost | Keep audio strictly in IndexedDB with download/delete + clear device-only notice |
| 9 | Minting points for Focus timers/pauses or retroactively mutating `habit_check_ins.points` | Breaks immutable ledger invariant (`PRODUCT.md`) & fuels extrinsic treadmill (Flow Ch. 1) | Only explicit habit check-in endpoint writes stored points |
| 10 | Bypassing unified mute/silent preferences with raw `AudioContext` or `navigator.vibrate` | Real bug found by auditor in `DeepWorkStation.vue` | Route all chimes/haptics through one unified audio/haptic composable |
| 11 | Reintroducing `Warrior`, `Executive`, `Vitality`, `Peridot`, `isAshish`, `isJyoti`, or `#fff`/`transition: all` | Violates `PRODUCT.md` brand tokens & Calm Ivory guardrails | Enforce via JS unit tests matching existing `calmTokens` / `reviewAssistant` checks |
| 12 | Shipping `.sr-only` or interactive controls without geometry/a11y checks | Caused live `rewards-ready-hint` nav overlap fixed in `c05b7bd` | Verify `>=44px` tap targets, focus trap/return, `390/800/1440px` zero overflow, `.sr-only <= 2×2px` |

---

## 9. Verification Strategy (Across All Phases)
- **JS Unit Tests (`node --test tests/js/*.test.js tests/js/*.test.mjs`):** Pure helper coverage for `weeklyExperiment.js` (`raise_slightly`), unified audio/mute state, Focus timer reload math + Feel-Check tag copy, 4DX pace-line math (numeric + milestone + overdue), `Rest`/`Active` reward counts, calm token & jargon-ban static checks.
- **PHPUnit (`tests/Feature/`):** Phase 3 partial unique index (max 1 active `user_focus_goals`), rejection of unknown/foreign `linked_habit_ids`, immutable `habit_check_ins.points`, export JSON completeness, and strict Partner API redaction (`REDACTED_HIDDEN_FIELDS` + zero free text).
- **Playwright E2E (`tests/browser/today.py` at `390px`, `800px`, `1440px`):** Phase 1 3-step Review + `raise_slightly` + Onboarding `More options` + Rewards `Rest`/`Active` + Partner aria-label; Phase 2 reload-resumed timer + silent mode + Settling Pause + quiet clock + 2-tap Feel Check; Phase 3 Main focus creation + 5-sec pace card + graduation + zero overflow; startup budgets verified (`public <280,000 B`, `Today <440,000 B`).
- **Real-Device QA:** Extend `docs/qa/real-device-checklist.md` after each phase (especially `MediaRecorder` playback & download on Android WebView and iOS Safari Home Screen app).

---

## 10. Pass-2 Deep-Layer Ocean Discoveries (Buried Jewels Mapped Across All 5 Use-Case Oceans)

After locking Decisions D1–D8, a second targeted mining pass across all four source texts extracted subtle, overlooked mechanisms that separate a standard checklist from a genuine **calm life operating system** — while keeping every claim strictly Tier-1/Tier-2 and `Today` minimal.

### Additional Locked Decisions (Pass 2)

| # | Decision | Alternatives Rejected | Rationale |
| --- | --- | --- | --- |
| D9 | **Quiet week / Bare minimum mode:** manual opt-in in Review & Settings picking `1–3` core habits (or floor versions) and auto-pausing the rest for `7` days via `skippedDates` with 1-tap restore | Read-only filter only; prose prompt only | Zero shame, zero new DB tables, directly protects momentum during illness/travel/grief |
| D10 | **Relationships & solitude stay private starter packs + hints:** ship active-listening, solo-craft, and *Create before scrolling* as editable packs/cues; Partner API stays 100% zero-free-text (`Kept`/`Not yet` + optional `weekly_check_in` preset) | Separate shared household timer; partner notes | Maximizes practical value while keeping Habuilt's strictest privacy guarantee unbroken |
| D11 | **Git-light visual atlas:** `docs/research/four-books-atlas/` (`mental-model.mmd`, `visuals.json`, `knowledge-map.canvas`, `deep-usecases.json`) — zero bloated HTML committed to git | Committing standalone compiled `index.html` | Reviewable, diff-friendly, Obsidian-ready, compatible with `book-to-visual-skill` |

### Ocean 1 — Deep Work, Focus & Turning Mundane Chores Into Flow

| Buried Jewel (Source & Page) | Mechanism | Original Habuilt Superpower |
| --- | --- | --- |
| **5-step sensory/movement mastery** (*Flow* Ch. 5, `pp. 97–115`) | Turning ordinary tasks (walking, cooking, music listening) into craft by adding finer distinctions & subgoals | **"Craft ladder" cue templates** in `HabitFormModal` (`Add a detail` chips when editing a mastered habit — e.g., walk -> notice 3 sounds -> slower breath -> route variant) |
| **Caillois's 4 play modes** (*Flow* Ch. 4, `p. 81`) | Healthy variety balances *agon* (stretch), *alea* (novelty), *ilinx* (movement/shift), *mimicry* (curiosity/role) instead of endless "beat yesterday" | **Optional "Try something different" weekly twist** chip inside `SundayReview` Step 3 (`Keep` / `Lighten` / `Playful twist`, zero point bonus) |
| **Cook Ting's *Yu* & Joe Kramer's sprinklers** (*Flow* Ch. 7, `pp. 147–157`) | Slowing down at tricky junctions; personalizing mundane work; surgeons' **"automatic pilot" morning ritual** | **Pre-block ritual line** in `DeepWorkStation` (1 invariant line before Start, e.g., *"Water, desk clear, phone away"*) + **qualitative "done well" standard** (`4DX` Ch. 13, `pp. 232–233`) alongside quantitative target |
| **Quantitative + qualitative standard** (*4DX* Ch. 13, `pp. 232–233`) | Tracking *how often* alone breeds checkbox-gaming; pairing with a brief *how well* note protects quality | Optional collapsible **`"What counts as done well?"`** helper inside `HabitFormModal` reusing `hint` / `floorLabel` (zero extra score) |
| **Microflow deprivation** (*Flow* Notes, `p. 252`) | Tiny patterned waits/breaks prevent irritability during dull gaps | **Short transition break cards** inside `DeepWorkStation` (`5m`/`15m` break: stretch, water, window gaze — echoing Silva App. I *Beta breaks*, `p. 180`) |

### Ocean 2 — Hard Weeks, Relapse, Illness, Travel & Crisis Coping

| Buried Jewel (Source & Page) | Mechanism | Original Habuilt Superpower |
| --- | --- | --- |
| **Initial gain → plateau → habituation curve** (*4DX* Ch. 11, `p. 202`) | Early excitement inevitably dips around weeks 2–4 before habits lock in | **Calm plateau note** in `SundayReview` Step 2 when a habit or Focus is in weeks 2–4 (*"Weeks 2–4 often feel flatter — keeping the rhythm matters more than the score."*) |
| **Ramp-up target line** (*4DX* Ch. 14, `pp. 250–251`) | Punishing 90% compliance from Day 1 triggers immediate defeat; diagonal ramp-up builds durability | **3-week diagonal ramp option** on `Main focus` SVG pace line (`Week 1: gentler -> Week 4+: steady target`) |
| **3-step transformational coping & narrowing choices** (*Flow* Ch. 9, `pp. 206–216`; Lindbergh vs. rip-cord fixation) | Crisis overwhelms attention; narrowing competing tasks restores control (*dissipative order*) | **`Quiet week / Bare minimum` mode** (D9): pick `1–3` core habits (or floor versions) -> auto-pause the rest for `7` days via `skippedDates` -> 1-tap early restore; zero missed-streak guilt |
| **Double-bind inner-critic trap** (*MtM* Ch. 5, `pp. 191–192`) | Guilt when resting + guilt when working keeps cortisol elevated continuously | **"Guilt-free pause" wording** in `HabitFormModal` pause & `Quiet week`: explicitly confirms *"Rest days protect long-term consistency"* |
| **Synaptic pruning & ~3-week decay** (*MtM* Ch. 1, `p. 28`; *Silva* Ch. 20, `p. 163`) | Returning after weeks away feels heavy because cues cooled — not personal failure | **Graceful re-entry banner** (in `Review` / `Habits`, never punitive on `Today`): when a habit has 14+ quiet days, offer **`Restart small (2-min version)`** / **`Move time`** / **`Archive cleanly`** |
| **Objective vs. subjective danger split** (*Flow* Ch. 3, `pp. 69–70` PDF / `pp. 60–61` print) | Energy wasted worrying about uncontrollable events vs. trainable skills | **2-line `"What I control"` note** in `SundayReview` `"What got in the way?"` prompt (*"Separate outside disruption from one small thing you can adjust."*) |
| **No-early-feedback persistence & neutral feedback** (*Silva* Ch. 13, `pp. 83–91` PDF) | Early misses don't mean failure (Needham's 6-month persistence); neutral *"no info yet"* beats *"wrong"* | **Neutral copy audit** across `Review` & `Insights`: replace `"Failed"` / `"Behind"` alarm tones with **`"Still settling"` / `"No data yet"`** |

### Ocean 3 — Long-Term Life Direction, System Design & Anti-Drift

| Buried Jewel (Source & Page) | Mechanism | Original Habuilt Superpower |
| --- | --- | --- |
| **4 post-learning drift paths** (*Silva* Ch. 20, `p. 140` PDF / `p. 163`) | Users fall into *collector* (always adding new habits), *drifter* (fading out), *specialist* (1 habit only), or *system keeper* | **Local deterministic "List health" hint** inside `Habits` / `SundayReview` (`reviewAssistant.js` extension): notices if `>4` habits added in 14 days with low kept rate (*"Consider trimming back before adding more"*) — zero labels or scores |
| **The Black and the Gray** (*4DX* Ch. 5, `pp. 102–104`) | Removing a protected focus block doesn't create free time — urgent noise (Parkinson's Law) swallows it | **Protected focus slot reminder** inside `Main focus` setup: *"Put one short block on your calendar for this habit — unscheduled slots get swallowed."* (Uses existing `CalendarSyncModal` `.ics` export!) |
| **2×2 Prioritization & Transform vs. Perform** (*4DX* Ch. 6, `pp. 118–123`) | Picking the *wrong* single goal wastes a quarter | **3-question Main Focus picker** (collapsed helper in Focus setup): *Biggest impact?* · *Most at risk if left alone?* · *New capability or improving something existing?* |
| **Working *on* the system vs. *in* the system** (*4DX* Ch. 10, `pp. 173–175`) | Daily check-ins work *in* the list; weekly system tweaks (moving a cue, shrinking friction, clearing an obstacle) work *on* the list | **Two-bucket Weekly Tweak tags** in `SundayReview` Step 3: `Habit tweak` vs. `Remove friction` (1-click prep action like *"Pack gym bag night before"*) |
| **5 Optimizing Questions for stalled leads** (*4DX* Ch. 10, `pp. 177–178`) | When linked habits hit `>=80%` yet the Main focus doesn't move for `3+` weeks, check the lever — don't push harder | **Stalled-focus diagnostic disclosure** in `SundayReview` Step 2: 5 short yes/no reflection prompts (*Right habit? · Enough volume? · Honest tracking? · Quality slip? · Mostly in my control?*) |
| **Project Focus "Definition of Finished" & active-only milestones** (*4DX* Ch. 9, `pp. 158–165`) | Vague `"% complete"` encourages scope creep | **Milestone view** inside `Main focus`: hides completed milestones in a collapsed list; keeps only the **next active + any overdue milestone** visible |
| **Discovered vs. accepted themes + Jesuit *test of conscience*** (*Flow* Ch. 10, `pp. 226–240` PDF) | Borrowed goals crumble; periodic reflection checks alignment between daily actions and chosen life direction | **Monthly alignment question** in `SundayReview` (first week of month only): *"Does this list still reflect what you chose — or just what you felt you should do?"* |
| **Addictive / compulsive flow guard** (*Flow* Ch. 3, `p. 79` PDF / `p. 69`) | Even deeply engaging loops can crowd out sleep, health, or loved ones | **Gentle balance check** inside `SundayReview` monthly prompt: *"Is any habit taking energy from sleep, rest, or people you care about?"* |
| **Authentic recognition > generic prizes** (*4DX* Ch. 10, `p. 183`, Gallup 82%) | Specific, grounded self-acknowledgment beats inflated points | **Specific Sunday recognition line** derived strictly from stored rows (e.g., *"You kept Morning walk 6 of 6 days across two busy weeks."*) |

### Ocean 4 — Learning, Memory, Solitude & Unstructured Weekends

| Buried Jewel (Source & Page) | Mechanism | Original Habuilt Superpower |
| --- | --- | --- |
| **3-day eyes-open calm transfer** (*MtM* Ch. 4, `pp. 181–182`) | Quiet-room calm fails in noisy real life unless practiced deliberately with eyes open | **3-step `"Practice in real life"` guide** inside `Account → Focus → Settling Pause`: *Step 1 Eyes closed (quiet)* -> *Step 2 Eyes open (desk)* -> *Step 3 Out in the day (cue anchor)* — pure static checklist |
| **Spaced own-voice playback & production effect** (*Silva* Ch. 6, `pp. 47–48`) | Reading aloud + calm listening + 3-day revisit boosts retention | **`Replay in 3 days` local reminder tag** on IndexedDB voice clips in `Account → Focus` (pure local badge when opening Focus; zero push spam) |
| **Sound / sensory hygiene fast** (*MtM* Ch. 2, `pp. 96–97`) | Optional 1-week calm-input experiment lowers ambient overstimulation | **`Quiet inputs` starter pack** (`Habits` / `RoutineShareModal`): *1-week calm audio*, *No news first 30 min*, *5 min outside* |
| **Sunday-morning solitude slump** (*Flow* Ch. 8, `pp. 177–182` PDF) | Unstructured solo mornings produce the lowest weekly mood — small chosen craft turns them rewarding | **Weekend open-block prompt** in `SundayReview` (optional 1-line plan: *"One unstructured weekend hour worth giving to a walk, book, or project"*) |
| **Portable inner-order habits (*Mnemosyne* / *Clio* / *amateur*)** (*Flow* Ch. 6, `pp. 120–143`) | Screen-free mental habits (memory recall, short writing, curiosity observation, family story) work anywhere | **`Screen-free minds` starter pack** (4 tiny gear-free habits: *Recall 3 details from yesterday*, *Write 1 paragraph*, *Notice 1 pattern outside*, *Ask 1 family story*) |
| **15-min morning safety net & progressive entry** (*Silva* Ch. 3, `p. 23` PDF) | Gentle morning pacing + never stacking all new techniques at once | **Sequential mastery guidance** in `Help` + `FirstRunOnboarding` (`"Master 1 habit for a week before adding more"`) |
| **Temporal rewind for misplaced items / recall** (*Silva* Ch. 4, `pp. 35–36`) | Stopping forceful effort + calmly retracing last context unlocks stuck recall | **Brief `"Unstuck recall"` tip card** inside `Help` / `Focus` (zero mysticism — pure calm context reinstatement) |

### Ocean 5 — Relationships & Household Rhythm Without Surveillance

| Buried Jewel (Source & Page) | Mechanism | Original Habuilt Superpower |
| --- | --- | --- |
| **10-min active listening + paraphrase-back** (*MtM* Ch. 3, `p. 147`) | Daily start/end-of-day conversation focused on *their* day + summarizing back builds calm rapport | **Private habit preset** inside `Relationship & household` starter pack (`10 min uninterrupted check-in` with `hint`: *"Ask about their day and summarize back before sharing yours."*) |
| **Expressive vs. instrumental time + differentiation/integration** (*Flow* Ch. 8, `pp. 180–197` PDF) | Healthy households blend solo autonomy with warm unscripted connection (not just logistics) | **Optional monthly reflection line** in `SundayReview`: *"One moment this week just to enjoy someone — not fix logistics."* |
| **Kindness / appreciation micro-habits & beacon of invitation** (*MtM* Ch. 4, `p. 190`; Ch. 6, `p. 325`) | Small genuine thanks strengthen social support without trying to control others | Included in `Relationship & household` starter pack (*1 honest thank-you note*, *Longer unhurried hello/hug*) — zero tracking pressure or partner visibility |
| **Zero-free-text Sunday check-in signal** (*4DX* D4 + `PRODUCT.md` wall) | Shared weekly rhythm encourages consistency without exposing habit content | Optional `partner_signals` preset `weekly_check_in` (`"Checked in for the week"`) gated on `partner_nudges_enabled` + quiet hours (zero free text, zero habit/focus/note leakage) |
| **Honest private anchor labeling** (Code audit `HouseholdDayCard.vue:252`) | Misleading `"Shared day anchors"` contradicts `"private"` helper text | Rename aria-label to **`"Your private day rhythm"`** (Phase 1) |

### Visual Atlas Reference
A git-light, `book-to-visual-skill`-compatible knowledge atlas lives alongside this blueprint in `docs/research/four-books-atlas/`:
- `mental-model.mmd` — full cross-book architecture diagram
- `visuals.json` — 5 archetype visual specs (`cycle`, `quadrant`, `curve`, `stack`, `worksheet`)
- `knowledge-map.canvas` — Obsidian JSON Canvas Spec 1.0 board (4 color-coded columns + edges)
- `deep-usecases.json` — structured catalog of all Pass-1 + Pass-2 features mapped by book, ocean, tier, and release phase

