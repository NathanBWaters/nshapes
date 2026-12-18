/** Adventure Mode — core types. */
import type { AttributeName, BoardConnection, CharacterName, Card, CardReward, Color, Shading, Shape, Weapon, PlayerStats } from '@/types';
import type { EnemyInstance, RoundStats } from '@/types/enemy';
import type { WeaponEffectResult } from '@/utils/weaponEffects';
import type { IconName } from '@/components/Icon';
import type { WardrobeAssetKey } from '@/rig/cosmeticUnlocks';
import type { FinaleBossSlug } from '@/utils/alienRoster';
import type {
  EchoPriorityMode, Effect, FightCounterKey, FightScalingKey, Modifiers,
  RefillBiasSpec, RuleSource, SynergyAttrId, SynergyFilterGroupId, TrickKind, WeaponTriggerKind,
} from './rules/types';
import type { GrowthState } from './data/weaponGrowth';
import type { SynergyCounters } from './data/synergyIds';
import type { AppliedWeaponSwap, SummitBlueprint } from './swaps/types';
import type { EvoScalingSpec } from './data/evoScaling';

export * from './swaps/types';

export type {
  EchoPriorityMode, FightCounterKey, FightScalingKey, FinaleBossSlug,
  RefillBiasSpec, SynergyAttrId, SynergyCounters, SynergyFilterGroupId,
};

export type StatUnit = '%' | 's' | 'count' | 'dmg' | '×';
export type LevelBreakpoints = readonly [number, number, number, number, number];
export interface WeaponBuild { level: number; tuning: Readonly<Record<string, number>>; }
export type WeaponBuilds = Readonly<Record<string, WeaponBuild>>;
export interface WeaponStatDef { label: string; unit: StatUnit; base: number; perLevel: number; byLevel?: LevelBreakpoints; whole?: boolean; tunable?: boolean; }

export type SynergyRole = 'producer' | 'consumer' | 'amplifier';
export type SynergyEdgeRole = 'enabler' | 'payoff' | 'anti';
export interface SynergyAttrDef { id: SynergyAttrId; label: string; filterGroup?: SynergyFilterGroupId; filterLabel: string; icon: IconName; color: string; paleBg: string; description: string; antiDescription: string; }
export interface SynergyFilterGroupDef { id: SynergyFilterGroupId; label: string; icon: IconName; color: string; paleBg: string; attrs: readonly SynergyAttrId[]; expandable?: boolean; }
export interface WeaponSynergyProfile { weaponId: string; enables: readonly SynergyAttrId[]; payoffs: readonly SynergyAttrId[]; anti: readonly SynergyAttrId[]; produces: readonly SynergyAttrId[]; consumes: readonly SynergyAttrId[]; amplifies?: readonly SynergyAttrId[]; }

export type EvolutionCondition =
  | { kind: 'color_set'; color: Color | 'any_same'; target: number; consecutive?: boolean; exclude?: boolean }
  | { kind: 'shape_set'; shape: Shape | 'any_same' | 'all_diff'; target: number; consecutive?: boolean; exclude?: boolean }
  | { kind: 'number_set'; mode: 'same' | 'diff'; value?: 1 | 2 | 3; target: number; consecutive?: boolean }
  | { kind: 'exact_diff_traits'; diffCount: 1 | 2 | 3 | 4; onlyDiffAttr?: AttributeName; onlySameAttr?: AttributeName; target: number; consecutive?: boolean }
  | { kind: 'rainbow_set'; target: number; consecutive?: boolean }
  | { kind: 'board_geometry'; geometry: 'same_row'; target: number; consecutive?: boolean }
  | { kind: 'trait_cycle'; attr: 'color' | 'shape' | 'number' }
  | { kind: 'quick_sets'; withinMs: number; target: number; consecutive?: boolean }
  | { kind: 'clean_streak'; target: number }
  | { kind: 'patient_sets'; minGapMs: number; target: number; consecutive?: boolean }
  | { kind: 'combo_reach'; minCombo: number; setsRequired?: number }
  | { kind: 'snowball_reach'; target: number }
  | { kind: 'special_cards_matched'; cardTag: 'holo' | 'wild' | 'marked' | 'boosted' | 'chained'; target: number; inSingleSet?: boolean; perSet?: boolean; exclude?: boolean; consecutive?: boolean }
  | { kind: 'trick_payout'; trick: TrickKind | 'any'; target: number; consecutive?: boolean }
  | { kind: 'weapon_proc'; procKind: WeaponTriggerKind | 'own'; target: number }
  | { kind: 'sets_or_proc'; procKind: WeaponTriggerKind; target: number; altSetsTarget: number }
  | { kind: 'synergy_delta'; attr: SynergyAttrId; target: number }
  | { kind: 'board_state'; check: 'board_at_least' | 'board_at_most' | 'hearts_full' | 'hearts_low' | 'has_shield'; threshold: number; setsRequired?: number }
  | { kind: 'parry_feat'; mode: 'any' | 'full_hearts' | 'parry_or_rainbow'; target: number }
  | { kind: 'hazard_feat'; hazardKind: 'thorn'; target: number }
  | { kind: 'resource_action'; action: 'hint_used_or_gained' | 'hinted_set' | 'unhinted_set' | 'non_marked_set' | 'shield_gained' | 'shield_blocked' | 'healed' | 'hurt' | 'heart_lost_or_spent' | 'any_evolution_started' | 'link_created' | 'link_destroyed' | 'link_created_or_destroyed' | 'sticky_broken' | 'pinata_broken' | 'double_triggered'; target: number }
  | { kind: 'understudy_mirror'; mode: 'left_weapon_proc'; target?: number };

export type WeaponEvolutionLifecycle = 'permanent' | 'one_shot' | 'timed';
export type WeaponEvolutionPhase = 'charging' | 'active' | 'cooldown';

export interface WeaponEvolutionDef {
  id: string; weaponId: string; slotIndex: 0 | 1 | 2; name: string; summary: string; tagline: string; shortVerb?: string;
  icon: IconName; accent: string; condition: EvolutionCondition; conditionText: string; conditionShort?: string;
  durationMs: number; cooldownMs?: number; oneShot?: boolean; lifecycle?: WeaponEvolutionLifecycle;
  difficultyTier?: 1 | 2 | 3; isWorkhorse?: boolean;
  enables?: readonly SynergyAttrId[]; payoffs?: readonly SynergyAttrId[]; anti?: readonly SynergyAttrId[];
  synergyTags: readonly SynergyAttrId[]; source: RuleSource;
  openingEffects?: readonly Effect[]; onAscend?: readonly Effect[];
  ascensionTargetStep?: number; resetCounters?: readonly FightCounterKey[]; evoScaling?: EvoScalingSpec;
  /** Runtime flag set by `resolveWeaponEvolution` when a Slot B swap modified the condition (allows sub-min targets 1–2) */
  swappedCondition?: boolean;
  /** Runtime Overcharge target override set by a Slot B swap (e.g. 2 for 1-Rainbow ignition) */
  swappedOverchargeTarget?: number;
}

