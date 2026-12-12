/**
 * Adventure Mode — core types.
 *
 * Everything about the campaign is DATA (levels, mechanics, fighters, upgrades,
 * synergy hooks, per-weapon timed evolutions, bounties, rewards). The engine
 * reads these tables; screens render them.
 */

import type { AttributeName, BoardConnection, CharacterName, Card, CardReward, Color, Shading, Shape, Weapon, PlayerStats } from '@/types';
import type { EnemyInstance, RoundStats } from '@/types/enemy';
import type { WeaponEffectResult } from '@/utils/weaponEffects';
import type { IconName } from '@/components/Icon';
import type { WardrobeAssetKey } from '@/rig/cosmeticUnlocks';
import type { FinaleBossSlug } from '@/utils/alienRoster';
import type {
  EchoPriorityMode,
  Effect,
  FightCounterKey,
  FightScalingKey,
  Modifiers,
  RefillBiasSpec,
  RuleSource,
  SynergyAttrId,
  SynergyFilterGroupId,
  TrickKind,
  WeaponTriggerKind,
} from './rules/types';
import type { GrowthState } from './data/weaponGrowth';
import type { SynergyCounters } from './data/synergyIds';
import type { EvoScalingSpec } from './data/evoScaling';

export type {
  EchoPriorityMode,
  FightCounterKey,
  FightScalingKey,
  FinaleBossSlug,
  RefillBiasSpec,
  SynergyAttrId,
  SynergyCounters,
  SynergyFilterGroupId,
};

export type StatUnit = '%' | 's' | 'count' | 'dmg' | '×';

/** Explicit 5-element tuple of weapon values at Levels 1, 2, 3, 4, and 5. */
export type LevelBreakpoints = readonly [number, number, number, number, number];

/** How far one Armory weapon has grown: its level and its tuning tier per number. */
export interface WeaponBuild {
  level: number;
  tuning: Readonly<Record<string, number>>;
}

export type WeaponBuilds = Readonly<Record<string, WeaponBuild>>;

/** One number of a weapon (a stat for plain weapons, a rule parameter for rule weapons). */
export interface WeaponStatDef {
  label: string;
  unit: StatUnit;
  base: number;
  perLevel: number;
  /** Explicit integer/stepped Lv 1–5 breakpoints (overrides `base + perLevel * (lvl - 1)`) */
  byLevel?: LevelBreakpoints;
  /** True when the stat resolves strictly to whole integer units */
  whole?: boolean;
  /** false: levels raise it but the Workshop can't tune it */
  tunable?: boolean;
}

// 30-Node Synergy Graph (20 Core Mechanics + 10 Granular Card Traits)

/** Legacy hook role tag retained for backwards compatibility with existing UI/tests. */
export type SynergyRole = 'producer' | 'consumer' | 'amplifier';

/** Canonical 30-node Synergy Graph edge direction (`enables` / `payoffs` / `anti`). */
export type SynergyEdgeRole = 'enabler' | 'payoff' | 'anti';

export interface SynergyAttrDef {
  id: SynergyAttrId;
  label: string;
  /** Parent Armory filter group chip (`color`, `shape`, `number`, or 1:1 core group); omitted for graph-only nodes */
  filterGroup?: SynergyFilterGroupId;
  /** Compact Armory filter button label (e.g. `'Field'`, `'Speed'`, `'Time'`, `'Shield'`, `'Color'`) */
  filterLabel: string;
  icon: IconName;
  /** High-contrast accent hex (WCAG AA on paper/white) */
  color: string;
  /** Soft chip fill hex */
  paleBg: string;
  description: string;
  /** Summary of Brotato anti-stat / tradeoff builds for this node */
  antiDescription: string;
}

/** Tight Armory filter group button definition (25 total; `color`, `shape`, `number` expand sub-chips). */
export interface SynergyFilterGroupDef {
  id: SynergyFilterGroupId;
  label: string;
  icon: IconName;
  color: string;
  paleBg: string;
  /** Underlying granular `SynergyAttrId`s matched when this group is selected */
  attrs: readonly SynergyAttrId[];
  /** True for `color`, `shape`, `number` which expand inline granular sub-chips in the Armory */
  expandable?: boolean;
}

export interface WeaponSynergyProfile {
  weaponId: string;
  /** Canonical 30-node edges: nodes this base weapon produces, triggers, or sculpts toward */
  enables: readonly SynergyAttrId[];
  /** Canonical 30-node edges: nodes this base weapon scales off or rewards */
  payoffs: readonly SynergyAttrId[];
  /** Canonical 30-node edges: Brotato anti-stat / tradeoff edges (decrease, sacrifice, invert, banish) */
  anti: readonly SynergyAttrId[];
  /** Backwards-compat alias for `enables` */
  produces: readonly SynergyAttrId[];
  /** Backwards-compat alias for `payoffs` */
  consumes: readonly SynergyAttrId[];
  /** Optional backwards-compat alias */
  amplifies?: readonly SynergyAttrId[];
}

// Per-Weapon Timed Evolutions (60 Armory weapons × 3 evolutions = 180 total)

/**
 * Deterministic micro-objective conditions evaluated purely on RunState + Set context.
 * Shared 100% verbatim across combat engine, 180 evolutions, UI, and tests.
 */
export type EvolutionCondition =
  // ── SET Trait Patterns ──
  | { kind: 'color_set'; color: Color | 'any_same'; target: number; consecutive?: boolean; exclude?: boolean }
  | { kind: 'shape_set'; shape: Shape | 'any_same' | 'all_diff'; target: number; consecutive?: boolean; exclude?: boolean }
  | { kind: 'number_set'; mode: 'same' | 'diff'; value?: 1 | 2 | 3; target: number; consecutive?: boolean }
  | {
      kind: 'exact_diff_traits';
      diffCount: 1 | 2 | 3 | 4;
      /** e.g. { diffCount: 1, onlyDiffAttr: 'number', target: 3 } = "3 Sets where ONLY the number differs" */
      onlyDiffAttr?: AttributeName;
      onlySameAttr?: AttributeName;
      target: number;
      consecutive?: boolean;
    }
  | { kind: 'rainbow_set'; target: number; consecutive?: boolean }
  | {
      kind: 'board_geometry';
      geometry: 'same_row';
      target: number;
      consecutive?: boolean;
    }
  /** Match 1 all-same Set for each of the 3 values of `attr` (e.g. Orange + Blue + Pink Sets, or 1s + 2s + 3s) */
  | { kind: 'trait_cycle'; attr: 'color' | 'shape' | 'number' }

  // ── Tempo & Discipline ──
  | { kind: 'quick_sets'; withinMs: number; target: number; consecutive?: boolean }
  | { kind: 'clean_streak'; target: number }
  | { kind: 'patient_sets'; minGapMs: number; target: number; consecutive?: boolean }
  | { kind: 'combo_reach'; minCombo: number; setsRequired?: number }
  /** Reach `target` Snowball stacks in the current wave (progress mirrors `gear.snowball`) */
  | { kind: 'snowball_reach'; target: number }

  // ── Special Cards, Tricks & Weapon Procs ──
  | {
      kind: 'special_cards_matched';
      cardTag:
        | 'holo'
        | 'wild'
        | 'marked'
        | 'boosted'
        | 'chained';
      target: number;
      inSingleSet?: boolean;
      /** Count +1 per Set containing a matching card/slot rather than per card */
      perSet?: boolean;
      /** True to require ZERO matching cards in the Set (e.g. "Match 3 non-Marked Sets") */
      exclude?: boolean;
      consecutive?: boolean;
    }
  | { kind: 'trick_payout'; trick: TrickKind | 'any'; target: number; consecutive?: boolean }
  | { kind: 'weapon_proc'; procKind: WeaponTriggerKind | 'own'; target: number }
  /** Charge by either landing `altSetsTarget` Sets OR triggering `procKind` `target` times (e.g. Time Drop Sand Shrink) */
  | { kind: 'sets_or_proc'; procKind: WeaponTriggerKind; target: number; altSetsTarget: number }

  // ── Synergy, Board State, Combat & Meta ──
  /** Gain `target` delta in `synergy[attr]` since entering `'charging'` phase */
  | { kind: 'synergy_delta'; attr: SynergyAttrId; target: number }
  | {
      kind: 'board_state';
      check:
        | 'board_at_least'
        | 'board_at_most'
        | 'graces_held_at_least'
        | 'hearts_full'
        | 'has_shield';
      threshold: number;
      /** Number of Sets made while this board state holds (default 3) */
      setsRequired?: number;
    }
  | { kind: 'parry_feat'; mode: 'any' | 'full_hearts' | 'parry_or_rainbow'; target: number }
  | { kind: 'hazard_feat'; hazardKind: 'thorn'; target: number }
  | {
      kind: 'resource_action';
      action:
        | 'hint_used_or_gained'
        | 'hinted_set'
        | 'unhinted_set'
        | 'non_marked_set'
        | 'grace_gained'
        | 'shield_gained'
        | 'shield_blocked'
        | 'healed'
        | 'hurt'
        | 'heart_lost_or_spent'
        | 'any_evolution_started'
        | 'link_created'
        | 'link_destroyed'
        | 'link_created_or_destroyed'
        | 'sticky_broken'
        | 'pinata_broken'
        | 'double_triggered';
      target: number;
    }
  /** Understudy-exclusive: count left neighbor procs */
  | { kind: 'understudy_mirror'; mode: 'left_weapon_proc'; target?: number };

export type WeaponEvolutionLifecycle = 'permanent' | 'one_shot' | 'timed';

export interface WeaponEvolutionDef {
  /** Stable unique ID, e.g. `'blast-powder:cluster-charge'` */
  id: string;
  /** Parent Armory weapon ID (must exist in ALL_ARMORY_WEAPON_IDS) */
  weaponId: string;
  /** 0 = Evo A (Core Engine), 1 = Evo B (Synergy Bridge), 2 = Evo C (Apex Overdrive) */
  slotIndex: 0 | 1 | 2;
  name: string;
  /** Plain-English 1-sentence evolved effect summary (<= 155 chars, enforced by validate:synergies) */
  tagline: string;
  /** Ultra-compact HUD summary (<= 58 chars) */
  shortVerb?: string;
  icon: IconName;
  accent: string;
  /** Deterministic micro-objective that ignites (and ascends) this weapon's evolution */
  condition: EvolutionCondition;
  /** Full plain-English trigger condition shown in WeaponExplainer */
  conditionText: string;
  /** Ultra-short HUD badge trigger (<= 22 chars, e.g. "3 Orange in a row") */
  conditionShort?: string;
  /** Base active duration in ms (12_000–28_000; retained for UI/timed/oneShot compatibility) */
  durationMs: number;
  /** Post-expiry recharge cooldown in ms (default 3_000, used by `one_shot` / `timed` evos) */
  cooldownMs?: number;
  /** True for high-focus 1-shot finishers that end immediately via `endEvolution` upon firing their payoff */
  oneShot?: boolean;
  /** Lifecycle override (defaults to `'one_shot'` when `oneShot` is true, else `'permanent'`) */
  lifecycle?: WeaponEvolutionLifecycle;
  /** Execution difficulty tier (1 = Easy/Reliable, 2 = Tactical, 3 = Hard/Apex) for difficulty-vs-scaling correlation */
  difficultyTier?: 1 | 2 | 3;
  /** True for rare straightforward stat workhorse evolutions (strictly <= 10 across all 180) */
  isWorkhorse?: boolean;
  /** Structured 30-node Synergy Graph edges owned by this evolution */
  enables?: readonly SynergyAttrId[];
  payoffs?: readonly SynergyAttrId[];
  anti?: readonly SynergyAttrId[];
  /** Union of Synergy attributes touched by this evolution (enables ∪ payoffs ∪ anti) */
  synergyTags: readonly SynergyAttrId[];
  /** Live rules & modifiers active ONLY while `phase === 'active'` */
  source: RuleSource;
  /** Optional one-shot opening effects fired on ignition (replayed by Encore Mask) */
  openingEffects?: readonly Effect[];
  /** Optional effects fired on every permanent Overcharge Ascension (Tier 2, 3, 4…) */
  onAscend?: readonly Effect[];
  /** Optional extra charge steps added to `overchargeTarget` per Ascension tier (default 0) */
  ascensionTargetStep?: number;
  /** Optional `d.evoCounters` keys zeroed each time this evolution ignites */
  resetCounters?: readonly FightCounterKey[];
  /** Optional primary shared-Evolution-Counter scaling spec so UI cards show exact live values mid-fight */
  evoScaling?: EvoScalingSpec;
}

export type WeaponEvolutionPhase = 'charging' | 'active' | 'cooldown';

