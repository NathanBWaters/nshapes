# TrioEvo Visual FX & Animation Taste Log

Durable taste memory for the automated **TrioEvo Feedback Review & Fix** sweep
(`weapon_fx` & `board_fx` feedback entries from `/fx-feedback`). Every sweep
appends recurring visual preferences here so Dopamine Max animations converge
steadily toward Nathan's exact aesthetic.

## Core North-Star Principles

1. **Instant Post-Match Narrative:** Every weapon proc and combat event must
   explain itself visually on the board right after the match — which weapon
   fired (Belt-to-Board causal tether), which cards broke (unique physical card
   destruction), and what hit the foe (distinct particles + board signature).
2. **Unique Per-Weapon Identity:** No two weapons should feel interchangeable —
   vary destruction choreography (`destructionStyles.ts`), particle silhouette
   (`particleEngine.ts`), palette contrast against `#F4EFEA` paper-beige, and
   Vampire Survivors board signature (`weaponProfiles.ts`).
3. **Peak Dopamine -> Effortless Calm:** Immediately after the match, go bold,
   crisp, and Twitch-friendly; once the cascade settles (`<= 450 ms` board
   unlock, `<= 650 ms` cascade, `<= 800 ms` particle TTL), return completely to
   calm at rest with `0%` background CPU.
4. **Crisp Ink Polarity:** Warm saturated colors with bold dark papercraft ink
   outlines for friendly hype; unmistakable dark obsidian/crimson silhouettes
   for foe attacks and traps.

## Learned Visual Taste Log (Append-Only)

- **v0.1.293 (Initial Setup):** Launched the looping Visual FX Grading Deck
  (`/fx-feedback`) covering all 60 Armory `weapon_fx` and 43 `board_fx`
  visualizations wired directly into SocialHub SQLite + the scheduled sweep.
- **v0.1.462 (Feedback Sweep — 9 VFX entries: 4 `needs_work`, 1 `ok`, 4 `love`):**
  - *Loves:* High-contrast celebratory sacred/nature halos & coin/clover bursts
    (*Fortune Token*, *Second Chance*, *Life Vessel*) and punchy radial chain-link
    discharges (*Links Snapped Discharge*).
  - *Dislikes / Fixes:* Never leave static/frozen arches or lines on the board
    (*Fortune's Favor* `gold-fountain` converted to animated flowing fountain streams
    + riding coin droplets); explosive weapons (*Blast Powder*) must clearly show the
    **bomb**, **detonation shockwave**, and **wide screen-bouncing torn card shards**;
    board mechanics (*Fire Ignition & Burn*, *Link Chain Burst*) must never collapse
    into 180 ms zero-damage stubs or clamp intensity at `1.4` so `10` vs `10,000`
    damage feels dramatically different and chain snaps linger across the board.