export interface WeaponEvolutionRuntime {
  weaponId: string; evoId: string; phase: WeaponEvolutionPhase; progress: number; target: number; almostReady: boolean;
  activeRemainingMs: number; durationMs: number; cooldownRemainingMs: number; triggersCount: number;
  permanent?: boolean; ascensionTier?: number; overchargeProgress?: number; overchargeTarget?: number;
  overchargeExtendMs?: number; seenCycleValues?: (string | number)[]; synergyBaseline?: number; altSetsProgress?: number;
}

export type HeartLossSource =
  | 'mistake'
  | 'time_bomb'
  | 'snare'
  | 'parry'
  | 'thorn'
  | 'potato'
  | 'countdown'
  | 'foe'
  | 'passive';

export interface FightMetrics {
  synergy: SynergyCounters; synergyPeak: SynergyCounters; sets: number; rainbows: number;
  sameColorSets: number; colorSets: Record<Color, number>; sameShapeSets: number; oneDiffSets: number;
  sameRowSets?: number;
  numberOnlyDiffSets: number; numberTriadSets: number; purityChains: number; threeStepPurities: number;
  maxBaseDamage: number; maxSingleHit: number; maxOverkill: number; maxBoardSize: number; minBoardSize: number;
  maxCardsDestroyedInSet: number; maxCleanStreak: number; maxCombo: number; quickSets: number; patientSets: number;
  surgeSets: number; hintedSets: number; hintsUsed: number; heals: number; overheals: number; heartsLost: number;
  heartLossesBySource?: Partial<Record<HeartLossSource, number>>;
  mistakes: number; blasts: number; lasers: number; burns: number; cardsBurned: number; ricochets: number;
  maxRicochetChain: number; echoes: number; doubleEchoes: number; linksCreated: number; linksDestroyed: number;
  powerCards: number; goldCards: number; holoCards: number; bonusCardsMatched: number; pinatasBroken: number;
  stickyBroken: number; boardWipes: number; wipesCancelled: number; coinsSpent: number; shadingTriggered: number;
  shadingQuenched: number; evosEndedEarly: number; parriesSkipped: number; slotPowerAdded: number; trapsDefused: number;
  parries: number; perfectParries: number; timeGainedSec: number; doubledTriggers: number; simplifies: number;
  freezes: number; evolutionsTriggered: number; evoCounterPeak?: number; evoCounterSpent?: number;
  maxSimultaneousEvos: number; distinctWeaponsEvolved: number;
  weaponEvos: Record<string, number>; trickPayouts: Partial<Record<TrickKind, number>>; ownTriggers: Record<string, number>;
}

export type MechanicKind = 'feature' | 'threat' | 'rule' | 'fighter';
export type FeatureFlag = 'hearts' | 'gear' | 'power' | 'rainbow' | 'purity' | 'coins' | 'hints' | 'evolutions' | 'swaps';
export interface FightTip { title: string; text: string; anchor?: 'top' | 'bottom'; }
export interface LessonPage { title: string; body: string[]; demo?: MechanicDemo; }
export interface QuizQuestion { attributes: AttributeName[]; cards: DemoCard[]; explain: string; }
export type MechanicDemo =
  | { type: 'set'; attributes: AttributeName[]; valid: boolean; cards: DemoCard[]; caption: string }
  | { type: 'icons'; items: { icon: IconName; label: string; color?: string }[] };
export interface DemoCard {
  shape: Card['shape']; color: Card['color']; number: Card['number']; shading: Card['shading']; background?: Card['background'];
  modifiers?: Partial<Pick<Card, 'isDud' | 'isFaceDown' | 'health' | 'hasCountdown' | 'countdownTimer' | 'hasBomb' | 'bombTimer' | 'onFire' | 'bonusMoney' | 'bonusPoints' | 'holo' | 'marked'>>;
}
export interface MechanicDef {
  id: string; kind: MechanicKind; title: string; tagline: string; body: string[]; icon: IconName;
  demo?: MechanicDemo; enables?: FeatureFlag; coach?: string;
  camp?: { tab: 'fighters' | 'armory' | 'workshop' | 'bounties'; label: string };
  coachMark?: { on: RunEventType; text: string }; fightTips?: FightTip[]; lessons?: LessonPage[]; quiz?: QuizQuestion[];
}

export type BiomeId = 'meadow' | 'woods' | 'canyon' | 'peaks' | 'summit';
export interface BiomeDef {
  id: BiomeId; name: string; subtitle: string; starGate: number;
  colors: { sky: string; ground: string; path: string; accent: string; ink: string; skyTop?: string; skyHorizon?: string; hillFar?: string; hillNear?: string; };
  music: string; decor: IconName[]; skyIcon?: { icon: IconName; color: string };
}

export type ParryRequirement =
  | { kind: 'any' } | { kind: 'color'; color: Card['color'] } | { kind: 'shape'; shape: Card['shape'] }
  | { kind: 'all_different' } | { kind: 'exact_same'; count: 2 } | { kind: 'exact_diff'; count: 2 }
  | { kind: 'same_number' } | { kind: 'diff_number' };
export type ParryPenalty = 'heart' | 'glancing' | 'time';
export interface ParrySpec {
  attackName: string; icon: IconName; counter: ParryRequirement; cooldownMs: number; windupMs: number;
  perfectWindowMs: number; penalty: ParryPenalty; penaltyAmount?: number;
  bossEnrageDeltaMs?: number; alternateCounter?: ParryRequirement; perfectParryTimeStealSec?: number;
}
export interface RunReliefOptions {
  tailwindActive?: boolean; extraHearts?: number; timerScale?: number;
  parryWindupScale?: number; foeHpScale?: number; coinMultiplier?: number; starCap?: number;
  activeChallengeIds?: readonly string[]; challengeModifier?: ChallengeModifierSpec;
}
export interface ParryState {
  spec: ParrySpec; phase: 'calm' | 'windup'; msLeft: number; durationMs: number; warned: boolean;
  stallsUsed: number; parries: number; perfectParries: number;
  effectivePerfectWindowMs?: number; perfectStartPct?: number; perfectEndPct?: number;
}

