/**
 * Adventure Mode — core types.
 *
 * Everything about the campaign is DATA (levels, mechanics, fighters, upgrades,
 * synergy hooks, per-weapon timed evolutions, bounties, rewards). The engine
 * reads these tables; screens render them.
 */

import type { WeaponBuilds, WeaponStatDef } from './data/weaponStats';
import type { AttributeName, BoardConnection, CharacterName, Card, CardReward, Color, Shape, Weapon, PlayerStats } from '@/types';
import type { EnemyInstance, RoundStats } from '@/types/enemy';
import type { IconName } from '@/components/Icon';
import type {
  EchoPriorityMode,
  Effect,
  FightCounterKey,
  FightScalingKey,
  Modifiers,
  RefillBiasSpec,
  Rule,
  RuleSource,
  SynergyAttrId,
  SynergyFilterGroupId,
  TrickKind,
  WeaponTriggerKind,
} from './rules/types';
import type { GrowthState } from './data/weaponGrowth';

export type {
  EchoPriorityMode,
  FightCounterKey,
  FightScalingKey,
  RefillBiasSpec,
  SynergyAttrId,
  SynergyFilterGroupId,
};

// ---------------------------------------------------------------------------
// 28-Node Synergy Graph (18 Core Mechanics + 10 Granular Card Traits)
// ---------------------------------------------------------------------------

/** Legacy hook role tag retained for backwards compatibility with existing UI/tests. */
export type SynergyRole = 'producer' | 'consumer' | 'amplifier';

/** Canonical 28-node Synergy Graph edge direction (`enables` / `payoffs` / `anti`). */
export type SynergyEdgeRole = 'enabler' | 'payoff' | 'anti';

export interface SynergyAttrDef {
  id: SynergyAttrId;
  label: string;
  /** Parent Armory filter group chip (`color`, `shape`, `number`, or 1:1 core group) */
  filterGroup: SynergyFilterGroupId;
  /** Compact Armory filter button label (e.g. `'Field'`, `'Speed'`, `'Color'`) */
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

/** Tight Armory filter group button definition (23 total; `color`, `shape`, `number` expand sub-chips). */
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

/** Live 28-node Synergy Graph state stored on `RunState.synergy`. */
export interface SynergyCounters {
  // 18 Core Mechanic Nodes
  destruction: number;
  board_wipe: number;
  field_size: number;
  board_power: number;
  sticky: number;
  marks: number;
  burn: number;
  links: number;
  holo: number;
  echoes: number;
  parries: number;
  streaks: number;
  hazards: number;
  coins: number;
  graces: number;
  hints: number;
  vitality: number;
  max_hearts: number;
  // 10 Granular Card Trait Nodes
  prism: number;
  color_orange: number;
  color_blue: number;
  color_pink: number;
  shape_circle: number;
  shape_triangle: number;
  shape_bolt: number;
  number_diff: number;
  number_same: number;
  shading: number;
}

/** Declarative base-level scaling hook attached to a weapon in `data/synergy.ts`. */
export interface SynergyHook {
  id: string;
  attr: SynergyAttrId;
  role: SynergyRole;
  /** Divide `synergy[attr]` by `step` (floor) before multiplying (default 1) */
  step?: number;
  /** Max counted steps (soft balance cap) */
  cap?: number;
  /** Flat base damage added to every Set per counted step at Lv1 (+ perLevel * (lv - 1)) */
  baseDamagePerStep?: { base: number; perLevel: number };
  /** Special live getter override (e.g., missing hearts, remaining clock, current hearts) */
  liveSource?: 'missingHearts' | 'currentHearts' | 'timeLeftChunks' | 'liveLinks';
  /** Optional standing modifier delta per counted step */
  modPerStep?: { key: keyof Modifiers; base: number; perLevel: number };
  /** Optional cross-edge rule active while the weapon is equipped */
  crossEdgeRule?: Rule;
  /** Crisp 1-line player-facing summary shown in WeaponExplainer */
  summary: (level: number) => string;
}

export interface WeaponSynergyProfile {
  weaponId: string;
  /** Canonical 28-node edges: nodes this base weapon produces, triggers, or sculpts toward */
  enables: readonly SynergyAttrId[];
  /** Canonical 28-node edges: nodes this base weapon scales off or rewards */
  payoffs: readonly SynergyAttrId[];
  /** Canonical 28-node edges: Brotato anti-stat / tradeoff edges (decrease, sacrifice, invert, banish) */
  anti: readonly SynergyAttrId[];
  /** Backwards-compat alias for `enables` */
  produces: readonly SynergyAttrId[];
  /** Backwards-compat alias for `payoffs` */
  consumes: readonly SynergyAttrId[];
  /** Optional backwards-compat alias */
  amplifies?: readonly SynergyAttrId[];
  /** Pruned to playstyle-defining hooks only (zero `+0.5/stack` passive filler) */
  hooks: readonly SynergyHook[];
}

// ---------------------------------------------------------------------------
// Per-Weapon Timed Evolutions (64 Armory weapons × 3 evolutions = 192 total)
// ---------------------------------------------------------------------------

/**
 * 26 deterministic micro-objective conditions evaluated purely on RunState + Set context.
 * Shared 100% verbatim across combat engine, 192 evolutions, UI, and tests.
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
  | { kind: 'purity_step'; minChain?: 2 | 3; target: number; consecutive?: boolean }
  | {
      kind: 'board_geometry';
      geometry: 'corners' | 'same_row' | 'same_col' | 'adjacent_cluster' | 'reuse_last_slot' | 'touch_last_set';
      target: number;
      consecutive?: boolean;
    }
  /** Match 1 all-same Set for each of the 3 values of `attr` (e.g. Orange + Blue + Pink Sets, or 1s + 2s + 3s) */
  | { kind: 'trait_cycle'; attr: 'color' | 'shape' | 'number' }

