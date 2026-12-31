# Motion review: Shop Auto Buy & Shop Notes Ledger

**Surface:** `lab-shop-auto-buy` · **Shot:** `lab-shop-auto-buy` · **Seen:** often (every Shop visit when used; Buy/Roll card polish seen on every Shop action)
**Tokens:** `SHOP_AUTO` (`beatMs: 500`, `buyPopScale: SCALE.pop`, `buyLiftPx: -5`, `buyFlashMs: MS.move`, `rollDealMs: MS.quick`, `rollDropPx: 10`, `rollStartScale: 0.95`, `rollStartOpacity: 0.25`, `beltJoinScale: 0.78`, `toolPulseScale: 0.94`, `ledgerOpenMs: MS.quick`, `ledgerOpenShiftPx: 8`, `ledgerOpenScale: 0.98`, `ledgerRowMs: MS.quick`, `ledgerRowDropPx: -10`, `ledgerRowScale: 0.96`), `MS.feedback`, `MS.quick`, `EASE.enter`, `EASE.ui`, `EASE.exitSoft`, `SPRING.snappy`, `SPRING.lively`, `STAGGER.card`, `staySequence`, `stayTiming`, `reducedFadeMs`, `reducedStaggerDelay`

## Brief

- **Goal:** A player who taps **Auto Buy** watches the Shop cleanly buy build-fitting cards and roll on a steady `500 ms` musical beat while a compact, taped-on papercraft **Shop Notes** ledger unfolds directly below the tools row — moving the screen smoothly down so the **most recent cutesy rationale** pops in right at the top without overflowing even a `320 px` iPhone SE.
- **Hero:** Each Buy/Roll beat pairs the card action (scale pop + golden `✓ Bought` / `⇄ Fused!` paper stamp or staggered 4-card deal-in) with the newest highlighted **Shop Notes** row dropping into index `0` (`translateY: -10 → 0`, `scale: 0.96 → 1`, `opacity: 0 → 1`, `MS.quick`, `EASE.enter`).
- **Support:** Outer parchment receipt opens once (`translateY: 8 → 0`, `scale: 0.98 → 1`, `opacity: 0 → 1`, `MS.quick`), auto-follow scroll keeps the tools row (`Stop`) and newest receipt rows cleanly framed above the dock (and cancels immediately if the player drags), top-right coin purse rolls down (`320 ms`), the Roll button depresses (`0.94`) when Auto Buy triggers it, newly added/fused belt weapons spring in (`0.78 → 1` on `SPRING.lively`), and the finish sign-off pill fades in gently (`MS.quick`) when Auto Buy completes.
- **Sound:** `register` (cash-register bell ding, stepping smoothly up the active song's consonant scale via `amount: buyStreak`) on `f0` of each Buy; `redeal` (immediate Tier B card-shuffle whoosh + ascending marimba riff) on `f0` of each Roll; `levelUp` on Buy & Fuse.
- **Banned:** Off-screen ledger hidden below the bottom dock, horizontal overflow on `320 px` phones, layout-property Reanimated animations, unmount/remount flashes when top entries shift to row 1, linear motion, infinite animations.
- **Reduced motion:** Keeps the `500 ms` readable beat, instant non-animated framing, `✓ Bought` stamp crossfade (`staySequence` + `reducedFadeMs`), `90 ms` opacity fade on Roll (`reducedStaggerDelay = 0`) and on newest Shop Notes entries (`stayTiming`); removes all scale pops, lifts, drops, and springs.

## Rounds (Part 1 — Auto Buy button & beat choreography)

| Round | Scores (Resp / Read / Mot / Stag / Rhy / Iden / Sync) | What the frames showed | Change |
|---|---|---|---|
| `p1-r1` | `8/5/8/5/7/8/8` | Row 0 cards were clipped above the fold; brown `tone="on"` swallowed the wand handle. | Auto-framed offers + added rose/crimson `tone="stop"` with note `"Buying"`. |
| `p1-r2` | `9/6/8/6/8/9/8` | `scrollYRef` guard missed on web before `onScroll` flushed. | Unconditional `scrollTo` on Auto Buy start. |
| `p1-r3` | `9/9/9/9/9/9/9` | All 4 cards + tools framed across all beats (`f0.3`, `f31.5`, `f62.8`, `f94`). | Shipped in `v0.1.516`. |

## Rounds (Part 2 — Papercraft Shop Notes Ledger)

| Round | Scores (Resp / Read / Mot / Stag / Rhy / Iden / Sync) | What the frames showed | Change |
|---|---|---|---|
| `r1` (baseline) | `9/5/8/4/8/9/9` | Only the 7 px plaid Washi Tape peeked above the `Fight Floor 4` dock on `390×844` because 4 full-height offer cards + tools already fill the `566 px` ScrollView viewport; shifting the top entry from `LedgerTopRowMotion` to a plain `<View>` caused a `POP-OUT` hint at `f63`. | Added `scrollToFrameLedger` (clamped so `Stop` never leaves the top of the screen and cancelling on manual drag) to glide smoothly down as Shop Notes unfolds; unified row motion into `<LedgerRowMotion>` keyed by `entry.id` across indices; anchored hero build identity and cross-lane wording. |
| `r2` | `9/8/9/9/9/9/9` | Huge leap (`f006`, `f038`, `f072`, `f102`, `f135`): plaid Washi Tape, `"Shop Notes · Laser build"`, running coin tally, newest-first sunlit card (`Prism Lens`, `Dodged & Rolled`, `Holo Mint`), and auto-follow scroll frame cleanly above the dock. Minor polish items spotted on full-res frames: `"4!"` orphaned onto line 2 of the finish footer (`f135`), and older row thumbnails at `26 px` mapped to tiny `15 px` art. | Tightened finish sign-off copy (`<= 42` chars + non-breaking `Floor\u00A0N`) so it lands on 1 crisp line; bumped thumbnails to `38 px` (latest) / `34 px` (older, crisp `24 px` art with zero extra row height); tightened header padding for single-row fit at `320 px`. |
| `r3` (`--twice`) | `9/9/9/9/9/9/9` | `f072` & `f135` show razor-sharp papercraft stickers on every row, crisp 1-line `✨ Done! 3 upgrades ready for Floor 4!` footer, compact 3-row cap (`See all 4 notes ▾`), exact `500 ms` beat & sound sync (`f0.3`, `f31.5`, `f62.8`, `f94`), and verified `320×568` iPhone SE screenshot (`x:12, w:296`, single-row header, zero clipping/overflow). | Accepted. |

**Reduced motion (`reduced`):** Verified via `motion-out/lab-shop-auto-buy/reduced/contact.png` — zero vertical drop-in, zero scale bounce, zero smooth-scroll drift; crisp `80–96 ms` opacity crossfades on newest Shop Notes rows, `✓ Bought` stamps, and rolled cards, with identical `500 ms` cadence and sound cues (`f0.3`, `f31.5`, `f62.8`, `f94`).
**Meant:** The short pauses (`f78–f93`, `f101–f124`) between the 180 ms entry settle and the next 500 ms beat are intentional reading time so the player can read each rationale before the next pick lands.

## Rounds (Part 3: the market stall, v0.1.524)

The receipt under the tools was cut off by the dock on every phone, and following it scrolled the cards away. What it said is now said by the hero, in a bubble where the sign of the stall hangs. The receipt is a page of its own that opens with a tap afterwards.

**Brief:** each beat has one hero, the bought card. The bubble answers it: the new words are there on the frame of the purchase, and the bubble hops once from its tail (`noteSayScale` 0.95 → 1, `SPRING.snappy`). It opens once (`noteOpenScale` 0.9 → 1 with a fade, `MS.quick`). Banned: an empty bubble, a card that leaves the screen, a stamp over the words.

| Round | Scores (Resp / Read / Mot / Stag / Rhy / Iden / Sync) | What the frames showed | Change |
|---|---|---|---|
| `before` (v0.1.523) | `9/5/8/6/8/8/9` | The lower rows of the receipt are behind the dock from `f69` on. A bought card is 1.08 as big and touches both edges of the screen. | The stall and the bubble. |
| `r1` | `9/6/6/7/8/9/9` | The bubble is empty on `f32`, `f63`, `f94` and `f125` (POP-OUT: old words gone, new ones still at opacity 0). The cards are bigger now, so the pop goes past both edges. "Bought" covers the first line of the card. | Words swap in one frame and the bubble hops; `buyPopScale` 1.08 → 1.035; the stamp sits in the lower right corner, turned 5°, and pops by itself (`stampFrom` 0.84, `stampPop` 1.12) over a still wash. |
| `r2` | `9/9/8/9/8/9/9` | No POP-OUT left. New words on the frame of the purchase (`f32`), the card stays inside the shelf, its words stay readable. | Accepted. |

**Reduced motion:** the bubble fades in once, its words change without a hop, the stamp fades. Same beat, same sounds.
**Meant:** nothing moves from `f78` to `f93`: that is the time to read the line.
