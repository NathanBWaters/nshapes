# NShapes Visual FX & Animation Taste Log

Durable taste memory for the automated **NShapes Feedback Review & Fix** sweep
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