export type ScalingTier = 'base' | 'scaling';
export interface SetFollowUpItem { label: string; amount: number; sourceRef?: string; scalingTier?: ScalingTier; causedByEvoId?: string; }
export interface BeltBadge { text: string; kind: 'flat' | 'mult' | 'fx'; }
export interface SetIgnition {
  id: number; math: FightLogSetMath; effectiveDimensions?: number; dimensionMultiplier?: number;
  followUps?: SetFollowUpItem[]; beltBadges?: Record<string, BeltBadge>; turnDamage?: number;
  parryKind?: 'parry' | 'perfect'; lethal: boolean; isBossOrElite: boolean; foeName: string;
}

export interface TraitLocks { shape?: Shape; color?: Color; number?: 1 | 2 | 3; shading?: Shading; }
export type DimensionTrait = AttributeName;
export type DimensionGateKind = 'ignite_cards' | 'all_unique_sets' | 'combo_reach' | 'parry_landed' | 'defuse_traps' | 'destroy_links' | 'same_trait_sets' | 'rainbow_sets' | 'bonus_cards';
export interface DimensionGate { kind: DimensionGateKind; target: number; label: string; fallbackSec?: number; fallbackMoves?: number; }
export interface DimensionStep { addTrait: DimensionTrait; atSec?: number; atMoves?: number; gate?: DimensionGate; }
export interface DimensionSurgeSpec { trait?: DimensionTrait; calmMs?: number; surgeMs?: number; }
export interface DimensionProfile { start: readonly DimensionTrait[]; locks?: TraitLocks; steps: readonly DimensionStep[]; surge?: DimensionSurgeSpec; }
export interface DimensionState {
  profile: DimensionProfile; unlockedTraits: AttributeName[]; nextStepIndex: number; waveElapsedMs: number;
  waveMatches: number; gateProgress: number; surgeTrait: AttributeName | null;
  lastEscalatedAtMs?: number; lastUnlockedTrait?: AttributeName | null;
}
export interface FoeDef {
  enemy?: string; alienSlug?: string; hydraPhase?: 1 | 2 | 3; name?: string; icon?: IconName;
  hp: number; taunt?: string; parry?: ParrySpec | null; dimensions?: DimensionProfile;
}

export type ChallengeDef =
  | { kind: 'noMistakes' } | { kind: 'fullHearts' } | { kind: 'enemy' }
  | { kind: 'movesLeft'; n: number } | { kind: 'timeLeft'; n: number } | { kind: 'rainbows'; n: number }
  | { kind: 'streak'; n: number } | { kind: 'hintsLeft'; n: number } | { kind: 'useHints'; n: number }
  | { kind: 'evolutions'; n: number } | { kind: 'defuseTraps'; n: number } | { kind: 'comboReach'; n: number }
  | { kind: 'bonusCards'; n: number } | { kind: 'explosions'; n: number } | { kind: 'purityChain'; n: number }
  | { kind: 'bigHit'; n: number } | { kind: 'surgeSets'; n: number }
  | { kind: 'colorSets'; color: Card['color']; n: number } | { kind: 'shapeSets'; shape: Card['shape']; n: number; consecutive?: boolean }
  | { kind: 'sameColorSets'; n: number } | { kind: 'diffNumberSets'; n: number } | { kind: 'allDiffSets'; n: number }
  | { kind: 'pinatas'; n: number } | { kind: 'parries'; n: number } | { kind: 'perfectParries'; n: number }
  | { kind: 'cardsBurned'; n: number } | { kind: 'lasers'; n: number } | { kind: 'ricochets'; n: number }
  | { kind: 'echoes'; n: number } | { kind: 'linksDestroyed'; n: number } | { kind: 'slotPowerAdded'; n: number }
  | { kind: 'holoCards'; n: number } | { kind: 'goldCards'; n: number } | { kind: 'stickyBroken'; n: number }
  | { kind: 'distinctEvolutions'; n: number } | { kind: 'doubledTriggers'; n: number } | { kind: 'timeGained'; n: number }
  | { kind: 'boardSizeReach'; n: number } | { kind: 'oneDiffSets'; n: number } | { kind: 'sameNumberSets'; n: number }
  | { kind: 'sameShapeSets'; n: number } | { kind: 'quickSets'; n: number }
  | { kind: 'noHints' } | { kind: 'maxOverkill'; n: number } | { kind: 'maxSimultaneousEvos'; n: number }
  | { kind: 'maxCardsDestroyedInSet'; n: number } | { kind: 'sameRowSets'; n: number }
  | { kind: 'colorSweep' } | { kind: 'shapeSweep' } | { kind: 'patientSets'; n: number }
  | { kind: 'speedClear'; seconds: number };

