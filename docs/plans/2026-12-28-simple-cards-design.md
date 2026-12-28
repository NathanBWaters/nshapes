# Simple cards

**Goal:** a 70-year-old who has never played reads a card for one or two seconds and knows what it is for.

**Kept:** every hero, weapon, evolution, item, union, craft and dare, with its name, picture, trigger and main idea. What went is the small print around them.

## What made cards hard to read

1. **Words from inside the engine.** Spot Power, Bolt Charge, Card Power, Max Heart, fresh, refill, stamp, snap, weave, ripe, safe Set.
2. **Riders.** A third small effect (+5% Echo, +10 Luck, 1 Link) next to the one that matters. Nobody chose a card for its rider.
3. **Small taxes.** −5% damage, prices +5%. Too small to feel, one more line to read.
4. **Rules the card did not tell.** Caps, once-a-floor limits, a different rule for one hero.
5. **Every rule written up to five times** (bullets, summary, tagline, price tag, tips), each with its own numbers. The Piñata tip said +35 while the card said +80.
6. **A column of plus signs.** "+ Burns 2 cards" reads like a sum.

## What we do now

* **One place for words: `src/lab/itemBullets.ts`.** Summaries, evolution texts, price tags, union, craft and dare texts and the screen reader are made from it (`labBulletsText`). A tip never repeats a number.
* **One card, one idea.** At most two good lines and one bad one, 36 letters a line, 20 words a card. When the engine did more than the card can say, the engine lost the extra; it was not hidden in small print.
* **When, then what.** The condition is the brown line on top ("Match the Piñata twice"), the effects are under it.
* **The number is the big thing**, with its own sign: `+20% damage`, `−3 cards on the board`. No column of signs.
* **Drawbacks you can feel, or none.**

| Before | Now |
|---|---|
| Spot Power | damage on that spot |
| Bolt Charge | Bolt damage |
| Max Heart | heart |
| snaps, weaves | pops, links |
| safe Set, clean Set | a Set without the Egg, a Set with no mistake |
| refill, fresh card | new card |

## Balance

Dropped riders were paid back in the number the card still shows (Axolotl +40% Echo, Corgi +25, Piñata +110, Overvolt Coil +40, the +35% chance items). The same 6,300 climbs with the old and the new rules: a normal player finishes Standard 20.5% of the time (was 22.1%) and Challenging 15.6% (was 15.4%).

## Checks

`npm run validate:summit-peak` and `__tests__/labItemBullets.test.ts` hold the limits, the list of banned words, and that every other text is made from the bullets.