  // ── Math & Output Thresholds ──
  /** Pre-multiplier additive base damage (`PreMultBase`) >= threshold (e.g. "hit a base damage of 15") */
  | { kind: 'base_damage_hit'; threshold: number; target?: number }
  /** Final post-multiplier Set turn total damage >= threshold */
  | { kind: 'total_damage_hit'; threshold: number; target?: number }
  /** Set landed with combined multiplier >= threshold (e.g. 1.5×) */
  | { kind: 'multiplied_hit'; threshold: number; target?: number }
  /** Destroy >= threshold total cards (matched + collateral) in a single Set turn */
  | { kind: 'cards_destroyed_single_set'; threshold: number; target?: number }

  // ── Tempo & Discipline ──
  | { kind: 'quick_sets'; withinMs: number; target: number; consecutive?: boolean }
  | { kind: 'sets_in_window'; windowMs: number; target: number }
  | { kind: 'clean_streak'; target: number }
  | { kind: 'patient_sets'; minGapMs: number; target: number; consecutive?: boolean }
  | { kind: 'combo_reach'; minCombo: number; setsRequired?: number }
  /** Reach `target` Snowball stacks in the current wave (progress mirrors `gear.snowball`) */
  | { kind: 'snowball_reach'; target: number }

  // ── Special Cards, Tricks & Weapon Procs ──
  | {
      kind: 'special_cards_matched';
      cardTag:
        | 'power'
        | 'gold'
        | 'holo'
        | 'burning'
        | 'linked'
        | 'wild'
        | 'armored'
        | 'marked'
        | 'sticky'
        | 'boosted'
        | 'chained'
        | 'any_special';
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
        | 'links_at_least'
        | 'burned_in_cascade_at_least'
        | 'holo_on_board_at_least'
        | 'hints_held_at_least'
        | 'graces_held_at_least'
        | 'hearts_full'
        | 'hearts_at_most';
      threshold: number;
      /** Number of Sets made while this board state holds (default 3) */
      setsRequired?: number;
    }
  | { kind: 'parry_feat'; mode: 'any' | 'perfect' | 'staggered_set' | 'full_hearts' | 'parry_or_rainbow'; target: number }
  | { kind: 'hazard_feat'; hazardKind: 'any' | 'bomb' | 'snare' | 'dud' | 'face_down' | 'thorn' | 'fuse' | 'curse'; target: number }
  | {
      kind: 'resource_action';
      action:
        | 'hint_used'
        | 'hint_used_or_gained'
        | 'hinted_set'
        | 'unhinted_set'
        | 'non_marked_set'
        | 'grace_save'
        | 'grace_gained'
        | 'healed'
        | 'overhealed'
        | 'hurt'
        | 'heart_lost_or_spent'
        | 'mistake_forgiven'
        | 'ally_evolution_started'
        | 'any_evolution_started'
        | 'link_created'
        | 'link_destroyed'
        | 'link_created_or_destroyed'
        | 'sticky_broken'
        | 'pinata_broken'
        | 'surge_set'
        | 'double_triggered';
      target: number;
    }
  /** Understudy-exclusive: mirror left neighbor condition, ignite with left, or count left neighbor procs */
  | { kind: 'understudy_mirror'; mode: 'copy_condition' | 'ignite_with_left' | 'left_weapon_proc'; target?: number };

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
  /** Deterministic micro-objective that ignites this weapon's evolution */
  condition: EvolutionCondition;
  /** Full plain-English trigger condition shown in WeaponExplainer */
  conditionText: string;
  /** Ultra-short HUD badge trigger (<= 22 chars, e.g. "3 Orange in a row") */
  conditionShort?: string;
  /** Base active duration in ms (18_000–24_000 for timed evos; nominal window for `oneShot: true` evos) */
  durationMs: number;
  /** Post-expiry recharge cooldown in ms (default 3_000) */
  cooldownMs?: number;
  /** True for high-focus 1-shot finishers that end immediately via `endEvolution` upon firing their payoff */
  oneShot?: boolean;
  /** True for rare straightforward stat workhorse evolutions (strictly <= 10 across all 192) */
  isWorkhorse?: boolean;
  /** Structured 28-node Synergy Graph edges owned by this evolution */
  enables?: readonly SynergyAttrId[];
  payoffs?: readonly SynergyAttrId[];
  anti?: readonly SynergyAttrId[];
  /** Union of Synergy attributes touched by this evolution (enables ∪ payoffs ∪ anti) */
  synergyTags: readonly SynergyAttrId[];
  /** Live rules & modifiers active ONLY while `phase === 'active'` */
  source: RuleSource;
  /** Optional one-shot opening effects fired on ignition (replayed by Encore Mask) */
  openingEffects?: readonly Effect[];
  /** Optional one-shot finale effects fired on expiry */
  finaleEffects?: readonly Effect[];
}

