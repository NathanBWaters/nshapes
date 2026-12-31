# Motion review: Shop Auto Buy

**Surface:** `lab-shop-auto-buy` · **Shot:** `lab-shop-auto-buy` · **Seen:** often (every Shop visit when used; Buy/Roll card polish seen on every Shop action)
**Tokens:** `SHOP_AUTO` (`beatMs: 500`, `buyPopScale: SCALE.pop`, `buyLiftPx: -5`, `buyFlashMs: MS.move`, `rollDealMs: MS.quick`, `rollDropPx: 10`, `rollStartScale: 0.95`, `rollStartOpacity: 0.25`, `beltJoinScale: 0.78`, `toolPulseScale: 0.94`), `MS.feedback`, `MS.quick`, `EASE.enter`, `EASE.ui`, `EASE.exitSoft`, `SPRING.snappy`, `SPRING.lively`, `STAGGER.card`, `staySequence`, `stayTiming`, `reducedFadeMs`, `reducedStaggerDelay`

## Brief

- **Goal:** A player who taps **Auto Buy** watches the Shop cleanly buy build-fitting cards and roll on a steady `500 ms` musical beat, seeing every bought card stamped and every fresh shelf dealt in, with an unmistakable **Stop** button always within reach.
- **Hero:** One card per Buy beat (scale pop + golden `✓ Bought` / `⇄ Fused!` paper stamp); the four unlocked offer cards on a Roll beat (staggered deal-in while locked cards stay still).
- **Support:** Top-right coin purse rolls down (`320 ms`) with a subtle tap recoil; Roll/Heal tool buttons depress (`0.94`) when Auto Buy triggers them; newly added/fused belt weapons spring in (`0.78 → 1` on `SPRING.lively`).
- **Sound:** `register` (cash-register bell ding, stepping smoothly up the active song's consonant scale via `amount: buyStreak`) on `f0` of each Buy; `redeal` (immediate Tier B card-shuffle whoosh + ascending marimba riff) on `f0` of each Roll; `heal` (immediate Tier B harp glissando) on Heal; `levelUp` on Buy & Fuse.
- **Banned:** Off-screen ghost purchases above the fold, dark-on-dark icon loss on active buttons, layout-shifting status banners above the cards, linear scale/position moves, infinite animations.
- **Reduced motion:** Keeps the `500 ms` readable beat, `✓ Bought` stamp crossfade (`staySequence` + `reducedFadeMs`), and `90 ms` opacity fade on Roll (`reducedStaggerDelay = 0`); removes all scale pops, lifts, drops, and springs.

## Rounds

| Round | Scores (Resp / Read / Mot / Stag / Rhy / Iden / Sync) | What the frames showed | Change |
|---|---|---|---|
| `r1` (baseline) | `8/5/8/5/7/8/8` | Row 0 cards (`offer 0` on `f0` and `f94`) were scrolled completely above the fold because tapping `Auto Buy` left the ScrollView scrolled down; active `Stop` button used brown `tone="on"` which swallowed the magic wand's wooden handle; `"Buying…"` sat tight against the button border. | Added `onLayout` tracking on the 4-card offers block to auto-frame all 4 cards + tools; added high-contrast rose/crimson `tone="stop"` (`#FEE2E2` / `#DC2626` / `#991B1B`) to `LabToolButton`; shortened active note to `"Buying"`. |
| `r2` | `9/6/8/6/8/9/8` | The new rose/crimson `Stop / Buying` button with the golden wand is razor-sharp and unmistakable (`f5–f119`), and the staggered Roll deal-in (`f63–f75`) is crisp — but the `scrollYRef.current > targetScrollY + 12` guard missed on web because `onScroll` hadn't flushed before `onPress`, leaving Row 0 still clipped above the fold. | Removed the stale `scrollYRef` guard: unconditionally `scrollTo({ y: Math.max(0, offersYRef.current - 6), animated: false })` on Auto Buy start (and per-row tracking on short `<760 px` phones). |
| `r3` (`--twice`) | `9/9/9/9/9/9/9` | All 4 cards + the tools row stay framed from `f0` to `f125`: Beat 0 (`f0.3` `register`) stamps top-left `Prism Compass` (`111→60¢`); Beat 1 (`f31.5` `register`) stamps bottom-left `Holo Mint` (`60→39¢`); Beat 2 (`f62.8` `redeal`) skips `Tight-Box Vow` & `Jackpot Crown` and deals 4 new cards cleanly over `f63–f75`; Beat 3 (`f94` `register`) stamps top-left `Prism Lens` (`29→10¢`); Beat 4 (`f125`) stops cleanly and restores `Auto Buy`. Sound cues land on `f0.3`, `f31.5`, `f62.8`, `f94.0` — exact `500 ms` cadence synced to each picture. | Accepted. |

**Reduced motion (`reduced`):** Verified via `motion-out/lab-shop-auto-buy/reduced/contact.png` — zero vertical travel, zero scale bounce, zero stagger; crisp `✓ Bought` stamp crossfade on `f5`, `f35`, `f95`, `96 ms` fade on Roll (`f65–f71`), and the exact same `500 ms` beat and sound sync (`f0.3`, `f31.5`, `f62.8`, `f94`).
**Meant:** The single `DEAD-STRETCH` (`f78–f93`, `256 ms`) after the Roll deal-in settles is intentional reading time on the fresh 4-card shelf before Beat 3 lands at `f94`.
