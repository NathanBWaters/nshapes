# Motion review: Summit Peak header, backpack and base camp

- **Area:** `src/lab/LabFightHud.tsx`, `src/lab/LabBuildDrawer.tsx`, `src/lab/LabSetupScreen.tsx`, `src/lab/LabTreasureChestModal.tsx`
- **Shots:** `lab-set`, `lab-build-open`, `lab-pick-hero`, `lab-chest-reveal` (`before` is v0.1.463; `r1`, `r2`, `reduced`)
- **Tokens:** `MS.feedback`, `EASE.enter`, `SPRING.lively`, `SPRING.snappy`, `SPRING.playful`, `SCALE.reward`, `SCALE.windup`, and the shared `useModalMotion`

## Briefs

1. **A Set (`lab-set`).** One number adds up between the two fighters, and jumps on each step of the chain. The gear that caused the step hops on the same frame. Nothing else in the header moves.
2. **The backpack (`lab-build-open`).** Same enter and exit as every other sheet.
3. **A new hero (`lab-pick-hero`).** They drop the last bit onto the snow and settle, feet first.

## Rounds

| Round | What the frames showed | Change |
|---|---|---|
| `before` | The chain was told three times at once (step card, damage pill, scrolling step list) in a 90 px block over the board. The new hero swapped in place on f0. | New header: one sum (12 on f6, 19 on f18, 41 on f30), on the frames of the hits. |
| `r1` | f30–f66: the foe's hit number covers the coins at the right end of the sum. `lab-pick-hero` f0–f5: the hero is just there. `lab-build-open`: in place by f8, gone by f47; the reported dead stretch f10–f39 is the shot holding the sheet open. | The sum moved to the hero's side. `HeroLands`: 14% drop with a stretch, `SPRING.playful`, from the feet. |
| `r2` | f30 and f48: the sum is whole next to the "22". The hero falls f0–f7, squashes on f8–f11, rests by f15. The HARD-STOP hints on f32 are the creature's own cheer, cut off by the end of the shot. | Accepted. |
| `r3` | The same landing, now drawn after the tap's own paint (`useDeferredValue`), and only the two changed faces redraw: 499 ms to paint on a 4× slowed phone became about 48 ms. | Accepted. |

**Reduced motion:** the sum changes without a jump, gear shows its colour without a hop, the hero is simply there, the backpack and the chest fade.

**Scores** (response / readability / motion / staging / rhythm / identity / sync): `lab-set` 9/4/7/5/7/7/9 → 9/8/8/9/8/9/9 · `lab-build-open` 8/5/7/7/8/6/8 → 9/9/8/9/8/8/8 · `lab-pick-hero` 6/7/3/6/5/6/8 → 9/9/9/9/8/9/8
