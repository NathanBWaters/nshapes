# Motion Review: `map-ufo-transit`

## Brief

```
SURFACE   map-ufo-transit · shot map-ufo-transit · seen crossing every world & on station tap

GOAL      Make crossing between each of the 5 alien-story worlds feel like a
          badass Paper Mario / Disney set-piece using four bespoke papercraft
          transit machines (Boost Launchpad, Board UFO Saucer, Hyper-Teleporter,
          Citadel Warp-Cannon). Tapping any unlocked station — or crossing into
          a new world during catch-up — launches the hero across the biome seam
          and glides the camera onto the destination world.

REFERENCE Paper Mario travel contraptions + Disney anticipation, curved arcs,
          banking/tilt follow-through, and eased arrival shockwaves.

HERO      The fighter beaming into the hovering papercraft UFO saucer, banking
          on a sweeping S-arc over the "S.S. GALAXY NOGGIN" entrance plaque,
          and landing cleanly onto the spaceship deck.

POSES     f0    Tap lands on "BOARD UFO SAUCER" station between Crash-Site
                Woods and S.S. Galaxy Noggin (`keyFound` cue at f0.3); station
                energy halo pulses cleanly underneath the plaque.
          f3–15 Focused 86px cyan tractor beam blooms directly beneath the
                saucer; fighter hops into the beam and shrinks inside the cockpit.
          f19–47 UFO saucer lifts off with scale swell (×1 → ×1.58 → ×1),
                banking tilt (-5°…+13°), and a sweeping S-arc (52px bow) right
                across the crisp unobstructed S.S. GALAXY NOGGIN plaque while
                the camera glides 306px upward into World 3.
          f51–75 Saucer eases down to Stage 3-1; fighter drops out with an
                eased cubic-out arrival ring (`scale ×1→×12`, zero LINEAR).
          f79   Fighter settles smoothly onto Stage 3-1 beside Cinder-Dish
                (`weaponGet` cue at f79), framed by pastel cutesified bows &
                flowers below the seamless healing wave.

MOTION    fighter board:  smooth parabolic hop into station + tractor beam pull
          saucer flight:  306 px banked S-arc (bows 52 px) · 55f / 880 ms ·
                          scale ×1→×1.58→×1 · roll -5°…+13°
          tractor beam:   focused 86 px cone directly below saucer · ease-in-out
          arrival ring:   cubic ease-out (`1 - (1 - a)^3`) · 19f / 304 ms
          camera glide:   306 px vertical · 24f / 384 ms · ease-in-out

SOUND     sfx('keyFound') on launch (f0.3); sfx('weaponGet') on landing settle (f79).

BANNED    Linear arrival ring scaling, solid road line cutting through biome
          entrance plaques, oversized full-screen tractor beam, overlapping
          station hitboxes with adjacent boss/first-stage pedestals.

REDUCED   Instant 1-frame teleport from the transit station straight onto the
          destination stage (f0 response, 0 tracked movers, 0 hints, immediate
          `weaponGet` confirmation at f0.3).

CHECK     first change f0 · 0 LINEAR hints on transit/arrival rings · unobstructed
          biome plaque · clean banked S-arc over the border · --reduced has 0
          movers & 0 hints · all seven scores 9+.
```

## Rounds

### Round 1 (`r1`)
- **Built:** Four bespoke die-cut papercraft transit stations (`WorldTransitDevice.tsx`) placed cleanly via `mapLayoutGeometry.ts` (`MAP_TRANSIT_BELOW_CLEARANCE = 224`, `MAP_TRANSIT_TO_BANNER_SEAM = 68`) with 4 distinct animation styles (`spring_launch`, `saucer_beam`, `stargate_warp`, `citadel_cannon`), split per-biome paved roads + glowing dashed inter-world warp conduits, and interactive tap-to-ride + automatic catch-up crossings.
- **Report & Frame Findings:**
  1. **Road sliced across Biome Title Cards (`S.S. G[ROAD]AXY NOGGIN`):** Solid road path rendered at a higher layer than the biome header. Fix: split `bannerFloatBand` cleanly above the road SVG (`zIndex: 6`) and terminate each biome's solid road at its last stage, routing a glowing dashed conduit through the Transit Station instead.
  2. **`LINEAR f54` on `arrivalBurstStyle`:** Linear interpolation (`0.25 + a * 1.95`) triggered a motion-loop `LINEAR` hint. Fix: cubic ease-out `1 - (1 - a)^3`.
  3. **Tall tractor beam column:** `height: 150` extended too far below the saucer onto Stage 2-10. Fix: tighten to a focused `86px` cone right under the saucer.
  4. **`r1-reduced` `f69` jump:** Unrevealed side branch `1-4D` auto-arrival fired mid-capture on `dev/adventure`. Fix: add `?revealed=true` dev query option for clean isolated motion captures.
- **Scores:** `8/7/7/6/8/9/8`

### Round 2 (`r2`)
- **Report & Frame Findings:**
  - Zero `LINEAR` hints on any transit/arrival element; crisp unobstructed `S.S. GALAXY NOGGIN` plaque above the glowing dashed warp track; sleek `86px` cyan tractor beam; smooth `52px`-bowed banked S-arc (`-5°…+13°`) right onto Stage 3-1; `--reduced` produced **0 tracked movers & 0 hints** (`weaponGet` at `f0.3`).
  - Minor visual seam spotted on the World 3 gloom wave (`gloomTintEdge` + overlapping `waveRibbon`).
- **Scores:** `9/9/9/9/9/10/9`

### Round 3 (`r3` — accepted)
- **Changes:** Unified `AlienGloomCurtain` wash + flush `waveRibbon` (`bottom: -36`) eliminating the gloom border seam visible above Stage 3-1 on arrival.
- **Report & Frame Verdict:**
  - `r3`: **f0** response (0 ms); `keyFound` at `f0.3`, `weaponGet` at `f79`; `#map-transit-flying-saucer` sweeps a 306px banked S-arc (`52px` bow, `-5°…13°` roll, `×1→×1.58→×1` swell) across `55f/880ms`; arrival ring eases out smoothly (`0` transit `LINEAR` hints); seamless gloom veil above the healed Stage 3-1 deck.
  - `r3-reduced`: **f0** instant settle, **0 tracked movers**, **0 hints** (`_None._`).
- **Final Scores:** `10/10/9/10/9/10/9`
