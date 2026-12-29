# Motion review: a foe acts

**Surface:** `lab-foe-acts` · **Shots:** `lab-foe-waits` (on its clock), `lab-foe-spikes` (on your Set)
**Tokens:** `SCALE.starStart`, `SPRING.lively`, `MS.feedback`, `EASE.ui`

**Goal:** when a heart goes, the player knows in one glance that it went and why.

| Round | What the frames showed | Change |
|---|---|---|
| `lab-foe-waits` before | On f25 the heart goes, the board shakes (f25 to f32) and the sound plays; the note is there at full size in one frame. It leaves on f163 | The words are plain ("Too slow! −1 heart!") |
| `lab-foe-waits` r2 | | The note springs in from ×0.88 and is solid by f29, settled by f39. It stays to f188: 2.6 s to read |
| `lab-foe-spikes` r2 | The heart goes and the sound plays, but the note is about the new traits: nothing says why the heart went | The notes take turns: why the heart went, then the traits |
| `lab-foe-spikes` r3 | "Spikes! −1 heart!" to f130, still there after the big number has gone (f96), then "All 4 traits! Sets hit ×8!" | Kept |

The old version has no "before" for `lab-foe-spikes`: no board of the twelve tried offered a Set with a spiky card.

**Kept on purpose:** the note leaves in one frame (`POP-OUT`), because the trait names under it come back on that frame and two lines would show through each other. The still stretch is reading time.
**Reduced motion:** no spring and no shake; the note fades in over 4 frames, with the same words and sound.

**Scores** (response / readability / motion / staging / rhythm / identity / sync): 9/9/8/8/8/8/9.
