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

# Second pass (v0.1.475): who did it, what it raised, and spikes with some life

- **Area:** `LabCombo.tsx`, `combo.ts`, `growth.ts`, `LabBigBurst.tsx`, `LabGrowthStrip.tsx`; the step ticker left `LabFightHud.tsx`
- **Shots:** `lab-big-number`, `lab-combo` (19 steps, 10 items, 5 stats), `lab-finisher`, `lab-growth` (the Shop). `before` is v0.1.474
- **Tokens:** `COMBO`, `BIG_BURST`, `GROWTH`

## Brief

- **Problem:** which item did what was told by a small ticker over the gear, under the scraps. Nobody could read it. Stats that went up were not told at all.
- **Above the number, who did it:** an item flies out from behind the numerals to its own seat, big, with its "+44"; then it stays, small, with its sum. One seat each, in order, so the finished Set reads back like a sentence. Measured on 180 bot climbs: 6 different items on a normal Set, 11 on one in ten, 21 at most. So one row up to 6, two up to 12, then three.
- **Below the number, what you keep:** coins and stats bubble up as tags; a stat raised again swells its own tag.
- **Behind the number, the spikes:** uneven hand-cut rays in the color of the item that just went off, redrawn like stop-motion paper, wilder with heat and with every step, thrown out on the slam.
- **In the Shop:** first the coins, then each stat hops and counts from what it was to what it is. Once: coming back from the Evolve screen does not play it again.
- **Reduced motion:** all of it is simply there. On a finishing blow the seats stay away, because the banner is up at once in the same place.

## Rounds

| Round | What the frames showed | Change |
|---|---|---|
| `r1` | f139, f159: the lower row sits under the numerals and hides the sums of the row above. | Room under each row for its sums; the block starts higher. |
| `r2` | f14 to f269 of `lab-combo` can be followed item by item. Under the number, tags pushed their neighbours at 1.3. | Tags swell to 1.18. |
| `lab-growth r1` | f3 to f11: an empty panel while the coins count, which reads as broken. | The old numbers are there from the first frame; only the change moves. |
| sizes | 320 wide: the last tags left the screen. On its side: the top row was cut. | Seats fit the room there is; smaller tags on a narrow board. |

**Scores** (response / readability / motion / staging / rhythm / identity / sync): `before` 9/5/8/6/8/7/9, `r2` 9/8/9/9/8/9/9; `lab-growth` 8/9/8/9/8/8/8

Not seen: a real phone.

# Third pass (v0.1.490): the sum is told, not only its answer

- **Area:** `story.ts`, `stepSound.ts`, `combo.ts`, `LabCombo.tsx`, `LabBigNumber.tsx`, `labDopamine.ts`, the parts written down in `engine.ts`
- **Shots:** `lab-set`, `lab-combo`, `lab-big-number`, `lab-finisher`. `before` is v0.1.489. All shots now look for a real Set by themselves (`findLabSet`): two of them had been filming a wrong pick
- **Tokens:** `COMBO`, `BIG_NUMBER.priceTo`

## Brief

- **Problem:** the first hit arrived as one number (676). Spots, traits, hero, glass, crit, a dozen items and the foe were all inside it, and none was shown. Counted with `npm run audit:story` over 261 heroes, weapons, unions, items and deck cards: 88 never had a seat, 101 changed the number unseen, 16 went off without a word.
- **Goal:** the player can read the Set back as a sum: 12, +16, +232, 3 traits ×2, ×1.3, 676.
- **Order:** what is added, what is taken (red, the number shrinks to 0.84 and counts down), traits, gifts, Crit, the foe.
- **The foe is hit once,** by all of it, on the last beat. Until then its health, its stamp, the shake and the scraps wait.
- **A beat** is 144 ms at first, 84 at the least (84 and 48 at 2x). The limits for a whole chain (3.4 s and 1.85 s) stay.
- **Reduced motion:** all seats at once, with what each did.

## Rounds

| Round | What the frames showed | Change |
|---|---|---|
| `before` | `lab-combo` f8: 433 on its way to 676 beside one pair of swords marked +676. No reason given. | Parts, beats, seats. |
| `r1` | f9 to f49 reads as a sum. But "+1 Link" on the last seat was cut by the edge, items that dealt nothing had an empty seat, and a step without damage threw as many scraps as a hit. | The word slides inward; a tick, or what it did, under every seat; 0.4 of the scraps when nothing was hit. |
| `r2` | `lab-big-number` f53 and f59: the whole word is on the board. `lab-finisher` f38: -50% in red, 27 down to 19. | Accepted. |

A Set takes 17 to 21 frames longer than before (`lab-set` 93 to 112, `lab-combo` 194 to 211, `lab-big-number` 106 to 127), all of it reasons.

Not seen: a real phone. The sounds were checked for their frames and their cues, not by ear.
