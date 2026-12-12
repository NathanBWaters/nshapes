# results-payout

The results screen after a won fight: the card arrives, the stars land, the goals are ticked, the coins are paid.
Seen often (the end of every fight). Shots: `fight-win` (420 frames from the knockout; the results mount on f81) and `results-payout` (new, 180 frames from the results' first frame).
Scores are Response / Readability / Motion / Staging / Rhythm / Identity / Sync. Frame numbers below are `fight-win` frames (results mount = f81).

## Scores

| Version | Scores | Capture |
|---|---|---|
| original (HEAD 49653d8) | 7/6/6/5/5/6/4 | `motion-out/fight-win/before` |
| draft (someone else's, uncommitted) | 6/5/6/5/5/6/5 | `motion-out/fight-win/draft` |
| r1 | 8/7/7/6/7/7/7 | `motion-out/fight-win/r1` |
| r2 | 8/8/7/6/7/7/7 | `motion-out/fight-win/r2` |
| r3 | 8/8/7/8/8/8/8 | `motion-out/fight-win/r3` |
| r4 (final) | 8/8/8/8/8/8/8 | `motion-out/fight-win/r4` (`--twice`) |
| reduced | finished screen on frame 0 | `motion-out/results-payout/reduced` |

## Baseline critique

**Original.** The whole card pops in one block (f81-f86, 180 ms). Title, "All 3 star shards won back!", goals with every ✓ and the stats are readable from f86, so the caption announces the stars before any star has landed. Stars pop 1→1.25→1 in 260 ms at f103 / f131 / f159, each followed by ~12 frames of nothing (f108-f130). The `star` cue fires when the pop starts; the peak is 9 frames later (sound before picture). The coin total is a fixed number, and the coin box sits behind the footer on a 390×844 phone (its label at y≈753, the pill under the footer), so the `coinRoll` cue plays over nothing visible. The fighter does a full leap and spin f86-f110, the biggest move on screen, at the same time as the stars. Reduced motion ignored.

**Draft.** Kept the content but made it wait: f94-f190 the card is a big white box with holes (the companion line, stats and coins are at opacity 0 but keep their space); the companion bubble arrives at f208 *above* rows that were already shown, so reading order breaks. Stats and coins land 1.7-2.1 s later than in the original. The title is text scaled up from 1.55 (blurry; text should be drawn big and scaled down). Each star overshoots to 1.38 (38%: reads as broken, f113 the star touches the title), twists from -28°, and puts out a pale ring plus 8 dots that linger to f129+ (decoration saying the same thing three times, pastel on white). A yellow sheen flashes each goal row on top of the ✓ pop. The `star` cue still fires at the start of the pop (8 frames early). The coin count is synced to the cue's ticks, but still below the fold, so it is invisible. The fighter's spin still competes with star 1. Reduced motion: handled (everything at rest).

## Brief

```
SURFACE   results-payout · shot fight-win / results-payout · seen often
GOAL      The player reads the whole result at once, then sees each star won land as one hit
          that ticks its goal, then watches the coins they earned count into their pill.
REFERENCE The Set throw: the thing lands as a hit with one burst and the number; here the star is
          the thrown thing and its slot the target.
HERO      The stars, one at a time. Then the coin count. Then the fighter cheers.
POSES     (frames from the results' mount: add 81 for fight-win frames)
          f0  (mount) card 24 px low, fading in; everything inside it already in place
          f12 star 1 starts falling from ×1.5 at 0 opacity
          f24 star 1 hits its slot: squash 1.2×0.8 held 2 frames, one gold ring goes out, star cue
          f28 goal 1 ✓ springs in (0.6→1)
          f43/f62 stars 2 and 3 hit; f71 caption + ✗ misses fade in
          f81 coins start counting (breath of 20 frames after star 3), tick for tick with coinRoll
          f126 bell: the pill bumps ×1.08; the fighter cheers
MOTION    card: translateY 24→0 · MS.panel · EASE.enterSoft; opacity MS.feedback · EASE.ui
          star: scale ×1.5→×1 · MS.quick · EASE.impact (into the hit); opacity MS.feedback
                squash SQUASH.squash in 16 ms, hold 32 ms, back on SPRING.lively
                gap 300 ms (next star starts while the last is settling)
          ring: scale 0.7→1.6 (1.9 on the 3rd of a perfect run) · MS.move · EASE.enter, opacity 0.9→0
          ✓ badge: scale 0.6→1 · SPRING.lively, opacity MS.feedback · starts 64 ms after its star hits
          caption, ✗ misses: opacity only · MS.quick · 160 ms after the last hit
          coin pill: hidden until it counts; steps 45 ms apart (the cue's ticks), ease-out total;
                     bump ×SCALE.pop on the bell, back on SPRING.lively
SOUND     star cue on each star's landing frame (starLandMs); coinRoll on the count's first step
BANNED    everything at once; scaled-up text; overshoot over 25%; twist; particles with no cause;
          a sheen flash over a row; a second celebration (the perfect-run wave); holes in the card
REDUCED   finished screen on the first frame; one star chord; the coin total, no roll
```

Three variants for the star (hero moment):
1. **Slam** (chosen): falls from big into the slot on an ease-in, squashes on the hit, one ring. Gives one exact landing frame for the sound, the ring and the ✓, so each star is one clean event, and it hits like the rest of the game.
2. **Grow**: 0→1 on `SPRING.playful` (19% overshoot) with the ✓. Softer, but the "landing" is smeared over the overshoot: no frame for the sound.
3. **Carry**: each goal's ✓ flies up into its star slot and becomes the star. The best story (the goal earns the star), but it crosses the companion bubble and costs ~300 ms more per star.

## Rounds

**r1** (the brief, built). Reads as: card whole on f86, stars land f105 / f124 / f143 with rings, caption f152, coins count f162-f182. Notes for r2:
1. The coin pill reads "0" from f94 to f162: for a second the screen says the fight paid nothing. Hide the pill until it counts; it fades in on the first tick.
2. The fighter leaps and spins f86-f110, over star 1 (f95-f105): two heroes. Hold its cheer until the stars are in.
3. (kept for later) The star sits big and nearly still f98-f102 and snaps down in 3 frames.

**r2**. Pill hidden until f163; fighter quiet until f155. Notes for r3:
1. The fighter's leap (from f155) and the coin count (from f163) start 8 frames apart: two heroes again. Cheer on the coin bell instead (after the stars when no coins count).
2. The roll is 7 ticks (sized on the fight's 15 coin drops, not the 695 paid): 0→200→695 in 300 ms reads as a jump, not a count. Size the cue on the total paid, 16 ticks (720 ms) at most.

**r3**. Clean order: stars f97-f147, caption f152, coins f165-f205, cheer f207. Notes for r4:
1. Star 3 hangs at ×1.7 nearly still f136-f141 (the old impact curve starts too flat) and at f137 overlaps the title's bottom edge: reads as "a big star appears, then drops". Start at ×1.5, curve 0.3,0,0.75,0.3.
2. The squash is invisible on the strip (f143/f144 same size): it was 0.95 of SQUASH for 48 ms. Use the full SQUASH, reach it in one frame, hold 2 frames.

**r4**. Star shrinks continuously f95→f105 with no hang and never touches the title; squash readable on f106 (zoom: `motion-out/fight-win/r4/squash.png`); ring f106-f113. All seven at 8. Second capture: positions match; 55 of 428 frames differ in drawing only, worst on f69 (the fight's knockout, before the results mount).

## What was kept, cut, changed from the draft

- **Kept:** the card rising in (re-timed to tokens, no scale); each ✓ landing with its star (now 64 ms behind it, so the star leads); the coin count synced to the `coinRoll` cue's ticks and the bump on the bell; waiting for the unlock reveal to close before paying; reduced motion showing the finished screen.
- **Cut:** the hidden stats / companion / coins and their staggered reveal (holes in the card f94-f190, 1.7-2.1 s wait for numbers the player wants); the title stamp (scaled-up text, a second hero before the stars); the 1.38 overshoot and the -28° twist; the 8 sparkles; the yellow row sheen; the perfect-run wave; the UnlockableAvatar pop after the reveal (belongs to unlock-handoff).
- **Changed:** the star cue moves from the start of the star to its landing frame; the coin box moves above the stats so the count is on screen on a 390×844 phone; the coin count is its own component (only the pill re-renders per tick, not the whole screen); the roll is sized on the total paid; the fighter's cheer waits for the payout.

## Final numbers

- `STAR_FIRST_MS` 200, `STAR_GAP_MS` 300, `STAR_FALL_MS` = `MS.quick` (180): stars hit at 380 / 680 / 980 ms. `starsLandedMs` (when the unlock reveal opens) = last hit + 450 = 1430 ms for 3 stars (was 1950).
- New tokens: `CURVE.impact` / `EASE.impact` = cubic-bezier(0.3, 0, 0.75, 0.3); `SCALE.slam` = 1.5.
- Squash `SQUASH.squash` (1.2×0.8) in 16 ms, hold 32 ms, `SPRING.lively` back. Ring 0.7→1.6 (1.9) over `MS.move`, `EASE.enter`.
- ✓ 64 ms behind its star, `SPRING.lively` from 0.6. Caption and misses 160 ms after the last hit, `MS.quick` fade.
- Coins start 320 ms after the last hit; `coinRollAmount(total)` = min(16, 4 + total/25) ticks, 45 ms apart; bump `SCALE.pop`; fighter cheers on the bell (200 ms after the last hit when nothing counts).

## Still open

- The empty grey star shows a tip above the squashed gold star for ~5 frames (f106-f110). Hide the pip once its star has landed.
- Sound timing is reasoned, not heard: the capture is silent and the band snaps cues to its next 32nd (up to ~60 ms late, never early).
- First-time results (an unlock reveal opens at `starsLandedMs`): the coins count 450 ms after the last reveal closes. Not captured in this lane (the reveal is the unlock-reveal surface).
- The fighter avatar still changes opacity on f47 of the reduced capture (its own reaction code: the creatures surface).

## Follow-up: the grey star's tip (lane A, after the unlock surfaces)

Seen on `results-quick` (`/dev/results?case=perfect`, the same frames as `results-payout` from the mount), `--dpr 2`, star 3 cropped.

- **Before** (`motion-out/results-quick/tip-before`): star 3 lands on f36 and is squashed 1.2×0.8 f36-f41; the empty grey slot glyph under it is not squashed, so its tip shows above the gold star and its two legs below it for 6 frames (f36-f41), read as a grey shadow doubling the star.
- **Change**: the empty slot (`pip`) fades to 0 in one frame on its gold star's landing frame (`withDelay(land, withTiming(0, 16 ms))`), and is not drawn at all under a star that is already filled at rest (reduced motion, or no animation). Nothing else moves.
- **After** (`motion-out/results-quick/tip-after`): f36-f45 the gold star is alone, squash and ring as before. Compare: `motion-out/results-quick/tip-after/compare-tip-before-vs-tip-after.png`. Stars not won keep their grey slot.

File: `src/adventure/components/ResultsMotion.tsx` (`BigStar`).

---

## v0.1.147 Upgrade: Angry Birds Giant Stamping Stars & Ceremonial Victory Card

### Goal & Reference
Elevate the Victory Card from a flat white receipt with small `52 px` Unicode `★` glyphs into a bold, celebratory **Angry Birds–inspired** trophy payoff: huge arched beveled SVG gold stars sweeping across the screen on angled arcs and stamping physically into carved sockets (jolting the entire card downward on every impact), layered swoosh + stamp thwack + ascending triad + 3★ orchestral fanfare audio, a ceremonial dark-onyx Victory Crest header with golden sunburst, K.O. foe trophy framing, and a wax-stamped Performance Rank Seal (`FLAWLESS`, `BOSS SLAYER`, `NEW RECORD`, `3★ MASTER`).

### Three Variants Considered
1. **Incremental tweak on white card (`64 px` text stars):** Rejected — still reads like a plain receipt with no sweeping travel or physical stamp weight.
2. **Dark-Onyx Ceremonial Victory Crest + Giant Arched SVG Stars with Across-Screen Arc & Whole-Card Stamp Recoil + Rank Seal (Chosen):** Gives huge unmistakable silhouette, razor-sharp vector stars at `2×` slam scale, physical card recoil (`+4/+6.5/+9.5 px`), exact landing frame for swoosh → thwack+chime → goal ✓, and fits cleanly above the fold on 390×844.
3. **Separate full-screen star modal before results:** Rejected — adds an extra screen transition and delays goals/coins on replays.

### Rounds & Scores (Response / Readability / Motion / Staging / Rhythm / Identity / Sync)
- **Baseline (`results-quick/before` against new goal):** `7 / 7 / 6 / 6 / 7 / 5 / 7`
  - Tiny `52 px` flat text `★` glyphs shrank in place with no flight arc, no card recoil, peeking empty-star tip during squash, thin `star` SFX (no swoosh/thud/sparkle), and second stats row sliced at the fold.
- **Round 1 (`results-quick/r1` + `fight-win/r1`):** `8 / 8 / 8 / 8 / 8 / 9 / 8`
  - Built `TrophyStarSvg`, giant arched `ResultStars` (`62`/`74`/`62 px`), `VictorySunburst`, `VictorySeal`, multi-star `ResultsCard` thump recoil, dark-onyx Victory Crest header, and `starSwoosh` + multi-layered `star` + `rankSeal` cues.
  - Caught in frames: Star 3 (`fromX: +120`) started partially outside the right edge of 390 px viewport; `Matches / Mistakes` stat row remained half-clipped behind footer.
- **Round 2 (`results-quick/r2`, `results-two/r2`, `fight-ko/r2`, `reduced`):** `9 / 9 / 9 / 9 / 9 / 10 / 9`
  - Tightened horizontal launch (`fromX: -82 / -10 / +84`) so 100% of all 3 giant stars stay vividly inside 390 px during flight; enlarged arched stars to `65 / 78 / 65 px`; brightened 3★ sunburst climax (`0.34 → 0.28`); trimmed ~36 px vertical rhythm so both stat rows sit 100% cleanly above the pinned footer.
- **Round 3 (`results-quick/r3 --twice`, `fight-ko/r3/strip-star1.png`, `strip-star3.png`):** `9 / 9 / 9 / 9 / 9 / 10 / 9`
  - Zero hints on `results-quick/r3`. Empty trophy socket hides cleanly on the exact stamp frame (resolved prior open issue). Exact sound sync: `starSwoosh` (`f112.2 / f133.4 / f154.7`) → `star` (`f125.9 / f147.2 / f168.4`) → `rankSeal` (`f177.2`) → `coinRoll` (`f187.2`). Reduced motion renders the finished Victory Card + all giant SVG stars + rank seal + coin total immediately at rest.

### Final Numbers (v0.1.147)
- `STAR_FIRST_MS` `180`, `STAR_FALL_MS` `MS.screen` (`220`), `STAR_GAP_MS` `340` → stars stamp at `400 / 740 / 1080 ms`
- `ResultsCard` stamp recoil: `+4 / +6.5 / +9.5 px` (`24 ms` down, `24 ms` hold, `SPRING.snappy` back)
- Giant arched SVG stars: `65 px` (`-10°`), `78 px` (`0°`, lifted `8 px`), `65 px` (`+10°`), arcing from `(-82, -78)`, `(-10, -98)`, `(+84, -92)` with `-22 px` parabolic lift and `1.85–2.05×` slam scale
- `sealLandMs(stars)`: `starLandMs(stars - 1) + 140 ms`, `COIN_BREATH_MS`: `300 ms`

---

## v0.1.205 Upgrade: 3-Beat Theatrical Hero Showcase (Stars → Gold Coin Fountain → Score & Share Strip)

### Goal & Reference
Eliminate the "buried flat coin receipt" problem by staging **Beat 1 Stars Slam → Beat 2 Gold Coin Fountain & Hero Coin Vault → Beat 3 Score Strip (DMG/MIN · TIME · BIG HIT) + Share / Save Clip / Leaderboard** cleanly above the fold inside the dark-onyx victory showcase, with tap-anywhere skip and enriched metallic coin-clink + double-bell ka-ching audio (`src/audio/band.ts`).

### Rounds & Scores (Response / Readability / Motion / Staging / Rhythm / Identity / Sync)
- **Baseline (`results-quick/before` against new goal):** `9 / 8 / 8 / 6 / 7 / 7 / 8`
  - Coins lived halfway down in a flat cream row with zero flying coin choreography, stats sat statically from frame 0 without Clear Time or Share/Leaderboard buttons, and coins didn't show at all on Levels `1-1..1-7`.
- **Round 1 (`results-quick/r1` + `compare-before-vs-r1.png`):** `8 / 8 / 8 / 8 / 7 / 9 / 7`
  - Added `HeroCoinVault` (`GoldCoinSvg` parabolic coin fountain scaling 5/8/12 coins by star count), `ScoreTilePop` (DMG/MIN · TIME · BIG HIT), and Share / Save Clip / Leaderboard bar inside the hero band.
  - Caught in frames: (1) Hero Coin Vault showed `+0¢` from `f0–f55` before `coinRoll`; (2) on small payouts (`19¢`), the vault bell fired on `f79` while coins were still airborne on `f87–f103`; (3) `Biggest hit` and `Damage/min` were duplicated below the Star Breakdown.
- **Round 2 (`results-quick/r2`, `reduced`, `compare-before-vs-r2.png`):** `9 / 9 / 9 / 9 / 9 / 10 / 9`
  - Vault waits dimmed (`opacity 0.45`, `···`) until `coinRoll` fires on `f60`, dynamically aligns coin stagger + flight (`coinFlightMs = 200..340 ms`) to `rollDurationMs` so the final coins drop in right on the `f79` shockwave ring + closing ka-ching bell, and deduplicated secondary stats into a single clean row 100% above the pinned footer on 390×844. Zero machine hints; `reduced` renders finished totals immediately on `f0`.

---

## Victory Spotlight & Live Mashimaro Celebration Upgrade

### Goal & Reference
Replace the cramped equal-weight `66 px vs 52 px` side-by-side VS row on Adventure victories with an unmistakable **Depth-Staged Victory Spotlight**: a `122 px` circular golden-laurel medallion showcasing the full uncropped 16-bone Mashimaro rig + equipped wardrobe outfit (`closeup="full"`, `framed={false}`, `overflow: 'visible'`), dwarfing the receded, tilted (`+8°`) `44 px` defeated enemy badge in the background (`~1/3` hero diameter, crisp `K.O.!` pill). Pair the victory climax with a Disney anticipation hop (`HeroSpotlightHop`: crouch squash → leap stretch → apex hang → cushioned settle + golden halo shockwave & anidoodle star sparks), live celebratory Mashimaro emotes (`favoriteEmoteId` when celebratory, else `victory_boogie` 3★ / `bouncy_vibe` 2★ / `hero_bow` 1★), frame-locked vocal cheer (`band.fighterCall`), full-bleed `VictorySunburst` with golden spotlight halo bloom & one-shot specular sheen, tactile paper-cutout confetti scaled across `1★` (6) / `2★` (10) / `3★` (16), and post-settle interactive hero taps (`results-hero-tap`).

### Three Variants Considered
1. **Full-bleed unframed pedestal (`180 px`):** Rejected — threatens vertical clearance above `results-next` on `375×667` mobile and loses NShapes' crisp comic-ink badge framing.
2. **Depth-Staged `122 px` Golden-Laurel Circular Medallion + Dwarfed `44 px` Background Foe + Disney Anticipation Hop & Continuous Emote (Chosen):** Nearly `3×` hero-to-foe visual dominance, tall hats/ears/capes break past the circular rim cleanly (`overflow: 'visible'`), zero horizontal overflow on `375 px`, and keeps `reelCompact` & defeat VS layouts untouched.
3. **Split Two-Tier Podium (Hero left, Title right):** Rejected — breaks symmetry with the arched 3-star trophy pedestal below.

### Rounds & Scores (Response / Readability / Motion / Staging / Rhythm / Identity / Sync)
- **Baseline (`results-quick/before --twice`, `results-two/before` against Victory Spotlight goal):** `8 / 8 / 7 / 5 / 7 / 6 / 8`
  - Hero trapped in a small `66 px` square box next to `VS` and a `52 px` foe (`1.27×` ratio); `360×240` sunburst clipped into a visible flat bottom edge below the stars (`f120`); zero confetti on 1★/2★ wins; no continuous celebratory emote or anticipation hop.
- **Round 1 (`results-quick/r1`, `results-two/r1`, `compare-before-vs-r1.png`):** `9 / 7 / 8 / 8 / 8 / 9 / 9`
  - Built circular `122 px` Golden-Laurel Hero Medallion (`118 px` unframed full rig), dwarfed `44 px` receded background foe with `K.O.!`, full-bleed `520×420` `VictorySunburst` + radial spotlight halo bloom + one-shot specular sheen, 1★/2★/3★ scaled papercraft confetti ribbons & anidoodle star sparks, `HeroSpotlightHop`, celebratory Mashimaro emote wiring, and frame-locked `band.fighterCall(fighter, 'cheer')` (`f53.3` on 3★, `f32` on 2★). Zero machine hints.
  - Caught in frames: (1) on `f060` apex (`leapY: -20 px`), top of medallion overlapped `"BATTLE 1 RESULTS"` banner text; (2) dark `#362B2A` foe circle at `0.62` opacity made Dozy Bunny murky against the dark onyx backdrop; (3) climax hop lacked radial hero-rim star sparks.
- **Round 2 (`results-quick/r2`, `results-two/r2`, `results-quick/reduced`, `sheet-f48-f68.png`):** `9 / 8 / 9 / 9 / 9 / 10 / 9`
  - Switched dwarfed background foe disc to muted warm parchment `#D6CEC4` (`opacity: 0.66`, `right: 2`) so foe silhouette & dizzy KO stars read cleanly while remaining unmistakably receded; added 4-point anidoodle hero-rim spark burst on leap launch; verified `--reduced` renders complete finished spotlight on `f0` with `0` tracked movers.
  - Caught in `f060`: `-11 px` leap + `1.12` stretch still barely kissed the bottom `2 px` of `"RESULTS"`.
- **Round 3 (`results-quick/r3`, `results-hero-tap/r3`, `compare-before-vs-r3.png`):** `10 / 9 / 9 / 10 / 9 / 10 / 9`
  - Calibrated `HeroSpotlightHop` leap to `-7 / -5 px` (`sy: 1.08`, `sx: 0.92`) + `marginTop: 8`: zero pixels touch `"BATTLE 1 RESULTS · VS DOZY BUNNY"` even on peak apex `f060`; zero machine hints on `results-quick/r3`; `results-hero-tap/r3` verified `f1` (`16 ms`) visual response + `f0.3` vocal cheer + crouch (`f5`) → leap & halo burst (`f9`) → settle (`f19`).

### Final Numbers (Victory Spotlight)
- Hero Spotlight Medallion: `122×122 px` (`borderRadius: 61`, `148×132` SVG `GoldenLaurelHalo`, `118 px` unframed `FighterAvatar` `closeup="full"`, `overflow: 'visible'`)
- Dwarfed Background Foe: `44×44 px` circular muted parchment badge (`36 px` unframed `EnemyAvatar`, `opacity: 0.66`, `rotate: '+8deg'`, `K.O.!` badge `-6deg`) — `~3.28×` hero-to-foe avatar ratio
- `HeroSpotlightHop`: crouch `64 ms` (`EASE.anticipate`, `ty:+5, sx:1.12, sy:0.88`) → leap `144 ms` (`EASE.enter`, `ty:-7/-5, sx:0.92, sy:1.08`) → apex hang `48 ms` (`EASE.drift`) → cushion `112 ms` (`EASE.impact`, `ty:+3, sx:1.08, sy:0.92`) → `SPRING.playful` settle + halo ring `MS.move + 110`
- Scaled papercraft confetti: `1★` = 6, `2★` = 10, `3★` = 16 ribbons/diamonds/4-point sparks; `VictorySunburst` `520×420` (14 rays, `r=340`) + `240×240` radial golden halo bloom + `MS.hero` one-shot diagonal sheen sweep; zero infinite Reanimated loops.

---

## Uniform-Height 1–12★ Cumulative Star Row & Bone-Attached Rig Battle-Wear

### Goal & Reference
1. Eliminate the star contradiction on incremental stage mastery (`2-3` Clutch Victory where `3★` were saved and `+2★ NEW` brought cumulative stage mastery to `5/5`: `ResultStars` previously rendered `3/5` lit stars right above `"All 5 ★ mastered!"` while the companion line still said `"More challenge stars waiting on the board."`).
2. Align every star in `ResultStars` (`1–12★` across 1 or 2 balanced rows) at identical height and size with symmetric flight arcs and `0°` upright resting pose (removing the legacy 3-star `index === 1` `centerStarLift` and center `1.15×` height inflation).
3. Move Mashimaro fighter battle-wear (torso scuffs, cheek band-aid, brow X-plaster, forehead gauze wrap + 360° back-head wrap, temple sweat drop, and KO halo) directly inside `SkeletalRigRenderer` parented to `torsoStyle` / `headStyle` / `snoutParallaxStyle` using `character.sockets` and `faceBuf[FACE_BUF.fxPhase]` (0 extra frame callbacks) so bandages stay 100% glued to the character through crouch, leap, tilt, bounce, and emote spins.

### Rounds & Scores (Response / Readability / Motion / Staging / Rhythm / Identity / Sync)
- **Baseline (`results-clutch-5star/before`, `results-clutch-hero-tap/before`):** `9 / 4 / 4 / 5 / 7 / 7 / 5`
  - `results-clutch-5star/before/f149.png`: only 3 of 5 stars lit directly above `"All 5 ★ mastered!"` while Sly Fox says `"More challenge stars waiting on the board."`; 2nd star lifted `+8 px` via hardcoded `index === 1 && st.centerStarLift` and 3rd star `1.15×` oversized.
  - `results-clutch-5star/before/f090.png` & `results-clutch-hero-tap/before/f005.png` / `f013.png`: `CreatureDamageOverlay` sat outside `SkeletalRigRenderer` with `headStyle={undefined}`; on crouch `f005`, the forehead gauze floated completely above Sly Fox's ears in mid-air, and on `f090` tilt the cheek band-aid hovered in empty space outside his body.
- **Round 1 (`results-clutch-5star/r1`, `results-clutch-hero-tap/r1`, `reduced`, `compare-before-vs-r1.png`):** `9 / 8 / 9 / 9 / 9 / 9 / 9` (animated), `reduced` caught static SVG stacking defect
  - Stars 1–3 sit already seated gold on `f0`; Stars 4–5 sweep symmetrically along balanced arcs and slam into sockets 4–5 (`f20`, `f41`) at identical height; caption shows `"+2 new ★ banked · All 5 ★ mastered!"`; Sly Fox celebrates `"Clean sweep, partner. Every challenge star bagged!"`.
  - In `results-clutch-hero-tap/r1/strip.png` (`f005` crouch, `f013` leap apex), forehead gauze, cheek band-aid, torso scuffs, and temple sweat drop stay locked 1:1 to Sly Fox's head and torso bones.
  - Caught in `reduced/frames/f000.png`: in `StaticSkeletalRigBody`, three sibling `<Svg>` elements inside a flex-column `View` stacked vertically instead of overlaying (`StyleSheet.absoluteFill` missing on each child). Also tucked cheek band-aid width (`11.2u → 9.8u`) and `cheekCx` slightly left for cleaner breathing room next to open smiles.
- **Round 2 (`results-clutch-5star/r2`, `results-clutch-hero-tap/r2`, `reduced-r2`, `compare-before-vs-r2.png`):** `10 / 10 / 9 / 10 / 9 / 10 / 10`
  - Wrapped static battle-wear SVGs in `StyleSheet.absoluteFill`; verified `reduced-r2/frames/f000.png` places every bandage pixel-identical to animated rest on `f0` with `0` tracked movers.
  - Verified `results-clutch-hero-tap/r2/frames/f005.png` (deep crouch) and `f013.png` (leap apex): zero bandage detachment, zero overhang, zero machine hints on `results-clutch-5star/r2`.

### Final Numbers (Uniform Stars & Bone-Attached Battle-Wear)
- `ResultStars`: `1–5★` single level row (`40 px` @ 5★, `44 px` @ 4★), `6–12★` two balanced level rows (`32 px`, `gap: 8`), `alignItems: 'center'`, `restRot: 0°`, zero `centerStarLift`; `savedStars` seated at `f0`, newly earned stars stagger from `starPopDelayMs(i - savedStars)`.
- `RigBattleWear`: socket-derived forehead gauze (`gauzeHalfTop: 0.49 × bandWidth`, `gauzeHalfBot: 0.56 × bandWidth`, `yTop = hat.y + 0.30 × (eyes.y - hat.y)`), cheek band-aid (`9.8 × 4.3 u`, `-16°`, inside `snoutParallaxStyle`), torso scuffs (`0.24 × torso.width` inside `bodyYawStyle → torsoFrontVisStyle`), sweat & KO orbit driven by `faceBuf[FACE_BUF.fxPhase]` (0 extra frame callbacks).
