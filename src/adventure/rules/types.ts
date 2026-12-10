/**
 * The rule vocabulary shared by fighter passives, skill-tree nodes, per-weapon
 * timed evolutions, 30-Node Synergy Graph mechanics, and adventure weapons.
 * Content is written as data in these shapes; the engine (rules/engine.ts) is
 * the only thing that interprets them.
 *
 * A Rule is "when TRIGGER happens (and every CONDITION holds), do EFFECTS".
 * A Modifier is a standing change to how the fight works while it is active.
 */
import type { Color, Shape } from '@/types';
import type { EvoScaleFormula } from '../data/evoScaling';
import type { SynergyAttrId } from '../data/synergyIds';

export type { EvoScaleFormula, SynergyAttrId };

/**
 * 25 compact Armory filter groups: 20 core chips + 5 trait chips
 * (`color`, `shape`, `number` expand inline sub-chips for their granular nodes).
 */
export type SynergyFilterGroupId =
  | 'destruction'
  | 'board_wipe'
  | 'field_size'
  | 'board_power'
  | 'sticky'
  | 'marks'
  | 'burn'
  | 'links'
  | 'holo'
  | 'echoes'
  | 'parries'
  | 'streaks'
  | 'time'
  | 'hazards'
  | 'coins'
  | 'graces'
  | 'shields'
  | 'hints'
  | 'vitality'
  | 'max_hearts'
  | 'prism'
  | 'color'
  | 'shape'
  | 'number'
  | 'shading';

/** Weapon effects the board can produce. Rules can listen for them or cause them. */
export type WeaponTriggerKind =
  | 'explosion' | 'laser' | 'fire' | 'ricochet' | 'echo'
  | 'heal' | 'coin' | 'time' | 'hint' | 'grace' | 'growth';

/** Payouts of the trick weapons (engine/gear.ts) that rules can react to. */
export type TrickKind =
  | 'magnet' | 'bounty' | 'mirror' | 'odd' | 'album' | 'twin' | 'fog' | 'curse' | 'chain' | 'thorn' | 'rust'
  | 'tar' | 'decoy' | 'fuse' | 'ice' | 'chest' | 'tightrope' | 'potato' | 'wild';

/** Smart Echo Set targeting selector modes for `autoSet` / Echo Stone evolutions. */
export type EchoPriorityMode = 'hazards_marks_holo' | 'evo_charge' | 'same_number';

/**
 * Board-sculpting & trait-banishment refill directive used by `setRefillBias`
 * and standing `Modifiers.refillBias` / `Modifiers.echoRefillBias`.
 */
export interface RefillBiasSpec {
  /** Force refilled cards to this color (`red`=Orange, `green`=Blue, `purple`=Pink) */
  forceColor?: Color;
  /** Force refilled cards to this shape (`oval`=Circle, `diamond`=Triangle, `squiggle`=Bolt) */
  forceShape?: Shape;
  /** Force refilled cards to a specific number or the matched Set's shared number */
  forceNumber?: 1 | 2 | 3 | 'same_as_matched';
  /** Refill cleared slots as a balanced 1, 2, 3 trio */
  balanced123?: boolean;
  /** Refill cleared slots as one Orange, one Blue, and one Pink Holo card */
  triColorHolo?: boolean;
  /** Refilled cards also arrive Holographic */
  makeHolo?: boolean;
  /** Limit how many cards in the refill receive the forced trait (default: all) */
  count?: number;
  /** Banish these colors from dealt refills */
  banishColors?: readonly Color[];
  /** Banish these shapes from dealt refills */
  banishShapes?: readonly Shape[];
  /** Forbid 1-2-3 number spreads on refills (bias toward matching existing numbers) */
  forbid123?: boolean;
  /** Forbid Same-Number repeats on refills (bias toward 1-2-3 spreads) */
  forbidSameNumber?: boolean;
}

/** Trait predicate evaluated against the currently scored Set. */
export type TraitPredicate =
  | { color: Color }
  | { noColor: Color }
  | { shape: Shape }
  | { noShape: Shape }
  | { allDiffShape: true }
  | { number: 'same' | 'diff' }
  | { sameColor: true }
  | { fourFeatureRainbow: true };

/** Per-evolution or fight-scoped internal counter keys. */
export type FightCounterKey =
  | 'supernova123'
  | 'feedbackEchoes'
  | 'bankedSouls'
  | 'bankedEchoes'
  | 'suppressedEchoIgnitions'
  | 'tightropeStreak';

/** Permanent fight-long weapon / rule scaling stat keys mutated by `addFightScaling`. */
export type FightScalingKey =
  | 'rallyDamage'
  | 'echoChance'
  | 'burnDamage'
  | 'laserDamage'
  | 'blastDamage'
  | 'magnetDamage'
  | 'sameNumberDamage'
  | 'glassDamage'
  | 'bargainDamage'
  | 'thornDamage'
  | 'decoyDamage'
  | 'fuseDamage'
  | 'iceDamage'
  | 'wildChance'
  | 'linkDamageMult'
  | 'maxHints'
  | 'hintBridgeChance'
  | 'cascadeEchoDamage'
  // ── Exponential / Second-Order Scaling Tracks ──
  | 'baseDamage'
  | 'holoMultBonus'
  | 'slotPowerGainBonus'
  | 'slotPaintScale'
  | 'slotPowerMult'
  | 'cardPowerBonus'
  | 'refillCardPowerBonus'
  | 'cardPowerMult'
  | 'burnMult'
  | 'blastMult'
  | 'echoDamageMult'
  | 'markMult'
  | 'comboStepDamage'
  | 'snowballStepBonus'
  | 'ricochetDamage'
  | 'scalingGainMult';

