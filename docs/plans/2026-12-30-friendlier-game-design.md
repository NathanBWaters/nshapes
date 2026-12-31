# A friendlier game

**Why.** On December 30 somebody very good at games like this one tried the game for the first time. The tutorial did
not teach the rule, every screen asked for too much reading, and the climb was stressful. What the recorded fights say
about the same evening:

* 14 fights, 6 lost. **Every loss was the clock**, never the hearts (6 to 8 of 8 left each time).
* In four of the six there was a stretch of 42 to 50 seconds without a Set.
* In the second Shop the same three cards were locked and unlocked 15 times: "Keep" and "Kept" said nothing.
* The demo took 8 minutes. It says it takes 2.

## One rule for every screen

**One thing to look at, one thing to decide, one gold button. It fits a phone without scrolling.** What an expert wants
is one tap away (Build), never in front of somebody who did not ask.

## What changes

| Note from the playtest | Answer |
|---|---|
| The tutorial does not teach the rule | The rule is shown first, with real cards: all the same ✓, all different ✓, 2 and 1 ✗. Then you try it: three the same, three different, two traits, a short quiz, the bomb |
| Too much on the hero screen, no rewards there | The hero, one line about them, the faces, one button. Weapons and numbers are behind "More" |
| Three heroes at the start | Orange Tabby, Axolotl, Panda: the first three faces, top left, with Panda picked (everything simply hits harder). Everybody else is won. Who already has more keeps them |
| Choosing a difficulty is its own screen | `LabDifficultyScreen`: four rows, tap one to start |
| A fourth, friendly difficulty | **Relaxed**: twice the time of Standard, foes do nothing until the boss of floor 6. It is what a new player starts on |
| Standard is too hard | 40% more time on every floor. Challenging and Big Brain stay as they are |
| No answer lit up in the first fight | Gone. The light bulb is the only thing that shows a Set |
| Keep / Kept | Lock / Locked |
| The Shop is too much | Three cards, like the treasure chest that was liked, and one free Roll. Coins on top, Roll and Fight below. Lock, Evolve and Auto Buy wait until the second Shop |
| The win is its own screen | `LabWinScreen`: you won, your coins, what grew, one button. At the top the prizes come one at a time |
| The next foe, shown some other way | `LabFoeIntro`: the foe says what it does, right before the fight. Skipped where there is nothing to say (floor 1, and Relaxed before the boss) |
| How do weapons work? | The demo says it when the bomb goes off, the first Shop says it when you buy: they work by themselves |
| No scrolling | Hero, difficulty, the rule, lessons, the fight, treasure chest, Shop, win, next foe, Free Evolution, defeat and victory fit a 320 × 568 phone (`assertNothingScrolls` in the browser tests, with the tallest cards there are). Build and the opened Numbers still scroll: they are for looking things up |
| The tooltip should be a modal | Everything else goes dark, one card in the middle of the attention, one button |
| Retry in co-op | The host can retry a lost floor for the whole party, twice in a climb, as alone |
| The first climb is stressful | Color and Shape first, then one new trait on each of the next two floors. No chest card glowing in the first fight. The first two fights show the foe, the clock, the hearts and the board, and no numbers. On Relaxed the clock turns red only at the very end |

What the Shop used to hold (weapon belt and Fuse, luck and odds, what the words mean) is on the Build page.

## The Shop as a market stall (v0.1.524)

Simple was not yet nice: small pictures in a row of pale boxes, an empty lower half on every tall phone and tablet, and the notes of Auto Buy half hidden behind the Fight button. Now it is one place, with no word added:

* **A stall.** Planks from the awning to the counter, a shelf under every card, a wooden sign on two ropes.
* **The picture sells.** Every card shows its item big, on paper in the color of its rarity, with the price tag under it. Rare and Legendary have rays. A card that is yours, or too dear, loses its color, and its words stay readable.
* **It fills the screen and never scrolls.** The shelves share the height. The Shop starts with the biggest cards for the room and steps down until they fit (`useFitDensity`), whatever is on them. A tablet gets big cards, a phone on its side gets three beside each other.
* **Auto Buy talks.** The hero says each step in a bubble at the stall. Every note is one tap away afterwards.

## Relaxed

`difficulty.ts`: `clockMult: 2.8` (Standard has 1.4), `gentleFoes: true`, health as on Standard. A gentle foe has no habit at all on floors
1 to 5: `labEnemyFor` hands the engine a foe without abilities, so nothing has to be switched off anywhere else. The
boss keeps its habit. Winning brings a hero and the hero's item like every win. It brings no look: the wardrobe is one
look for each hero at each of the other three.

In a party it is sent as Standard (`ascension` 0) with a mark beside it (`RELAXED_MARK`). An older app in the same room
does not know the mark and plays Standard. A new number would have been read as Big Brain there.

## What the balance goals are measured on

The goals for the Shop (random buying loses 60 to 70%) were set for a player who knows the game. Standard is now the
place to learn it, so those goals are graded on Challenging, and there are two new ones: how often a newcomer wins on
Relaxed (75 to 97%), and on Standard (25 to 55%).

The clock of Standard was set by them. With 25% more time a newcomer won Relaxed 72% and Standard 17% of the time, with
40% more 79% and 27%. A typical player wins Standard 84% of the time, somebody who is twice as slow 57%.
