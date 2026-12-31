# Motion review: the win screen

**Surface:** `lab-growth` · **Shots:** `lab-growth`, `lab-win-hurry` (the tap that ends it) · **Seen:** after every floor
**Tokens:** `WIN_SCREEN` in `src/utils/motion.ts` · **Timetable:** `src/lab/winShow.ts` (pictures and sounds both read it)

## Brief

- **Goal:** the player sees how much the floor really paid, and is proud of the item that did the work.
- **Three ideas:** (A) a ranked list with bars: clear, but it is a report and nothing happens in it. (B) a podium, third, second, a breath, the best one. (C) one card, "best item", alone: strong, but it does not say by how much. **B**, because it answers "which" and "by how much", and an award ceremony has its own tension.
- **Hero of each beat:** the purse, then each place, then the best item. Never two at once.

| Beat | Frames (12 coins, 3 places) | Picture | Sound |
|---|---|---|---|
| Coins | f13 to f46, one every 3 frames | each jumps out of the hero and drops into the purse; the number is exactly what has landed | `multStep`, one step up for each coin |
| Purse full | f49 | ×1.3, back on a spring | `register`, louder for a bigger purse |
| Third, second | f64, f80 | step rises, item drops 72 px in 6 frames, squashes, its number counts | `star` 1, `star` 2 |
| The breath | f88 to f110 | the lights go out, one empty place stays lit | `killCamRiser` |
| The best one | f111 | ×3 to ×1.5 in 6 frames, held 9 frames, then its size; lights on, spikes, sparks, shake, the hero jumps | `star` 3, then the weapon's own voice |
| What grew | from f150 | the box and the question come up, each number counts | `multStep` |

- **Banned:** two things landing at once, a name before its item, coins among the sparks (they belong to the purse), anything that keeps the button waiting.
- **A tap anywhere** ends the waiting: everything stands, and the best item still gets its slam.
- **Reduced motion:** the sum is there at once with the purse's sound; podium and numbers fade in with the third star.
- **Flash turned off:** the lights stay on.

## Rounds

| Round | Scores (Resp / Read / Mot / Stag / Rhy / Iden / Sync) | What the frames showed | Change |
|---|---|---|---|
| `before` | `8/6/6/5/4/5/8` | One number counts up, one box fades in, and from f50 nothing moves. The number was only the prize for the foe. | A new screen. |
| `r1` | `8/6/8/6/8/8/9` | f94: the name of the best item can be read on its step 12 frames before it lands. The hero shrinks to the smallest size on a tall phone: the fitting judged the old height of the list against the new one. | Words come with their item. Both heights are judged together. |
| `r2` | `8/8/7/7/8/8/9` | f112: the best item is at its smallest on the loudest frame. The breath is only an empty star on cream. | It hits large and is held. The lights go out. |
| `r3` | `8/8/8/9/9/9/9` | f98 to f111: one lit place in the dark, the whole screen waits for it. f112: still flattened by the squash. | Hit ×1.5, squash 0.88, and it stands on its step while it is big, so it never covers its number. |
| `r4` | `9/9/9/9/9/9/9` | f112 to f121: big, lit, readable, and the other two hop. | Accepted. |

**Meant:** the lower half of the screen is empty until f148. Whatever stood there would be read instead of the podium.

**Repeatable** (`--twice`): 13 of 198 frames differ a little (the hero's idle, a coin one frame earlier); no beat moves.

**Neighbours:** `lab-chest-reveal` shares the sparks (`LabBurstMote.tsx`) and looks as before. In a party each friend has a face, a name and a number in one row; the chart is on the end screen.