export type WeaponEvolutionPhase = 'charging' | 'active' | 'cooldown';

/** Live per-weapon timed evolution tracker stored in `RunState.weaponEvolutions`. */
export interface WeaponEvolutionRuntime {
  weaponId: string;
  evoId: string;
  phase: WeaponEvolutionPhase;
  /** Current progress toward `target` while in `'charging'` phase */
  progress: number;
  /** Goal count/threshold required to ignite */
  target: number;
  /** True when `phase === 'charging'` and within 1 step (or >= 75%) of ignition */
  almostReady: boolean;
  /** Remaining active ms while `phase === 'active'` (0 otherwise) */
  activeRemainingMs: number;
  /** Total active duration ms for HUD progress ring (includes Encore Mask + Evolution Lab) */
  durationMs: number;
  /** Remaining cooldown ms while `phase === 'cooldown'` (default 3_000ms) */
  cooldownRemainingMs: number;
  /** How many times this weapon has evolved in this fight (re-triggerable, zero global cap) */
  triggersCount: number;
  /** Internal sliding timestamps for `sets_in_window` conditions */
  windowTimes?: number[];
  /** Internal seen trait values for `trait_cycle` conditions */
  seenCycleValues?: (string | number)[];
  /** Baseline synergy counter snapshot when entering `'charging'` (for `synergy_delta`) */
  synergyBaseline?: number;
  /** Secondary Set counter for `sets_or_proc` conditions */
  altSetsProgress?: number;
  /** Pending head-start ticks (e.g. Encore Mask) applied once cooldown finishes */
  pendingHeadStart?: number;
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
  xpGained: number;
  levelUps: number;
  shopBuys: number;
  doubledTriggers: number;
  simplifies: number;
  freezes: number;
  evolutionsTriggered: number;
  maxSimultaneousEvos: number;
  distinctWeaponsEvolved: number;
  /** Per-weapon evolution trigger counts this fight (`weaponId -> count`) */
  weaponEvos: Record<string, number>;
  /** Per-trick payout counts this fight (`trickKind -> count`) */
  trickPayouts: Partial<Record<TrickKind, number>>;
  /** Per-weapon own rule/proc trigger counts this fight (`weaponId -> count`) */
  ownTriggers: Record<string, number>;
}

