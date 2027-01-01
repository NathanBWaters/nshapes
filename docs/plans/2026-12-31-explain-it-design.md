# Explain it

**Why.** People who try the game say the same two things: "I have no clue what this card is talking about", and "why
was that wrong?". Both are questions, and the game went on without answering them.

## 1. Every item has a page (the "?")

A blue tab "? Info" stands beside every item, wherever one is shown: the Shop (from the very first one, also while its
guide is open), the treasure chest, an evolution, the Build page and the gear of a fight. It is beside the card and not
on it, so nobody buys a card who wanted to read about it.

It opens one page, `LabItemExplain.tsx`, read from top to bottom:

| Part | Where it is written |
|---|---|
| The card, as it was | `itemBullets.ts` |
| Two or three plain sentences: what you do, what happens, where to look | `itemHow.ts` |
| A small board that plays it, one line of words for each thing that happens | `itemScene.ts`, `LabItemDemo.tsx` |
| What the special words on the card mean | `LAB_WORD_MEANINGS`, `LAB_EXTRA_WORDS` |

**Nobody draws the demos.** The real engine plays quiet Sets with the item (and with a partner when it needs one: a Fire
item needs a Fire) and the clearest one is kept, so a demo cannot show something the game does not do. Looking for the
clearest takes patience, so it is done once: `npm run scenes:write` (20 seconds) writes the way to each scene into
`itemScenes.json`, and the phone plays that one again when somebody asks. The board on the page is the fight's own
(`LabBoard.tsx`; `picked` makes it a picture, `stepStays` keeps the cards of a beat marked while its line is read). 27 items have words only: they work in the Shop, with Luck, on hearts or over a whole climb.

**The mark comes first** (v0.1.529). Nathan looked at Mirror Splitter and asked how anybody knows which cards have a
Mirror. Nobody could: it was never drawn, not in a fight either. So now:

* What an item puts on a card or waits for on the board has one picture (`cardMarks.ts`), and the page begins with it, in
  words: "This is a Mirror." The Set it then makes has that card in it: "a Set with a Mirror!" (`sceneLook`, `markWanted`).
* The demo shows what the fight shows, by being the same component, and nothing that is not the item's doing: no shiny
  card, nothing of the foe's, no trait that does not count (100 of 254 demos showed a Shading that was not in play).
* The board takes the room that the text leaves, so its words are seen without scrolling, and its rows stay high enough
  for the badges to be read. Only the page of a fuse, which explains two weapons, scrolls on a small phone.

**Left out on purpose.** Numbers in the sentences: they are on the card, on the same page, and a number in two places
goes wrong. A list of all items for players: nobody asked for one, and the "?" is where the question comes up.

`/dev/items` lists every item with its page; `?ref=relic:hot-spot` opens one, `?none=true` shows those without a demo.

## 2. A wrong pick stops the game

Three cards that are not a Set: first the crosses on the cards, as before, then the page `LabMissSheet.tsx`. It says one
thing: these three cards, this trait broke, this is what it has to be.

* The broken trait is drawn as the two ways it would have been right ("Shape must be:" three of one shape, all the same, or one of
  each, all different). With the trait alone, never with cards of the board: it teaches the rule and gives no Set away.
* It waits for "Got it!". A tap beside it does nothing, because somebody is still tapping cards when it opens.
* Alone, the clock stands still, and the board behind is too dark to study. In a party the clock is everybody's: it runs
  on, and the page says so.
* It is on for everybody. Good players rarely see it; "Don't show this again" turns it off, Settings ("Explain wrong
  picks") turns it on again. Without it the old short line is still there.
* In the demo it has no "Don't show this again": that is where the rule is being learned.
* When the miss costs the last heart, the page comes after the fight has ended, over the end screen. In a party the last
  heart means waiting for the others, so the page comes at once: there is time to read. It is put away when the host
  tries the floor again, also for somebody who is still reading.

## What it does to the balance

Nothing in the rules changed, so there is no new era. The clock stands still while a page is open, so a miss no longer
costs the time it takes to understand it. The simulated players learn their pace from the time between Sets in recorded
fights: the next `npm run balance:fit-player -- --refresh` picks it up.
