# Motion review — `lab-squad-member-ko`

```
SURFACE   lab-squad-member-ko · shot lab-squad-member-ko · seen often (Endless Floor 7+ mid-wave KOs)

GOAL      When the player drains Enemy 1's individual HP bar to 0 in a multi-foe Endless wave,
          excess damage caps cleanly at that foe, Enemy 1 tumbles off stage in its KO pose as its
          ability pill disappears, and Enemy 2 hops forward with a fresh full HP bar while only
          remaining enemies' effects stay active.

REFERENCE Papercraft stage standee handoff matching `lab-next-foe-squad` and `foe-takes-hit`,
          keeping the HUD rock-solid (zero horizontal or vertical layout reflow).

HERO      Enemy 1 tumbling off stage in KO pose on the blast beat, followed after a 420 ms beat
          by Enemy 2 hopping forward into the front spot as its HP bar refills 0 → 100%.

POSES     f0   Third card tapped; Set chain starts while all surviving enemy ability pills stay up
          f64  Target HP bar empties to 0; Enemy 1 switches to `#alien-pose-defeated` + dizzy stars
          f93  Final chain beat lands: heavy haptic + `blast` SFX (f94.1), Enemy 1's ability pill
               drops, KO banner pops ("<Name> KO! N foe(s) left!"), Enemy 1 kicks up-right (+14% X,
               -14% Y, scale 1.07) then decelerates smoothly off stage (+38% X, +16°, opacity → 0)
          f118 420 ms handoff: Enemy 1 unmounts (already opacity 0), Enemy 2 hops forward on
               `SPRING.lively` arc (`-17%` peak, `scale 1.09 → 1.1` solo / `1.0` squad) with zero
               remount pop and zero HUD width shift; `#run-foe-hp-fill` zips 0 → 100% in 7f/112ms

MOTION    KO tumble: kick 78ms EASE.enter → sail off 220ms EASE.enter (+16° rot, scale 0.82) ·
            opacity → 0 over 298ms EASE.enterSoft (fully settled ~120ms before 420ms handoff)
          next foe hop: tx SPRING.lively · ty arc (-17% peak → 0) MS.quick*0.52 EASE.enter →
            SPRING.lively · scale 1.09 → target SPRING.snappy
          HP refill: `#run-foe-hp-fill` scaleX 0 → 1 in MS.feedback (120 ms, EASE.ui); gold trail snaps
          stage layout: `standeeSize` & `stageWidth` pinned to `squad.length` in Fight mode so
            3 → 2 → 1 never reflows the HP bar or enemy sign horizontally

SOUND     `blast` (fallback `levelup`) at f94.1 — right on the f93 KO beat.

BANNED    Overkill bleeding into waiting enemies; premature ability-pill vanish before impact;
          remounting standee on 2 → 1 swap; duplicate weapon coin-shower covering the KO beat;
          HUD height/width shift mid-fight.

REDUCED   No recoil tumble or spring hop; target HP bar, squad pips, ability pills, KO banner, and
          remaining squad members update cleanly on impact with full accessibility labels.

CHECK     ability pills stay up until KO beat · zero HARD-STOP hints on `#alien-pose-defeated` ·
          HP refill 7f/112ms ease-out · zero HUD reflow · `lab-next-foe-squad` neighbour check
          clean (0 hints) · live Floor 8 (2→1) and Floor 18 (3→2) Squad Inspect Card verified.
```

## Rounds

| Round | Scores (Resp / Order / Feel / Clarity / Rest / Reduced / Perf) | Notes & changes |
|---|---|---|
| r1 | 8 / 6 / 7 / 6 / 8 / 8 / 9 | Initial capture on Floor 18 (`150f`). Found 4 defects: (1) Enemy 1's ability pill disappeared prematurely at `f5` (before chain hit) because `describeEnemyBadges` filtered by post-match `rt.activeAbilities`; (2) `"All the Brains"` truncated to `"All the Br..."` beside the 3 squad pips; (3) 20-relic Floor 18 chain exceeded 150 frames so the KO beat wasn't captured; (4) `LabEnemySquadStage` remounted on 2→1 and shrank `stageWidth` mid-fight. |
| r2 | 8 / 7 / 7 / 7 / 8 / 9 / 9 | Synced `describeEnemyBadges` with `shownSquadIdx`/`koVisualIdx`; tightened multi-foe name sign & pips (untruncated `"All the Brains"` + compact `M`/`B` HP labels); pinned `stageWidth`/`standeeSize` to `squad.length` in Fight mode and kept `SquadMemberStandee` mounted through `2→1`; extended Floor 18 capture to `240f`. Full-res `f162–f192` revealed two remaining defects: (1) `emitStepDopamine(finalStep, ..., true)` duplicated Golden Goose's `+4171 DMG` coin shower right over the KO stage; (2) `EASE.exit` on KO tumble triggered `HARD-STOP` on `#alien-pose-defeated` at `f178`. |
| r3 | 9 / 8 / 8 / 8 / 9 / 9 / 9 | Removed duplicate `emitStepDopamine` and switched KO tumble to ease-out deceleration (`EASE.enter` / `EASE.enterSoft`) settling ~120 ms before handoff — `HARD-STOP` completely gone and `HpBar` refilled cleanly in `7f/112ms`. Focused shot on Floor 8 (`2→1`, `170f`). Full-res `f100` caught one defect: experimental `"KO!"` `LabImpactStamp` rendered as green `"1 LEFT KO! DMG"` with a `POP-OUT` hint at `f137`. |
| r4 | 9 / 9 / 9 / 9 / 9 / 9 / 9 | Removed the `"KO! DMG"` stamp so the HUD KO banner, pill teardown, KO tumble-off, and Enemy 2 hop-forward read cleanly with zero clutter (`--twice` captured; `lab-next-foe-squad` neighbour check passed with 0 hints; reduced-motion capture + live Floor 8 & Floor 18 Squad Inspect Cards verified). |