// ---------------------------------------------------------------------------
// Mechanics (the "tutorial is the game" backbone)
// ---------------------------------------------------------------------------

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
  | 'xp'          // in-level level-ups: pick a weapon
  | 'evolutions'  // per-weapon timed evolutions triggered by micro-objectives
  | 'shop';       // shop between waves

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
  | { type: 'icons'; items: Array<{ icon: IconName; label: string; color?: string }> };

export interface DemoCard {
  shape: Card['shape'];
  color: Card['color'];
  number: Card['number'];
  shading: Card['shading'];
  background?: Card['background'];
  modifiers?: Partial<Pick<Card, 'isDud' | 'isFaceDown' | 'health' | 'hasCountdown' | 'countdownTimer' | 'hasBomb' | 'bombTimer' | 'onFire' | 'bonusMoney' | 'bonusPoints' | 'holo' | 'marked'>>;
}

// ---------------------------------------------------------------------------
// Levels
// ---------------------------------------------------------------------------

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
    /** [UI-05] Atmospheric sky-to-horizon & ridge gradient tones */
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
  /** Optional star cap (e.g. 1 for Friendly Tailwind) */
  starCap?: number;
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
}

/** A follow-up damage source triggered by the Set during the same turn (e.g. Rally Horn +11, Free Set +18). */
export interface SetFollowUpItem {
  label: string;
  amount: number;
  sourceRef?: string;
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

/** Foe on the map: either a registered enemy (with real effects) or a cosmetic sparring foe. */
export interface FoeDef {
  /** Name of a registered enemy in enemyFactory (gives real mechanics) */
  enemy?: string;
  /** Optional Hydra boss head phase (1, 2, or 3) used by 5-5 while preserving canonical enemy: 'The Hydra' */
  hydraPhase?: 1 | 2 | 3;
  /** Cosmetic foe (no special effects) */
  name?: string;
  icon?: IconName;
  hp: number;
  taunt?: string;
  /** Optional explicit telegraphed attack & Set-Parry counter (auto-resolved if omitted) */
  parry?: ParrySpec | null;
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
  | { kind: 'levelUps'; n: number }
  | { kind: 'shopBuys'; n: number }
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
  /** Sets where every active trait is all-different across the three cards */
  | { kind: 'allDiffSets'; n: number };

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
  | { kind: 'weapon'; id: string; star: number; firstWeapon: boolean; level?: number }
  | { kind: 'evolution'; id: string; weaponId?: string; star: number; firstEvolution: boolean }
  /** World 1 Boss (4th slot) or World 2 Boss (5th slot) weapon belt expansion */
  | { kind: 'weapon_slot'; slotNumber: 4 | 5; levelId: string; star: number }
  | { kind: 'feature'; feature: UnlockableFeature; star: number }
  /** A secret side path opened on the map (`star` = the stars on its parent that opened it) */
  | { kind: 'path'; levelId: string; star: number }
  /** Starfall Summit roguelike mode unlocked upon clearing SUMMIT_UNLOCK_LEVEL_ID */
  | { kind: 'summit'; star: number };

/** Canonical alias for `UnlockReveal` (backwards-compatible with progress.ts callers). */
export type Unlock = UnlockReveal;

/** How stars are earned. Default 'combat': survive / knock out / knock out + challenge. */
export type StarRule =
  | { kind: 'combat' }
  /** Finish the level; stars depend on mistakes (the very first level). */
  | { kind: 'accuracy'; threeStarMax: number; twoStarMax: number };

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
   * Shading Surge (Worlds 3-5): the board plays on `attributes` with every card
   * solid, then for a short window shading turns on and every Set hits harder
   * (engine/surge.ts, numbers in data/rules.ts SURGE_RULES).
   */
  shadingSurge?: boolean;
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
  challenge: ChallengeDef;
  starRule?: StarRule;
  /** Coin multiplier — harder levels pay more */
  coinMultiplier: number;
  /** 1-5 skulls shown on the preview */
  difficulty: 1 | 2 | 3 | 4 | 5;
  rewards: { star1: RewardDef; star2: RewardDef; star3: RewardDef };
  isBoss?: boolean;
  /** Elite encounter flag (used by Spire Elites without creating a fake Adventure `branchOf` id) */
  isElite?: boolean;
  /**
   * Secret side path: hangs off this level on the map, stays hidden until
   * `opensAt` stars are earned there, and never blocks the main path.
   */
  branchOf?: string;
  /** Stars on `branchOf` that reveal this path (default ★★, BRANCH_STAR_REQUIREMENT) */
  opensAt?: 1 | 2 | 3;
  /** Fighters that are especially good here (shown on preview) */
  recommended?: CharacterName[];
}

// ---------------------------------------------------------------------------
// Fighters (characters) and permanent upgrades
// ---------------------------------------------------------------------------

export interface FighterDef {
  name: CharacterName;
  icon: IconName;
  /** Mechanic this fighter introduces when unlocked */
  signature: string; // mechanic id
  /** One line on the playstyle */
  blurb: string;
  /** The fighter's two passives, in branch order (branch 0 grows from the first) */
  passives: [PassiveId, PassiveId];
}

export type PassiveId =
  | 'nine_lives' | 'scrappy'
  | 'combo' | 'hot_streak'
  | 'grudge' | 'thick_hide'
  | 'patience' | 'deep_freeze'
  | 'zoomies' | 'fetch'
  | 'big_scoop' | 'keen_eye';

export interface PassiveDef {
  id: PassiveId;
  name: string;
  icon: IconName;
  /** Player-facing text, written from `tuning` */
  text: string;
  /** Numbers the engine reads; skill nodes adjust them through Modifiers.passiveTuning */
  tuning: Record<string, number>;
}

/** A cell on a fighter's skill-tree map: col 0-6, row 0 at the top. */
export interface TreePos {
  col: number;
  row: number;
}

/**
 * One node of a fighter's skill tree. Trees are webs (Clair Obscur style): a
 * node can be bought once any node it links to is owned, or straight away if
 * it hangs off one of the fighter's passives (`roots`).
 */
export interface SkillNode extends RuleSource {
  id: string;
  fighter: CharacterName;
  name: string;
  text: string;
  /** Stars */
  cost: number;
  icon: IconName;
  pos: TreePos;
  /** Ids of the nodes this one links to (always symmetric) */
  links: string[];
  /** Passives this node hangs off directly */
  roots: PassiveId[];
  /** Sealed until the player has earned this many stars in total */
  requires?: { starsEarned: number };
  /** Mutually exclusive capstone partner node id (only one of the pair may be active at once) */
  exclusiveWith?: string;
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

// ---------------------------------------------------------------------------
// Cross-run Bounties (200 total: 192 weapon-linked + 8 general) & Save data
// ---------------------------------------------------------------------------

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
  | 'xpGained' | 'levelUps' | 'shopBuys' | 'doubledTriggers' | 'simplifies' | 'freezes'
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
  stars: Record<string, number>;     // levelId -> best stars (0-3)
  plays: Record<string, number>;     // levelId -> attempts
  /** @deprecated v1 field; refunded and cleared on load */
  fighterLevels: Record<string, number>;
  /** Owned skill-tree node ids per fighter */
  skillNodes: Record<string, string[]>;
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
  /** Lowest foe HP fraction (0..1) reached on each level — powers pre-1-8 "Closest Yet!" progress bar ([OB-13]) */
  bestFoeHpPct?: Record<string, number>;
  /** True once the 5-5 Starfall Summit ending ceremony & crew reunion has played ([OB-20]) */
  endingSeen?: boolean;
}

// ---------------------------------------------------------------------------
// Run (one attempt at a level)
// ---------------------------------------------------------------------------

export type RunStatus = 'playing' | 'pick' | 'intermission' | 'won' | 'lost';

/**
 * Things that happen in a fight, for floaters, sounds and coach marks.
 * `amount` is the number to show (damage, hearts, coins...), `text` a short label.
 */
export type RunEventType =
  /** Damage to the foe. A Set's own hit has no text; other sources name themselves in `text`. */
  | 'hit' | 'rainbow' | 'heal' | 'hurt' | 'grace' | 'coins' | 'levelup'
  | 'foe_defeated' | 'wave' | 'regen' | 'dud' | 'face_down' | 'countdown'
  | 'bomb' | 'triple' | 'shuffle' | 'attr_shift' | 'card_removed' | 'time_stolen'
  | 'inactivity' | 'fire' | 'hint' | 'mistake' | 'time_up' | 'moves_out'
  /** Seconds added to the clock */
  | 'time_gain'
  // fighter passives
  | 'nine_lives' | 'combo' | 'hot_streak' | 'hot_streak_hit' | 'grudge' | 'grudge_release'
  | 'thick_hide' | 'patience' | 'freeze' | 'redeal' | 'scoop' | 'keen_eye' | 'fetch'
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
  /** Per-weapon evolution condition tick, almost-ready anticipation, external charge, ignition, expiry */
  | 'evo_progress' | 'evo_almost' | 'evo_charge'
  | 'evolution_start' | 'evolution_end'
  | 'trap_placed' | 'trap_defused' | 'trap_sprung'
  | 'overkill'
  /** An echo matched another Set for you; its damage is part of the Set's own hit (text = cards) */
  | 'echo'
  /** Cards went down with their linked partners; their damage is part of the Set's own hit (text = cards) */
  | 'link_burst'
  /** The board grew (amount = cards added) */
  | 'grow'
  /** Shading Surge: warning (amount = seconds until it starts), start, end, and a Set scored during it (amount = damage) */
  | 'surge_warn' | 'surge_start' | 'surge_end' | 'surge_hit'
  /** Practice only: out of hearts, so they refill (amount = hearts back) */
  | 'breather'
  /** A weapon grew stronger for the rest of the fight (text = what it gained, amount = its stacks) */
  | 'power_up'
  /** Set-Parry: foe entering golden Perfect Parry window, Counter Parry, Perfect Parry (Stagger), or unparried strike */
  | 'parry_warn' | 'parry' | 'perfect_parry' | 'foe_strike' | 'parry_skipped'
  /** 28-Node combat primitives: Board Wipes, Compact Shrink, Permanent Slot Power, Sticky, Shading, 1-Shot Early End */
  | 'board_wipe' | 'wipe_cancelled' | 'shrink' | 'slot_empower' | 'slot_drain'
  | 'sticky_applied' | 'sticky_stripped' | 'links_snapped' | 'holo_drained'
  | 'coins_spent' | 'shading_on' | 'shading_quenched' | 'evo_ended_early';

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
}

