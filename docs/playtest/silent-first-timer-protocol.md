# TrioEvo — 10-Person Silent First-Timer Playtest Protocol (`[TP-20]`)

> **Sakurai Grounding:** Ep. `#246` (*Elementary School Playtesters* — invite fresh players, say nothing, and watch firsthand where they smile, freeze, or lose interest), Ep. `#226` (*Echo Chambers* — break out of self-reinforcing assumptions), Ep. `#021` (*Can You Explain That to the Customer?*), Ep. `#216` (*Average Equals Mediocre*), and Ep. `#218` (*Balance Monitoring Never Ends*).

---

## 1. Mandatory Balance-Script Freeze Policy

Before adding any new balance-tuning script, bot-calibration math, or global `balanceEras.json` reset:

1. **Complete all 10 uncoached live human playtests** using this protocol and log every session in [observation-sheet.md](./observation-sheet.md).
2. **Accumulate `≥200` real multi-player fights** spanning 2-trait through 5-trait boards (an earlier calibration rested on just 73 raw / 64 kept / 17 timed fights with zero 4T–5T fights, while 10 Balance Eras cycled across 6 days).
3. **Triage the top 5 observed human friction points first** — fixing visual readability, onboarding, tap-target confusion, and parry comprehension before turning any numerical balance knob.

---

## 2. Tester Recruitment Mix (10 Non-Developers)

Recruit **10 people who have NEVER played TrioEvo** and are **NOT game developers** (zero teammates, zero people who watched you build the game):

| Cohort Bucket | Count | Profile & Why They Matter |
|---|---:|---|
| **Kids & Teens (Ages 9–15)** | **3** | Pure Sakurai Ep. `#246` litmus test: zero politeness filter, immediate boredom or delight, exposes jargon and slow starts brutally fast. |
| **Casual Puzzle Players (New to SET)** | **4** | Know match-3 or Wordle/NYT Games, do **not** have SET rules memorized. Tests whether `1-1` (*First Light*) teaches the 3-card Set rule naturally without verbal help. |
| **Roguelike / Deckbuilder Players** | **3** | Play *Balatro*, *Slay the Spire*, or *Vampire Survivors*. Tests whether Weapons, `POWER ×N`, Set-Parries, and Camp loadouts deliver real build-craft excitement. |
| **TOTAL** | **10** | — |

**Device Split Across the 10 Testers:**
- **6–7 on Mobile Portrait** (actual iPhone / Android phones in Safari or Chrome — portrait grip, thumb reach, phone speaker audio ON at ~50–60% volume on at least 4 sessions).
- **3–4 on Desktop Web** (laptop/desktop browser, mouse or keyboard, ~1280×800 or standard window).

---

## 3. Pre-Session Technical Setup

Choose the cleanest fresh-save launch path for your session:

- **Live Web Build (the menu, START HERE!, the demo, the first climb):**
  ```text
  https://trioevo.com/
  ```
  Open in a **brand-new Incognito / Private Browser Window** (or verify `Options → Reset Game → START OVER` before handing over the device) so `localStorage` / MMKV is 100% empty.

**Pre-Flight Checklist (2 Minutes Before Tester Arrives):**
- [ ] Start **screen recording** (iOS Screen Recording / QuickTime / OBS) + position yourself slightly behind/beside the tester so you can see **both the screen and their eyes/thumbs** (notice squints, brow furrows, hover hesitations, and smiles).
- [ ] Enable **Do Not Disturb** on the test device so notifications don't break immersion.
- [ ] Set device volume to **~50–60%** (unmuted) and keep a stopwatch/timer ready at `00:00`.
- [ ] Open a fresh copy of [observation-sheet.md](./observation-sheet.md) labeled `P01`..`P10`.

---

## 4. The Zero-Hint Facilitator Script

### Opening Prompt (Read Aloud Verbatim Before Handing Over Device)

> *"Thanks for helping test TrioEvo! I'm testing the game, not you — if anything feels confusing, weird, or frustrating, that's a bug I need to fix, not a mistake on your part. For the next 10 minutes, please just play normally and think out loud if you want. I'm going to stay completely quiet and take notes, so pretend I'm not here!"*

### Hard Silence Rules (Minutes `0:00` → `10:00`)

