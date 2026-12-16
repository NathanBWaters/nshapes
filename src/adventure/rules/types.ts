/**
 * Rule & Modifier vocabulary shared by fighter passives, skill trees, evolutions,
 * 30-Node Synergy Graph mechanics, and adventure weapons (interpreted by `rules/engine.ts`).
 */
import type { Color, Shape } from '@/types';
import type { EvoScaleFormula } from '../data/evoScaling';
import type { SynergyAttrId } from '../data/synergyIds';

export type { EvoScaleFormula, SynergyAttrId };

export type SynergyFilterGroupId =
  | 'destruction' | 'board_wipe' | 'field_size' | 'board_power' | 'sticky' | 'marks'
  | 'burn' | 'links' | 'holo' | 'echoes' | 'parries' | 'streaks' | 'time' | 'hazards'
  | 'coins' | 'shields' | 'hints' | 'vitality' | 'max_hearts' | 'prism'
  | 'color' | 'shape' | 'number' | 'shading';

export type WeaponTriggerKind =
  | 'explosion' | 'laser' | 'fire' | 'ricochet' | 'echo'
  | 'heal' | 'coin' | 'time' | 'hint' | 'growth';

export type TrickKind =
  | 'magnet' | 'bounty' | 'mirror' | 'odd' | 'album' | 'twin' | 'fog' | 'curse' | 'chain' | 'thorn' | 'rust'
  | 'tar' | 'decoy' | 'fuse' | 'ice' | 'chest' | 'tightrope' | 'potato' | 'wild'
  | 'lasso' | 'bowling' | 'pendulum' | 'long_shot' | 'bingo' | 'gravity' | 'compactor'
  | 'giant_card' | 'paint_roller' | 'neat_freak' | 'polar_opposites' | 'keystone' | 'golden_goose';

export type EchoPriorityMode = 'hazards_marks_holo' | 'evo_charge' | 'same_number';

export interface RefillBiasSpec {
  forceColor?: Color;
  forceShape?: Shape;
  forceNumber?: 1 | 2 | 3 | 'same_as_matched';
  balanced123?: boolean;
  triColorHolo?: boolean;
  makeHolo?: boolean;
  count?: number;
  banishColors?: readonly Color[];
  banishShapes?: readonly Shape[];
  forbid123?: boolean;
  forbidSameNumber?: boolean;
}

export type TraitPredicate =
  | { color: Color } | { noColor: Color } | { shape: Shape } | { noShape: Shape }
  | { allDiffShape: true } | { number: 'same' | 'diff' } | { sameColor: true } | { fourFeatureRainbow: true };

export type FightCounterKey =
  | 'supernova123' | 'feedbackEchoes' | 'bankedSouls' | 'bankedEchoes'
  | 'suppressedEchoIgnitions' | 'tightropeStreak';

export type FightScalingKey =
  | 'rallyDamage' | 'echoChance' | 'burnDamage' | 'laserDamage' | 'blastDamage' | 'magnetDamage'
  | 'sameNumberDamage' | 'glassDamage' | 'bargainDamage' | 'thornDamage' | 'decoyDamage' | 'fuseDamage'
  | 'iceDamage' | 'wildChance' | 'linkDamageMult' | 'maxHints' | 'hintBridgeChance' | 'cascadeEchoDamage'
  | 'baseDamage' | 'holoMultBonus' | 'slotPowerGainBonus' | 'slotPaintScale' | 'slotPowerMult'
  | 'cardPowerBonus' | 'refillCardPowerBonus' | 'cardPowerMult' | 'burnMult' | 'blastMult'
  | 'echoDamageMult' | 'markMult' | 'comboStepDamage' | 'snowballStepBonus' | 'ricochetDamage' | 'scalingGainMult';