export type Trigger =
  /** A Set was scored (player manual Set OR Echo Set, after damage is dealt) */
  | { on: 'set' }
  /** Only player-matched manual Sets (excludes auto-matched Echo Sets) */
  | { on: 'manualSet' }
  /** Specifically an Echo / auto-matched Set finished resolving */
  | { on: 'echoSet' }
  /** The first Set of each wave */
  | { on: 'firstSetOfWave' }
  /** Every Nth manual Set this fight (counted from the start of the fight) */
  | { on: 'everyNthSet'; n: number }
  /** N Sets inside a sliding window of `withinMs` (fires once, then the window restarts) */
  | { on: 'setsWithin'; count: number; withinMs: number }
  | { on: 'rainbow' }
  | { on: 'mistake' }
  /** The player regained hearts */
  | { on: 'healed' }
  /** The player healed while already at full hearts */
  | { on: 'overheal' }
  /** A heal was blocked by `blockHealing` (Devil's Bargain Hollow Vessel) */
  | { on: 'healBlocked' }
  /** The player lost or spent hearts */
  | { on: 'hurt' }
  /** An Overshield absorbed a hit (mistake, trap, bomb, thorn, Hot Potato, or foe strike) */
  | { on: 'shieldBlocked' }
  /** The player gained 1+ Overshield */
  | { on: 'shieldGained' }
  /** Orange Tabby's Nine Lives triggered at 0 hearts */
  | { on: 'nineLives' }
  /** A weapon effect fired (from a weapon, a rule, or an evolution) */
  | { on: 'weapon'; kind: WeaponTriggerKind }
  /** A trick weapon paid out (the marked card matched, the chest opened…) */
  | { on: 'trick'; kind: TrickKind }
  /** No Set for this long (fires once per idle stretch) */
  | { on: 'idle'; ms: number }
  | { on: 'fightStart' }
  | { on: 'waveStart' }
  /** Any weapon evolution ignited (`otherOnly: true` ignores the rule's own weapon) */
  | { on: 'evolutionStart'; otherOnly?: boolean }
  /** Any permanent weapon evolution completed an Overcharge cycle and ascended (`otherOnly: true` ignores own weapon) */
  | { on: 'evolutionAscend'; otherOnly?: boolean }
  /** Any weapon evolution expired (`otherOnly: true` ignores the rule's own weapon) */
  | { on: 'evolutionEnd'; otherOnly?: boolean }
  | { on: 'trapDefused' }
  /** A Set included a power, gold, or holo card */
  | { on: 'bonusCardMatched' }
  /** A Set included at least one marked card (generic mark or magnet/bounty/chain/etc.) */
  | { on: 'markedMatched' }
  /** A Parry (or specifically a Perfect Parry when `perfect: true`) landed */
  | { on: 'parry'; perfect?: boolean }
  /** A foe's telegraphed attack finished unparried (skipped parry) */
  | { on: 'parrySkipped' }
  /** A Sticky (+1 health) card cracked or broke (`bountyOnly: true` restricts to Piñatas) */
  | { on: 'stickyBroken'; bountyOnly?: boolean }
  /** A fire cascade hit a Sticky card */
  | { on: 'stickyBurned' }
  /** The player spent a hint (button or auto-hint) */
  | { on: 'hintUsed' }
  /** The player gained a hint */
  | { on: 'hintGained' }
  /** A grace turned a near-miss into a Set or saved a heart */
  | { on: 'graceUsed' }
  /** The player gained a grace */
  | { on: 'graceGained' }
  /** The player forfeited or burned a grace via rule/evolution */
  | { on: 'graceForfeited' }
  /** A burning card burned out */
  | { on: 'cardBurned' }
  /** A new board Link was created */
  | { on: 'linkCreated' }
  /** A card was destroyed because it was linked to a destroyed card */
  | { on: 'linkDestroyed' }
  /** A full Board Wipe resolved */
  | { on: 'boardWipe' }
  /** The board grew by 1+ cards */
  | { on: 'fieldGrew' }
  /** Fires every time cumulative battle coins earned crosses a multiple of `every` */
  | { on: 'coinsEarnedMilestone'; every: number }
  /** Rally Horn fired its Rally hit */
  | { on: 'rally' }
  /** Clarity Lens simplified the board */
  | { on: 'clarity' }
  /** Glass Sword reforged from shattered */
  | { on: 'glassReforged' }
  /** A face-down Fog Lantern card flipped face-up */
  | { on: 'fogFlipped' }
  /** Collector's Album completed all pages */
  | { on: 'albumComplete' }
  /** A laser beam crossed a Holographic card */
  | { on: 'laserHitHolo' }
  /** Tightrope: player matched an off-rope Set */
  | { on: 'offRopeSet' }
  /** Chain Gang: player matched only 1 of a Chained pair */
  | { on: 'singleChainedMatched' }
  /** Greedy Chest: a Set was scored while a Chest remained unopened on board */
  | { on: 'chestUnopenedSet' }
  /** Speed Combo gained 1+ steps */
  | { on: 'comboStep' }
  /** Panda landed a valid Set while holding 1+ Grudges (detonating stored Grudges) */
  | { on: 'grudgeRelease' }
  /** Cairn Turtle: a Sticky Cairn was chiseled up a Tier */
  | { on: 'cairnChiseled' }
  /** Cairn Turtle: a Cairn shattered (Capstone or Monolith Crash or Board Wipe) */
  | { on: 'cairnShattered' }
  /** Cinder Drake: 1+ live Embers were devoured in a Set */
  | { on: 'emberDevoured'; whiteHotOnly?: boolean }
  /** Prism Frog: climbed to a higher Chromatic Ladder rung */
  | { on: 'ladderClimb'; minRung?: 2 | 3 | 4 }
  /** Bandit Raccoon: forged an exact 1-trait near-miss into a full Contraband Set */
  | { on: 'contrabandSet' }
  /** Crafty Platypus: matched 1+ Veiled blind-memory shells (optionally requiring `minVeiled` shells) */
  | { on: 'blindShellMatched'; focalOnly?: boolean; minVeiled?: number }
  /** Storm Jellyfish: Voltaic Storm phase transition */
  | { on: 'stormChanged'; phase: 'start' | 'escalate' | 'satisfied' | 'end' }
  /** Snap Viper: Coiled Ambush / Fang Chain strike step */
  | { on: 'viperStrike'; step: 1 | 2 | 3 | 4 }
  /** March Hare: landed a Set On-Beat inside the 4/4 Pocket */
  | { on: 'onBeat'; minHarmony?: number };

export type CardInSetTag =
  | 'marked'
  | 'pinata'
  | 'wanted'
  | 'tar_orange'
  | 'link_triangle'
  | 'hot_fuse_final_2s'
  | 'thorn_final_3s'
  | 'fog_within_4s';

