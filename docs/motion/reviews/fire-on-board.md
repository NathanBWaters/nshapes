# Motion Review: `fire-on-board` (All-Orange Rising Wildfire)

- **Area:** Flint Spark multi-card board wildfires (Dopamine Max Web + Native GPU worklet + Classic fallback + Band rising crackle-whoosh audio chain)
- **Shots:** `fx-fire-cascade` (All-Orange Set `[0, 10, 2]` igniting all 6 touching cards in rising bottom-to-top serpentine wildfire order `[9, 11, 7, 5, 3, 1]` + Wave 2 fire-jump onto `[4]`), `fx:fire` (4-card standalone ignition wave `[10, 6, 8, 5]`)
- **Date:** 2026-12-17

## Baseline (`before` @ `333b1f72`)

**Scores (Response / Readability / Motion / Staging / Rhythm / Identity / Sync):** `8 / 4 / 4 / 3 / 5 / 5 / 6`

**What the frames showed:**
1. **Ugly solid black-brown boxes (`POP-IN` f11):** Burning cards snapped into opaque `#2A1D17` dark rectangles (`inferno-char`) with tiny stubby flame cones cramped underneath, reading like error cutouts instead of roaring fire.
2. **Stale 912 ms flint-rock cover-up:** Unstaggered `fire` / `hit('Burn')` beats fell back to `WeaponIconStamp.web.tsx`'s `920 ms` `over-particles` duration (`f11 → f79/f86`), leaving giant gray flint medallions plastered over fresh playable cards for over half a second after the burn ended at `f29`, plus a `272 ms` dead stretch (`f78–f94`).
3. **Simultaneous flat wave & thin audio:** Every burning card popped on the exact same frame with zero directional spread or leaping fire connection, backed by a single `crackle + banjo` pluck.

## Brief

- **Feeling:** A roaring, rising, organic papercraft wildfire — utterly distinct from Blast Powder's mechanical clockwise domino pops.
- **Spatial path (`orderFireWaveIndices`):** Bottom-to-top serpentine heat-draft climb across all orthogonally touching cards (`9 → 11 → 7 → 5 → 3 → 1`), so fire catches low and surges upward across the board.
- **2-Act visual progression:**
  - **Act 1 (`fire` ignition precursor):** Glowing orange-gold ember ignition rings + leaping curved flame bridges race upward across touching cards (`f6 → f14`).
  - **Act 2 (`hit('Burn')` roaring wildfire):** 3 frames behind the racing spark, Flint Spark strikes the ignition seed (Card 0) via a blazing belt-to-board fire ribbon (`145 ms` stamp), and every card erupts into an unobstructed organic 5-tongue paper-cut flame plume + glowing amber-parchment heat-curl + buoyant rising `flame-tongue`/`ember`/`spark-fuse` updraft.
- **Timing budget:** Strictly inside `FX_BUDGET.maxBoardSettleMs (450 ms)` and `FX_BUDGET.maxCascadeMs (650 ms)`. Accelerating cadence (`FIRE_WAVE`: `firstGapMs: 34`, `shrink: 0.9`, `minGapMs: 18`, `maxSpreadMs: 155`, compressed to `28 ms` when a `card_revealed` flip follows).
- **Audio lock:** Flint-strike snap + warm ignition whoosh (`fire`) followed by ascending column-panned crackling flame licks (`fireLick`, all filters `<= 2200 Hz`) sub-frame locked to every card igniting, culminating in a warm open-fifth campfire roar bloom.

## Variants Considered

1. **Reuse Blast Powder's clockwise perimeter wave + bomb medallion per card:** Too mechanically similar to bombs; medallions hid the flames.
2. **Simultaneous board-wide flame sheet:** Lost spatial causality and read as visual noise over 6–7 touching cards.
3. **2-Act rising bottom-to-top wildfire + leaping card-to-card bridges (chosen):** `orderFireWaveIndices` climbs upward like real heat → `script.ts` staggers both `fire` and `hit('Burn')` inside `FX_BUDGET` → `DopamineMaxLayer` stamps Flint Spark cleanly on Card 0 (`145 ms`) and passes `bridgeFrom` / `isWildfireFinale` → `particleEngine.ts` draws leaping flame arcs, Act 1 ignition rings, and Act 2 rounded-belly 5-tongue paper-cut flames → `band.ts` plays ascending column-panned `fire` / `fireLick` cues.