export type MainObjectiveDef = { kind: 'defeat'; label?: string } | { kind: 'guided_intro'; label?: string };
export interface ChallengeModifierSpec {
  foeHpBonusPct?: number; parrySpeedBonusPct?: number; clockPenaltyPct?: number; movesPenalty?: number;
  heartsCap?: number; heartsPenalty?: number; maxWeapons?: number; noHints?: boolean;
  timeBombs?: { every: number; seconds: number }; snares?: { every: number }; shadingSurge?: boolean;
  /** +1 Extra Trait from Turn 1 & +1 higher trait ceiling (up to 4-Trait Shading or 5-Trait Background Color). */
  extraTraits?: 1;
  /** Start immediately at the stage's maximum permanent traits (skips early 1D/2D warm-up steps). */
  instantMaxTraits?: boolean;
  /** Disable Weapon Evolutions for this fight (base weapons & matching skill only). */
  noEvolutions?: boolean;
  /** Disable Fighter passive abilities for this fight. */
  noPassives?: boolean;
  /** Block all Healing and Overshields for this fight. */
  noHealing?: boolean;
  /** Adjust starting board size (e.g. -3 for a tighter board; safe floor enforced per trait count). */
  boardSizeDelta?: number;
  /** Flip `start` cards face-down on Turn 1 and 1 more every `every` matches. */
  fogOfWar?: { start: number; every: number };
  /** Shuffle all board card positions every `N` seconds. */
  periodicShuffleSec?: number;
  /** Drop a Junk (Dud) card on Turn 1 and every `N` matches (capped so valid Sets stay plentiful). */
  dudsEvery?: number;
  /** Drop a 2-hit Armored (Sticky) card on Turn 1 and every `N` matches. */
  armorEvery?: number;
  /** Extra punishment on wrong matches: `'double_heart'` (-2♥) or `'shuffle_clock'` (scrambles board & -6s/-1 move). */
  mistakePenalty?: 'double_heart' | 'shuffle_clock';
  /** Multiply fight clock speed (e.g. `1.35` = 35% faster clock). */
  clockSpeedMult?: number;
  /** Upgrade or add a specific Counter-Parry requirement to enemy attacks. */
  forcedCounterParry?: ParryRequirement;
}
export type ChallengeMode = 'always_on' | 'toggle';
export interface LevelChallengeDef {
  id: string; title: string; description: string; stars: 1 | 2 | 3 | 4 | 5; mode: ChallengeMode;
  synergyHint?: SynergyAttrId; condition?: ChallengeDef; modifier?: ChallengeModifierSpec; coins?: number;
}
export interface LevelHazards { timeBombs?: { every: number; seconds: number }; snares?: { every: number }; }
export type UnlockableFeature = 'coins' | 'workshop' | 'bounties' | 'swaps';
export type FeatureDestination = { screen: 'camp'; tab: 'armory' | 'workshop' | 'bounties' };
export interface CampaignFeatureDef {
  id: UnlockableFeature; saveFlag: 'coinsUnlocked' | 'workshopUnlocked' | 'bountiesUnlocked' | 'swapsUnlocked';
  mechanic: string; name: string; secret: string; headline: string; tease: string; badge: string;
  accent?: string; clearLevel?: string; open?: { label: string; destination: FeatureDestination };
}
export interface RewardDef { coins: number; weapons?: string[]; character?: CharacterName; evolution?: string; cosmetics?: WardrobeAssetKey[]; swapLens?: string; unlockFeature?: UnlockableFeature; }
export type UnlockReveal =
  | { kind: 'fighter'; name: CharacterName; star: number }
  | { kind: 'weapon'; id: string; star: number; firstWeapon: boolean; level?: number; fromLevel?: number }
  | { kind: 'evolution'; id: string; weaponId?: string; star: number; firstEvolution: boolean }
  | { kind: 'cosmetic'; id: WardrobeAssetKey; star: number }
  | { kind: 'map_key'; keyId: string; star: number }
  | { kind: 'weapon_slot'; slotNumber: 4 | 5; levelId: string; star: number }
  /** Adventure Swap Lens unlocked from a World 3–5 clear or challenge */
  | { kind: 'swap_lens'; id: string; star: number; firstLens: boolean }
  /** World 3 Boss (3-10) 2nd Swap Lens Belt Slot expansion */
  | { kind: 'lens_slot'; slotNumber: 2; levelId: string; star: number }
  | { kind: 'feature'; feature: UnlockableFeature; star: number }
  | { kind: 'path'; levelId: string; star: number };
export type Unlock = UnlockReveal;
export type StarRule =
  | { kind: 'combat' }
  | { kind: 'accuracy'; threeStarMax: number; twoStarMax: number; alwaysThreeStars?: boolean }
  | { kind: 'goals'; star2: ChallengeDef; star3: ChallengeDef };
export interface LevelRules {
  attributes: AttributeName[]; boardSize?: number; moves?: number; timer?: number; hearts: number;
  startingHints?: number; noGear?: boolean; hazards?: LevelHazards; extraEvolutionDurationMs?: number;
  extraEvolutionChargeBonus?: number; shadingSurge?: boolean; dimensions?: DimensionProfile; sandbox?: boolean;
}
export interface LevelDef {
  id: string; biome: BiomeId; name: string; introduces: string; rules: LevelRules; foes: FoeDef[];
  mainObjective?: MainObjectiveDef; challenges?: readonly LevelChallengeDef[];
  clearReward?: RewardDef; challengeBonusReward?: RewardDef; challenge: ChallengeDef; starRule?: StarRule;
  coinMultiplier: number; difficulty: 1 | 2 | 3 | 4 | 5;
  rewards: { star1: RewardDef; star2: RewardDef; star3: RewardDef };
  isBoss?: boolean; finaleBossSlug?: FinaleBossSlug; isElite?: boolean;
  branchOf?: string; forkOf?: string; opensAt?: 1 | 2 | 3; unlockChallengeId?: string; recommended?: CharacterName[];
}

export interface FighterDef { name: CharacterName; shortName: string; icon: IconName; signature: string; summary: string; blurb: string; passives: readonly [PassiveId] | readonly [PassiveId, PassiveId]; }
export type WeaponGrowthSetTest = 'fullHearts' | 'sameColorAgain' | 'corners' | 'oneTwoThree' | 'hinted' | 'rainbow' | 'lowHearts' | 'unhintedHoard' | 'allDiffColor' | 'allCircle';
export type WeaponGrowthWatch =
  | { on: 'set'; test?: WeaponGrowthSetTest } | { on: 'mistake'; allRed?: boolean }
  | { on: 'weapon'; kind: WeaponTriggerKind } | { on: 'trick'; kind: TrickKind }
  | { on: 'own' } | { on: 'doubled' } | { on: 'feat'; name: string }
  | { on: 'healed' | 'overheal' | 'hurt' | 'hintUsed' | 'cardBurned' | 'linkDestroyed' | 'cardBroken' | 'evolutionStart' | 'evolutionAscend' | 'evolutionEnd' | 'trapDefused' | 'parry' | 'perfectParry' | 'boardWipe' | 'shieldBlocked' | 'markedMatched' | 'echoSet' };
export interface WeaponGrowthDef {
  watch: WeaponGrowthWatch; alsoWatch?: readonly WeaponGrowthWatch[];
  every?: number; unbroken?: boolean; chance?: number; max?: number; stat?: Record<string, number>;
  mods?: { [K in keyof Modifiers as Modifiers[K] extends number | undefined ? K : never]?: number };
  compoundingMult?: number; softCap?: { at: number; slope: number };
  now?: Effect; proc?: { on: WeaponGrowthWatch; pct: number; effect: Effect }; look: string; gives: string;
}
export interface SummitRunScaling { scalingRateMult?: number; resonanceMult?: number; startingSlotPower?: number; weaponStarforge?: Readonly<Record<string, number>>; evoMasteryMult?: number; }
export type PassiveId =
  | 'nine_lives' | 'scrappy' | 'combo' | 'hot_streak' | 'last_stand' | 'patience' | 'deep_freeze'
  | 'zoomies' | 'fetch' | 'big_scoop' | 'tidal_counter' | 'living_monument' | 'crucible_blaze'
  | 'chromatic_ladder' | 'counterfeit_stamp' | 'three_shell_finale' | 'voltaic_storm' | 'coiled_ambush'
  | 'four_four_pocket' | 'third_card_crown';
export interface PassiveDef { id: PassiveId; name: string; icon: IconName; text: string; tuning: Record<string, number>; }
export type AdventureWeapon = Weapon & RuleSource & {
  stats?: Record<string, WeaponStatDef>;
  build?: (v: Record<string, number>) => RuleSource & { description: string; shortDescription: string };
};
export interface UpgradeDef {
  id: string; name: string; icon: IconName; description: (tier: number) => string; costs: number[];
  apply: (stats: PlayerStats, tier: number, ctx: { timed: boolean }) => PlayerStats;
  mechanic: string; bonusDamage?: (tier: number) => number; coinBonusPercent?: (tier: number) => number;
}

