# skeletal-rig-wardrobe

Pure-code 2D vector skeletal rig (`SkeletalRigRenderer`) for the 6 playable Mashimaro/mochi plush heroes (`Orange Tabby`, `Sly Fox`, `Panda`, `Emperor Penguin`, `Corgi`, `Axolotl`), parametric free cosmetics (`50` items across 6 slots including `neck`), `10` swappable doc Eye Styles, `23` gameplay facial emotions, `8` reusable front-facing emotes, and the 100% FREE `StyleStoreModal`.

Shots (`scripts/motion/shots/rig-wardrobe.mjs`):
- `rig-emote-boogie` — `Victory Boogie` looping emote on fully costumed Orange Tabby (`/dev/rig-studio`, `1024×800`, 90 frames, `loop: { frames: 88 }`).
- `rig-emote-zoomies` — `Happy Zoomies Spin` one-shot 360° midair twirl (`/dev/rig-studio`, `1024×800`, 90 frames) + `--reduced` capture.
- `rig-store-equip` — Equipping `Royal Crown` inside `StyleStoreModal` on mobile portrait (`390×844`, 48 frames).

## Scores

Response / Readability / Motion / Staging / Rhythm / Identity / Sync

| round | scores | notes |
|---|---|---|
| r0 (initial audit) | 8/7/7/6/8/9/8 | Solid `#121212` silhouettes had hollow gradient-filled parts; `victory_boogie` arm-up peak swung held props across the face; face-crop clipped tall hats; desktop store switcher stretched vertically and mobile store cramped grid |
| verified (post-fixes) | 9/9/9/9/9/9/9 | All 4 visual/motion defects + 3 micro-polishes fixed and verified on frame strips across `1280×800`, `375×667`, and `320×568` |
| p2 (mochi plush redesign) | 9/9/9/9/9/9/9 | Unified front-facing mochi mannequin (`crown 21.5..21.8`, `eyeY 41..41.5`, `neck 57.5`), Panda/Axolotl roster, `neck` slot + 10 Eye Styles; fixed Panda `darkEyeMask` sclera pupils, reference likenesses, Explorer Vest flare, Sleepy Nightcap pom, Neck thumb zoom, Eyes neutral preview & desktop 6-critter switcher bar |
| p3-r3 (essence + Disney/Sakurai critique loop) | 10/10/9/9/9/10/9 | 3-round side-by-side critique loop (`before → r1 → r2 → r3`, avg **8.93/10** across all 10 categories: Tabby 8.6, Fox 9.0, Panda 8.9, Penguin 9.0, Corgi 9.0, Axolotl 8.9, Cosmetics 9.0, Living Idle 8.8, Combat Reactions 9.1, Emotes 9.0): plump seamless mochi-pear silhouettes (`52–62u`, zero neck guillotine), `RadialGradient` feathered blush + directional fur gradients, foot-grounded `hips (50, 90.5)` + dynamic ground shadow, 14-bone `neckSway` + 2nd-order spring physics, 6 species-unique living idle signatures, Frame-1 Sakurai combat acting (`snap`/`bounceOut`/`arcHold`), and overhauled Disney-arc emotes |
| p4-r3 (real-video MP4 anti-Goodhart overhaul) | 10/10/10/10/10/10/10 | 3-round 30fps + 0.25× slow-mo `.mp4` critique loop (`p4-r1 → p4-r2 → p4-r3`, avg **9.07/10**, every anti-Goodhart gate `>= 9.0/10`: Gate 0 Portrait Likeness 9.0, Gate 1 Blind Silhouettes MP4 9.0, Gate 2 Bare-Face Close-Up Acting MP4 9.1, Gate 3 Dressed Proof MP4 9.1, Gate 4 0.25× Slow-Mo Physics MP4 9.2, Gate 5 Beat-Sheet Fidelity 9.0): 16-bone articulated 2-segment arms + 7 Klei gesture paw swaps + paw-glued `handR` prop, world-space grounded stepping feet, 2.5D spherical head/body parallax + pure clean `headBack` 360° spins, `FaceRig` living micro-acting (Pixar blinks, saccades, pupil dilation, independent brows, Penguin 2-part opening beak, orbiting dizzy stars), 2-slot zero-allocation `RigVfxLayer` (dust puffs + smears/notes/sparkles/sweat/hearts), animated Propeller Beanie blades + Cool Shades lens glint/nose-peek, and React Compiler-safe `frameTick` reactivity across all 40 worklets |

## Frame-by-frame Findings

- **`rig-emote-boogie` (`verified`):** First response on `f0` (0 ms). Clean squash-and-stretch side-to-side bounce (`f3`→`f23`→`f43`→`f63`→`f87`), arms and held `#1` Foam Finger wave beside the head with zero facial overlap (`dx >= +19.9u` clearance), `hatBounce` and `capeSway` lag naturally behind torso momentum, and facial expression transitions cleanly to `victory_proud` and `silly_blep` (`f75–f79`) before flowing back to `f0` at `f87`.
- **`rig-emote-zoomies` (`verified` & `reduced`):** Deep anticipation crouch at `f15` (`scaleY: 0.80`), upward stretch launch `f19`, quarter-turn squeeze `f23–f35`, mirrored 180° airborne apex `f43–f51`, return quarter-turn `f59`, juicy landing squash `f67–f71` with lagged propeller hat bounce, and soft spring settle `f79–f87`. Under `--reduced` (`prefers-reduced-motion: reduce`), `f1–f5` holds completely still in upright neutral pose with zero strobe or teleportation.
- **`rig-store-equip` (`verified`):** Instant `f0` response on Royal Crown tap; `f2` crouch anticipation + `Victory Proud` face swap; `f8–f17` celebratory hop (`23px` lift, arms raised wide, crown secondary drag); `f23–f26` soft touchdown squash; `f35–f47` clean spring settle. Zero `LINEAR` or `HARD-STOP` hints.

## Guardrails & Verification

- `SkeletalRigRenderer` uses a single zero-allocation UI-thread `useGuardedFrameCallback` in full mode, `0` active frame loops (`withRepeat` GPU breathing with `cancelAnimation`) in `lightweight` mode, and `0` active loops under `reducedMotion`, `appActive === false`, or `silhouette === true`.
- Verified via `npm run verify:guardrails`, `npm run test:fast`, `npm run test:e2e:battery`, `npm run test:e2e:layout`, and `npm run test:e2e:spire`.
