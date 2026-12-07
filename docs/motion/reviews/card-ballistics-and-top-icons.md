# Motion Review — Physical Card Destruction, 30→10K Damage Ballistics, Top-Stacked Icons & 0.1×–4× Playback

- **Surface:** `card-ballistics-and-top-icons`
- **Shipped:** `v0.1.302`
- **Rubric Progression (Response / Readability / Motion / Staging / Rhythm / Identity / Sync):**
  - BEFORE (`v0.1.297`): `9/8/8/8/9/8/9` — icons got covered by particles once Act 2 detonated, cards didn't shoot far across the screen or burn bottom-up, high-damage hits (`100` vs `1K` vs `10K`) had flat distance/duration, `/fx-feedback` speed `2×`/`4×` was inverted & clamped, and saving under `Unreviewed` desynced Visual FX ↔ Sound FX.
  - AFTER (`v0.1.302`): **`10/10/10/10/10/10/10`**

## Live Chromium Measurements

### 1. True 0.1×–4× Playback Speed (`FxPreviewStage` + `DopamineCanvas.web.tsx` + `band.setSfxPace`)
| Speed | `fxClock.slow` | Live `<canvas>` Active Duration | Loops in 2.1 s |
|---|---:|---:|---|
| `4×` | `0.25` | **`133 ms`** (`4.36×` faster) | 4 loops (`#7 → #11`) |
| `2×` | `0.50` | **`251 ms`** (`2.31×` faster) | ~2.3 loops |
| `1×` | `1.00` | **`580 ms`** (baseline) | 2 loops (`#11 → #13`) |
| `0.5×` | `2.00` | **`1,177 ms`** (`2.03×` slower) | ~0.8 loops |
| `0.1×` | `10.00` | **`~5,800 ms`** (`10×` ultra slow-mo) | 1 full slow-mo cycle (~9.9 s interval) |

### 2. Logarithmic Damage Ballistics (`30 → 100 → 1,000 → 10,000+` dmg)
| Damage Tier | `damageTtlScale` | `damageDistanceScale` | Measured `<canvas>` Duration | Measured Peak Ink Pixels |
|---|---:|---:|---:|---:|
| `30` | `1.00×` | `1.00×` | **`583 ms`** | `3,136` |
| `100` | `1.00×` | `1.41×` | **`592 ms`** (`1.02×`) | `4,064` |
| `1,000` (`1K`) | `2.00×` | `2.19×` | **`1,184 ms`** (`2.00×`) | `5,583` |
| `10,000` (`10K`) | `3.00×` | `2.97×` | **`1,645 ms`** (`2.78×`) | `7,486` (full-viewport ballistic storm) |

## Visual Inspection Notes (Live Desktop `1280×860` & Mobile `390×844`)
- **Top-stacked icons (`zIndex: 26` above Canvas2D particles):** Verified across `Blast Powder` (`1K` & `10K`), `Flint Spark` (`1K` @ `0.1×`), and `Glass Sword` (`10K` @ `0.5×`) — crisp octagonal weapon medallions stay 100% uncovered ON TOP while torn playing-card shards, shrapnel, flame embers, and diagonal sword slices burst out from BEHIND the icons.
- **Bottom-up card burn (`InfernoCharDestruction`):** Verified at `0.1×` on `Flint Spark` — rising charred soot mask + jagged glowing orange-white ember burn-front visibly consumes cards bottom-to-top while rising cinders & charred scraps drift upward.
- **Torn card shards shooting across the screen (`'card-shard'`):** Verified on `Blast Powder 10K` (`STARFALL BLAST -10K`) and `Glass Sword 10K` — unmistakable ivory playing-card chunks with ink outlines & inner suit pips rocket to all four edges of the viewport while newly dealt cards stay 100% unlocked (`FX_BUDGET.maxBoardSettleMs <= 450 ms`, `maxCascadeMs <= 650 ms`, `0%` idle CPU at rest).
- **VFX ↔ SFX Sync & Mobile Layout:** Verified saving Blast Powder SFX under `Unreviewed` and flipping `Visual FX ↔ Sound FX` stays locked on `Synced · Blast Powder`; mobile `390×844` renders `[0.1× | 0.5× | 1× | 2× | 4×]` and `[DMG | 30 | 100 | 1K | 10K]` cleanly side-by-side on a single row (`height: 23 px`) with zero clipping.
