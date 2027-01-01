# Playing with friends: a hit, somebody joining, somebody out

Shots: `coop-friend-hit`, `coop-friend-joins`, `coop-friend-out`, `coop-team-page` (`scripts/motion/shots/coop.mjs`). The room is a
pretend one inside the page, so every capture is the same: `window.__room.join()`, `.hit(n)`, `.friend({...})`.
"Before" is v0.1.529, captured for `coop-friend-hit` only: the other moments had no picture of their own then.

## coop-friend-hit

**Before.** The friend was 30 px tall and half behind the sign of your own hero, and drawn a second time in the bar on top. The
foe's health fell on f0 and the shot arrived on f15: the foe was hurt before anything touched it, and did not move at all.

**r1.** Friends stand beside you, big enough to be somebody; the number hangs over the one who did it. Health still fell on f0.

**r2.** One cause, one effect. f0 the friend hops (9 px, 20 frames) and "-84" comes up; f4-f14 the shot is in the air; **f15 it
lands, and on that frame** the health goes down, the foe reels (±15 px) and the yellow trail starts; f40 the trail is gone; the
number leaves by f56. The health you all share is shown as `what is really left + what your own Set still has to land`, so two
Sets at once count down together and the bar never goes up again (checked on two phones in `e2e/summit-coop.spec.ts`). The blow
that wins is not held back.

A second capture of r2 gives the same hit: the same poses, the same lengths. What differs is the breathing of the heroes and the air
of the stage, which run all the time.

## coop-friend-joins

**r1.** The friend lands well (overshoot 20 %, settled on f26). But you and the empty place jumped 39 px in one frame, and the
letters of the code shrank in the same frame: three things changed and only one of them moved.

**r2.** You and the empty place move up in 10 frames, ease-out (`MS.move`), while the friend comes down. The code keeps its size.

**r3.** On a slow line a friend was two floating eyes until the pieces of their hero had loaded. Now a shadow stands there with
their name until the picture is in (`useHeroPictures.ts`, 4 s at most), and then they land.

## coop-friend-out

**r1.** Full color to 42 % in one frame. **r2.** 16 frames (`MS.move`, `EASE.state`), the same on the way back.

## Reduced motion

Nobody hops, slides or flies. The number, one soft pulse at the foe and the lower health say the same thing; the health falls at once.

## Scores (response / readability / motion / staging / rhythm / identity / sync)

| Surface | before | r1 | r2 |
|---|---|---|---|
| coop-friend-hit | 7/3/6/3/6/5/2 | 8/8/8/8/6/8/3 | 9/8/8/8/8/8/9 |
| coop-friend-joins | no shot | 8/8/4/6/8/8/8 | 9/8/8/8/8/8/8 |
| coop-friend-out | no shot | 8/8/3/8/7/8/8 | 8/8/8/8/8/8/8 |