export interface BountyStats {
  totalSets: number; rainbowSets: number; purityChains: number; threeStepPurities: number;
  flawlessTimedWins: number; maxOverkill: number; evolutionsForged: number; destructiveFights: number;
  trapsDefused: number; biggestHit: number; parriesLanded: number; fighterWins: Partial<Record<CharacterName, number>>;
}
export type BountyCategory = 'weapon_intro' | 'weapon_feat' | 'weapon_mastery' | 'mastery' | 'chaos' | 'roster' | 'explorer';
export type BountyMetricKey =
  | 'sets' | 'rainbows' | 'sameColorSets' | 'sameShapeSets' | 'oneDiffSets' | 'numberOnlyDiffSets'
  | 'numberTriadSets' | 'purityChains' | 'threeStepPurities' | 'maxBaseDamage' | 'maxSingleHit'
  | 'maxOverkill' | 'maxBoardSize' | 'maxCardsDestroyedInSet' | 'maxCleanStreak' | 'maxCombo'
  | 'quickSets' | 'patientSets' | 'surgeSets' | 'hintedSets' | 'hintsUsed' | 'heals' | 'overheals'
  | 'heartsLost' | 'mistakes' | 'blasts' | 'lasers' | 'burns' | 'cardsBurned' | 'ricochets'
  | 'maxRicochetChain' | 'echoes' | 'doubleEchoes' | 'linksCreated' | 'linksDestroyed' | 'powerCards'
  | 'goldCards' | 'holoCards' | 'bonusCardsMatched' | 'pinatasBroken' | 'stickyBroken' | 'boardWipes'
  | 'wipesCancelled' | 'coinsSpent' | 'shadingTriggered' | 'shadingQuenched' | 'evosEndedEarly'
  | 'parriesSkipped' | 'slotPowerAdded' | 'trapsDefused' | 'parries' | 'perfectParries' | 'timeGainedSec'
  | 'doubledTriggers' | 'simplifies' | 'freezes' | 'evolutionsTriggered' | 'maxSimultaneousEvos'
  | 'distinctWeaponsEvolved' | `synergy_${SynergyAttrId}` | 'synergy_field_size_max' | 'synergy_streaks_max'
  | `colorSets:${Color}` | `trick:${TrickKind}` | `own:${string}`
  | 'evolutionsForged' | 'parriesLanded' | 'perfectStages' | 'eliteClears' | 'lifetimeCoins' | 'uniqueFighterWins';
export type BountyScope = 'single_fight' | 'cumulative' | 'save';
export interface BountyDef {
  id: string; category: BountyCategory; requiresWeapon?: string; tier: 0 | 1 | 2 | 3;
  name: string; description: string; icon: IconName; scope: BountyScope; metric: BountyMetricKey;
  target: number; reward: RewardDef; rewardEvolutionId?: string; rewardWeaponId?: string;
  progress: (save: AdventureSave) => number;
}
export interface AdventureSave {
  version: 1; coins: number; lifetimeCoins: number; stars: Record<string, number>; clearedLevels?: string[];
  completedChallenges?: Record<string, string[]>; activeChallengeToggles?: Record<string, string[]>;
  plays: Record<string, number>; fighterLevels: Record<string, number>; unlockedFighters: CharacterName[];
  armory: string[]; upgrades: Record<string, number>; weaponUpgrades: Record<string, number>;
  weaponTuning: Record<string, Record<string, number>>; legacyWeaponTiers: Record<string, number>;
  coinsUnlocked: boolean; workshopUnlocked: boolean; seenMechanics: string[]; seenCoachMarks: string[];
  selectedFighter: CharacterName; charm: string | null; charms: string[]; equippedEvolutions: Record<string, string>;
  unlockedWeaponEvolutions: string[]; unlockedCosmetics?: WardrobeAssetKey[]; bountiesUnlocked: boolean;
  completedBounties: string[]; bountyProgress: Record<string, number>; bountyStats: BountyStats;
  unlockedEvolutions: string[]; discoveredEvolutions: string[]; legacyEvoMigrated?: boolean;
  musicOn: boolean; effectsOn: boolean; revealedPaths: string[];
  claimedMapKeys: Record<string, CharacterName>; consecutiveLosses?: Record<string, number>;
  hiddenPurse?: number; tailwindActive?: boolean;
  bestFoeHpPct?: Record<string, number>; endingSeen?: boolean; defeatedFinaleBosses?: FinaleBossSlug[];
  /** Swap Lenses campaign unlock flag (set on clearing 3-1) */
  swapsUnlocked: boolean;
  /** Owned singleton Swap Lens IDs (`lens:*`) */
  unlockedSwapLenses?: string[];
  /** Socketed Swap Lenses keyed by singleton `lensId` -> `{ weaponId, evoId? }` (unique weaponId values, capped at swapLensSlotsOf(save)) */
  equippedSwapLenses?: Record<string, { weaponId: string; evoId?: string }>;
  /** Saved Starfall Summit Trophy Blueprints (1 per weaponId, max 12) */
  summitBlueprints?: SummitBlueprint[];
  /** Active Trophy Blueprint ID in Adventure Mode (cap 1 active, does not consume a Lens Belt Slot) */
  activeBlueprintId?: string | null;
}