export type Condition =
  | {
      kind: 'chance';
      pct: number;
      /** Optional dynamic bonus odds per counter stack (e.g. Supernova Core +10% per 1-2-3 Set) */
      bonusPerStack?: { counter: FightCounterKey; pctPerStack: number; maxPct?: number };
    }
  | { kind: 'heartsAtMost'; n: number }
  | { kind: 'heartsAtLeast'; n: number }
  | { kind: 'heartsAbove'; n: number }
  | { kind: 'missingHeartsAtLeast'; n: number }
  | { kind: 'heartsFull' }
  | { kind: 'hasShield' }
  | { kind: 'fullHpAndShield' }
  | { kind: 'comboAtLeast'; n: number }
  /** First mistake since the last valid Set (caps repeatable mistake-reward farming) */
  | { kind: 'firstMistakeSinceSet' }
  /** Clock & foe are currently frozen (Deep Freeze / Freeze) */
  | { kind: 'frozen' }
  /** Foe is currently Staggered after a Parry */
  | { kind: 'foeStaggered' }
  /** The Set being scored has exactly this many all-different attributes */
  | { kind: 'diffCount'; n: number }
  | { kind: 'rainbowSet' }
  /** Granular card-trait predicate on the matched Set (Orange/Blue/Pink, Circles/Triangles/Bolts, 1-2-3, Same-Number, exclusions) */
  | { kind: 'traitMatch'; match: TraitPredicate }
  /** The Set being scored used a hinted card (manual Hint button) */
  | { kind: 'hintedSet' }
  | { kind: 'evolutionActive' }
  /** Real elapsed time since last Set >= `ms` (or `patientWindowMs(d)` when `usePatientWindow: true`) */
  | { kind: 'timeSinceLastSetAtLeast'; ms: number; usePatientWindow?: boolean }
  /** A Patience Set: real elapsed gap >= `patientWindowMs(d)` (5000ms base, shortened by Penguin skills) */
  | { kind: 'patient' }
  | { kind: 'timeSinceLastSetAtMost'; ms: number }
  | { kind: 'boardAtLeast'; n: number }
  /** Compact-board threshold (`d.board.length <= n`) */
  | { kind: 'boardAtMost'; n: number }
  /** Player currently holds 0 Graces or 0 Hints */
  | { kind: 'holdingZero'; resource: 'graces' | 'hints' }
  /** Player currently holds at least `n` Graces, Hints, or battle Coins */
  | { kind: 'holdingAtLeast'; resource: 'graces' | 'hints' | 'coins'; n: number }
  /** All 3 matched cards lie in the same horizontal row */
  | { kind: 'setInSingleRow' }
  /** All 3 matched cards lie inside the Sticky Tar Pit row */
  | { kind: 'setInTarRow' }
  /** Matched Set includes at least `min` (default 1) — or excludes (`exclude: true`) — card(s) carrying `tag` */
  | { kind: 'cardInSet'; tag: CardInSetTag; min?: number; exclude?: boolean }
  /** Current Set is a Rally Horn trigger Set (wave opener or every Nth Set) */
  | { kind: 'onRallyTrigger' }
  /** Shading is currently ON (via Surge or `triggerShading`) */
  | { kind: 'shadingActive' }
  /** Restricts rule to manual player Sets (ignores Echo Sets) */
  | { kind: 'manualSetOnly' }
  /** At least `n` active Links currently exist on the board */
  | { kind: 'linksAtLeast'; n: number }
  /** Total permanent `slotBonus` across all board slots is at least `n` */
  | { kind: 'slotPowerAtLeast'; n: number }
  /** At least `n` Holo cards currently sit on the board */
  | { kind: 'holoOnBoardAtLeast'; n: number }
  /** At least `n` cards matching `shape`/`color` currently sit on the board */
  | { kind: 'traitOnBoardAtLeast'; shape?: Shape; color?: Color; n: number }
  /** Snowball stacks >= `n` */
  | { kind: 'snowballAtLeast'; n: number }
  /** Consecutive Tightrope on-rope Sets >= `n` */
  | { kind: 'tightropeStreakAtLeast'; n: number }
  /** At least `n` Long Fuse cards are currently hot (final 4s) on the board */
  | { kind: 'hotFusesOnBoardAtLeast'; n: number }
  /** At least 1 Ice Block is currently frozen on the board */
  | { kind: 'frozenIceOnBoard' }
  /** A specific weapon fired on this Set (e.g. Amplifier Coil Overvolt Arc) */
  | { kind: 'weaponTriggeredThisSet'; weaponId: string }
  /** At least `n` suppressed Echoes are banked */
  | { kind: 'bankedEchoesAtLeast'; n: number }
  /** Cairn Turtle: Set includes (or excludes) live/shattered Cairn card(s) */
  | { kind: 'cairnInSet'; min?: number; exclude?: boolean; shatteredOnly?: boolean }
  /** Cinder Drake: Set includes at least `min` live Ember card(s) */
  | { kind: 'emberInSet'; min?: number; whiteHotOnly?: boolean }
  /** Prism Frog: current Chromatic Ladder rung >= `n` */
  | { kind: 'ladderRungAtLeast'; n: number }
  /** Bandit Raccoon: current Set is a Contraband Set */
  | { kind: 'contrabandSet' }
  /** Monkey: 3rd-tapped focal card carries `tag` */
  | { kind: 'focalCardTagged'; tag: 'any_special' | 'holo' | 'marked' | 'sticky' | 'hazard' | 'veiled' }
  /** Crafty Platypus: consecutive manual blind-shell match chain >= `n` (Echo-safe) */
  | { kind: 'blindChainAtLeast'; n: number }
  /** Crafty Platypus: current manual Set contains at least `min` face-down Veiled shells (Echo-safe) */
  | { kind: 'veiledInSetAtLeast'; min: number }
  /** Storm Jellyfish: active (or just-ended) Storm tier >= `n` */
  | { kind: 'stormTierAtLeast'; n: 1 | 2 }
  /** Snap Viper: current or just-spent Coil multiplier >= `mult` */
  | { kind: 'viperCoilAtLeast'; mult: number }
  /** Snap Viper: current Set is Fang Chain strike step `step` */
  | { kind: 'viperStep'; step: 1 | 2 | 3 | 4 }
  /** March Hare: current Harmony stacks >= `n` */
  | { kind: 'harmonyAtLeast'; n: number }
  /** All 3 matched cards share the same color OR all 3 share the same shape */
  | { kind: 'pureColorOrShapeSet'; onRepeatOnly?: boolean }
  // ── Exponential / Late-Fight Threshold Conditions ──
  /** Total Sets played in this fight (manual + Echo) >= `n` */
  | { kind: 'setsPlayedAtLeast'; n: number }
  /** Owning (or any) active permanent evolution has reached Ascension Tier >= `tier` */
  | { kind: 'evoAscensionAtLeast'; tier: number; ownOnly?: boolean }
  /** Combined compounding `fightMults` product >= `mult` */
  | { kind: 'fightMultAtLeast'; mult: number }
  /** Live Synergy Graph counter `d.synergy[attr]` >= `n` */
  | { kind: 'synergyAtLeast'; attr: SynergyAttrId; n: number }
  /** Unbroken clean streak >= `n` */
  | { kind: 'cleanStreakAtLeast'; n: number }
  /** Count of currently active weapon evolutions >= `n` */
  | { kind: 'activeEvosAtLeast'; n: number }
  /** Live battle Evolution Counter (`run.evoCounter`) >= `n` */
  | { kind: 'evoCounterAtLeast'; n: number }
  /** Live battle Evolution Counter (`run.evoCounter`) <= `n` */
  | { kind: 'evoCounterAtMost'; n: number };

/** What a scaling effect counts (damage/coins `per` one of these). */
export type Scale =
  | 'grace'
  | 'grudgeReleased'
  | 'missingHeart'
  | 'shields'
  | 'cardsAbove12'
  | 'slotsBelow12'
  | 'maxHearts'
  | 'coinsDiv5'
  | 'coinsDiv10'
  | 'orangeOnBoard'
  | 'banishedColors'
  | 'tightropeStreak'
  | 'cairnTier'
  | 'harmony'
  | 'heldHints'
  // ── Exponential / Fight-Cumulative Scales ──
  | 'setsPlayed'
  | 'manualSets'
  | 'cleanStreak'
  | 'activeEvos'
  | 'totalEvoTiers'
  | 'totalSlotPower'
  | 'totalGrowthStacks'
  | 'holoOnBoard'
  | 'activeLinks'
  | 'markedOnBoard'
  | 'stickyOnBoard'
  | 'hazardsOnBoard'
  | 'parriesLanded'
  | 'boardWipes'
  | 'cardsBurned'
  | 'echoesFired'
  | 'trapsDefused'
  | 'totalBlasts'
  | 'overheals'
  | 'coinsEarned'
  | 'ownEvoTier'
  // ── Shared Battle Evolution Counter (`EVO`) ──
  | 'evoCounter'
  | 'evoCounterSq'
  | 'evoCounterCube'
  | 'evoCounterPow2'
  | 'evoCounterPow3';

