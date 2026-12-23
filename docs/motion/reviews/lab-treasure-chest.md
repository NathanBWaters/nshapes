# Motion Review — Summit Peak Mid-Fight Hidden Treasure Chest (`lab-chest-reveal` & `lab-chest-board`)

- **Area:** Summit Peak (`src/lab/LabTreasureChestModal.tsx`, `src/lab/LabChainOverlay.tsx`, `src/lab/LabMode.tsx`)
- **Shots:** `lab-chest-reveal` (`r1` → `r2` → `r3` + `--reduced`), `lab-chest-board` (`r1` → `r2`)
- **Tokens used (`src/utils/motion.ts`):** `MS.quick`, `MS.move`, `MS.feedback`, `MS.hero`, `EASE.impact`, `EASE.pop`, `EASE.popSoft`, `EASE.enter`, `EASE.enterSoft`, `EASE.exitSoft`, `EASE.state`, `EASE.ui`, `EASE.drift`, `SPRING.snappy`, `SPRING.playful`, `STAGGER.item`, `ARC.jumpApexT`, `exitMs`, `reducedFadeMs`, `volumeScale`, `sampleJumpArcY`, `stayTiming`, `stayDelay`.

## Motion Brief & Timing Contract

1. **Board Telegraph (`LabHiddenChestUnderlay` + `LabBoardOverlay`):**
   - Rendered at `zIndex: 0` directly behind `<GameBoard>` so warm sunlit gold glows out from behind the concealing card's 4 edges without obscuring Set symbols.
   - Calm, steady `2300 ms` breathing cycle (`useAppActive()` + `!reducedMotion` gated, GPU `transform`/`opacity` only, `cancelAnimation` cleanup) plus crisp golden peek rim & `lorc/locked-chest` corner glint pip.
2. **Mid-Fight Reveal (`LabTreasureChestModal` — 4 Beats + Claim Exit):**
   - **Beat 1 (`f0–f14`, `0–224 ms`):** Dark espresso vignette dims live battle board; oversized papercraft chest (`1.24×`) slams dead-center (`EASE.impact`) with volume-preserving squash (`volumeScale`) and `parry` audio on `f10.3`.
   - **Beat 2 (`f15–f34`, `240–544 ms`):** 3-swing pressure shudder (`-8.5° / +10.5° / -9.5°`) with blurred golden light radiating from behind the lid seam (`twinkle` `f19.2`, `multStep` `f25.9`).
   - **Beat 3 (`f35`, `560 ms`):** ONE decisive lid explosion — hinged lid blasts open (`-52°`, `EASE.pop`), chest stretches & rebounds (`SPRING.playful`), golden shockwave ring + 12 rotating sunburst rays + 14 parabolic coins/gems/stars erupt (`levelUp` + `coins` at `f36.2`).
   - **Beat 4 (`f39–f64`, `624–1024 ms`):** Chest glides up smoothly (`heroLiftY: 126 → 0`, `EASE.enterSoft`) into the header crown while `HIDDEN TREASURE!` (`zIndex: 14`) and 3 staggered rarity-tinted free item cards (`STAGGER.item`, `EASE.popSoft`) fan out below.
   - **Claim Exit (`168 ms`, `exitMs(MS.move)`):** Chosen card pops triumphantly (`scale 1 → 1.06`, golden border highlight, `boonGain` at `f74.6`) while sibling cards & dark vignette smoothly fade out, landing straight back on the live battle board with the new item equipped on the Gear Rail.
   - **`--reduced` path:** Crisp opacity crossfade straight to open chest + 3 selectable cards + calm fade exit (`0` jump/shudder/motes).

## Iteration Log (`r1` → `r2` → `r3`)

| Round | Findings on real contact/strip sheets | Fixes applied |
|---|---|---|
| `r1` | 1. Giant empty cream modal box (`358×559`) sat 75% blank on `f0–f38` while waiting for cards.<br>2. Sunburst rays & golden coins washed out against pale cream.<br>3. `POP-OUT f74` on 10 elements — instant 1-frame vanish on claim.<br>4. Lid `lidY: -15` detached slightly from back-left hinge. | Replaced cream box with dark espresso vignette stage (`rgba(18,12,7,0.84)`); staged oversized chest dead-center (`heroLiftY: 126 → 0`); tightened hinged lid pivot (`lidY: -4`, `-52°`) with richer gem hoard & 14 parabolic coins/gems/stars; added `168 ms` claim celebration exit (`0 POP-OUT`); widened board under-card halo (`-10px` warm golden bloom). |
| `r2` | Zero `POP-OUT` hints and dramatic dark-stage contrast, but two subtle visual seams spotted on `r2/contact.png`:<br>1. `heroStageWrap` (`zIndex: 8`) allowed bottom of `haloDisc` to overlap top of `HIDDEN TREASURE!` pill on `f47`.<br>2. Pre-open `chestAuraGlow` (`164×74`) read as a sharp-edged amber oval behind the chest on `f19–f35`. | Raised `titleBlock` to `zIndex: 14` above `heroStageWrap` (`zIndex: 4`), tightened `haloDisc` (`172×172`), and replaced flat `chestAuraGlow` oval with a soft blurred golden seam bloom (`122×36` + warm web `boxShadow`). |
| `r3` | Verified `r3/contact.png` + `report.md`: **f0** first response, **0 dead stretches**, **0 POP-OUT hints**, crisp unobscured `HIDDEN TREASURE!` ribbon on every frame (`f43–f71`), lush blurred golden seam leak (`f19–f35`), blazing `f39` lid explosion + 14 coins/gems, smooth `f75–f83` claim exit straight onto live board with new weapon equipped (`3W·0R`). Audio cues frame-locked (`parry` f10.3, `twinkle` f19.2, `multStep` f25.9, `levelUp`/`coins` f36.2, `boonGain` f74.6). | Accepted. |

## Rubric Scores (Response / Readability / Motion / Staging / Rhythm / Identity / Sync)

- **`r1`:** `9 / 6 / 7 / 5 / 7 / 7 / 8`
- **`r3` (accepted):** `10 / 9 / 9 / 10 / 9 / 10 / 10`