/** Live per-weapon evolution tracker stored in `RunState.weaponEvolutions`. */
export interface WeaponEvolutionRuntime {
  weaponId: string;
  evoId: string;
  phase: WeaponEvolutionPhase;
  /** Current progress toward `target` while in `'charging'` phase */
  progress: number;
  /** Goal count/threshold required to ignite */
  target: number;
  /** True when `phase === 'charging'` (or overcharging) and within 1 step (or >= 75%) of ignition/ascension */
  almostReady: boolean;
  /** Remaining active ms while `phase === 'active'` (stays full `durationMs` on permanent evos) */
  activeRemainingMs: number;
  /** Total active duration ms for HUD progress ring */
  durationMs: number;
  /** Remaining cooldown ms while `phase === 'cooldown'` (default 3_000ms) */
  cooldownRemainingMs: number;
  /** How many times this weapon has ignited/ascended in this fight (re-triggerable, zero global cap) */
  triggersCount: number;
  /** True when this evolution remains active permanently once ignited (Ascends on re-trigger) */
  permanent?: boolean;
  /** Current Ascension tier (0 while charging, 1 on first ignition, 2+ on each Overcharge Ascension) */
  ascensionTier?: number;
  /** Current progress toward next Ascension while `phase === 'active'` and `permanent === true` */
  overchargeProgress?: number;
  /** Steps required for the next Ascension while `phase === 'active'` and `permanent === true` */
  overchargeTarget?: number;
  /** Banked sub-3000ms fractional charge from `extendEvolutions` toward the next Overcharge step */
  overchargeExtendMs?: number;
  /** Internal seen trait values for `trait_cycle` conditions */
  seenCycleValues?: (string | number)[];
  /** Baseline synergy counter snapshot when entering `'charging'` (for `synergy_delta`) */
  synergyBaseline?: number;
  /** Secondary Set counter for `sets_or_proc` conditions */
  altSetsProgress?: number;
}

/** Complete single-fight metrics snapshot evaluated at fight end for 200 Bounties & telemetry. */
export interface FightMetrics {
  /** End-of-fight values across all 28 Synergy Graph nodes */
  synergy: SynergyCounters;
  /** Peak values reached across all 28 Synergy Graph nodes (e.g. max board size, peak streak) */
  synergyPeak: SynergyCounters;
  sets: number;
  rainbows: number;
  sameColorSets: number;
  colorSets: Record<Color, number>;
  sameShapeSets: number;
  oneDiffSets: number;
  numberOnlyDiffSets: number;
  numberTriadSets: number;
  purityChains: number;
  threeStepPurities: number;
  maxBaseDamage: number;
  maxSingleHit: number;
  maxOverkill: number;
  maxBoardSize: number;
  minBoardSize: number;
  maxCardsDestroyedInSet: number;
  maxCleanStreak: number;
  maxCombo: number;
  quickSets: number;
  patientSets: number;
  surgeSets: number;
  hintedSets: number;
  hintsUsed: number;
  gracesSaved: number;
  heals: number;
  overheals: number;
  heartsLost: number;
  mistakes: number;
  blasts: number;
  lasers: number;
  burns: number;
  cardsBurned: number;
  ricochets: number;
  maxRicochetChain: number;
  echoes: number;
  doubleEchoes: number;
  linksCreated: number;
  linksDestroyed: number;
  powerCards: number;
  goldCards: number;
  holoCards: number;
  bonusCardsMatched: number;
  pinatasBroken: number;
  stickyBroken: number;
  boardWipes: number;
  wipesCancelled: number;
  coinsSpent: number;
  shadingTriggered: number;
  shadingQuenched: number;
  evosEndedEarly: number;
  parriesSkipped: number;
  slotPowerAdded: number;
  trapsDefused: number;
  parries: number;
  perfectParries: number;
  timeGainedSec: number;
  doubledTriggers: number;
  simplifies: number;
  freezes: number;
  evolutionsTriggered: number;
  /** Peak live per-battle Evolution Counter (`run.evoCounter`) reached this fight */
  evoCounterPeak?: number;
  /** Total Evolution Counter points spent/cashed-in via anti-Evo builds this fight */
  evoCounterSpent?: number;
  maxSimultaneousEvos: number;
  distinctWeaponsEvolved: number;
  /** Per-weapon evolution trigger counts this fight (`weaponId -> count`) */
  weaponEvos: Record<string, number>;
  /** Per-trick payout counts this fight (`trickKind -> count`) */
  trickPayouts: Partial<Record<TrickKind, number>>;
  /** Per-weapon own rule/proc trigger counts this fight (`weaponId -> count`) */
  ownTriggers: Record<string, number>;
}

// Mechanics (the "tutorial is the game" backbone)

/**
 * Feature mechanics stay ON once introduced (they accumulate along the map).
 * Threat mechanics come from a level's foe and only apply to that level.
 * Rule mechanics change the puzzle itself (more attributes, timers, waves...).
 */
export type MechanicKind = 'feature' | 'threat' | 'rule' | 'fighter';

export type FeatureFlag =
  | 'hearts'      // wrong sets cost a heart
  | 'gear'        // fighter gear, ability and charm are active (everywhere except bare levels)
  | 'power'       // power & holo cards: bonus damage when matched
  | 'rainbow'     // all-different sets
  | 'purity'      // escalating attribute-diversity combos (1-diff -> 2-diff -> Rainbow)
  | 'coins'       // coins drop & bank to your purse
  | 'hints'       // hint button
  | 'graces'      // near-miss forgiveness
  | 'evolutions'; // per-weapon timed evolutions triggered by micro-objectives

export interface MechanicDef {
  id: string;
  kind: MechanicKind;
  title: string;
  /** One line shown on the map / preview badge */
  tagline: string;
  /** 1-3 short paragraphs shown on the intro card */
  body: string[];
  icon: IconName;
  /** Visual demo shown on the intro card */
  demo?: MechanicDemo;
  /** Turning this feature on when the mechanic is introduced */
  enables?: FeatureFlag;
  /** One short line the companion says as the first fight with this mechanic opens (under about 60 characters) */
  coach?: string;
  /**
   * The mechanic is used at Camp (skill trees): the level's lesson card offers
   * to go there, so the new thing can be used before the fight that asks for it.
   */
  camp?: { tab: 'fighters' | 'armory' | 'workshop' | 'bounties'; label: string };
  /** In-run tip shown the first time it happens (keyed by run event). The player must accept it. */
  coachMark?: { on: RunEventType; text: string };
  /** Tips shown one by one when the first fight with this mechanic starts. Each must be accepted. */
  fightTips?: FightTip[];
  /** Extra teaching pages shown before the summary page */
  lessons?: LessonPage[];
  /** "Is this a Set?" questions the player answers before the fight */
  quiz?: QuizQuestion[];
}

export interface FightTip {
  title: string;
  text: string;
  /** Which part of the screen the tip is about */
  anchor?: 'top' | 'bottom';
}

export interface LessonPage {
  title: string;
  body: string[];
  demo?: MechanicDemo;
}

/** Validity is computed from the cards, never hand-authored. */
export interface QuizQuestion {
  attributes: AttributeName[];
  cards: DemoCard[];
  /** Shown after answering */
  explain: string;
}

export type MechanicDemo =
  | { type: 'set'; attributes: AttributeName[]; valid: boolean; cards: DemoCard[]; caption: string }
  | { type: 'icons'; items: { icon: IconName; label: string; color?: string }[] };

export interface DemoCard {
  shape: Card['shape'];
  color: Card['color'];
  number: Card['number'];
  shading: Card['shading'];
  background?: Card['background'];
  modifiers?: Partial<Pick<Card, 'isDud' | 'isFaceDown' | 'health' | 'hasCountdown' | 'countdownTimer' | 'hasBomb' | 'bombTimer' | 'onFire' | 'bonusMoney' | 'bonusPoints' | 'holo' | 'marked'>>;
}

// Levels

export type BiomeId = 'meadow' | 'woods' | 'canyon' | 'peaks' | 'summit';

export interface BiomeDef {
  id: BiomeId;
  name: string;
  subtitle: string;
  /** Total stars needed to enter this biome (Angry Birds style gate) */
  starGate: number;
  colors: {
    sky: string;
    ground: string;
    path: string;
    accent: string;
    ink: string;
    /** Atmospheric sky-to-horizon & ridge gradient tones */
    skyTop?: string;
    skyHorizon?: string;
    hillFar?: string;
    hillNear?: string;
  };
  /** Music variation key for the chip sequencer */
  music: string;
  decor: IconName[];
  /** Something in the sky over the region's banner on the map (a sun, a cloud, a falling star) */
  skyIcon?: { icon: IconName; color: string };
}

/** What kind of Set counters a foe's telegraphed attack. */
export type ParryRequirement =
  /** Default timing-based parry: any valid Set during wind-up parries; final window = Perfect Parry */
  | { kind: 'any' }
  /** All three cards share this color (e.g. All Red) */
  | { kind: 'color'; color: Card['color'] }
  /** All three cards share this shape (e.g. All Ovals) */
  | { kind: 'shape'; shape: Card['shape'] }
  /** Every active trait is all-different across the three cards (Rainbow) */
  | { kind: 'all_different' }
  /** Exactly `count` active traits are identical across all three cards (e.g. 2 traits the same) */
  | { kind: 'exact_same'; count: 2 }
  /** Exactly `count` active traits are all-different across the three cards (e.g. 2 traits different) */
  | { kind: 'exact_diff'; count: 2 }
  /** All three cards have the same number (e.g. three 1s, 2s, or 3s) */
  | { kind: 'same_number' }
  /** All three cards have different numbers (1, 2, 3) */
  | { kind: 'diff_number' };

/** What happens if a foe's telegraphed attack finishes unparried. */
export type ParryPenalty = 'heart' | 'glancing' | 'time';

/** Specification for a foe's telegraphed attack & Set-Parry counter. */
export interface ParrySpec {
  attackName: string;
  icon: IconName;
  counter: ParryRequirement;
  /** Calm time (ms) between attacks */
  cooldownMs: number;
  /** Telegraph wind-up duration (ms) during which the player can Parry */
  windupMs: number;
  /** Final golden window (ms) of the wind-up that scores a PERFECT PARRY + Stagger */
  perfectWindowMs: number;
  /** Consequence if the wind-up completes unparried */
  penalty: ParryPenalty;
  /** Optional archetype override for Stagger duration (e.g. Heavy Slam 9000ms) */
  staggerMs?: number;
  /** Optional override for unparried penalty magnitude (hearts for 'heart', seconds for 'time') */
  penaltyAmount?: number;
  /** Optional boss escalation: tighten cooldown by this many ms below 50% HP */
  bossEnrageDeltaMs?: number;
  /** Optional secondary Counter-Set requirement that alternates on each wind-up (e.g. All the Brains, Chrono-Architect Zero) */
  alternateCounter?: ParryRequirement;
  /** Optional bonus clock seconds stolen from the boss on a Perfect Parry (e.g. Chrono-Architect Zero +8s) */
  perfectParryTimeStealSec?: number;
}

/** Optional relief (Friendly Tailwind) or wager (Starfall Cauldron) modifiers passed into a run. */
export interface RunReliefOptions {
  /** Friendly Tailwind active after 2 consecutive losses */
  tailwindActive?: boolean;
  /** Starfall Cauldron upward wager tier (0 = standard, 1 = Bold, 2 = Starfall) */
  cauldronWager?: 0 | 1 | 2;
  /** Extra starting & max hearts (e.g. +2 for Friendly Tailwind) */
  extraHearts?: number;
  /** Starting timer / move-budget scale (e.g. 1.2 for +20%) */
  timerScale?: number;
  /** Parry wind-up duration multiplier (e.g. 1.25 slower for Tailwind, 0.9/0.8 faster for Wager) */
  parryWindupScale?: number;
  /** Foe HP multiplier (e.g. 1.25 / 1.5 for Starfall Cauldron wager) */
  foeHpScale?: number;
  /** Run coin payout multiplier (e.g. 1.5 / 2.0 for Starfall Cauldron wager) */
  coinMultiplier?: number;
  /** Optional star cap (e.g. 0 when Friendly Tailwind is active so Optional Challenges stay full strength) */
  starCap?: number;
  /** IDs of Toggleable Optional Challenges turned ON for this run */
  activeChallengeIds?: readonly string[];
  /** Composed combat difficulty modifier from toggled-ON Optional Challenges */
  challengeModifier?: ChallengeModifierSpec;
}

/** Live Set-Parry state for the current wave's foe. */
export interface ParryState {
  spec: ParrySpec;
  phase: 'calm' | 'windup' | 'staggered';
  /** Time left in the current phase (ms) */
  msLeft: number;
  /** Total duration of the current phase (ms) */
  durationMs: number;
  /** True once the golden Perfect Parry warning has emitted for this wind-up */
  warned: boolean;
  /** Fairness stalls granted this wind-up when no counter-Set existed on the board */
  stallsUsed: number;
  /** Total parries landed this wave */
  parries: number;
  /** Total Perfect Parries landed this wave */
  perfectParries: number;
  /** Effective golden Perfect Parry window (ms) including Tidal Counter & Parry window bonuses */
  effectivePerfectWindowMs?: number;
  /** Variable mid-bar Perfect Parry window start fraction (0..1) */
  perfectStartPct?: number;
  /** Variable mid-bar Perfect Parry window end fraction (0..1) */
  perfectEndPct?: number;
}

/** Provenance bucket distinguishing Turn-1 base output from compounded Long-Term Scaling. */
export type ScalingTier = 'base' | 'scaling';

/** A follow-up damage source triggered by the Set during the same turn (e.g. Rally Horn +11, Free Set +18). */
export interface SetFollowUpItem {
  label: string;
  amount: number;
  sourceRef?: string;
  scalingTier?: ScalingTier;
  causedByEvoId?: string;
}

/** Per-weapon Balatro-style trigger value badge shown on the GearBelt when a weapon contributes. */
export interface BeltBadge {
  text: string;
  kind: 'flat' | 'mult' | 'fx';
}