/** Board shapes for area effects. Positions follow the 3-column grid. */
export type Area =
  | { shape: 'block'; cols: number; rows: number }
  | { shape: 'row' }
  | { shape: 'column' }
  | { shape: 'matched_row' }
  | { shape: 'matched_column' }
  | { shape: 'cross' }
  | { shape: 'magnet_row' }
  | { shape: 'around_trigger'; cols: number; rows: number }
  | { shape: 'random'; count: number };

/** Target selector for permanent Board-Slot Power (`empowerSlots`). */
export type SlotPowerTarget =
  | 'matched'
  | 'matched_one'
  | 'block3x3'
  | 'matched_row'
  | 'bottom_row'
  | 'tar_row'
  | 'new_row'
  | 'all'
  | 'linked'
  | 'single_linked'
  | 'reused_slots'
  | 'last_hit'
  | 'last_burned'
  | 'last_slot';

export type Effect =
  /** Hit the foe; with `per`, the amount is multiplied by that count (optional `cap` clamps the total) */
  | { do: 'damage'; amount: number; per?: Scale; cap?: number; evoCounterKey?: FightCounterKey }
  /** Turn random (or `area` / `'cairn'`) plain cards into Power (+5 dmg), Gold (+3¢), or Holo (+4 dmg & ×1.2) cards */
  | { do: 'convert'; to: 'power' | 'gold' | 'holo'; count: number; area?: Area; target?: 'cairn' }
  /** Place generic Synergy marks on `count` selectable board cards (feeds `marks`) */
  | { do: 'markCard'; count: number }
  /** Grant Overshield(s) blocking ANY 1 heart loss (`scope: 'wave'` clears on NEXT_WAVE, default `'fight'` caps at MAX_SHIELDS=5) */
  | { do: 'shield'; amount?: number; count?: number; scope?: 'fight' | 'wave' }
  /** Spend/shatter `amount` (default 1) of your Overshield(s) to run `thenEffects` (anti-Shield burst) */
  | { do: 'forfeitShield'; amount?: number; thenEffects?: Effect[] }
  /** Spend `seconds` from the fight clock (or deal self-tempo cost on untimed levels) to run `thenEffects` (anti-Time burst) */
  | { do: 'spendTime'; seconds: number; thenEffects?: Effect[] }
  /** Full clean Board Wipe (destroys every card including locked, defuses bombs/snares) */
  | { do: 'cleanse' }
  /** Destroy cards (they pay their normal collateral reward) */
  | { do: 'explode'; area: Area }
  | { do: 'laser'; area: Area; bonusDamage?: number }
  | { do: 'ignite'; count: number; target?: 'random' | 'neighbors' | 'row' }
  | { do: 'heal'; amount: number | 'full'; maxPerEvo?: number }
  | { do: 'coins'; amount: number; per?: Scale; cap?: number }
  | { do: 'time'; seconds: number; noRiftRetrigger?: boolean }
  | { do: 'hint'; amount: number }
  | { do: 'grace'; amount: number }
  /** Add cards to the board (capped at MAX_BOARD = 21) */
  | { do: 'growBoard'; count: number }
  /** Shrink the board down to MIN_BOARD = 6 (2×3); optional `damagePerPruned` deals burst per removed card */
  | { do: 'shrinkBoard'; count: number; damagePerPruned?: number }
  /** Temporary Card Power: every card currently on the board gains `+amount` canonical `bonusPoints` */
  | { do: 'empowerBoard'; amount: number }
  /** Permanent Board-Slot Power: permanently adds `+amount` damage to `RunState.slotBonus[pos]` (persists across refills) */
  | { do: 'empowerSlots'; amount: number; target: SlotPowerTarget }
  /** Drain all permanent Board-Slot Power (`slotBonus`) into a huge one-shot payoff (optionally banking permanent fightMult per 10 drained) */
  | { do: 'drainSlotPower'; mode: 'next_set_mult_damage' | 'coins_and_base'; damageMult?: number; coinMult?: number; baseDamagePerTen?: number; fightMultPerTen?: number }
  /** Shatter EVERY non-locked card on board (including Sticky cards, paying all bounties synchronously), emit `boardWipe`, and deal fresh */
  | { do: 'wipeBoard'; noCoinRefund?: boolean }
  /** Apply Sticky (+1 health) to cards (Piñata, Monolith, Phoenix Pyre, Permafrost Glue, Hint Bounties) */
  | {
      do: 'makeSticky';
      target: 'all' | 'random' | 'row' | 'right_col' | 'hinted' | 'wilds' | 'chained_partner';
      count?: number;
      extraHealth?: number;
      bounty?: number;
      holoOnCrack?: boolean;
      asPinata?: boolean;
      /** @deprecated Piñatas (`bounty > 0`) are automatically Marks via `isCardMarked`; kept optional for backwards-compat */
      alsoMark?: boolean;
    }
  /** Strip Sticky health off cards instantly for speed, damage, or fire spread */
  | { do: 'stripSticky'; target: 'tar_row' | 'linked' | 'all' | 'burned'; damageEach?: number; igniteRow?: boolean }
  /** Claim/purge all Marks or remaining Wanted cards on the board at once */
  | { do: 'purgeMarks'; damageEach?: number; claimWanted?: boolean }
  /** Quench/cancel pending or next Fire cascade cleanly (obeys Synchronous Fire Law) and run `thenEffects` */
  | { do: 'quenchFires'; thenEffects?: Effect[] }
  /** Sever every active Link at once for `+damagePerLink` (and optional permanent fightMult per link); triggers Board Wipe if >= `wipeAtCount` snapped */
  | { do: 'snapAllLinks'; damagePerLink: number; wipeAtCount?: number; fightMultPerLink?: number }
  /** Drain Holo status from board card(s) into damage, slot power, perpendicular laser, permanent fightMult, and composable `thenEffects` */
  | {
      do: 'drainHolo';
      count: number | 'all';
      damageEach?: number;
      slotBonusEach?: number;
      firePerpLaser?: boolean;
      fightMultEach?: number;
      thenEffects?: Effect[];
    }
  /** Spend battle coins mid-fight (gated on holding >= `amount` when `requireHeld` is true) to run `thenEffects` */
  | { do: 'spendCoins'; amount: number; requireHeld?: boolean; thenEffects?: Effect[] }
  /** Forfeit 1 or all Graces (optionally requiring `minRequired`) to run `thenEffects` */
  | { do: 'forfeitGrace'; count: number | 'all'; minRequired?: number; thenEffects?: Effect[] }
  /** Forfeit Hints (optionally capped at `maxSpent` and/or firing 1 Echo per spent) to run `thenEffects` */
  | { do: 'forfeitHints'; count: number | 'all'; minRequired?: number; maxSpent?: number; echoPerSpent?: boolean; thenEffects?: Effect[] }
  /** Permanently reduce Max Hearts (requires `maxHearts >= (minRemaining ?? 1) + amount`) for Brotato glass-cannon payoffs */
  | { do: 'cutMaxHearts'; amount: number; minRemaining?: number; damagePerRemaining?: number; healToFull?: boolean; thenEffects?: Effect[] }
  /** Spend current heart(s) (requires `hearts >= (minRemaining ?? 1) + amount`) to run `thenEffects` */
  | { do: 'sacrificeHeart'; amount: number; minRemaining?: number; thenEffects?: Effect[] }
  /** Activate Shading ON for `ms` on any 3+ trait board */
  | { do: 'triggerShading'; ms: number }
  /** Flatten/quench Shading back to Solid immediately and run `thenEffects` */
  | { do: 'quenchShading'; thenEffects?: Effect[] }
  /** Queue or update trait refill sculpting/banishment bias */
  | {
      do: 'setRefillBias';
      bias: RefillBiasSpec;
      scope?: 'next_refill' | 'matched_slots' | 'echo_slots' | 'burned_slots' | 'linked_slots' | 'reused_slots';
    }
  /** Rewrite traits or statuses on live board cards (row to Triangles, Bolts to Circles, 4 Wilds, reveal Fog/Decoys, etc.) */
  | {
      do: 'transformBoardCards';
      target: 'random_row' | 'matched_row' | 'all_of_shape' | 'random' | 'flipped_fog' | 'last_event_slots' | 'decoy_pairs' | 'new_magnet';
      count?: number;
      fromShape?: Shape;
      toShape?: Shape;
      toColor?: Color;
      makeHolo?: boolean;
      makeWild?: boolean;
      makeMarked?: boolean;
      echoPerDischarged?: { divisor: number; maxEchoes: number };
      bonusSeconds?: number;
    }
  /** Immediately end the owning (or specified) evolution early */
  | { do: 'endEvolution'; weaponId?: string }
  /** Queue upgrading the next Parry into a Perfect Parry */
  | { do: 'upgradeParryToPerfect' }
  /** Widen the next Parry window by `pct`% (e.g. +50%) */
  | { do: 'widenParryWindow'; pct: number; uses?: number }
  /** Extend the active Parry Stagger duration by `ms` (when foe is currently Staggered) */
  | { do: 'extendStagger'; ms: number }
  /** Advance Axolotl's Big Scoop countdown by `amount` (fires Big Scoop immediately if it hits 0) */
  | { do: 'advanceScoop'; amount: number }
  /** Release all banked Echoes at once (capped at `max`, or triggers Board Wipe at `wipeAtCount`) */
  | { do: 'releaseBankedEchoes'; max?: number; wipeAtCount?: number }
  /** Permanently scale a weapon or global combat stat for the rest of the fight */
  | { do: 'addFightScaling'; stat: FightScalingKey; amount?: number; multiply?: number; cap?: number; oncePerFight?: boolean }
  /** Balatro-style per-source compounding ×Mult bucket (`key` defaults to owning sourceRef; distinct keys multiply `∏`) */
  | {
      do: 'addFightMult';
      mode: 'add' | 'multiply' | 'set';
      amount: number;
      key?: string;
      label?: string;
      per?: Scale;
      cap?: number;
      evoCounterKey?: FightCounterKey;
      oncePerFight?: boolean;
      synergy?: SynergyAttrId;
    }
  /** Exponentially multiply existing permanent Board-Slot Power on targeted slots */
  | {
      do: 'scaleSlotPower';
      factor: number;
      target?: SlotPowerTarget;
      minAdd?: number;
      capPerSlot?: number;
    }
  /** Exponentially multiply temporary Card Power (`bonusPoints`) on targeted board cards */
  | {
      do: 'multiplyCardPower';
      factor: number;
      target?: 'all' | 'holo' | 'marked' | 'sticky' | 'matched_row';
      minAdd?: number;
    }
  /** Advance Overcharge/Ascension on active permanent evolutions (or charge charging evolutions) */
  | { do: 'ascendEvolution'; target?: 'self' | 'other' | 'all'; amount?: number }
  /** Deal hit or folded Set damage computed from the shared battle Evolution Counter (`EVO`) */
  | { do: 'damageEvo'; formula: EvoScaleFormula; cap?: number }
  /** Directly increment the player's per-battle Evolution Counter (`run.evoCounter += amount`) */
  | { do: 'bumpEvoCounter'; amount: number }
  /** Anti-Evo cash-in: spend `amount` (or `'all'`) of `run.evoCounter` to supercharge another system */
  | {
      do: 'spendEvoCounter';
      amount: number | 'all';
      minRequired?: number;
      thenEffects?: Effect[];
      perSpent?: {
        slotPowerEach?: number;
        slotPowerTarget?: SlotPowerTarget;
        damageEach?: number;
        coinsEach?: number;
        holoEach?: number;
        shieldEvery?: number;
        healEvery?: number;
      };
    }
  /** Anti-Evo suppress: end another active evolution early to fuel a huge cross-system burst */
  | { do: 'suppressEvolution'; target?: 'other' | 'self'; thenEffects?: Effect[] }
  /** Reset universal Speed Combo to 0 and cash in `damagePerStep` / `fightMultPerStep` + composable `thenEffects` */
  | {
      do: 'resetCombo';
      damagePerStep?: number;
      fightMultPerStep?: number;
      thenEffects?: Effect[];
    }
  /** Reset Snowball stacks to 0 for burst damage, optional permanent fightMult per stack, and optional Board Wipe */
  | { do: 'resetSnowball'; damagePerStack: number; fightMultPerStack?: number; triggerWipe?: boolean }
  /** Add `amount` directly to Snowball stacks */
  | { do: 'addSnowball'; amount: number }
  /** Intentionally shatter Glass Sword for a finisher payoff */
  | { do: 'shatterGlass'; nextSetMult?: number; blastArea?: Area }
  /** Shatter every card on board matching the scored Set's color (and Wipe if >= `wipeThreshold` shattered) */
  | { do: 'shatterColor'; wipeThreshold?: number }
  /** Shatter all Rusted cards on board (and optionally Wipe with no coin refund) */
  | { do: 'shatterRusted'; triggerWipe?: boolean; noCoinRefund?: boolean }
  /** Detonate every live Long Fuse card on board (and optionally Wipe) */
  | { do: 'detonateFuses'; triggerWipe?: boolean }
  /** Safely defuse all live Long Fuse cards (canceling fire) */
  | { do: 'defuseFuses'; healIfAny?: number; hintIfAny?: number }
  /** Unlock every locked Cursed card on board immediately for `damageEach` */
  | { do: 'unlockAllCurses'; damageEach: number }
  /** Sprout `count` new Thorn cards on board */
  | { do: 'sproutThorns'; count: number; bonusDamage?: number }
  /** Duplicate `count` board cards as Twins (optionally Sticky with `bounty`) */
  | { do: 'duplicateCards'; count: number; makeSticky?: boolean; bounty?: number }
  /** Spawn `count` fresh Greedy Chests on the board */
  | { do: 'spawnChests'; count: number }
  /** Pass Hot Potato automatically for bonus damage and optional slot power */
  | { do: 'passHotPotato'; damage: number; empowerSlot?: number }
  /** Cleanse 1 Hazard (empowering a Linked slot), or Link `fallbackLinks` pairs if 0 Hazards exist */
  | { do: 'cleanseOneHazard'; empowerLinkedSlot?: number; fallbackLinks?: number }
  /** Rewind `count` destroyed Link(s) back onto the board (creating new ones if `fallbackCreate`) */
  | { do: 'rewindLink'; count: number; fallbackCreate?: boolean }
  /** Sacrifice a live Decoy card, optionally blast its row once for `blastRowDamage`, and run `thenEffects` */
  | { do: 'sacrificeDecoy'; blastRowDamage?: number; thenEffects?: Effect[] }
  /** Make all Golden Rusted cards blast adjacent cards without clearing themselves */
  | { do: 'goldenBlastAdjacent' }
  /** Bank 1 Overheal Soul; at `triggerAt` Souls grant +1 Max Heart (once per fight) and `burstDamage` */
  | { do: 'bankSoul'; triggerAt: number; maxHeartOnce?: boolean; burstDamage?: number }
  /** Increment an evolution-scoped or fight-scoped counter */
  | { do: 'addEvoCounter'; key: FightCounterKey; amount: number }
  /** Link matched slots together (or link old Magnet slot to new Magnet slot) */
  | { do: 'linkMatchedSlots'; count?: number; oldToNewMagnet?: boolean }
  /** Re-fire Understudy's left neighbor weapon `times` times */
  | { do: 'refireLeftWeapon'; times: number }
  /** Reset Collector's Album to start a fresh 6-page collection */
  | { do: 'resetAlbum' }
  /** One active attribute becomes the same on every card for a while (the board gets easier) */
  | { do: 'simplify'; ms: number }
  /** The next weapon trigger happens twice */
  | { do: 'doubleNext' }
  /** Stop the clock and the foe's timers */
  | { do: 'freeze'; ms: number }
  /** Re-deal every card that isn't armored; the foe's draw effects don't apply */
  | { do: 'redeal' }
  /** Match an Echo Set for the player (respects `takeDouble`, with optional smart priority targeting) */
  | { do: 'autoSet'; priority?: EchoPriorityMode; noRiftRetrigger?: boolean }
  /** Add universal Speed Combo steps (grants +1 base Set dmg per step for all fighters) */
  | { do: 'comboStep'; amount: number }
  /** Extend active weapon evolutions by `ms` (`target: 'self'` extends self only, `'other'` extends allies only) */
  | { do: 'extendEvolutions'; ms: number; target?: 'all' | 'self' | 'other' }
  /** Next manual Set deals this many times damage (stacks additively, capped at BASE_RULES.maxNextSetMultiplier) */
  | { do: 'nextSetMultiplier'; times: number }
  /** Destroy random cards, collateral damage each (emits a ricochet trigger) */
  | { do: 'ricochet'; count: number }
  /** Link random pairs of board positions (a destroyed linked card takes its partner with it) */
  | { do: 'link'; count: number }
  /** Raise max hearts (`fill: true` also heals it; `maxPerFight` caps total gains from this source) */
  | { do: 'emptyHeart'; amount: number; fill?: boolean; maxPerFight?: number }
  /** Fast-forward beneficial trick timers (Ice thaw, Rust aging, Fog lift, Curse→reward, Fuse→hot) without penalizing lethal timers */
  | { do: 'advanceTricks'; ms: number }
  /** Cairn Turtle: chisel all live Cairns up by `amount` Tier(s) and optionally reset Erosion */
  | { do: 'chiselCairns'; amount: number; resetErosion?: boolean }
  /** Cinder Drake: kindle `count` live Embers (never leaves onFire=true) */
  | { do: 'igniteEmbers'; count: number; target?: 'random' | 'neighbors' | 'row'; whiteHot?: boolean }
  /** Cinder Drake: freeze/extend all live Ember timers by `ms` */
  | { do: 'freezeEmbers'; ms: number }
  /** Advance all charging weapon evolutions by `amount` tick(s) */
  | { do: 'chargeEvolutions'; amount: number }
  /** Mimic Octopus: X-ray all Veiled shells for `ms` (optional `+bonusPower`) without breaking blind bonus */
  | { do: 'revealShells'; ms: number; bonusPower?: number }
  /** Storm Jellyfish: extend active Storm timer by `ms` (optionally satisfying the survival check) */
  | { do: 'extendStorm'; ms: number; satisfy?: boolean }
  /** Snap Viper: extend active 3s Fang Chain window by `ms` */
  | { do: 'extendViperChain'; ms: number }
  /** March Hare: add `amount` Harmony stacks (up to maxStacks) */
  | { do: 'addHarmony'; amount: number }
  /** Bandit Raccoon: immediately re-arm Forgery Stamp */
  | { do: 'rechargeStamp' };

