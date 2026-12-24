# Paper heroes

Shots: `fighter-joy`, `fighter-tx-combat-interrupt`, `fighter-axolotl-cheer`, `rig-emote-zoomies`, `hero-act-*`.

**Goal:** you can tell who a hero is from how they move, with the sound off.

## Before (vector rig, v0.1.464)

* Every hero cheered with the same hop and two raised arms.
* A hit stretched the body into a flat smear at f12–f27, so the face could not be read.
* Heavy 2.3-unit ink next to finely painted aliens: two art styles on one stage.

## Round 1

* The tabby answers a Set with one smug raised paw (f9–f37), then a small pleased smile.
* A hit is a clear lean-back at f12 with the face readable throughout; a second hit at f22 blends from wherever the first had got to.
* Worst defects: (1) after its own clip ended at f58 the tabby started a second, generic hop, because the mood outlived the performance; (2) mid-spin the card's back was a ragged beige smudge at f9; (3) the panda toppled out of its frame.

## Round 2

* A performance is now the whole reaction: the mood ends with the clip. When nothing is performed (effects off, reduced motion) the face still holds for `RIG_REACTION_HOLD_MS`.
* The back of the card has a darker cardboard edge, so a spin reads as a flipped paper puppet.
* The topple lands inside the frame, and the shadow follows the body.

## Numbers

* Rest 20 fps, performance 60 fps. Clip hand-over blends out in about 80 ms, or 30 ms into a new clip.
* Hits land on the first frame (16 ms), hold about 100 ms with a small shake, and recover by 500 ms.
* Ears, tail, hat and cape: springs in `engine.ts`, stiffness scaled by each hero's `snap`.
* Reduced motion: no movement; pose and face still change.

## Scores (seven rubric lines)

Before 7/7/6/7/5/6/9, after round 2: 8/9/9/8/8/8/9.