/** Snapshot of the latest scored Set for the Live Balatro Scoreboard, GearBelt badges & Kill-Cam FX. */
export interface SetIgnition {
  id: number;
  math: FightLogSetMath;
  /** Effective board dimensions on this Set (1D..5D) */
  effectiveDimensions?: number;
  /** Unified ×4/dim multiplier applied on this Set (1, 4, 16, 64, 256) */
  dimensionMultiplier?: number;
  /** Follow-up weapon/rule damage lines triggered during this same Set turn */
  followUps?: SetFollowUpItem[];
  /** Per-weapon value badges keyed by weapon id (e.g. "+6", "×1.3", "+14", "🔥4") */
  beltBadges?: Record<string, BeltBadge>;
  /** Total damage dealt across the entire Set turn (Set hit + follow-ups) */
  turnDamage?: number;
  parryKind?: 'parry' | 'perfect';
  staggered?: boolean;
  lethal: boolean;
  isBossOrElite: boolean;
  foeName: string;
}

// ---------------------------------------------------------------------------
// Dynamic Enemy Dimensions (1D -> 2D -> 3D -> 4D -> 5D, ×4 per dimension)
// ---------------------------------------------------------------------------

/** Visual trait values locked onto inactive board traits (e.g. Blue Bolts on a 1D enemy). */
export interface TraitLocks {
  shape?: Shape;
  color?: Color;
  number?: 1 | 2 | 3;
  shading?: Shading;
}

/** Playable non-background traits supported by enemy dimension escalation & surges. */
export type DimensionTrait = Exclude<AttributeName, 'background'>;

/** Fast-track player action gate that escalates the next dimension early (with slow fallback). */
export type DimensionGateKind =
  | 'ignite_cards'
  | 'all_unique_sets'
  | 'combo_reach'
  | 'parry_landed'
  | 'defuse_traps'
  | 'destroy_links'
  | 'same_trait_sets'
  | 'rainbow_sets'
  | 'bonus_cards';

export interface DimensionGate {
  kind: DimensionGateKind;
  target: number;
  label: string;
  /** Slow time-based safety fallback (seconds into wave) if player doesn't clear the gate */
  fallbackSec?: number;
  /** Slow move-based safety fallback (matches into wave) for move-limited levels */
  fallbackMoves?: number;
}

export interface DimensionStep {
  addTrait: DimensionTrait;
  /** Time trigger (seconds elapsed in wave) */
  atSec?: number;
  /** Match-count trigger (matches completed in wave) */
  atMoves?: number;
  /** Conditional fast-track gate (escalates immediately upon reaching `target`) */
  gate?: DimensionGate;
}

export interface DimensionSurgeSpec {
  /** Trait unlocked during surge (defaults to 'shading' if inactive, else next inactive trait) */
  trait?: DimensionTrait;
  calmMs?: number;
  surgeMs?: number;
}

export interface DimensionProfile {
  start: readonly DimensionTrait[];
  locks?: TraitLocks;
  steps: readonly DimensionStep[];
  surge?: DimensionSurgeSpec;
}

export interface DimensionState {
  profile: DimensionProfile;
  unlockedTraits: AttributeName[];
  nextStepIndex: number;
  waveElapsedMs: number;
  waveMatches: number;
  gateProgress: number;
  surgeTrait: AttributeName | null;
  lastEscalatedAtMs?: number;
  lastUnlockedTrait?: AttributeName | null;
}

/** Foe on the map: either a registered enemy (with real effects) or a cosmetic sparring foe. */
export interface FoeDef {
  /** Name of a registered enemy in enemyFactory (gives real mechanics) */
  enemy?: string;
  /** Canonical kebab-case alien manifest slug matching `docs/alien-roster-manifest.json` */
  alienSlug?: string;
  /** Optional Hydra boss head phase (1, 2, or 3) used by 5-5 while preserving canonical Nebula Tri-Hydra / The Hydra */
  hydraPhase?: 1 | 2 | 3;
  /** Cosmetic foe (no special effects) */
  name?: string;
  icon?: IconName;
  hp: number;
  taunt?: string;
  /** Optional explicit telegraphed attack & Set-Parry counter (auto-resolved if omitted) */
  parry?: ParrySpec | null;
  /** Optional per-wave Dynamic Dimension override (e.g. multi-wave foes / Hydra heads) */
  dimensions?: DimensionProfile;
}

export type ChallengeDef =
  | { kind: 'noMistakes' }
  | { kind: 'fullHearts' }
  | { kind: 'movesLeft'; n: number }
  | { kind: 'timeLeft'; n: number }
  | { kind: 'rainbows'; n: number }
  | { kind: 'streak'; n: number }
  | { kind: 'noGrace' }
  | { kind: 'hintsLeft'; n: number }
  | { kind: 'enemy' }   // use the registered enemy's own defeat condition
  // "Use the new thing" challenges for the level that introduces it
  | { kind: 'useHints'; n: number }
  | { kind: 'graceSaves'; n: number }
  | { kind: 'evolutions'; n: number }
  | { kind: 'defuseTraps'; n: number }
  | { kind: 'comboReach'; n: number }
  | { kind: 'bonusCards'; n: number }
  | { kind: 'explosions'; n: number }
  | { kind: 'purityChain'; n: number }
  /** A single Set dealing at least n damage */
  | { kind: 'bigHit'; n: number }
  /** Sets made during Shading Surges */
  | { kind: 'surgeSets'; n: number }
  /** Sets where all three cards are a specific color (e.g. all-red Sets) */
  | { kind: 'colorSets'; color: Card['color']; n: number }
  /** Sets where all three cards share a specific shape (e.g. all-bolt Sets), optionally back-to-back */
  | { kind: 'shapeSets'; shape: Card['shape']; n: number; consecutive?: boolean }
  /** Sets where all three cards share the same color */
  | { kind: 'sameColorSets'; n: number }
  /** Sets where all three cards carry different numbers (1, 2, and 3) */
  | { kind: 'diffNumberSets'; n: number }
  /** Matches where every active trait is all-different across the three cards (All Unique Match) */
  | { kind: 'allDiffSets'; n: number }
  /** Match N Piñata cards during the fight (excludes Cairn Turtle stacks) */
  | { kind: 'pinatas'; n: number }
  // ── Build & Synergy Optional Challenges (Worlds 1–5) ──
  /** Land N Parries (regular or Perfect) */
  | { kind: 'parries'; n: number }
  /** Land N Perfect Parries */
  | { kind: 'perfectParries'; n: number }
  /** Burn N cards via Fire / Burn weapons */
  | { kind: 'cardsBurned'; n: number }
  /** Trigger N Lasers */
  | { kind: 'lasers'; n: number }
  /** Trigger N Ricochets */
  | { kind: 'ricochets'; n: number }
  /** Trigger N Echo Sets */
  | { kind: 'echoes'; n: number }
  /** Break/destroy N Linked cards */
  | { kind: 'linksDestroyed'; n: number }
  /** Add +N total Permanent Board-Slot Power */
  | { kind: 'slotPowerAdded'; n: number }
  /** Match N Holo cards */
  | { kind: 'holoCards'; n: number }
  /** Match N Gold cards */
  | { kind: 'goldCards'; n: number }
  /** Break N Sticky or Piñata cards */
  | { kind: 'stickyBroken'; n: number }
  /** Ignite N distinct Weapon Evolutions in one fight */
  | { kind: 'distinctEvolutions'; n: number }
  /** Double N weapon triggers */
  | { kind: 'doubledTriggers'; n: number }
  /** Gain N+ seconds of bonus time */
  | { kind: 'timeGained'; n: number }
  /** Expand the board to N+ cards */
  | { kind: 'boardSizeReach'; n: number }
  /** Make N 1-trait-different matches */
  | { kind: 'oneDiffSets'; n: number }
  /** Make N same-number matches */
  | { kind: 'sameNumberSets'; n: number }
  /** Make N same-shape matches */
  | { kind: 'sameShapeSets'; n: number }
  /** Make N quick matches (under 4s each) */
  | { kind: 'quickSets'; n: number }
  /** Win with N+ Graces still in reserve */
  | { kind: 'gracesLeft'; n: number };

/** What MUST be done to clear the stage, claim Clear Rewards, and unlock the road ahead. */
export type MainObjectiveDef =
  | { kind: 'defeat'; label?: string }
  | { kind: 'guided_intro'; label?: string };

/** Combat difficulty modifier applied when a Toggleable Optional Challenge is turned ON. */
export interface ChallengeModifierSpec {
  /** Fraction added to foe HP (e.g. 0.25 = +25% foe HP) */
  foeHpBonusPct?: number;
  /** Fraction faster Parry wind-ups & cooldowns (e.g. 0.2 = 20% faster) */
  parrySpeedBonusPct?: number;
  /** Clock / move-budget reduction fraction (e.g. 0.15 = -15% time or moves) */
  clockPenaltyPct?: number;
  /** Flat move reduction on move-limited stages (e.g. 2 = -2 moves) */
  movesPenalty?: number;
  /** Cap starting/max hearts for this fight (e.g. 2 = max 2 Hearts) */
  heartsCap?: number;
  /** Reduce starting/max hearts by N (clamped to min 2) */
  heartsPenalty?: number;
  /** Limit active weapons brought into the fight to the first N belt slots (e.g. 3) */
  maxWeapons?: number;
  /** Start with 0 Hints */
  noHints?: boolean;
  /** Start with 0 Graces */
  noGraces?: boolean;
  /** Add or intensify board Time Bombs */
  timeBombs?: { every: number; seconds: number };
  /** Add board Snares */
  snares?: { every: number };
  /** Enable Shading Surges on stages without them */
  shadingSurge?: boolean;
}

/** `'always_on'` = passive feat tracked automatically; `'toggle'` = opt-in hard mode modifier (debuts 1-8). */
export type ChallengeMode = 'always_on' | 'toggle';

/** One Optional Extra Challenge on a campaign level, awarding 1–5★ (and bonus coins). */
export interface LevelChallengeDef {
  /** Stable unique ID across the campaign (e.g. `'1-8:sturdy-shell'`) */
  id: string;
  /** Short punchy title (e.g. `'Sturdy Shell'`, `'Pyro Wheel'`) */
  title: string;
  /** Plain-English 1-line description shown on Briefing, HUD, and Results */
  description: string;
  /** Star reward: 1★ (World 1 easy) up to 5★ (World 5 Overlord pinnacle) */
  stars: 1 | 2 | 3 | 4 | 5;
  /** Whether this challenge is automatically tracked (`'always_on'`) or must be switched ON (`'toggle'`) */
  mode: ChallengeMode;
  /** Optional synergy/build tag so Tab 3 (Weapon Belt) can offer 1-tap build filtering */
  synergyHint?: SynergyAttrId;
  /** Feat condition evaluated during/at end of fight (required for `'always_on'`, optional for `'toggle'`) */
  condition?: ChallengeDef;
  /** Difficulty modifier applied when switched ON (required for `'toggle'`) */
  modifier?: ChallengeModifierSpec;
  /** Bonus coin payout on first completion (auto-filled by `normalizeRewards` if omitted) */
  coins?: number;
}

/** Board traps placed by the level itself (any foe). `every` = refilled cards per new trap. */
export interface LevelHazards {
  /** Match it before the fuse runs out, or lose a heart */
  timeBombs?: { every: number; seconds: number };
  /** Matching it hurts; matching the card its arrow points at defuses it */
  snares?: { every: number };
}

/** A campaign system that starts locked. Each one is described once in data/features.ts. */
export type UnlockableFeature = 'coins' | 'workshop' | 'bounties';

/** Where "open it now" leads after a feature's unlock reveal */
export type FeatureDestination = { screen: 'camp'; tab: 'workshop' | 'bounties' };

export interface CampaignFeatureDef {
  id: UnlockableFeature;
  /** The AdventureSave boolean this feature sets (persisted, so the names are fixed) */
  saveFlag: 'coinsUnlocked' | 'workshopUnlocked' | 'bountiesUnlocked';
  /** Mechanic that explains it (icon, "How it works" text, Field Guide entry) */
  mechanic: string;
  name: string;
  /** Shown in place of the name while a reward is still secret */
  secret: string;
  headline: string;
  tease: string;
  badge: string;
  accent?: string;
  /**
   * Unlocked by the first star on this level instead of by a star reward. Its
   * reveal plays after that result's star rewards and it is not listed among them.
   */
  clearLevel?: string;
  /** Offered as the last step of the unlock reveal */
  open?: { label: string; destination: FeatureDestination };
}

/**
 * Every star or bounty pays coins. Some ALSO unlock a weapon, fighter,
 * Per-Weapon Evolution, or campaign system.
 */
export interface RewardDef {
  coins: number;
  /** Weapon ids added to the Armory (charm slot, shop and level-up pool) */
  weapons?: string[];
  character?: CharacterName;
  /** Per-Weapon Evolution ID unlocked (e.g. `'blast-powder:cluster-charge'`) */
  evolution?: string;
  /** Wardrobe cosmetic, eye style, or emote keys unlocked (e.g. `'cosmetic:sprout_leaf'`) */
  cosmetics?: WardrobeAssetKey[];
  /** Campaign system unlocked by this star */
  unlockFeature?: UnlockableFeature;
}