export type RunStatus = 'playing' | 'intermission' | 'won' | 'lost';
export type RunEventType =
  | 'hit' | 'rainbow' | 'heal' | 'hurt' | 'coins' | 'foe_defeated' | 'wave' | 'regen' | 'dud'
  | 'face_down' | 'card_revealed' | 'countdown' | 'bomb' | 'triple' | 'shuffle' | 'attr_shift'
  | 'card_removed' | 'time_stolen' | 'inactivity' | 'fire' | 'hint' | 'mistake' | 'time_up'
  | 'moves_out' | 'time_gain' | 'nine_lives' | 'combo' | 'hot_streak' | 'hot_streak_hit' | 'grudge'
  | 'grudge_release' | 'thick_hide' | 'last_stand' | 'patience' | 'freeze' | 'redeal' | 'scoop' | 'tidal_counter'
  | 'fetch' | 'cairn_petrify' | 'cairn_chisel' | 'cairn_shatter' | 'cairn_crumble' | 'ember_kindle'
  | 'ember_devour' | 'ember_ash' | 'ladder_climb' | 'ladder_repeat' | 'contraband' | 'stamp_ready'
  | 'felony_bust' | 'shell_veil' | 'shell_match' | 'shell_peek' | 'shell_snap' | 'storm_start'
  | 'storm_escalate' | 'storm_satisfied' | 'storm_end' | 'storm_backlash' | 'viper_strike'
  | 'viper_overextend' | 'beat_hit' | 'beat_miss' | 'monkey_crown' | 'free_mistake' | 'rule'
  | 'blast' | 'laser' | 'ricochet' | 'doubled' | 'double_ready' | 'charged' | 'empowered'
  | 'simplified' | 'simplify_end' | 'pinata' | 'pinata_break' | 'link' | 'holo_spawn' | 'marked'
  | 'purity' | 'purity_max' | 'evo_progress' | 'evo_almost' | 'evo_charge' | 'evolution_start'
  | 'evolution_ascend' | 'evolution_end' | 'evo_counter' | 'trap_placed' | 'trap_defused' | 'trap_sprung'
  | 'overkill' | 'echo' | 'link_burst' | 'grow' | 'surge_warn' | 'surge_start' | 'surge_end'
  | 'surge_hit' | 'dimension_up' | 'breather' | 'power_up' | 'parry_warn' | 'parry' | 'perfect_parry'
  | 'foe_strike' | 'parry_skipped' | 'board_wipe' | 'wipe_cancelled' | 'shrink' | 'slot_empower'
  | 'slot_drain' | 'sticky_applied' | 'sticky_stripped' | 'links_snapped' | 'holo_drained'
  | 'coins_spent' | 'shading_on' | 'shading_quenched' | 'evo_ended_early' | 'shield_gained' | 'shield_blocked';
export interface RunEvent { id: number; type: RunEventType; amount?: number; text?: string; source?: string; slots?: number[]; cards?: (Card | null)[]; clock?: true; }
export interface EventPlace { slots?: number[]; cards?: (Card | null)[]; source?: string; }

export type FightLogKind = 'set' | 'mistake' | 'burn' | 'time' | 'hint' | 'pick' | 'buy' | 'wave';
export interface FightLogCard { shape: Card['shape']; color: Card['color']; number: Card['number']; shading: Card['shading']; background?: Card['background']; points?: number; bonusPoints?: number; tags: string[]; }
export interface FightLogMathItem { label: string; amount: number; note?: string; sourceRef?: string; scalingTier?: ScalingTier; causedByEvoId?: string; }
export interface FightLogLine { type: RunEventType; amount?: number; text?: string; source?: string; sourceRef?: string; scalingTier?: ScalingTier; causedByEvoId?: string; }
export interface FightLogSetMath {
  cards: number; cardCount?: number; baseCards?: number; cardBonus?: number;
  cardPowerItems?: FightLogMathItem[]; slotBonus?: number; slotBonusItems?: FightLogMathItem[];
  collateralItems?: FightLogMathItem[]; compoundingMult?: number; cardBonusNote?: string;
  baseDamageBeforeMult?: number; synergyBonus?: number; dimensionMultiplier?: number;
  effectiveDimensions?: number; surgeMultiplier?: number; holoMultiplier?: number; activeEvoMultiplier?: number;
  collateral: Partial<Record<NonNullable<CardReward['effectType']>, number>>;
  flatBonus: number; flatItems?: FightLogMathItem[]; multiplier: number; multItems?: FightLogMathItem[];
  rainbow: boolean; matchType?: string; extra: number; extraItems?: FightLogMathItem[];
  hit: number; diffTraits: number; sinceLastMs: number; combo: number;
}
export interface FightLogEntry {
  t: number; wave: number; kind: FightLogKind; cards?: FightLogCard[]; set?: FightLogSetMath; label?: string;
  damage: number; setDamage: number; coins: number; hearts: number | null; heartsDelta: number;
  foeHp: number; foeMaxHp: number; boardSize?: number; wasFrozen?: boolean; frozenMs?: number;
  timeLeft?: number; activeEvos?: string[]; lines: FightLogLine[];
}

export interface PassiveState {
  nineLivesLeft: number; hotStreak: boolean; zoomiesIn: number; scoopIn: number;
  tidalCounters: number; cairnShatteredCount: number;
  turtleSlot: number | null; turtleSpotDamage: number; turtleSpotMisses: number;
  emberStreak: number;
  prismPrevDiff: number; prismRung: number; prismFreeNote: boolean;
  stampReady: boolean; stampProgress: number; stormTier: 0 | 1 | 2; stormMsLeft: number; stormSatisfied: boolean;
  stormAddedAttrs: AttributeName[]; stormSetsLeft: number; viperCoilMult: number; viperFlurryStep: 0 | 1 | 2 | 3;
  viperChainMsLeft: number; hareHarmony: number; hareBeatElapsedMs: number; hareFermataShield: boolean;
  harePeakToggle: boolean; platypusBlindChain: number;
}
export interface RuleRuntime { times?: number[]; fired?: boolean; matchCount?: number; fightFirings?: number; waveFirings?: number; evoFirings?: number; }
export interface FightMultBucket { key: string; value: number; stacks: number; label: string; sourceRef: string; causedByEvoId?: string; }
export interface FightScalingState {
  rallyDamageBonus?: number; rallyDamageMult?: number; echoChanceBonus?: number; burnDamageBonus?: number;
  laserDamageBonus?: number; blastDamageBonus?: number; magnetDamageBonus?: number; sameNumberDamageBonus?: number;
  glassDamageBonus?: number; bargainDamageBonus?: number; thornDamageBonus?: number; decoyDamageBonus?: number;
  fuseDamageBonus?: number; iceDamageBonus?: number; wildChanceBonus?: number; linkDamageMult?: number;
  maxHintsBonus?: number; hintBridgeChanceBonus?: number; cascadeEchoDamageBonus?: number;
  fightMults?: Record<string, FightMultBucket>;
  baseDamageBySource?: Record<string, { amount: number; label: string; causedByEvoId?: string }>;
  holoMultBonus?: number; slotPowerGainBonus?: number; slotPaintScale?: number; slotPowerMult?: number;
  cardPowerBonus?: number; refillCardPowerBonus?: number; refillCardPowerSource?: string; cardPowerMult?: number;
  burnMult?: number; blastMult?: number; echoDamageMult?: number; markMult?: number;
  comboStepDamageBonus?: number; snowballStepBonus?: number; ricochetDamageBonus?: number;
  scalingGainMult?: number; onceGuards?: Record<string, boolean>;
}
export interface SurgeState { active: boolean; msLeft: number; count: number; sets: number; surgeTrait?: AttributeName | null; calmMs?: number; surgeMs?: number; }
export interface SimplifyState { attribute: AttributeName; value: string | number; remainingMs: number; also?: { attribute: AttributeName; value: string | number }; }
export interface GearState {
  bounty: { attribute: AttributeName; value: string | number; left: number } | null;
  markerSeeded?: boolean; lastSetSlots: number[]; snowball: number; album: AttributeName[];
  albumPages?: AttributeName[]; glassBroken: boolean; glassSinceMs: number; glassReforgeStreak?: number;
  tarRow: number | null; potatoAtMs: number; mirrorMemory: number[][]; glassSparesUsed: number;
  rustGoldStamped?: Record<string, number>;
  pendulumSide?: 'top' | 'bottom' | null;
  pendulumSwings?: number;
  bingoStamps?: number[];
  bingoCount?: number;
  compactorBaseline?: number;
  lastMatchColors?: Color[];
  lastMatchShapes?: Shape[];
  gooseBroken?: boolean;
}
export type OpeningTutorialPhase = 'color' | 'shape' | 'combine' | 'weapon';
export type PatternNudgeDirection = 'try_diff' | 'try_same';
export interface OpeningTutorialState {
  phase: OpeningTutorialPhase; phaseMatches: number; colorSame: boolean; colorSameValues: Color[]; colorDiff: boolean;
  shapeSame: boolean; shapeSameValues: Shape[]; shapeDiff: boolean; combineSameColor: boolean;
  combineSameShape: boolean; combineAllDiff: boolean; weaponGiven: boolean; damageBarUnlocked: boolean;
  forceNextBlast: boolean; firstBlastLanded: boolean; breakdownInspected: boolean; pendingPhase?: OpeningTutorialPhase | null;
  consecutiveSameCount?: number; consecutiveDiffCount?: number;
  patternNudgeShown?: { same?: boolean; diff?: boolean };
  pendingPatternNudge?: PatternNudgeDirection | null;
}