export interface Rule {
  trigger: Trigger;
  when?: Condition[];
  effects: Effect[];
  /** Shown as a floater when it fires (keep it 1-3 words) */
  callout?: string;
  /** Fire only on every Nth matching trigger+when (persisted in `RunState.ruleUsageCounts`) */
  everyNth?: number;
  /** Hard cap on firings per fight */
  maxPerFight?: number;
  /** Hard cap on firings per wave */
  maxPerWave?: number;
  /** Hard cap on firings per single evolution activation */
  maxPerEvo?: number;
  /** Hard cap on firings within a single player action/turn */
  maxPerTurn?: number;
}

/**
 * Standing changes while the source is active. Values add up across sources,
 * except `*Scale` values, which multiply.
 */
export interface Modifiers {
  /** Flat damage on every Set */
  setDamage?: number;
  /** Extra flat damage on Sets meeting a condition */
  conditionalDamage?: { when: Condition[]; amount: number }[];
  /** Extra flat damage scaled by a live `Scale` counter (with optional cap & condition) */
  setDamagePerScale?: { scale: Scale; amount: number; cap?: number; when?: Condition[] }[];
  /** Extra multiplier on Sets meeting a condition (e.g. Corgi Stampede ×1.25 at 18+ board) */
  conditionalMultiplier?: { when: Condition[]; multiplier: number }[];
  /** Live scaling multiplier per Scale unit (`additive`: `1 + count * perUnit`; `compounding`: `perUnit ** count`) */
  setMultPerScale?: { scale: Scale; perUnit: number; mode?: 'additive' | 'compounding'; cap?: number; when?: Condition[] }[];
  /** Extra flat Set damage driven by the shared per-battle Evolution Counter (`run.evoCounter`) */
  evoDamage?: { when?: Condition[]; formula: EvoScaleFormula; cap?: number; label?: string }[];
  /** Set damage multiplier driven by the shared per-battle Evolution Counter (`run.evoCounter`, e.g. `E^2`, `E^3`, `2^E`, `3^E`) */
  evoMultiplier?: { when?: Condition[]; formula: EvoScaleFormula; cap?: number; label?: string }[];
  /** Bonus `+N` added to `run.evoCounter` whenever any evolution ignites or ascends */
  evoGainBonus?: number;
  /** Anti-Evo tradeoff: suppress other weapons from charging/igniting evolutions while active */
  suppressOtherEvos?: boolean;
  /** Standing compounding multiplier contributed by this source (multiplies cleanly with other sources) */
  compoundingMult?: number;
  /** Extra additive multiplier per Holo card in Set on top of `BASE_RULES.holoCardMult` */
  holoMultBonus?: number;
  /** Extra permanent Board-Slot Power added whenever `empowerSlots` paints slots */
  slotPowerGainBonus?: number;
  /** Mirror Shard: extra permanent Board-Slot Power stamped on reused slots (added to base +1) */
  mirrorSlotBonus?: number;
  /** Extra progress ticks added whenever an evolution advances */
  evoChargeSpeedBonus?: number;
  /** Reduces Overcharge target for permanent evolutions (floor 2) */
  overchargeTargetReduction?: number;
  /** Standing multiplier on Blast / Laser / Ricochet / Wipe collateral damage (default 1) */
  blastMult?: number;
  /** Standing multiplier on Burn wave damage (default 1) */
  burnMult?: number;
  /** Standing multiplier on Echo Set damage (default 1) */
  echoDamageMult?: number;
  /** Brotato early-game tradeoff: Sets 1..`untilSet` multiply by `mult` (e.g. 0.75) */
  earlySetMultPenalty?: { untilSet: number; mult: number };
  rainbowMultiplierBonus?: number;
  /** Extra % chance that a dealt card arrives as a Holo card (+4 base & ×1.2 mult) */
  holoChance?: number;
  /** Extra duration (ms) added to weapon evolutions when they ignite */
  evolutionDurationMs?: number;
  /** Multiplier applied to OTHER weapons' evolution durations (e.g. 0.5 for Encore Mask Quick Curtain) */
  otherEvoDurationScale?: number;
  /** Extra battle coins granted whenever Encore Mask's finale triggers */
  encoreFinaleCoins?: number;
  maxHearts?: number;
  coinPercent?: number;
  /** Starting persistent Overshields for this fight (capped at MAX_SHIELDS = 5) */
  startingShields?: number;
  /** Legacy alias for starting persistent Overshields (kept for skill-tree compatibility) */
  freeMistakes?: number;
  /** Glass Sword: cannot shatter while active */
  unbreakableGlass?: boolean;
  /** Tuning for the fighter's own passives, keyed by tuning name (see data/passives.ts) */
  passiveTuning?: Record<string, number>;