/** One thing to reveal with fanfare after a level or bounty completion (`star === 0` indicates a Bounty reward). */
export type UnlockReveal =
  | { kind: 'fighter'; name: CharacterName; star: number }
  /**
   * A new weapon, or (with `level`) a reward naming a weapon already owned:
   * another copy found, so it is now at that level.
   */
  | { kind: 'weapon'; id: string; star: number; firstWeapon: boolean; level?: number; fromLevel?: number }
  | { kind: 'evolution'; id: string; weaponId?: string; star: number; firstEvolution: boolean }
  /** One unlocked wardrobe asset (cosmetic, eye style, or emote) — batched into a single live-equip reveal screen */
  | { kind: 'cosmetic'; id: WardrobeAssetKey; star: number }
  /** Golden Rescue Key earned from clearing a key battle node — opens Friend Rescue picker inside rewards */
  | { kind: 'map_key'; keyId: string; star: number }
  /** World 1 Boss (4th slot) or World 2 Boss (5th slot) weapon belt expansion */
  | { kind: 'weapon_slot'; slotNumber: 4 | 5; levelId: string; star: number }
  | { kind: 'feature'; feature: UnlockableFeature; star: number }
  /** A secret side path opened on the map (`star` = the stars on its parent that opened it) */
  | { kind: 'path'; levelId: string; star: number };

/** Canonical alias for `UnlockReveal` (backwards-compatible with progress.ts callers). */
export type Unlock = UnlockReveal;

/** How stars are earned. Default 'combat': survive / knock out / knock out + challenge. */
export type StarRule =
  | { kind: 'combat' }
  /** Finish the level; stars depend on mistakes (the very first level). `alwaysThreeStars` awards 3★ on completion for guided onboarding. */
  | { kind: 'accuracy'; threeStarMax: number; twoStarMax: number; alwaysThreeStars?: boolean }
  /** Defeat the foe (★1), plus one star for each of two independent challenges (★2 and ★3). */
  | { kind: 'goals'; star2: ChallengeDef; star3: ChallengeDef };

export interface LevelRules {
  attributes: AttributeName[];
  boardSize?: number;
  /** Move-limited level: the level ends after this many matches */
  moves?: number;
  /** Timed level (seconds). 1★ = survive the clock. */
  timer?: number;
  hearts: number;
  startingHints?: number;
  startingGraces?: number;
  /** Bare level: no passives, charms or evolutions (the very first level) */
  noGear?: boolean;
  hazards?: LevelHazards;
  /** Optional bonus evolution duration (ms) for special stages/boons */
  extraEvolutionDurationMs?: number;
  /** Optional bonus evolution progress ticks granted when advancing any condition (Spire/daily boons) */
  extraEvolutionChargeBonus?: number;
  /**
   * Shading / Trait Surge: the board plays on active traits, then for a short
   * window an extra trait turns on (+1D = ×4 damage jump).
   */
  shadingSurge?: boolean;
  /** Dynamic Enemy Dimensions profile (1D -> 2D -> 3D -> 4D progression, locks, gates, and surges). */
  dimensions?: DimensionProfile;
  /**
   * Practice fight: the foe cannot be knocked out, hearts refill when they run
   * out, every mechanic the player has learned is on, and nothing is banked
   * (no stars, coins or bounty progress). It ends when the player leaves.
   */
  sandbox?: boolean;
}

export interface LevelDef {
  id: string;            // e.g. "1-3"
  biome: BiomeId;
  name: string;
  /** The ONE new thing this level teaches */
  introduces: string;    // mechanic id
  rules: LevelRules;
  /** One or more foes. More than one = waves. */
  foes: FoeDef[];
  /** What MUST be done to succeed, earn the Clear Reward, and unlock the next stage */
  mainObjective?: MainObjectiveDef;
  /** Optional Extra Challenges awarding 1–5★ each (`always_on` feats + `toggle` difficulty modifiers from 1-8+) */
  challenges?: readonly LevelChallengeDef[];
  /** Unified primary reward granted on first completion of the Main Objective */
  clearReward?: RewardDef;
  /** Optional bonus mastery unlock (weapon level-up copy / cosmetic) granted on first Optional Challenge completed here */
  challengeBonusReward?: RewardDef;
  challenge: ChallengeDef;
  starRule?: StarRule;
  /** Coin multiplier — harder levels pay more */
  coinMultiplier: number;
  /** 1-5 skulls shown on the preview */
  difficulty: 1 | 2 | 3 | 4 | 5;
  rewards: { star1: RewardDef; star2: RewardDef; star3: RewardDef };
  isBoss?: boolean;
  /** Optional Finale Overlord slug when fighting a specific 5-5 Mothership Throne-Deck overlord */
  finaleBossSlug?: FinaleBossSlug;
  /** Elite encounter flag (used by Spire Elites without creating a fake Adventure `branchOf` id) */
  isElite?: boolean;
  /**
   * Secret side path: hangs off this level on the map, stays hidden until
   * `opensAt` stars are earned there, and never blocks the main path.
   */
  branchOf?: string;
  /**
   * Visible main-road fork parent (e.g. `'5-4'` -> `'5-5'`, `'5-5B'`, `'5-5C'`).
   * Forked levels are always shown on the main road, unlock simultaneously once
   * `forkOf` has >=1★, and do not block each other.
   */
  forkOf?: string;
  /** Stars on `branchOf` that reveal this path (default ★★, BRANCH_STAR_REQUIREMENT) */
  opensAt?: 1 | 2 | 3;
  /** Fighters that are especially good here (shown on preview) */
  recommended?: CharacterName[];
}

// Fighters (characters) and permanent upgrades

export interface FighterDef {
  name: CharacterName;
  shortName: string;
  icon: IconName;
  /** Mechanic this fighter introduces when unlocked */
  signature: string; // mechanic id
  /** Simple 1-sentence, zero-number description shown by default in character pickers */
  summary: string;
  /** Detailed playstyle summary with concrete numbers */
  blurb: string;
  /** The fighter's passive(s): 2 for original dual-branch fighters, 1 Brotato +/- core passive for newer fighters */
  passives: readonly [PassiveId] | readonly [PassiveId, PassiveId];
}

/** Widened canonical Set tests supported by `engine/growth.ts` (backward-compatible with `data/weaponGrowth.ts`). */
export type WeaponGrowthSetTest =
  | 'fullHearts'
  | 'sameColorAgain'
  | 'corners'
  | 'oneTwoThree'
  | 'hinted'
  | 'rainbow'
  | 'lowHearts'
  | 'unhintedHoard'
  | 'allDiffColor'
  | 'allCircle';

/** Widened canonical growth watch union supported by `engine/growth.ts`. */
export type WeaponGrowthWatch =
  | { on: 'set'; test?: WeaponGrowthSetTest }
  | { on: 'mistake'; allRed?: boolean }
  | { on: 'weapon'; kind: WeaponTriggerKind }
  | { on: 'trick'; kind: TrickKind }
  | { on: 'own' }
  | { on: 'doubled' }
  | { on: 'feat'; name: string }
  | {
      on:
        | 'healed'
        | 'overheal'
        | 'hurt'
        | 'hintUsed'
        | 'graceUsed'
        | 'cardBurned'
        | 'linkDestroyed'
        | 'cardBroken'
        | 'evolutionStart'
        | 'evolutionAscend'
        | 'evolutionEnd'
        | 'trapDefused'
        | 'parry'
        | 'perfectParry'
        | 'boardWipe'
        | 'shieldBlocked'
        | 'markedMatched'
        | 'echoSet';
    };

/** Widened canonical weapon growth definition consumed by `engine/growth.ts`. */
export interface WeaponGrowthDef {
  watch: WeaponGrowthWatch;
  /** Additional equivalent watches (backward-compatible alternative to turning `watch` into an array). */
  alsoWatch?: readonly WeaponGrowthWatch[];
  every?: number;
  unbroken?: boolean;
  chance?: number;
  max?: number;
  stat?: Record<string, number>;
  mods?: { [K in keyof Modifiers as Modifiers[K] extends number | undefined ? K : never]?: number };
  /** Per-stack compounding ×Mult applied as `compoundingMult^stacks` in `fightMults` (`scalingTier: 'scaling'`). */
  compoundingMult?: number;
  /** Optional soft cap curve after `at` stacks (diminishing marginal growth instead of a hard brick wall). */
  softCap?: { at: number; slope: number };
  now?: Effect;
  proc?: { on: WeaponGrowthWatch; pct: number; effect: Effect };
  look: string;
  gives: string;
}

/** Cross-floor Starfall Summit compounding overrides passed via `RunOverrides.summitScaling`. */
export interface SummitRunScaling {
  /** Amplifies in-battle scaling gain rate (addFightMult, addFightScaling, Growth, Ascension, Slot Power) without flattening Set 1 */
  scalingRateMult?: number;
  /** Optional Boss Resonance multiplier that ramps smoothly across Sets 1→6 (`1 + (mult-1)*min(1, sets/6)`) */
  resonanceMult?: number;
  /** Permanent Board-Slot Power etched across opening board positions at fight start */
  startingSlotPower?: number;
  /** Uncapped Starforge stacks past Lv 5 (`weaponId -> stacks`), amplifying that weapon's in-fight scaling rate */
  weaponStarforge?: Readonly<Record<string, number>>;
  /** Compounding Evolution Mastery multiplier (amplifies Ascension & Evolution scaling rate) */
  evoMasteryMult?: number;
}

export type PassiveId =
  | 'nine_lives' | 'scrappy'
  | 'combo' | 'hot_streak'
  | 'grudge' | 'thick_hide'
  | 'patience' | 'deep_freeze'
  | 'zoomies' | 'fetch'
  | 'big_scoop' | 'tidal_counter'
  | 'living_monument'
  | 'crucible_blaze'
  | 'chromatic_ladder'
  | 'counterfeit_stamp'
  | 'three_shell_finale'
  | 'voltaic_storm'
  | 'coiled_ambush'
  | 'four_four_pocket'
  | 'third_card_crown';

export interface PassiveDef {
  id: PassiveId;
  name: string;
  icon: IconName;
  /** Player-facing text, written from `tuning` */
  text: string;
  /** Numbers the engine reads */
  tuning: Record<string, number>;
}

/**
 * A weapon that only exists in Adventure and may carry rules. Its numbers are
 * `stats` (levelled and tuned like any weapon's, data/weaponStats.ts) and
 * `build` turns them into its rules and wording.
 */
export type AdventureWeapon = Weapon & RuleSource & {
  stats?: Record<string, WeaponStatDef>;
  build?: (v: Record<string, number>) => RuleSource & { description: string; shortDescription: string };
};

export interface UpgradeDef {
  id: string;
  name: string;
  icon: IconName;
  description: (tier: number) => string;
  costs: number[];       // cost for tier 1..N
  apply: (stats: PlayerStats, tier: number, ctx: { timed: boolean }) => PlayerStats;
  /** The mechanic this improves. Shown and sold once the player has met that mechanic. */
  mechanic: string;
  /** Bonus damage per match etc. that is not a PlayerStats field */
  bonusDamage?: (tier: number) => number;
  coinBonusPercent?: (tier: number) => number;
}

// Cross-run Bounties (200 total: 192 weapon-linked + 8 general) & Save data

export interface BountyStats {
  totalSets: number;
  rainbowSets: number;
  purityChains: number;        // 2+ step escalations triggered
  threeStepPurities: number;   // 3+ step escalations triggered
  flawlessTimedWins: number;   // timed stage knocked out (≥2★) with 0 mistakes
  maxOverkill: number;         // biggest overkill blow past 0 HP
  evolutionsForged: number;    // total per-weapon evolutions triggered across runs
  destructiveFights: number;   // fights where fire/explosion/laser triggered
  trapsDefused: number;        // lifetime traps defused
  biggestHit: number;          // best single-action damage ever
  parriesLanded: number;       // lifetime Parries landed
  fighterWins: Partial<Record<CharacterName, number>>;
}

export type BountyCategory =
  | 'weapon_intro'    // Tier 1 weapon-linked (64 bounties)
  | 'weapon_feat'     // Tier 2 weapon-linked single-fight feats (64 bounties)
  | 'weapon_mastery'  // Tier 3 weapon-linked synergy mastery feats (64 bounties)
  | 'mastery'         // General combat mastery
  | 'chaos'           // General evolution / synergy feats
  | 'roster'          // General fighter roster feats
  | 'explorer';       // General stars / elites / lifetime coins

/** Deterministic metric keys evaluated against FightMetrics (single-fight) or AdventureSave (cumulative/save). */
export type BountyMetricKey =
  // ── Direct FightMetrics numeric fields ──
  | 'sets' | 'rainbows' | 'sameColorSets' | 'sameShapeSets' | 'oneDiffSets'
  | 'numberOnlyDiffSets' | 'numberTriadSets' | 'purityChains' | 'threeStepPurities'
  | 'maxBaseDamage' | 'maxSingleHit' | 'maxOverkill' | 'maxBoardSize'
  | 'maxCardsDestroyedInSet' | 'maxCleanStreak' | 'maxCombo'
  | 'quickSets' | 'patientSets' | 'surgeSets' | 'hintedSets' | 'hintsUsed'
  | 'gracesSaved' | 'heals' | 'overheals' | 'heartsLost' | 'mistakes'
  | 'blasts' | 'lasers' | 'burns' | 'cardsBurned' | 'ricochets' | 'maxRicochetChain'
  | 'echoes' | 'doubleEchoes' | 'linksCreated' | 'linksDestroyed'
  | 'powerCards' | 'goldCards' | 'holoCards' | 'bonusCardsMatched' | 'pinatasBroken'
  | 'stickyBroken' | 'boardWipes' | 'wipesCancelled' | 'coinsSpent'
  | 'shadingTriggered' | 'shadingQuenched' | 'evosEndedEarly' | 'parriesSkipped' | 'slotPowerAdded'
  | 'trapsDefused' | 'parries' | 'perfectParries' | 'timeGainedSec'
  | 'doubledTriggers' | 'simplifies' | 'freezes'
  | 'evolutionsTriggered' | 'maxSimultaneousEvos' | 'distinctWeaponsEvolved'
  // ── Synergy peak / end-of-fight metrics (mirrored from FightMetrics.synergy / synergyPeak) ──
  | `synergy_${SynergyAttrId}` | 'synergy_field_size_max' | 'synergy_streaks_max'
  // ── Keyed FightMetrics maps ──
  | `colorSets:${Color}`
  | `trick:${TrickKind}`
  | `own:${string}`
  // ── Save-wide lifetime / progression counters (for General Bounties) ──
  | 'evolutionsForged' | 'parriesLanded' | 'perfectStages'
  | 'eliteClears' | 'lifetimeCoins' | 'uniqueFighterWins';

