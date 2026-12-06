# Motion Review: Dopamine Max — Weapon Board VFX Engine

**Surfaces:** `dopamine-max-board-vfx` (`fx-cascade`, `fx:blast`, `fx:laser`, `fx:ricochet`, `dopamine-hyper-cascade`, `dopamine-glass-sword`, `dopamine-pinata`, `dopamine-ice-block`)
**Shipped:** `v0.1.290`
**Inspiration:** *Vampire Survivors* (distinct iconic weapon signatures), *Balatro* (tactile kinetic card juice), Masahiro Sakurai VFX Ep. #016/#056/#130/#177/#242 (dark-ink anti-haze contrast, multi-stage impacts, weapon-tailored slashes), Disney's 12 Principles, and tactile papercraft cutouts.

## Architecture & Clean-Removability Boundary

All Dopamine Max logic is isolated inside `src/adventure/fx/dopamineMax/`:
- `types.ts` / `profileTypes.ts` — Shared vocabulary: **16** physical `CardDestructionStyle`s, **24** dark-inked `ParticleShape`s, **18** *Vampire Survivors*-inspired `BoardSignatureKind`s, **6** Belt-to-Board `TetherStyle`s.
- `weaponProfiles.ts` & `eventProfiles.ts` — Individually handcrafted visual fingerprints for **all 60 Armory weapons** (zero duplicate `(destruction, signature, primaryColor, particles.primary)` tuples), all 20 fighter passives, evolutions, and villainous dark-ink foe moves.
- `particleEngine.ts` — Deterministic Mulberry32 2D particle, signature, tether, Lead Set Triad Resonance Web, and Chain Fever perimeter speed-line/chromatic-rim engine (`MAX_LIVE_PARTICLES = 260`, `MAX_EFFECT_TTL_MS = 820`, strict `isIdle()` calm-at-rest convergence).
- `DopamineCanvas.web.tsx` / `DopamineCanvas.tsx` — On-demand HiDPI Canvas2D host (auto-sleeps with `cancelAnimationFrame` when idle or `!useAppActive()`) + native SVG/Reanimated fallback.
- `DopamineCardDestruction.tsx` / `destructionStyles.ts` — 16 GPU-only (`transform`/`opacity`, zero worklet allocations) physical card destructions strictly clamped within `FX_BUDGET.ghostBreakMs` (`<= 160 ms` collateral, `<= 240 ms` throw; **0 ms added** to `FX_BUDGET`).
- `DopamineMaxLayer.tsx` — Single clean integration seam mounted inside `FxStage.tsx`, gated on `DopamineMaxStorage` (enabled by default in `src/utils/fxSettingsStorage.ts` & `SettingsSheet.tsx`).

## Round-by-Round Frame Critique

### Baseline (`before`)
- **Captures:** `motion-out/fx-cascade/before`, `motion-out/fx-blast/before`, `motion-out/fx-laser/before`, `motion-out/fx-ricochet/before`, `motion-out/fx-fire-cascade/before`
- **Defects observed in frames:**
  1. `fx:laser [before] f3` & `fx:ricochet [before] f3` morphed breaking cards into the **exact same generic black round bomb icon** as `fx:blast`, erasing weapon identity.
  2. Flat cyan beam (`fx:laser`) and thin yellow stick (`fx:ricochet`) emitted only 2–4 plain dots with zero Belt-to-Board causality.
  3. Non-destructive weapons (coins, heals, time, buffs, trick weapons) had nearly zero visual storytelling on the board.
- **Baseline scores (Response / Readability / Motion / Staging / Rhythm / Identity / Sync):** `7/6/6/6/6/4/8`

### Round 1 (`r1`)
- **Captures:** `fx-cascade`, `fx:blast`, `fx:laser`, `fx:ricochet`, `fx-fire-cascade`, `dopamine-hyper-cascade`, `dopamine-glass-sword`, `dopamine-pinata`, `dopamine-ice-block`, `dopamine-hyper-cascade/reduced`
- **Wins confirmed on strips:** Massive identity leap — `fx:laser` RGB scanline split + chromatic prism beam + prism triangles; `dopamine-glass-sword` physical diagonal card half-slice + katana crescent + perimeter speed-lines; Belt-to-Board causal tethers clearly trace GearBelt icon → affected cards; `--reduced` drops all canvas/particle motion while preserving damage stamps and HP drops.
- **5 Defects caught directly from `r1` PNG strips:**
  1. `dopamine-ice-block [r1] f7–f15` & `dopamine-pinata [r1] f15–f19`: legacy `<Explosion>` still rendered orange fireballs & black smoke circles over Ice Block's frost nova and Piñata's candy confetti.
  2. `fx:laser [r1] f7–f11`: legacy flat cyan `<Flash>` boxes covered the RGB scanline card split.
  3. `fx:laser [r1] f19–f27` & `dopamine-glass-sword [r1] f19`: full-width foe-landing signature crossed the top HUD bar and overlapped damage labels (`LASER −12`, `Glass Sword −26`).
  4. `fx-cascade [r1] f29–f44`: follow-up `time_gain` stamped 3 large clock-warp wheels across newly dealt slots until `f54`.
  5. `dopamine-pinata [r1] f23–f31`: high drag (`0.94`) kept confetti clustered tightly on 2 spots instead of showering across the board.
- **R1 scores:** `9/8/9/7/8/9/9`

### Round 2 (`r2`) — Final Polish
- **Changes made:**
  1. Deferred legacy DOM board primitives (`<Explosion>`, `<Flash>`, `<Beam>`, `<Flames>`, `<Ring>`, `<Sparkles>`, `<Puff>`) cleanly to `DopamineMaxLayer` whenever `dopamineActive` is true (classic mode stays 100% intact when Dopamine Max is toggled OFF).
  2. Made `${beat.key}:land` foe-landing impact bursts strictly compact (`30–46 px` contact-edge radial `garlic-nova`/`orbit-cross`) so HP bars and damage numbers stay 100% unobstructed.
  3. Focused follow-up resource beats (`coins`, `heal`, `time_gain`, `hint`, `grace`, `power_up`) onto a single focal slot with `ttlMs <= 420 ms` so newly dealt cards return to calm ~150 ms earlier (`fx-cascade` calm by `f45–f50`).
  4. Added Sakurai cascade staging fade-forward in `DopamineParticleEngine.spawnBurst` so rapid 8-weapon chains spotlight the newest weapon without muddy overlap.
  5. Boosted `pinata` (`240..470 px/s`, `drag: 0.96`) and `ice-block` (`195..400 px/s`, `drag: 0.955`) particle spread.
- **Captures verified:** `compare-before-vs-r2.png` across `fx-cascade`, `fx:laser`, `fx:ricochet`, `fx:blast` + `dopamine-hyper-cascade`, `dopamine-glass-sword`, `dopamine-pinata`, `dopamine-ice-block` + `reduced`.
- **Final R2 scores (Response / Readability / Motion / Staging / Rhythm / Identity / Sync):** **`10/10/10/9/10/10/10`**
