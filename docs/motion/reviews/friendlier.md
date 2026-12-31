# Motion review: the friendlier game

**Surfaces:** `lab-growth` (the win screen), `lab-foe-in`, `lab-win-prizes`, `lab-demo` (the rule page), `lab-shop-guide`, `lab-evo-pick`, `lab-difficulty`
**Goal:** one thing at a time. A new screen shows who it is about first, then what it says. Nothing waits for an animation: every button works from the first frame.

`lab-foe-in`, `lab-evo-pick`, `lab-difficulty` and the rule page are new, so they have no `before`. `lab-shop-guide before` is v0.1.521.

| Capture | What the frames show | Decision |
|---|---|---|
| `lab-demo-rule r1` | "All the same" is there on the first frame, "All different" from f7, "2 and 1: never!" from f17, all still by f29 | Kept. Three beats, one for each answer; the board is dealt on the tap (f90) |
| `lab-growth r1` | The hero grows to f9 and lands on f25, coins run f7 to f31, the first stat moves on f21 | Kept. The coins are read first, the stats follow while they finish |
| `lab-foe-in r2` | The words fade in on f0 to f5 while the foe is still falling (lands on f7): two things ask for the eye | `FOE_SCREEN.wordsAtMs` 130 and a rise of 12 px |
| `lab-foe-in r3` | The foe is down on f8, the words come up f9 to f14 | Kept |
| `lab-win-prizes r1` | After Next the page is empty for 10 frames before the next prize shows (the wait meant for the first one) | Only the first prize waits |
| `lab-win-prizes r2` | The next prize shows on the 2nd frame after the tap and is in place 9 frames later | Kept |
| `lab-shop-guide r1` | "Bought" is seen f4 to f24, the light goes to the bought card on f41, then to Fight on the tap | Kept. The jump of the guide's card between two places is a cut, on purpose: it follows the light |
| `lab-evo-pick r1` | The new pair comes up in 6 frames, the row of weapons does not move | Kept |
| `lab-difficulty r1` | A plain cut from one place to the next | Kept, as between all places |

**Scores** (response / readability / motion / staging / rhythm / identity / sync): `lab-growth` 9/9/8/9/8/8/9, `lab-foe-in r3` 9/9/8/9/8/8/9, `lab-win-prizes r2` 9/9/8/9/8/8/8, `lab-demo-rule` 9/10/8/9/9/8/8, `lab-shop-guide` 9/9/7/9/8/8/8, `lab-evo-pick` 9/9/7/8/8/7/8, `lab-difficulty` 10/9/6/8/8/7/8