/** One thing that happened during an entry (a RunEvent plus the rule source that caused it). */
export interface FightLogLine {
  type: RunEventType;
  amount?: number;
  text?: string;
  /** Skill node, weapon or evolution whose rule caused it (by name) */
  source?: string;
  /** The same source as something to look up: "weapon:<id>", "node:<id>" or "evo:<id>" */
  sourceRef?: string;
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
  /** Permanent Board-Slot Power accumulated on the matched board positions (persists across refills) */
  slotBonus?: number;
  /** Plain-English note describing why the cards carried extra damage */
  cardBonusNote?: string;
  /** Pre-multiplier total additive base damage (checked by `base_damage_hit` evolution conditions) */
  baseDamageBeforeMult?: number;
  /** Total Synergy Graph hook damage contributed on this Set */
  synergyBonus?: number;
  /** Shading Surge multiplier applied to matched cards when active (×1.8) */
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
  xp: number;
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

/** Live state of the fighter's two passives (fields of passives the fighter lacks stay at rest). */
export interface PassiveState {
  /** Nine Lives: knockouts it can still absorb this fight */
  nineLivesLeft: number;
  /** Hot Streak: the next Set is multiplied */
  hotStreak: boolean;
  /** Grudge: stored grudges */
  grudge: number;
  /** Thick Hide: free mistakes left this wave */
  thickHideLeft: number;
  /** Zoomies: Sets until the next re-deal */
  zoomiesIn: number;
  /** Big Scoop: Sets until the next free Set */
  scoopIn: number;
  /** Keen Eye: the card glowing right now (part of a Set) */
  keenEyeCardId: string | null;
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

/** Permanent fight-long weapon/rule scaling accrued via `addFightScaling` (e.g. Rally +8, Rally ×2, Echo +20%). */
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
  tomeDamageBonus?: number;
  cascadeEchoDamageBonus?: number;
  /** Tracks once-per-fight scaling guards keyed by rule/evo ID */
  onceGuards?: Record<string, boolean>;
}

/** Shading Surge clock: calm (shading off, every card solid) and surge (shading on, ×1.8 +12 base) alternate. */
export interface SurgeState {
  active: boolean;
  /** Time left in the current phase (fight-clock ms) */
  msLeft: number;
  /** Surges started so far */
  count: number;
  /** Sets made during surges */
  sets: number;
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
  /** Mirror Shard: board slots of the player's previous Set */
  lastSetSlots: number[];
  /** Snowball: stacks this wave */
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
  /** Greedy Chest: bonus queued by feedChest when no chest card was live on the board */
  pendingChestBonus?: number;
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
   * strictly distinct from temporary Card Power (`card.charge`).
   */
  slotBonus?: number[];
  /** Active one-shot or scoped trait refill override queued by `setRefillBias` */
  refillBias?: {
    bias: RefillBiasSpec;
    scope: 'next_refill' | 'matched_slots' | 'echo_slots' | 'burned_slots' | 'linked_slots' | 'reused_slots' | 'evolution';
    slots?: number[];
  } | null;
  /** Fight-clock timestamp (`elapsedMs`) until which self-triggered Shading stays ON (works on any 3+ trait fight) */
  shadingOverrideUntilMs?: number;
  /** Permanent fight-long scaling accrued by weapons/evolutions (`addFightScaling`) */
  fightScaling?: FightScalingState;
  /** Count of Board Wipes executed this fight */
  boardWipes?: number;
  /** Count of Board Wipes cancelled/intercepted by anti-wipe anchors this fight */
  wipesCancelled?: number;
  /** Queued anti-wipe shields armed via `cancelNextWipe` */
  pendingWipeCancels?: number;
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
  /** Lowest board size reached this fight (for compact-board telemetry, floor = 6) */
  minBoardSizeReached?: number;
  /** Cumulative battle coins earned & spent mid-fight */
  coinsEarnedThisFight?: number;
  coinsSpentThisFight?: number;
  stats: PlayerStats;           // baked totals (base + gear + upgrades), chances scaled by modifiers
  /** Weapon chance stats before `weaponChanceScale` modifiers */
  baseChances: Record<string, number>;
  weapons: Weapon[];            // charms + picks + buys (for laser rolls, rules & inventory)
  hearts: number | null;        // null = infinite (very first level)
  maxHearts: number | null;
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
  /** Live 15-node Synergy Graph counters */
  synergy: SynergyCounters;
  /** Peak values reached on each Synergy Graph node this fight */
  synergyPeak: SynergyCounters;
  /** Permanent fight-long base damage bonus added by Scholar's Tome, Time Drop, etc. */
  fightBaseDamageBonus: number;
  /** Lab-only override: omit each active Evolution's bespoke rules/modifiers while keeping the universal chassis */
  blankEvolutionRules?: boolean;
  /** Opt-in lab telemetry: total firings per rule key (undefined in normal gameplay for zero overhead) */
  ruleFirings?: Record<string, number>;
  /** Opt-in lab telemetry: firings where every effect resolved to a no-op / 0-damage result */
  ruleZeroOps?: Record<string, number>;
  /** What weapon growth remembers between Sets */
  growthMemo: { lastSetColor: string | null; lastHintAtMs: number; plantSet: boolean };
  elapsedMs: number;
  lastMatchAtMs: number;
  /** Cards scored or missed that the UI will REPLACE shortly; nothing else touches them meanwhile */
  replacing: string[];
  /** Piñata cards whose break bounty was already folded into the Set's flat damage before multipliers (skip re-dealing on REPLACE) */
  paidPinataIds?: string[];
  /** Non-foe Set multiplier stamped onto cards ignited during a Set (cardId -> mult) */
  burnMults?: Record<string, number>;
  /** True once USE_HINT fired since the last valid Set (closes Safe Bet / off-board hint-spam exploit) */
  hintUsedThisSet?: boolean;
  /** Combo steps granted by rules/evolutions (E.combo), giving +1 Set dmg per step for non-Sly-Fox fighters */
  bonusCombo?: number;
  coins: number;
  xp: number;
  xpLevel: number;
  pickOptions: Weapon[];
  pendingPicks: number;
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
  shopOptions: Weapon[];
  rerolls: number;
  /** Weapon ids that can appear in level-up picks and shops */
  armory: string[];
  /** Level and tuning of each Armory weapon during this run */
  weaponBuilds: WeaponBuilds;

