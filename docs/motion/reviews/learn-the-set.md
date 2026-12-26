# Motion review: learning the Set

**Surfaces:** `lab-demo`, `lab-learn`, `lab-lesson`, `lab-shop-guide`
**Shots:** `lab-demo-goal`, `lab-learn-miss`, `lab-lesson`, `lab-lesson-examples`, `lab-quiz`, `lab-shop-guide`, `spotlight-menu`
**Tokens:** `MS.feedback`, `MS.move`, `EASE.ui`, `EASE.enter`, `EASE.exitSoft`, `SPRING.snappy`, `SPRING.lively`, `STAGGER.item`, `STAGGER.word`, `SCALE.windup`, `SCALE.reward`, `exitMs`

**Goal:** the player reads one thing at a time: what I picked, what it was, what comes next. Only `lab-demo-goal` and `spotlight-menu` existed before; the other surfaces are new, so their first round is the baseline.

| Round | What the frames showed | Change |
|---|---|---|
| `lab-demo-goal` before | The tick and the next order arrive on f7, under the burst: nothing says why it was a Set | The row holds the Set check ("Different" ✓) through the burst (f4 to f98), then the goals come back with the tick |
| `lab-learn-miss` r1 | The note blinks out on f80, at full size | It leaves in `exitMs(MS.feedback)`, a fade and a small step back, while the new pick's marks land |
| `lab-lesson` r1 | The whole page is there on f0, three examples at once: nothing says where to look | The examples come in order (f1, f13, f25), `STAGGER.word` x 2 apart: the same, different, not a Set |
| `lab-shop-guide` r1 | The purchase and the scroll to Roll are on the same frame: the card is gone before it is yours | The guide waits 650 ms (`restMs`): "Yours" and the coins counting down are seen, then the light moves |
| `lab-shop-guide` r3 | Tried: a gliding scroll on the web and the same wait after Roll. The words changed 18 frames before the light did, and the light stayed on the old place of the Roll button | Both taken out (r4). On the web the page still jumps to the next step under the dark layer; on a phone it scrolls |

**Meant:** the still stretches (`DEAD-STRETCH`) are reading time: nothing moves while somebody reads why.
**Reduced motion:** no travel, no scale, no stagger; the marks, colors, answers and the wait after a purchase are the same.

**Scores** (response / readability / motion / staging / rhythm / identity / sync), last round: demo 9/9/8/9/8/9/8 · miss 9/9/8/9/8/8/8 · lesson and quiz 9/9/8/9/9/8/8 · Shop guide 9/9/7/8/8/8/8. The 7 is the web's jump to the next step.

## v0.1.479: longer ticks, a quiz that climbs, a Shop that says what it is

Asked for by a player: the ticks after a two-trait Set went away before they could be read.

| Shot | What the frames showed | Change |
|---|---|---|
| `lab-demo-goal` before | The ticks leave on f99 (1584 ms), but the big number covers the board until f71: 0.45 s to read them | `DEMO_TICKS_MS` 3000: `lab-demo-both` holds them to f193 (3088 ms), 1.6 s of it after the last piece of paper has gone. The page turn after a lesson's last Set waits for them too |
| `lab-quiz-four` r1 | Four ticks come down the list (f4, f8, f12, f18), the bomb is full by f8, then nothing moves | Kept. Reading time grows with the traits (`readMs`: 1400 + 700 for each) |
| `lab-shop-guide` r1 | "Yours" and the coins are seen to f40, the light goes to the bought card on f41, then waits for the player | Kept. The jump to Roll on the web is the one from before |

**Reduced motion:** the same reading times, no travel and no stagger.
**Scores:** demo 9/9/8/9/9/9/8 · quiz 9/9/8/9/9/8/8 · Shop guide 9/9/7/9/8/8/8 (the 7 is still the web's jump).

## v0.1.480: from one question to the next

| Shot | What the frames showed | Change |
|---|---|---|
| `lab-quiz-turn` before | The old cards are gone on f0 and the table is bare; the lines of the next question are there before its cards; cards and bar jump up when a question has more lines | The page leaves together in `exitMs(MS.quick)` (f1 to f7, ease-in), the cards are dealt (f8, f12, f16), then the lines come one after the other from f20. Room for the most lines is kept from the start, so nothing jumps |
| `lab-quiz-four` r1 | Four ticks down the list, f0, f7, f13, f18 | Kept. It no longer goes on by itself |

**Reduced motion:** the same fades, no travel, no stagger.
**Scores:** quiz 9/9/9/9/9/8/8.
