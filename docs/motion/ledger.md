# Motion ledger

A **surface** is one moment the player sees that can be captured as one shot and judged as one piece. This file lists the ones in the game today; the surfaces of the retired modes are in git history (`46d10bd9`).

**Priority:** `P1` seen all the time or really wrong · `P2` often · `P3` sometimes · `P4` fine as it is.
**Status:** `todo` · `shot` (captured, not yet scored) · `wip` · `done` (scored again and accepted) · `skip`.
**Shot** is the name to give `npm run motion:capture`; `—` means there is none yet, so write one first.

How to work through it: [.agents/skills/motion-loop/SKILL.md](../../.agents/skills/motion-loop/SKILL.md). Keep rows short. Notes, frame strips and decisions go in `docs/motion/reviews/<surface>.md`.

## Fight

| Surface | What the player sees | Seen | Priority | Shot | Status | Review |
|---|---|---|---|---|---|---|
| set-throw-lands | Set's cards fly at the foe; burst, number, rings | constant | P1 | lab-set | done | [set-throw-lands](reviews/set-throw-lands.md), [positive-enemy-damage](reviews/positive-enemy-damage.md) |
| set-tap-confirm | Cards lift on tap; board flashes white on a Set | constant | P1 | lab-set | done v0.1.177 | [set-tap-confirm](reviews/set-tap-confirm.md) |
| card-leave-and-deal | Scored slot empties, new cards grow in | constant | P1 | lab-set | done v0.1.204 | [card-leave-and-deal](reviews/card-leave-and-deal.md), [fast-cascade-resolution](reviews/fast-cascade-resolution.md) |
| wrong-pick | Board flashes red and shakes; fighter winces, foe gloats | often | P1 | — | done v0.1.440 | [wrong-pick](reviews/wrong-pick.md), [principles-audit-fight-fx](reviews/principles-audit-fight-fx.md) |
| blast-on-board | All touching cards detonate in a clockwise "pop, pop, pop" domino wave around matched all-Circle Sets | sometimes | P2 | — | done v0.1.462 | [blast-on-board](reviews/blast-on-board.md), [feedback-sweep-vfx](reviews/feedback-sweep-vfx.md) |
| dopamine-max-board-vfx | Dopamine Max (default ON): 57 zero-repetition weapon choreographies (49 die-cut paper shapes, 24 launch patterns, 16 aerodynamic flight paths, 6 3D flip modes), zero-GC 2048-slot SoA + O(N) spatial-hash collision/4-wall bounce engine, WebGL2 4-draw-call instanced paper renderer with `webglcontextrestored` recovery + `perfWatchdog` rAF tracking, zero-shadow-atlas Canvas2D-Atlas fallback, WAAPI web cardstock shapes & Native 64-slot shaped GPU worklet pool with bullet-time sync | constant | P1 | lab-set | done v0.1.465 | [feedback-sweep-vfx](reviews/feedback-sweep-vfx.md), [bullet-time-smoothness](reviews/bullet-time-smoothness.md) |
| laser-on-board | Beam crosses a row; cards vaporise and flash | sometimes | P3 | — | done v0.1.177 | — |
| zap-chain | Bolt hops card to card with rings | sometimes | P3 | — | done v0.1.181 | — |
| fire-burn | All touching cards ignite in a rising bottom-to-top wildfire wave around matched All-Orange Sets | sometimes | P2 | — | done | [fire-on-board](reviews/fire-on-board.md) |
| killcam-finisher | "YOU WIN!" slammed over the slow motion (`lab-finisher`). Tarantino 0.1× battle-end finisher: impact beat (`130–290 ms`) snapping live Dopamine Max particles into `0.1×` bullet-time (`1.80 s` standard win / `2.00 s` boss win / `1.50 s` loss), selective-color widescreen letterbox + katana slash + Dutch camera push/recoil, and muffled music blooming back to hi-fi | often | P1 | lab-finisher | done v0.1.465 | [killcam-finisher](reviews/killcam-finisher.md), [principles-audit-fight-fx](reviews/principles-audit-fight-fx.md), [bullet-time-smoothness](reviews/bullet-time-smoothness.md) |

## Summit Peak

