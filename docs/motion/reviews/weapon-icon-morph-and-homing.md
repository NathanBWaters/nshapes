# Motion Review: 3-Act Weapon Icon Morph & Universal Enemy-Homing Particle Volleys

**Surface:** `weapon-icon-morph-and-homing` (`dopamine-glass-sword`, `dopamine-ice-block`, `fx:blast`, `fx:fire`, `fx:coins`, `dopamine-hyper-cascade`, `/fx-feedback?type=weapon_fx&id=fortunes-favor|flint-spark|blast-powder|ice-block|glass-sword`)
**Shipped:** `v0.1.297`
**Inspiration:** Nathan's `/fx-feedback` critique (*"see the item on the card before the explosion particle… icons appear and transform into their particle explosion, and then the weapon-specific particles hit the enemy — ALL of them should"*), Disney's Anticipation → Action → Follow-Through, and Masahiro Sakurai's clear-cause impact staging.

## 3-Act Choreography & Exact Frame Timing (60 fps = 16 ms/frame)

| Act | Window | What the player sees | Implementation |
|---|---|---|---|
| **Act 1 — Weapon Icon Stamp** | `f0–f5` (`0–85 ms`) | Bold ink-outlined 8-sided papercraft weapon medallion (`primaryColor` bezel, `coreColor` face, `#161412` ink border + `secondaryColor` telegraph ring) pops onto every affected card (`-8° → 0°`, `0.28× → 1.18× → 1.04×`) while breaking cards hold intact with anticipation tremor (`±3.2 px`). At `70–95 ms`, white-hot morph flash ring expands (`1.0× → 1.9×`) directly into Act 2. | `WeaponIconStamp.tsx`, `DopamineCardDestruction.tsx`, `DopamineMaxLayer.tsx` (`ACT1_EXPLOSION_DELAY_MS = 85`, `ACT1_ICON_STAMP_MS = 95`, `0 ms` added to `FX_BUDGET`) |
| **Act 2 — Board Explosion** | `f5–f16` (`85–256 ms`) | Card splits/shatters/vaporises seamlessly out of the morph flash; Belt-to-Board causal tethers, bespoke Vampire Survivors board signatures, and dark-inked particle clouds erupt simultaneously with zero dead gap. | `particleEngine.ts` (`pendingBursts` delayed by `explosionDelayMs = 85` on non-lead player procs; `0` on lead Set throws & foe/sour events) |
| **Act 3 — Universal Weapon-Specific Homing Volley → Foe Impact** | `f6–f23` (`85 → 240–340 ms → ~560 ms`) | `6–9` weapon-specific particles (`profile.particles.primary` + `secondary`, saturated palette, `#161412` comic ink outline, tapered curved motion trails) launch from **EVERY** player weapon/item/passive proc — including `damage === 0` utility/fire/coins/heal/time/echo/link/buff/trick procs and tier-0 hits — with `0..22%` outward scatter anticipation into quadratic Bézier arcs straight to the foe's HUD-safe contact edge (`{ x: foe.x + foe.w * 0.16, y: foe.y + foe.h * 0.46 }`), triggering a compact weapon-colored radial impact burst (`r <= 28 px`, `ttl <= 260 ms`, `MAX_LIVE_PARTICLES = 260`) and returning cleanly to calm (`0%` CPU). | `particleEngine.ts` (`spawnHomingVolley`, `spawnEnemyImpactBurst`), `DopamineMaxLayer.tsx` (`buildDopamineBursts`, `isFoeOrSourBeat`), `FxStage.tsx` (enemy-bound legacy `<Comet>` + non-lead foe `<Ring>`/`<Ticks>` deferred to Dopamine Max) |

## Round-by-Round Frame Critique

### Baseline (`before` @ `a54f1ef9`)
- **Captures:** `motion-out/dopamine-glass-sword/before` (`--twice`), `motion-out/dopamine-ice-block/before`, `motion-out/fx-blast/before`, `motion-out/fx-fire/before`, `motion-out/fx-coins/before`, `motion-out/dopamine-hyper-cascade/before`, plus `/fx-feedback` strips for `fortunes-favor`, `flint-spark`, `blast-powder`, `ice-block`, `glass-sword`.
- **Defects observed in frames:**
  1. **Missing Act 1 (`f0–f1`):** Every weapon erupted straight into full board signatures & particles on `f0–f1` (`0–16 ms`) with zero on-card weapon icon medallion before bursting.
  2. **Missing Act 3 on `damage === 0` weapons (`f0–f32`):** `fortunes-favor` (`coins`) and `flint-spark` (`fire`) sent **0 particles** to the enemy and produced **0 enemy impact bursts** across all 32+ frames (`DopamineMaxLayer.tsx:217` gated enemy effects on `beat.damage > 0 && (beat.lead || beat.tier >= 1)`).
  3. **Generic DOM projectile color clash (`f4–f15`):** On `dopamine-ice-block`, bright **orange** generic DOM dots flew from icy blue snowflakes to the enemy; on `dopamine-glass-sword`, bright **red** generic DOM dots flew across cyan glass shards; on `fx:blast`, plain tiny orange dots flew while comic shrapnel stayed trapped on the board.
  4. **Determinism drift:** `dopamine-glass-sword --twice` differed by up to `26,653 px` on `f17`.