export interface RunState {
  level: LevelDef; fighter: CharacterName; features: Set<FeatureFlag>; rng: number; foeRng?: number; weaponRng?: number;
  attributes: AttributeName[]; deck: Card[]; board: Card[]; connections: BoardConnection[];
  slotBonus?: number[]; slotBonusBySource?: Record<string, number>[]; burnIgnitedBy?: Record<string, string>;
  growthStatDeltas?: Record<string, Record<string, number>>; summitScaling?: SummitRunScaling;
  refillBias?: { bias: RefillBiasSpec; scope: 'next_refill' | 'matched_slots' | 'echo_slots' | 'burned_slots' | 'linked_slots' | 'reused_slots'; slots?: number[] } | null;
  shadingOverrideUntilMs?: number; fightScaling?: FightScalingState; bankedEchoes?: number;
  suppressedEchoIgnitionsLeft?: number; bankedSouls?: number; nextParryWindowBonusPct?: number; tightropeStreak?: number;
  evoCounters?: Partial<Record<FightCounterKey, number>>; destroyedLinksHistory?: BoardConnection[]; pendingBrokenLinkSlots?: number[]; coinsEarnedThisFight?: number;
  stats: PlayerStats; baseChances: Record<string, number>; weapons: Weapon[];
  hearts: number | null; maxHearts: number | null; shields: number; waveShields: number;
  wave: number; foe: EnemyInstance; foeName: string; foeIcon: IconName; foeHp: number; foeMaxHp: number;
  totalDamage: number; biggestHit: number; matches: number; manualMatches: number; mistakes: number;
  cleanStreak: number; maxCleanStreak: number;
  movesLeft: number | null; timeLeft: number | null; timeCap: number | null; timeBank: number | null;
  gear: GearState; growth: GrowthState; synergy: SynergyCounters; synergyPeak: SynergyCounters;
  fightBaseDamageBonus: number; nextSetBonusDamage?: number; pendingQuenchEffects?: Effect[];
  blankEvolutionRules?: boolean; ruleFirings?: Record<string, number>; ruleZeroOps?: Record<string, number>;
  growthMemo: { lastSetColor: string | null; lastHintAtMs: number | null }; manualHintCardIds: string[];
  elapsedMs: number; lastMatchAtMs: number; realElapsedMs: number; lastMatchRealMs: number;
  _lastMatchedNumber?: 1 | 2 | 3 | null; _lastReusedSlots?: number[];
  replacing: string[]; paidPinataIds?: string[]; burnMults?: Record<string, number>;
  hintUsedThisSet?: boolean; hintCooldownMs?: number; bonusCombo?: number;
  coins: number; status: RunStatus; endReason: 'defeated' | 'survived' | 'hearts' | null;
  challengeMet: boolean; roundStats: RoundStats; events: RunEvent[]; eventSeq: number; log: FightLogEntry[];
  bonusDamagePerMatch: number; coinBonusPercent: number; armory: string[]; weaponBuilds: WeaponBuilds;
  /** Active Weapon Swaps applied to held weapons/evolutions in this fight (Adventure Lenses/Blueprint or Summit Forge) */
  weaponSwaps?: readonly AppliedWeaponSwap[];
  passives: PassiveId[]; passive: PassiveState; ruleState: Record<string, RuleRuntime>;
  doubleNext: number; nextSetMultiplier: number; frozenMs: number;
  simplified: SimplifyState | null; surge: SurgeState | null; dimension?: DimensionState | null;
  combo: number; maxCombo: number; setsThisWave: number; overkillDamage: number;
  procAccum?: Readonly<Partial<Record<string, number>>>;
  purityChain: number; lastDiffCount: number; maxPurityChain: number;
  purityChainsTriggered: number; threeStepPuritiesTriggered: number;
  equippedEvolutions: Record<string, string>; unlockedWeaponEvolutions: string[];
  weaponEvolutions: WeaponEvolutionRuntime[]; evolutionsTriggered: number; evoCounter: number;
  evolutionLabTier: number; forgedEvolutions: string[];
  timeBombIds: string[]; hazardRefills: { timeBombs: number; snares: number };
  colorSets: Record<Card['color'], number>; shapeSets?: Record<Card['shape'], number>;
  shapeSetStreak?: Record<Card['shape'], number>; maxShapeSetStreak?: Record<Card['shape'], number>;
  trapsDefused: number; explosionsTriggered: number; bonusCardsMatched: number; pinatasMatched?: number;
  fightMetrics: FightMetrics; parry: ParryState | null; parriesLanded: number; perfectParriesLanded: number;
  lastSetIgnition: SetIgnition | null; sacrificeCooldownMs?: number; sacrificeUsedThisWave?: boolean;
  mistakeRewardUsedThisSet?: boolean; relief?: RunReliefOptions; tailwindActive?: boolean;
  activeChallengeIds?: string[]; activeChallengeModifier?: ChallengeModifierSpec; completedChallengeIds?: string[];
  devClockFrozen?: boolean; isCoop?: boolean; caged?: boolean; openingTutorial?: OpeningTutorialState | null;
}

