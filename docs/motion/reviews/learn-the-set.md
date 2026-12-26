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