export type BountyScope = 'single_fight' | 'cumulative' | 'save';

export interface BountyDef {
  id: string;
  category: BountyCategory;
  /** Armory weapon that unlocks this bounty on pickup AND must be equipped to advance it (undefined for the 8 General Bounties). */
  requiresWeapon?: string;
  /** 1 = Quick On-Ramp, 2 = Single-Fight Cross-Weapon Feat, 3 = Synergy Mastery (0 for General). */
  tier: 0 | 1 | 2 | 3;
  name: string;
  description: string;
  icon: IconName;
  scope: BountyScope;
  metric: BountyMetricKey;
  target: number;
  reward: RewardDef;
  /** Convenience normalized reward pointers for UI & Bounty Board filtering */
  rewardEvolutionId?: string;
  rewardWeaponId?: string;
  /** Derived current progress reader from AdventureSave (returns completed/best/cumulative value) */
  progress: (save: AdventureSave) => number;
}

export interface AdventureSave {
  version: 1;
  coins: number;
  lifetimeCoins: number;
  stars: Record<string, number>;     // levelId -> total earned challenge stars (0..levelMaxStars)
  /** Level IDs whose Main Objective has been cleared (unlocks next stage & Clear Reward even with 0 challenge stars) */
  clearedLevels?: string[];
  /** Permanently completed Optional Challenge IDs per level (`levelId -> challengeId[]`) */
  completedChallenges?: Record<string, string[]>;
  /** Currently switched-ON Toggleable Optional Challenge IDs per level (`levelId -> challengeId[]`) */
  activeChallengeToggles?: Record<string, string[]>;
  plays: Record<string, number>;     // levelId -> attempts
  /** @deprecated v1 field; refunded and cleared on load */
  fighterLevels: Record<string, number>;
  unlockedFighters: CharacterName[];
  armory: string[];                  // unlocked weapon ids
  upgrades: Record<string, number>;  // mechanic upgrade id -> tier
  /** @deprecated Workshop weapon levels from before levels became world-only; refunded and cleared on load */
  weaponUpgrades: Record<string, number>;
  /** Workshop tuning per Armory weapon: number key -> tier 1..4 (data/weaponStats.ts) */
  weaponTuning: Record<string, Record<string, number>>;
  /** Levels (minus 1) carried over from the stronger rare/epic copies an older save owned: a floor on found levels */
  legacyWeaponTiers: Record<string, number>;
  /** Campaign systems unlocked so far, one flag per entry of data/features.ts */
  coinsUnlocked: boolean;
  workshopUnlocked: boolean;
  /** Lessons already played and in-fight tips already accepted; keys are built by LESSON_KEYS / COACH_KEYS in progress.ts */
  seenMechanics: string[];
  seenCoachMarks: string[];
  selectedFighter: CharacterName;
  /** @deprecated v1 single charm; migrated into `charms` on load */
  charm: string | null;
  /** Equipped Armory weapons (3 base -> 4th on 1-10 -> 5th on 2-10 -> optional 6th via Workshop Charm Belt) */
  charms: string[];
  /** Equipped evolution ID per Armory weapon (`weaponId -> evoId`). Auto-populated when a weapon's first evo unlocks. */
  equippedEvolutions: Record<string, string>;
  /** Unlocked per-weapon evolution IDs (from `1-10` ★1 + 191 Weapon-Linked Bounties). */
  unlockedWeaponEvolutions: string[];
  /** Unlocked Adventure wardrobe asset keys (`cosmetic:*`, `eye:*`, `emote:*`), synced to global `WardrobeStorage`. */
  unlockedCosmetics?: WardrobeAssetKey[];
  bountiesUnlocked: boolean;
  /** Completed bounty ids & lifetime counters */
  completedBounties: string[];
  /** Sparse progress/personal-best tracker for incomplete weapon-linked bounties (`bountyId -> number`). */
  bountyProgress: Record<string, number>;
  bountyStats: BountyStats;
  /** @deprecated Legacy pair evolution IDs retained ONLY for lossless v1 migration (never read by combat) */
  unlockedEvolutions: string[];
  /** Per-weapon evolution IDs triggered at least once (tracks first-time Cut-In & Field Guide discovery) */
  discoveredEvolutions: string[];
  /** One-time idempotent migration guard for legacy veteran evolution goodwill credit */
  legacyEvoMigrated?: boolean;
  musicOn: boolean;
  /** Play the fight's effects (the clock waits while they play). Off: numbers only. */
  effectsOn: boolean;
  /** Secret side paths whose arrival has played on the map (ids) */
  revealedPaths: string[];
  /**
   * Highest main-road level id whose world-healing transformation the player has
   * already witnessed on AdventureMap (`null` = none seen yet; `undefined` on legacy
   * saves hydrates to current highest cleared main level).
   */
  lastSeenMapLevelId?: string | null;
  /** Golden Rescue Keys already redeemed along the map: mapKeyId -> rescued friend name */
  claimedMapKeys: Record<string, CharacterName>;
  /** Consecutive losses per level id (resets on any >=1★ clear; drives Friendly Tailwind relief) */
  consecutiveLosses?: Record<string, number>;
  /** Quietly banked coins from pre-1-8 losses that burst open when coins unlock on 1-8 */
  hiddenPurse?: number;
  /** Selected Starfall Cauldron upward wager tier (0 = standard, 1 = Bold, 2 = Starfall) */
  cauldronWager?: 0 | 1 | 2;
  /** Whether Friendly Tailwind relief is currently toggled on */
  tailwindActive?: boolean;
  /** Lowest foe HP fraction (0..1) reached on each level — powers pre-1-8 "Closest Yet!" progress bar */
  bestFoeHpPct?: Record<string, number>;
  /** True once the 5-5 Starfall Summit ending ceremony & crew reunion has played */
  endingSeen?: boolean;
  /** Which of the 3 Mothership Finale Overlords have been defeated in Adventure Mode 5-5 */
  defeatedFinaleBosses?: FinaleBossSlug[];
}

// ---------------------------------------------------------------------------
// Run (one attempt at a level)
// ---------------------------------------------------------------------------

export type RunStatus = 'playing' | 'intermission' | 'won' | 'lost';

/**
 * Things that happen in a fight, for floaters, sounds and coach marks.
 * `amount` is the number to show (damage, hearts, coins...), `text` a short label.
 */
export type RunEventType =
  /** Damage to the foe. A Set's own hit has no text; other sources name themselves in `text`. */
  | 'hit' | 'rainbow' | 'heal' | 'hurt' | 'grace' | 'coins'
  | 'foe_defeated' | 'wave' | 'regen' | 'dud' | 'face_down' | 'card_revealed' | 'countdown'
  | 'bomb' | 'triple' | 'shuffle' | 'attr_shift' | 'card_removed' | 'time_stolen'
  | 'inactivity' | 'fire' | 'hint' | 'mistake' | 'time_up' | 'moves_out'
  /** Seconds added to the clock */
  | 'time_gain'
  // fighter passives
  | 'nine_lives' | 'combo' | 'hot_streak' | 'hot_streak_hit' | 'grudge' | 'grudge_release'
  | 'thick_hide' | 'patience' | 'freeze' | 'redeal' | 'scoop' | 'tidal_counter' | 'fetch'
  | 'cairn_petrify' | 'cairn_chisel' | 'cairn_shatter' | 'cairn_crumble'
  | 'ember_kindle' | 'ember_devour' | 'ember_ash'
  | 'ladder_climb' | 'ladder_repeat'
  | 'contraband' | 'stamp_ready' | 'felony_bust'
  | 'shell_veil' | 'shell_match' | 'shell_peek' | 'shell_snap'
  | 'storm_start' | 'storm_escalate' | 'storm_satisfied' | 'storm_end' | 'storm_backlash'
  | 'viper_strike' | 'viper_overextend'
  | 'beat_hit' | 'beat_miss'
  | 'monkey_crown'
  /** A mistake was forgiven by a free-mistake modifier */
  | 'free_mistake'
  // rule effects
  /** A rule with a callout fired (`text` = the callout) */
  | 'rule'
  /** Cards destroyed by an area effect; amount = damage dealt, text = cards destroyed */
  | 'blast' | 'laser' | 'ricochet'
  /** The next weapon trigger was doubled (text '×2', amount = how many doubles are still queued) */
  | 'doubled'
  /** A doubled trigger is armed and waiting */
  | 'double_ready'
  /** The next Set is multiplied (amount = multiplier) */
  | 'charged'
  | 'empowered' | 'simplified' | 'simplify_end' | 'pinata' | 'pinata_break' | 'link'
  /** New Holo or Synergy-marked card spawned on the board */
  | 'holo_spawn' | 'marked'
  // purity, per-weapon timed evolutions & hazards
  | 'purity' | 'purity_max'
  /** Per-weapon evolution condition tick, almost-ready anticipation, external charge, ignition, ascension, expiry */
  | 'evo_progress' | 'evo_almost' | 'evo_charge'
  | 'evolution_start' | 'evolution_ascend' | 'evolution_end' | 'evo_counter'
  | 'trap_placed' | 'trap_defused' | 'trap_sprung'
  | 'overkill'
  /** An echo matched another Set for you; its damage is part of the Set's own hit (text = cards) */
  | 'echo'
  /** Cards went down with their linked partners; their damage is part of the Set's own hit (text = cards) */
  | 'link_burst'
  /** The board grew (amount = cards added) */
  | 'grow'
  /** Shading / Trait Surge: warning (amount = seconds until it starts), start, end, and a Set scored during it (amount = damage) */
  | 'surge_warn' | 'surge_start' | 'surge_end' | 'surge_hit'
  /** Dynamic Enemy Dimension unlocked mid-fight (`amount` = new effective dim, `text` = unlocked trait) */
  | 'dimension_up'
  /** Practice only: out of hearts, so they refill (amount = hearts back) */
  | 'breather'
  /** A weapon grew stronger for the rest of the fight (text = what it gained, amount = its stacks) */
  | 'power_up'
  /** Set-Parry: foe entering golden Perfect Parry window, Counter Parry, Perfect Parry (Stagger), or unparried strike */
  | 'parry_warn' | 'parry' | 'perfect_parry' | 'foe_strike' | 'parry_skipped'
  /** 30-Node combat primitives: Board Wipes, Compact Shrink, Permanent Slot Power, Sticky, Shading, 1-Shot Early End, Overshield */
  | 'board_wipe' | 'wipe_cancelled' | 'shrink' | 'slot_empower' | 'slot_drain'
  | 'sticky_applied' | 'sticky_stripped' | 'links_snapped' | 'holo_drained'
  | 'coins_spent' | 'shading_on' | 'shading_quenched' | 'evo_ended_early'
  | 'shield_gained' | 'shield_blocked';

export interface RunEvent {
  id: number;
  type: RunEventType;
  amount?: number;
  text?: string;
  /** Rule key or weapon/evolution anchor ("weapon:blast-powder", "w2:war-drum#0", "evo:blast-powder:cluster-charge") */
  source?: string;
  /** Board slots it touched, so the fight's effects can play where it happened (src/adventure/fx) */
  slots?: number[];
  /** The cards that were in `slots` when it removed them (null = that card stayed), for the same effects */
  cards?: (Card | null)[];
  /**
   * It happened on the fight clock (a foe's timer, a fuse, an evolution running out), not because of
   * something the player just did. Its effects play while the clock runs: only the player's own moves hold it.
   */
  clock?: true;
}

/** Where on the board an event happened (see RunEvent.slots / RunEvent.cards). */
export interface EventPlace {
  slots?: number[];
  cards?: (Card | null)[];
}

// ─── Fight log (results-screen replay) ────────────────────────────────────

/** What one log entry records: a move the player made, or something the clock or a foe did. */
export type FightLogKind =
  /** A Set the player made */
  | 'set'
  /** A wrong pick (3 cards that weren't a Set) */
  | 'mistake'
  /** A burning card burned up (nearby burns merge into one entry) */
  | 'burn'
  /** Something happened on the clock: foe attacks, evolutions ending, fuses… (merged per second) */
  | 'time'
  | 'hint'
  | 'pick'
  | 'buy'
  | 'wave';