export type Trigger =
  | { on: 'set' } | { on: 'manualSet' } | { on: 'echoSet' } | { on: 'firstSetOfWave' }
  | { on: 'everyNthSet'; n: number } | { on: 'setsWithin'; count: number; withinMs: number }
  | { on: 'rainbow' } | { on: 'mistake' } | { on: 'healed' } | { on: 'overheal' } | { on: 'healBlocked' }
  | { on: 'hurt' } | { on: 'shieldBlocked' } | { on: 'shieldGained' } | { on: 'nineLives' }
  | { on: 'weapon'; kind: WeaponTriggerKind } | { on: 'trick'; kind: TrickKind }
  | { on: 'idle'; ms: number } | { on: 'fightStart' } | { on: 'waveStart' }
  | { on: 'evolutionStart'; otherOnly?: boolean }
  | { on: 'evolutionAscend'; otherOnly?: boolean }
  | { on: 'evolutionEnd'; otherOnly?: boolean }
  | { on: 'trapDefused' } | { on: 'bonusCardMatched' } | { on: 'markedMatched' }
  | { on: 'parry'; perfect?: boolean } | { on: 'parrySkipped' }
  | { on: 'stickyBroken'; bountyOnly?: boolean } | { on: 'stickyBurned' }
  | { on: 'hintUsed' } | { on: 'hintGained' } | { on: 'cardBurned' }
  | { on: 'linkCreated' } | { on: 'linkDestroyed' } | { on: 'boardWipe' } | { on: 'fieldGrew' }
  | { on: 'coinsEarnedMilestone'; every: number } | { on: 'rally' } | { on: 'clarity' }
  | { on: 'glassReforged' } | { on: 'fogFlipped' } | { on: 'albumComplete' } | { on: 'laserHitHolo' }
  | { on: 'offRopeSet' } | { on: 'singleChainedMatched' } | { on: 'chestUnopenedSet' }
  | { on: 'comboStep' } | { on: 'cairnChiseled' } | { on: 'cairnShattered' }
  | { on: 'emberDevoured'; whiteHotOnly?: boolean } | { on: 'ladderClimb'; minRung?: 2 | 3 | 4 }
  | { on: 'contrabandSet' } | { on: 'blindShellMatched'; focalOnly?: boolean; minVeiled?: number }
  | { on: 'stormChanged'; phase: 'start' | 'escalate' | 'satisfied' | 'end' }
  | { on: 'viperStrike'; step: 1 | 2 | 3 | 4 } | { on: 'onBeat'; minHarmony?: number };

export type CardInSetTag =
  | 'marked' | 'pinata' | 'wanted' | 'tar_orange' | 'link_triangle' | 'hot_fuse_final_2s'
  | 'thorn_final_3s' | 'fog_within_4s' | 'wild' | 'holo' | 'linked';