  // ── 28-Node Evolution Standing Behavior Modifiers ──
  /** Rally Horn: override Set cadence (e.g. 2 instead of 4 for Vanguard Blast) */
  rallyEveryN?: number;
  /** Suppress all Fire ignitions while active (Flint Spark Steam Quench) */
  suppressFire?: boolean;
  /** Prismatic Ray Dull the Beam: lasers mark + empower cards instead of destroying them */
  dullLasers?: { markCards: boolean; cardPowerBonus: number };
  /** Anti-Blast protection & conversion behavior (Blast-Proof Gold, Seraph Halo, Oracle Ward, Silent Chamber, Blast Shielding) */
  blastShieldSpec?: {
    protect: 'rusting' | 'marked_and_holo' | 'holos' | 'linked' | 'all';
    ageRustSteps?: number;
    slotBonus?: number;
    graceEveryNth?: number;
    secondsOncePerSet?: number;
  };
  /** Chaos Shard Circle Pinball: ricochets hitting Circles gain bonus rebounce & refill Circles */
  ricochetCircleBonus?: { pct: number; maxPct: number; refillCircle: boolean };
  /** Chaos Shard Pinball Cage: shrink per hit + bonus rebounce per missing slot below 12 */
  ricochetCompactRebounce?: { pctPerMissingSlot: number; maxPct: number; shrinkPerHit: number };
  /** Anti-Board-Wipe interceptor (Wipe Catcher, Heavy Iron Anchor, Wild Anchor, Anchor Time) */
  interceptBoardWipe?: { mode: 'ricochet_storm' | 'anchor_links' | 'wild_anchor' | 'time_anchor' };
  /** Standing board-sculpting / banishment refill override while active */
  refillBias?: RefillBiasSpec;
  /** Refill bias applied specifically to cards cleared by Echo Sets (Red Rum, Déjà Vu, Bolt Chain, Number Cascade) */
  echoRefillBias?: RefillBiasSpec;
  /** Smart targeting priority for Echo Sets (Resonance Wave, Buddy Gem, Twin Echoes) */
  echoPriority?: EchoPriorityMode;
  /** Ice Block Frozen Echo Bank: suppress & bank Echoes while any Ice Block is frozen */
  suppressEchoesWhileFrozen?: { maxBank: number };
  /** Temporal Rift Echo Bank: suppress next `N` Echoes to store them */
  suppressEchoBankCount?: number;
  /** Cascade Core Vent the Core: cancel next `count` Echo ignitions for permanent Echo damage + heal */
  cancelEchoIgnitions?: { count: number; bonusEchoDamage: number; healAmount: number };
  /** Mirror Shard Symmetric Axis: left-right mirror slots trigger Mirror Shard + Holo chance */
  mirrorSymmetricAxis?: { holoChancePct: number };
  /** Snowball Permafrost Glue: while any Sticky card is on board, mistakes never halve Snowball */
  stickyProtectsSnowball?: boolean;
  /** Glass Sword Razor Sacrifice: upgrade every Parry into a Perfect Parry */
  upgradeParryToPerfect?: boolean;
  /** Devil's Bargain Hollow Vessel: block all healing while active (fires `healBlocked`) */
  blockHealing?: boolean;
  /** Understudy Tight Stage: copy both left and right weapons while board < 12 */
  understudyCopyBothWhenCompact?: boolean;
  /** Understudy Shaded Double: left weapon fires twice on manual Sets during Shading */
  understudyDoubleLeftInShading?: boolean;
  /** Cursed Idol Blood Curse: allow matching still-locked Cursed cards by spending 1 heart */
  matchLockedCursesWithHeart?: { damageMult: number; graceOnce: boolean };
  /** Cursed Idol Pink Hex: cursed cards flip Pink on unlock */
  curseFlipPink?: boolean;
  /** Wild Card Joker's Shading: matching a Wild card counts as a Rainbow Set */
  wildCountsAsRainbow?: boolean;
  /** Chain Gang Twin Count Gang: Chained pairs always share the same Number */
  chainSameNumberLock?: { sameNumberBonus: number };
  /** Clarity Lens All-Same Lens: Clarity locks every board card to the same Number */
  clarityLockSameNumber?: { sameNumberMult: number };
  /** Wild Card Wild Piñata: Wild cards arrive Sticky (+1 health) and pay coins on crack */
  wildsArriveSticky?: { crackCoins: number };
  /** Greedy Chest Mimic Compact: boosted growth on <12 cards, bites if opened below threshold */
  chestCompactMode?: { growthPerSet: number; biteThreshold: number; biteHearts: number };
  /** Greedy Chest Wipe Treasure: Board Wipes open all Chests at 2× payout and spawn 2 fresh Chests */
  chestWipeDoubleAndRespawn?: boolean;
  /** Twin Seed Twin Links: Twins spawn automatically Linked and scale off active Links */
  twinAutoLink?: { damagePerLink: number };
  /** Fog Lantern Lighthouse Sweep: Fog-revealed cards flip up Blue */
  fogFlipBlue?: boolean;
  /** Web Spinner Sticky Web: newly dealt cards in Linked positions arrive Sticky & Marked */
  linkedRefillStickyMarked?: { bounty: number };
  /** Echo Chamber Same-Number Chamber: linked refills keep same Number and gain slot power */
  linkedRefillSameNumber?: { slotBonus: number };
  /** Collector's Album Banish the Commons: stamped Colors are banished from refills */
  banishStampedAlbumColors?: { maxBanished: number; damagePerBanished: number };
  /** Chain Reaction Feedback Loop: per-Echo temporary bonus Echo chance & damage during this evolution */
  evoLocalEchoChancePerStack?: { pctPerEcho: number; maxPct: number; damagePerEcho: number };
  /** Fortune's Blessing Bounty Atlas: bonus battle coins stamped onto every Marked card */
  markedCardBonusCoins?: number;