export interface FightLogCard {
  shape: Card['shape'];
  color: Card['color'];
  number: Card['number'];
  shading: Card['shading'];
  background?: Card['background'];
  /** Total damage points this card contributed (2 base + bonus + holo + charge) */
  points?: number;
  /** Extra bonus damage carried on this card (Power cards, Holo, Charge, etc.) */
  bonusPoints?: number;
  /** Short notes on what was special about the card: "+5 Power", "Holo +4 ×1.2", "On fire"… */
  tags: string[];
}

/** One itemized contributor (flat bonus, multiplier, or extra) in a Set's damage math. */
export interface FightLogMathItem {
  label: string;
  amount: number;
  note?: string;
  sourceRef?: string;
  /** Honest separation between Turn-1 base power and compounded Long-Term Scaling */
  scalingTier?: ScalingTier;
  /** Propagated evolution ID when this effect/modifier was caused by an active Evolution */
  causedByEvoId?: string;
}

/** One thing that happened during an entry (a RunEvent plus the rule source that caused it). */
export interface FightLogLine {
  type: RunEventType;
  amount?: number;
  text?: string;
  /** Skill node, weapon or evolution whose rule caused it (by name) */
  source?: string;
  /** The same source as something to look up: "weapon:<id>", "node:<id>", "evo:<id>", "scaling_passive:<id>" */
  sourceRef?: string;
  scalingTier?: ScalingTier;
  causedByEvoId?: string;
}

/** How a Set's own hit was worked out. */
export interface FightLogSetMath {
  /** Points on the three matched cards (base 2 each + bonus + holo + charge) */
  cards: number;
  /** Number of matched cards (normally 3) */
  cardCount?: number;
  /** Base damage across matched cards (2 per card = 6) */
  baseCards?: number;
  /** Extra damage stored on the matched cards (Power cards, Holo, temporary Card Power — lost when matched) */
  cardBonus?: number;
  /** Resolved provenance breakdown of `cardBonus` & Holo flat by creator (`Card.powerBySource`, `Card.holoBy`) */
  cardPowerItems?: FightLogMathItem[];
  /** Permanent Board-Slot Power accumulated on the matched board positions (persists across refills) */
  slotBonus?: number;
  /** Resolved provenance breakdown of `slotBonus` by creator (`RunState.slotBonusBySource`) */
  slotBonusItems?: FightLogMathItem[];
  /** Resolved provenance breakdown of collateral cards (`BoardConnection.createdBy`, blasts, lasers, ricochets) */
  collateralItems?: FightLogMathItem[];
  /** Combined product of all compounding `fightMults` buckets active on this Set */
  compoundingMult?: number;
  /** Plain-English note describing why the cards carried extra damage */
  cardBonusNote?: string;
  /** Pre-multiplier total additive base damage (checked by `base_damage_hit` evolution conditions) */
  baseDamageBeforeMult?: number;
  /** Total Synergy Graph hook damage contributed on this Set */
  synergyBonus?: number;
  /** Unified ×4/dim multiplier applied on this Set (1, 4, 16, 64, 256) */
  dimensionMultiplier?: number;
  /** Effective board dimensions on this Set after Clarity Lens simplification (1..5) */
  effectiveDimensions?: number;
  /** Shading Surge multiplier applied to matched cards when active (legacy; now pure +1D ×4) */
  surgeMultiplier?: number;
  /** Holo additive multiplier applied when Holo cards were matched (1.2 / 1.4 / 1.6) */
  holoMultiplier?: number;
  /** Active weapon evolutions additive multiplier (1 + 0.2 * activeCount) */
  activeEvoMultiplier?: number;
  /** Points on cards the Set's weapon procs destroyed (explosion, laser, ricochet…) by kind */
  collateral: Partial<Record<NonNullable<CardReward['effectType']>, number>>;
  /** Flat per-Set bonuses (gear, Synergy hooks, skill nodes, passives, conditional damage, active evolutions) */
  flatBonus: number;
  /** Itemized breakdown of every non-zero contributor to `flatBonus` */
  flatItems?: FightLogMathItem[];
  /** Everything the flat total was multiplied by (Surge, Rainbow, Evos, Holo, Parry/Stagger, Hot Streak) */
  multiplier: number;
  /** Itemized breakdown of multipliers composing `multiplier` */
  multItems?: FightLogMathItem[];
  rainbow: boolean;
  /** Canonical match label when this match qualifies (e.g. 'All Unique Match', 'Rainbow Match', 'Geo Match', 'Ascending Match') */
  matchType?: string;
  /** Post-multiplier extras (if any) */
  extra: number;
  /** Itemized breakdown of post-multiplier extras */
  extraItems?: FightLogMathItem[];
  /** Damage the Set itself dealt */
  hit: number;
  /** How many traits were all different */
  diffTraits: number;
  graceUsed: boolean;
  /** Time since the previous Set */
  sinceLastMs: number;
  /** Combo count after this Set */
  combo: number;
}

export interface FightLogEntry {
  /** Fight clock (elapsedMs) when it happened */
  t: number;
  /** 0-based wave */
  wave: number;
  kind: FightLogKind;
  /** The three picked cards (sets and mistakes) */
  cards?: FightLogCard[];
  set?: FightLogSetMath;
  /** Weapon name for picks and buys */
  label?: string;
  /** All damage dealt to the foe during the entry */
  damage: number;
  /** Damage from the Set's own hit; the rest of `damage` was triggered by something */
  setDamage: number;
  coins: number;
  /** Hearts after the entry (null = infinite) */
  hearts: number | null;
  heartsDelta: number;
  foeHp: number;
  foeMaxHp: number;
  /** Board size after this move (recorded on `wave` and `set` entries) */
  boardSize?: number;
  /** True on a `set` entry if the fight clock was already frozen when the Set landed (`prev.frozenMs > 0`) */
  wasFrozen?: boolean;
  /** Remaining clock freeze (ms) after this move (only recorded when > 0) */
  frozenMs?: number;
  /** Remaining fight clock in seconds rounded to 0.1s (recorded when timed on `wave`, `set`, and `time`) */
  timeLeft?: number;
  /** Active per-weapon evolution IDs on a `set` entry (only recorded when non-empty) */
  activeEvos?: string[];
  lines: FightLogLine[];
}

/** Live state of the fighter's passives (fields of passives the fighter lacks stay at rest). */
export interface PassiveState {
  /** Nine Lives: knockouts it can still absorb this fight */
  nineLivesLeft: number;
  /** Hot Streak: the next manual Set is multiplied */
  hotStreak: boolean;
  /** Grudge: stored grudges */
  grudge: number;
  /** Zoomies: manual Sets until the next re-deal */
  zoomiesIn: number;
  /** Big Scoop: manual Sets until the next free Set */
  scoopIn: number;
  /** Tidal Counter: total counter waves landed this fight */
  tidalCounters: number;
  /** Cairn Turtle: total Cairns shattered this fight */
  cairnShatteredCount: number;
  /** Prism Frog: previous manual Set diffCount (0 = none yet) */
  prismPrevDiff: number;
  /** Prism Frog: current Chromatic Ladder rung (0..4) */
  prismRung: number;
  /** Prism Frog: true when the board has zero non-repeating Sets (waives ×0.75 tax) */
  prismFreeNote: boolean;
  /** Bandit Raccoon: rechargeable Forgery Stamp ready */
  stampReady: boolean;
  /** Bandit Raccoon: honest manual Sets toward next Forgery Stamp recharge */
  stampProgress: number;
  /** Storm Jellyfish: 0 = Calm, 1 = +1 extra trait, 2 = +2 extra traits */
  stormTier: 0 | 1 | 2;
  /** Storm Jellyfish: ms remaining in active Storm survival countdown */
  stormMsLeft: number;
  /** Storm Jellyfish: true once an unhinted manual Set satisfied the current Storm tier */
  stormSatisfied: boolean;
  /** Storm Jellyfish: extra traits injected by active Storm (restored cleanly on end / wave) */
  stormAddedAttrs: AttributeName[];
  /** Storm Jellyfish: untimed/move-limited parity counter */
  stormSetsLeft: number;
  /** Snap Viper: current coiled attack multiplier (1.00 .. coilMaxMult) */
  viperCoilMult: number;
  /** Snap Viper: active flurry step (0 = Coiling, 1 = 3s mandatory Set 2, 2 = 3s optional ×2.0 Set 3, 3 = optional ×2.5 Set 4) */
  viperFlurryStep: 0 | 1 | 2 | 3;
  /** Snap Viper: ms remaining in the 3.0s Fang Chain window */
  viperChainMsLeft: number;
  /** March Hare: current On-Beat Harmony stacks (0..maxStacks) */
  hareHarmony: number;
  /** March Hare: activeMs elapsed since last manual Set (drives Beat Pocket pendulum) */
  hareBeatElapsedMs: number;
  /** March Hare: Fermata Shield armed (waives 1 Off-Beat Harmony reset) */
  hareFermataShield: boolean;
  /** March Hare: toggles every 2nd Peak Harmony On-Beat to deterministically queue doubleNext */
  harePeakToggle: boolean;
  /** Crafty Platypus: consecutive manual matches containing >=1 face-down Veiled card (resets on skip or mistake) */
  platypusBlindChain: number;
}

/** Per-rule bookkeeping (sliding windows, once-only triggers, cadence/caps). Keyed by rule key. */
export interface RuleRuntime {
  /** setsWithin: times of recent Sets */
  times?: number[];
  /** idle / foeBelow: already fired (idle resets on a Set, foeBelow on a new wave) */
  fired?: boolean;
  /** Total matching triggers seen (for `Rule.everyNth`) */
  matchCount?: number;
  /** Firings recorded per fight / wave / current evolution activation */
  fightFirings?: number;
  waveFirings?: number;
  evoFirings?: number;
}

/** One independent Balatro-style compounding ×Mult bucket stored on `FightScalingState.fightMults`. */
export interface FightMultBucket {
  key: string;
  value: number;
  stacks: number;
  label: string;
  sourceRef: string;
  causedByEvoId?: string;
}

/** Permanent fight-long weapon/rule scaling accrued via `addFightScaling` and `addFightMult`. */
export interface FightScalingState {
  rallyDamageBonus?: number;
  rallyDamageMult?: number;
  echoChanceBonus?: number;
  burnDamageBonus?: number;
  laserDamageBonus?: number;
  blastDamageBonus?: number;
  magnetDamageBonus?: number;
  sameNumberDamageBonus?: number;
  glassDamageBonus?: number;
  bargainDamageBonus?: number;
  thornDamageBonus?: number;
  decoyDamageBonus?: number;
  fuseDamageBonus?: number;
  iceDamageBonus?: number;
  wildChanceBonus?: number;
  linkDamageMult?: number;
  maxHintsBonus?: number;
  hintBridgeChanceBonus?: number;
  cascadeEchoDamageBonus?: number;
  // ── Exponential & Second-Order Fight Scaling ──
  /** Named compounding ×Mult buckets (distinct keys multiply together: `∏ bucket.value`) */
  fightMults?: Record<string, FightMultBucket>;
  /** Permanent flat base Set damage itemized by creator sourceRef (`addFightScaling('baseDamage')`) */
  baseDamageBySource?: Record<string, { amount: number; label: string; causedByEvoId?: string }>;
  /** Permanent extra additive mult per Holo card on top of `BASE_RULES.holoCardMult` */
  holoMultBonus?: number;
  /** Permanent extra slot power added on every future `empowerSlots` paint */
  slotPowerGainBonus?: number;
  /** Multiplicative scale on future `empowerSlots` paint gains (default 1) */
  slotPaintScale?: number;
  /** Multiplicative scale on existing Board-Slot Power damage when matched (default 1) */
  slotPowerMult?: number;
  /** Permanent extra Card Power added to new Power cards & `empowerBoard` */
  cardPowerBonus?: number;
  /** Permanent Card Power stamped onto newly refilled cards */
  refillCardPowerBonus?: number;
  /** Canonical provenance sourceRef that granted `refillCardPowerBonus` */
  refillCardPowerSource?: string;
  /** Multiplicative scale on Card Power (`card.bonusPoints`) damage when matched (default 1) */
  cardPowerMult?: number;
  /** Multiplicative scale on Burn wave damage (default 1) */
  burnMult?: number;
  /** Multiplicative scale on Blast / Laser / Ricochet / Wipe collateral damage (default 1) */
  blastMult?: number;
  /** Multiplicative scale on Echo Set damage (default 1) */
  echoDamageMult?: number;
  /** Multiplicative scale on Sets containing any Marked card (default 1) */
  markMult?: number;
  /** Permanent extra Set damage per Speed Combo step */
  comboStepDamageBonus?: number;
  /** Permanent extra Set damage per Snowball stack */
  snowballStepBonus?: number;
  /** Permanent extra collateral per Ricochet card */
  ricochetDamageBonus?: number;
  /** Second-order apex: amplifies subsequent `addFightMult`/`addFightScaling`/`empowerSlots` gains (default 1, cap 4) */
  scalingGainMult?: number;
  /** Tracks once-per-fight scaling guards keyed by rule/evo ID */
  onceGuards?: Record<string, boolean>;
}

/** Trait Surge clock: calm and surge (+1 temporary board trait = ×4 dimension jump) alternate. */
export interface SurgeState {
  active: boolean;
  /** Time left in the current phase (fight-clock ms) */
  msLeft: number;
  /** Surges started so far */
  count: number;
  /** Sets made during surges */
  sets: number;
  /** Which trait is currently temporarily unlocked by this Surge (null when calm) */
  surgeTrait?: AttributeName | null;
  /** Optional custom calm phase duration (ms) from DimensionProfile.surge */
  calmMs?: number;
  /** Optional custom surge phase duration (ms) from DimensionProfile.surge */
  surgeMs?: number;
}