| Surface | What the player sees | Seen | Priority | Shot | Status | Review |
|---|---|---|---|---|---|---|
| coop-friend-hit | A friend finds a Set: they hop, their number comes up, their shot flies to the foe; when it lands the foe reels and the health you all share goes down | constant (with friends) | P1 | coop-friend-hit | done v0.1.530 | [coop-friends](reviews/coop-friends.md), [coop-ally-attack-particles](reviews/coop-ally-attack-particles.md) |
| coop-friend-joins | The team's screen: a friend lands between you and the next empty place, everybody moves up to make room | every climb with friends | P1 | coop-friend-joins | done v0.1.530 | [coop-friends](reviews/coop-friends.md) |
| coop-friend-out | A friend is out of hearts (or away): they fade where they stand; one line says it | sometimes | P2 | coop-friend-out | done v0.1.530 | [coop-friends](reviews/coop-friends.md) |
| coop-team-page | Who is who: a tap on your friends in a fight | sometimes | P3 | coop-team-page | shot | [coop-friends](reviews/coop-friends.md) |
| lab-treasure-chest | Summit Peak Treasure Chest, carried by the hero once found (`lab-chest-found`) and opened after the win, before the Shop: calm golden under-card halo behind a board card → 4-beat dark-vignette chest drop/shudder/lid-explosion + 14 parabolic coins & gems → 3 staggered rarity-tinted free item cards + 168 ms claim exit | ~1 in 3 fights (scales with Luck) | P1 | lab-chest-reveal, lab-chest-board | done v0.1.460 | [lab-treasure-chest](reviews/lab-treasure-chest.md) |
| lab-big-number | The Set's total in the middle of the board: climbs hit by hit, slams, shrinks back into the board; each hit is built up reason by reason (12, +20, ×2, a price in red) before it lands on the foe; the items that made it sit above it in order, the stats they raised below it, the spikes behind it take each item's color | every Set | P0 | lab-big-number, lab-combo, lab-set, lab-finisher | done v0.1.490 | [big-number](reviews/big-number.md) |
| lab-hero-tell | The sign beside the fox, the sloth and the hare: a ring that empties or fills, or a 1-2-3 count; it turns gold and pops (5 frames up to ×1.18, settled by frame 22) when a Set made now is a good one. Reduced motion: only the color changes | all fight long, for 3 heroes | P1 | lab-hero-tell | done v0.1.477 | |
| lab-deck-card | Build, Deck: a changed card is tapped and its panel comes up at the bottom of the sheet; the next tap swaps the words, no card moves | sometimes | P3 | lab-deck-card | done v0.1.514 | [deck-card](reviews/deck-card.md) |
| lab-growth | The win screen after a floor: every coin of the floor drops into the purse with a note each, third and second place land on the podium, the lights go out over an empty lit place, the best item is slammed onto it, then every stat the floor raised counts up. A tap ends the show, and the best item still gets its slam | every floor | P1 | lab-growth, lab-win-hurry | done v0.1.525 | [win-screen](reviews/win-screen.md) |
| lab-places | Summit Peak header during a Set, the Build opening and closing, a new hero landing at base camp | every Set | P0 | lab-set, lab-build-open, lab-pick-hero | done v0.1.464 | [lab-places](reviews/lab-places.md) |
| lab-demo | The rule page (same, different, 2 and 1 drop in one after the other), then the demo's first Set: cards into the foe, the Set check says why it is one, then the goal gets its tick and the next one lights up | once per player | P1 | lab-demo-rule, lab-demo-goal, lab-demo-both | done v0.1.522 | [learn-the-set](reviews/learn-the-set.md), [friendlier](reviews/friendlier.md) |
| lab-break | The pause page comes over the whole fight and goes again; alone every card turns its back, also behind Build (6 frames down, 5 up) | every fight | P1 | lab-pause, lab-cards-down | done v0.1.534 | [calm-fight](reviews/calm-fight.md) |
| lab-fight-top | The hint hops twice, 5 px, when somebody has looked for 12 seconds; a lost heart swells and drops and leaves its empty place; one line at a time pops in and fades | every fight | P1 | lab-hint-calls, lab-foe-waits | done v0.1.534 | [calm-fight](reviews/calm-fight.md) |
| lab-foe-acts | A foe hurts you, on its clock or on your Set: the heart goes, the board shakes, a note pops in and says why; new traits on the same Set wait their turn | every fight | P1 | lab-foe-waits, lab-foe-spikes | done v0.1.488 | [foe-acts](reviews/foe-acts.md) |
| lab-learn | A learner's fight: marks land in the Set check with each pick; a wrong pick stops the game and a page says why, until "Got it!" (switched off: a short note) | every Set while learning, every miss for all | P1 | lab-learn-miss | done v0.1.527 | [learn-the-set](reviews/learn-the-set.md), [explain-it](reviews/explain-it.md) |
| lab-item-info | The "?" beside an item: its page opens, the cards of its demo are dealt | whenever somebody asks | P2 | lab-item-info | done v0.1.527 | [explain-it](reviews/explain-it.md) |
| lab-item-demo | An item at work on a small board: three picks, the Set, each effect with a line of words | on every item's page | P2 | lab-item-demo | done v0.1.527 | [explain-it](reviews/explain-it.md) |
| lab-lesson | A new trait: three examples one after the other, then the quiz: answer stamped, bar fills, next three cards dealt | 2-3 times per player | P2 | lab-lesson, lab-lesson-examples, lab-quiz, lab-quiz-turn, lab-quiz-last | done v0.1.480 | [learn-the-set](reviews/learn-the-set.md) |
| lab-shop-guide | The first Shop by doing: a card becomes yours, "It works by itself!", then the light goes to Fight | once per player | P2 | lab-shop-guide | done v0.1.522 | [friendlier](reviews/friendlier.md) |
| lab-shop-auto-buy | Auto Buy at the market stall: a step every 500 ms, the bought card stamped in its corner, rolled cards dealt in, and the hero says why in a bubble that hops with every new line | often | P1 | lab-shop-auto-buy | done v0.1.524 | [lab-shop-auto-buy](reviews/lab-shop-auto-buy.md) |
| lab-win-prizes | The top: one prize at a time, look, new hero, item; each springs in with the tap that asks for it; a look is put on | every win | P1 | lab-win-prizes | done v0.1.522 | [friendlier](reviews/friendlier.md) |
| lab-difficulty | Base camp: "How hard?" opens as its own screen, a plain cut like every change of place | every climb | P2 | lab-difficulty | done v0.1.522 | [friendlier](reviews/friendlier.md) |
| lab-evo-pick | A free Evolution: another weapon is tapped and the two things it can become come up | sometimes | P2 | lab-evo-pick | done v0.1.522 | [friendlier](reviews/friendlier.md) |
| lab-photo | The team photo: page, shutter, flash, the finished picture | sometimes | P2 | lab-photo | done v0.1.470 | — |
| lab-foe-in | Who comes next, between the Shop and the fight: the foe drops in and lands, then its words come up | most floors | P1 | lab-foe-in | done v0.1.522 (the Shop's huddle, `lab-next-foe-squad`, is gone) | [friendlier](reviews/friendlier.md) |
| lab-squad-member-ko | Endless multi-foe mid-wave KO: Enemy 1's individual HP bar empties to 0 (no overkill bleed), it tumbles off stage in KO pose as its ability pill drops, and Enemy 2 hops forward on `SPRING.lively` with a fresh 0→100% HP bar and zero HUD reflow | often | P1 | lab-squad-member-ko | done v0.1.519 | [lab-squad-member-ko](reviews/lab-squad-member-ko.md) |

## Creatures and wardrobe

| Surface | What the player sees | Seen | Priority | Shot | Status | Review |
|---|---|---|---|---|---|---|
| foe-takes-hit | Alien standee recoils, squashes, flashes damage-tier pose (`hit_light` / `hit_medium` / `hit_heavy` / `defeated`) + impact stars | constant | P1 | foe-hit | done v0.1.439 | [foe-takes-hit](reviews/foe-takes-hit.md), [principles-audit-creatures-rig](reviews/principles-audit-creatures-rig.md) |
| alien-standee-rig | 6-pose NB3 papercraft `AlienStandeeRig` & `AlienCodeMotionLayer` across all 78 alien enemies (centered spin, tractor beam, boss KO, damage wear) | constant | P1 | foe-hit | done v0.1.439 | [principles-audit-creatures-rig](reviews/principles-audit-creatures-rig.md) |
| fighter-reacts-to-set | 16-bone Mashimaro skeletal hero leaps, throws, parries & celebrates with facial/cosmetic acting | constant | P1 | fighter-joy | done v0.1.439 | [fighter-reacts-to-set](reviews/fighter-reacts-to-set.md), [principles-audit-creatures-rig](reviews/principles-audit-creatures-rig.md) |
| creature-face | Eyes blink, pupils dart, face swaps per reaction | constant | P2 | fighter-blink-3step | done v0.1.439 | [principles-audit-creatures-rig](reviews/principles-audit-creatures-rig.md) |
| creature-wear-and-tremor | Low-HP shiver, bandages, sweat, KO stars, red frame | often | P2 | foe-cornered-seam | done v0.1.439 | [principles-audit-creatures-rig](reviews/principles-audit-creatures-rig.md) |
| creature-mood-overlays | zZz, sweat, sparkles, rage aura; victory hop; streak pill | often | P3 | fighter-sleepy-zzz | done v0.1.439 | [principles-audit-creatures-rig](reviews/principles-audit-creatures-rig.md) |
| creature-pet-and-poke | Tapped fighter blushes, foe squishes, 5× spin | sometimes | P3 | foe-rage-spin | done v0.1.439 | [principles-audit-creatures-rig](reviews/principles-audit-creatures-rig.md) |
| creature-idle-life | Breath, sway, ears, tail, posture, shadow, fidgets | constant | P4 | enemy-sprite-idle-loop | done v0.1.439 | [principles-audit-creatures-rig](reviews/principles-audit-creatures-rig.md) |
| paper-heroes | 15 painted paper heroes: rest, 45 signature acts, reactions, spins that show the cardboard back | constant | P1 | hero-act-topple, hero-act-slip, hero-act-roar, fighter-joy, fighter-tx-combat-interrupt | done v0.1.467 | [paper-heroes](reviews/paper-heroes.md) |
| painted-wardrobe | 149 painted things to wear: propeller, halos, wings, flames, scarf tails and floating cards move by themselves | constant | P1 | wardrobe-hats, wardrobe-kit | done | [painted-wardrobe](reviews/painted-wardrobe.md) |
| living-items | 24 painted things to wear with a life of their own; the souvenir card at the end of a Summit Peak climb | constant | P1 | living-hats, living-kit, lab-souvenir | done | [living-items](reviews/living-items.md) |
| skeletal-rig-wardrobe | 15 playable Mashimaro/mochi plush skeletal heroes (incl. Monkey & Axolotl), 50+ free cosmetics (6 slots incl. `neck`), 10 Eye Styles, 23 gameplay emotions, 8 emotes & Free Style Store | constant | P1 | rig-emote-boogie, rig-emote-zoomies, rig-store-equip, axolotl-living-idle | done v0.1.439 | [skeletal-rig-wardrobe](reviews/skeletal-rig-wardrobe.md), [principles-audit-creatures-rig](reviews/principles-audit-creatures-rig.md) |
| rig-paper-coherence | 15 skeletal heroes unified with NB3 cut-paper world & alien standees: warm `#342119` tapered boil ink, `2.1u` Pass-0 die-cut cardstock + kraft bevel, matte gouache + pigment pooling, 5-biome ambient grading & 6fps `StageAtmosphereOverlay` grain, 3/4 RIGHT combat stance, and 16/20/8fps stepped pose cadence w/ 60fps root lunges | constant | P1 | rig-stage-coherence, rig-stage-coherence-mobile, rig-combat-cadence | done | [rig-paper-coherence](reviews/rig-paper-coherence.md) |

## Menu and shared pieces

| Surface | What the player sees | Seen | Priority | Shot | Status | Review |
|---|---|---|---|---|---|---|
| screen-change | Menu → map → fight → results → camp swap | often | P1 | menu-to-summit | done v0.1.438 | [screen-change](reviews/screen-change.md), [principles-audit-shared-legacy](reviews/principles-audit-shared-legacy.md) |
| button-press | Pressed button dims & depresses physically | constant | P2 | btn-tactile-press | done v0.1.438 | [principles-audit-shared-legacy](reviews/principles-audit-shared-legacy.md) |
| spotlight-coach | Dark cutout scrim illuminates focus area; top-left combat / bottom-right menu fighter chats; animated gloved hand beckons interactive targets | constant | P1 | spotlight-menu | done v0.1.438 | [spotlight-coach](reviews/spotlight-coach.md), [principles-audit-shared-legacy](reviews/principles-audit-shared-legacy.md) |
| papercraft-primitives | StitchedButton, PaperSlider, TheaterCurtain, ManilaTabs, ScallopedHeader, EvoBadge & tactile paper chrome | constant | P2 | settings-sheet-toggle, btn-tactile-press | done v0.1.438 | [principles-audit-shared-legacy](reviews/principles-audit-shared-legacy.md) |
| audio-studio-sheet | In-app Audio Studio modal, mixer sliders, TransportDock meters & SongSwitcherPill | sometimes | P3 | — | done v0.1.438 | [principles-audit-shared-legacy](reviews/principles-audit-shared-legacy.md) |
