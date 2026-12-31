# Motion review — `lab-next-foe-squad`

```
SURFACE   lab-next-foe-squad · shot lab-next-foe-squad · seen often (Endless Floor 7+ Shops)

GOAL      The player sees ALL foes teaming up on the next Endless wave (2 at F7+, 3 at F18+,
          scaling up) and immediately understands which character brings which challenge as they
          take turns hopping forward ("Also:", "And also:").

REFERENCE Papercraft stage standees hopping into spotlight — crisp arc & spring settle matching
          `lab-hero-tell` and `lab-pick-hero`.

HERO      The incoming speaker standee hopping forward from the huddle into the front-left spot.

POSES     f0   Tap on partner tab / auto-cycle beat; incoming standee begins lift & forward arc
          f5   Incoming standee reaches hop apex (-17% size Y, scale 1.09); outgoing glides back
          f3   Speech bubble begins 32 ms trailing pop (opacity 0.78 → 1, scale 0.94 → 1)
          f14  Front standee & speech bubble settled on SPRING.lively / SPRING.snappy; zero layout shift
          f32  Second handoff repeats cleanly for foe #3 ("And also:")

MOTION    incoming standee: tx SPRING.lively · ty arc (-17% peak → 0) MS.quick*0.52 EASE.enter → SPRING.lively · scale 1.09 → 1 SPRING.snappy · opacity MS.feedback EASE.ui · starts f0
          outgoing standee: tx/ty/scale MS.move EASE.move · opacity MS.quick EASE.ui · starts f0
          speech bubble: scale 0.94 → 1 SPRING.snappy · opacity 0.78 → 1 MS.feedback EASE.ui · starts f2 (32 ms delay)

SOUND     Existing `sfx('click')` on manual tap (frame 0).

BANNED    Carousel hiding off-screen partners; Shop vertical layout bounce during text swaps;
          pulsing/strobing during combat; un-gated timers when app is backgrounded.

REDUCED   Auto-cycle disabled; spring hops disabled; tapping any member tab swaps positions cleanly
          with a 120 ms `stayTiming` opacity crossfade and full multi-foe accessibility label.

CHECK     first change on f0 · zero machine-detected hints · zero Shop layout shift across f0–f54 ·
          distinct face silhouette for every huddled standee even behind wide circular bosses.
```

## Rounds

| Round | Scores (Resp / Order / Feel / Clarity / Rest / Reduced / Perf) | Notes & changes |
|---|---|---|
| r1 | 8 / 7 / 7 / 7 / 9 / 8 / 9 | Initial capture (`motion-out/lab-next-foe-squad/r1`). `DEAD-STRETCH` hint f20–f31; bubble dimmed to 0.55 for 60 ms stall; back standees tucked slightly tight behind circular boss `All the Brains`; huge Endless `thick_shell` number unformatted (`31973675000`). |
| r2 | 9 / 9 / 9 / 9 / 9 / 8 / 9 | Widened standee fan (`widthRatio 1.44/1.56/1.62`, higher `-24%` back offset) + livelier hop (`-17%` peak, `1.09` scale); shortened bubble trail to `32 ms` from `0.78` opacity with `SPRING.snappy`; formatted Endless `thick_shell` as `K/M/B`; zero hints in `r2/report.md`; `compare-r1-vs-r2.png` confirmed zero vertical layout shift and unmistakable face separation. |
