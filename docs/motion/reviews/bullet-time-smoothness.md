# Motion review: bullet-time that never shivers

**Surfaces:** `killcam-finisher`, `dopamine-max-board-vfx`
**Shots:** `lab-finisher` (new), `tarantino-win-bounce`, `tarantino-loss`, `dopamine-hyper-cascade`. All captured with `--gpu`: without it a headless capture shows only the Canvas2D fallback (480 pieces), not what players see.

## The complaint
In slow motion some pieces jitter back and forth while they travel the way they should.

## Cause (measured)
Bullet-time shrinks the engine's `dt` to a tenth. Three things did not shrink with it:
1. **Collisions moved positions, per frame.** Each overlapping pair was pushed apart by 42% of its overlap every frame. At 0.1x that shove is bigger than a frame of flight, so in a crowd 26.9% of moves pointed backwards (22-55% for the whip-snap weapons). With collisions off: 0.14%.
2. **Some flight paths braked per frame** (`vx *= 0.88`): ten times too hard at 0.1x, so pieces stalled in a pile.
3. **Time came back in one frame**, a 10x jump at the end of the hold.

## Change
- Collisions change velocity only, scaled by `dt`: one ricochet, then a 200 ms cooldown; pairs that still overlap steer apart. A burst ignores itself for its first 15 ms.
- Every per-frame constant is `Math.pow(c, dtFrames)`. Pieces that point along their flight turn toward a new heading instead of snapping to it.
- `releaseBulletTime`: time winds up over the last `SLOWMO_RELEASE_MS`, which was already in the hold. No time added.
- New on a finishing blow only: up to 7 torn card pieces sail toward the camera, growing, their shadows dropping away.
- The web loop steps on the display's frame timestamp, not on `performance.now()`.

## Rounds
- **before:** `lab-finisher` f140-f260, gems and leaves sit in one pile, bottom left; frozen to f277, then a lurch by f280.
- **r1:** no shiver, but the collisions were too soft and bursts stayed stacked; the camera pieces came off one card and flew in parallel.
- **r2:** stiffer separation (stacking 3.66 -> 1.89; it was 0.42 before) and camera pieces picked across cards and directions. `lab-finisher` f180-f260 the same gems fan across the bottom row; pieces speed up from f271 as the bars open. `tarantino-loss`: the crescents fan out where they sat in a pile.
- **Cut:** a light sweep over the paper. It bleached the red diamond on cream.
- **Reduced:** no particles, banner kept.

## Numbers
| | before | after |
|---|---|---|
| Backwards moves at 0.1x (8 weapons, 1M damage) | 30.5% | 0.15% |
| Backwards moves at full speed (same) | 9.5% | 4.3% |
| Physics per step at 0.1x (10 weapons, Jest) | 0.85-0.89 ms | 0.60-0.61 ms |
| Physics per step at full speed (same) | 1.01-1.10 ms | 0.63-0.67 ms |

`__tests__/bulletTimeSmoothness.test.ts` holds every weapon to 1% backwards moves, and its spread at 0.1x to 0.85-1.15 of full speed.

## Scores (response / readability / motion / staging / rhythm / identity / sync)
`8/7/5/7/6/9/8` -> `8/8/9/8/9/9/8`

Not watched: iOS and Android. Native has its own particle pool with no collisions, so this cause does not exist there; it got the same release, by code only.
