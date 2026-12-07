# Motion Review: Real `<WeaponArtwork>` Board Stamps (Dopamine Max & Classic Mode)

## Goal (One Sentence)
Replace custom octagonal monochrome `<Icon>` badges and weapon-caused synergy morph glyphs on the board with each weapon’s real colorful `<WeaponArtwork>` SVG from the weapon belt (`src/components/weapons/WeaponArtwork.tsx`) so players recognize which weapon struck each card in 1 frame with zero mental translation.

## Shots Captured
- `dopamine-hyper-cascade` (`weapon-svg-r1` → `weapon-svg-r2`)
- `dopamine-glass-sword` (`weapon-svg-r1`)
- `dopamine-pinata` (`weapon-svg-r1`)
- `dopamine-off-cascade` (`weapon-svg-r1` — Classic mode)

## Round 1 → Round 2 Findings & Fixes
1. **1-to-1 Belt-to-Board Weapon Identity (`r1`):** Verified on `dopamine-hyper-cascade/f018`, `dopamine-glass-sword/f006`, `dopamine-pinata/f003..f011`, and `dopamine-off-cascade/f009..f024`: all 60 Armory weapons and their evolutions (`rarity="legendary"`) now render their exact colorful `<WeaponArtwork>` SVG inside a crisp circular comic-sticker backing directly above erupting particles (`zIndex: 26`). Non-weapon fighter passives and generic board events fall back cleanly to `<Icon>` / `CardMorphGlyph`.
2. **Late Ghost-Stamp Regression Caught & Squashed (`r1/f089` → `r2/f089`):** In `dopamine-hyper-cascade/weapon-svg-r1`, when higher-damage `Blast Powder` (`24 dmg`, slot 3) retired at `f88` while lower-damage `Prismatic Ray` (`22 dmg`, slots `[3, 4, 5]`) lingered for 3 frames, `weaponStampBeatsOf` retroactively awarded slot 3 to `Prismatic Ray` at `f89` (`1.42 s` late). Fixed by locking each beat’s initially awarded stamp slots in `DopamineMaxLayer` (`lockedStampSlotsRef`) so expiring higher-damage beats never retroactively spawn late stamps. Confirmed `0` late stamp hints and 100% calm-at-rest board across `f77..f119` on `weapon-svg-r2`.

## Rubric Scores (Response / Readability / Motion / Staging / Rhythm / Identity / Sync)
- **Before (monochrome black game-icons.net glyphs inside octagonal bezels):** `10 / 7 / 10 / 9 / 10 / 6 / 10`
- **After (`weapon-svg-r2`: real colorful `<WeaponArtwork>` SVGs + locked slot ownership):** `10 / 10 / 10 / 10 / 10 / 10 / 10`