  // ── Reached through weapon growth (data/weaponGrowth.ts) ──
  /** The fight clock runs this % slower (capped at CLOCK_SLOW_CAP) */
  clockSlowPct?: number;
  /** Set damage per hint held */
  hintHeldDamage?: number;
  /** Set damage per Grace held (Second Chance hoard-vs-spend tradeoff) */
  graceHeldDamage?: number;
  /** % chance a simplify unifies a second trait as well */
  doubleClarityChance?: number;
  /** Magnet: extra marked cards on the board */
  magnetMarks?: number;
  /** Above zero: links stay on the board when a new wave starts */
  keepLinks?: number;
  /** Bounty Poster: extra wanted cards on each poster */
  bountyCards?: number;
  /** Mirror Shard: how many Sets further back the mirror remembers */
  mirrorDepth?: number;
  /** Hot Potato: it jumps this many ms sooner */
  potatoFasterMs?: number;
  /** Ice Block: it thaws this many Sets sooner */
  iceSetsLess?: number;
  /** Cursed Idol: added to what a lifted-curse card multiplies by */
  curseMultiplierBonus?: number;
  /** Cursed Idol: flat base damage added when matching a lifted-curse card */
  curseFlatDamage?: number;
  /** Rust: cards turn golden this many Sets sooner */
  rustSetsLess?: number;
  /** Tar Pit: extra sticky rows */
  tarRows?: number;
  /** Long Fuse: the short-fuse window is this many ms longer */
  fuseHotMs?: number;
  /** Tightrope: added to what a Set off the rope is multiplied by */
  offRopeBonus?: number;
  /** Glass Sword: shatters it can survive this fight */
  glassSpares?: number;
  /** Wild Card: extra wild cards allowed on the board at once */
  wildMax?: number;