## Rounds

### Round 1 (`r1`)
- **Changes:** Added `FIRE_WAVE` tokens (`motion.ts`), staggered `fire` & `hit('Burn')` in `script.ts`, glowing amber-parchment `inferno-char` & 3-tongue `flame-char` overlay (`DopamineCardDestruction.web.tsx` / `.tsx`), leaping flame bridges + 5-tongue `inferno-wave` (`particleEngine.ts`), staggered classic `Flames` (`FxStage.tsx` / `visuals.tsx`), and rising column-panned `fire` / `fireLick` audio (`band.ts`).
- **Measured (`r1`):** Rising ghost curl-burns staggered cleanly `f9 → f11 → f13 → f14 → f16 → f17` (all unmounted by `f28` / `448 ms`), zero dead stretch, zero `HARD-STOP` hints, sub-frame audio lock (`fire: f6.1`, `fireLick: f8.2, f10.2, f11.9, f13.4, f14.8`).
- **Three defects spotted on zoomed `f018.png` and `f024.png`:**
  1. Straight horizontal `closePath()` left a flat scissor-cut bottom bar on the 5-tongue flames.
  2. Six simultaneous gray Flint Spark medallions sat smack in the middle of the roaring flames at `f18`.
  3. `endTranslateY: -108` floated top-row burning cards up over the top weapon belt at `f24`.

### Round 2 (`r2` — shipped)
- **Changes:** Closed every flame tongue with a rounded quadratic hearth belly (`by + belly`) and curved outer base arc; split `isIgnitionSpark` (Act 1 ember ring + leaping bridge) from `hit('Burn')` (Act 2 full 5-tongue roaring blaze); limited multi-card wildfire `WeaponIconStamp` to Card 0 (`145 ms`) so unobstructed roaring flames own Cards 1..N; tightened `inferno-char` curl lift (`endTranslateY: -52`, `endScaleX: 0.36`, `endScaleY: 0.56`) so top-row burns stay cleanly inside the board.
- **Measured (`r2`):**
  - Rising ghost curl-burns: mounts `f9 → f11 → f13 → f14 → f16 → f17` (+ Wave 2 center `f14`), unmounts `f20 → f22 → f24 → f25 → f26 → f27 → f28` (`448 ms <= 450 ms`), zero dead stretch, zero `HARD-STOP` hints.
  - Visual read (`f018.png`, `f024.png`): glowing ignition rings visibly precede roaring rounded-belly 5-tongue crimson/orange/gold flames; blazing flint ribbon streaks into Card 0; zero wall of gray medallions; zero weapon-belt overlap.
  - Sound lock: `fire: f6.1`, `fireLick: f8.2, f10.2, f11.9, f13.4, f14.8`, Wave-2 `fire: f11.5`.
  - Neighbor shot `fx:fire` (`r2`): 4-card rising ignition wave `[10, 6, 8, 5]` sweeps cleanly with leaping bridges and clears completely by `f21` (`336 ms`), locked to `fire: f0.8`, `fireLick: f2.9, f4.8, f6.5`.
- **Reduced motion (`reduced`):** Zero stagger, zero particles/stamps, clean opacity-only `42 DMG` / `Burn +24` / `Burn +4` / `+7 coins` floaters settling in `64 ms` (`4 frames`).

## Final Scores (`r2`)

| Criterion | Before | r2 |
| --- | --- | --- |
| Response | 8 | 9 |
| Readability | 4 | 9 |
| Motion | 4 | 9 |
| Staging | 3 | 9 |
| Rhythm | 5 | 9 |
| Identity | 5 | 10 |
| Sync | 6 | 9 |

## Final Constants (`src/utils/motion.ts`)

- `FIRE_WAVE.firstGapMs = 34`
- `FIRE_WAVE.shrink = 0.9`
- `FIRE_WAVE.minGapMs = 18`
- `FIRE_WAVE.maxSpreadMs = 155`
- `FIRE_WAVE.flipMaxSpreadMs = 28`
- `FIRE_WAVE.stampMs = 145`
- `FIRE_WAVE.burstLeadMs = 36`
- `FIRE_WAVE.signatureTtlMs = 225`
- `FIRE_WAVE.finaleSignatureTtlMs = 285`
