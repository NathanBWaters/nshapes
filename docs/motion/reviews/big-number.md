# Motion review: the Set's big number

- **Area:** `src/lab/LabBigNumber.tsx`, `src/lab/bigNumber.ts`, wired in `src/lab/LabMode.tsx`; the old total left `src/lab/LabFightHud.tsx`
- **Shots:** `lab-big-number` (593 damage in 11 steps), `lab-set`, `lab-finisher`. `before` is v0.1.473 (`lab-set`, `lab-finisher`); then `r1`, `r2`, `r3`, `reduced`
- **Tokens:** `BIG_NUMBER`, `SPRING.lively`, `SPRING.playful`, `SPRING.snappy`, `EASE.enter`, `EASE.impact`, `EASE.exit`

## Brief

- **Goal:** for the seconds a chain plays, the player watches one number grow, and knows from its size and colour whether the build works.
- **Hero:** the number. Gear hops, scraps and the foe's hit stamps are support. The total is told nowhere else.
- **Where:** the middle of the board. The eyes are there already, and nobody looks for a Set while the board is full of scraps.
- **A hit:** on its own frame the number rolls up in 5 ticks of 24 ms, is thrown to 1.13 to 1.42 by what the hit was worth, rattles for 7 frames and settles bigger than before.
- **Colour:** share of the foe's health, at 8, 15, 25 and 40%. Measured on 5,587 Sets of 150 bot climbs: median 15%, one in four 23%, one in twenty 40%. In a party, your share of the foe.
- **The end:** thrown to 1.45 in 3 frames, down in 4, flat on the board (12% wide, 16% low), then the rattle, the board's shake and `multSlam` together.
- **After:** 620 ms (820 when hot, 420 at 2x), then 15 frames up to the "last Set" chip. A touch on the board sends it off at once; it never takes a touch.
- **Finishing blow:** stays above the dimmed slow motion, drifting 7%, and makes way for the banner.
- **Reduced motion, or Effects off:** the total fades in, stands still, fades out. Screen shake off: no rattle, no board shake.

## Rounds

| Round | What the frames showed | Change |
|---|---|---|
| `before` | The total is a 28 px pill between the fighters, half covered by the foe's hit stamps (f29 to f65). The board, where all of it happens, says nothing. | The number, in the middle of the board. The pill is gone. |
| `r1` | f41, f69: a cold number is the size of the scraps around it and drowns. It only grew when its colour changed. `lab-set` f77 to f107: still there under the treasure chest. | A paper sunburst behind it at every heat. Size follows the share, so every hit makes it bigger. It leaves when the chest comes. |
| `r2` | Reads at any moment. Slam f156, held to f159, flat on f162. But the board shook and `multSlam` sounded on the way up. Four digits thrown to 1.45 would leave a phone. The number stood still for 40 frames of slow motion. | Shake and sound wait for the landing (cue f161.6, picture f162). The throw is capped by the board's width. The drift. Bigger on a big board. |
| `r3` | All of it holds. The `POP-IN` hint on f6 is the number arriving on the frame of the first hit, on purpose. | Accepted. |

**Scores** (response / readability / motion / staging / rhythm / identity / sync): `before` 8/4/6/4/7/5/8, `r1` 9/6/8/7/8/8/7, `r3` 9/9/9/9/9/9/9

Not seen: a real phone. The numerals use `AvenirNext-Heavy` on iOS and `sans-serif-black` on Android.
