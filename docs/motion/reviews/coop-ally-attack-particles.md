# Motion review: `coop-ally-attack-particles`

- **Surface:** Co-Op teammate attack particles in the top battle stage (`src/adventure/fx/coopAllyVolley.ts`, `src/adventure/fx/CoopAllyVolleyOverlay.tsx`, `src/adventure/fx/dopamineMax/particleEngine.ts`, `src/adventure/components/CoopAllyHud.tsx`, `src/adventure/hooks/useCoopFightSync.ts`)
- **Shots:** `coop-ally-hit`, `coop-ally-rainbow`, `coop-squad-volley` (`scripts/motion/shots/coop.mjs`, route `/dev/summit?view=coop-fight` & `view=coop-fight-3p`)
- **Seen:** Constant (every teammate Set in 2P–8P Starfall Summit Co-Op)

## Brief

```
SURFACE   coop-ally-attack-particles · shots coop-ally-hit, coop-ally-rainbow, coop-squad-volley · seen constant

GOAL      When a teammate matches on their own independent board, the player sees a brisk,
          weapon/rainbow/fighter-matched stream of particles arc from THAT ally's character
          at the top stage into the enemy and chip Boss HP—leaving the local board, camera,
          and hero 100% undisturbed.

REFERENCE NShapes' own papercraft homing sparks & Comet arcs, scaled to a crisp supporting-
          cast voice strictly bounded to the top battle stage sky corridor.

HERO      Curved particle stream arcing from ally avatar shoulder (`ally:<playerId>`) to the
          enemy's left contact edge (`foeContactEdgeOf(foe)`), subordinate to local Sets.

POSES     f0   Ally hit arrives: ally avatar reacts (`throw`/`ecstatic`); Boss HP holds
               `appliedDamage` in `allyPendingDamage` so the bar waits for arrival.
          f1   Lead particle launches immediately from ally's front-upper shoulder
               (`ally.x + 0.78w, ally.y + 0.38h`); trailing particles stagger 0–44 ms.
          f5–10 Crisp weapon/rainbow/fighter papercraft shapes arc upward (20–42 px loft,
               clamped inside `[stageTopY, stageBottomY]`) across the open stage sky.
          f12  (192 ms / `MS.quick = 180 ms` lead flight): lead particle lands at foe edge;
               compact 2-tier 6-spike cut-paper contact flash (`r <= 20 px`, `180 ms`) +
               5–7 radial sparks pop ON TOP of incoming trails, Boss HP bar drops in lockstep,
               and foe plays a subtle subordinate `pain` flinch (`hitTier: 0`).
          f26+ Complete calm at rest (`isIdle() === true`, 0% Canvas2D CPU). Zero board pixels
               ever touched across f0–f56.

MOTION    - Flight: `leadFlightMs = MS.quick` (180 ms), trailing `190–232 ms`, accelerating
            impact ease (`u^1.32` in Canvas2D; `EASE.impact` in `CoopAllyVolleyOverlay`).
          - Palette & shapes: resolved via `resolveCoopAllyProfile`: explicit weapon/evo token
            encoded in `DEAL_DAMAGE.label` (`vfx:<token>`), else `isRainbow` prism/confetti,
            else ally fighter's signature passive profile.
          - Contact flash: `r <= 16–20 px`, `ALLY_VOLLEY_IMPACT_TTL_MS = MS.quick` (180 ms).

SOUND     Zero local payout/rainbow/fighter-cheer cues on remote hits.

BANNED    Any board explosions/medallions/signatures/tethers/shards on `boardRect`; screen
          shake; `MegaFlash`/`ChiaroscuroFlash`; local `MultiplierIgnition` slam; local hero
          cheers/haptics; routine `"X landed +N!"` toast spam; giant stage damage banners.

REDUCED   Zero flying travel. Boss HP drops immediately on f0; `#coop-ally-reduced-pulse`
          fades gently `0 → 0.86 → 0` over 16 frames (`STAYS` / `ReduceMotion.Never`) at the
          enemy's left contact edge.