export type Condition =
  | { kind: 'chance'; pct: number; bonusPerStack?: { counter: FightCounterKey; pctPerStack: number; maxPct?: number } }
  | { kind: 'heartsAtMost'; n: number } | { kind: 'heartsAtLeast'; n: number } | { kind: 'heartsAbove'; n: number }
  | { kind: 'missingHeartsAtLeast'; n: number } | { kind: 'heartsFull' } | { kind: 'hasShield' }
  | { kind: 'fullHpAndShield' } | { kind: 'comboAtLeast'; n: number } | { kind: 'firstMistakeSinceSet' }
  | { kind: 'frozen' } | { kind: 'wasParry'; perfect?: boolean } | { kind: 'diffCount'; n: number } | { kind: 'rainbowSet' }
  | { kind: 'traitMatch'; match: TraitPredicate } | { kind: 'hintedSet' } | { kind: 'evolutionActive' }
  | { kind: 'timeSinceLastSetAtLeast'; ms: number; usePatientWindow?: boolean } | { kind: 'patient' }
  | { kind: 'timeSinceLastSetAtMost'; ms: number } | { kind: 'boardAtLeast'; n: number } | { kind: 'boardAtMost'; n: number }
  | { kind: 'holdingZero'; resource: 'hints' } | { kind: 'holdingAtLeast'; resource: 'hints' | 'coins'; n: number }
  | { kind: 'setInSingleRow' } | { kind: 'setInTarRow' }
  | { kind: 'cardInSet'; tag: CardInSetTag; min?: number; exclude?: boolean }
  | { kind: 'onRallyTrigger' } | { kind: 'shadingActive' } | { kind: 'manualSetOnly' }
  | { kind: 'linksAtLeast'; n: number } | { kind: 'slotPowerAtLeast'; n: number } | { kind: 'holoOnBoardAtLeast'; n: number }
  | { kind: 'traitOnBoardAtLeast'; shape?: Shape; color?: Color; n: number }
  | { kind: 'snowballAtLeast'; n: number } | { kind: 'tightropeStreakAtLeast'; n: number }
  | { kind: 'hotFusesOnBoardAtLeast'; n: number } | { kind: 'frozenIceOnBoard' }
  | { kind: 'weaponTriggeredThisSet'; weaponId: string } | { kind: 'bankedEchoesAtLeast'; n: number }
  | { kind: 'cairnInSet'; min?: number; exclude?: boolean; shatteredOnly?: boolean }
  | { kind: 'emberInSet'; min?: number; whiteHotOnly?: boolean } | { kind: 'ladderRungAtLeast'; n: number }
  | { kind: 'contrabandSet' }
  | { kind: 'focalCardTagged'; tag: 'any_special' | 'holo' | 'marked' | 'sticky' | 'hazard' | 'veiled' }
  | { kind: 'blindChainAtLeast'; n: number } | { kind: 'veiledInSetAtLeast'; min: number }
  | { kind: 'stormTierAtLeast'; n: 1 | 2 } | { kind: 'viperCoilAtLeast'; mult: number }
  | { kind: 'viperStep'; step: 1 | 2 | 3 | 4 } | { kind: 'harmonyAtLeast'; n: number }
  | { kind: 'pureColorOrShapeSet'; onRepeatOnly?: boolean } | { kind: 'setsPlayedAtLeast'; n: number }
  | { kind: 'evoAscensionAtLeast'; tier: number; ownOnly?: boolean } | { kind: 'fightMultAtLeast'; mult: number }
  | { kind: 'synergyAtLeast'; attr: SynergyAttrId; n: number } | { kind: 'cleanStreakAtLeast'; n: number }
  | { kind: 'activeEvosAtLeast'; n: number } | { kind: 'evoCounterAtLeast'; n: number } | { kind: 'evoCounterAtMost'; n: number };

export type Scale =
  | 'missingHeart' | 'shields' | 'cardsAbove12' | 'slotsBelow12' | 'maxHearts'
  | 'coinsDiv5' | 'coinsDiv10' | 'orangeOnBoard' | 'banishedColors' | 'tightropeStreak' | 'cairnTier'
  | 'harmony' | 'heldHints' | 'setsPlayed' | 'manualSets' | 'cleanStreak' | 'activeEvos' | 'totalEvoTiers'
  | 'totalSlotPower' | 'totalGrowthStacks' | 'holoOnBoard' | 'activeLinks' | 'markedOnBoard' | 'stickyOnBoard'
  | 'hazardsOnBoard' | 'parriesLanded' | 'boardWipes' | 'cardsBurned' | 'echoesFired' | 'trapsDefused'
  | 'totalBlasts' | 'overheals' | 'coinsEarned' | 'ownEvoTier'
  | 'evoCounter' | 'evoCounterSq' | 'evoCounterCube' | 'evoCounterPow2' | 'evoCounterPow3';

export type Area =
  | { shape: 'block'; cols: number; rows: number } | { shape: 'row' } | { shape: 'column' }
  | { shape: 'matched_row' } | { shape: 'matched_column' } | { shape: 'cross' } | { shape: 'magnet_row' }
  | { shape: 'around_trigger'; cols: number; rows: number } | { shape: 'random'; count: number };

