# The calm fight: a break, cards turning their backs, the hint's hop, a lost heart

Design: [the calm fight](../../plans/2027-01-01-calm-fight-design.md). Shots: `lab-pause`, `lab-cards-down`, `lab-hint-calls`, `lab-foe-waits`, `lab-learn-miss`, `lab-big-number`, `coop-friend-hit`.

## Brief

The top of the fight is quiet, so what moves there is worth a look. One thing moves at a time, and each has a cause: a heart is lost, nobody has found a Set for a while, the foe is about to strike.

| Surface | Frames | What it does |
|---|---|---|
| Pause opens | f0–f6 | The page fades in over the whole screen. Behind it every card turns its back: seen edge on at f0, flat by f7. No frame shows the page open and the cards face up. |
| Pause closes | f41–f51 | Cards turn first (5 frames), then the page is gone. The clock has not moved: 1:43 before, 1:43 after. |
| Build opens alone | f0–f6 | The same backs, under the sheet. |
| The hint calls | 35 frames | Two hops, 5 px then 3 px, up to ×1.06, a spring at the end. Nothing else moves. After 12 s without a Set, then every 9 s. |
| A lost heart | from the note's frame | The heart swells to ×1.5, drops and fades. Its empty place stays, so the row never changes its length. |
| The line over the scene | 4 frames in, 8 out | Pops in from ×0.6, fades out. The countdown changes its number in place and does not pop again every second. |
| The big number leaves | 8 frames | Shrinks to ×0.7 and fades where it stands. It used to fly to the "last Set" chip, which is gone. |

## Rounds

* **r1.** The hint hopped 7 px: on a phone without a notch its top edge left the screen (f37–f45). Now 5 px.
* **r1.** The line vanished between two frames (POP-OUT at f184 in `lab-foe-waits`). Now it fades.
* **r2.** The hop's top edge stays on screen (f37–f48). The line goes from f188 to f191. The hint stops calling once its cards are lit.
* **`lab-set`** could not be captured any more: its chest guide no longer closes on a tap beside it. The shot now turns guides off. With the quiet top, the chain reads from the cards to the number to the foe, and the health bar falls where you look.
* DEAD-STRETCH in `lab-pause`, `lab-cards-down` and `lab-learn-miss` is the page standing open until somebody taps.

Reduced motion (captured): the cards fade to their backs instead of turning, the hint does not hop (the line "Stuck? Tap Hint!" still comes), a heart is simply gone.