  // Fighter passives, skill nodes & rules
  /** Empty on bare levels */
  passives: PassiveId[];
  passive: PassiveState;
  /** Owned skill-node ids that are live this fight */
  skillNodes: string[];
  ruleState: Record<string, RuleRuntime>;
  /** Weapon triggers still to be doubled */
  doubleNext: number;
  /** The next Set's damage is multiplied by this (1 = normal) */
  nextSetMultiplier: number;
  /** Clock, foe, fuses and evolutions stand still */
  frozenMs: number;
  simplified: SimplifyState | null;
  /** Shading Surge state (null on levels without it) */
  surge: SurgeState | null;
  /** Sets chained inside the combo window (every fighter; Sly Fox turns it into damage) */
  combo: number;
  maxCombo: number;
  setsThisWave: number;
  freeMistakesLeft: number;

  overkillDamage: number;
  /** Damped entropy pity-bag accumulator for low-proc (<= 35%) weapon channels ([GP-19]) */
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
  trapsSprung: number;
  explosionsTriggered: number;
  bonusCardsMatched: number;
  levelUpsTaken: number;
  shopBuys: number;
  /** Full single-fight metrics snapshot read by the 200-Bounty evaluator & analytics */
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
  /** Free 1-hit Wave-1 Pounce Shield charges (Orange Tabby Nine Lives baseline buff) */
  waveShieldLeft?: number;
  /** Optional relief / wager options active for this run */
  relief?: RunReliefOptions;
  /** Convenience flags mirrored from `relief` for telemetry & results */
  tailwindActive?: boolean;
  cauldronWager?: 0 | 1 | 2;
  /** Dev/sandbox-only manual clock freeze toggled from FightDebugDrawer ([TP-11]) */
  devClockFrozen?: boolean;
  /** True when running inside a 2P Co-Op fight (enables Golden Cage & co-op reducer actions; undefined in solo) */
  isCoop?: boolean;
  /** True when trapped in the Golden Cage at 0 hearts in Co-Op mode (board locked until ally rescue) */
  caged?: boolean;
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
      allyName?: string;
      isRainbow?: boolean;
      isBig?: boolean;
    }
  | {
      id: string;
      kind: 'cross_parry';
      perfect: boolean;
      staggerMs?: number;
      allyName?: string;
    }
  | {
      id: string;
      kind: 'gift_received';
      gift: CoopCombatGiftKind;
      fromName?: string;
    }
  | {
      id: string;
      kind: 'ally_rescued';
      rescuedName?: string;
      /** True when the local player was the one rescued from the Golden Cage */
      isLocal?: boolean;
    }
  | {
      id: string;
      kind: 'ally_emote';
      emote: string;
      fromName?: string;
    };

/** Authoritative live co-op combat state handed into AdventureRun. */
export interface CoopCombatState {
  allyFighter: CharacterName;
  allyName: string;
  allyHearts: number;
  allyMaxHearts: number;
  allyCaged: boolean;
  allyRescueProgress?: number;
  allyRescueNeeded?: number;
  allyConnected: boolean;
  allyCombo: number;
  /** Optional equipped cosmetic IDs synced for the remote co-op ally */
  allyWardrobe?: Partial<Record<'hat' | 'eyewear' | 'neck' | 'outfit' | 'cape' | 'prop', string>> | null;
  /** Optional quick-gift charge meter (if omitted, AdventureRun tracks local Sets toward gift charge) */
  giftCharge?: number;
  giftChargeMax?: number;