export type SlotPowerTarget =
  | 'matched' | 'matched_one' | 'block3x3' | 'matched_row' | 'bottom_row' | 'tar_row' | 'new_row'
  | 'all' | 'linked' | 'single_linked' | 'reused_slots' | 'last_hit' | 'last_burned' | 'last_slot';

export type Effect =
  | { do: 'damage'; amount: number; per?: Scale; cap?: number; evoCounterKey?: FightCounterKey }
  | { do: 'convert'; to: 'power' | 'gold' | 'holo'; count: number; area?: Area; target?: 'cairn' }
  | { do: 'markCard'; count: number }
  | { do: 'shield'; amount?: number; count?: number; scope?: 'fight' | 'wave' }
  | { do: 'forfeitShield'; amount?: number; thenEffects?: Effect[] }
  | { do: 'spendTime'; seconds: number; thenEffects?: Effect[] }
  | { do: 'cleanse' } | { do: 'explode'; area: Area } | { do: 'laser'; area: Area; bonusDamage?: number }
  | { do: 'ignite'; count: number; target?: 'random' | 'neighbors' | 'row' }
  | { do: 'heal'; amount: number | 'full'; maxPerEvo?: number }
  | { do: 'coins'; amount: number; per?: Scale; cap?: number }
  | { do: 'time'; seconds: number; noRiftRetrigger?: boolean } | { do: 'hint'; amount: number }
  | { do: 'growBoard'; count: number } | { do: 'shrinkBoard'; count: number; damagePerPruned?: number }
  | { do: 'empowerBoard'; amount: number } | { do: 'empowerSlots'; amount: number; target: SlotPowerTarget }
  | { do: 'drainSlotPower'; mode: 'next_set_mult_damage' | 'coins_and_base'; damageMult?: number; coinMult?: number; baseDamagePerTen?: number; fightMultPerTen?: number }
  | { do: 'wipeBoard'; noCoinRefund?: boolean }
  | { do: 'makeSticky'; target: 'all' | 'random' | 'row' | 'right_col' | 'hinted' | 'wilds' | 'chained_partner'; count?: number; extraHealth?: number; bounty?: number; holoOnCrack?: boolean; asPinata?: boolean; alsoMark?: boolean }
  | { do: 'stripSticky'; target: 'tar_row' | 'linked' | 'all' | 'burned'; damageEach?: number; igniteRow?: boolean }
  | { do: 'purgeMarks'; damageEach?: number; claimWanted?: boolean }
  | { do: 'quenchFires'; thenEffects?: Effect[] }
  | { do: 'snapAllLinks'; damagePerLink: number; wipeAtCount?: number; fightMultPerLink?: number }
  | { do: 'drainHolo'; count: number | 'all'; damageEach?: number; slotBonusEach?: number; firePerpLaser?: boolean; fightMultEach?: number; thenEffects?: Effect[] }
  | { do: 'spendCoins'; amount: number; requireHeld?: boolean; thenEffects?: Effect[] }
  | { do: 'forfeitHints'; count: number | 'all'; minRequired?: number; maxSpent?: number; echoPerSpent?: boolean; thenEffects?: Effect[] }
  | { do: 'cutMaxHearts'; amount: number; minRemaining?: number; damagePerRemaining?: number; healToFull?: boolean; thenEffects?: Effect[] }
  | { do: 'sacrificeHeart'; amount: number; minRemaining?: number; thenEffects?: Effect[] }
  | { do: 'triggerShading'; ms: number } | { do: 'quenchShading'; thenEffects?: Effect[] }
  | { do: 'setRefillBias'; bias: RefillBiasSpec; scope?: 'next_refill' | 'matched_slots' | 'echo_slots' | 'burned_slots' | 'linked_slots' | 'reused_slots' }
  | { do: 'transformBoardCards'; target: 'random_row' | 'matched_row' | 'all_of_shape' | 'random' | 'flipped_fog' | 'last_event_slots' | 'decoy_pairs' | 'new_magnet'; count?: number; fromShape?: Shape; toShape?: Shape; toColor?: Color; makeHolo?: boolean; makeWild?: boolean; makeMarked?: boolean; echoPerDischarged?: { divisor: number; maxEchoes: number }; bonusSeconds?: number }
  | { do: 'endEvolution'; weaponId?: string } | { do: 'upgradeParryToPerfect' }
  | { do: 'widenParryWindow'; pct: number; uses?: number }
  | { do: 'advanceScoop'; amount: number } | { do: 'releaseBankedEchoes'; max?: number; wipeAtCount?: number }
  | { do: 'addFightScaling'; stat: FightScalingKey; amount?: number; multiply?: number; cap?: number; oncePerFight?: boolean }
  | { do: 'addFightMult'; mode: 'add' | 'multiply' | 'set'; amount: number; key?: string; label?: string; per?: Scale; cap?: number; evoCounterKey?: FightCounterKey; oncePerFight?: boolean; synergy?: SynergyAttrId }
  | { do: 'scaleSlotPower'; factor: number; target?: SlotPowerTarget; minAdd?: number; capPerSlot?: number }
  | { do: 'multiplyCardPower'; factor: number; target?: 'all' | 'holo' | 'marked' | 'sticky' | 'matched_row'; minAdd?: number }
  | { do: 'ascendEvolution'; target?: 'self' | 'other' | 'all'; amount?: number }
  | { do: 'damageEvo'; formula: EvoScaleFormula; cap?: number } | { do: 'bumpEvoCounter'; amount: number }
  | { do: 'spendEvoCounter'; amount: number | 'all'; minRequired?: number; thenEffects?: Effect[]; perSpent?: { slotPowerEach?: number; slotPowerTarget?: SlotPowerTarget; damageEach?: number; coinsEach?: number; holoEach?: number; shieldEvery?: number; healEvery?: number } }
  | { do: 'suppressEvolution'; target?: 'other' | 'self'; thenEffects?: Effect[] }
  | { do: 'resetCombo'; damagePerStep?: number; fightMultPerStep?: number; thenEffects?: Effect[] }
  | { do: 'resetSnowball'; damagePerStack: number; fightMultPerStack?: number; triggerWipe?: boolean }
  | { do: 'addSnowball'; amount: number } | { do: 'shatterGlass'; nextSetMult?: number; blastArea?: Area }
  | { do: 'shatterColor'; wipeThreshold?: number } | { do: 'shatterRusted'; triggerWipe?: boolean; noCoinRefund?: boolean }
  | { do: 'detonateFuses'; triggerWipe?: boolean } | { do: 'defuseFuses'; healIfAny?: number; hintIfAny?: number }
  | { do: 'unlockAllCurses'; damageEach: number } | { do: 'sproutThorns'; count: number; bonusDamage?: number }
  | { do: 'duplicateCards'; count: number; makeSticky?: boolean; bounty?: number } | { do: 'spawnChests'; count: number }
  | { do: 'passHotPotato'; damage: number; empowerSlot?: number }
  | { do: 'cleanseOneHazard'; empowerLinkedSlot?: number; fallbackLinks?: number }
  | { do: 'rewindLink'; count: number; fallbackCreate?: boolean }
  | { do: 'sacrificeDecoy'; blastRowDamage?: number; thenEffects?: Effect[] }
  | { do: 'goldenBlastAdjacent' } | { do: 'bankSoul'; triggerAt: number; maxHeartOnce?: boolean; burstDamage?: number }
  | { do: 'addEvoCounter'; key: FightCounterKey; amount: number }
  | { do: 'linkMatchedSlots'; count?: number; oldToNewMagnet?: boolean }
  | { do: 'refireLeftWeapon'; times: number } | { do: 'resetAlbum' }
  | { do: 'simplify'; ms: number } | { do: 'doubleNext' } | { do: 'freeze'; ms: number } | { do: 'redeal' }
  | { do: 'autoSet'; priority?: EchoPriorityMode; noRiftRetrigger?: boolean }
  | { do: 'comboStep'; amount: number } | { do: 'extendEvolutions'; ms: number; target?: 'all' | 'self' | 'other' }
  | { do: 'nextSetMultiplier'; times: number } | { do: 'ricochet'; count: number } | { do: 'link'; count: number }
  | { do: 'emptyHeart'; amount: number; fill?: boolean; maxPerFight?: number } | { do: 'advanceTricks'; ms: number }
  | { do: 'chiselCairns'; amount: number; resetErosion?: boolean }
  | { do: 'igniteEmbers'; count: number; target?: 'random' | 'neighbors' | 'row'; whiteHot?: boolean }
  | { do: 'freezeEmbers'; ms: number } | { do: 'chargeEvolutions'; amount: number }
  | { do: 'revealShells'; ms: number; bonusPower?: number } | { do: 'extendStorm'; ms: number; satisfy?: boolean }
  | { do: 'extendViperChain'; ms: number } | { do: 'addHarmony'; amount: number } | { do: 'rechargeStamp' };

