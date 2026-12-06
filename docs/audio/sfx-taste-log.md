# NShapes Sound FX & Battle-Song Mix Taste Log

Durable taste memory for the automated **NShapes Feedback Review & Fix** sweep
(`weapon_sfx` & `board_sfx` feedback entries from `/fx-feedback`). Every sweep
appends recurring audio & song-harmony preferences here so weapon voices,
evolution fanfares, and event cues blend cleanly with every battle soundtrack.

## Core Audio Architecture Principles

1. **Every Weapon Is a Member of the Band:** Each of the 60 Armory weapons adds
   5 musical/SFX layers — its **Fire Sting** (`band.fire`), **1-Bar Band Riff**
   (`WEAPON_VOICES`), optional **Percussion Beat** (`drum`/`drum2`), **Combat
   Event Cue** (`EVENT_CUE`), and **3 Evolution Fanfare/Music Themes** (`A/B/C`).
2. **Song-Aware Harmony:** Always check `Audio / Song Context` (`songId`,
   `songTitle`, `musicPlaying`, `arrangement`, `sfxMode`) on every `weapon_sfx`
   and `board_sfx` note! The 5 adaptive Synthwave songs (`velvet-guillotine`,
   `cloudline-drift`, `redline-interceptor`, `sunset-boulevard`, `orbital-drift`)
   adapt weapon roles (`heavy`, `kinetic`, `shimmer`, `funk`, `pad`, `trick`),
   scales/voicings, and `cueLpHz` palettes in `src/audio/songPacks.ts`, while
   `classic` uses `src/audio/songs.ts` & native voices in `src/audio/voices.ts` /
   `src/audio/defaults.ts`.
3. **Zero Ear Fatigue & Clean Separation:** Respect the Tier B `<= 2400 Hz`
   brightness ceiling on synthwave tracks, avoid muddy low-end collisions with
   the mono bass spine, and keep every weapon's voice signature unique (enforced
   by `__tests__/audioScore.test.ts` and `__tests__/synthwaveSongSystem.test.ts`).

## Learned Audio Taste Log (Append-Only)

- **v0.1.294 (Initial Setup):** Added unified `weapon_sfx` (60) and `board_sfx`
  (43) grading inside `/fx-feedback` with live Battle Music playback, 6-song
  switching, full per-weapon sound breakdowns (`Full Proc`, `Sting`, `1-Bar Riff`,
  `+ Riff in Band`, `Evo A/B/C`), and automatic song-context tracking in SocialHub SQLite.