  localCaged: boolean;
  rescueProgress: number;
  rescueNeeded: number;

  sharedBossHp: number;
  sharedBossMaxHp: number;
  sharedParryPhase?: 'calm' | 'windup' | 'staggered';
  sharedParryMsLeft?: number;
  sharedParryDurationMs?: number;
  sharedTimeLeft?: number;
  sharedSynergy?: Partial<SynergyCounters>;
  sharedOutcome?: 'playing' | 'won' | 'lost';
  sharedDefeatReason?: 'both_caged' | 'time_up' | 'retreat';

  inboundEvents: readonly CoopInboundEvent[];
}

/** Outbound callbacks emitted by AdventureRun to the co-op session layer. */
export interface CoopCombatCallbacks {
  onDealDamage: (payload: {
    amount: number;
    combo: number;
    isRainbow?: boolean;
    isSet?: boolean;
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
  onSendGift: (gift: CoopCombatGiftKind) => void;
  onSendEmote?: (emote: string) => void;
  onCoopFightOutcome?: (outcome: 'won' | 'lost', run: RunState) => void;
}

/** Decoupled Co-Op session prop accepted by AdventureRun (zero WebSocket dependency). */
export interface CoopCombatSession {
  state: CoopCombatState;
  callbacks: CoopCombatCallbacks;
}