1. **Zero rule explanations:** Do NOT explain what a "Set" is, how Circles/Triangles/Bolts or Orange/Blue/Pink work, or what "all same / all different" means.
2. **Zero UI hints:** Do NOT point at buttons, do NOT say *"open My Build"*, *"try buying that one"*, *"watch the red bar"*, or *"match 3 cards."*
3. **Zero defenses:** Never say *"oh, I'm still working on that"* or *"that's because..."* — just smile neutrally and write it down.
4. **Escape Hatch (`>45s` complete hard stall ONLY):** If a tester freezes completely for **45+ seconds** and turns to ask you what to do, reply ONLY with a neutral mirror question:
   - *"What do you expect to happen if you tap something here?"*
   - *"What did you think just happened?"*
   - Only intervene directly if they hit a genuine crash/soft-lock (mark `P0 SOFT-LOCK` on the observation sheet).

### Minute-10 Pull Test (Exact Closing Cue)

At **`10:00`**, say neutrally (without leading tone):

> *"Okay, 10 minutes are up — you can stop whenever you're ready."*

Watch closely for the next 5 seconds and log which of three reactions happens:
- **Strong Pull (`Kept Playing`):** *"Wait, let me beat this boss / try one more level!"*
- **Polite Finish (`Finished Current Fight`):** Finishes the active fight, then hands device back.
- **Drop (`Stopped Immediately`):** Sets the device down right away (especially mid-fight!).

---

## 5. 10-Minute Observation Focus & 6 Core Metrics

Watch for the **6 core metrics** in the natural first ten minutes (menu → START HERE! → the demo → picking a hero → floors 1 to 3 with their Shops):

| # | Metric | What to Record | Red Flag Threshold |
|---|---|---|---|
| **1** | **First Set and first smile** | Seconds from opening the app to the first Set; seconds to the first real smile, gasp or lean-in | Over 45 s to the first Set, or no smile in 10 minutes |
| **2** | **Taps that do nothing** | Every tap that misses, hits the wrong card or opens something by accident | 3 or more on the same spot |
| **3** | **Freezes** | Every pause over 6 s without a tap: which floor, how many traits, what was on screen | Repeated stalls over 10 s before floor 2 |
| **4** | **Squints** | Any squinting, or mixing up two shapes, colors or fills | Anyone mixing up two colors or shapes |
| **5** | **The Shop and My Build** | Do they buy something, and can they say what it does? Do they find My Build? | Fewer than 6 in 10 can say what they bought does |
| **6** | **Minute-10 pull** | Stops at once, finishes the fight, or "wait, one more!" | Fewer than 5 in 10 want to go on |

### Checkpoints

- **0:00 – 0:30, the menu:** is there one clear thing to press?
- **0:30 – 2:30, the demo:** do they work out the rule themselves? Does the bomb land? Does anyone press Skip, and are they lost afterwards?
- **2:30 – 3:30, picking a hero:** how long do they take, and what decides it? Do they notice the locked heroes and the three difficulties?
- **3:30 – 7:00, floors 1 and 2:** do they see their weapons doing something? Do they read the item cards or guess?
- **7:00 – 10:00, floor 3 or a loss:** if they lose, do they try again without being told they can?

---

## 6. Post-Session Debrief (5 Neutral Questions · 3 Minutes Max)

Ask only AFTER the Minute-10 Pull Test concludes:

1. *"In one sentence, how would you describe this game to a friend?"* (Checks whether our unified pitch matches player perception!)
2. *"What was the coolest or most satisfying moment in those 10 minutes?"*
3. *"Was there any moment where you thought, 'Wait — what just happened?' or didn't know what to tap?"*
4. *"Were any shapes, colors, or numbers ever hard to tell apart?"*
5. *"What did you think your weapons and items were doing?"*

---

## 7. Post-Cohort Triage Rules (Before Touching Balance Knobs)

After all **10 sessions** are recorded in [observation-sheet.md](./observation-sheet.md):

- **`P0 — Mandatory Fix Now` (`≥3/10` testers hit the same confusion, mis-tap, squint, or soft-lock):** Ship a focused UX/onboarding/visual fix before any numerical balance changes.
- **`P1 — High-Value Polish` (`2/10` testers hit noticeable friction, or `≥3/10` miss an optional system like My Build):** Queue in the next UX sprint.
- **`P2 — Watchlist` (`1/10` isolated quirk):** Log and re-check in future PostHog telemetry once `≥200` real fights arrive.
- **Balance Audit Gate:** Only after P0 fixes ship and post-playtest telemetry accumulates `≥200` real human fights across 2T–5T should you resume automated balance adjustments or record a new Balance Era.