export interface SimplifyState {
  attribute: AttributeName;
  value: string | number;
  remainingMs: number;
  /** A second trait made the same as well (a double Clarity) */
  also?: { attribute: AttributeName; value: string | number };
}

/** What the trick weapons remember during a fight (engine/gear.ts). */
export interface GearState {
  /** Bounty Poster: the wanted value and how many more wanted cards until it changes */
  bounty: { attribute: AttributeName; value: string | number; left: number } | null;
  /** Marker: whether the opening random Mark(s) for this wave have already been placed */
  markerSeeded?: boolean;
  /** Mirror Shard: board slots of the player's previous Set */
  lastSetSlots: number[];
  /** Snowball: clean-match stacks (starts at 0, scales infinitely, resets to 0 on mistake) */
  snowball: number;
  /** Collector's Album: traits whose page is filled */
  album: AttributeName[];
  /** Collector's Album: pages frozen at wave start (immune to Shading Surge adding/removing 'shading') */
  albumPages?: AttributeName[];
  /** Glass Sword: shattered for this wave, and when its clock last restarted */
  glassBroken: boolean;
  glassSinceMs: number;
  /** Glass Sword: consecutive clean Sets landed while shattered (3 reforges it) */
  glassReforgeStreak?: number;
  /** Tar Pit: the sticky row this wave */
  tarRow: number | null;
  /** Hot Potato: fight time (ms) of its next jump */
  potatoAtMs: number;
  /** Mirror Shard: slots of earlier Sets it still remembers (once it has grown), newest first */
  mirrorMemory: number[][];
  /** Glass Sword: shatters survived so far (its growth grants spares) */
  glassSparesUsed: number;
  /** Rust: rustGold already stamped onto each gilded card (cardId -> stamped bonusPoints), so later rustGold buffs still pay the delta */
  rustGoldStamped?: Record<string, number>;
}

export type OpeningTutorialPhase = 'color' | 'shape' | 'combine' | 'weapon';

export interface OpeningTutorialState {
  phase: OpeningTutorialPhase;
  /** Matches completed inside the current tutorial phase */
  phaseMatches: number;
  /** Phase 1 (Color only): practiced at least one all-same-color match */
  colorSame: boolean;
  /** Phase 1 (Color only): distinct all-same colors completed (must cover all 3: red, green, purple) */
  colorSameValues: Color[];
  colorDiff: boolean;
  /** Phase 2 (Shape only): practiced at least one all-same-shape match */
  shapeSame: boolean;
  /** Phase 2 (Shape only): distinct all-same shapes completed (must cover all 3: oval, diamond, squiggle) */
  shapeSameValues: Shape[];
  shapeDiff: boolean;
  /** Phase 3 (Color + Shape): practiced all 3 valid 2-feature combos */
  combineSameColor: boolean;
  combineSameShape: boolean;
  combineAllDiff: boolean;
  /** Phase 4: Blast Powder equipped live on the Weapon Belt */
  weaponGiven: boolean;
  /** Phase 4: Live Damage Bar revealed */
  damageBarUnlocked: boolean;
  /** Phase 4: Forces Blast Powder to explode on the very first match */
  forceNextBlast: boolean;
  /** Phase 4: Flips true once the guaranteed Blast Powder explosion has landed */
  firstBlastLanded: boolean;
  /** Phase 4: Flips true once the player opens the Damage Bar breakdown */
  breakdownInspected: boolean;
  /** Queued next phase applied cleanly on REPLACE after matched cards clear */
  pendingPhase?: OpeningTutorialPhase | null;
}

export interface RunState {
  level: LevelDef;
  fighter: CharacterName;
  features: Set<FeatureFlag>;
  rng: number;
  /** Seeded stream foe effects roll on (`d._foeRng`); missing on runs from before it */
  foeRng?: number;
  /** Seeded stream board weapon procs roll on (`d._weaponRng`); decoupled from deck deals */
  weaponRng?: number;
  attributes: AttributeName[];
  deck: Card[];
  board: Card[];
  connections: BoardConnection[];
  /**
   * Permanent Board-Slot Power indexed by board position (`0..board.length - 1`).
   * Persists on board positions underneath refills (just like `connections`),
   * strictly distinct from temporary Card Power (`card.bonusPoints`).
   */
  slotBonus?: number[];
  /** Provenance breakdown of `slotBonus` per board slot (`slot -> { sourceRef: amount }`). Zero gameplay side effects. */
  slotBonusBySource?: Record<string, number>[];
  /** Provenance sourceRef of what ignited each burning card (`cardId -> sourceRef`). Zero gameplay side effects. */
  burnIgnitedBy?: Record<string, string>;
  /** Per-weapon stat deltas contributed purely by in-fight `WEAPON_GROWTH` (separating base Lv1–5 vs grown stats). */
  growthStatDeltas?: Record<string, Record<string, number>>;
  /** Active cross-floor Starfall Summit scaling overrides (undefined in Adventure Mode). */
  summitScaling?: SummitRunScaling;
  /** Active one-shot or scoped trait refill override queued by `setRefillBias` */
  refillBias?: {
    bias: RefillBiasSpec;
    scope: 'next_refill' | 'matched_slots' | 'echo_slots' | 'burned_slots' | 'linked_slots' | 'reused_slots';
    slots?: number[];
  } | null;
  /** Fight-clock timestamp (`elapsedMs`) until which self-triggered Shading stays ON (works on any 3+ trait fight) */
  shadingOverrideUntilMs?: number;
  /** Permanent fight-long scaling accrued by weapons/evolutions (`addFightScaling`) */
  fightScaling?: FightScalingState;
  /** Echo Sets suppressed and banked (Ice Block Frozen Echo Bank / Temporal Rift Echo Bank) */
  bankedEchoes?: number;
  /** Remaining Echo ignitions to cancel (Cascade Core Vent the Core) */
  suppressedEchoIgnitionsLeft?: number;
  /** Overheal Souls banked toward Soul Harvest Overstuffed Soul */
  bankedSouls?: number;
  /** Queued Parry window widening percentage for the next Parry wind-up (e.g. +50) */
  nextParryWindowBonusPct?: number;
  /** Consecutive on-rope Tightrope Sets (resets on off-rope Set) */
  tightropeStreak?: number;
  /** Per-evolution or fight-scoped counters (e.g. Supernova 1-2-3 stacks, Feedback Loop Echoes) */
  evoCounters?: Partial<Record<FightCounterKey, number>>;
  /** Recently destroyed board Links available for Temporal Rift Parry Rewind */
  destroyedLinksHistory?: BoardConnection[];
  /** Cumulative battle coins earned mid-fight (for `coinsEarnedMilestone`) */
  coinsEarnedThisFight?: number;
  stats: PlayerStats;           // baked totals (base + gear + upgrades)
  /** Base weapon chance stats before foe counters */
  baseChances: Record<string, number>;
  weapons: Weapon[];            // charms + picks + buys (for laser rolls, rules & inventory)
  hearts: number | null;        // null = infinite (very first level)
  maxHearts: number | null;
  /** Persistent Overshields blocking ANY 1 heart loss (capped at MAX_SHIELDS = 5) */
  shields: number;
  /** Wave-expiring Overshields (consumed BEFORE `shields`, cleared on NEXT_WAVE) */
  waveShields: number;
  wave: number;
  foe: EnemyInstance;
  foeName: string;
  foeIcon: IconName;
  foeHp: number;
  foeMaxHp: number;
  totalDamage: number;
  /** Most damage dealt by one action (a Set and everything it set off) */
  biggestHit: number;
  matches: number;
  /** Manual player-matched Sets only (excludes auto-matched Echo Sets; drives `everyNthSet` & passives) */
  manualMatches: number;
  mistakes: number;
  /** Current unbroken valid Set streak (resets on mistake) */
  cleanStreak: number;
  maxCleanStreak: number;
  movesLeft: number | null;
  timeLeft: number | null;
  /** Rule and weapon time gains can't push the clock past this */
  timeCap: number | null;
  /** Seconds the clock can still gain this fight (a fight can at most double its clock); null when untimed */
  timeBank: number | null;
  /** State of the trick weapons (engine/gear.ts) */
  gear: GearState;
  /** How far each held weapon has grown this fight (data/weaponGrowth.ts) */
  growth: GrowthState;
  /** Live 30-node Synergy Graph counters */
  synergy: SynergyCounters;
  /** Peak values reached on each Synergy Graph node this fight */
  synergyPeak: SynergyCounters;
  /** Permanent fight-long base damage bonus added by Time Drop, evolutions, etc. */
  fightBaseDamageBonus: number;
  /** One-shot bonus base damage queued for the next Set (e.g. untimed-level Time Gain conversion) */
  nextSetBonusDamage?: number;
  /** Pending composable `thenEffects` armed by `quenchFires` for the next fire ignition */
  pendingQuenchEffects?: Effect[];
  /** Lab-only override: omit each active Evolution's bespoke rules/modifiers while keeping the universal chassis */
  blankEvolutionRules?: boolean;
  /** Opt-in lab telemetry: total firings per rule key (undefined in normal gameplay for zero overhead) */
  ruleFirings?: Record<string, number>;
  /** Opt-in lab telemetry: firings where every effect resolved to a no-op / 0-damage result */
  ruleZeroOps?: Record<string, number>;
  /** What weapon growth remembers between Sets (`lastHintAtMs: null` once hinted Set is matched) */
  growthMemo: { lastSetColor: string | null; lastHintAtMs: number | null };
  /** Engine-owned card IDs highlighted by the active manual Hint (`USE_HINT`); cleared when matched or replaced */
  manualHintCardIds: string[];
  elapsedMs: number;
  lastMatchAtMs: number;
  /** Real wall-clock fight time (advances even during Deep Freeze / `frozenMs > 0` so Patience never stalls) */
  realElapsedMs: number;
  lastMatchRealMs: number;
  /** Persisted shared number of the last matched Set (for `forceNumber: 'same_as_matched'` across `MATCH`→`REPLACE`) */
  _lastMatchedNumber?: 1 | 2 | 3 | null;
  /** Persisted reused slots from the last matched Set (for `reused_slots` refill bias across `MATCH`→`REPLACE`) */
  _lastReusedSlots?: number[];
  /** Cards scored or missed that the UI will REPLACE shortly; nothing else touches them meanwhile */
  replacing: string[];
  /** Piñata cards whose break bounty was already folded into the Set's flat damage before multipliers (skip re-dealing on REPLACE) */
  paidPinataIds?: string[];
  /** Non-foe Set multiplier stamped onto cards ignited during a Set (cardId -> mult) */
  burnMults?: Record<string, number>;
  /** True once USE_HINT fired since the last valid Set (closes Safe Bet / off-board hint-spam exploit) */
  hintUsedThisSet?: boolean;
  /** Remaining cooldown (ms) before manual USE_HINT can fire again (8s after each use) */
  hintCooldownMs?: number;
  /** Combo steps granted by rules/evolutions (E.combo), giving +1 Set dmg per step for non-Sly-Fox fighters */
  bonusCombo?: number;
  coins: number;
  status: RunStatus;
  endReason: 'defeated' | 'survived' | 'hearts' | null;
  challengeMet: boolean;
  roundStats: RoundStats;
  events: RunEvent[];
  eventSeq: number;
  /** Everything that happened this fight, for the results-screen replay (engine/fightLog.ts) */
  log: FightLogEntry[];
  bonusDamagePerMatch: number;
  coinBonusPercent: number;
  /** Weapon ids that can appear in level-up picks */
  armory: string[];
  /** Level and tuning of each Armory weapon during this run */
  weaponBuilds: WeaponBuilds;

  // Fighter passives & rules
  /** Empty on bare levels */
  passives: PassiveId[];
  passive: PassiveState;
  ruleState: Record<string, RuleRuntime>;
  /** Weapon triggers still to be doubled */
  doubleNext: number;
  /** The next manual Set's damage is multiplied by this (1 = normal) */
  nextSetMultiplier: number;
  /** Clock, foe, fuses and evolutions stand still */
  frozenMs: number;
  simplified: SimplifyState | null;
  /** Trait Surge state (null on levels without surge) */
  surge: SurgeState | null;
  /** Dynamic Enemy Dimension escalation state (null/undefined on static levels) */
  dimension?: DimensionState | null;
  /** Sets chained inside the combo window (every fighter; Sly Fox turns it into damage) */
  combo: number;
  maxCombo: number;
  setsThisWave: number;

  overkillDamage: number;
  /** Damped entropy pity-bag accumulator for low-proc (<= 35%) weapon channels */
  procAccum?: Readonly<Partial<Record<string, number>>>;

  // Escalating Purity
  purityChain: number;
  lastDiffCount: number;
  maxPurityChain: number;
  purityChainsTriggered: number;
  threeStepPuritiesTriggered: number;