  // ── Trick weapons (engine/gear.ts): a trick is on while its number is above zero ──
  /** Magnet: damage for a Set that includes the marked card */
  magnetDamage?: number;
  /** Bounty Poster: damage per matched card with the wanted value */
  bountyDamage?: number;
  /** Mirror Shard: damage for a Set that reuses a slot of the previous Set */
  mirrorDamage?: number;
  /** Odd One Out: damage for a Set with exactly one trait different (or, at 4+ traits, exactly one the same) */
  oddOneOutDamage?: number;
  /** Devil's Bargain: Set damage per missing heart (the heart it took counts) */
  missingHeartDamage?: number;
  /** Snowball: Set damage per stack, and how many stacks a wave can hold */
  snowballStep?: number;
  snowballMax?: number;
  /** Collector's Album: damage for the Set that fills the last page */
  albumDamage?: number;
  /** Glass Sword: Set damage while intact, and how long it survives without a Set */
  glassDamage?: number;
  glassWindowMs?: number;
  /** Wild Card: % chance a dealt card is wild (one on the board at a time) */
  wildChance?: number;
  /** Twin Seed: % chance a dealt card copies a card on the board, and the damage when a twin is destroyed */
  twinChance?: number;
  twinDamage?: number;
  /** Fog Lantern: % chance a dealt card starts face-down, and the damage it gains when it flips */
  fogChance?: number;
  fogBonus?: number;
  /** Fog Lantern: if > 0, lifted fog cards also arrive Holo */
  fogHolo?: number;
  /** Encore Mask: damage when an evolution ends (its opening rules also fire again) */
  encoreDamage?: number;
  /** Cursed Idol: % chance a dealt card is cursed (unmatchable for a while; then lifted bonus or curse spreads) */
  curseChance?: number;
  /** Chain Gang: damage for matching both chained cards in one Set */
  chainDamage?: number;
  /** Thorn Bush: % chance a dealt card has thorns, and the damage for matching one in time */
  thornChance?: number;
  thornDamage?: number;
  /** Rust: cards lose 1 damage per Set they sit through; a card that turns golden is worth this much */
  rustGold?: number;
  /** Tar Pit: damage for a Set that touches the sticky row */
  tarDamage?: number;
  /** Decoy: % chance a dealt card nearly copies a board card, and the damage for matching the two together */
  decoyChance?: number;
  decoyDamage?: number;
  /** Long Fuse: % chance a dealt card carries a fuse, and the damage for matching it in its last seconds */
  fuseChance?: number;
  fuseDamage?: number;
  /** Ice Block: what the thawed card is worth */
  frozenDamage?: number;
  /** Greedy Chest: the floor a new chest starts at (before opened chests raise it) and how much it grows per Set that leaves it alone */
  chestStart?: number;
  chestGrowth?: number;
  /** Tightrope: damage for a Set that touches your last one (others suffer off-rope multiplier) */
  tightropeDamage?: number;
  /** Hot Potato: damage for matching the hot card (mistakes cost an extra heart while it is out) */
  potatoDamage?: number;
}

/** Anything that can bring rules into a fight. */
export interface RuleSource {
  rules?: Rule[];
  modifiers?: Modifiers;
}
