# One game: Summit Peak

Adventure mode and the old roguelike (Starfall Summit) are retired. Summit Peak is the game. This is what changes, and
the decisions behind it.

## The shape of the game

1. **Menu.** One big gold button. A new player sees the START HERE! sign and **Start**. Everyone else sees **Start**, or
   **Resume** with the floor and hero when a climb is waiting. No second mode card.
2. **The demo** (new players only, or from Settings). No story. Straight onto a board: colors, then shapes, then both,
   then a bomb that goes off, then the foe falls over. Ends at "Pick your hero".
3. **Pick a hero and a difficulty.** Same screen as before, plus three difficulty buttons and locked heroes.
4. **The climb.** Untouched: six floors, shop after each, endless after the top.
5. **The end.** The prizes, who was who, the photo, then the numbers.

## Resume

One solo climb is kept on the device (`lab_run`). It holds the run and the fight exactly as they stood **when the floor
began**, so resuming restarts that floor with the same board, hearts and coins. Shops are saved after every purchase. A
lost floor with tries left is saved as lost, so closing the app never gives a free try. Reaching the top, or running out
of tries, clears it. Co-op climbs keep their own rejoin, by room.

## Difficulties

| | Foe health | Traits | Prizes from a win |
|---|---|---|---|
| Standard | as today | as today | 1 style of your choice |
| Challenging | more | as today | 2 |
| Big Brain | more | **one extra on every floor** | 3 |

All three are open from the start. Big Brain is a different puzzle, not only a bigger number, and a fourth trait already
pays x1.6 Set damage, so it hits back harder too. A mountain badge on each hero shows the hardest one they have beaten.

## Unlocks

- **Heroes:** 8 of 15 are open from the start. A hero's first win at each difficulty brings a new hero into the cast. The
  friend each hero brings is fixed, so a locked face can say exactly who to win with.
- **Signature items:** a hero's first win also unlocks one item made for that hero: Rare or Legendary, and each changes a
  rule instead of adding a percentage. From then on it is **always for sale in the second shop when you climb as that
  hero**, and can turn up for anybody else like any other item of its rarity.
- **Styles:** on a win you try styles on the hero standing above and keep the ones you like. Something living still
  follows you home, as before.
- **In a party every hero is open.** Eight friends need eight different heroes, and trying one is the best advert for it.

## Kept from the old roguelike

- **The group photo**, for one hero or eight.
- **Who was who**: one card for each climber with a title earned from what they did, and the line that proves it.
- Not the automatic highlight reel. It stays out for now.

## What happens to the old modes

Their code is deleted. Their contents are written down in `docs/history/`. Anything Summit still uses moves out of
`src/adventure` and `src/spire` first. Styles players earned in the old modes stay theirs.

## Status

Shipped in v0.1.470: the demo, one Start/Resume menu, run saving, three difficulties, hero unlocks, 15 signature items, win rewards, crew story, group photo, the backup code, and the history of the old modes (`docs/history/old-modes.md`).

Next: delete the old modes. Move the shared pieces out of `src/adventure` and `src/spire`, then remove both with their tests, scripts, dev pages and docs, and update CLAUDE.md and CI.