export type CoopCombatGiftKind = 'wild_card' | 'heal' | 'cleanse';
export type CoopInboundEvent =
  | { id: string; kind: 'ally_hit'; amount: number; allyPlayerId?: string; allyName?: string; isRainbow?: boolean; isBig?: boolean; vfxSource?: string }
  | { id: string; kind: 'cross_parry'; perfect: boolean; allyPlayerId?: string; allyName?: string }
  | { id: string; kind: 'gift_received'; gift: CoopCombatGiftKind; allyPlayerId?: string; fromName?: string }
  | { id: string; kind: 'ally_rescued'; allyPlayerId?: string; rescuedName?: string; rescuerName?: string; hearts?: number; reason?: 'ally_sets' | 'ally_parry' | 'fight_won'; isLocal?: boolean }
  | { id: string; kind: 'ally_emote'; emote: string; allyPlayerId?: string; fromName?: string };
export interface CoopAllyStatus {
  playerId: string; fighter: CharacterName; name: string; hearts: number; maxHearts: number;
  caged: boolean; movesExhausted?: boolean; rescueProgress: number; rescueNeeded: number; connected: boolean; combo: number;
  wardrobe?: Partial<Record<'hat' | 'eyewear' | 'neck' | 'outfit' | 'cape' | 'prop', string>> | null;
}
export interface CoopCombatState {
  allyFighter: CharacterName; allyName: string; allyHearts: number; allyMaxHearts: number;
  allyCaged: boolean; allyMovesExhausted?: boolean; allyRescueProgress?: number; allyRescueNeeded?: number;
  allyConnected: boolean; allyCombo: number;
  allyWardrobe?: Partial<Record<'hat' | 'eyewear' | 'neck' | 'outfit' | 'cape' | 'prop', string>> | null;
  allies?: readonly CoopAllyStatus[]; giftCharge?: number; giftChargeMax?: number;
  localCaged: boolean; localMovesExhausted?: boolean; serverLocalMovesExhausted?: boolean;
  serverLocalHearts?: number; serverLocalMaxHearts?: number; connected?: boolean; isHost?: boolean;
  rescueProgress: number; rescueNeeded: number; sharedBossHp: number; sharedBossMaxHp: number;
  waveIndex?: number; totalWaves?: number;
  sharedParryPhase?: 'calm' | 'windup'; sharedParryMsLeft?: number; sharedParryDurationMs?: number;
  sharedTimeLeft?: number; sharedTimeRemainingMs?: number; sharedTimeReceivedAtMs?: number; sharedTimeSyncSeq?: number;
  sharedSynergy?: Partial<SynergyCounters>; sharedOutcome?: 'playing' | 'won' | 'lost';
  sharedDefeatReason?: 'both_caged' | 'time_up' | 'out_of_moves' | 'retreat';
  inboundEvents: readonly CoopInboundEvent[];
}
export interface CoopCombatCallbacks {
  onDealDamage: (payload: { amount: number; combo: number; isRainbow?: boolean; isSet?: boolean; vfxSource?: string }) => void;
  onParryLanded: (payload: { perfect: boolean }) => void;
  onSynergyDelta: (deltas: Partial<SynergyCounters>) => void;
  onHeartStateChange: (payload: { hearts: number; maxHearts: number; caged: boolean }) => void;
  onBoardCounterStatus: (hasCounter: boolean) => void;
  onSendGift: (gift: CoopCombatGiftKind, targetPlayerId?: string) => void;
  onSendEmote?: (emote: string) => void; onTimeDelta?: (deltaSec: number) => void;
  onMovesExhausted?: (movesUsed: number) => void; onReportTimeout?: () => void;
  onRequestSnapshot?: () => void; onCoopFightOutcome?: (outcome: 'won' | 'lost', run: RunState) => void;
}
export interface CoopCombatSession { state: CoopCombatState; callbacks: CoopCombatCallbacks; }

export type RunAction =
  | { type: 'MATCH'; cards: Card[]; rewards?: CardReward[]; effects?: WeaponEffectResult; hinted?: boolean; contraband?: boolean; resolveWeapons?: boolean }
  | { type: 'SACRIFICE'; cardIds: string[] } | { type: 'INVALID'; cards: Card[] } | { type: 'REPLACE'; ids: string[] }
  | { type: 'BURN'; card: Card } | { type: 'TICK'; ms: number } | { type: 'USE_HINT' }
  | { type: 'PEEK_SHELL'; cardId: string } | { type: 'NEXT_WAVE' } | { type: 'CLEAR_EVENTS'; upTo: number }
  | { type: 'TUTORIAL_MARK_INSPECTED' } | { type: 'DEV_SET_FOE_HP'; hp: number }
  | { type: 'DEV_FREEZE_CLOCK'; frozen?: boolean } | { type: 'DEV_TRIGGER_EVO'; weaponId?: string }
  | { type: 'DEV_ADVANCE_EVO'; weaponId?: string; amount?: number }
  | { type: 'DEV_TRIGGER_PARRY'; window?: 'windup' | 'perfect'; counter?: ParryRequirement; clear?: boolean }
  | { type: 'DEV_TOGGLE_SURGE'; active?: boolean }
  | { type: 'DEV_SWAP_LOADOUT'; fighter?: CharacterName; weaponId?: string; weaponLevel?: number; toggleWeaponId?: string }
  | { type: 'DEV_SET_HEARTS'; hearts: number } | { type: 'DEV_RESET_DUMMY' }
  | { type: 'COOP_SYNC_BOSS'; foeHp: number; foeMaxHp?: number; waveIndex?: number; totalWaves?: number; foeName?: string; allyHit?: { amount: number; allyName?: string; isRainbow?: boolean }; parry?: { phase: 'calm' | 'windup'; msLeft?: number; durationMs?: number; crossParry?: { perfect: boolean; allyName?: string } } }
  | { type: 'COOP_SYNC_SYNERGY'; counters?: Partial<SynergyCounters>; deltas?: Partial<SynergyCounters> }
  | { type: 'COOP_RECEIVE_GIFT'; gift: CoopCombatGiftKind; fromName?: string }
  | { type: 'COOP_SET_CAGED'; caged: boolean; reviveHearts?: number; rescuedByName?: string }
  | { type: 'COOP_FORCE_DEFEAT'; reason?: 'hearts' | 'time_up' | 'both_caged' | 'out_of_moves' | 'retreat' }
  | { type: 'COOP_SYNC_TIME'; timeLeft: number; timeCap?: number };
