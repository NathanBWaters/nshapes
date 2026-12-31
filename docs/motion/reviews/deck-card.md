# deck-card

Shot: `lab-deck-card`. A changed card in Build, Deck is tapped (f0), then one in the next row (f26).

**r1.** The panel opened under the row of the tapped card. Tapping a card one row down closed the panel above it, and the card under the finger jumped up 240 px in one frame (f29, JUMP). A panel under the last row in sight would have opened off the screen.

**r2.** The panel stands at the bottom of the sheet, over the list. It is in by f7 (`AnimatedDisclosure`, `MS.feedback`, ease-out, 6 px). No card moves on either tap; the second tap swaps the words in place. DEAD-STRETCH f7-f25 is the wait between the two taps of the shot. Reduced motion: the panel only fades.