- **Baseline scores (Response / Readability / Motion / Staging / Rhythm / Identity / Sync):** `8/6/7/6/7/5/8`

### Round 1 (`r1` @ `bfa4b933+`)
- **Captures:** `dopamine-glass-sword` (`--twice` + `--reduced`), `dopamine-ice-block`, `fx:blast`, `fx:fire`, `fx:coins` (`+ --reduced`), `dopamine-hyper-cascade`, and `/fx-feedback` strips for all 5 representative weapons.
- **Wins confirmed on strips:**
  - `fortunes-favor` & `flint-spark` transformed completely: crisp Crown Coin / Flame medallions stamp on cards (`f1–f4`), flash into golden starbursts / fire rings (`f5–f11`), then launch curved ink-trailed golden coins & crimson embers directly into the enemy portrait with compact contact-edge impact bursts (`f17–f27`).
  - `ice-block` & `glass-sword` eliminated all generic orange/red DOM dots — pure glacial snowflakes and icy glass shards arc smoothly to the enemy.
  - `dopamine-glass-sword --twice` improved from `26,653 px` variance to **`0 px` byte-identical** repeatability.
  - `--reduced` (`dopamine-glass-sword/reduced`, `fx-coins/reduced`) drops all Canvas2D particle motion & shake while preserving legible damage/coin stamps and HP drops.
- **2 Concrete Defects caught directly from `r1` strips:**
  1. **[BLOCKER `< 8` — Staging & Rhythm] Zombie `<WeaponIconStamp>` remounts after cascade settles (`dopamine-hyper-cascade/r1` `f72–f76` & `f88–f90`):** After the 8-weapon cascade settled cleanly at `f71` (`1136 ms`), 3 zombie medallions (Fortune's Favor slots 0 & 8, Mending Charm slot 4) re-mounted from scratch at `f72` (`1152 ms`), flashed white-hot at `f76` (`1216 ms`) with no explosion, and remounted again at `f87–f88` (`capture.json` tracks `#480–503`). **Root cause:** unkeyed nested `.map()` array-of-arrays at `DopamineMaxLayer.tsx:414` shifted outer indices (`5→0`, `6→1`) when earlier cascade beats pruned from `fx.beats`.
  2. **[POLISH — Identity & Sync] Legacy generic-color `<Ring>` + `<Ticks>` popped 1–2f early in clashing red/orange on foe (`dopamine-glass-sword` & `dopamine-ice-block` `f16` = `256 ms`):** While blue glass shards / glacial snowflakes were still mid-air (`@270,120`, arriving `f17–f21`), legacy `#fx-ring` and `#fx-ticks` (`FxStage.tsx:307–326`) fired bright red/orange rings on the foe at `f16`, clashing with weapon palettes and doubling over Act 3's weapon-colored Canvas2D burst.
- **R1 scores:** `9/9/9/7/7/8/9`

### Round 2 (`r2` @ `9f7e4010`) — Final Polish
- **Changes applied:**
  1. Switched `stampBeats.map(stamp => stamp.nonGhostSlotRects.map(...))` to **`stampBeats.flatMap(...)`** in `src/adventure/fx/dopamineMax/DopamineMaxLayer.tsx` (with a Fiber-identity Jest regression test in `__tests__/dopamineEnemyImpact.test.ts` proving earlier beat pruning never remounts surviving stamps).
  2. Gated non-lead foe `<Ring>` and `<Ticks>` in `src/adventure/fx/FxStage.tsx` on `!(dopamineActive && row.to === 'foe' && !beat.lead && !isFoeOrSourBeat(beat))` so Act 3's weapon-colored Canvas2D impact burst cleanly owns non-lead foe hits on arrival while preserving lead Set `<Starburst>` accents.
- **Captures verified:** `compare-before-vs-r2.png` across `dopamine-hyper-cascade`, `dopamine-glass-sword` (`--twice`), `dopamine-ice-block`, `fx:blast`, `fx:fire`, `fx:coins`, plus paused-clock `/fx-feedback` 16-frame 3-Act strips & full-window captures for `fortunes-favor`, `flint-spark`, `blast-powder`, `ice-block`, `glass-sword`.
- **Verification on R2 frames:**
  - `dopamine-hyper-cascade/r2/strip-64-79.png` & `capture.json`: **`0` late weapon-icon-stamp mounts `>= f40`**; board clears at `f71` (`1136 ms`) and remains 100% calm-at-rest through `f119` (`1904 ms`).
  - `dopamine-glass-sword/r2/strip-0-23.png` & `dopamine-ice-block/r2/strip-0-23.png`: **0** `#fx-ring` / `#fx-ticks` movers; pure icy cyan / glacial blue enemy contact-edge bursts ignite right on shard arrival (`f17–f23`) with unobstructed HP bar & damage callouts; `--twice` **`0 px` diff**.
  - `fx-feedback-fortunes-favor/r2/acts.png` & `fx-coins/compare-before-vs-r2.png`: crisp 3-Act sequence (`f1–f4` Crown Coin medallions → `f5` golden morph flash → `f6–f11` starburst + coins → `f12–f22` curved ink-trailed golden coins/sparkles hitting foe → `f18–f27` compact golden foe-edge burst → calm by `f36`).
- **Final R2 scores (Response / Readability / Motion / Staging / Rhythm / Identity / Sync):** **`10/10/10/9/10/10/10`**