export interface Rule {
  trigger: Trigger;
  when?: Condition[];
  effects: Effect[];
  callout?: string;
  everyNth?: number;
  maxPerFight?: number;
  maxPerWave?: number;
  maxPerEvo?: number;
  maxPerTurn?: number;
}

export interface Modifiers {
  setDamage?: number;
  conditionalDamage?: { when: Condition[]; amount: number }[];
  setDamagePerScale?: { scale: Scale; amount: number; cap?: number; when?: Condition[] }[];
  conditionalMultiplier?: { when: Condition[]; multiplier: number }[];
  setMultPerScale?: { scale: Scale; perUnit: number; mode?: 'additive' | 'compounding'; cap?: number; when?: Condition[] }[];
  evoDamage?: { when?: Condition[]; formula: EvoScaleFormula; cap?: number; label?: string }[];
  evoMultiplier?: { when?: Condition[]; formula: EvoScaleFormula; cap?: number; label?: string }[];
  evoGainBonus?: number;
  suppressOtherEvos?: boolean;
  compoundingMult?: number;
  holoMultBonus?: number;
  slotPowerGainBonus?: number;
  mirrorSlotBonus?: number;
  evoChargeSpeedBonus?: number;
  overchargeTargetReduction?: number;
  blastMult?: number;
  burnMult?: number;
  echoDamageMult?: number;
  earlySetMultPenalty?: { untilSet: number; mult: number };
  rainbowMultiplierBonus?: number;
  holoChance?: number;
  evolutionDurationMs?: number;
  otherEvoDurationScale?: number;
  encoreFinaleCoins?: number;
  maxHearts?: number;
  coinPercent?: number;
  startingShields?: number;
  freeMistakes?: number;
  unbreakableGlass?: boolean;
  passiveTuning?: Record<string, number>;
  // 28-Node Evolution Standing Behavior Modifiers
  rallyEveryN?: number;
  suppressFire?: boolean;
  dullLasers?: { markCards: boolean; cardPowerBonus: number };
  blastShieldSpec?: { protect: 'rusting' | 'marked_and_holo' | 'holos' | 'linked' | 'all'; ageRustSteps?: number; slotBonus?: number; secondsOncePerSet?: number };
  ricochetCircleBonus?: { pct: number; maxPct: number; refillCircle: boolean };
  ricochetCompactRebounce?: { pctPerMissingSlot: number; maxPct: number; shrinkPerHit: number };
  interceptBoardWipe?: { mode: 'ricochet_storm' | 'anchor_links' | 'wild_anchor' | 'time_anchor' };
  refillBias?: RefillBiasSpec;
  echoRefillBias?: RefillBiasSpec;
  echoPriority?: EchoPriorityMode;
  suppressEchoesWhileFrozen?: { maxBank: number };
  suppressEchoBankCount?: number;
  cancelEchoIgnitions?: { count: number; bonusEchoDamage: number; healAmount: number };
  mirrorSymmetricAxis?: { holoChancePct: number };
  stickyProtectsSnowball?: boolean;
  upgradeParryToPerfect?: boolean;
  blockHealing?: boolean;
  understudyCopyBothWhenCompact?: boolean;
  understudyDoubleLeftInShading?: boolean;
  matchLockedCursesWithHeart?: { damageMult: number; shieldOnce: boolean };
  curseFlipPink?: boolean;
  wildCountsAsRainbow?: boolean;
  chainSameNumberLock?: { sameNumberBonus: number };
  clarityLockSameNumber?: { sameNumberMult: number };
  wildsArriveSticky?: { crackCoins: number };
  chestCompactMode?: { growthPerSet: number; biteThreshold: number; biteHearts: number };
  chestWipeDoubleAndRespawn?: boolean;
  twinAutoLink?: { damagePerLink: number };
  fogFlipBlue?: boolean;
  linkedRefillStickyMarked?: { bounty: number };
  linkedRefillSameNumber?: { slotBonus: number };
  banishStampedAlbumColors?: { maxBanished: number; damagePerBanished: number };
  evoLocalEchoChancePerStack?: { pctPerEcho: number; maxPct: number; damagePerEcho: number };
  markedCardBonusCoins?: number;
  // Weapon growth & trick modifiers
  clockSlowPct?: number; hintHeldDamage?: number; doubleClarityChance?: number; magnetMarks?: number;
  keepLinks?: number; linkDamageBonusPct?: number; bountyCards?: number; mirrorDepth?: number; potatoFasterMs?: number;
  iceSetsLess?: number; curseMultiplierBonus?: number; curseFlatDamage?: number; rustSetsLess?: number;
  tarRows?: number; fuseHotMs?: number; offRopeBonus?: number; glassSpares?: number; wildMax?: number;
  magnetDamage?: number; bountyDamage?: number; mirrorDamage?: number; oddOneOutDamage?: number;
  missingHeartDamage?: number; snowballStep?: number; snowballMax?: number; albumDamage?: number;
  glassDamage?: number; glassWindowMs?: number; wildChance?: number; twinChance?: number; twinDamage?: number;
  fogChance?: number; fogBonus?: number; fogHolo?: number; encoreDamage?: number; curseChance?: number;
  chainDamage?: number; thornChance?: number; thornDamage?: number; rustGold?: number; tarDamage?: number;
  decoyChance?: number; decoyDamage?: number; fuseChance?: number; fuseDamage?: number; frozenDamage?: number;
  chestStart?: number; chestGrowth?: number; tightropeDamage?: number; potatoDamage?: number;
  // 13 New Armory Weapons (Lasso, Bowling, Pendulum, Long Shot, Bingo, Gravity, Compactor, Giant, Paint, Neat, Polar, Keystone, Goose)
  lassoPerCard?: number;
  bowlingDamage?: number;
  pendulumDamage?: number;
  longShotBasePct?: number;
  longShotPerCardPct?: number;
  bingoDamage?: number;
  fallingPower?: number;
  compactorCrushDamage?: number;
  compactorSlamDamage?: number;
  giantCardMult?: number;
  giantCardBonusMult?: number;
  paintPower?: number;
  neatClusterPct?: number;
  polarMultPct?: number;
  keystoneCrowns?: number;
  gooseHoloChance?: number;
  gooseGoldCoins?: number;
  // Evolution behavior modifiers for the 13 new weapons
  lassoBlastsCaught?: boolean;
  bingoEmpowersLineSlots?: number;
  fallingEmpowersLandedSlots?: number;
  paintRollerAlsoMarks?: boolean;
  gooseDoubleHatch?: boolean;
  giantCardAutoHolo?: boolean;
  neatClusterAutoHolo?: boolean;
  polarTrueOppositeBonus?: number;
}

export interface RuleSource { rules?: Rule[]; modifiers?: Modifiers }
