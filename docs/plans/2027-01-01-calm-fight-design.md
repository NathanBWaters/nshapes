# The calm fight

**Nathan, after playing:** the part above the board is too busy. Keep the characters, the time, the level, the health of the foe, the hearts, the hint and the build. Give the room to the board. Let people take a break, without a free look at the cards. "A lot of players just are never seeing their heart and are never seeing the hints."

## What was there

About twenty things of the same size: back, sound, six dots, coins, clock, hint, the foe's name, its health as two numbers, its habit, the traits, a multiplier, "?", the hearts as a number, up to eight pictures of gear, Build, every stat, the last Set, skip, speed. The cards began 257 px down on a normal phone and 254 of 568 on the smallest. On a laptop the column beside the board was two thirds empty, and a board of six cards used 560 of 1,440 px.

The numbers agree: of 23 people with at least four fights in thirty days, 12 never used a hint, and 15 of the last 20 lost fights ended with hints left.

## The rule

What is on screen all the time is what you look at all the time. Everything else is one tap away, on the thing it is about. What matters for a moment comes up as one line, and goes.

| Always there | One tap away | One line, for a moment |
|---|---|---|
| Your hero, the foe, the scene | Tap the foe: its name, what it does, how that stands now | It is about to hurt you ("Find a Set! −1♥ in 5") |
| The foe's health: a big bar, what is left | Tap your hero: what they do | What just hurt or saved you, new traits |
| Your hearts, as hearts. An empty place stays | Build: gear, numbers, streaks, damage | A chest, what a friend did |
| The clock, with the floor under it | Pause: where you are on the mountain, sound, speed, settings, the rule, the way out | A broken line, calmly |
| Pause, Build, and Hint, the only gold thing | | "Stuck? Tap Hint!", after 25 quiet seconds |

Gone for good: the coins (they are counted on the win screen and in the Shop; a Set's coins still fly, to your hero), the "last Set" chip, the multiplier, the trait names.

## The pieces

* `LabFightBar.tsx`: pause (☰ with friends), Build, clock and floor, Hint. The hint hops after 12 seconds without a Set, every 9 seconds after that, and when the clock is nearly red.
* `LabHearts.tsx`: hearts you can count. They move closer together when there are many, and become one heart with a number from 15 on. A lost one swells and drops. Shields stand beside them. With friends everybody wears one small tag: "You ♥ 8".
* `foeNow.ts`: the red line (`foeWarning`) and "Right now" on the foe's card (`foeNowLabel`). Only what changes during the fight.
* `LabFightHud.tsx` puts them in one of three shapes: `top` over the board, `side` beside it on a phone on its side, `tall` beside it on a laptop or tablet, where the column is one painted scene from top to bottom. Its height never changes during a fight, so the board never moves. Somebody who is learning has the Set check on a line of its own, from the first second of that fight.
* The board takes what is left (`boardWidthFor` in `LabMode.tsx`).

## The break

`LabPausePage.tsx`. Alone the clock stands still. The page covers the whole screen, and the cards behind it lie face down (`CardBack.tsx`), so a break is never a free look. They also lie face down while Build is open: it always stopped the clock alone, but the board could be read behind it. The break comes by itself when somebody leaves the app in the middle of a fight.

With friends nothing can stop the clock. The same page is called Menu, says "The clock is still running!", and the cards stay as they are.

On a keyboard: Esc takes a break, H is a hint, the number keys pick cards.

## Numbers

| | Before | After |
|---|---|---|
| The cards begin at, 393 × 852 | 257 px | 173 px |
| The cards begin at, 320 × 568 | 254 px | 157 px |
| Board of six cards on a 1,440 px laptop | 560 px wide | 984 px wide |
| Things above the cards | about 20 | 8 |
