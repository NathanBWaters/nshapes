# explain-it

Two pages that stop the game to explain something: why three cards were not a Set (`lab-miss-sheet`), and what an item
does (`lab-item-explain`). Seen: every miss until switched off; whenever somebody asks.
Shots: `lab-learn-miss`, `lab-item-info`, `lab-item-demo`.

## Baseline

`lab-learn-miss/before`: crosses on the three cards (f9), then one short line over the gear that leaves after 5 s. The
fight runs on. Scores **7/4/8/5/7/7/8** (Response/Readability/Motion/Staging/Rhythm/Identity/Sync): the reason is the
smallest thing on the screen while the clock is the loudest.
`lab-item-info`, `lab-item-demo`: new, nothing before.

## Brief

- **Goal:** the player sees what was wrong, then why, then what right looks like, in that order.
- **Hero:** the broken line. The page waits for the crosses (`missXPopMs + missXHoldMs`, 440 ms).
- **Order:** crosses f9 → page f29 → cards with it → a line for each trait (`STAGGER`) → the fix after `MS.quick + MS.move`.
- **Panel:** the shared `useModalMotion`. Nothing else moves; no shake, no particles on a mistake.
- **The item's board:** one thing at a time. Three picks, the Set, one beat for each effect (`MS.hero × 3.3`, long enough to
  read a line in a third language), the new cards. Two plays, then it stops and offers "Watch again".

## Rounds

| | What the frames showed | Change |
|---|---|---|
| r1 `lab-learn-miss` | f9: the **whole board** goes grey with the crosses, as if all cards were wrong. "Shading" cut off in its line | The board keeps its colors and only stops taking taps; wider names |
| r2 `lab-learn-miss` | Board still; f39 cards, f49 first line, f54 second, f64–f69 the fix; gone by f109 | Kept |
| r1 `lab-item-info` | The page came with a hole, then the board popped in at f23 | The empty table stands from the first frame, the cards are dealt onto it f24–f38. (POP-IN hint at f23 is the same picture drawn again.) |
| r1 `lab-item-demo` | The mark on the cards an effect hit was gone after 220 ms, long before its line was read | `marksStay`: the color stays until the next beat |

`DEAD-STRETCH` hints are the pages waiting for the reader.

## Scores after

| | Response | Readability | Motion | Staging | Rhythm | Identity | Sync |
|---|---|---|---|---|---|---|---|
| lab-learn-miss r2 | 9 | 9 | 8 | 9 | 8 | 8 | 8 |
| lab-item-info r1 | 9 | 9 | 8 | 8 | 8 | 8 | 8 |
| lab-item-demo r1 | 8 | 9 | 8 | 9 | 8 | 9 | 8 |

Reduced motion (`--reduced`): both pages fade, every line is there at once, the demo steps through the same moments
without movement.
