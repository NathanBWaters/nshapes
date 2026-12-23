# Motion Review: Feedback Sweep Visual FX (v0.1.462)

Captured & verified before (`before`) and after (`r1`, plus `--reduced`) via `npm run motion:capture` on `/dev/fx` (`http://localhost:8145`).

## 1. Fortune's Favor (`gold-fountain`) — `vfx-weapon-variety-b` & `fx-blast-cascade`
- **Feedback:** *"There are these like arches that need to be animated. They just kind of stick out for a bit and not really moving those like yellow arches."*
- **Before (`before` f19–f39):** `pop` reached `1.0` in ~80 ms, leaving two static quadratic yellow arches sticking out to the left and right of the coin starburst for ~74% of the effect.
- **After (`r1` f19–f36):** Replaced static arches with animated traveling golden fountain arcs (`tailU..headU` chasing along `SCRATCH_POLY_PTS`) plus 3 riding coin/glint droplets per side (`t = 0..1`), zero heap allocations.
- **Rubric (`before → r1`):** Response `9→9` · Readability `7→9` · Motion `5→9` · Staging `8→9` · Rhythm `7→9` · Identity `8→9` · Sync `9→9`.

## 2. Link Chain Burst (`link_burst` / `chain-harpoon`) — `fx:link_burst`
- **Feedback:** *"It doesn't stay as long on board as others. Feels weak"* (`fx_too_subtle`).
- **Before (`before` f8–f21):** `EVENT_FX.link_burst` lacked `damage`, so `isZeroDamageSpawn` clamped `ttlMs` to `180 ms` (signature) / `210 ms` (particles) and suppressed the belt tether; by `f20` (`320 ms`) the chain and particles were completely gone.
- **After (`r1` f8–f45):** `DopamineMaxLayer` supplies `Math.max(beat.damage, beat.event.amount ?? 0, 24)` on `link_burst`, `chain-harpoon` gets a `440 ms` floor with crackling electric arc + chunkier `8.2 px` paper-inked links + endpoint starbursts + shock rings, and `eventProfiles.ts` switches `link_burst` from `'implode-burst'` to `'radial'` (`720 ms` TTL, `1.30` intensity, `whip-snap`).
- **Rubric (`before → r1`):** Response `9→9` · Readability `6→9` · Motion `6→9` · Staging `6→9` · Rhythm `4→9` · Identity `6→9` · Sync `8→9`.

## 3. Blast Powder (`blast-powder` / `shatter-blast` / `blast-crater`) — `fx-blast-cascade` & `--reduced`
- **Feedback:** *"I'm interested in seeing the bomb, the bomb exploding, and the cards shattering across the screen."*
- **Before (`before` f7–f35):** `BLAST_POP.stampMs` (`175 ms`) and `burstLeadMs` (`48 ms`) flashed the bomb for only 3 frames before detonation; `shatter-blast` quarters traveled ~90 px and `CARD_SHARD_CFG['shatter-blast']` had `0` bounces.
- **After (`r1` f7–f55):** `BLAST_POP.stampMs` raised to `250 ms` (`burstLeadMs: 80 ms`), `blast-crater` draws a pulsing comic iron bomb + lit spark (`t < 0.20`) before erupting an expanding blast shockwave ring (`t = 0.08..0.86`), `shatter-blast` quad scatter widened (`[-148..156]`), and `CARD_SHARD_CFG['shatter-blast']` upgraded to `[7, 1, 0.25, 2]` with `1.52×` speed and `FLAG_EDGE_BOUNCE` so torn cardstock shards fly and ricochet across the screen. `--reduced` stays calm (`f1→f8`, zero shake/particles).
- **Rubric (`before → r1`):** Response `9→9` · Readability `7→9` · Motion `7→9` · Staging `7→9` · Rhythm `7→9` · Identity `7→9` · Sync `9→9`.

## 4. Fire Ignition & Burn (`fire` / `inferno-wave`) — `fx-fire-cascade` & `FxPreviewStage`
- **Feedback:** *"Very little difference between 10 and 10000 damage."*
- **Before (`before`):** `board_fx:fire` in `FxPreviewStage` emitted only `fire` (`beat.damage = 0` in `script.ts`), triggering `isZeroDamageSpawn` (`isIgnitionSpark: true`, `180 ms`) regardless of `30` vs `10,000` damage; and `inferno-wave` clamped `sig.intensity` at `Math.min(1.4, sig.intensity)`.
- **After (`r1`):** `buildShowcaseEvents` emits `fire` + `'Burn'` `hit` with `previewDamage` (`30`..`10,000`), and `inferno-wave` scales `sig.intensity` cleanly from `1.24` (`10–30` dmg) to `2.34` (`10,000` dmg) with `3→6` spiraling thermal sparks.
- **Rubric (`before → r1`):** Response `9→9` · Readability `6→9` · Motion `8→9` · Staging `7→9` · Rhythm `8→9` · Identity `8→9` · Sync `9→9`.