  // Per-Weapon Timed Evolutions
  /** Equipped evolution ID map copied from save/Spire (`weaponId -> evoId`) */
  equippedEvolutions: Record<string, string>;
  /** Unlocked evolution IDs for mid-fight picked/bought weapons */
  unlockedWeaponEvolutions: string[];
  /** Parallel per-weapon evolution trackers for currently held weapons that have an equipped evolution */
  weaponEvolutions: WeaponEvolutionRuntime[];
  evolutionsTriggered: number;
  /** Live per-battle, per-player Evolution Counter (`EVO`), incremented on every evolution trigger (resets every fight, spendable by anti-Evo cash-ins) */
  evoCounter: number;
  /** Workshop Evolution Lab tier (+2s duration per tier) */
  evolutionLabTier: number;
  /** Distinct evolution IDs ignited during this fight (merged into save.discoveredEvolutions) */
  forgedEvolutions: string[];

  // Hazards
  /** Cards carrying a level time bomb (their fuse is `countdownTimer`, in seconds) */
  timeBombIds: string[];
  /** Refilled cards counted toward the next trap of each kind */
  hazardRefills: { timeBombs: number; snares: number };

  // Counters for challenges, results & bounties
  colorSets: Record<Card['color'], number>;
  shapeSets?: Record<Card['shape'], number>;
  /** Current unbroken streak of matching a specific shape (resets on other Sets or mistakes) */
  shapeSetStreak?: Record<Card['shape'], number>;
  /** Best unbroken streak of matching a specific shape this fight */
  maxShapeSetStreak?: Record<Card['shape'], number>;
  trapsDefused: number;
  explosionsTriggered: number;
  bonusCardsMatched: number;
  /** Piñata cards matched this fight (excludes Cairn Turtle stacks) */
  pinatasMatched?: number;
  /** Full single-fight metrics snapshot read by the 194-Bounty evaluator & analytics */
  fightMetrics: FightMetrics;

  // Set-Parrying & Live Multiplier Ignition / Kill-Cam
  /** Live telegraphed attack & Set-Parry state (null on early onboarding / sandbox) */
  parry: ParryState | null;
  /** Total parries landed across the whole fight */
  parriesLanded: number;
  /** Total Perfect Parries landed across the whole fight */
  perfectParriesLanded: number;
  /** Snapshot of the latest player Set for Live Multiplier Ignition & Kill-Cam visuals */
  lastSetIgnition: SetIgnition | null;
  /** Remaining cooldown (ms) on the tactical Sacrifice / Redraw action in timed fights */
  sacrificeCooldownMs?: number;
  /** True once tactical Sacrifice / Redraw has been used in the current wave (gates untimed fights) */
  sacrificeUsedThisWave?: boolean;
  /** True once a mistake reward fired since the last valid Set (caps repeatable mistake-reward farming) */
  mistakeRewardUsedThisSet?: boolean;
  /** Optional relief / wager / active challenge options for this run */
  relief?: RunReliefOptions;
  /** Convenience flags mirrored from `relief` for telemetry & results */
  tailwindActive?: boolean;
  cauldronWager?: 0 | 1 | 2;
  /** Toggleable Optional Challenge IDs switched ON for this run */
  activeChallengeIds?: string[];
  /** Composed difficulty modifier active for this run (from toggled-ON challenges) */
  activeChallengeModifier?: ChallengeModifierSpec;
  /** All Optional Challenge IDs earned upon winning this run */
  completedChallengeIds?: string[];
  /** Dev/sandbox-only manual clock freeze toggled from FightDebugDrawer */
  devClockFrozen?: boolean;
  /** True when running inside a 2P Co-Op fight (enables Golden Cage & co-op reducer actions; undefined in solo) */
  isCoop?: boolean;
  /** True when trapped in the Golden Cage at 0 hearts in Co-Op mode (board locked until ally rescue) */
  caged?: boolean;
  /** Guided 4-phase opening tutorial state on first-time World 1-1 (null/undefined on all other fights) */
  openingTutorial?: OpeningTutorialState | null;
}

// ---------------------------------------------------------------------------
// Starfall Summit 2P Co-Op Combat Interface (decoupled from WebSockets)
// ---------------------------------------------------------------------------

/** In-fight ally gift kinds delivered from partner's board or quick-gift button. */
export type CoopCombatGiftKind = 'wild_card' | 'heal' | 'cleanse';

/** Inbound event pulses pushed from the co-op session layer into AdventureRun. */
export type CoopInboundEvent =
  | {
      /** Unique event identifier for idempotent deduplication in AdventureRun */
      id: string;
      kind: 'ally_hit';
      amount: number;
      allyPlayerId?: string;
      allyName?: string;
      isRainbow?: boolean;
      isBig?: boolean;
      /** Optional dominant VFX token (e.g. `weapon:blast-powder`, `evo:...`, `rainbow`, `parry`) for ally stage particles */
      vfxSource?: string;
    }
  | {
      id: string;
      kind: 'cross_parry';
      perfect: boolean;
      staggerMs?: number;
      allyPlayerId?: string;
      allyName?: string;
    }
  | {
      id: string;
      kind: 'gift_received';
      gift: CoopCombatGiftKind;
      allyPlayerId?: string;
      fromName?: string;
    }
  | {
      id: string;
      kind: 'ally_rescued';
      allyPlayerId?: string;
      rescuedName?: string;
      rescuerName?: string;
      hearts?: number;
      reason?: 'ally_sets' | 'ally_parry' | 'fight_won';
      /** True when the local player was the one rescued */
      isLocal?: boolean;
    }
  | {
      id: string;
      kind: 'ally_emote';
      emote: string;
      allyPlayerId?: string;
      fromName?: string;
    };

/** Authoritative live co-op combat state handed into AdventureRun. */
export interface CoopAllyStatus {
  playerId: string;
  fighter: CharacterName;
  name: string;
  hearts: number;
  maxHearts: number;
  caged: boolean;
  /** True when this ally ran out of moves in a move-limited Co-Op Adventure fight */
  movesExhausted?: boolean;
  rescueProgress: number;
  rescueNeeded: number;
  connected: boolean;
  combo: number;
  wardrobe?: Partial<Record<'hat' | 'eyewear' | 'neck' | 'outfit' | 'cape' | 'prop', string>> | null;
}

export interface CoopCombatState {
  allyFighter: CharacterName;
  allyName: string;
  allyHearts: number;
  allyMaxHearts: number;
  allyCaged: boolean;
  /** True when the featured ally ran out of moves in a move-limited Co-Op Adventure fight */
  allyMovesExhausted?: boolean;
  allyRescueProgress?: number;
  allyRescueNeeded?: number;
  allyConnected: boolean;
  allyCombo: number;
  /** Optional equipped cosmetic IDs synced for the remote co-op ally */
  allyWardrobe?: Partial<Record<'hat' | 'eyewear' | 'neck' | 'outfit' | 'cape' | 'prop', string>> | null;
  /** Full list of 1–7 remote co-op allies when playing 2P–8P Co-Op */
  allies?: readonly CoopAllyStatus[];
  /** Optional quick-gift charge meter (if omitted, AdventureRun tracks local Sets toward gift charge) */
  giftCharge?: number;
  giftChargeMax?: number;

  localCaged: boolean;
  /** True when local player ran out of moves in a move-limited Co-Op Adventure fight (spectating allies) */
  localMovesExhausted?: boolean;
  /** Authoritative server confirmation of local moves-exhausted state (distinct from optimistic UI latch) */
  serverLocalMovesExhausted?: boolean;
  /** Authoritative server heart counts for local player (for lost-packet reconciliation) */
  serverLocalHearts?: number;
  serverLocalMaxHearts?: number;
  /** True while the Co-Op WebSocket is actively connected */
  connected?: boolean;
  /** True when the local player is the Co-Op party host */
  isHost?: boolean;
  rescueProgress: number;
  rescueNeeded: number;

  sharedBossHp: number;
  sharedBossMaxHp: number;
  /** Current wave index (0-based) & total wave count in multi-wave Co-Op Adventure fights */
  waveIndex?: number;
  totalWaves?: number;
  sharedParryPhase?: 'calm' | 'windup' | 'staggered';
  sharedParryMsLeft?: number;
  sharedParryDurationMs?: number;
  sharedTimeLeft?: number;
  sharedTimeRemainingMs?: number;
  sharedTimeReceivedAtMs?: number;
  sharedTimeSyncSeq?: number;
  sharedSynergy?: Partial<SynergyCounters>;
  sharedOutcome?: 'playing' | 'won' | 'lost';
  sharedDefeatReason?: 'both_caged' | 'time_up' | 'out_of_moves' | 'retreat';

  inboundEvents: readonly CoopInboundEvent[];
}

/** Outbound callbacks emitted by AdventureRun to the co-op session layer. */
export interface CoopCombatCallbacks {
  onDealDamage: (payload: {
    amount: number;
    combo: number;
    isRainbow?: boolean;
    isSet?: boolean;
    /** Optional dominant VFX token (`weapon:<id>`, `evo:<id>`, `passive:<id>`, `rainbow`, `parry`, `perfect_parry`) */
    vfxSource?: string;
  }) => void;
  onParryLanded: (payload: {
    perfect: boolean;
    staggerMs: number;
  }) => void;
  onSynergyDelta: (deltas: Partial<SynergyCounters>) => void;
  onHeartStateChange: (payload: {
    hearts: number;
    maxHearts: number;
    caged: boolean;
  }) => void;
  onBoardCounterStatus: (hasCounter: boolean) => void;
  onSendGift: (gift: CoopCombatGiftKind, targetPlayerId?: string) => void;
  onSendEmote?: (emote: string) => void;
  onTimeDelta?: (deltaSec: number) => void;
  onMovesExhausted?: (movesUsed: number) => void;
  onReportTimeout?: () => void;
  onRequestSnapshot?: () => void;
  onCoopFightOutcome?: (outcome: 'won' | 'lost', run: RunState) => void;
}

/** Decoupled Co-Op session prop accepted by AdventureRun (zero WebSocket dependency). */
export interface CoopCombatSession {
  state: CoopCombatState;
  callbacks: CoopCombatCallbacks;
}

export type RunAction =
  | {
      type: 'MATCH';
      cards: Card[];
      rewards?: CardReward[];
      effects?: WeaponEffectResult;
      hinted?: boolean;
      graceUsed?: boolean;
      resolveWeapons?: boolean;
    }
  /** Consumes 1 Grace, spares heart, resets chains, cycles 3 cards, 0 base damage */
  | { type: 'GRACE_SAVE'; cards: Card[] }
  /** Tactical Sacrifice / Redraw: costs 1 heart, sweeps up to 3 cards, deals 18 shockwave */
  | { type: 'SACRIFICE'; cardIds: string[] }
  | { type: 'INVALID'; cards: Card[] }
  | { type: 'REPLACE'; ids: string[] }
  | { type: 'BURN'; card: Card }
  | { type: 'TICK'; ms: number }
  | { type: 'USE_HINT' }
  /** Mimic Octopus free peek: flips a Veiled blind shell face-up cleanly (forfeiting its blind-match bonus). */
  | { type: 'PEEK_SHELL'; cardId: string }
  | { type: 'NEXT_WAVE' }
  | { type: 'CLEAR_EVENTS'; upTo: number }
  /** World 1-1 Phase 4: marks that the player opened the Damage Bar breakdown inspector */
  | { type: 'TUTORIAL_MARK_INSPECTED' }
  /** Dev/sandbox actions for FightDebugDrawer & TrainingLabBar; gated off in production non-sandbox fights */
  | { type: 'DEV_SET_FOE_HP'; hp: number }
  | { type: 'DEV_FREEZE_CLOCK'; frozen?: boolean }
  | { type: 'DEV_TRIGGER_EVO'; weaponId?: string }
  | { type: 'DEV_ADVANCE_EVO'; weaponId?: string; amount?: number }
  | { type: 'DEV_TRIGGER_PARRY'; window?: 'windup' | 'perfect'; counter?: ParryRequirement; clear?: boolean }
  | { type: 'DEV_TOGGLE_SURGE'; active?: boolean }
  | {
      type: 'DEV_SWAP_LOADOUT';
      fighter?: CharacterName;
      weaponId?: string;
      weaponLevel?: number;
      toggleWeaponId?: string;
    }
  | { type: 'DEV_SET_HEARTS'; hearts: number }
  | { type: 'DEV_RESET_DUMMY' }
  /** Deterministic 2P Co-Op reducer actions (inert in solo mode where `isCoop` is falsy). */
  | {
      type: 'COOP_SYNC_BOSS';
      foeHp: number;
      foeMaxHp?: number;
      waveIndex?: number;
      totalWaves?: number;
      foeName?: string;
      allyHit?: { amount: number; allyName?: string; isRainbow?: boolean };
      parry?: {
        phase: 'calm' | 'windup' | 'staggered';
        msLeft?: number;
        durationMs?: number;
        crossParry?: { perfect: boolean; allyName?: string };
      };
    }
  | {
      type: 'COOP_SYNC_SYNERGY';
      counters?: Partial<SynergyCounters>;
      deltas?: Partial<SynergyCounters>;
    }
  | {
      type: 'COOP_RECEIVE_GIFT';
      gift: CoopCombatGiftKind;
      fromName?: string;
    }
  | {
      type: 'COOP_SET_CAGED';
      caged: boolean;
      reviveHearts?: number;
      rescuedByName?: string;
    }
  | {
      type: 'COOP_FORCE_DEFEAT';
      reason?: 'hearts' | 'time_up' | 'both_caged' | 'out_of_moves' | 'retreat';
    }
  | {
      type: 'COOP_SYNC_TIME';
      timeLeft: number;
      timeCap?: number;
    };
