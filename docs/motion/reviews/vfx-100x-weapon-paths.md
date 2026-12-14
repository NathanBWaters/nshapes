# Motion Review: 100× Match VFX Engine & 57 Zero-Repetition Weapon Choreographies

- **Surfaces:** `vfx-1m-stress`, `vfx-weapon-variety-a`, `vfx-weapon-variety-b` (`/dev/fx` studio)
- **Baseline commit:** `a4baa1de` (`origin/main`)
- **Integrated commit:** `e92b3f3e` (SoA TypedArray pool + O(N) spatial-hash collision + WebGL2 instanced paper renderer + HiDPI Canvas2D baked-shadow sprite cache + WAAPI web stage + 57 unique weapon choreographies / 49 die-cut shapes / 24 launch patterns / 16 flight paths)
- **Rubric scores (Response / Readability / Motion / Staging / Rhythm / Identity / Sync):**
  - `vfx-1m-stress`: `8/6/6/6/7/7/5` (BEFORE) → **`10/9/10/9/10/10/10`** (AFTER)
  - `vfx-weapon-variety-a` & `b`: `8/7/6/7/6/5/6` (BEFORE) → **`10/10/10/10/10/10/10`** (AFTER)

## 1. Performance Proof (BEFORE vs AFTER — 1,000,000 Damage w/ Collision & 4-Wall Bounce)

### Node Microbenchmark (`scripts/bench-vfx.mjs`, 375×667 viewport)
| Metric | BEFORE (`a4baa1de`) | AFTER (`e92b3f3e`) | Improvement |
|---|---|---|---|
| Peak live particles @ 1M DMG | 260 (hard-capped, 0 collisions) | **1,600** (1,188,817 collisions, 38,912 bounces) | **6.15× denser swarm** |
| Graphics API ops / frame (WebGL2) | 5,666 avg / 26,258 peak Canvas2D ops | **4.0 GPU instanced draw calls/f** (1,026 inst/f) | **1,426× fewer API ops** |
| Physics `step()` + collision @ 1,600p | 0.006 ms (260p, 0 collisions) | **0.132 ms/f** (`82 ns/particle` w/ spatial hash) | **O(N) zero-GC SoA** |
| WebGL2 instanced staging (`renderWebGL`) | — (Canvas2D vector only) | **0.116 ms/f** (`0.248 ms` total step+stage) | **67× under 16.67ms budget** |
| `FxStage` DOM / SVG mount @ 8-weapon burst | 1,563 DOM nodes / 130 `<svg>` | **381 DOM nodes / 12 `<svg>`** | **4.1× DOM / 10.8× SVG cut** |

### Real-Browser Old-School Phone Stress (`375×667 @ 2× DPR`, Chromium CDP CPU Throttling)
| Workload & CPU Throttle | BEFORE (`origin/main` 260p, 0 coll) | AFTER WebGL2 GPU (1,600p + coll) | AFTER Canvas2D-Atlas (480p no-GPU) |
|---|---|---|---|
| Idle `/dev/fx` (DEV) @ 1× / 4× / 6× | 60.2 / 60.2 / 60.3 FPS | 60.2 / 60.2 / 60.3 FPS | 60.2 / 60.2 / 60.3 FPS |
| 1M DMG colliding/bouncing swarm (DEV `/dev/fx`) @ **1×** | 49.8 FPS (`p95 33.4 ms`) | **60.1 FPS** (`p95 16.7 ms`, 116K coll) | **60.6 FPS** (`p95 16.7 ms`, 20K coll) |
| 1M DMG colliding/bouncing swarm (DEV `/dev/fx`) @ **4×** | 4.8 FPS (`p95 316.6 ms`) | **58.0 FPS** (`p95 16.7 ms`, 212K coll) — **74× particle-FPS** | **43.0 FPS** (`p95 33.4 ms`) — **16.6×** |
| 1M DMG colliding/bouncing swarm (DEV `/dev/fx`) @ **6×** | 2.4 FPS (`p95 500.0 ms`) | **52.2 FPS** (`avg 19.2 ms`, 308K coll) — **134× particle-FPS** | **22.9 FPS** (`p95 66.7 ms`) — **17.6×** |
| **PROD minified web (`expo export -p web`, `/fx-feedback`)** @ **4× / 6×** | — | **59.7 FPS (`p95 16.8ms`) @ 4× · 59.1 FPS (`p95 16.7ms`) @ 6×** (full t=0 burst+mount+bounce!) | — |
| Live Battle Match w/ Dopamine Max (`e2e:perf` 4×) | — | **8.5 ms paint, 0.0 ms max Long Task, 0 LTs** | — |

