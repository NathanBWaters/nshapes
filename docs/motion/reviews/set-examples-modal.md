# Motion review: `set-examples-modal`

- **Surface:** `SetExamplesModal` — visual 3-Valid (✓) + 2-Invalid (✗) Set-matching examples modal appearing over the live game board before each progressive phase on World 1-1 (`color`, `shape`, `combine`) and when Numbers debut on World 1-5 (`number`), led by your active fighter in the bottom-right.
- **Shots:** `set-examples-color`, `set-examples-number`, `set-examples-color --reduced` (`scripts/motion/shots/spotlight.mjs`).
- **Tokens used (`src/utils/motion.ts`):** `useModalMotion` (`travelY: 20`), `MS.feedback` (120 ms), `MS.quick` (180 ms), `EASE.enter`, `EASE.ui`, `EASE.popSoft`, `EASE.exitSoft`, `STAGGER.card` (40 ms), `OVERLAP.uiContentMs` (64 ms), `OVERLAP.primaryMs` (32 ms), `ACCESSIBLE.fadeMs`, `STAYS`.

## Round 1 (`r1`)

- **Captured:** `motion-out/set-examples-color/r1/`, `motion-out/set-examples-number/r1/`, `motion-out/set-examples-color/reduced/`.
- **Scores (Response / Readability / Motion / Staging / Rhythm / Identity / Sync):** `9 / 7 / 9 / 7 / 9 / 9 / 9`
- **Visual & motion findings from frames:**
  1. `set-examples-color/r1/f035.png` & `set-examples-number/r1/f038.png`: passing `disabled` to `<CardView>` applied `opacity: 0.6`, washing out the orange/blue/pink card shapes compared to the live board (`f059`).
  2. `set-examples-number/r1/f038.png`: 3-trait chips (`Color: ALL SAME ✓`, `Shape: ALL SAME ✓`, `Num: 1 · 2 · 3 ✓`) wrapped to 2 lines per row, pushing the 5th row's `Num: 1 · 2 · 3 ✓` chip below the scroll fold on 390×844.
  3. `set-examples-color/r1/f035.png`: top `WashiTape` sat inside `frameInner` (`overflow: 'hidden'`) and clipped its upper half; section headers repeated both a dot and `✓`/`✗`.

## Round 2 (`r2`)

- **Changes:**
  - Removed `disabled` from decorative `<CardView>` instances (parent `<View pointerEvents="none" importantForAccessibility="no-hide-descendants">` handles non-interactivity cleanly), restoring 100% full-saturation orange/blue/pink shapes.
  - Shortened 3-trait chips (`Color: SAME ✓`, `Shape: SAME ✓`, `Num: 1·2·3 ✓`) and tuned 3-trait row height (`43 px` cards) so all 5 rows fit 100% above the fold on 390×844.
  - Moved `WashiTape` to `panelWrap` above `CorrugatedFrame` so it is unclipped, removed redundant section-header dots, and added `2 px` right breathing room for the bottom-right `PaperSticker` fighter portrait.
- **Verified (`compare-r1-vs-r2.png` + `r2/frames/f035.png`, `r2/frames/f038.png`, `reduced/contact.png`):**
  - First visible response on `f1` (16 ms); smooth 40 ms top-to-bottom row stagger (`f15 → f27`), verdict `✓`/`✗` stamps landing `32 ms` after each row's cards with `EASE.popSoft`, bottom-right Tabby popping in on `f30` right as row 5 settles, and content-leads-scrim dismissal (`f48 → f54`) straight onto the live board.
  - Reduced motion (`--reduced`): zero travel or scale overshoot, pure `STAYS` opacity reveal and dismissal.
- **Final scores:** `9 / 9 / 9 / 9 / 9 / 10 / 9`

## Board-First World 1-1 Onboarding Overhaul (Tooltip → Rotating Valid → Invalid → 5-Question Quiz)

- **Baseline (`before`):** `motion-out/set-examples-color/before/` — old full-height 5-row modal opened immediately over the board before the player saw the cards or opponent.
- **Round 1 (`r1`):** `motion-out/set-examples-color/r1/` — board-first character tutorial tooltip (`tutorial-tooltip`) appears first over the live board, tapping `Next` opens the 2-row Valid Color Matches modal (all-same color rotating every `1500 ms`), tapping `See Invalid Matches` swaps to the 1-row Invalid Color Matches modal.
  - **Findings (`r1`):**
    1. `r1/f14..f24`: `paddingTop: safePadTop + 34` pushed the navy tooltip down slightly over the tops of Orange Tabby's and Dozy Bunny's heads.
    2. `r1/f64`: intra-modal swap (`valid → invalid`) waited `OVERLAP.uiContentMs` (64 ms), producing a brief blank cream frame while the frame height contracted.
- **Round 2 (`r2` + `--reduced`):** `motion-out/set-examples-color/r2/`, `motion-out/set-examples-color/reduced/`
  - **Changes:** Raised tooltip (`paddingTop: safePadTop + 6`) so Orange Tabby, Dozy Bunny, the `COLORS` rule ribbon, and all 9 circle cards stay 100% uncovered; added `immediateEntrance` (`rowDelay = index * STAGGER.card`) for intra-modal `valid → invalid` swaps so row 0 enters immediately with zero blank frame.
  - **Verified (`r2/contact.png`, `reduced/contact.png`):** `f15` shows both characters and all 9 cards cleanly under the navy tooltip; `f31→f119` shows the crisp 1.5 s in-place color rotation (`3 orange → 3 blue` with 3-dot cycle indicator); `f127` renders the invalid row immediately on step swap; `--reduced` keeps zero spatial travel/scale while preserving the 1.5 s color rotation and crisp opacity fades.
  - **Final scores:** `9 / 10 / 9 / 10 / 9 / 10 / 9`