CHECK     Zero board pixels changed; particles emerge from the specific ally's avatar at top;
          Boss HP drops & foe lightly flinches on exact `f12` arrival frame; clean `--reduced`
          pulse; repeatable `--twice`; all seven scores >= 8.
```

## Rounds & Scores (`Response / Readability / Motion / Staging / Rhythm / Identity / Sync`)

| Round | `coop-ally-hit` | `coop-ally-rainbow` | `coop-squad-volley` | Key findings & changes |
|---|---|---|---|---|
| **before** | `4/2/5/1/4/3/3` | `4/1/5/1/3/2/2` | `4/1/4/1/3/2/2` | Ally hits emitted local `hit`/`rainbow`/`rule` events: `DopamineMaxLayer` fell back to `lastLeadRectsRef` painting 3 crossed-swords medallions (`736 ms`), starbursts, and diagonal rainbow beams across the local player's live cards; viewport shook `±8–15 px` (`9–19` reversals); `ChiaroscuroFlash` darkened screen at `f19`/`f29`; `Orange Tabby` cheered (`fighter:Orange Tabby:cheer` at `f17.6`); `Fox −34` & `MEGA RAINBOW −55` piled up over ally avatars. |
| **r1** | `9/8/8/9/8/9/7` | `9/8/8/9/8/9/7` | `8/7/8/9/8/8/7` | Removed `allyHit` from `COOP_SYNC_BOSS` & routine `ally_hit` toast spam; added `<Anchor name="ally:<playerId>">` & `<Anchor name="ally">` in `CoopAllyHud`; built `coopAllyVolley.ts` + Canvas2D Stage Ally Pass (Layer 6) + `CoopAllyVolleyOverlay` + `allyPendingDamage` `f12` HP sync. Board became 100% spotless and calm (`0` sound cues, `0` shakes, `0` board stamps). Frame inspection caught 3 R2 fixes: (1) `prismatic-ray` had `profile.rainbow` overriding its cyan/magenta palette and `snowball` bubbles drew slightly large over Penguin's `×3` badge (`f13`), (2) arcs in compact 3P squads were slightly flat (`14 px` loft), (3) contact flash was drawn beneath incoming particle trails at `f12`. |
| **r2** | **`9/9/9/10/9/10/9`** | **`9/9/9/10/9/10/9`** | **`9/9/9/10/9/10/9`** | Preserved bespoke weapon palettes (blending rainbow accents when both weapon + rainbow fire), tightened chunky `bubble`/`smoke` scale (`0.76×`) & particle radius (`4.4–8.2 px`), launched from ally upper-front shoulder (`0.78w, 0.38h`) with graceful `20–42 px` upward sky arcs clearing `Fox ♥ 5/5` cleanly, and layered contact spark flash ON TOP of arriving trails (`f12`/`f22`). Verified `--reduced` (`#coop-ally-reduced-pulse` `0→0.86→0` in 16f, 0 travel) and `--twice` (seeded Canvas2D particles repeatable; only ambient idle rig jitter within real-fight tolerance). |

## Final Numbers

- **Lead flight:** `ALLY_VOLLEY_LEAD_FLIGHT_MS = MS.quick` (`180 ms`, lands on `f12`)
- **Trailing flight:** `190–232 ms`, stagger `0–44 ms`
- **Launch point:** `(ally.x + 0.78 * ally.w, ally.y + 0.38 * ally.h)`
- **Arc loft:** `clamp(dist * (0.22..0.32) + 12, 20, 42)` px upward, strictly clamped inside `[stageTopY + 5, stageBottomY - 5]`
- **Contact burst:** `r <= 16–20 px`, `ALLY_VOLLEY_IMPACT_TTL_MS = 180 ms`, 5–7 micro-sparks
- **Mount cleanup:** `ALLY_VOLLEY_LIFE_MS = 520 ms`, max `12` concurrent volleys, `0%` idle CPU