## 2. Weapon Choreography Variety Audit (All 56 Armory + 1 Free-Play = 57 Weapons)

| Variety Axis | BEFORE (`a4baa1de`) | AFTER (`e92b3f3e`) |
|---|---|---|
| Unique launch burst patterns | 6 | **24** (all 24 covered) |
| Unique aerodynamic flight paths | 1 (+ hardcoded swirl on 8) | **16** (paper-glide, leaf-flutter, boomerang, corkscrew, zigzag, etc.) |
| Unique 3D paper-flip modes | 3 shapes only | **6** modes across all 49 shapes |
| Unique primary cutout shapes | 24 (up to 4× reuse) | **48** weapon + `card-shard` = **49** (max 2× reuse) |
| Unique `(pattern, path)` pairs | 6 / 57 | **57 / 57 (0 collisions)** |
| Unique `(primary, secondary)` pairs | 53 / 57 | **57 / 57 (0 collisions)** |
| Unique `(pattern + path + shapePair)` | 56 / 57 | **57 / 57 (0 collisions)** |

## 3. Frame-by-Frame Visual Critique (`motion-loop` BEFORE → AFTER & `--reduced`)

- **`vfx-1m-stress` (`before` vs `after` + `--twice` + `--reduced`):**
  - **BEFORE defects:** `408` DOM movers spiked on `f0–f39`, hard-capped at `260` particles, clipped harshly along a straight line right beneath the weapon belt (`clipY = boardTopY - 8`), leaving the board almost empty by `f64–f99` despite 2.8M DMG.
  - **AFTER result:** `280` DOM movers; **unclipped full-viewport 4-wall bouncing & colliding paper swarm** fills `f15–f95` with razor-sharp dark-ink die-cut shapes, warm cream `#FFF8E4` torn card shards with pips, and overhead warm-sepia lifted shadows (`source-in` uniformly tinted, zero cream shadow bleed or WebGL2 halos). `--twice` confirmed repeatable to the eye (`largest diff 16px` on ambient rig).
  - **`--reduced` result:** Zero chaotic particle canvas (`dopamine-max-canvas` unmounted), zero screen shake, crisp static `COSMIC RAINBOW 2.8M DMG` callouts held cleanly `f4–f74` and faded by `f99`.
- **`vfx-weapon-variety-a` (Glass Sword TL / Piñata TR / Flint Spark BL / Ice Block BR):**
  - Restored Glass Sword's crisp diagonal katana card split (`f7` CSS `clipPath` halves) + angular icy blue shards & eye-glints (`f11–f27`).
  - Piñata erupts upward with curling rainbow `ribbon-curl` streamers + 3D-tumbling confetti fluttering on S-curves (`f15–f47`).
  - Flint Spark floats warm cream-haloed `flame-tongue` + two-tone paper smoke puffs above charred card fragments (`f15–f35`).
  - Ice Block bursts crisp 3-facet `ice-crystal` cutouts + 6-point snowflakes drifting outward (`f27–f63`) with fixed 6-spike frost hex overlay.
- **`vfx-weapon-variety-b` (Prismatic Ray TL / Chaos Shard TR / Fortune's Favor BL / Devil's Bargain BR):**
  - Fixed BEFORE's `POP-OUT` defect at `f12` on `dopamine-destruct-prism-vaporise>div` → **0 machine hints (`_None._`)**, DOM movers `225 → 168`.
  - Prismatic Ray fans a 6-ray rainbow `prism-split` triangle refraction cone (`f15–f39`); Chaos Shard fires 3-lane jagged `lightning-seg` + `bolt-chevron` jolts (`f19–f43`); Fortune's Favor cascades 3D-flipping gold coins + `crown-chip` sparks (`f19–f43`); Devil's Bargain orbits crimson `rune` + `flame-tongue` strips in a twin-arm vortex (`f27–f63`).
