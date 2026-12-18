/**
 * The mutable working copy of a run inside one reducer step, and the
 * primitives everything else builds on: cards, damage, hearts, coins, area
 * destruction, Synergy Graph updates, marked/Holo cards, and trap placement.
 *
 * Primitives never run rules themselves. They queue fight events, and
 * rules/engine.ts resolves the queue (`drain`), so any source can chain into
 * any other without the primitives knowing about rules.
 */
import type { AttributeName, BoardConnection, BridgeTriggerType, Card, Color, PlayerStats, Shape, Weapon } from '@/types';
import { ATTRIBUTE_VALUES } from '@/utils/gameUtils';
import { getLinkedDestructionPositions, arePositionsConnected, selectBranchingConnection } from '@/utils/connectionUtils';
import { getAdjacentIndices, orderFireWaveIndices } from '@/utils/weaponEffects';
import { applyWeaponCounter, WEAPON_COUNTERS } from '@/utils/enemyEffects';
import type {
  EventPlace,
  FightLogLine,
  FightLogSetMath,
  FightMultBucket,
  HeartLossSource,
  ParryRequirement,
  ParrySpec,
  PassiveId,
  RunEvent,
  RunEventType,
  RunState,
  ScalingTier,
  SynergyAttrId,
} from '../types';
import type {
  Area,
  EchoPriorityMode,
  Effect,
  Modifiers,
  RefillBiasSpec,
  SlotPowerTarget,
  TrickKind,
  WeaponTriggerKind,
} from '../rules/types';
import { BASE_RULES, DECK_RULES, rollCoinCardValue, TRICK_RULES } from '../data/rules';
import { PASSIVE_TUNING } from '../data/passives';
import { understudyRightCopies } from '../data/armory';
import { UNDERSTUDY_ID } from '../data/adventureWeapons';
import { createMutableRng, type MutableRng, type Rng } from './rng';
import {
  allSets,
  canMatchLockedCurse,
  countDifferentAttributes,
  hasAnySet,
  isAllUniqueMatch,
  isCardSelectable,
  isSelectable,
} from './sets';
import { buildDeck, deckCopies, kindOf, mergeRefillBias, MIN_BOARD, sculptRefillCards, variedDeal } from './dealer';
import {
  activeLocksOf,
  defaultLockedValue,
  isParryCounterPossible,
  matchDimensionMultiplier,
  type ParryAvailabilityContext,
} from './dimensions';
import { ensureTutorialPatternOnBoard, tutorialHpFloor } from './openingTutorial';
import { growthModifiers } from '../data/weaponGrowth';
import {
  activeBlastShields,
  activeWipeInterceptors,
  effectiveWeaponIdAt,
  liveRulesBundle,
  modifiersOf,
  type KeyedRule,
  type LiveRulesBundle,
} from './sources';
import {
  cardExplicitMarks,
  cardMarkCount,
  cardSpecialMarkBonus,
  isCardCrackedSticky,
  isCardMarked,
  isCardSticky,
  isCardStickyOrCracked,
  MAX_CARD_MARKS,
  type BountyState,
} from './cardPredicates';

export * from './cardPredicates';
export { MIN_BOARD };
export const MAX_BOARD = 21;
/** Maximum persistent Overshield stacks (`d.shields`) and wave-expiring Overshield stacks (`d.waveShields`). */
export const MAX_SHIELDS = 5;
/** Hard cap on Board Wipes inside a single reducer action (loop safety). */
export const MAX_WIPES_PER_ACTION = 2;
/** Hard cap on Echo Sets inside a single reducer action (FX_BUDGET & loop safety). */
export const MAX_ECHOES_PER_ACTION = 5;
/** Hard cap on cards burned across synchronous Fire cascade waves inside one reducer action. */
export const MAX_BURNS_PER_ACTION = 24;
/** Most the fight clock can be slowed (weapon growth / Chrono Shard) */
export const CLOCK_SLOW_CAP_PCT = 50;
export const GRID_COLS = 3;
export const MAX_TRAPS_PER_KIND = 2;
export const FOG_MS = TRICK_RULES.fogMs;
export const SNARE_DEFUSE_DAMAGE = 8;
/** Rule and evolution time gains can lift the clock this far above its start */
export const TIME_HEADROOM = 15;

// ─── Fight events ───────────────────────────────────────────────────────────

export type FightEventKind =
  | 'set' | 'manualSet' | 'echoSet'
  | 'rainbow' | 'mistake' | 'healed' | 'overheal' | 'healBlocked' | 'hurt'
  | 'shieldBlocked' | 'shieldGained' | 'nineLives'
  | 'weapon'
  | 'fightStart' | 'waveStart'
  | 'evolutionStart' | 'evolutionAscend' | 'evolutionEnd'
  | 'trapDefused'
  | 'bonusCardMatched' | 'markedMatched'
  | 'parry' | 'parrySkipped'
  | 'stickyBroken' | 'stickyBurned'
  | 'hintUsed' | 'hintGained'
  | 'cardBurned' | 'linkCreated' | 'linkDestroyed' | 'trick'
  | 'boardWipe' | 'fieldGrew'
  | 'coinsEarnedMilestone'
  | 'rally' | 'clarity' | 'glassReforged' | 'fogFlipped' | 'albumComplete' | 'laserHitHolo'
  | 'offRopeSet' | 'singleChainedMatched' | 'chestUnopenedSet' | 'comboStep'
  | 'cairnChiseled' | 'cairnShattered'
  | 'emberDevoured'
  | 'ladderClimb'
  | 'contrabandSet'
  | 'blindShellMatched'
  | 'stormChanged'
  | 'viperStrike'
  | 'onBeat';

export interface FightEvent {
  on: FightEventKind;
  kind?: WeaponTriggerKind;
  trick?: TrickKind;
  perfect?: boolean;
  weaponId?: string;
  prevCoins?: number;
  nextCoins?: number;
  noRiftRetrigger?: boolean;
  bountyOnly?: boolean;
  whiteHot?: boolean;
  rung?: number;
  focal?: boolean;
  veiledCount?: number;
  stormPhase?: 'start' | 'escalate' | 'satisfied' | 'end';
  viperStep?: 1 | 2 | 3 | 4;
  harmony?: number;
}

/** Non-Set evolution tracker notifications dispatched from primitives/rules without circular imports. */
export type EvoHookEvent =
  | { on: 'weapon'; kind: WeaponTriggerKind }
  | { on: 'own'; weaponId: string }
  | { on: 'trick'; kind: TrickKind }
  | { on: 'synergy'; attr: SynergyAttrId }
  | { on: 'hazard'; hazardKind: 'bomb' | 'snare' | 'dud' | 'face_down' | 'thorn' | 'fuse' | 'curse' }
  | {
      on: 'resource';
      action:
        | 'hint_used_or_gained'
        | 'healed'
        | 'hurt'
        | 'heart_lost_or_spent'
        | 'shield_gained'
        | 'shield_blocked'
        | 'any_evolution_started'
        | 'link_created'
        | 'link_destroyed'
        | 'link_created_or_destroyed'
        | 'sticky_broken'
        | 'pinata_broken'
        | 'double_triggered';
      sourceWeaponId?: string;
    }
  | { on: 'mistake' };

/** The Set being scored, for set triggers and set conditions. */
export interface SetContext {
  diffCount: number;
  rainbow: boolean;
  /** True when every active (non-simplified) trait is all-different (All Unique Match) */
  allUnique?: boolean;
  /** True when all three cards have different shapes (Geo Match) */
  geoMatch?: boolean;
  /** True when `'number'` is active and all three cards have different numbers (Ascending Match) */
  ascendingMatch?: boolean;
  /** Fight-clock time since the previous Set (or the fight start) */
  sinceLastMs: number;
  /** Real elapsed time since the previous Set (advances even while Deep Freeze is active) */
  sinceLastRealMs: number;
  firstOfWave: boolean;
  /** This Set's number in the fight (1 = first, including Echoes) */
  matchNo: number;
  /** Manual-only Set counter (1 = first manual Set; Echoes leave this unchanged) */
  manualMatchNo: number;
  /** Non-foe multiplier of this specific Set (isolated per manual vs Echo Set) */
  nonFoeMult: number;
  /** Damage fold accumulator belonging directly to this Set (manual OR Echo) */
  fold?: SetDamageFold | null;
  /** Whether the Set used a pointed-out card (hint, auto-hint or Keen Eye) */
  hinted?: boolean;
  /** Number of Holo cards matched in this Set */
  holoInSet?: number;
  /** True when this Set was scored by an Echo / autoSet */
  isEcho?: boolean;
  /** True when Rift should not retrigger on time gain from this Set */
  noRiftRetrigger?: boolean;
  /** Whether the Set landed a Counter / Perfect Counter */
  parryKind?: 'parry' | 'perfect' | null;
  /** Matched cards snapshot for `traitMatch` / `cardInSet` conditions */
  matchedCards?: readonly Card[];
  /** Board slots of the matched cards */
  slots?: readonly number[];
  /** Previous Set's board slots (for `reused_slots` empowerSlots) */
  prevSetSlots?: readonly number[];
  sameColor?: boolean;
  setColor?: Color | null;
  sameShape?: boolean;
  setShape?: Shape | null;
  allDiffShape?: boolean;
  numberMode?: 'same' | 'diff' | 'none';
  numberValue?: 1 | 2 | 3 | null;
  shadingActive?: boolean;
  allDiffShading?: boolean;
  inSingleRow?: boolean;
  allInTarRow?: boolean;
  pinatasInSet?: number;
  markedSlot?: number;
  linkedSlotSet?: ReadonlySet<number>;
  onRallyTrigger?: boolean;
  lockedCurseMatched?: boolean;
  wantedInSet?: boolean;
  /** Snapshot of Bounty Poster active when this Set was matched (before rotation) */
  bounty?: BountyState | null;
  tarRowIndices?: readonly number[];
  fogWithin4s?: boolean;
  /** Cairn Turtle: number of Cairns matched in this Set */
  cairnsInSet?: number;
  /** Cairn Turtle: true when this Set shattered 1+ Cairn(s) */
  cairnShatteredInSet?: boolean;
  /** Cairn Turtle: highest Cairn tier present in this Set */
  cairnMaxTierInSet?: number;
  /** Cinder Drake: count of live Embers (and White-Hot subset) devoured in this Set */
  embersInSet?: number;
  whiteHotEmbersInSet?: number;
  /** Prism Frog: Chromatic Ladder rung achieved & whether this Set was a repeat */
  ladderRung?: number;
  ladderRepeat?: boolean;
  /** Bandit Raccoon: true when this Set was forged from a 1-trait near-miss */
  contraband?: boolean;
  /** Monkey: focal 3rd-tapped card(s) & 3rd slot */
  focalCards?: readonly Card[];
  focalSlot?: number;
  /** Crafty Platypus: number of face-down Veiled shells matched in this Set */
  veiledInSet?: number;
  /** Snap Viper: Coil multiplier spent & Fang Chain strike step on this Set */
  viperCoilUsed?: number;
  viperStep?: 1 | 2 | 3 | 4;
  /** March Hare: Harmony stack count after evaluating this Set */
  harmonyAfter?: number;
}

export interface AutoSetOptions {
  /** Attribution key for fight log & BattleDamageStory (e.g. 'passive:big_scoop', 'weapon:echo-stone', rule key). */
  source?: string;
  priority?: EchoPriorityMode;
  noRiftRetrigger?: boolean;
  bypassBank?: boolean;
}

export interface FightHooks {
  /** Score a Set on the board for the player (with optional smart priority) and replace its cards. Returns true if an Echo Set executed. */
  autoSet(d: Draft, sourceOrOpts?: string | AutoSetOptions): boolean | void;
  /** Synchronously burn all pending `onFire` cards on the board (returning how many burned). */
  burnPending(d: Draft): number;
  /** Run an Effect without introducing a fight.ts -> rules/engine.ts circular import. */
  applyEffect?(d: Draft, eff: Effect, label?: string, ownerWeaponId?: string): boolean;
  /** End an active evolution early (1-shot finisher). */
  endEvolution?(d: Draft, weaponId?: string): boolean;
  /** Extend active evolutions (or advance Overcharge on permanent evos). */
  extendEvolutions?(
    d: Draft,
    ms: number,
    scope?: 'all' | 'self' | 'other',
    ownerWeaponId?: string,
    opts?: { advancePermanent?: boolean }
  ): boolean;
  /** Advance all charging weapon evolutions by `amount` ticks (Prism Frog Apex / `chargeEvolutions` rule effect). */
  chargeEvolutions?(d: Draft, amount: number): boolean;
  /** Advance Overcharge/Ascension on active permanent evolutions (or charge charging evolutions). */
  ascendEvolutions?(d: Draft, scope: 'all' | 'self' | 'other', amount: number, ownerWeaponId?: string, activeOnly?: boolean): boolean;
  /** Anti-Evo suppress: end an active evolution early to fuel cross-system payoffs. */
  suppressEvolution?(d: Draft, target: 'other' | 'self', ownerWeaponId?: string): boolean;
  /** Re-fire Understudy's left neighbor weapon (rule or trigger). */
  refireLeftWeapon?(d: Draft, times: number): boolean;
  /** Route queued growth signals without a fight.ts -> growth.ts cycle. */
  onGrowth?(d: Draft, ev: GrowthSignal): void;
  /** Route non-Set evolution events without a fight.ts -> evolutions.ts cycle. */
  onEvoEvent?(d: Draft, ev: EvoHookEvent): void;
}

/**
 * Active Set damage fold during a synchronous `MATCH` or Echo turn.
 * Synchronous Set-triggered flat damage rules fold their pre-multiplier base damage
 * straight into `BASE` so `SUM(additions) × PRODUCT(multipliers) = TOTAL` holds
 * cleanly for both manual Sets (`isPrimary: true`) and Echo Sets (`isPrimary: false`).
 */
export interface SetDamageFold {
  /** Exact `SetContext` object of this Set */
  setCtx: SetContext;
  /** True for the primary player Set (updates `_logSet`); false for Echo Sets */
  isPrimary: boolean;
  /** Current pre-multiplier flat base total (cards + collateral + flatItems) */
  baseFlat: number;
  /** Full Set multiplier (including enemy multiplier) */
  totalMult: number;
  /** Total unified damage applied to foeHp / totalDamage so far for this Set */
  dealtSoFar: number;
  /** Foe HP right before this Set hit (for exact overkill calculation) */
  hpBeforeSet: number;
  /** Overkill already credited on this Set strike */
  overkillCredited: number;
  /** True while inside a nested `autoSet` (primary fold guard) */
  inAutoSet: boolean;
  /** Event sequence ID of this Set's hit/rainbow/surge_hit event */
  primaryEventId: number;
  /** Index in `d._lines` of this Set's hit/rainbow/surge_hit line */
  primaryLineIdx: number;
}

export interface FoldedRuleItem {
  label: string;
  note?: string;
  sourceRef?: string;
  scalingTier?: ScalingTier;
  causedByEvoId?: string;
}

export interface Draft extends RunState {
  _rng: Rng;
  _foeRng: Rng;
  _weaponRng: Rng;
  _queue: { ev: FightEvent; chain: readonly string[]; setCtx: SetContext | null }[];
  /** Keys of the rules whose effects are running right now (events queued now inherit them) */
  _chain: readonly string[];
  _firings: number;
  /** Number of overheal-triggered `healed` events already queued in this action */
  _overheals: number;
  _mods: Modifiers | null;
  _rules: KeyedRule[] | null;
  _rulesBundle: LiveRulesBundle | null;
  _setCtx: SetContext | null;
  /** Non-foe multiplier of the triggering Set during its synchronous drain() (1 outside a Set) */
  _setMultiplier: number;
  /** Primary Set fold accumulator during a synchronous MATCH drain() (null outside a Set) */
  _setFold: SetDamageFold | null;
  /** Cards destroyed during the current synchronous player Set turn (feeds `cards_destroyed_single_set`) */
  _turnCardsDestroyed: number;
  /** Cards burned during the current synchronous player Set turn (feeds `burned_in_cascade_at_least`) */
  _turnCardsBurned: number;
  /** Total cards burned across synchronous waves inside this reducer action (anti-loop cap) */
  _burnsThisAction: number;
  /** Total Board Wipes inside this reducer action (anti-loop cap) */
  _wipesThisAction: number;
  /** Total Echo Sets inside this reducer action (FX_BUDGET & loop cap) */
  _echoesThisAction: number;
  /** Whether Temporal Rift already triggered an Echo Set during this action */
  _riftEchoedThisAction: boolean;
  /** Active nested Echo depth */
  _echoDepth: number;
  /** Per-rule firing count within this single reducer action (for `Rule.maxPerTurn`) */
  _turnRuleFirings: Map<string, number>;
  /** Weapon IDs that triggered during this Set turn (for `weaponTriggeredThisSet`) */
  _turnWeaponsTriggered: Set<string>;
  /** Transient slot anchors for `SlotPowerTarget`, `around_trigger`, `neighbors`, and `linkMatchedSlots` */
  _lastAreaSlots: number[];
  _lastGrownSlots: number[];
  _lastBurnedSlots: number[];
  _lastHitSlots: number[];
  _lastDrainedHoloSlots: number[];
  /** Holo slots crossed by the most recent laser (preserved across recycle for `laserHitHolo` → `drainHolo`) */
  _laserHitHoloSlots: number[];
  _lastDestroyedLinkSlots: number[];
  _lastEventSlots: number[];
  _lastTriggerSlot: number | null;
  _lastLaserAxis: 'row' | 'col' | null;
  _oldMagnetSlot: number | null;
  _newMagnetSlot: number | null;
  /** Deferred unparried foe strike so `parrySkipped` rules can grant wave Shield BEFORE `hurt` */
  _pendingStrikeSpec: ParrySpec | null;
  /** Suppress re-triggering Temporal Rift when adding time from Déjà Vu Trio */
  _noRiftRetrigger: boolean;
  /** Tricks that paid out during the current synchronous player Set turn */
  _turnTricksPaid: Set<TrickKind>;
  _hooks: FightHooks;
  /** This action is the fight clock ticking: what it emits is marked `clock` (see RunEvent) */
  _clock: boolean;
  /** Events emitted during this action, with the rule that caused them (engine/fightLog.ts) */
  _lines: FightLogLine[];
  /** How the player's Set in this action was scored */
  _logSet: FightLogSetMath | null;
  /** Lazy copy-on-write flags so quiet TICKs never clone untouched state */
  _ruleFiringsCloned?: boolean;
  _ruleZeroOpsCloned?: boolean;
  _eventsCloned: boolean;
  _deckCloned: boolean;
  _weaponEvosCloned: boolean;
  _synergyCloned: boolean;
  _fmColorSetsCloned: boolean;
  _fmWeaponEvosCloned: boolean;
  _fmTrickPayoutsCloned: boolean;
  _fmOwnTriggersCloned: boolean;
  _fmHeartLossesBySourceCloned: boolean;
  _roundStatsMatchCloned: boolean;
  _roundStatsWeaponsCloned: boolean;
  _scratch: DraftScratch;
  /** Storm Jellyfish: tier of the Storm that just ended this drain (so `stormChanged('end')` rules can check `stormTierAtLeast(2)`) */
  _lastEndedStormTier: 0 | 1 | 2;
  /** Recursion depth guard while growth procs trigger follow-up effects */
  _growthProcDepth: number;
  /** Per-action drain budget shared across re-drains inside one reducer action (enforces collateral & Echo caps). */
  _drainBudget: { collateralCounts: Map<string, number>; evoEchoes: number };
  /** Buffered evolution events during pre-damage Set scoring so killing blows never ignite dead-on-arrival evos. */
  _deferredEvoEvents: EvoHookEvent[] | null;
  /** Re-entrancy guard: evolution IDs that already Ascended during this reducer action (max 1 per evo per action) */
  _ascendedThisAction: Set<string>;
  /** Currently ascending evolution ID (skips self-charging while executing `onAscend`) */
  _ascendingEvoId: string | null;
  /** Face-down card IDs flipped back up during this action; emitted post-drain as `card_revealed` */
  _revealedCardIds: Set<string>;
  /** Memoized `hasAnySet(board, attrs, allowLockedCurse) === true` board snapshot within this action */
  _verifiedSetBoard: readonly Card[] | null;
  _verifiedSetAttrs: readonly AttributeName[] | null;
  _verifiedSetAllowLocked: boolean;
}

export const recordRuleFiring = (d: Draft, key: string) => {
  if (!d.ruleFirings) return;
  if (!d._ruleFiringsCloned) {
    d.ruleFirings = { ...d.ruleFirings };
    d._ruleFiringsCloned = true;
  }
  d.ruleFirings[key] = (d.ruleFirings[key] ?? 0) + 1;
};

export const recordRuleZeroOp = (d: Draft, key: string) => {
  if (!d.ruleZeroOps) return;
  if (!d._ruleZeroOpsCloned) {
    d.ruleZeroOps = { ...d.ruleZeroOps };
    d._ruleZeroOpsCloned = true;
  }
  d.ruleZeroOps[key] = (d.ruleZeroOps[key] ?? 0) + 1;
};

// Shared empty read-only arrays for untouched Draft transient slot lists (never mutated in place)
const EMPTY_NUM_ARR: number[] = [];
const EMPTY_STR_ARR: readonly string[] = [];

interface DraftScratch {
  rng: MutableRng;
  foeRng: MutableRng;
  weaponRng: MutableRng;
  queue: { ev: FightEvent; chain: readonly string[]; setCtx: SetContext | null }[];
  lines: FightLogLine[];
  turnRuleFirings: Map<string, number>;
  turnWeaponsTriggered: Set<string>;
  turnTricksPaid: Set<TrickKind>;
  drainBudget: { collateralCounts: Map<string, number>; evoEchoes: number };
  ascendedThisAction: Set<string>;
  revealedCardIds: Set<string>;
}

const SCRATCH_POOL: DraftScratch[] = [];

const acquireScratch = (): DraftScratch =>
  SCRATCH_POOL.pop() ?? {
    rng: createMutableRng(0),
    foeRng: createMutableRng(0),
    weaponRng: createMutableRng(0),
    queue: [],
    lines: [],
    turnRuleFirings: new Map(),
    turnWeaponsTriggered: new Set(),
    turnTricksPaid: new Set(),
    drainBudget: { collateralCounts: new Map(), evoEchoes: 0 },
    ascendedThisAction: new Set(),
    revealedCardIds: new Set(),
  };

const releaseScratch = (sc: DraftScratch) => {
  if (SCRATCH_POOL.length >= 8) return;
  if (sc.queue.length > 0) sc.queue.length = 0;
  if (sc.lines.length > 0) sc.lines.length = 0;
  if (sc.turnRuleFirings.size > 0) sc.turnRuleFirings.clear();
  if (sc.turnWeaponsTriggered.size > 0) sc.turnWeaponsTriggered.clear();
  if (sc.turnTricksPaid.size > 0) sc.turnTricksPaid.clear();
  if (sc.drainBudget.collateralCounts.size > 0) sc.drainBudget.collateralCounts.clear();
  sc.drainBudget.evoEchoes = 0;
  if (sc.ascendedThisAction.size > 0) sc.ascendedThisAction.clear();
  if (sc.revealedCardIds.size > 0) sc.revealedCardIds.clear();
  SCRATCH_POOL.push(sc);
};

/** Copy-on-write helpers keeping input `RunState` strictly immutable while skipping clones on quiet TICKs. */
export const ensureMutableDeck = (d: Draft): Card[] => {
  if (!d._deckCloned) {
    d.deck = d.deck.slice();
    d._deckCloned = true;
  }
  return d.deck;
};

export const ensureMutableWeaponEvolutions = (d: Draft) => {
  if (!d._weaponEvosCloned) {
    d.weaponEvolutions = d.weaponEvolutions.slice();
    d._weaponEvosCloned = true;
  }
  return d.weaponEvolutions;
};

export const ensureMutableRoundStatsMatch = (d: Draft) => {
  if (!d._roundStatsMatchCloned) {
    d.roundStats.matchTimes = d.roundStats.matchTimes.slice();
    d.roundStats.shapesMatched = new Set(d.roundStats.shapesMatched);
    d.roundStats.colorsMatched = new Set(d.roundStats.colorsMatched);
    d.roundStats.colorMatchCounts = new Map(d.roundStats.colorMatchCounts);
    d._roundStatsMatchCloned = true;
  }
};

export const recordWeaponEffectTriggered = (d: Draft, kind: string) => {
  if (d.roundStats.weaponEffectsTriggered.has(kind)) return;
  if (!d._roundStatsWeaponsCloned) {
    d.roundStats.weaponEffectsTriggered = new Set(d.roundStats.weaponEffectsTriggered);
    d._roundStatsWeaponsCloned = true;
  }
  d.roundStats.weaponEffectsTriggered.add(kind);
};

export const recordFmColorSet = (d: Draft, color: Color) => {
  if (!d._fmColorSetsCloned) {
    d.fightMetrics.colorSets = { ...d.fightMetrics.colorSets };
    d._fmColorSetsCloned = true;
  }
  d.fightMetrics.colorSets[color] += 1;
};

export const recordFmWeaponEvo = (d: Draft, weaponId: string, updateDistinct = false) => {
  if (!d._fmWeaponEvosCloned) {
    d.fightMetrics.weaponEvos = { ...d.fightMetrics.weaponEvos };
    d._fmWeaponEvosCloned = true;
  }
  d.fightMetrics.weaponEvos[weaponId] = (d.fightMetrics.weaponEvos[weaponId] ?? 0) + 1;
  if (updateDistinct) {
    d.fightMetrics.distinctWeaponsEvolved = Object.keys(d.fightMetrics.weaponEvos).length;
  }
};

export const recordFmOwnTrigger = (d: Draft, weaponId: string) => {
  if (!d._fmOwnTriggersCloned) {
    d.fightMetrics.ownTriggers = { ...d.fightMetrics.ownTriggers };
    d._fmOwnTriggersCloned = true;
  }
  d.fightMetrics.ownTriggers[weaponId] = (d.fightMetrics.ownTriggers[weaponId] ?? 0) + 1;
};

const ensureMutableSynergy = (d: Draft) => {
  if (!d._synergyCloned) {
    d.synergy = { ...d.synergy };
    d.synergyPeak = { ...d.synergyPeak };
    d.fightMetrics.synergy = { ...d.fightMetrics.synergy };
    d.fightMetrics.synergyPeak = { ...d.fightMetrics.synergyPeak };
    d._synergyCloned = true;
  }
};

/**
 * Constructor-built fast-properties records for Draft (184 fields) and RunState (140 fields).
 *
 * In V8, object literals with >127 properties fall back to dictionary mode (hash-table
 * properties), making both construction and every property access ~20–40× slower.
 * Constructor functions pre-size in-object fast properties (`%HasFastProperties === true`)
 * while setting `RunStateRecord.prototype = Object.prototype` keeps returned `RunState`
 * snapshots 100% indistinguishable from plain objects (`Object.getPrototypeOf(s) === Object.prototype`,
 * `s.constructor === Object`, identical `Object.keys` / `JSON.stringify` / Jest `toStrictEqual`).
 */
function DraftRecord(this: Draft, s: RunState, hooks: FightHooks, sc: DraftScratch) {
  sc.rng.reset(s.rng);
  sc.foeRng.reset(s.foeRng ?? s.rng);
  sc.weaponRng.reset(s.weaponRng ?? ((s.rng ^ 0x5bd1e995) >>> 0));

  this.level = s.level;
  this.fighter = s.fighter;
  this.features = s.features;
  this.rng = s.rng;
  this.foeRng = s.foeRng;
  this.weaponRng = s.weaponRng;
  this.attributes = s.attributes;
  this.deck = s.deck;
  this.board = s.board;
  this.connections = s.connections;
  this.slotBonus = s.slotBonus;
  this.slotBonusBySource = s.slotBonusBySource;
  this.burnIgnitedBy = s.burnIgnitedBy;
  this.growthStatDeltas = s.growthStatDeltas;
  this.summitScaling = s.summitScaling;
  this.refillBias = s.refillBias;
  this.shadingOverrideUntilMs = s.shadingOverrideUntilMs;
  this.fightScaling = s.fightScaling;
  this.bankedEchoes = s.bankedEchoes;
  this.suppressedEchoIgnitionsLeft = s.suppressedEchoIgnitionsLeft;
  this.bankedSouls = s.bankedSouls;
  this.nextParryWindowBonusPct = s.nextParryWindowBonusPct;
  this.tightropeStreak = s.tightropeStreak;
  this.evoCounters = s.evoCounters;
  this.destroyedLinksHistory = s.destroyedLinksHistory;
  this.pendingBrokenLinkSlots = s.pendingBrokenLinkSlots;
  this.coinsEarnedThisFight = s.coinsEarnedThisFight;
  this.stats = s.stats;
  this.baseChances = s.baseChances;
  this.weapons = s.weapons;
  this.hearts = s.hearts;
  this.maxHearts = s.maxHearts;
  this.shields = s.shields;
  this.waveShields = s.waveShields;
  this.wave = s.wave;
  this.foe = s.foe;
  this.foeName = s.foeName;
  this.foeIcon = s.foeIcon;
  this.foeHp = s.foeHp;
  this.foeMaxHp = s.foeMaxHp;
  this.totalDamage = s.totalDamage;
  this.biggestHit = s.biggestHit;
  this.matches = s.matches;
  this.manualMatches = s.manualMatches;
  this.mistakes = s.mistakes;
  this.cleanStreak = s.cleanStreak;
  this.maxCleanStreak = s.maxCleanStreak;
  this.movesLeft = s.movesLeft;
  this.timeLeft = s.timeLeft;
  this.timeCap = s.timeCap;
  this.timeBank = s.timeBank;
  this.gear = { ...s.gear };
  this.growth = s.growth;
  this.synergy = s.synergy;
  this.synergyPeak = s.synergyPeak;
  this.fightBaseDamageBonus = s.fightBaseDamageBonus;
  this.nextSetBonusDamage = s.nextSetBonusDamage;
  this.pendingQuenchEffects = s.pendingQuenchEffects;
  this.blankEvolutionRules = s.blankEvolutionRules;
  this.ruleFirings = s.ruleFirings;
  this.ruleZeroOps = s.ruleZeroOps;
  this.growthMemo = s.growthMemo;
  this.manualHintCardIds = s.manualHintCardIds;
  this.elapsedMs = s.elapsedMs;
  this.lastMatchAtMs = s.lastMatchAtMs;
  this.realElapsedMs = s.realElapsedMs;
  this.lastMatchRealMs = s.lastMatchRealMs;
  this._lastMatchedNumber = s._lastMatchedNumber;
  this._lastReusedSlots = s._lastReusedSlots;
  this.replacing = s.replacing;
  this.paidPinataIds = s.paidPinataIds;
  this.burnMults = s.burnMults;
  this.hintUsedThisSet = s.hintUsedThisSet;
  this.hintCooldownMs = s.hintCooldownMs;
  this.bonusCombo = s.bonusCombo;
  this.coins = s.coins;
  this.status = s.status;
  this.endReason = s.endReason;
  this.challengeMet = s.challengeMet;
  this.roundStats = { ...s.roundStats };
  this.events = s.events;
  this.eventSeq = s.eventSeq;
  this.log = s.log;
  this.bonusDamagePerMatch = s.bonusDamagePerMatch;
  this.coinBonusPercent = s.coinBonusPercent;
  this.armory = s.armory;
  this.weaponBuilds = s.weaponBuilds;
  this.weaponSwaps = s.weaponSwaps;
  this.passives = s.passives;
  this.passive = { ...s.passive };
  this.ruleState = { ...s.ruleState };
  this.doubleNext = s.doubleNext;
  this.nextSetMultiplier = s.nextSetMultiplier;
  this.frozenMs = s.frozenMs;
  this.simplified = s.simplified;
  this.surge = s.surge;
  this.dimension = s.dimension ? { ...s.dimension } : s.dimension;
  this.combo = s.combo;
  this.maxCombo = s.maxCombo;
  this.setsThisWave = s.setsThisWave;
  this.overkillDamage = s.overkillDamage;
  this.procAccum = s.procAccum;
  this.purityChain = s.purityChain;
  this.lastDiffCount = s.lastDiffCount;
  this.maxPurityChain = s.maxPurityChain;
  this.purityChainsTriggered = s.purityChainsTriggered;
  this.threeStepPuritiesTriggered = s.threeStepPuritiesTriggered;
  this.equippedEvolutions = s.equippedEvolutions;
  this.unlockedWeaponEvolutions = s.unlockedWeaponEvolutions;
  this.weaponEvolutions = s.weaponEvolutions;
  this.evolutionsTriggered = s.evolutionsTriggered;
  this.evoCounter = s.evoCounter;
  this.evolutionLabTier = s.evolutionLabTier;
  this.forgedEvolutions = s.forgedEvolutions;
  this.timeBombIds = s.timeBombIds;
  this.hazardRefills = { ...s.hazardRefills };
  this.colorSets = { ...s.colorSets };
  this.shapeSets = s.shapeSets;
  this.shapeSetStreak = s.shapeSetStreak;
  this.maxShapeSetStreak = s.maxShapeSetStreak;
  this.trapsDefused = s.trapsDefused;
  this.explosionsTriggered = s.explosionsTriggered;
  this.bonusCardsMatched = s.bonusCardsMatched;
  this.pinatasMatched = s.pinatasMatched;
  this.fightMetrics = { ...s.fightMetrics };
  this.parry = s.parry ? { ...s.parry } : null;
  this.parriesLanded = s.parriesLanded;
  this.perfectParriesLanded = s.perfectParriesLanded;
  this.lastSetIgnition = s.lastSetIgnition;
  this.sacrificeCooldownMs = s.sacrificeCooldownMs;
  this.sacrificeUsedThisWave = s.sacrificeUsedThisWave;
  this.mistakeRewardUsedThisSet = s.mistakeRewardUsedThisSet;
  this.relief = s.relief;
  this.tailwindActive = s.tailwindActive;
  this.activeChallengeIds = s.activeChallengeIds;
  this.activeChallengeModifier = s.activeChallengeModifier;
  this.completedChallengeIds = s.completedChallengeIds;
  this.devClockFrozen = s.devClockFrozen;
  this.isCoop = s.isCoop;
  this.caged = s.caged;
  this.openingTutorial = s.openingTutorial;

  this._rng = sc.rng;
  this._foeRng = sc.foeRng;
  this._weaponRng = sc.weaponRng;
  this._queue = sc.queue;
  this._chain = EMPTY_STR_ARR;
  this._firings = 0;
  this._overheals = 0;
  this._mods = null;
  this._rules = null;
  this._rulesBundle = null;
  this._setCtx = null;
  this._setMultiplier = 1;
  this._setFold = null;
  this._turnCardsDestroyed = 0;
  this._turnCardsBurned = 0;
  this._burnsThisAction = 0;
  this._wipesThisAction = 0;
  this._echoesThisAction = 0;
  this._riftEchoedThisAction = false;
  this._echoDepth = 0;
  this._turnRuleFirings = sc.turnRuleFirings;
  this._turnWeaponsTriggered = sc.turnWeaponsTriggered;
  this._lastAreaSlots = EMPTY_NUM_ARR;
  this._lastGrownSlots = EMPTY_NUM_ARR;
  this._lastBurnedSlots = EMPTY_NUM_ARR;
  this._lastHitSlots = EMPTY_NUM_ARR;
  this._lastDrainedHoloSlots = EMPTY_NUM_ARR;
  this._laserHitHoloSlots = EMPTY_NUM_ARR;
  this._lastDestroyedLinkSlots = EMPTY_NUM_ARR;
  this._lastEventSlots = EMPTY_NUM_ARR;
  this._lastTriggerSlot = null;
  this._lastLaserAxis = null;
  this._oldMagnetSlot = null;
  this._newMagnetSlot = null;
  this._pendingStrikeSpec = null;
  this._noRiftRetrigger = false;
  this._turnTricksPaid = sc.turnTricksPaid;
  this._hooks = hooks;
  this._clock = false;
  this._lines = sc.lines;
  this._logSet = null;
  this._ruleFiringsCloned = false;
  this._ruleZeroOpsCloned = false;
  this._eventsCloned = false;
  this._deckCloned = false;
  this._weaponEvosCloned = false;
  this._synergyCloned = false;
  this._fmColorSetsCloned = false;
  this._fmWeaponEvosCloned = false;
  this._fmTrickPayoutsCloned = false;
  this._fmOwnTriggersCloned = false;
  this._fmHeartLossesBySourceCloned = false;
  this._roundStatsMatchCloned = false;
  this._roundStatsWeaponsCloned = false;
  this._scratch = sc;
  this._lastEndedStormTier = 0;
  this._growthProcDepth = 0;
  this._drainBudget = sc.drainBudget;
  this._deferredEvoEvents = null;
  this._ascendedThisAction = sc.ascendedThisAction;
  this._ascendingEvoId = null;
  this._revealedCardIds = sc.revealedCardIds;
  this._verifiedSetBoard = null;
  this._verifiedSetAttrs = null;
  this._verifiedSetAllowLocked = false;
}

const DraftCtor = DraftRecord as unknown as new (s: RunState, hooks: FightHooks, sc: DraftScratch) => Draft;

function RunStateRecord(
  this: RunState,
  d: Draft,
  connections: RunState['connections'],
  events: RunState['events'],
  slotBonus: RunState['slotBonus']
) {
  this.level = d.level;
  this.fighter = d.fighter;
  this.features = d.features;
  this.rng = d._rng.state;
  this.foeRng = d._foeRng.state;
  this.weaponRng = d._weaponRng.state;
  this.attributes = d.attributes;
  this.deck = d.deck;
  this.board = d.board;
  this.connections = connections;
  this.slotBonus = slotBonus;
  this.slotBonusBySource = d.slotBonusBySource;
  this.burnIgnitedBy = d.burnIgnitedBy;
  this.growthStatDeltas = d.growthStatDeltas;
  this.summitScaling = d.summitScaling;
  this.refillBias = d.refillBias;
  this.shadingOverrideUntilMs = d.shadingOverrideUntilMs;
  this.fightScaling = d.fightScaling;
  this.bankedEchoes = d.bankedEchoes;
  this.suppressedEchoIgnitionsLeft = d.suppressedEchoIgnitionsLeft;
  this.bankedSouls = d.bankedSouls;
  this.nextParryWindowBonusPct = d.nextParryWindowBonusPct;
  this.tightropeStreak = d.tightropeStreak;
  this.evoCounters = d.evoCounters;
  this.destroyedLinksHistory = d.destroyedLinksHistory;
  this.pendingBrokenLinkSlots = d.pendingBrokenLinkSlots;
  this.coinsEarnedThisFight = d.coinsEarnedThisFight;
  this.stats = d.stats;
  this.baseChances = d.baseChances;
  this.weapons = d.weapons;
  this.hearts = d.hearts;
  this.maxHearts = d.maxHearts;
  this.shields = d.shields;
  this.waveShields = d.waveShields;
  this.wave = d.wave;
  this.foe = d.foe;
  this.foeName = d.foeName;
  this.foeIcon = d.foeIcon;
  this.foeHp = d.foeHp;
  this.foeMaxHp = d.foeMaxHp;
  this.totalDamage = d.totalDamage;
  this.biggestHit = d.biggestHit;
  this.matches = d.matches;
  this.manualMatches = d.manualMatches;
  this.mistakes = d.mistakes;
  this.cleanStreak = d.cleanStreak;
  this.maxCleanStreak = d.maxCleanStreak;
  this.movesLeft = d.movesLeft;
  this.timeLeft = d.timeLeft;
  this.timeCap = d.timeCap;
  this.timeBank = d.timeBank;
  this.gear = d.gear;
  this.growth = d.growth;
  this.synergy = d.synergy;
  this.synergyPeak = d.synergyPeak;
  this.fightBaseDamageBonus = d.fightBaseDamageBonus;
  this.nextSetBonusDamage = d.nextSetBonusDamage;
  this.pendingQuenchEffects = d.pendingQuenchEffects;
  this.blankEvolutionRules = d.blankEvolutionRules;
  this.ruleFirings = d.ruleFirings;
  this.ruleZeroOps = d.ruleZeroOps;
  this.growthMemo = d.growthMemo;
  this.manualHintCardIds = d.manualHintCardIds;
  this.elapsedMs = d.elapsedMs;
  this.lastMatchAtMs = d.lastMatchAtMs;
  this.realElapsedMs = d.realElapsedMs;
  this.lastMatchRealMs = d.lastMatchRealMs;
  this._lastMatchedNumber = d._lastMatchedNumber;
  this._lastReusedSlots = d._lastReusedSlots;
  this.replacing = d.replacing;
  this.paidPinataIds = d.paidPinataIds;
  this.burnMults = d.burnMults;
  this.hintUsedThisSet = d.hintUsedThisSet;
  this.hintCooldownMs = d.hintCooldownMs;
  this.bonusCombo = d.bonusCombo;
  this.coins = d.coins;
  this.status = d.status;
  this.endReason = d.endReason;
  this.challengeMet = d.challengeMet;
  this.roundStats = d.roundStats;
  this.events = events;
  this.eventSeq = d.eventSeq;
  this.log = d.log;
  this.bonusDamagePerMatch = d.bonusDamagePerMatch;
  this.coinBonusPercent = d.coinBonusPercent;
  this.armory = d.armory;
  this.weaponBuilds = d.weaponBuilds;
  this.weaponSwaps = d.weaponSwaps;
  this.passives = d.passives;
  this.passive = d.passive;
  this.ruleState = d.ruleState;
  this.doubleNext = d.doubleNext;
  this.nextSetMultiplier = d.nextSetMultiplier;
  this.frozenMs = d.frozenMs;
  this.simplified = d.simplified;
  this.surge = d.surge;
  this.dimension = d.dimension;
  this.combo = d.combo;
  this.maxCombo = d.maxCombo;
  this.setsThisWave = d.setsThisWave;
  this.overkillDamage = d.overkillDamage;
  this.procAccum = d.procAccum;
  this.purityChain = d.purityChain;
  this.lastDiffCount = d.lastDiffCount;
  this.maxPurityChain = d.maxPurityChain;
  this.purityChainsTriggered = d.purityChainsTriggered;
  this.threeStepPuritiesTriggered = d.threeStepPuritiesTriggered;
  this.equippedEvolutions = d.equippedEvolutions;
  this.unlockedWeaponEvolutions = d.unlockedWeaponEvolutions;
  this.weaponEvolutions = d.weaponEvolutions;
  this.evolutionsTriggered = d.evolutionsTriggered;
  this.evoCounter = d.evoCounter;
  this.evolutionLabTier = d.evolutionLabTier;
  this.forgedEvolutions = d.forgedEvolutions;
  this.timeBombIds = d.timeBombIds;
  this.hazardRefills = d.hazardRefills;
  this.colorSets = d.colorSets;
  this.shapeSets = d.shapeSets;
  this.shapeSetStreak = d.shapeSetStreak;
  this.maxShapeSetStreak = d.maxShapeSetStreak;
  this.trapsDefused = d.trapsDefused;
  this.explosionsTriggered = d.explosionsTriggered;
  this.bonusCardsMatched = d.bonusCardsMatched;
  this.pinatasMatched = d.pinatasMatched;
  this.fightMetrics = d.fightMetrics;
  this.parry = d.parry;
  this.parriesLanded = d.parriesLanded;
  this.perfectParriesLanded = d.perfectParriesLanded;
  this.lastSetIgnition = d.lastSetIgnition;
  this.sacrificeCooldownMs = d.sacrificeCooldownMs;
  this.sacrificeUsedThisWave = d.sacrificeUsedThisWave;
  this.mistakeRewardUsedThisSet = d.mistakeRewardUsedThisSet;
  this.relief = d.relief;
  this.tailwindActive = d.tailwindActive;
  this.activeChallengeIds = d.activeChallengeIds;
  this.activeChallengeModifier = d.activeChallengeModifier;
  this.completedChallengeIds = d.completedChallengeIds;
  this.devClockFrozen = d.devClockFrozen;
  this.isCoop = d.isCoop;
  this.caged = d.caged;
  this.openingTutorial = d.openingTutorial;
}
RunStateRecord.prototype = Object.prototype;

const RunStateCtor = RunStateRecord as unknown as new (
  d: Draft,
  connections: RunState['connections'],
  events: RunState['events'],
  slotBonus: RunState['slotBonus']
) => RunState;

/**
 * Note: `board` keeps its reference until something actually changes it
 * (always replace, never mutate in place). GameBoard treats a new board
 * array as "the board changed" and clears hints/selection state.
 */
export const begin = (s: RunState, hooks: FightHooks): Draft =>
  new DraftCtor(s, hooks, acquireScratch());

/**
 * Emit a single post-cascade `card_revealed` event for any face-down board cards
 * that flipped back up during this action and survived all explosions/refills.
 * Runs after `drain(d)` & `resolve(d)` so the FX stage always sequences the flip
 * reveal strictly AFTER Blast Powder / Laser / Ricochet / Fire effects.
 */
export const flushRevealedCards = (d: Draft) => {
  if (d._revealedCardIds.size === 0) return;
  if (d.status !== 'playing') {
    d._revealedCardIds.clear();
    return;
  }
  const revealedSlots: number[] = [];
  const revealedCards: Card[] = [];
  for (let i = 0; i < d.board.length; i++) {
    const c = d.board[i];
    if (d._revealedCardIds.has(c.id) && !c.isFaceDown && !d.replacing.includes(c.id)) {
      revealedSlots.push(i);
      revealedCards.push({ ...c, isFaceDown: true });
    }
  }
  d._revealedCardIds.clear();
  if (revealedSlots.length > 0) {
    emit(d, 'card_revealed', revealedSlots.length, undefined, {
      slots: revealedSlots,
      cards: revealedCards,
    });
  }
};

export const finish = (d: Draft, prev?: RunState): RunState => {
  flushRevealedCards(d);
  const connections =
    prev &&
    (d.connections === prev.connections ||
      (d.connections.length === prev.connections.length &&
        d.connections.every((c, i) => c === prev.connections[i])))
      ? prev.connections
      : d.connections;
  const events =
    prev &&
    (d.events === prev.events ||
      (d.events.length === prev.events.length &&
        d.events.every((e, i) => e === prev.events[i])))
      ? prev.events
      : d.events;
  const slotBonus =
    prev?.slotBonus &&
    d.slotBonus &&
    (d.slotBonus === prev.slotBonus ||
      (d.slotBonus.length === prev.slotBonus.length &&
        d.slotBonus.every((v, i) => v === prev.slotBonus![i])))
      ? prev.slotBonus
      : d.slotBonus;
  const out = new RunStateCtor(d, connections, events, slotBonus);
  releaseScratch(d._scratch);
  return out;
};

/**
 * Something happened. `place` says where on the board (slots, and the cards
 * that were there if it removed them), so the effects can play on those cards.
 */
export const emit = (d: Draft, type: RunEventType, amount?: number, text?: string, place?: EventPlace) => {
  d.eventSeq += 1;
  if (!d._eventsCloned) {
    d.events = d.events.slice();
    d._eventsCloned = true;
  }
  // Which rule (if any) caused it: the fight log names it, and the band plays that weapon's voice
  const source = place?.source ?? d._chain[d._chain.length - 1];
  const causedByEvoId = currentEvoInChain(d);
  const e: RunEvent = source ? { id: d.eventSeq, type, amount, text, source } : { id: d.eventSeq, type, amount, text };
  if (place?.slots?.length) {
    e.slots = place.slots;
    if (place.cards) e.cards = place.cards;
  }
  if (d._clock) e.clock = true;
  d.events.push(e);
  if (d.events.length > 60) d.events.shift();
  const line: FightLogLine = source ? { type, amount, text, source } : { type, amount, text };
  if (causedByEvoId) line.causedByEvoId = causedByEvoId;
  d._lines.push(line);
};

// ─── Zero-Side-Effect Board & Chain Provenance Helpers ──────────────────────

/** Normalize any rule/chain key (`w0:blast-powder#0`, `evo:id#1`, `scaling_passive:id#0`, `node:id#0`) into canonical sourceRef. */
export const normalizeSourceRef = (
  d: Pick<RunState, 'weapons'>,
  rawKey?: string
): string | undefined => {
  if (!rawKey) return undefined;
  const base = rawKey.split('#')[0];
  if (
    base.startsWith('weapon:') ||
    base.startsWith('evo:') ||
    base.startsWith('node:') ||
    base.startsWith('passive:') ||
    base.startsWith('scaling_passive:') ||
    base.startsWith('summit:') ||
    base === 'natural'
  ) {
    return base;
  }
  const rightSlot = /^w(\d+):([^:]+):right$/.exec(base);
  if (rightSlot) return `weapon:${rightSlot[2]}`;
  const slot = /^w(\d+):([^:]+)/.exec(base);
  if (slot) {
    const w = d.weapons[Number(slot[1])];
    return `weapon:${w?.id ?? slot[2]}`;
  }
  return base;
};

/** Most recent `evo:<evoId>` present on `d._chain` (propagates `causedByEvoId` across indirect triggers). */
export const currentEvoInChain = (d: Pick<Draft, '_chain'>): string | undefined => {
  for (let i = d._chain.length - 1; i >= 0; i--) {
    const base = d._chain[i].split('#')[0];
    if (base.startsWith('evo:')) return base.slice(4);
  }
  return undefined;
};

/** Resolve the canonical provenance sourceRef currently executing on `d._chain` (or `fallback`). */
export const currentProvenanceSource = (d: Draft, fallback = 'natural'): string => {
  for (let i = d._chain.length - 1; i >= 0; i--) {
    const ref = normalizeSourceRef(d, d._chain[i]);
    if (ref) return ref;
  }
  return fallback;
};

/** Add Card Power (`bonusPoints`) onto `card` while recording creator provenance in `card.powerBySource`. */
export const addCardPower = (card: Card, amount: number, sourceRef: string): Card => {
  if (amount <= 0) return card;
  const prevMap = card.powerBySource ?? (card.bonusPoints ? { natural: card.bonusPoints } : {});
  return {
    ...card,
    bonusPoints: (card.bonusPoints ?? 0) + amount,
    powerBySource: { ...prevMap, [sourceRef]: (prevMap[sourceRef] ?? 0) + amount },
  };
};

/** Stamp Holo onto `card` while preserving creator provenance (`holoBy`). */
export const stampCardHolo = (card: Card, sourceRef: string): Card => ({
  ...card,
  holo: true,
  holoBy: card.holoBy ?? sourceRef,
});

/** Stamp `add` stackable Mark(s) onto `card` (capped at `MAX_CARD_MARKS = 5` total Marks including special Marks) while preserving creator provenance (`markedBy`). */
export const stampCardMarked = (
  card: Card,
  sourceRef: string,
  add = 1,
  bounty?: BountyState | null
): Card => {
  const curExplicit = cardExplicitMarks(card);
  const special = cardSpecialMarkBonus(card, bounty);
  const maxExplicit = Math.max(0, MAX_CARD_MARKS - special);
  const nextExplicit = Math.min(maxExplicit, curExplicit + Math.max(1, Math.round(add)));
  if (nextExplicit <= 0) return card;
  return {
    ...card,
    marked: true,
    marks: nextExplicit,
    markedBy: card.markedBy ?? sourceRef,
  };
};

/** Summit-only component of the scaling rate multiplier (separated from in-battle `scalingGainMult`). */
const summitScalingRateFactor = (
  d: Pick<RunState, 'summitScaling'>,
  opts?: { weaponId?: string; isEvo?: boolean }
): number => {
  const ss = d.summitScaling;
  if (!ss) return 1;
  let factor = 1;
  if (ss.scalingRateMult && ss.scalingRateMult > 1) factor *= ss.scalingRateMult;
  if (opts?.isEvo && ss.evoMasteryMult && ss.evoMasteryMult > 1) factor *= ss.evoMasteryMult;
  if (opts?.weaponId && ss.weaponStarforge) {
    const stacks = ss.weaponStarforge[opts.weaponId] ?? 0;
    if (stacks > 0) factor *= Math.pow(1.25, stacks);
  }
  return Math.max(1, factor);
};

/** Effective in-battle scaling rate multiplier (combines `scalingGainMult`, `summitScaling.scalingRateMult`, `evoMasteryMult`, and `weaponStarforge`). */
export const effectiveScalingRate = (
  d: Pick<RunState, 'fightScaling' | 'summitScaling'>,
  opts?: { weaponId?: string; isEvo?: boolean }
): number => {
  const inFight = Math.min(BASE_RULES.maxScalingGainMult, Math.max(1, d.fightScaling?.scalingGainMult ?? 1));
  const rate = inFight * summitScalingRateFactor(d, opts);
  return Math.max(1, Math.min(64, rate));
};

/** Combined product of all compounding `fightMults` buckets currently active in `fightScaling`. */
export const totalCompoundingFightMult = (s: Pick<RunState, 'fightScaling'>): number => {
  const buckets = s.fightScaling?.fightMults;
  if (!buckets) return 1;
  let prod = 1;
  for (const b of Object.values(buckets)) {
    if (Number.isFinite(b.value) && b.value > 0) prod *= b.value;
  }
  return Math.min(BASE_RULES.maxTotalMultiplier, Math.max(0.01, prod));
};

export interface ApplyFightMultOptions {
  /** Stable bucket key (defaults to resolved `sourceRef` on chain) */
  key?: string;
  /** Player-facing label for Balatro receipt & Damage Story */
  label?: string;
  /** Canonical attribution sourceRef (`evo:<id>`, `weapon:<id>`, `scaling_passive:<id>`, `summit:*`) */
  sourceRef?: string;
  /** `'add'` increments bucket (+amount), `'multiply'` compounds bucket (×amount), `'set'` sets exact value */
  mode: 'add' | 'multiply' | 'set';
  amount: number;
  /** Number of applications (e.g. from `per: Scale`, default 1) */
  times?: number;
  cap?: number;
  oncePerFight?: boolean;
  /** Skip `scalingGainMult`/`summitScaling` amplification (always skipped for `mode: 'set'` and debuffs) */
  ignoreScalingRate?: boolean;
  /** Optional weaponId for Starforge rate amplification */
  weaponId?: string;
}

/**
 * Canonical Balatro-style compounding ×Mult mutator shared by `rules/engine.ts`,
 * `engine/passives.ts`, and `engine/growth.ts`. Distinct bucket keys multiply together (`∏`).
 */
export const applyFightMult = (d: Draft, opts: ApplyFightMultOptions): number => {
  const sourceRef = opts.sourceRef ?? currentProvenanceSource(d, 'bonus:battle_scaling');
  const key = opts.key ?? sourceRef;
  const fs = (d.fightScaling = {
    ...(d.fightScaling ?? {}),
    fightMults: { ...(d.fightScaling?.fightMults ?? {}) },
    onceGuards: { ...(d.fightScaling?.onceGuards ?? {}) },
  });
  const guardKey = `fightMult:${key}`;
  if (opts.oncePerFight && fs.onceGuards![guardKey]) {
    return fs.fightMults![key]?.value ?? 1;
  }

  const prev = fs.fightMults![key];
  const curVal = prev?.value ?? 1;
  const times = Math.max(1, opts.times ?? 1);
  const ceiling = Math.min(opts.cap ?? BASE_RULES.maxFightMultBucket, BASE_RULES.maxFightMultBucket);
  const isEvo = sourceRef.startsWith('evo:') || Boolean(currentEvoInChain(d));
  const weaponId =
    opts.weaponId ??
    (sourceRef.startsWith('weapon:')
      ? sourceRef.slice(7)
      : sourceRef.startsWith('evo:')
        ? sourceRef.slice(4).split(':')[0]
        : undefined);
  const rate =
    opts.ignoreScalingRate || opts.mode === 'set'
      ? 1
      : effectiveScalingRate(d, { weaponId, isEvo });

  let nextVal = curVal;
  let nextStacks = prev?.stacks ?? 0;
  if (opts.mode === 'set') {
    nextVal = opts.amount;
    nextStacks = Math.max(0, nextStacks);
  } else if (opts.mode === 'add') {
    const delta = opts.amount > 0 ? opts.amount * times * rate : opts.amount * times;
    nextVal = curVal + delta;
    nextStacks += times;
  } else {
    // mode === 'multiply': amplify ONLY the excess above 1 for positive buffs so debuffs stay exact.
    // Smooth Summit-only rate via sqrt inside compounding exponents so Endless A4/A6 stay explosive without 10^12 blowups (zero caps).
    const inFightRate = Math.min(BASE_RULES.maxScalingGainMult, Math.max(1, d.fightScaling?.scalingGainMult ?? 1));
    const summitPart = summitScalingRateFactor(d, { weaponId, isEvo });
    const multRate = opts.ignoreScalingRate ? 1 : Math.min(64, inFightRate * Math.sqrt(summitPart));
    const effFactor = opts.amount > 1 ? 1 + (opts.amount - 1) * multRate : opts.amount;
    nextVal = curVal * Math.pow(Math.max(0.01, effFactor), times);
    nextStacks += times;
  }
  nextVal = Math.max(0.1, Math.min(ceiling, Math.round(nextVal * 10000) / 10000));

  const causedByEvoId = sourceRef.startsWith('evo:')
    ? sourceRef.slice(4)
    : sourceRef.startsWith('weapon:') ||
        sourceRef.startsWith('scaling_passive:') ||
        sourceRef.startsWith('passive:') ||
        sourceRef.startsWith('node:') ||
        sourceRef.startsWith('summit:')
      ? undefined
      : (prev?.causedByEvoId ?? currentEvoInChain(d));
  const bucket: FightMultBucket = {
    key,
    value: nextVal,
    stacks: nextStacks,
    label: opts.label ?? prev?.label ?? key,
    sourceRef,
    ...(causedByEvoId ? { causedByEvoId } : {}),
  };
  fs.fightMults![key] = bucket;
  if (opts.oncePerFight) fs.onceGuards![guardKey] = true;
  return nextVal;
};

/** Exact setter for Scaling Passives whose stacks decay/halve cleanly (`step ** stacks` with zero float drift). */
export const setFightMult = (
  d: Draft,
  key: string,
  value: number,
  label: string,
  sourceRef?: string
): number =>
  applyFightMult(d, {
    key,
    label,
    sourceRef: sourceRef ?? key,
    mode: 'set',
    amount: value,
    ignoreScalingRate: true,
  });

/** Things weapon growth watches that are not queued fight events */
export type GrowthSignal = FightEvent | { on: 'own'; weaponId: string } | { on: 'doubled' } | { on: 'feat'; name: string };
export const signalGrowth = (d: Draft, signal: GrowthSignal) => d._hooks.onGrowth?.(d, signal);
export const notifyEvoEvent = (d: Draft, ev: EvoHookEvent) => {
  if (d._deferredEvoEvents) {
    d._deferredEvoEvents.push(ev);
    return;
  }
  d._hooks.onEvoEvent?.(d, ev);
};

export const enqueue = (
  d: Draft,
  on: FightEventKind,
  kind?: WeaponTriggerKind,
  trick?: TrickKind,
  extra?: {
    perfect?: boolean;
    weaponId?: string;
    prevCoins?: number;
    nextCoins?: number;
    noRiftRetrigger?: boolean;
    bountyOnly?: boolean;
    whiteHot?: boolean;
    rung?: number;
    focal?: boolean;
    veiledCount?: number;
    stormPhase?: 'start' | 'escalate' | 'satisfied' | 'end';
    viperStep?: 1 | 2 | 3 | 4;
    harmony?: number;
  }
) => {
  const ev: FightEvent = {
    on,
    ...(kind ? { kind } : {}),
    ...(trick ? { trick } : {}),
    ...(extra?.perfect !== undefined ? { perfect: extra.perfect } : {}),
    ...(extra?.weaponId ? { weaponId: extra.weaponId } : {}),
    ...(extra?.prevCoins !== undefined ? { prevCoins: extra.prevCoins } : {}),
    ...(extra?.nextCoins !== undefined ? { nextCoins: extra.nextCoins } : {}),
    ...(extra?.noRiftRetrigger ? { noRiftRetrigger: true } : {}),
    ...(extra?.bountyOnly ? { bountyOnly: true } : {}),
    ...(extra?.whiteHot !== undefined ? { whiteHot: extra.whiteHot } : {}),
    ...(extra?.rung !== undefined ? { rung: extra.rung } : {}),
    ...(extra?.focal !== undefined ? { focal: extra.focal } : {}),
    ...(extra?.veiledCount !== undefined ? { veiledCount: extra.veiledCount } : {}),
    ...(extra?.stormPhase ? { stormPhase: extra.stormPhase } : {}),
    ...(extra?.viperStep !== undefined ? { viperStep: extra.viperStep } : {}),
    ...(extra?.harmony !== undefined ? { harmony: extra.harmony } : {}),
  };
  d._queue.push({ ev, chain: d._chain, setCtx: d._setCtx });
  signalGrowth(d, ev);
  // Mirror key fight events into per-weapon evolution trackers
  // (Cap echo evolution charging to at most 2 per manual action so chained multi-Echo turns never ignite target-3 evos on Set 1)
  if (on === 'weapon' && kind && (kind !== 'echo' || d._echoesThisAction <= 2)) {
    notifyEvoEvent(d, { on: 'weapon', kind });
  }
  else if (on === 'trick' && trick) {
    d._turnTricksPaid.add(trick);
    if (!d._fmTrickPayoutsCloned) {
      d.fightMetrics.trickPayouts = { ...d.fightMetrics.trickPayouts };
      d._fmTrickPayoutsCloned = true;
    }
    d.fightMetrics.trickPayouts[trick] = (d.fightMetrics.trickPayouts[trick] ?? 0) + 1;
    notifyEvoEvent(d, { on: 'trick', kind: trick });
  } else if (on === 'hurt') {
    notifyEvoEvent(d, { on: 'resource', action: 'hurt' });
    notifyEvoEvent(d, { on: 'resource', action: 'heart_lost_or_spent' });
  } else if (on === 'shieldGained') {
    notifyEvoEvent(d, { on: 'resource', action: 'shield_gained' });
  } else if (on === 'shieldBlocked') {
    notifyEvoEvent(d, { on: 'resource', action: 'shield_blocked' });
  } else if (on === 'hintUsed' || on === 'hintGained') {
    notifyEvoEvent(d, { on: 'resource', action: 'hint_used_or_gained' });
  } else if (on === 'linkCreated') {
    notifyEvoEvent(d, { on: 'resource', action: 'link_created' });
    notifyEvoEvent(d, { on: 'resource', action: 'link_created_or_destroyed' });
  } else if (on === 'linkDestroyed') {
    notifyEvoEvent(d, { on: 'resource', action: 'link_destroyed' });
    notifyEvoEvent(d, { on: 'resource', action: 'link_created_or_destroyed' });
  } else if (on === 'stickyBroken') {
    notifyEvoEvent(d, { on: 'resource', action: 'sticky_broken' });
  }
};

// ─── Synergy Graph counters ─────────────────────────────────────────────────

export const bumpSynergy = (d: Draft, attr: SynergyAttrId, delta: number) => {
  if (!delta) return;
  const next = Math.max(0, (d.synergy[attr] ?? 0) + delta);
  if (next === d.synergy[attr]) return;
  ensureMutableSynergy(d);
  d.synergy[attr] = next;
  if (next > (d.synergyPeak[attr] ?? 0)) d.synergyPeak[attr] = next;
  d.fightMetrics.synergy[attr] = next;
  if (next > (d.fightMetrics.synergyPeak[attr] ?? 0)) d.fightMetrics.synergyPeak[attr] = next;
  if (delta > 0) notifyEvoEvent(d, { on: 'synergy', attr });
};

export const setSynergy = (d: Draft, attr: SynergyAttrId, value: number) => {
  const next = Math.max(0, Math.round(value));
  const prev = d.synergy[attr] ?? 0;
  if (next === prev) return;
  ensureMutableSynergy(d);
  d.synergy[attr] = next;
  if (next > (d.synergyPeak[attr] ?? 0)) d.synergyPeak[attr] = next;
  d.fightMetrics.synergy[attr] = next;
  if (next > (d.fightMetrics.synergyPeak[attr] ?? 0)) d.fightMetrics.synergyPeak[attr] = next;
  if (next > prev) notifyEvoEvent(d, { on: 'synergy', attr });
};

/**
 * Increment this player's per-battle Evolution Counter (`d.evoCounter`),
 * bump `synergy.evolutions`, record peak, and emit an `'evo_counter'` HUD pulse event.
 */
export const bumpEvoCounter = (d: Draft, delta: number): number => {
  const add = Math.max(0, Math.floor(delta));
  if (add <= 0) return d.evoCounter ?? 0;
  const next = (d.evoCounter ?? 0) + add;
  d.evoCounter = next;
  if (next > (d.fightMetrics.evoCounterPeak ?? 0)) {
    d.fightMetrics.evoCounterPeak = next;
  }
  bumpSynergy(d, 'evolutions', add);
  emit(d, 'evo_counter', next, `+${add}`);
  return next;
};

/**
 * Anti-Evo cash-in helper: spend `amount` (or `'all'`) from `d.evoCounter`.
 * Returns the exact amount spent (0 when below `minRequired`).
 */
export const consumeEvoCounter = (
  d: Draft,
  amount: number | 'all',
  minRequired = 1
): number => {
  const cur = Math.max(0, Math.floor(d.evoCounter ?? 0));
  if (cur < minRequired) return 0;
  const want = amount === 'all' ? cur : Math.max(0, Math.floor(amount));
  const spent = Math.min(cur, want);
  if (spent <= 0 || spent < minRequired) return 0;
  d.evoCounter = cur - spent;
  d.fightMetrics.evoCounterSpent = (d.fightMetrics.evoCounterSpent ?? 0) + spent;
  emit(d, 'evo_counter', d.evoCounter, `-${spent}`);
  return spent;
};

/** True whenever Shading is currently active (Shading Surge, self-triggered override, or native 4+ trait shading). */
export const isShadingActiveNow = (d: Pick<RunState, 'surge' | 'shadingOverrideUntilMs' | 'elapsedMs' | 'attributes'>): boolean =>
  Boolean(
    d.surge?.active ||
      (d.shadingOverrideUntilMs !== undefined && d.elapsedMs < d.shadingOverrideUntilMs) ||
      d.attributes.includes('shading')
  );

/** Ensure `d.slotBonusBySource` exists and matches `d.board.length` cleanly. */
export const ensureSlotBonusBySource = (d: Draft): Record<string, number>[] => {
  const n = d.board.length;
  if (!d.slotBonusBySource) {
    d.slotBonusBySource = Array.from({ length: n }, () => ({}));
    return d.slotBonusBySource;
  }
  if (d.slotBonusBySource.length < n) {
    d.slotBonusBySource = [
      ...d.slotBonusBySource,
      ...Array.from({ length: n - d.slotBonusBySource.length }, () => ({})),
    ];
  } else if (d.slotBonusBySource.length > n) {
    d.slotBonusBySource = d.slotBonusBySource.slice(0, n);
  }
  return d.slotBonusBySource;
};

/** Ensure `d.slotBonus` exists and matches `d.board.length` (preserving existing slot bonuses in bounds). */
export const ensureSlotBonus = (d: Draft): number[] => {
  const n = d.board.length;
  ensureSlotBonusBySource(d);
  if (!d.slotBonus) {
    d.slotBonus = Array(n).fill(0);
    return d.slotBonus;
  }
  if (d.slotBonus.length < n) {
    d.slotBonus = [...d.slotBonus, ...Array(n - d.slotBonus.length).fill(0)];
  } else if (d.slotBonus.length > n) {
    d.slotBonus = d.slotBonus.slice(0, n);
  }
  return d.slotBonus;
};

/** Synchronize live gauge synergy nodes (field_size, streaks, holo, max_hearts) with current Draft state. */
export const syncLiveSynergy = (d: Draft) => {
  if (d.board.length < MAX_BOARD) {
    setSynergy(d, 'field_size', Math.max(0, d.board.length - 12));
  } else {
    setSynergy(d, 'field_size', Math.max(d.synergy.field_size, MAX_BOARD - 12));
  }
  if (d.board.length > d.fightMetrics.maxBoardSize) {
    d.fightMetrics.maxBoardSize = d.board.length;
  }
  if (d.board.length < d.fightMetrics.minBoardSize) {
    d.fightMetrics.minBoardSize = d.board.length;
  }
  setSynergy(d, 'streaks', d.cleanStreak + Math.max(0, d.combo - 1));
  const replacing = d.replacing.length > 0 ? new Set(d.replacing) : null;
  const liveHolo = d.board.reduce(
    (n, c) => n + (c.holo && (!replacing || !replacing.has(c.id)) ? 1 : 0),
    0
  );
  setSynergy(d, 'holo', d.fightMetrics.holoCards + liveHolo);
  if (d.maxHearts !== null) {
    setSynergy(d, 'max_hearts', Math.max(d.synergy.max_hearts ?? 0, Math.max(0, d.maxHearts - 3)));
  }
};

// ─── Sources, modifiers & tuning ────────────────────────────────────────────

const sourceInputs = (d: RunState) => ({
  weapons: d.weapons,
  weaponEvolutions: d.weaponEvolutions,
  growth: growthModifiers(d.growth ?? {}),
  boardLength: d.board.length,
  weaponBuilds: d.weaponBuilds,
  blankEvolutionRules: d.blankEvolutionRules,
  weaponSwaps: d.weaponSwaps,
});

export const mods = (d: Draft): Modifiers => (d._mods ??= modifiersOf(sourceInputs(d)));
export const liveRulesBundleOf = (d: Draft): LiveRulesBundle => (d._rulesBundle ??= liveRulesBundle(sourceInputs(d)));
export const liveRulesOf = (d: Draft): KeyedRule[] => (d._rules ??= liveRulesBundleOf(d).rules);
export const blastShieldsOf = (d: Draft) => activeBlastShields(sourceInputs(d));
export const wipeInterceptorsOf = (d: Draft) => activeWipeInterceptors(sourceInputs(d));

const CHANCE_STATS: Record<WeaponTriggerKind, keyof PlayerStats> = {
  explosion: 'explosionChance',
  laser: 'laserChance',
  fire: 'fireSpreadChance',
  ricochet: 'ricochetChance',
  echo: 'echoChance',
  heal: 'healingChance',
  coin: 'coinGainChance',
  time: 'timeGainChance',
  hint: 'hintGainChance',
  growth: 'boardGrowthChance',
};

const CHANCE_STAT_KEYS: readonly (keyof PlayerStats)[] = Object.values(CHANCE_STATS);
const COUNTER_MOD_BY_STAT: Partial<Record<keyof PlayerStats, keyof ReturnType<RunState['foe']['getStatModifiers']>>> = {};
for (const info of Object.values(WEAPON_COUNTERS)) {
  COUNTER_MOD_BY_STAT[info.stat] = info.modifier;
}

export const chanceStatsOf = (stats: PlayerStats): Record<string, number> => {
  const out: Record<string, number> = {};
  for (let i = 0; i < CHANCE_STAT_KEYS.length; i++) {
    const k = CHANCE_STAT_KEYS[i];
    out[k] = stats[k] as number;
  }
  return out;
};

export interface ActiveWeaponCounter {
  type: keyof typeof WEAPON_COUNTERS;
  label: string;
  stat: keyof PlayerStats;
  baseChance: number;
  effectiveChance: number;
  reduction: number;
}

/** Enemy weapon counters currently dampening stats in this wave (for HUD / inspect UI). */
export const activeEnemyCounters = (
  s: Pick<RunState, 'foe' | 'stats' | 'baseChances'>
): ActiveWeaponCounter[] => {
  const statMods = s.foe?.getStatModifiers?.();
  if (!statMods) return [];
  const out: ActiveWeaponCounter[] = [];
  for (const [type, info] of Object.entries(WEAPON_COUNTERS) as [
    keyof typeof WEAPON_COUNTERS,
    (typeof WEAPON_COUNTERS)[keyof typeof WEAPON_COUNTERS],
  ][]) {
    const reduction = statMods[info.modifier];
    if (!reduction) continue;
    out.push({
      type,
      label: info.label,
      stat: info.stat,
      baseChance: s.baseChances[info.stat] ?? 0,
      effectiveChance: (s.stats[info.stat] as number | undefined) ?? 0,
      reduction,
    });
  }
  return out;
};

/** Re-apply live enemy weapon counters (e.g. Kraken's Tentacle Lock) without rebuilding rules/modifiers. */
export const syncEnemyCounters = (d: Draft) => {
  const statMods = d.foe?.getStatModifiers?.();
  let stats = d.stats;
  for (let i = 0; i < CHANCE_STAT_KEYS.length; i++) {
    const key = CHANCE_STAT_KEYS[i];
    let want = Math.round(d.baseChances[key] ?? 0);
    const modKey = COUNTER_MOD_BY_STAT[key];
    if (modKey && statMods && statMods[modKey]) {
      want = applyWeaponCounter(want, statMods[modKey]);
    }
    if (stats[key] !== want) {
      if (stats === d.stats) stats = { ...stats };
      (stats as unknown as Record<string, number>)[key] = want;
    }
  }
  d.stats = stats;
};

/** Re-derive everything that depends on the live sources (call after weapons, evolutions, or wave foe change). */
export const refreshSources = (d: Draft) => {
  d._mods = null;
  d._rules = null;
  d._rulesBundle = null;
  syncEnemyCounters(d);
};

/** Bonus damage carried by newly spawned Power cards (+5 base + permanent `cardPowerBonus` scaling). */
export const powerCardBonusFor = (d?: Draft): number =>
  BASE_RULES.powerCardBonus + Math.max(0, Math.round(d?.fightScaling?.cardPowerBonus ?? 0));

const DEFAULT_TUNING: Record<string, number> = Object.assign({}, ...Object.values(PASSIVE_TUNING));

/** A passive's tuning number with skill-node (and other) deltas applied. */
export const tuning = (d: Draft, key: string): number => (DEFAULT_TUNING[key] ?? 0) + (mods(d).passiveTuning?.[key] ?? 0);

export const hasPassive = (d: Draft, id: PassiveId) => d.passives.includes(id);

/** A passive tuning number for a finished state (HUD, results): base + skill nodes + active evolutions. */
export const passiveTuningOf = (s: RunState, key: string): number =>
  (DEFAULT_TUNING[key] ?? 0) + (modifiersOf(sourceInputs(s)).passiveTuning?.[key] ?? 0);

// ─── Cards ──────────────────────────────────────────────────────────────────

let cardSeq = 0;
const freshCard = (base: Card): Card => ({
  id: `${base.shape}-${base.color}-${base.number}-${base.shading}-${base.background ?? 'w'}-a${++cardSeq}`,
  shape: base.shape,
  color: base.color,
  number: base.number,
  shading: base.shading,
  background: base.background,
  selected: false,
});

/** Strip per-instance state so a card can go back into the deck. */
export const toDeckCard = (c: Card): Card => ({
  id: c.id, shape: c.shape, color: c.color, number: c.number, shading: c.shading, background: c.background, selected: false,
});

const withAttribute = (c: Card, attribute: AttributeName, value: string | number): Card =>
  ({ ...c, [attribute]: value }) as Card;

/**
 * Trick weapons that change what gets dealt (engine/gear.ts has the rest):
 * a wild card, a twin of a card on the board, or a card hidden in fog.
 */
interface DealTricksBatch {
  replacingSlots: ReadonlySet<number>;
  addedWilds: number;
  addedThorns: number;
}

const applySimplifiedTraits = (d: Draft, card: Card): Card => {
  if (!d.simplified) return card;
  let next = withAttribute(card, d.simplified.attribute, d.simplified.value);
  if (d.simplified.also) {
    next = withAttribute(next, d.simplified.also.attribute, d.simplified.also.value);
  }
  return next;
};

const dealTricks = (d: Draft, card: Card, batch?: DealTricksBatch): Card => {
  const m = mods(d);
  const roll = (pct: number | undefined) => (pct ?? 0) > 0 && d._rng.next() * 100 < pct!;
  const isLeavingSlot = (i: number) => Boolean(batch?.replacingSlots.has(i));
  const effectiveWildChance = (m.wildChance ?? 0) + (d.fightScaling?.wildChanceBonus ?? 0);
  const liveWilds =
    d.board.filter((c, i) => !isLeavingSlot(i) && c.isWild).length + (batch?.addedWilds ?? 0);
  if (roll(effectiveWildChance) && liveWilds < 1 + Math.round(m.wildMax ?? 0)) {
    if (batch) batch.addedWilds += 1;
    return {
      ...card,
      isWild: true,
      holo: true,
      holoBy: 'weapon:wild-card',
      ...(m.wildsArriveSticky ? { health: Math.max(card.health ?? 1, 2) } : {}),
    };
  }
  if (roll(m.twinChance)) {
    const originals = d.board.filter(
      (c, i) => !isLeavingSlot(i) && isSelectable(c) && !c.isWild && !c.twinOf && !d.replacing.includes(c.id)
    );
    if (originals.length) {
      const t = d._rng.pick(originals);
      card = { ...card, shape: t.shape, color: t.color, number: t.number, shading: t.shading, background: t.background, twinOf: t.id };
    }
  }
  if (roll(m.decoyChance) && !card.twinOf) {
    // Decoy: a board card with one trait changed. Unmarked on purpose: spotting it is the game.
    // Prefer completing an existing 1-difference pair on the board so the decoy + its original
    // form a genuinely solvable Set even on 4D/5D boards, falling back to a random 1-trait copy.
    const simplifiedAttrs = new Set<AttributeName>();
    if (d.simplified) {
      simplifiedAttrs.add(d.simplified.attribute);
      if (d.simplified.also) simplifiedAttrs.add(d.simplified.also.attribute);
    }
    const mutableAttrs = d.attributes.filter(a => !simplifiedAttrs.has(a));
    const originals = d.board.filter(
      (c, i) => !isLeavingSlot(i) && isSelectable(c) && !c.isWild && !d.replacing.includes(c.id)
    );
    if (originals.length && mutableAttrs.length > 0) {
      let chosen: { orig: Card; attr: AttributeName; value: string | number } | null = null;
      const candidates: { orig: Card; attr: AttributeName; value: string | number }[] = [];
      for (let i = 0; i < originals.length; i++) {
        const a = originals[i];
        for (let j = i + 1; j < originals.length; j++) {
          const b = originals[j];
          let diffAttr: AttributeName | null = null;
          let diffCount = 0;
          for (const attr of d.attributes) {
            const va = attr === 'background' ? a.background ?? 'white' : a[attr];
            const vb = attr === 'background' ? b.background ?? 'white' : b[attr];
            if (va !== vb) {
              diffAttr = attr;
              diffCount++;
              if (diffCount > 1) break;
            }
          }
          if (diffCount === 1 && diffAttr && !simplifiedAttrs.has(diffAttr)) {
            const va = diffAttr === 'background' ? a.background ?? 'white' : a[diffAttr];
            const vb = diffAttr === 'background' ? b.background ?? 'white' : b[diffAttr];
            const third = (ATTRIBUTE_VALUES[diffAttr] as readonly (string | number)[]).find(v => v !== va && v !== vb);
            if (third !== undefined) candidates.push({ orig: a, attr: diffAttr, value: third });
          }
        }
      }
      if (candidates.length > 0) {
        chosen = d._rng.pick(candidates);
      } else {
        const t = d._rng.pick(originals);
        const attribute = d._rng.pick(mutableAttrs);
        const current = attribute === 'background' ? t.background ?? 'white' : t[attribute];
        const value = d._rng.pick((ATTRIBUTE_VALUES[attribute] as readonly (string | number)[]).filter(v => v !== current));
        chosen = { orig: t, attr: attribute, value };
      }
      const { orig: t, attr: attribute, value } = chosen;
      card = { ...card, shape: t.shape, color: t.color, number: t.number, shading: t.shading, background: t.background, [attribute]: value, decoyOf: t.id } as Card;
    }
  }
  if (roll(m.fogChance)) return { ...card, isFaceDown: true, fogFlipAt: d.elapsedMs + FOG_MS, fogBonus: m.fogBonus ?? 0 };
  if (roll(m.curseChance)) return { ...card, locked: true, cursedUntil: d.elapsedMs + TRICK_RULES.curseMs };
  const liveThorns =
    d.board.filter((c, i) => !isLeavingSlot(i) && c.thornAt !== undefined).length + (batch?.addedThorns ?? 0);
  if (roll(m.thornChance) && liveThorns < TRICK_RULES.thornCards) {
    if (batch) batch.addedThorns += 1;
    card = { ...card, thornAt: d.elapsedMs + TRICK_RULES.thornMs + TRICK_RULES.thornMsPerExtraTrait * Math.max(0, d.attributes.length - 3) };
  }
  if (roll(m.fuseChance)) card = { ...card, fuseAt: d.elapsedMs + TRICK_RULES.fuseMs };
  return card;
};

export interface DrawOptions {
  /** Deal the card as-is: the foe doesn't get to turn it into a dud, bomb, etc. */
  skipFoeDrawEffects?: boolean;
}

/**
 * Cards that leave the board go back into the deck at a random place in its
 * lower part, and never among the cards about to take their places.
 */
export const returnToDeck = (d: Draft, cards: readonly Card[]) => {
  if (cards.length === 0) return;
  const returnedIds = new Set(cards.map(c => c.id));
  if (d.burnMults && Object.keys(d.burnMults).length > 0) {
    let changed = false;
    const nextMults: Record<string, number> = {};
    for (const [k, v] of Object.entries(d.burnMults)) {
      if (returnedIds.has(k)) changed = true;
      else nextMults[k] = v;
    }
    if (changed) d.burnMults = nextMults;
  }
  if (d.burnIgnitedBy && Object.keys(d.burnIgnitedBy).length > 0) {
    let changed = false;
    const nextIgn: Record<string, string> = {};
    for (const [k, v] of Object.entries(d.burnIgnitedBy)) {
      if (returnedIds.has(k)) changed = true;
      else nextIgn[k] = v;
    }
    if (changed) d.burnIgnitedBy = nextIgn;
  }
  const deck = ensureMutableDeck(d);
  for (const c of cards) {
    const from = Math.min(deck.length, Math.max(cards.length, Math.ceil(deck.length * DECK_RULES.returnDepth)));
    deck.splice(from + Math.floor(d._rng.next() * (deck.length - from + 1)), 0, toDeckCard(c));
  }
};

/** Take cards out of the deck by position (the top is 0); a deck that runs short is topped up first. */
const takeFromDeck = (d: Draft, positions: readonly number[] = [0]): Card[] => {
  const uniquePositions = [...new Set(positions)];
  const needed = Math.max(positions.length, uniquePositions.length, ...uniquePositions.map(p => p + 1));
  if (d.deck.length < needed) {
    const locks = activeLocksOf(d);
    const inPlay = new Set([...d.board.map(c => c.id), ...d.deck.map(c => c.id)]);
    const fresh = d._rng
      .shuffle(buildDeck(d.level, d.attributes, locks))
      .map(toDeckCard)
      .filter(c => !inPlay.has(c.id));
    d.deck = [...d.deck, ...fresh];
    let topUps = 0;
    while (d.deck.length < needed && topUps < 12) {
      topUps += 1;
      const extra = d._rng
        .shuffle(buildDeck(d.level, d.attributes, locks))
        .map((c, idx) => toDeckCard({ ...c, id: `${c.id}-x${d.eventSeq}-${topUps}-${idx}` }));
      if (extra.length === 0) break;
      d.deck = [...d.deck, ...extra];
    }
  }
  const pickedIndices: number[] = [];
  const pickedSet = new Set<number>();
  for (const p of positions) {
    let idx = p;
    if (idx < 0 || idx >= d.deck.length || pickedSet.has(idx)) {
      idx = d.deck.findIndex((_, i) => !pickedSet.has(i));
    }
    if (idx >= 0) {
      pickedIndices.push(idx);
      pickedSet.add(idx);
    }
  }
  const taken = pickedIndices.map(i => d.deck[i]);
  d.deck = d.deck.filter((_, i) => !pickedSet.has(i));
  return taken;
};

/** Draw one card from the deck top (recycling is handled by the caller). */
export const drawCard = (d: Draft, opts?: DrawOptions): Card => dress(d, takeFromDeck(d)[0], opts);

/** A deck card as it lands on the board: what the level, the fight and the foe do to it on the way. */
const dress = (d: Draft, base: Card, opts?: DrawOptions, batch?: DealTricksBatch): Card => {
  let card = freshCard(base);
  const locks = activeLocksOf(d);
  const overrideShading = d.shadingOverrideUntilMs !== undefined && d.elapsedMs < d.shadingOverrideUntilMs;
  const stormAdded = d.passive.stormAddedAttrs ?? [];
  const activeSurgeTrait = d.surge?.active ? (d.surge.surgeTrait ?? 'shading') : null;

  for (const attr of ['shape', 'color', 'number', 'shading'] as const) {
    const dynamicTemp =
      stormAdded.includes(attr) ||
      activeSurgeTrait === attr ||
      (attr === 'shading' && overrideShading);
    if (dynamicTemp) {
      card = withAttribute(card, attr, d._rng.pick(ATTRIBUTE_VALUES[attr] as readonly (string | number)[]));
    } else if (!d.attributes.includes(attr)) {
      card = withAttribute(card, attr, defaultLockedValue(attr, locks));
    }
  }
  if (stormAdded.includes('background') || (d.attributes.includes('background') && !card.background)) {
    card.background = d._rng.pick(ATTRIBUTE_VALUES.background);
  } else if (!d.attributes.includes('background') && card.background && card.background !== 'white') {
    card.background = 'white';
  }
  card = applySimplifiedTraits(d, card);
  // Storm Jellyfish: gentle Bolt draw bias while Calm (only when shape is active & not simplified)
  const shapeSimplified =
    d.simplified?.attribute === 'shape' || d.simplified?.also?.attribute === 'shape';
  if (hasPassive(d, 'voltaic_storm') && d.passive.stormTier === 0 && d.attributes.includes('shape') && !shapeSimplified && card.shape !== 'squiggle') {
    const boltPct = Math.max(0, tuning(d, 'storm.boltBiasPct'));
    if (boltPct > 0 && d._rng.next() * 100 < boltPct) {
      card = { ...card, shape: 'squiggle' };
    }
  }
  const coinCardChance = d.level.id === '1-4' ? Math.max(BASE_RULES.coinCardChance, 0.16) : BASE_RULES.coinCardChance;
  if (d.features.has('coins') && d.features.has('gear')) {
    const coinRoll = d._rng.next();
    if (coinRoll < coinCardChance) {
      card.bonusMoney = rollCoinCardValue(() => coinRoll / coinCardChance);
    }
  }
  if (d.features.has('power') && d._rng.next() < BASE_RULES.powerCardChance) {
    const pwr = powerCardBonusFor(d);
    card.bonusPoints = pwr;
    card.powerBySource = { natural: BASE_RULES.powerCardBonus };
    const extraPwr = pwr - BASE_RULES.powerCardBonus;
    if (extraPwr > 0) {
      card.powerBySource['bonus:battle_scaling'] = extraPwr;
    }
  }
  const refillExtraPwr = Math.max(0, Math.round(d.fightScaling?.refillCardPowerBonus ?? 0));
  if (refillExtraPwr > 0) {
    card = addCardPower(card, refillExtraPwr, d.fightScaling?.refillCardPowerSource ?? 'bonus:battle_scaling');
  }
  const holoChance = (BASE_RULES.holoCardChance ?? 0.04) + (mods(d).holoChance ?? 0) / 100;
  if (d.features.has('power') && holoChance > 0 && d._rng.next() < holoChance) {
    card.holo = true;
    card.holoBy = 'natural';
  }
  card = applySimplifiedTraits(d, dealTricks(d, card, batch));
  if (opts?.skipFoeDrawEffects) return card;
  return d.foe.onCardDraw(card, d._foeRng.next);
};

/** Say what the foe did to a card that was just dealt into `slot` (call once the card is really on the board). */
export const announceDraw = (d: Draft, card: Card, slot: number) => {
  const at = { slots: [slot] };
  if (card.isDud) emit(d, 'dud', undefined, undefined, at);
  if (card.isFaceDown && card.fogFlipAt === undefined) emit(d, 'face_down', undefined, undefined, at);
  if (card.hasBomb) emit(d, 'bomb', undefined, undefined, at);
  if (card.hasCountdown) emit(d, 'countdown', undefined, undefined, at);
};

export type RefillScope = 'matched_slots' | 'echo_slots' | 'burned_slots' | 'linked_slots' | 'reused_slots' | 'general';

export interface RefillOptions extends DrawOptions {
  /** Don't count toward traps (re-deals) */
  quiet?: boolean;
  /** Semantic source of this refill for scoped `setRefillBias` & `echoRefillBias` */
  scope?: RefillScope;
  /** Optional one-shot extra bias merged on top of standing & queued biases */
  extraBias?: RefillBiasSpec | null;
}

/** Standing banished colors (permanent modifiers + Collector's Album Banish, excluding one-shot queued biases). */
const standingBanishedColors = (d: Draft): Color[] => {
  const out = new Set<Color>();
  const m = mods(d);
  for (const c of m.refillBias?.banishColors ?? []) out.add(c);
  if (m.banishStampedAlbumColors && d.gear.album.length > 0) {
    const cap = Math.min(2, m.banishStampedAlbumColors.maxBanished);
    const colors: Color[] = ['red', 'green', 'purple'];
    for (let i = 0; i < Math.min(cap, d.gear.album.length); i++) {
      out.add(colors[i % colors.length]);
    }
  }
  return [...out];
};

const standingBanishedShapes = (d: Draft): Shape[] => [...new Set(mods(d).refillBias?.banishShapes ?? [])];

/** Canonical trait-availability context for Counter-Parry gating & subtle refill sculpting. */
export const parryAvailabilityContextOf = (d: Draft): ParryAvailabilityContext => {
  const m = mods(d);
  return {
    attributes: d.attributes,
    locks: activeLocksOf(d),
    simplified: d.simplified,
    banishedColors: standingBanishedColors(d),
    banishedShapes: standingBanishedShapes(d),
    forbid123: Boolean(m.refillBias?.forbid123),
  };
};

/** Collect all currently banished colors across standing modifiers, queued bias, and Collector's Album Banish. */
export const effectiveBanishedColors = (d: Draft): Color[] => {
  const out = new Set<Color>(standingBanishedColors(d));
  for (const c of d.refillBias?.bias.banishColors ?? []) out.add(c);
  return [...out];
};

const resolveActiveRefillBias = (
  d: Draft,
  indices: readonly number[],
  linkedSlotSet: ReadonlySet<number>,
  opts?: RefillOptions
): {
  bias: RefillBiasSpec | null;
  targetedBias: RefillBiasSpec | null;
  targetedPositions: Set<number>;
  consumeQueued: boolean;
} => {
  const m = mods(d);
  const scope = opts?.scope ?? 'general';
  let bias: RefillBiasSpec | null = m.refillBias ? { ...m.refillBias } : null;

  // Collector's Album Banish the Commons: banish stamped colors until Album finishes
  if (m.banishStampedAlbumColors && d.gear.album.length > 0) {
    const albumBan = effectiveBanishedColors(d);
    if (albumBan.length > 0) {
      bias = mergeRefillBias(bias, { banishColors: albumBan });
    }
  }

  if (scope === 'echo_slots' && m.echoRefillBias) {
    bias = mergeRefillBias(bias, m.echoRefillBias);
  }

  let consumeQueued = false;
  let targetedBias: RefillBiasSpec | null = null;
  const targetedPositions = new Set<number>();
  const q = d.refillBias;
  if (q) {
    if (q.scope === 'reused_slots') {
      const reused = new Set<number>(d._lastReusedSlots ?? []);
      indices.forEach((slot, pos) => {
        if (reused.has(slot)) targetedPositions.add(pos);
      });
      if (targetedPositions.size > 0) {
        targetedBias = q.bias;
        consumeQueued = true;
      }
    } else if (q.scope === 'linked_slots') {
      const destroyedLinks = new Set<number>([...(d._lastDestroyedLinkSlots ?? []), ...(d.pendingBrokenLinkSlots ?? [])]);
      indices.forEach((slot, pos) => {
        if (linkedSlotSet.has(slot) || destroyedLinks.has(slot)) targetedPositions.add(pos);
      });
      if (targetedPositions.size > 0) {
        targetedBias = q.bias;
        consumeQueued = true;
      }
    } else {
      const matches =
        q.scope === 'next_refill' ||
        (q.scope === 'matched_slots' && (scope === 'matched_slots' || scope === 'general')) ||
        q.scope === scope;
      if (matches) {
        bias = mergeRefillBias(bias, q.bias);
        consumeQueued = true;
      }
    }
  }

  if (opts?.extraBias) {
    bias = mergeRefillBias(bias, opts.extraBias);
  }

  return { bias, targetedBias, targetedPositions, consumeQueued };
};

const attrValue = (c: Card, attr: AttributeName): string | number =>
  attr === 'background' ? c.background ?? 'white' : c[attr];

const completingValue = (a: Card, b: Card, attr: AttributeName): string | number => {
  const va = attrValue(a, attr);
  const vb = attrValue(b, attr);
  if (va === vb) return va;
  return (ATTRIBUTE_VALUES[attr] as readonly (string | number)[]).find(v => v !== va && v !== vb)!;
};

const cardsMatchCounter = (
  cards: readonly Card[],
  attrs: readonly AttributeName[],
  req: ParryRequirement
): boolean => {
  if (cards.length < 3) return false;
  const set = cards.slice(0, 3);
  switch (req.kind) {
    case 'any':
      return true;
    case 'color':
      return set.every(c => c.isWild || c.color === req.color);
    case 'shape':
      return set.every(c => c.isWild || c.shape === req.shape);
    case 'all_different':
      return isAllUniqueMatch(set, attrs as AttributeName[]);
    case 'exact_same': {
      if (attrs.length <= req.count) return false;
      const diff = countDifferentAttributes(set, attrs as AttributeName[]);
      return attrs.length - diff === req.count;
    }
    case 'exact_diff': {
      if (attrs.length < req.count) return false;
      const diff = countDifferentAttributes(set, attrs as AttributeName[]);
      return diff === req.count;
    }
    case 'same_number': {
      if (!attrs.includes('number')) return false;
      const concrete = set.filter(c => !c.isWild);
      return concrete.length <= 1 || concrete.every(c => c.number === concrete[0].number);
    }
    case 'diff_number': {
      if (!attrs.includes('number')) return false;
      const concrete = set.filter(c => !c.isWild);
      return new Set(concrete.map(c => c.number)).size === concrete.length;
    }
  }
};

const candidateHasCounterSet = (
  board: Card[],
  attrs: AttributeName[],
  req: ParryRequirement,
  allowLockedCurse = false
): boolean => {
  const sets = allSets(board, attrs, allowLockedCurse);
  if (req.kind === 'any') return sets.length > 0;
  return sets.some(s => cardsMatchCounter(s, attrs, req));
};

export const clearCardLocks = (card: Card): Card => ({
  ...card,
  isDud: false,
  isFaceDown: false,
  locked: false,
  frozen: undefined,
  fogFlipAt: undefined,
  fogBonus: undefined,
  cursedUntil: undefined,
});

/**
 * Pull a card matching `target` on the deck's traits (or synthesize one cleanly if
 * the deck currently lacks it), ensuring it lands selectable with exact `target` traits.
 */
const placeTargetedCard = (
  d: Draft,
  candidate: Card[],
  slot: number,
  target: Partial<Record<AttributeName, string | number>>,
  opts?: DrawOptions
): Card => {
  const displaced = candidate[slot];
  if (displaced) returnToDeck(d, [displaced]);

  const locks = activeLocksOf(d);
  const deckAttrs = d.surge ? d.level.rules.attributes : d.attributes;
  const deckIdx = d.deck.findIndex(c =>
    deckAttrs.every(attr => target[attr] === undefined || attrValue(c, attr) === target[attr])
  );
  let base: Card;
  if (deckIdx >= 0) {
    base = d.deck[deckIdx];
    ensureMutableDeck(d).splice(deckIdx, 1);
  } else {
    base = {
      id: 'synth',
      shape: (target.shape as Card['shape']) ?? (defaultLockedValue('shape', locks) as Card['shape']),
      color: (target.color as Card['color']) ?? (defaultLockedValue('color', locks) as Card['color']),
      number: (target.number as Card['number']) ?? (defaultLockedValue('number', locks) as Card['number']),
      shading: (target.shading as Card['shading']) ?? (defaultLockedValue('shading', locks) as Card['shading']),
      background: (target.background as Card['background']) ?? 'white',
      selected: false,
    };
  }

  let card = dress(d, base, { ...opts, skipFoeDrawEffects: true });
  for (const attr of d.attributes) {
    if (target[attr] !== undefined) card = withAttribute(card, attr, target[attr]!);
  }
  if (!d.attributes.includes('shading')) {
    card = { ...card, shading: defaultLockedValue('shading', locks) as Card['shading'] };
  }
  const clearedWildHolo = card.isWild && card.holoBy === 'weapon:wild-card';
  card = {
    ...clearCardLocks(card),
    isWild: false,
    ...(clearedWildHolo ? { holo: undefined, holoBy: undefined } : {}),
    twinOf: undefined,
    decoyOf: undefined,
  };
  candidate[slot] = card;
  return card;
};

/**
 * Deterministic zero-deadlock fallback: guarantees `candidate` contains at least one
 * valid Set by pulling/placing the exact completing 3rd card for a selectable pair.
 */
export const ensureBoardHasSet = (
  d: Draft,
  candidate: Card[],
  slots: readonly number[],
  opts?: DrawOptions
): boolean => {
  const allowLockedCurse = canMatchLockedCurse(d);
  const liveCards = () => candidate.filter(c => !d.replacing.includes(c.id));
  if (hasAnySet(liveCards(), d.attributes, allowLockedCurse)) return true;
  const validSlots = slots.filter(i => i >= 0 && i < candidate.length && !d.replacing.includes(candidate[i].id));
  if (validSlots.length === 0 || candidate.length < 3) return false;

  const targetSlot = validSlots[0];
  const partnerSlots = validSlots.slice(1);
  const slotSet = new Set(validSlots);

  const stayingSelectable = candidate
    .map((c, i) => (!slotSet.has(i) && isCardSelectable(c, allowLockedCurse) && !d.replacing.includes(c.id) ? i : -1))
    .filter(i => i >= 0);

  const extraPartners: number[] = [];
  for (const s of partnerSlots) {
    if (isCardSelectable(candidate[s], allowLockedCurse)) {
      extraPartners.push(s);
    } else if (stayingSelectable.length + extraPartners.length < 2) {
      candidate[s] = clearCardLocks(candidate[s]);
      extraPartners.push(s);
    }
  }

  // Heavy-lock / compact-board rescue: if fewer than 2 non-replacing partners are selectable,
  // unlock the minimum locked/face-down/frozen (and as last resort dud) staying cards.
  const extraStaying: number[] = [];
  if (stayingSelectable.length + extraPartners.length < 2) {
    const lockedStaying = candidate
      .map((c, i) =>
        !slotSet.has(i) && !d.replacing.includes(c.id) && !isCardSelectable(c, allowLockedCurse) ? i : -1
      )
      .filter(i => i >= 0)
      .sort((a, b) => Number(Boolean(candidate[a].isDud)) - Number(Boolean(candidate[b].isDud)));
    for (const s of lockedStaying) {
      if (stayingSelectable.length + extraPartners.length + extraStaying.length >= 2) break;
      candidate[s] = clearCardLocks(candidate[s]);
      extraStaying.push(s);
    }
  }

  const pool = [...stayingSelectable, ...extraPartners, ...extraStaying].map(i => candidate[i]);
  if (pool.length < 2) return false;

  if (pool.some(c => c.isWild)) {
    candidate[targetSlot] = clearCardLocks(candidate[targetSlot]);
    return hasAnySet(liveCards(), d.attributes, allowLockedCurse);
  }

  const shuffled = d._rng.shuffle(pool);
  const rawBanColors = new Set<Color>(effectiveBanishedColors(d));
  const banColors = rawBanColors.size < ATTRIBUTE_VALUES.color.length ? rawBanColors : new Set<Color>();
  const rawBanShapes = new Set<Shape>(standingBanishedShapes(d));
  const banShapes = rawBanShapes.size < ATTRIBUTE_VALUES.shape.length ? rawBanShapes : new Set<Shape>();
  const simplifiedMap = new Map<AttributeName, string | number>();
  if (d.simplified) {
    simplifiedMap.set(d.simplified.attribute, d.simplified.value);
    if (d.simplified.also) simplifiedMap.set(d.simplified.also.attribute, d.simplified.also.value);
  }
  const pairAllowed = (a: Card, b: Card): boolean => {
    for (const attr of d.attributes) {
      const comp = completingValue(a, b, attr);
      if (attr === 'color' && banColors.has(comp as Color)) return false;
      if (attr === 'shape' && banShapes.has(comp as Shape)) return false;
      const simp = simplifiedMap.get(attr);
      if (simp !== undefined && comp !== simp) return false;
    }
    return true;
  };
  let pairA = shuffled[0];
  let pairB = shuffled[1];
  let foundAllowed = false;
  let foundDiffFallback = false;
  // Pass 1: prefer pairs with >= 1 differing trait whose completing card honors banishColors/banishShapes/simplified
  outerAllowed: for (let i = 0; i < shuffled.length; i++) {
    for (let j = i + 1; j < shuffled.length; j++) {
      if (!pairAllowed(shuffled[i], shuffled[j])) continue;
      const differs = d.attributes.some(attr => attrValue(shuffled[i], attr) !== attrValue(shuffled[j], attr));
      if (differs) {
        pairA = shuffled[i];
        pairB = shuffled[j];
        foundAllowed = true;
        break outerAllowed;
      } else if (!foundAllowed) {
        pairA = shuffled[i];
        pairB = shuffled[j];
        foundAllowed = true;
      }
    }
  }
  // Pass 2: if every live pair's completion hits a banished color/shape, fall back to any differing pair (solvability > preference)
  if (!foundAllowed) {
    outerAny: for (let i = 0; i < shuffled.length; i++) {
      for (let j = i + 1; j < shuffled.length; j++) {
        if (d.attributes.some(attr => attrValue(shuffled[i], attr) !== attrValue(shuffled[j], attr))) {
          pairA = shuffled[i];
          pairB = shuffled[j];
          foundDiffFallback = true;
          break outerAny;
        }
      }
    }
    void foundDiffFallback;
  }

  const target: Partial<Record<AttributeName, string | number>> = {};
  for (const attr of d.attributes) {
    target[attr] = completingValue(pairA, pairB, attr);
  }
  placeTargetedCard(d, candidate, targetSlot, target, opts);
  return hasAnySet(liveCards(), d.attributes, allowLockedCurse);
};

interface CounterPattern {
  mode: Record<AttributeName, 'same' | 'diff'>;
  pinned: Partial<Record<AttributeName, string | number>>;
}

interface CounterConstraints {
  forced: Map<AttributeName, string | number>;
  allowedColors: readonly Color[];
  allowedShapes: readonly Shape[];
  forbid123: boolean;
  canDiffer: (attr: AttributeName) => boolean;
  allowedValues: (attr: AttributeName) => readonly (string | number)[];
  valueAllowed: (attr: AttributeName, value: string | number) => boolean;
}

const counterConstraintsOf = (d: Draft, attrs: readonly AttributeName[]): CounterConstraints => {
  const active = new Set<AttributeName>(attrs);
  const forced = new Map<AttributeName, string | number>();
  if (d.simplified) {
    if (active.has(d.simplified.attribute)) {
      forced.set(d.simplified.attribute, d.simplified.value);
    }
    if (d.simplified.also && active.has(d.simplified.also.attribute)) {
      forced.set(d.simplified.also.attribute, d.simplified.also.value);
    }
  }
  const banColorSet = new Set<Color>(standingBanishedColors(d));
  const keptColors = ATTRIBUTE_VALUES.color.filter(c => !banColorSet.has(c));
  const allowedColors = keptColors.length > 0 ? keptColors : ATTRIBUTE_VALUES.color;

  const banShapeSet = new Set<Shape>(standingBanishedShapes(d));
  const keptShapes = ATTRIBUTE_VALUES.shape.filter(s => !banShapeSet.has(s));
  const allowedShapes = keptShapes.length > 0 ? keptShapes : ATTRIBUTE_VALUES.shape;

  const forbid123 = Boolean(mods(d).refillBias?.forbid123);

  const canDiffer = (attr: AttributeName): boolean => {
    if (!active.has(attr) || forced.has(attr)) return false;
    if (attr === 'color' && allowedColors.length < ATTRIBUTE_VALUES.color.length) return false;
    if (attr === 'shape' && allowedShapes.length < ATTRIBUTE_VALUES.shape.length) return false;
    if (attr === 'number' && forbid123) return false;
    return true;
  };

  const allowedValues = (attr: AttributeName): readonly (string | number)[] => {
    if (forced.has(attr)) return [forced.get(attr)!];
    if (attr === 'color') return allowedColors;
    if (attr === 'shape') return allowedShapes;
    return ATTRIBUTE_VALUES[attr] as readonly (string | number)[];
  };

  const valueAllowed = (attr: AttributeName, value: string | number): boolean =>
    allowedValues(attr).includes(value);

  return { forced, allowedColors, allowedShapes, forbid123, canDiffer, allowedValues, valueAllowed };
};

const planCounterPattern = (
  d: Draft,
  attrs: readonly AttributeName[],
  req: ParryRequirement,
  constraints: CounterConstraints
): CounterPattern | null => {
  const mode = {} as Record<AttributeName, 'same' | 'diff'>;
  const pinned: Partial<Record<AttributeName, string | number>> = {};
  for (const [k, v] of constraints.forced.entries()) pinned[k] = v;

  const setDefaultOthers = (alreadySet: Set<AttributeName>, needAtLeastOneDiff: boolean) => {
    const rest = attrs.filter(a => !alreadySet.has(a));
    const freeRest = rest.filter(a => constraints.canDiffer(a));
    for (const a of rest) {
      if (!constraints.canDiffer(a)) mode[a] = 'same';
      else mode[a] = d._rng.next() < 0.5 ? 'diff' : 'same';
    }
    if (needAtLeastOneDiff && freeRest.length > 0 && !attrs.some(a => mode[a] === 'diff')) {
      mode[d._rng.pick(freeRest)] = 'diff';
    }
  };

  switch (req.kind) {
    case 'any':
      setDefaultOthers(new Set(), true);
      return { mode, pinned };
    case 'color': {
      if (!constraints.valueAllowed('color', req.color)) return null;
      mode.color = 'same';
      pinned.color = req.color;
      setDefaultOthers(new Set(['color']), true);
      return { mode, pinned };
    }
    case 'shape': {
      if (!constraints.valueAllowed('shape', req.shape)) return null;
      mode.shape = 'same';
      pinned.shape = req.shape;
      setDefaultOthers(new Set(['shape']), true);
      return { mode, pinned };
    }
    case 'same_number': {
      if (!attrs.includes('number')) return null;
      mode.number = 'same';
      setDefaultOthers(new Set(['number']), true);
      return { mode, pinned };
    }
    case 'diff_number': {
      if (!constraints.canDiffer('number')) return null;
      mode.number = 'diff';
      setDefaultOthers(new Set(['number']), false);
      return { mode, pinned };
    }
    case 'all_different': {
      if (attrs.length === 0 || attrs.some(a => !constraints.canDiffer(a))) return null;
      for (const a of attrs) mode[a] = 'diff';
      return { mode, pinned };
    }
    case 'exact_same': {
      if (attrs.length <= req.count) return null;
      const diffNeeded = attrs.length - req.count;
      const diffPool = d._rng.shuffle(attrs.filter(a => constraints.canDiffer(a)));
      if (diffPool.length < diffNeeded) return null;
      const diffSet = new Set<AttributeName>(diffPool.slice(0, diffNeeded));
      for (const a of attrs) mode[a] = diffSet.has(a) ? 'diff' : 'same';
      return { mode, pinned };
    }
    case 'exact_diff': {
      const diffPool = d._rng.shuffle(attrs.filter(a => constraints.canDiffer(a)));
      if (req.count <= 0 || req.count > diffPool.length) return null;
      const diffSet = new Set<AttributeName>(diffPool.slice(0, req.count));
      for (const a of attrs) mode[a] = diffSet.has(a) ? 'diff' : 'same';
      return { mode, pinned };
    }
  }
};

/**
 * Subtle Counter-Parry refill guarantee: during an active specific Counter wind-up,
 * if the live refilled board still has no valid Counter-Set, minimally replace the
 * fewest possible newly dealt card(s) so at least one Counter-Set becomes solvable:
 *  1. 1-card surgical completion pairing existing cards on the board (preferring
 *     distinct staying cards and non-duplicate completions, leaving other refills untouched).
 *  2. 2-card completion anchored on 1 staying card (leaving any 3rd slot untouched).
 *  3. 3-card scattered Counter-Set across shuffled replacement slots when 0 anchors exist.
 *  4. Partial gentle seeding when < 3 slots replaced (e.g. Sticky cards) while keeping >= 1 Set.
 */
const ensureParryCounterOnRefill = (
  d: Draft,
  candidate: Card[],
  slots: readonly number[],
  opts?: DrawOptions
): void => {
  const parry = d.parry;
  if (!parry || parry.phase !== 'windup') return;
  const attrs = d.attributes;
  const req = parry.spec.counter;
  if (req.kind === 'any') return;
  if (!isParryCounterPossible(req, parryAvailabilityContextOf(d))) return;

  const allowLockedCurse = canMatchLockedCurse(d);
  const replacingSet = new Set(d.replacing);
  const liveOf = (board: Card[]) => board.filter(c => !replacingSet.has(c.id));
  if (candidateHasCounterSet(liveOf(candidate), attrs, req, allowLockedCurse)) return;

  const validSlots = slots.filter(i => i >= 0 && i < candidate.length && !replacingSet.has(candidate[i].id));
  if (validSlots.length === 0) return;

  const constraints = counterConstraintsOf(d, attrs);
  const validSlotSet = new Set(validSlots);
  const shuffledSlots = d._rng.shuffle([...validSlots]);

  const cardMatchesReqPin = (c: Card): boolean => {
    if (c.isWild) return true;
    if (req.kind === 'color') return c.color === req.color;
    if (req.kind === 'shape') return c.shape === req.shape;
    return false;
  };
  const cardHasSpecialFlag = (c: Card): boolean =>
    Boolean(c.isDud || c.isFaceDown || c.locked || c.hasBomb || c.hasCountdown || c.snare || c.thornAt !== undefined);
  const slotPriority = (slot: number): number => {
    const c = candidate[slot];
    const matchesPin = cardMatchesReqPin(c);
    const special = cardHasSpecialFlag(c);
    if (!matchesPin && !special) return 0;
    if (!matchesPin) return 1;
    if (!special) return 2;
    return 3;
  };
  const orderedTargetSlots = [...shuffledSlots].sort((a, b) => slotPriority(a) - slotPriority(b));

  const liveKindCounts = new Map<string, number>();
  for (let i = 0; i < candidate.length; i++) {
    const c = candidate[i];
    if (replacingSet.has(c.id) || !isCardSelectable(c, allowLockedCurse) || c.isWild) continue;
    const k = kindOf(c, attrs);
    liveKindCounts.set(k, (liveKindCounts.get(k) ?? 0) + 1);
  }

  // Stage 1A: 1-card surgical completion pairing 2 existing live concrete cards
  for (const targetSlot of orderedTargetSlots) {
    const others = d._rng.shuffle(
      candidate
        .map((c, i) =>
          i !== targetSlot && !replacingSet.has(c.id) && isCardSelectable(c, allowLockedCurse) && !c.isWild
            ? { card: c, index: i }
            : null
        )
        .filter((x): x is { card: Card; index: number } => x !== null)
    );

    let bestTarget: Partial<Record<AttributeName, string | number>> | null = null;
    let bestScore = -1;

    for (let i = 0; i < others.length; i++) {
      for (let j = i + 1; j < others.length; j++) {
        const a = others[i];
        const b = others[j];
        const target: Partial<Record<AttributeName, string | number>> = {};
        let allowed = true;
        for (const attr of attrs) {
          const val = completingValue(a.card, b.card, attr);
          if (!constraints.valueAllowed(attr, val)) {
            allowed = false;
            break;
          }
          target[attr] = val;
        }
        if (!allowed) continue;
        const preview: Card = { ...a.card, ...target, isWild: false } as Card;
        if (!cardsMatchCounter([a.card, b.card, preview], attrs, req)) continue;

        let score = 0;
        if (kindOf(a.card, attrs) !== kindOf(b.card, attrs)) score += 8;
        if ((liveKindCounts.get(kindOf(preview, attrs)) ?? 0) === 0) score += 4;
        if (!validSlotSet.has(a.index)) score += 2;
        if (!validSlotSet.has(b.index)) score += 2;

        if (score > bestScore) {
          bestScore = score;
          bestTarget = target;
          if (score >= 16) break;
        }
      }
      if (bestScore >= 16) break;
    }

    if (bestTarget) {
      placeTargetedCard(d, candidate, targetSlot, bestTarget, opts);
      if (candidateHasCounterSet(liveOf(candidate), attrs, req, allowLockedCurse)) return;
    }
  }

  const pattern = planCounterPattern(d, attrs, req, constraints);
  if (!pattern) return;

  // Stage 1B: 1-card completion pairing a live Wild card + 1 concrete anchor
  const hasLiveWild = candidate.some(
    c => !replacingSet.has(c.id) && isCardSelectable(c, allowLockedCurse) && Boolean(c.isWild)
  );
  if (hasLiveWild) {
    for (const targetSlot of orderedTargetSlots) {
      const wild = candidate.find(
        (c, i) => i !== targetSlot && !replacingSet.has(c.id) && isCardSelectable(c, allowLockedCurse) && Boolean(c.isWild)
      );
      if (!wild) continue;
      const anchors = d._rng.shuffle(
        candidate
          .map((c, i) =>
            i !== targetSlot &&
            !replacingSet.has(c.id) &&
            isCardSelectable(c, allowLockedCurse) &&
            !c.isWild &&
            attrs.every(
              attr =>
                (pattern.pinned[attr] === undefined || attrValue(c, attr) === pattern.pinned[attr]) &&
                (pattern.mode[attr] !== 'same' || constraints.valueAllowed(attr, attrValue(c, attr)))
            )
              ? c
              : null
          )
          .filter((c): c is Card => c !== null)
      );
      for (const a of anchors) {
        const targetB: Partial<Record<AttributeName, string | number>> = {};
        for (const attr of attrs) {
          const va = attrValue(a, attr);
          if (pattern.mode[attr] === 'same') {
            targetB[attr] = va;
          } else {
            const rest = (ATTRIBUTE_VALUES[attr] as readonly (string | number)[]).filter(v => v !== va);
            targetB[attr] = d._rng.pick(rest);
          }
        }
        const previewB: Card = { ...a, ...targetB, isWild: false } as Card;
        if (cardsMatchCounter([wild, a, previewB], attrs, req)) {
          placeTargetedCard(d, candidate, targetSlot, targetB, opts);
          if (candidateHasCounterSet(liveOf(candidate), attrs, req, allowLockedCurse)) return;
        }
      }
    }
  }

  // Stage 2: 2-card completion anchored on 1 existing card (leaves any 3rd slot untouched)
  if (orderedTargetSlots.length >= 2) {
    const slot0 = orderedTargetSlots[0];
    const slot1 = orderedTargetSlots[1];
    const usedTwo = new Set([slot0, slot1]);
    const anchors = d._rng
      .shuffle(
        candidate
          .map((c, i) => {
            if (usedTwo.has(i) || replacingSet.has(c.id) || !isCardSelectable(c, allowLockedCurse) || c.isWild) {
              return null;
            }
            const ok = attrs.every(
              attr =>
                (pattern.pinned[attr] === undefined || attrValue(c, attr) === pattern.pinned[attr]) &&
                (pattern.mode[attr] !== 'same' || constraints.valueAllowed(attr, attrValue(c, attr)))
            );
            return ok ? { card: c, staying: !validSlotSet.has(i) } : null;
          })
          .filter((x): x is { card: Card; staying: boolean } => x !== null)
      )
      .sort((a, b) => Number(b.staying) - Number(a.staying));
    if (anchors.length > 0) {
      const a = anchors[0].card;
      const targetB: Partial<Record<AttributeName, string | number>> = {};
      const targetC: Partial<Record<AttributeName, string | number>> = {};
      for (const attr of attrs) {
        const va = attrValue(a, attr);
        if (pattern.mode[attr] === 'same') {
          targetB[attr] = va;
          targetC[attr] = va;
        } else {
          const rest = (ATTRIBUTE_VALUES[attr] as readonly (string | number)[]).filter(v => v !== va);
          const vb = d._rng.pick(rest);
          const vc = rest.find(v => v !== vb)!;
          targetB[attr] = vb;
          targetC[attr] = vc;
        }
      }
      placeTargetedCard(d, candidate, slot0, targetB, opts);
      placeTargetedCard(d, candidate, slot1, targetC, opts);
      if (candidateHasCounterSet(liveOf(candidate), attrs, req, allowLockedCurse)) return;
    }
  }

  const buildPatternTriple = (): [
    Partial<Record<AttributeName, string | number>>,
    Partial<Record<AttributeName, string | number>>,
    Partial<Record<AttributeName, string | number>>,
  ] => {
    const targets: [
      Partial<Record<AttributeName, string | number>>,
      Partial<Record<AttributeName, string | number>>,
      Partial<Record<AttributeName, string | number>>,
    ] = [{}, {}, {}];
    for (const attr of attrs) {
      if (pattern.mode[attr] === 'same') {
        const v = pattern.pinned[attr] ?? d._rng.pick(constraints.allowedValues(attr));
        targets[0][attr] = v;
        targets[1][attr] = v;
        targets[2][attr] = v;
      } else {
        const vals = d._rng.shuffle([...ATTRIBUTE_VALUES[attr]] as (string | number)[]);
        targets[0][attr] = vals[0];
        targets[1][attr] = vals[1];
        targets[2][attr] = vals[2];
      }
    }
    return targets;
  };

  // Stage 3: 3-card scattered Counter-Set when 0 usable anchors exist
  if (shuffledSlots.length >= 3) {
    const targets = buildPatternTriple();
    placeTargetedCard(d, candidate, shuffledSlots[0], targets[0], opts);
    placeTargetedCard(d, candidate, shuffledSlots[1], targets[1], opts);
    placeTargetedCard(d, candidate, shuffledSlots[2], targets[2], opts);
    if (candidateHasCounterSet(liveOf(candidate), attrs, req, allowLockedCurse)) return;
  }

  // Stage 4: Partial gentle seeding when < 3 slots replaced (e.g. Sticky cards),
  // advancing the board toward color/shape counters without ever breaking solvability.
  if (orderedTargetSlots.length > 0 && orderedTargetSlots.length < 3 && (req.kind === 'color' || req.kind === 'shape')) {
    const targets = buildPatternTriple();
    for (let i = 0; i < orderedTargetSlots.length; i++) {
      const slot = orderedTargetSlots[i];
      if (cardMatchesReqPin(candidate[slot]) && !cardHasSpecialFlag(candidate[slot])) continue;
      const preview = { ...clearCardLocks(candidate[slot]), ...targets[i], isWild: false } as Card;
      const testBoard = candidate.map((c, idx) => (idx === slot ? preview : c));
      if (hasAnySet(liveOf(testBoard), attrs, allowLockedCurse)) {
        placeTargetedCard(d, candidate, slot, targets[i], opts);
      }
    }
  }
};

/**
 * Replace the cards at `indices` with fresh draws. Retries up to 11 times for a
 * natural Set, then falls back to deterministic Set construction so a refill never
 * commits a deadlocked board, and biases refills during specific Counter-Parry
 * wind-ups so a valid Counter-Set is immediately solvable.
 */
export const refill = (d: Draft, rawIndices: number[], opts?: RefillOptions): number[] => {
  let indices = [...new Set(rawIndices)].filter(
    i => Number.isInteger(i) && i >= 0 && i < d.board.length
  );
  if (indices.length === 0) return [];
  const m = mods(d);
  let boardShifted = false;

  // Falling Tiles: surviving cards above emptied slots drop straight down like Tetris;
  // every row a card falls adds temporary Card Power, and fresh cards deal at the top!
  if ((m.fallingPower ?? 0) > 0 && d.board.length > GRID_COLS) {
    const vacatedSet = new Set(indices);
    const nextBoard = [...d.board];
    const topVacated: number[] = [];
    const landedSlots: number[] = [];
    let totalPowerAdded = 0;
    const perRow = m.fallingPower ?? 0;
    const slotPowBonus = m.fallingEmpowersLandedSlots ?? 0;

    for (let col = 0; col < GRID_COLS; col++) {
      const colSlots: number[] = [];
      for (let idx = col; idx < nextBoard.length; idx += GRID_COLS) {
        const c = nextBoard[idx];
        // Never tear a surviving Giant Card's 2×2 footprint across gravity steps
        if (!vacatedSet.has(idx) && (c.isGiant || c.giantHostId)) continue;
        colSlots.push(idx);
      }
      if (colSlots.length === 0) continue;
      const vacatedInCol = colSlots.filter(i => vacatedSet.has(i));
      if (vacatedInCol.length === 0) continue;
      const survivors = colSlots.filter(i => !vacatedSet.has(i));
      const topCount = vacatedInCol.length;
      for (let k = 0; k < topCount; k++) {
        topVacated.push(colSlots[k]);
      }
      for (let k = 0; k < survivors.length; k++) {
        const srcIdx = survivors[k];
        const dstIdx = colSlots[topCount + k];
        const rowsDropped = Math.floor(dstIdx / GRID_COLS) - Math.floor(srcIdx / GRID_COLS);
        let movedCard = d.board[srcIdx];
        if (rowsDropped > 0) {
          const gained = Math.round(rowsDropped * perRow * 10) / 10;
          movedCard = addCardPower(movedCard, gained, 'weapon:falling-tiles');
          totalPowerAdded += gained;
          landedSlots.push(dstIdx);
        }
        nextBoard[dstIdx] = movedCard;
      }
    }
    if (topVacated.length > 0) {
      d.board = nextBoard;
      indices = topVacated.sort((a, b) => a - b);
      boardShifted = true;
      if (landedSlots.length > 0) {
        bumpSynergy(d, 'board_power', Math.max(1, Math.round(totalPowerAdded)));
        if (slotPowBonus > 0) {
          empowerSlotsByIndices(d, landedSlots, slotPowBonus, { sourceRef: 'weapon:falling-tiles' });
        }
        emit(d, 'rule', Math.round(totalPowerAdded), 'Gravity!', { slots: landedSlots });
        enqueue(d, 'trick', undefined, 'gravity');
      }
    }
  }

  const linkedSlotSet = new Set<number>([
    ...d.connections.flatMap(c => [c.positionA, c.positionB]),
    ...d._lastDestroyedLinkSlots,
    ...(d.pendingBrokenLinkSlots ?? []),
  ]);
  const { bias, targetedBias, targetedPositions, consumeQueued } = resolveActiveRefillBias(d, indices, linkedSlotSet, opts);
  const matchedNumber = d._setCtx?.numberValue ?? d._lastMatchedNumber ?? null;

  const allowLockedCurse = canMatchLockedCurse(d);
  const liveOf = (cand: Card[]) => cand.filter(c => !d.replacing.includes(c.id));
  const replacingSlotSet = new Set(indices);
  let candidate: Card[] = d.board;
  for (let attempt = 0; attempt < 12; attempt++) {
    const picks = attempt === 0 && deckCopies(d.level, d.attributes) > 1 ? variedDeal(d.board, indices, d.deck, d.attributes, bias) : null;
    const baseDrawn = picks ? takeFromDeck(d, picks) : indices.map(() => takeFromDeck(d)[0]);
    const batch: DealTricksBatch = { replacingSlots: replacingSlotSet, addedWilds: 0, addedThorns: 0 };
    const rawDrawn = baseDrawn.map(base => dress(d, base, opts, batch));
    let sculpted = bias
      ? sculptRefillCards(rawDrawn, bias, { matchedNumber, attributes: d.attributes, rng: () => d._rng.next() })
      : rawDrawn;
    if (targetedBias && targetedPositions.size > 0) {
      const posList = [...targetedPositions];
      const subCards = posList.map(p => sculpted[p]);
      const sculptedSub = sculptRefillCards(subCards, targetedBias, {
        matchedNumber,
        attributes: d.attributes,
        rng: () => d._rng.next(),
      });
      sculpted = [...sculpted];
      posList.forEach((p, idx) => {
        sculpted[p] = sculptedSub[idx];
      });
    }
    candidate = [...d.board];
    const linkedSameNumAnchor =
      m.linkedRefillSameNumber && d.attributes.includes('number')
        ? (matchedNumber ??
            (() => {
              const firstLinked = indices.find(idx => linkedSlotSet.has(idx));
              return (firstLinked !== undefined ? d.board[firstLinked]?.number : undefined) ?? 1;
            })())
        : null;
    indices.forEach((idx, i) => {
      let c = sculpted[i];
      if (!c || idx < 0 || idx >= candidate.length) return;
      if (linkedSlotSet.has(idx)) {
        if (m.linkedRefillStickyMarked) {
          c = {
            ...c,
            health: Math.max(c.health ?? 1, 2),
            wasSticky: undefined,
            bounty: (c.bounty ?? 0) + m.linkedRefillStickyMarked.bounty,
            markedBy: c.markedBy ?? 'weapon:web-weaver',
          };
        }
        if (m.linkedRefillSameNumber && linkedSameNumAnchor !== null) {
          c = { ...c, number: linkedSameNumAnchor };
        }
      }
      // Enforce Clarity Lens (`d.simplified`) AFTER refill sculpting & linked overrides so biased refills never break simplification
      candidate[idx] = applySimplifiedTraits(d, c);
    });
    if (hasAnySet(liveOf(candidate), d.attributes, allowLockedCurse) || attempt === 11) {
      break;
    }
    // Return unmutated base cards to deck so dressed traits/modifiers never pollute d.deck
    returnToDeck(d, baseDrawn);
  }
  if (!hasAnySet(liveOf(candidate), d.attributes, allowLockedCurse)) {
    ensureBoardHasSet(d, candidate, indices, opts);
  }
  if (d.openingTutorial && (d.openingTutorial.phase !== 'weapon' || d.openingTutorial.forceNextBlast)) {
    candidate = ensureTutorialPatternOnBoard(candidate, indices, d.attributes, d.openingTutorial, d._rng);
  }
  ensureParryCounterOnRefill(d, candidate, indices, opts);
  if (!hasAnySet(liveOf(candidate), d.attributes, allowLockedCurse)) {
    ensureBoardHasSet(d, candidate, indices, opts);
  }
  const refilledIds = new Set(indices.map(idx => candidate[idx]?.id).filter((id): id is string => Boolean(id)));
  d.board = candidate;
  if (d.replacing.length > 0) {
    const liveBoardIds = new Set(d.board.map(c => c.id));
    if (d.replacing.some(id => !liveBoardIds.has(id))) {
      d.replacing = d.replacing.filter(id => liveBoardIds.has(id));
    }
  }

  // Linked Same-Number Chamber: grant permanent slotBonus on refilled linked slots (slot-indexed, pre-sort)
  if (m.linkedRefillSameNumber && m.linkedRefillSameNumber.slotBonus > 0) {
    const linkedRefilled = indices.filter(idx => linkedSlotSet.has(idx));
    if (linkedRefilled.length > 0) {
      empowerSlotsByIndices(d, linkedRefilled, m.linkedRefillSameNumber.slotBonus);
    }
  }
  if (d.pendingBrokenLinkSlots && d.pendingBrokenLinkSlots.length > 0) {
    const refilledSet = new Set(indices);
    const remaining = d.pendingBrokenLinkSlots.filter(s => !refilledSet.has(s));
    d.pendingBrokenLinkSlots = remaining.length > 0 ? remaining : undefined;
  }

  // Neat Freak: keep the board neatly sorted by Color → Shape → Number → Shading after every refill
  let finalIndices = indices;
  if ((m.neatClusterPct ?? 0) > 0 && d.board.length > 1) {
    sortBoardNeatly(d);
    boardShifted = true;
    finalIndices = d.board.map((c, idx) => (refilledIds.has(c.id) ? idx : -1)).filter(idx => idx >= 0);
  }
  if (boardShifted) {
    syncTraps(d);
  }

  if (consumeQueued) {
    d.refillBias = null;
  }

  // Twin Links: newly dealt Twin cards automatically link with their partner slot (using live post-sort slots)
  if (m.twinAutoLink) {
    for (const idx of finalIndices) {
      const c = d.board[idx];
      if (!c?.twinOf) continue;
      const partnerIdx = d.board.findIndex(x => x.id === c.twinOf);
      if (partnerIdx >= 0 && partnerIdx !== idx && !arePositionsConnected(d.connections, idx, partnerIdx)) {
        addConnection(d, idx, partnerIdx, 'weapon:twin-seed');
      }
    }
  }

  syncLiveSynergy(d);
  if (!opts?.skipFoeDrawEffects) finalIndices.forEach(idx => announceDraw(d, d.board[idx], idx));
  if (!opts?.quiet) {
    countHazardRefills(d, finalIndices);
  }
  return finalIndices;
};

/** Neat Freak canonical board sort: groups cards by Color → Shape → Number → Shading while keeping Giant Card footprints intact. */
const COLOR_ORDER: Record<string, number> = { red: 0, green: 1, purple: 2 };
const SHAPE_ORDER: Record<string, number> = { oval: 0, diamond: 1, squiggle: 2 };
const SHADING_ORDER: Record<string, number> = { solid: 0, striped: 1, open: 2 };

export const sortBoardNeatly = (d: Draft) => {
  const replacing = d.replacing.length > 0 ? new Set(d.replacing) : null;
  const movableSlots: number[] = [];
  const movableCards: Card[] = [];
  for (let i = 0; i < d.board.length; i++) {
    const c = d.board[i];
    if (c.isGiant || c.giantHostId || replacing?.has(c.id)) continue;
    movableSlots.push(i);
    movableCards.push(c);
  }
  if (movableCards.length <= 1) return;
  movableCards.sort((a, b) => {
    const dc = (COLOR_ORDER[a.color] ?? 9) - (COLOR_ORDER[b.color] ?? 9);
    if (dc !== 0) return dc;
    const ds = (SHAPE_ORDER[a.shape] ?? 9) - (SHAPE_ORDER[b.shape] ?? 9);
    if (ds !== 0) return ds;
    const dn = a.number - b.number;
    if (dn !== 0) return dn;
    return (SHADING_ORDER[a.shading] ?? 9) - (SHADING_ORDER[b.shading] ?? 9);
  });
  let changed = false;
  for (let k = 0; k < movableSlots.length; k++) {
    if (d.board[movableSlots[k]] !== movableCards[k]) {
      changed = true;
      break;
    }
  }
  if (!changed) return;
  const next = [...d.board];
  for (let k = 0; k < movableSlots.length; k++) {
    next[movableSlots[k]] = movableCards[k];
  }
  d.board = next;
};

/** Put cards back in the deck and refill their slots (expanding any Giant Card anchor to include its 3 shadow slots). */
export const recycle = (d: Draft, indices: number[], opts?: RefillOptions) => {
  const expanded = new Set<number>();
  const giantHostIds = new Set<string>();
  for (const i of indices) {
    if (i >= 0 && i < d.board.length && d.board[i] != null) {
      expanded.add(i);
      if (d.board[i].isGiant) giantHostIds.add(d.board[i].id);
    }
  }
  if (giantHostIds.size > 0) {
    for (let j = 0; j < d.board.length; j++) {
      if (d.board[j]?.giantHostId && giantHostIds.has(d.board[j].giantHostId!)) {
        expanded.add(j);
      }
    }
  }
  const valid = [...expanded].sort((a, b) => a - b);
  if (valid.length === 0) return;
  returnToDeck(d, valid.map(i => d.board[i]));
  refill(d, valid, opts);
};

export const updateCards = (d: Draft, indices: Iterable<number>, change: (c: Card) => Card) => {
  const set = new Set(indices);
  if (set.size === 0) return;
  d.board = d.board.map((c, i) => (set.has(i) ? change(c) : c));
};

const isReplacing = (d: Draft, c: Card) => d.replacing.includes(c.id);

/** Cards a rule may touch: anything currently on the board, not mid-replacement, and not a Giant Card shadow slot. */
export const touchable = (d: Draft, i: number): boolean => {
  const c = d.board[i];
  return !!c && !c.giantHostId && !isReplacing(d, c);
};

// ─── Combat primitives ──────────────────────────────────────────────────────

export const foeMultiplier = (d: Draft) => d.foe.getStatModifiers().pointsMultiplier || 1;

export interface DealDamageOptions {
  /** Bypass unified trait-count multiplier scaling (only for explicitly raw damage). */
  raw?: boolean;
  /** Caller already applied `dimensionMultiplier(d)` (e.g. primary Set hit in `applyMatch`). */
  alreadyDimensionScaled?: boolean;
}

export const dealDamage = (d: Draft, amount: number, opts?: DealDamageOptions): number => {
  const dimScale = opts?.raw || opts?.alreadyDimensionScaled ? 1 : matchDimensionMultiplier(d, Boolean(d._setCtx?.hinted));
  const dmg = Math.max(0, Math.round(amount * dimScale));
  if (d.level.rules.sandbox) {
    d.totalDamage += dmg;
    return dmg;
  }
  const minHp = tutorialHpFloor(d.openingTutorial, d.foeMaxHp);
  const hpBefore = d.foeHp;
  if (minHp <= 0 && hpBefore > 0 && dmg > hpBefore) {
    const overkill = dmg - hpBefore;
    d.overkillDamage = Math.max(d.overkillDamage, overkill);
    d.fightMetrics.maxOverkill = Math.max(d.fightMetrics.maxOverkill, overkill);
  }
  d.foeHp = Math.max(minHp, d.foeHp - dmg);
  d.totalDamage += dmg;
  return dmg;
};

/**
 * Fold a synchronous Set-triggered flat damage bonus (`rawBase` BEFORE multipliers)
 * directly into the active Set's `BASE` bucket (primary manual Set OR Echo Set),
 * applying only the exact incremental damage delta so `Math.round(newBaseFlat * totalMult)` is exact.
 */
export const foldSetRuleDamage = (
  d: Draft,
  rawBase: number,
  item: FoldedRuleItem,
  targetFold?: SetDamageFold | null
): number => {
  const fold = targetFold ?? d._setCtx?.fold ?? d._setFold;
  if (!fold || rawBase <= 0) return 0;
  const nextBaseFlat = fold.baseFlat + rawBase;
  const nextTotal = Math.max(0, Math.round(nextBaseFlat * fold.totalMult));
  const delta = Math.max(0, nextTotal - fold.dealtSoFar);

  fold.baseFlat = nextBaseFlat;
  fold.dealtSoFar = nextTotal;

  if (delta > 0) {
    if (d.level.rules.sandbox) {
      d.totalDamage += delta;
    } else {
      const minHp = tutorialHpFloor(d.openingTutorial, d.foeMaxHp);
      d.foeHp = Math.max(minHp, d.foeHp - delta);
      d.totalDamage += delta;
      if (minHp === 0 && fold.hpBeforeSet > 0 && nextTotal > fold.hpBeforeSet) {
        const totalOverkill = nextTotal - fold.hpBeforeSet;
        const extraOverkill = totalOverkill - fold.overkillCredited;
        if (extraOverkill > 0) {
          fold.overkillCredited = totalOverkill;
          d.overkillDamage = Math.max(d.overkillDamage, totalOverkill);
          d.fightMetrics.maxOverkill = Math.max(d.fightMetrics.maxOverkill, totalOverkill);
        }
      }
    }
  }

  const primaryEv = d.events.find(e => e.id === fold.primaryEventId);
  if (primaryEv) primaryEv.amount = nextTotal;
  const primaryLine = d._lines[fold.primaryLineIdx];
  if (primaryLine) primaryLine.amount = nextTotal;

  if (fold.isPrimary && d._logSet) {
    const flatItems = d._logSet.flatItems ? [...d._logSet.flatItems] : [];
    const rounded = Math.round(rawBase * 10) / 10;
    flatItems.push({
      label: item.label,
      amount: rounded,
      ...(item.note ? { note: item.note } : {}),
      ...(item.sourceRef ? { sourceRef: item.sourceRef } : {}),
      ...(item.scalingTier ? { scalingTier: item.scalingTier } : {}),
      ...(item.causedByEvoId ? { causedByEvoId: item.causedByEvoId } : {}),
    });
    d._logSet.flatItems = flatItems;
    d._logSet.flatBonus = Math.round((d._logSet.flatBonus + rawBase) * 10) / 10;
    d._logSet.baseDamageBeforeMult = Math.round(nextBaseFlat * 10) / 10;
    d._logSet.hit = nextTotal;
  }

  return delta;
};

export const addCoins = (d: Draft, base: number) => {
  if (!d.features.has('coins') || base <= 0) return;
  const reliefMult = d.relief?.coinMultiplier ?? 1;
  const amount = Math.max(1, Math.round(base * d.level.coinMultiplier * (1 + d.coinBonusPercent / 100) * reliefMult));
  const prevEarned = d.coinsEarnedThisFight ?? 0;
  const nextEarned = prevEarned + amount;
  d.coins += amount;
  d.coinsEarnedThisFight = nextEarned;
  bumpSynergy(d, 'coins', amount);
  emit(d, 'coins', amount);
  enqueue(d, 'coinsEarnedMilestone', undefined, undefined, { prevCoins: prevEarned, nextCoins: nextEarned });
  if (d.features.has('hints')) {
    for (const bw of rollBridges(d, 'onCoinGain')) {
      if (bw.bridgeEffect?.effect === 'gainHint') {
        addHints(d, bw.bridgeEffect.amount ?? 1);
        recordWeaponEffectTriggered(d, 'hint');
        enqueue(d, 'weapon', 'hint');
        notifyBridgeTriggered(d, bw);
      }
    }
  }
};

/** Cap overheal-sourced `healed` events per action so full-HP heal→destroy loops can't snowball unboundedly. */
export const MAX_OVERHEAL_TRIGGERS_PER_ACTION = 1;

export const heal = (d: Draft, rawAmount: number | 'full'): boolean => {
  if (d.hearts === null || d.maxHearts === null) return false;
  const amount = rawAmount === 'full' ? Math.max(1, d.maxHearts - d.hearts) : rawAmount;
  if (amount <= 0) return false;
  if (mods(d).blockHealing || d.activeChallengeModifier?.noHealing) {
    emit(d, 'rule', undefined, d.activeChallengeModifier?.noHealing ? 'Cursed Wounds!' : 'Heal blocked');
    enqueue(d, 'healBlocked');
    return false;
  }
  const before = d.hearts;
  d.hearts = Math.min(d.maxHearts, d.hearts + amount);
  const restored = d.hearts - before;
  if (restored > 0) {
    d.fightMetrics.heals += restored;
    bumpSynergy(d, 'vitality', restored);
    emit(d, 'heal', restored);
    enqueue(d, 'healed');
    notifyEvoEvent(d, { on: 'resource', action: 'healed' });
    return true;
  }
  // Overheal counts as healed too so Phoenix/Mending/Life/Soul Harvest rules work at full HP
  if (d._overheals < MAX_OVERHEAL_TRIGGERS_PER_ACTION) {
    d._overheals += 1;
    d.fightMetrics.heals += 1;
    d.fightMetrics.overheals += 1;
    bumpSynergy(d, 'vitality', 1);
    enqueue(d, 'healed');
    enqueue(d, 'overheal');
    notifyEvoEvent(d, { on: 'resource', action: 'healed' });
    return true;
  }
  return false;
};

/** Effective weapons for bridge rolling (includes Understudy right-neighbor copy under Tight Stage). */
const bridgeWeaponsOf = (d: Draft): readonly Weapon[] => {
  if (mods(d).understudyCopyBothWhenCompact && d.board.length < 12) {
    const extras = understudyRightCopies(d.weapons, d.weaponBuilds);
    if (extras.length > 0) return [...d.weapons, ...extras];
  }
  return d.weapons;
};

export const notifyBridgeTriggered = (d: Draft, bw: Weapon) => {
  const idx = d.weapons.indexOf(bw);
  const wid = idx >= 0 ? effectiveWeaponIdAt(d.weapons, idx) : bw.id;
  if (wid && wid !== UNDERSTUDY_ID) notifyEvoEvent(d, { on: 'own', weaponId: wid });
};

export const rollBridges = (d: Draft, trigger: BridgeTriggerType): Weapon[] => {
  const hintBonus = trigger === 'onCoinGain' ? (d.fightScaling?.hintBridgeChanceBonus ?? 0) : 0;
  return bridgeWeaponsOf(d).filter(w => {
    if (w.specialEffect !== 'bridge' || w.bridgeEffect?.trigger !== trigger) return false;
    const chance = w.bridgeEffect.chance + (w.bridgeEffect.effect === 'gainHint' ? hintBonus : 0);
    return d._rng.next() * 100 < chance;
  });
};

// ─── Unified Overshield (D2) & Panda Last Stand ─────────────────────────────

export const totalShields = (d: Pick<RunState, 'shields' | 'waveShields'>): number =>
  Math.max(0, d.shields ?? 0) + Math.max(0, d.waveShields ?? 0);

/** Panda (`last_stand`): standing 2× damage multiplier while at exactly 1 heart. */
export const lastStandMultiplier = (d: Draft): number =>
  hasPassive(d, 'last_stand') && d.hearts === 1
    ? Math.max(1, tuning(d, 'lastStand.multiplier') || 2)
    : 1;

/** Grant persistent (`fight`, capped at MAX_SHIELDS = 5) or wave-expiring (`wave`) Overshield(s). */
export const addShields = (d: Draft, amount: number, scope: 'fight' | 'wave' = 'fight'): number => {
  if (d.activeChallengeModifier?.noHealing) return 0;
  const count = Math.round(amount);
  if (count <= 0) return 0;
  let added = 0;
  if (scope === 'wave') {
    const cur = Math.max(0, d.waveShields ?? 0);
    const next = Math.min(MAX_SHIELDS, cur + count);
    added = next - cur;
    d.waveShields = next;
  } else {
    const cur = Math.max(0, d.shields ?? 0);
    const next = Math.min(MAX_SHIELDS, cur + count);
    added = next - cur;
    d.shields = next;
  }
  if (added <= 0) return 0;
  bumpSynergy(d, 'shields', added);
  emit(d, 'shield_gained', added);
  for (let k = 0; k < added; k++) enqueue(d, 'shieldGained');
  return added;
};

/** Spend/shatter `amount` Overshields voluntarily (`forfeitShield` anti-Shield tradeoff). Consumes `waveShields` first. */
export const forfeitShields = (d: Draft, amount: number): number => {
  let need = Math.round(amount);
  if (need <= 0) return 0;
  let taken = 0;
  if ((d.waveShields ?? 0) > 0 && need > 0) {
    const useWave = Math.min(d.waveShields, need);
    d.waveShields -= useWave;
    need -= useWave;
    taken += useWave;
  }
  if ((d.shields ?? 0) > 0 && need > 0) {
    const usePerm = Math.min(d.shields, need);
    d.shields -= usePerm;
    need -= usePerm;
    taken += usePerm;
  }
  if (taken > 0) {
    emit(d, 'shield_blocked', totalShields(d), 'Shield Spent!');
  }
  return taken;
};

/** Absorb 1 incoming heart loss with an Overshield (`waveShields` BEFORE persistent `shields`). */
export const consumeShieldHit = (d: Draft): boolean => {
  if ((d.waveShields ?? 0) > 0) {
    d.waveShields -= 1;
  } else if ((d.shields ?? 0) > 0) {
    d.shields -= 1;
  } else {
    return false;
  }
  bumpSynergy(d, 'shields', 1);
  emit(d, 'shield_blocked', totalShields(d));
  enqueue(d, 'shieldBlocked');
  return true;
};

export type HurtOptions =
  | HeartLossSource
  | {
      bypassShield?: boolean;
      source?: HeartLossSource;
      slots?: number[];
      cards?: (Card | null)[];
    };

export const hurt = (d: Draft, amount: number, sourceOrOpts?: HurtOptions) => {
  if (d.hearts === null || amount <= 0) return;
  const opts = typeof sourceOrOpts === 'object' && sourceOrOpts !== null ? sourceOrOpts : undefined;
  const source: HeartLossSource = typeof sourceOrOpts === 'string' ? sourceOrOpts : (opts?.source ?? 'foe');
  let remaining = amount;
  if (!opts?.bypassShield) {
    while (remaining > 0 && totalShields(d) > 0) {
      consumeShieldHit(d);
      remaining -= 1;
    }
  }
  if (remaining <= 0) return;
  d.hearts = Math.max(0, d.hearts - remaining);
  d.roundStats.damageReceived += remaining;
  d.fightMetrics.heartsLost += remaining;
  if (!d._fmHeartLossesBySourceCloned) {
    d.fightMetrics.heartLossesBySource = { ...(d.fightMetrics.heartLossesBySource ?? {}) };
    d._fmHeartLossesBySourceCloned = true;
  }
  d.fightMetrics.heartLossesBySource![source] = (d.fightMetrics.heartLossesBySource![source] ?? 0) + remaining;
  const place: EventPlace | undefined =
    opts?.slots || opts?.cards
      ? {
          ...(opts.slots ? { slots: opts.slots } : {}),
          ...(opts.cards ? { cards: opts.cards } : {}),
        }
      : undefined;
  emit(d, 'hurt', remaining, source, place);
  enqueue(d, 'hurt');
  if (d.hearts === 0 && d.passive.nineLivesLeft > 0) {
    d.passive.nineLivesLeft -= 1;
    d.hearts = 1;
    bumpSynergy(d, 'vitality', 1);
    emit(d, 'nine_lives', d.passive.nineLivesLeft);
    enqueue(d, 'nineLives');
  }
  if (d.hearts === 1) signalGrowth(d, { on: 'feat', name: 'lastHeart' });
  if (d.hearts > 0) {
    const standaloneMult = !d._setCtx ? lastStandMultiplier(d) : 1;
    const prevSetMult = d._setMultiplier;
    if (standaloneMult > 1) d._setMultiplier = prevSetMult * standaloneMult;
    try {
      for (const w of rollBridges(d, 'onHealthLoss')) {
        if (w.bridgeEffect?.effect === 'explosion') {
          const hit = destroyCards(d, areaIndices(d, { shape: 'random', count: 4 }), 'explosion');
          if (hit > 0) {
            enqueue(d, 'weapon', 'explosion');
            notifyBridgeTriggered(d, w);
          }
        }
      }
    } finally {
      if (standaloneMult > 1) d._setMultiplier = prevSetMult;
    }
  }
};

/**
 * Add seconds to the clock (timed fights up to `timeCap` & `timeBank`), OR on untimed
 * move-limited fights (`d.timeLeft === null`) convert time gained into Time Surge bonus
 * base damage (`+round(sec * 2)`). Always bumps `synergy.time` and rolls Temporal Rift
 * (`onTimeGain`) canonically unless `noRiftRetrigger` is set.
 */
export const addTime = (
  d: Draft,
  seconds: number,
  capOrOpts?: number | null | { cap?: number | null; noRiftRetrigger?: boolean }
): number => {
  if (seconds === 0) return 0;
  const isObj = typeof capOrOpts === 'object' && capOrOpts !== null;
  const cap = isObj ? (capOrOpts.cap !== undefined ? capOrOpts.cap : d.timeCap) : (capOrOpts !== undefined ? capOrOpts : d.timeCap);
  const noRift = Boolean((isObj && capOrOpts.noRiftRetrigger) || d._noRiftRetrigger || d._setCtx?.noRiftRetrigger);

  const rollTemporalRift = () => {
    if (noRift || d._riftEchoedThisAction || d.status !== 'playing' || d._echoDepth >= 2) return;
    for (const bw of rollBridges(d, 'onTimeGain')) {
      if (bw.bridgeEffect?.effect === 'triggerEcho') {
        if (
          d._hooks.autoSet(d, {
            source: 'weapon:temporal-rift',
            priority: mods(d).echoPriority,
            noRiftRetrigger: true,
          })
        ) {
          d._riftEchoedThisAction = true;
          notifyBridgeTriggered(d, bw);
          break;
        }
      }
    }
  };

  if (d.timeLeft === null) {
    if (seconds <= 0) return 0;
    const dmgBonus = Math.round(seconds * 2);
    bumpSynergy(d, 'time', Math.max(1, Math.round(seconds)));
    if (dmgBonus > 0) {
      if (d._setCtx?.fold) {
        foldSetRuleDamage(
          d,
          dmgBonus,
          { label: 'Time Surge', note: 'untimed Time conversion', sourceRef: 'bonus:time_surge' },
          d._setCtx.fold
        );
      } else {
        d.nextSetBonusDamage = (d.nextSetBonusDamage ?? 0) + dmgBonus;
      }
    }
    emit(d, 'time_gain', Math.round(seconds * 10) / 10, 'Time Surge');
    rollTemporalRift();
    return seconds;
  }

  const before = d.timeLeft;
  const banked = typeof d.timeBank === 'number';
  const allowed = seconds > 0 && banked ? Math.min(seconds, d.timeBank!) : seconds;
  d.timeLeft = Math.max(0, cap === null ? d.timeLeft + allowed : Math.min(Math.max(cap, d.timeLeft), d.timeLeft + allowed));
  const gained = d.timeLeft - before;
  // Overflow at clock cap (e.g. Time Drop / Temporal Rift firing while clock is full):
  // convert excess seconds cleanly into Time Surge bonus damage so procs are never wasted!
  const capOverflow = seconds > 0 && cap !== null ? Math.max(0, allowed - Math.max(0, gained)) : 0;
  if (gained > 0 || capOverflow > 0) {
    if (banked && gained > 0) d.timeBank = Math.max(0, d.timeBank! - gained);
    if (gained > 0) {
      d.fightMetrics.timeGainedSec = Math.round((d.fightMetrics.timeGainedSec + gained) * 10) / 10;
    }
    if (capOverflow > 0) {
      const overflowDmg = Math.round(capOverflow * 2);
      if (overflowDmg > 0) {
        if (d._setCtx?.fold) {
          foldSetRuleDamage(
            d,
            overflowDmg,
            { label: 'Time Surge', note: 'clock-cap overflow conversion', sourceRef: 'bonus:time_surge' },
            d._setCtx.fold
          );
        } else {
          d.nextSetBonusDamage = (d.nextSetBonusDamage ?? 0) + overflowDmg;
        }
      }
    }
    const effectiveTotal = Math.max(0, gained) + capOverflow;
    bumpSynergy(d, 'time', Math.max(1, Math.round(effectiveTotal)));
    emit(
      d,
      'time_gain',
      Math.round(effectiveTotal * 10) / 10,
      gained <= 0 && capOverflow > 0 ? 'Time Surge' : undefined
    );
    rollTemporalRift();
  } else if (seconds < 0 && d.timeLeft < before) {
    bumpSynergy(d, 'time', Math.max(1, Math.round(before - d.timeLeft)));
  }
  return Math.max(0, gained + capOverflow);
};

export const addHints = (d: Draft, n: number) => {
  if (!d.features.has('hints') || n <= 0) return;
  const cap = Math.max(1, d.stats.maxHints, d.stats.hints);
  const nextHints = Math.min(cap, d.stats.hints + n);
  const gained = nextHints - d.stats.hints;
  if (gained <= 0) return;
  d.stats = { ...d.stats, hints: nextHints };
  bumpSynergy(d, 'hints', gained);
  emit(d, 'hint', gained);
  enqueue(d, 'hintGained');
};

/**
 * Shared Fog Lantern lift helper (`tickGear`, `advanceTricks`, `redeal`, `smoke-bomb`):
 * reveals face-down Fog cards while preserving `fogBonus`, `fogHolo`, and `fogFlipBlue`,
 * records `_lastEventSlots`, bumps `hazards`, and emits `fogFlipped` unless `silent`.
 */
export const liftFogSlots = (
  d: Draft,
  rawSlots: readonly number[],
  opts?: { silent?: boolean }
): number[] => {
  const slots = [...new Set(rawSlots)].filter(
    i => i >= 0 && i < d.board.length && touchable(d, i) && d.board[i]?.isFaceDown
  );
  if (slots.length === 0) return [];
  const m = mods(d);
  for (const slot of slots) {
    const cardId = d.board[slot]?.id;
    if (cardId) d.ruleState[`__fogFlipped:${cardId}`] = { times: [d.elapsedMs] };
  }
  updateCards(d, slots, c => {
    const { fogFlipAt: _at, fogBonus, ...rest } = c;
    const bonus = Math.round(fogBonus ?? 0);
    let next: Card = {
      ...rest,
      isFaceDown: false,
      ...(m.fogFlipBlue ? { color: 'green' as const } : {}),
    };
    if (bonus > 0) next = addCardPower(next, bonus, 'weapon:fog-lantern');
    if (m.fogHolo) next = stampCardHolo(next, 'weapon:fog-lantern');
    return next;
  });
  d._lastEventSlots = slots;
  d._lastTriggerSlot = slots[0];
  bumpSynergy(d, 'hazards', slots.length);
  if (m.fogHolo) syncLiveSynergy(d);
  if (!opts?.silent) {
    emit(d, 'rule', slots.length, 'The fog lifts', { slots });
    enqueue(d, 'trick', undefined, 'fog');
    enqueue(d, 'fogFlipped');
  }
  return slots;
};

/** Add `count` random Marks onto selectable board cards (stacking up to `MAX_CARD_MARKS = 5` Marks per card). */
export const markCards = (d: Draft, count: number, sourceOverride?: string): number => {
  if (count <= 0) return 0;
  const markSource = sourceOverride ?? currentProvenanceSource(d, 'natural');
  const addedBySlot = new Map<number, number>();
  let placed = 0;
  let lastPicked: number | null = null;
  for (let k = 0; k < count; k++) {
    const eligible = d.board
      .map((c, i) => {
        if (!touchable(d, i) || !isSelectable(c)) return -1;
        const projected = cardMarkCount(c, d.gear.bounty) + (addedBySlot.get(i) ?? 0);
        return projected < MAX_CARD_MARKS ? i : -1;
      })
      .filter(i => i >= 0);
    if (eligible.length === 0) break;
    const pick = d._rng.pick(eligible);
    addedBySlot.set(pick, (addedBySlot.get(pick) ?? 0) + 1);
    lastPicked = pick;
    placed += 1;
  }
  if (placed === 0) return 0;
  const touchedSlots = [...addedBySlot.keys()];
  const nextBoard = [...d.board];
  for (const slot of touchedSlots) {
    const c = nextBoard[slot];
    if (!c) continue;
    nextBoard[slot] = stampCardMarked(c, markSource, addedBySlot.get(slot) ?? 1, d.gear.bounty);
  }
  d.board = nextBoard;
  bumpSynergy(d, 'marks', placed);
  d._lastEventSlots = touchedSlots;
  if (lastPicked !== null) d._newMagnetSlot = lastPicked;
  emit(d, 'marked', placed, undefined, { slots: touchedSlots });
  return placed;
};

// ─── Board effects ──────────────────────────────────────────────────────────

const rowsOf = (d: Draft) => Math.ceil(d.board.length / GRID_COLS);

/** Board indices covered by an area (3-column grid). Blocks pick a random anchor that fits. */
export const areaIndices = (d: Draft, area: Area): number[] => {
  const n = d.board.length;
  const all = d.board.map((_, i) => i);
  const usable = all.filter(i => touchable(d, i));
  if (usable.length === 0) return [];
  const rowOf = (slot: number) => {
    const r = Math.floor(slot / GRID_COLS);
    return all.filter(i => Math.floor(i / GRID_COLS) === r);
  };
  const colOf = (slot: number) => {
    const c = slot % GRID_COLS;
    return all.filter(i => i % GRID_COLS === c);
  };
  switch (area.shape) {
    case 'random':
      return d._rng.shuffle(usable).slice(0, Math.max(0, area.count));
    case 'row': {
      const rows = [...new Set(usable.map(i => Math.floor(i / GRID_COLS)))];
      const r = d._rng.pick(rows);
      return all.filter(i => Math.floor(i / GRID_COLS) === r);
    }
    case 'column': {
      const cols = [...new Set(usable.map(i => i % GRID_COLS))];
      const c = d._rng.pick(cols);
      return all.filter(i => i % GRID_COLS === c);
    }
    case 'matched_row': {
      const anchor = d._setCtx?.slots?.[0] ?? d.gear.lastSetSlots[0];
      if (anchor !== undefined && anchor >= 0 && anchor < n) return rowOf(anchor);
      const rows = [...new Set(usable.map(i => Math.floor(i / GRID_COLS)))];
      const r = d._rng.pick(rows);
      return all.filter(i => Math.floor(i / GRID_COLS) === r);
    }
    case 'matched_column': {
      const anchor = d._setCtx?.markedSlot ?? d._setCtx?.slots?.[0] ?? d.gear.lastSetSlots[0];
      if (anchor !== undefined && anchor >= 0 && anchor < n) return colOf(anchor);
      const cols = [...new Set(usable.map(i => i % GRID_COLS))];
      const c = d._rng.pick(cols);
      return all.filter(i => i % GRID_COLS === c);
    }
    case 'cross': {
      const anchor = d._lastTriggerSlot ?? d._setCtx?.slots?.[0] ?? d._rng.pick(usable);
      const clamped = Math.max(0, Math.min(n - 1, anchor));
      return [...new Set([...rowOf(clamped), ...colOf(clamped)])];
    }
    case 'magnet_row': {
      // Pick the Marked card with the most Marks (fallback to any Marked card, then random row)
      let bestIdx = -1;
      let bestMarks = 0;
      for (let i = 0; i < d.board.length; i++) {
        if (!touchable(d, i)) continue;
        const cnt = cardMarkCount(d.board[i], d.gear.bounty);
        if (cnt > bestMarks) {
          bestMarks = cnt;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0) return rowOf(bestIdx);
      const rows = [...new Set(usable.map(i => Math.floor(i / GRID_COLS)))];
      const r = d._rng.pick(rows);
      return all.filter(i => Math.floor(i / GRID_COLS) === r);
    }
    case 'around_trigger': {
      const anchor = d._lastTriggerSlot ?? d._setCtx?.slots?.[0] ?? d.gear.lastSetSlots[0] ?? d._rng.pick(usable);
      const cols = Math.max(1, Math.min(GRID_COLS, area.cols));
      const rows = Math.max(1, Math.min(rowsOf(d), area.rows));
      const totalRows = rowsOf(d);
      const ar = Math.floor(Math.max(0, Math.min(n - 1, anchor)) / GRID_COLS);
      const ac = Math.max(0, Math.min(n - 1, anchor)) % GRID_COLS;
      const startR = Math.max(0, Math.min(totalRows - rows, ar - Math.floor(rows / 2)));
      const startC = Math.max(0, Math.min(GRID_COLS - cols, ac - Math.floor(cols / 2)));
      const out: number[] = [];
      for (let r = startR; r < startR + rows; r++) {
        for (let c = startC; c < startC + cols; c++) {
          const idx = r * GRID_COLS + c;
          if (idx < n) out.push(idx);
        }
      }
      return out;
    }
    case 'block': {
      const cols = Math.max(1, Math.min(GRID_COLS, area.cols));
      const rows = Math.max(1, Math.min(rowsOf(d), area.rows));
      const anchors: number[] = [];
      for (let r = 0; r + rows <= rowsOf(d); r++) {
        for (let c = 0; c + cols <= GRID_COLS; c++) anchors.push(r * GRID_COLS + c);
      }
      const cells = (a: number) => {
        const out: number[] = [];
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push(a + r * GRID_COLS + c);
        return out.filter(i => i < n);
      };
      const hitting = anchors.filter(a => cells(a).some(i => touchable(d, i)));
      return hitting.length ? cells(d._rng.pick(hitting)) : [];
    }
  }
};

export type DestroyKind = 'explosion' | 'laser' | 'ricochet';

/** Elevated Adventure collateral damage per destroyed card (spec-combat-synergy.md §3.2). */
export const COLLATERAL_DAMAGE = { explosion: 2, laser: 4, ricochet: 2, connected: 10 } as const;

/** Unified Link damage multiplier (fight-long `linkDamageMult` scaling × static Link Stone `linkDamageBonusPct`). */
export const effectiveLinkDamageMult = (d: Draft): number =>
  Math.max(1, d.fightScaling?.linkDamageMult ?? 1) * (1 + Math.max(0, mods(d).linkDamageBonusPct ?? 0) / 100);

/** The stat that adds to a kind's collateral (Blast Powder, Prismatic Ray, Chaos Shard). */
const COLLATERAL_BONUS = { explosion: 'explosionDamage', laser: 'laserDamage', ricochet: 'ricochetDamage' } as const satisfies Record<DestroyKind, keyof PlayerStats>;

const DESTROY_EVENT: Record<DestroyKind, RunEventType> = { explosion: 'blast', laser: 'laser', ricochet: 'ricochet' };

/**
 * Destroy the cards at `indices`: armored/Sticky cards lose a hit instead, cards on
 * their way out are skipped, linked partners go too. Honors `dullLasers`, `blastShieldSpec`,
 * `laserHitHolo`, `ricochetCircleBonus`, `ricochetCompactRebounce`, and `fightScaling`.
 */
export const destroyCards = (
  d: Draft,
  indices: number[],
  kind: DestroyKind,
  opts?: { bonusDamage?: number; laserAxis?: 'row' | 'col' }
): number => {
  const m = mods(d);
  let targets = [...new Set(indices)].filter(i => touchable(d, i));
  if (targets.length === 0) return 0;
  d._lastAreaSlots = targets;
  d._lastHitSlots = targets;
  if (kind === 'laser') {
    if (opts?.laserAxis) {
      d._lastLaserAxis = opts.laserAxis;
    } else if (targets.length >= 2) {
      const sameRow = targets.every(i => Math.floor(i / GRID_COLS) === Math.floor(targets[0] / GRID_COLS));
      const sameCol = targets.every(i => i % GRID_COLS === targets[0] % GRID_COLS);
      d._lastLaserAxis = sameCol && !sameRow ? 'col' : 'row';
    } else {
      d._lastLaserAxis = 'row';
    }
  }

  // Prismatic Ray — Dull the Beam: lasers mark + empower crossed cards (canonical bonusPoints) instead of destroying them
  if (kind === 'laser' && m.dullLasers) {
    const powerAdd = m.dullLasers.cardPowerBonus;
    const dullSource = currentProvenanceSource(d, 'evo:prismatic-ray:dull-the-beam');
    updateCards(d, targets, c => {
      let next = c;
      if (m.dullLasers!.markCards) next = stampCardMarked(next, dullSource, 1, d.gear.bounty);
      if (powerAdd > 0) next = addCardPower(next, powerAdd, dullSource);
      return next;
    });
    recordWeaponEffectTriggered(d, 'laser');
    d.fightMetrics.lasers += 1;
    if (m.dullLasers.markCards) bumpSynergy(d, 'marks', targets.length);
    if (powerAdd > 0) bumpSynergy(d, 'board_power', powerAdd * targets.length);
    emit(d, 'laser', 0, String(targets.length), { slots: targets, cards: targets.map(() => null) });
    return targets.length;
  }

  // Anti-Blast protection shields (`blastShieldSpec`)
  if (kind === 'explosion') {
    const shields = blastShieldsOf(d);
    if (shields.length > 0) {
      const linkedSet = new Set<number>(d.connections.flatMap(c => [c.positionA, c.positionB]));
      const shielded = new Set<number>();
      for (const spec of shields) {
        if (spec.protect === 'all') {
          for (const i of targets) shielded.add(i);
          if (spec.slotBonus && spec.slotBonus > 0) {
            const adj = [...new Set(targets.flatMap(i => getAdjacentIndices(i, d.board.length)))];
            if (adj.length > 0) empowerSlotsByIndices(d, adj, spec.slotBonus);
          }
        } else if (spec.protect === 'rusting') {
          const rustHit = targets.filter(i => {
            const c = d.board[i];
            return c && (c.rust ?? 0) > 0 && !c.rusted;
          });
          for (const i of rustHit) shielded.add(i);
          if (rustHit.length > 0 && (spec.ageRustSteps ?? 0) > 0) {
            const targetRust = Math.max(3, TRICK_RULES.rustSets - Math.round(m.rustSetsLess ?? 0));
            const gold = Math.round(m.rustGold ?? 0);
            updateCards(d, rustHit, c => {
              const nextRust = (c.rust ?? 0) + (spec.ageRustSteps ?? 2);
              if (nextRust >= targetRust && gold > 0) {
                d.gear.rustGoldStamped = { ...(d.gear.rustGoldStamped ?? {}), [c.id]: gold };
                const { rust: _r, ...rest } = c;
                return { ...rest, rusted: true, bonusPoints: (c.bonusPoints ?? 0) + gold, bonusMoney: (c.bonusMoney ?? 0) + TRICK_RULES.rustCoins };
              }
              return { ...c, rust: nextRust };
            });
          }
        } else if (spec.protect === 'marked_and_holo') {
          const hit = targets.filter(i => {
            const c = d.board[i];
            return c && (isCardMarked(c, d.gear.bounty) || c.holo);
          });
          for (const i of hit) shielded.add(i);
          if (hit.length > 0 && spec.slotBonus && spec.slotBonus > 0) {
            empowerSlotsByIndices(d, hit, spec.slotBonus);
          }
        } else if (spec.protect === 'holos') {
          for (const i of targets) {
            if (d.board[i]?.holo) shielded.add(i);
          }
        } else if (spec.protect === 'linked') {
          const hit = targets.filter(i => linkedSet.has(i));
          for (const i of hit) shielded.add(i);
          if (hit.length > 0) {
            if (spec.slotBonus && spec.slotBonus > 0) empowerSlotsByIndices(d, hit, spec.slotBonus);
            if (spec.secondsOncePerSet && spec.secondsOncePerSet > 0) {
              const used = d._turnRuleFirings.get('__silentChamberTime') ?? 0;
              if (used === 0) {
                d._turnRuleFirings.set('__silentChamberTime', 1);
                addTime(d, spec.secondsOncePerSet);
              }
            }
          }
        }
      }
      if (shielded.size > 0) {
        targets = targets.filter(i => !shielded.has(i));
        if (targets.length === 0) return 0;
      }
    }
  }

  // Chaos Shard evolutions: bonus ricochet rebounces on Circles or Compact boards
  let extraRicochetBias: RefillBiasSpec | null = null;
  if (kind === 'ricochet') {
    const circleSpec = m.ricochetCircleBonus;
    const compactSpec = m.ricochetCompactRebounce;
    if (circleSpec || compactSpec) {
      const targetSet = new Set(targets);
      let extraBounces = 0;
      const maxExtra = 4;
      for (let idx = 0; idx < targets.length && extraBounces < maxExtra; idx++) {
        const slot = targets[idx];
        const card = d.board[slot];
        if (!card) continue;
        let bouncePct = 0;
        if (circleSpec && card.shape === 'oval') {
          bouncePct = Math.min(circleSpec.maxPct, bouncePct + circleSpec.pct);
          if (circleSpec.refillCircle) extraRicochetBias = { forceShape: 'oval' };
        }
        if (compactSpec) {
          const missing = Math.max(0, 12 - d.board.length);
          if (missing > 0) {
            const cap = Math.max(circleSpec?.maxPct ?? 0, compactSpec.maxPct);
            bouncePct = Math.min(cap, bouncePct + missing * compactSpec.pctPerMissingSlot);
          }
        }
        if (bouncePct > 0 && d._rng.next() * 100 < bouncePct) {
          const pool = d.board
            .map((_, i) => (touchable(d, i) && !targetSet.has(i) ? i : -1))
            .filter(i => i >= 0);
          if (pool.length > 0) {
            const next = d._rng.pick(pool);
            targetSet.add(next);
            targets.push(next);
            extraBounces += 1;
          }
        }
      }
    }
  }

  // Detect Holo cards crossed by a laser (Holo Refraction) BEFORE recycling
  const laserHoloSlots = kind === 'laser' ? targets.filter(i => Boolean(d.board[i]?.holo)) : [];

  const armored = targets.filter(i => isCardSticky(d.board[i]));
  for (const i of armored) {
    const c = d.board[i];
    if (c && (c.bounty ?? 0) > 0 && !(c.cairnTier && c.cairnTier > 0)) {
      d.pinatasMatched = (d.pinatasMatched ?? 0) + 1;
    }
  }
  const snowHoloCrack = Boolean(m.stickyProtectsSnowball);
  updateCards(d, armored, c => {
    const nextHp = (c.health ?? 1) - 1;
    if (nextHp <= 1) {
      return {
        ...c,
        health: undefined,
        wasSticky: true,
        ...(c.tar === 1 ? { tar: 2 as const } : {}),
        ...(snowHoloCrack ? { holo: true } : {}),
      };
    }
    return {
      ...c,
      health: nextHp,
    };
  });
  const destroyed = targets.filter(i => !armored.includes(i));
  const visited = new Set(destroyed);
  const linked: number[] = [];
  const linkedArmored: number[] = [];
  if (d.connections.length) {
    const traversed = new Set<number>();
    for (const i of destroyed) {
      if (traversed.has(i)) continue;
      for (const p of getLinkedDestructionPositions(d.connections, i, traversed)) {
        if (visited.has(p) || !touchable(d, p)) continue;
        visited.add(p);
        if (isCardSticky(d.board[p])) {
          linkedArmored.push(p);
          const lc = d.board[p];
          if (lc && (lc.bounty ?? 0) > 0 && !(lc.cairnTier && lc.cairnTier > 0)) {
            d.pinatasMatched = (d.pinatasMatched ?? 0) + 1;
          }
        } else {
          linked.push(p);
        }
      }
    }
  }
  if (linkedArmored.length > 0) {
    updateCards(d, linkedArmored, c => {
      const nextHp = (c.health ?? 1) - 1;
      if (nextHp <= 1) {
        return {
          ...c,
          health: undefined,
          wasSticky: true,
          ...(c.tar === 1 ? { tar: 2 as const } : {}),
          ...(snowHoloCrack ? { holo: true } : {}),
        };
      }
      return { ...c, health: nextHp };
    });
  }
  const allArmored = linkedArmored.length > 0 ? [...armored, ...linkedArmored] : armored;
  const consumedLinks = consumeTriggeredConnections(d, new Set<number>([...destroyed, ...linked, ...linkedArmored]));
  const linkBreakCount = Math.max(linked.length + linkedArmored.length, consumedLinks.snappedCount);
  if (destroyed.length + allArmored.length === 0) return 0;
  recordWeaponEffectTriggered(d, kind);
  if (kind === 'explosion') {
    d.explosionsTriggered += 1;
    d.fightMetrics.blasts += 1;
  } else if (kind === 'laser') {
    d.fightMetrics.lasers += 1;
  } else if (kind === 'ricochet') {
    d.fightMetrics.ricochets += destroyed.length;
    d.fightMetrics.maxRicochetChain = Math.max(d.fightMetrics.maxRicochetChain, destroyed.length);
  }
  const scalingCollateral =
    kind === 'explosion'
      ? (d.fightScaling?.blastDamageBonus ?? 0)
      : kind === 'laser'
        ? (d.fightScaling?.laserDamageBonus ?? 0)
        : (d.fightScaling?.ricochetDamageBonus ?? 0);
  const blastMult = Math.max(0.1, (d.fightScaling?.blastMult ?? 1) * (m.blastMult ?? 1));
  const linkMult = effectiveLinkDamageMult(d);
  const perCard = (COLLATERAL_DAMAGE[kind] + (d.stats[COLLATERAL_BONUS[kind]] ?? 0) + scalingCollateral) * blastMult;
  const raw =
    destroyed.length * perCard +
    (opts?.bonusDamage ?? 0) * blastMult +
    (linked.length + linkedArmored.length) * COLLATERAL_DAMAGE.connected * linkMult;
  const dmg = dealDamage(d, raw * d._setMultiplier * foeMultiplier(d));
  const gone = [...destroyed, ...linked];
  d._lastHitSlots = gone.length > 0 ? gone : allArmored;
  emit(d, DESTROY_EVENT[kind], dmg, String(gone.length), {
    slots: [...gone, ...allArmored],
    cards: [...gone.map(i => d.board[i] ?? null), ...allArmored.map(() => null)],
  });
  const paidPinatas = new Set(d.paidPinataIds ?? []);
  const stickyBrokenEvents: boolean[] = [];
  for (const i of gone) {
    const c = d.board[i];
    if (!c) continue;
    const cracked = isCardCrackedSticky(c);
    const hasBounty = (c.bounty ?? 0) > 0 && !paidPinatas.has(c.id);
    if (cracked) {
      d.roundStats.tripleCardsCleared += 1;
      stickyBrokenEvents.push(hasBounty);
      d._lastTriggerSlot = i;
      if (c.isWild && m.wildsArriveSticky) {
        addCoins(d, m.wildsArriveSticky.crackCoins);
      }
    }
    if (hasBounty) {
      if (!cracked) {
        d.roundStats.tripleCardsCleared += 1;
        stickyBrokenEvents.push(true);
        d._lastTriggerSlot = i;
      }
      d.fightMetrics.pinatasBroken += 1;
      if (!(c.cairnTier && c.cairnTier > 0)) {
        d.pinatasMatched = (d.pinatasMatched ?? 0) + 1;
      }
      emit(d, 'pinata_break', dealDamage(d, c.bounty! * d._setMultiplier * foeMultiplier(d)), undefined, { slots: [i] });
      notifyEvoEvent(d, { on: 'resource', action: 'pinata_broken' });
    }
  }
  if (consumedLinks.snappedSlots.length > 0) {
    d._lastDestroyedLinkSlots = consumedLinks.snappedSlots;
  }
  // Recycle destroyed slots BEFORE addCoins / bumpSynergy can trigger re-entrant evolution openingEffects
  if (gone.length) {
    recycle(d, gone, {
      scope: linkBreakCount > 0 ? 'linked_slots' : 'general',
      extraBias: extraRicochetBias,
    });
  }
  if (kind === 'ricochet' && m.ricochetCompactRebounce && m.ricochetCompactRebounce.shrinkPerHit > 0) {
    shrinkBoard(d, m.ricochetCompactRebounce.shrinkPerHit * Math.max(1, gone.length));
  }
  addCoins(d, gone.length);
  if (gone.length > 0) {
    d._turnCardsDestroyed += gone.length;
    bumpSynergy(d, 'destruction', gone.length);
  }
  if (linkBreakCount > 0) {
    d.fightMetrics.linksDestroyed += linkBreakCount;
    bumpSynergy(d, 'links', linkBreakCount);
  }
  if (stickyBrokenEvents.length > 0) {
    d.fightMetrics.stickyBroken += stickyBrokenEvents.length;
    bumpSynergy(d, 'sticky', stickyBrokenEvents.length);
    for (const hasBounty of stickyBrokenEvents) {
      enqueue(d, 'stickyBroken', undefined, undefined, hasBounty ? { bountyOnly: true } : undefined);
    }
  }
  if (laserHoloSlots.length > 0) {
    d._lastTriggerSlot = laserHoloSlots[0];
    d._lastDrainedHoloSlots = laserHoloSlots;
    d._laserHitHoloSlots = laserHoloSlots;
    enqueue(d, 'laserHitHolo');
  }
  for (let k = 0; k < gone.length; k++) {
    for (const bw of rollBridges(d, 'onDestruction')) {
      if (bw.bridgeEffect?.effect === 'heal') {
        if (heal(d, bw.bridgeEffect.amount ?? 1)) {
          enqueue(d, 'weapon', 'heal');
          notifyBridgeTriggered(d, bw);
        }
      }
    }
  }
  for (let k = 0; k < linkBreakCount; k++) enqueue(d, 'linkDestroyed');
  return gone.length;
};

/** Cinder Drake: check whether a card currently carries a live Ember (timed or untimed). */
export const isCardEmber = (c: Card): boolean => c.emberUntil !== undefined || (c.emberSetsLeft ?? 0) > 0;

/** Ember Tiger: live Ember duration scaled slightly for 4/5-trait boards. */
export const emberDurationFor = (d: Draft): number =>
  Math.max(2500, tuning(d, 'ember.durationMs') || 8000) + 1500 * Math.max(0, d.attributes.length - 3);

/**
 * Ember Tiger: kindle live Embers onto `rawSlots` (NEVER sets `card.onFire = true`,
 * preserving the synchronous Fire guardrail 100%).
 */
export const kindleEmberSlots = (
  d: Draft,
  rawSlots: readonly number[],
  opts?: { whiteHot?: boolean; ignoreCap?: boolean }
): number => {
  const cap = Math.max(1, Math.round(tuning(d, 'ember.passiveCap') || 3));
  const currentEmbers = d.board.filter((c, i) => touchable(d, i) && isCardEmber(c)).length;
  const budget = opts?.ignoreCap ? rawSlots.length : Math.max(0, cap - currentEmbers);
  if (budget <= 0) return 0;
  const chosen = [...new Set(rawSlots)]
    .filter(i => touchable(d, i) && isSelectable(d.board[i]) && !isCardEmber(d.board[i]))
    .slice(0, budget);
  if (chosen.length === 0) return 0;
  const urgentMs = Math.max(1000, tuning(d, 'ember.whiteHotMs') || 2000);
  const fullMs = emberDurationFor(d);
  // Always run live real-time Ember timers (`elapsedMs` ticks on timed, tutorial & practice stages alike,
  // matching Long Fuse, Thorn Bush, Cursed Idol, Sleepy Sloth, Chill Capybara & March Hare).
  updateCards(d, chosen, c => ({
    ...c,
    emberUntil: d.elapsedMs + (opts?.whiteHot ? urgentMs : fullMs),
    emberSetsLeft: undefined,
  }));
  recordWeaponEffectTriggered(d, 'fire');
  emit(d, 'ember_kindle', chosen.length, undefined, { slots: chosen });
  return chosen.length;
};

/** Mimic Octopus: reflash any currently Veiled shells face-up for `ms` whenever traits mutate. */
export const reflashVeiledShells = (d: Draft, ms = 1500): void => {
  if (!d.board.some(c => c.veiled)) return;
  const until = d.elapsedMs + ms;
  d.board = d.board.map(c => (c.veiled ? { ...c, veiled: false, veiledFlashUntilMs: until } : c));
};

/**
 * Shared Fire ignition gateway used by BOTH `igniteCards` and base `Flint Spark` (`run.ts`).
 * Honors `suppressFire` and armed `quenchFires` (`__quenchNextFire` + `pendingQuenchEffects`),
 * keeping `onFire` strictly synchronous across all fighters (including Ember Tiger, whose
 * own `crucible_blaze` passive separately lights 1 guaranteed-matchable Ember card per match).
 */
export const igniteCardSlots = (
  d: Draft,
  rawSlots: readonly number[],
  burnMult: number = d._setMultiplier,
  sourceOverride?: string
): number => {
  // Flint Spark Steam Quench: suppress all Fire ignitions while active
  if (mods(d).suppressFire) return 0;

  // Time Drop Patient Dew / armed quenchFires: cancel the next Fire ignition cleanly for its composable payoff
  if (d.ruleState.__quenchNextFire?.fired) {
    d.ruleState.__quenchNextFire = { ...d.ruleState.__quenchNextFire, fired: false };
    const queued = d.pendingQuenchEffects;
    d.pendingQuenchEffects = undefined;
    if (queued && queued.length > 0 && d._hooks.applyEffect) {
      for (const eff of queued) d._hooks.applyEffect(d, eff, 'Steam Quench');
    } else {
      const bonus = d.ruleState.__quenchNextFire.matchCount ?? 0;
      if (bonus > 0) {
        const dealt = dealDamage(d, bonus * d._setMultiplier * foeMultiplier(d));
        if (dealt > 0) emit(d, 'hit', dealt, 'Steam Quench');
      }
    }
    return 0;
  }

  const chosen = [...new Set(rawSlots)].filter(i => touchable(d, i) && !d.board[i]?.onFire);
  if (chosen.length === 0) return 0;
  recordWeaponEffectTriggered(d, 'fire');
  const stamp = d.elapsedMs + 1;
  if (burnMult !== 1) {
    const nextMults = { ...(d.burnMults ?? {}) };
    for (const i of chosen) nextMults[d.board[i].id] = burnMult;
    d.burnMults = nextMults;
  } else if (d.burnMults && Object.keys(d.burnMults).length > 0) {
    let changed = false;
    const nextMults = { ...d.burnMults };
    for (const i of chosen) {
      const id = d.board[i].id;
      if (id in nextMults) {
        delete nextMults[id];
        changed = true;
      }
    }
    if (changed) d.burnMults = nextMults;
  }
  const igniter = sourceOverride ?? currentProvenanceSource(d, 'weapon:flint-spark');
  const nextIgnitedBy = { ...(d.burnIgnitedBy ?? {}) };
  for (const i of chosen) nextIgnitedBy[d.board[i].id] = igniter;
  d.burnIgnitedBy = nextIgnitedBy;
  const orderBySlot = new Map<number, number>();
  chosen.forEach((slotIdx, orderIdx) => orderBySlot.set(slotIdx, orderIdx));
  d.board = d.board.map((c, i) => {
    const orderIdx = orderBySlot.get(i);
    return orderIdx !== undefined ? { ...c, onFire: true, fireStartTime: stamp + orderIdx * 0.001 } : c;
  });
  emit(d, 'fire', chosen.length, undefined, { slots: chosen });
  return chosen.length;
};

/** Set cards on fire. Resolved synchronously inside `drain` before the action returns. */
export const igniteCards = (
  d: Draft,
  count: number,
  burnMult: number = d._setMultiplier,
  target: 'random' | 'neighbors' | 'row' = 'random'
): number => {
  if (mods(d).suppressFire) return 0;
  if (d.ruleState.__quenchNextFire?.fired) {
    return igniteCardSlots(d, [], burnMult);
  }

  let pool: number[];
  if (target === 'neighbors') {
    const anchors = d._lastAreaSlots.length > 0 ? d._lastAreaSlots : [...(d._setCtx?.slots ?? [])];
    const anchorSet = new Set(anchors);
    pool = [...new Set(anchors.flatMap(i => getAdjacentIndices(i, d.board.length)))].filter(
      i => !anchorSet.has(i) && touchable(d, i) && isSelectable(d.board[i]) && !d.board[i].onFire
    );
    if (pool.length === 0) {
      pool = d.board
        .map((c, i) => (touchable(d, i) && isSelectable(c) && !c.onFire ? i : -1))
        .filter(i => i >= 0);
    }
  } else if (target === 'row') {
    const anchor = d._lastBurnedSlots[0] ?? d._lastTriggerSlot ?? d._setCtx?.slots?.[0] ?? 0;
    const row = Math.floor(Math.max(0, Math.min(d.board.length - 1, anchor)) / GRID_COLS);
    pool = d.board
      .map((c, i) => (Math.floor(i / GRID_COLS) === row && touchable(d, i) && !c.onFire ? i : -1))
      .filter(i => i >= 0);
  } else {
    pool = d.board
      .map((c, i) => (touchable(d, i) && isSelectable(c) && !c.onFire ? i : -1))
      .filter(i => i >= 0);
  }

  const rawChosen = target === 'row' ? pool.slice(0, Math.max(count, GRID_COLS)) : d._rng.shuffle(pool).slice(0, count);
  const chosen = rawChosen.length > 1 && target !== 'row' ? orderFireWaveIndices(rawChosen, d.board.length) : rawChosen;
  return igniteCardSlots(d, chosen, burnMult);
};

export const growBoard = (d: Draft, count: number): number => {
  if (count <= 0) return 0;
  const extra = Math.min(count, MAX_BOARD - d.board.length);
  if (extra <= 0) {
    empowerBoard(d, 1);
    bumpSynergy(d, 'field_size', 1);
    return 0;
  }
  const added: Card[] = [];
  for (let i = 0; i < extra; i++) added.push(drawCard(d));
  const first = d.board.length;
  d.board = [...d.board, ...added];
  ensureSlotBonus(d);
  const newSlots = added.map((_, i) => first + i);
  d._lastGrownSlots = newSlots;
  d._lastEventSlots = newSlots;
  syncLiveSynergy(d);
  emit(d, 'grow', extra, undefined, { slots: newSlots });
  added.forEach((c, i) => announceDraw(d, c, first + i));
  enqueue(d, 'fieldGrew');
  return extra;
};

/**
 * Shrink the board down to `MIN_BOARD = 6` (2×3 compact grid), preserving links and
 * permanent `slotBonus` in bounds, guaranteeing >= 1 valid Set, and triggering a
 * compact overflow burst if already at 6 cards.
 */
export const shrinkBoard = (d: Draft, count: number, damagePerPruned = 0): number => {
  if (count <= 0) return 0;
  const removable = Math.min(count, Math.max(0, d.board.length - MIN_BOARD));
  if (removable <= 0) {
    // Already at MIN_BOARD (6): compact overflow burst
    const overflowBase = Math.max(6, count * Math.max(4, damagePerPruned));
    const dealt = dealDamage(d, overflowBase * d._setMultiplier * foeMultiplier(d));
    empowerBoard(d, 1);
    if (dealt > 0) emit(d, 'hit', dealt, 'Compact!');
    emit(d, 'shrink', 0, 'Compact!');
    return 1;
  }
  const newLen = d.board.length - removable;
  const removed = d.board.slice(newLen);
  const removedSlots = removed.map((_, i) => newLen + i);
  const keepMask = d.board.map((_, i) => i < newLen);

  returnToDeck(d, removed);
  removeBoardSlots(d, keepMask);

  const allowLocked = canMatchLockedCurse(d);
  const liveAfterShrink = d.replacing.length === 0 ? d.board : d.board.filter(c => !d.replacing.includes(c.id));
  if (!hasAnySet(liveAfterShrink, d.attributes, allowLocked) && liveAfterShrink.length >= 3) {
    const fixed = [...d.board];
    const eligible = fixed.map((c, i) => (d.replacing.includes(c.id) ? -1 : i)).filter(i => i >= 0);
    ensureBoardHasSet(d, fixed, eligible.length > 0 ? eligible : fixed.map((_, i) => i), { skipFoeDrawEffects: true });
    d.board = fixed;
  }

  if (damagePerPruned > 0) {
    const dealt = dealDamage(d, removable * damagePerPruned * d._setMultiplier * foeMultiplier(d));
    if (dealt > 0) emit(d, 'hit', dealt, 'Pruned!');
  }

  syncLiveSynergy(d);
  emit(d, 'shrink', removable, undefined, { slots: removedSlots, cards: removed });
  return removable;
};

/** Temporary Card Power: adds `+amount` directly to canonical `card.bonusPoints` on surviving board cards (recording creator provenance). */
export const empowerBoard = (d: Draft, amount: number, sourceOverride?: string) => {
  if (amount <= 0 || d.board.length === 0) return;
  const replacing = d.replacing.length > 0 ? new Set(d.replacing) : null;
  const sourceRef = sourceOverride ?? currentProvenanceSource(d, 'bonus:card_power');
  let buffed = 0;
  d.board = d.board.map(c => {
    if (replacing?.has(c.id)) return c;
    buffed += 1;
    return addCardPower(c, amount, sourceRef);
  });
  if (buffed === 0) return;
  bumpSynergy(d, 'board_power', amount);
  emit(d, 'empowered', amount);
};

/** Exponentially multiply temporary Card Power (`bonusPoints`) on targeted board cards (recording caller provenance on the added delta). */
export const multiplyCardPower = (
  d: Draft,
  factor: number,
  target: 'all' | 'holo' | 'marked' | 'sticky' | 'matched_row' = 'all',
  minAdd = 0,
  sourceOverride?: string
): number => {
  if (factor <= 1 && minAdd <= 0) return 0;
  const sourceRef = sourceOverride ?? currentProvenanceSource(d, 'bonus:card_power');
  const rowAnchor = d._setCtx?.slots?.[0] ?? d.gear.lastSetSlots[0];
  const matchedRow = rowAnchor !== undefined ? Math.floor(rowAnchor / GRID_COLS) : -1;
  const slots: number[] = [];
  d.board.forEach((c, i) => {
    if (!touchable(d, i)) return;
    if (target === 'holo' && !c.holo) return;
    if (target === 'marked' && !isCardMarked(c, d.gear.bounty)) return;
    if (target === 'sticky' && !isCardSticky(c)) return;
    if (target === 'matched_row' && matchedRow >= 0 && Math.floor(i / GRID_COLS) !== matchedRow) return;
    const cur = c.bonusPoints ?? 0;
    const delta = Math.max(minAdd, Math.round(cur * (factor - 1)));
    if (delta > 0) slots.push(i);
  });
  if (slots.length === 0) return 0;
  let totalAdded = 0;
  updateCards(d, slots, c => {
    const cur = c.bonusPoints ?? 0;
    const delta = Math.max(minAdd, Math.round(cur * (factor - 1)));
    totalAdded += delta;
    return addCardPower(c, delta, sourceRef);
  });
  if (totalAdded > 0) {
    bumpSynergy(d, 'board_power', Math.max(1, Math.round(totalAdded / slots.length)));
    emit(d, 'empowered', Math.max(1, Math.round(totalAdded / slots.length)), undefined, { slots });
  }
  return slots.length;
};

/** Permanently add `+amount` Board-Slot Power to specific board position indices (persists across refills, tracks creator provenance & second-order paint scaling). */
export const empowerSlotsByIndices = (
  d: Draft,
  rawSlots: readonly number[],
  amount: number,
  opts?: { sourceRef?: string; ignoreScaling?: boolean }
): number => {
  if (amount <= 0 || d.board.length === 0) return 0;
  const slots = [...new Set(rawSlots)].filter(i => i >= 0 && i < d.board.length);
  if (slots.length === 0) return 0;
  const bonus = ensureSlotBonus(d);
  const bySource = ensureSlotBonusBySource(d);
  const sourceRef = opts?.sourceRef ?? currentProvenanceSource(d, 'bonus:board_power');
  let effAmount = amount;
  if (!opts?.ignoreScaling) {
    const gainAdd = (d.fightScaling?.slotPowerGainBonus ?? 0) + (mods(d).slotPowerGainBonus ?? 0);
    const paintScale = Math.max(1, d.fightScaling?.slotPaintScale ?? 1);
    const isEvo = sourceRef.startsWith('evo:') || Boolean(currentEvoInChain(d));
    const rate = effectiveScalingRate(d, { isEvo });
    effAmount = Math.max(1, Math.round((amount + gainAdd) * paintScale * rate * 10) / 10);
  }
  const next = [...bonus];
  const nextBySource = bySource.map(entry => ({ ...entry }));
  for (const i of slots) {
    next[i] = Math.round(((next[i] ?? 0) + effAmount) * 10) / 10;
    nextBySource[i][sourceRef] = Math.round(((nextBySource[i][sourceRef] ?? 0) + effAmount) * 10) / 10;
  }
  d.slotBonus = next;
  d.slotBonusBySource = nextBySource;
  const totalAdded = Math.round(slots.length * effAmount * 10) / 10;
  d.fightMetrics.slotPowerAdded += totalAdded;
  bumpSynergy(d, 'board_power', Math.max(1, Math.round(totalAdded)));
  emit(d, 'slot_empower', effAmount, undefined, { slots });
  return slots.length;
};

/** Resolve `SlotPowerTarget` into board slot indices (shared by `empowerSlots` & `scaleSlotPower`). */
const resolveSlotPowerTarget = (d: Draft, target: SlotPowerTarget): number[] => {
  const n = d.board.length;
  const all = d.board.map((_, i) => i);
  const matched = [...(d._setCtx?.slots ?? d.gear.lastSetSlots)].filter(i => i >= 0 && i < n);
  const rowOf = (slot: number) => {
    const r = Math.floor(slot / GRID_COLS);
    return all.filter(i => Math.floor(i / GRID_COLS) === r);
  };
  switch (target) {
    case 'matched':
      return matched;
    case 'matched_one':
      return matched.length > 0 ? [d._rng.pick(matched)] : [d._rng.pick(all)];
    case 'block3x3':
      return areaIndices(d, { shape: 'block', cols: 3, rows: 3 });
    case 'matched_row':
      return matched.length > 0 ? rowOf(matched[0]) : areaIndices(d, { shape: 'row' });
    case 'bottom_row': {
      const lastRow = Math.floor((n - 1) / GRID_COLS);
      return all.filter(i => Math.floor(i / GRID_COLS) === lastRow);
    }
    case 'tar_row': {
      const tRows = d._setCtx?.tarRowIndices ?? (d.gear.tarRow !== null ? [d.gear.tarRow] : []);
      return tRows.length > 0 ? all.filter(i => tRows.includes(Math.floor(i / GRID_COLS))) : [];
    }
    case 'new_row':
      return d._lastGrownSlots.length > 0
        ? d._lastGrownSlots
        : all.filter(i => Math.floor(i / GRID_COLS) === Math.floor((n - 1) / GRID_COLS));
    case 'all':
      return all;
    case 'linked':
      return d._lastDestroyedLinkSlots.length > 0
        ? d._lastDestroyedLinkSlots
        : [...new Set(d.connections.flatMap(c => [c.positionA, c.positionB]))];
    case 'single_linked': {
      const linked = [...new Set(d.connections.flatMap(c => [c.positionA, c.positionB]))].filter(i => i < n);
      return linked.length > 0 ? [d._rng.pick(linked)] : [];
    }
    case 'reused_slots': {
      if (d._lastReusedSlots && d._lastReusedSlots.length > 0) {
        return d._lastReusedSlots.filter(s => s >= 0 && s < n);
      }
      const prev = d._setCtx?.prevSetSlots ?? d.gear.lastSetSlots;
      return matched.filter(s => prev.includes(s));
    }
    case 'last_hit':
      return d._lastHitSlots.length > 0 ? d._lastHitSlots : d._lastAreaSlots;
    case 'last_burned':
      return d._lastBurnedSlots;
    case 'last_slot':
      return d._lastEventSlots.length > 0
        ? d._lastEventSlots
        : d._setCtx?.focalSlot !== undefined
          ? [d._setCtx.focalSlot]
          : d._lastTriggerSlot !== null
            ? [d._lastTriggerSlot]
            : matched.slice(0, 1);
  }
};

/** Resolve a declarative `SlotPowerTarget` into board slot indices and permanently empower them. */
export const empowerSlots = (d: Draft, amount: number, target: SlotPowerTarget): number => {
  if (amount <= 0 || d.board.length === 0) return 0;
  return empowerSlotsByIndices(d, resolveSlotPowerTarget(d, target), amount);
};

/** Exponentially multiply existing permanent Board-Slot Power on targeted slots (attributing the scaled delta to caller). */
export const scaleSlotPower = (
  d: Draft,
  factor: number,
  target: SlotPowerTarget = 'all',
  opts?: { minAdd?: number; capPerSlot?: number; sourceRef?: string }
): number => {
  if ((factor <= 1 && (opts?.minAdd ?? 0) <= 0) || d.board.length === 0) return 0;
  const slots = [...new Set(resolveSlotPowerTarget(d, target))].filter(i => i >= 0 && i < d.board.length);
  if (slots.length === 0) return 0;
  const bonus = ensureSlotBonus(d);
  const bySource = ensureSlotBonusBySource(d);
  const sourceRef = opts?.sourceRef ?? currentProvenanceSource(d, 'bonus:board_power');
  const cap = opts?.capPerSlot ?? 150;
  const minAdd = opts?.minAdd ?? 0;
  const next = [...bonus];
  const nextBySource = bySource.map(entry => ({ ...entry }));
  const touched: number[] = [];
  let totalAdded = 0;
  for (const i of slots) {
    const cur = next[i] ?? 0;
    const rawDelta = Math.max(minAdd, Math.round(cur * (factor - 1) * 10) / 10);
    const clampedNext = Math.min(cap, Math.round((cur + rawDelta) * 10) / 10);
    const delta = Math.round((clampedNext - cur) * 10) / 10;
    if (delta <= 0) continue;
    next[i] = clampedNext;
    nextBySource[i][sourceRef] = Math.round(((nextBySource[i][sourceRef] ?? 0) + delta) * 10) / 10;
    totalAdded += delta;
    touched.push(i);
  }
  if (touched.length === 0) return 0;
  d.slotBonus = next;
  d.slotBonusBySource = nextBySource;
  d.fightMetrics.slotPowerAdded += Math.round(totalAdded * 10) / 10;
  bumpSynergy(d, 'board_power', Math.max(1, Math.round(totalAdded)));
  emit(d, 'slot_empower', Math.round((totalAdded / touched.length) * 10) / 10, undefined, { slots: touched });
  return touched.length;
};

/**
 * Synchronous Board Wipe:
 * 1. Honors ONE canonical anti-wipe interceptor (`interceptBoardWipe` modifier, once per evo activation).
 * 2. Destroys EVERY touchable card on the board (non-locked by default, OR ALL cards when `includeLocked: true`
 *    via `cleanseBoard`) — INCLUDING Sticky cards (`health > 1` and Tar) — paying out Piñata/Sticky/Wild/Chest-Wipe
 *    bounties, defusing any swept bombs/snares (`trapDefused`), firing `stickyBroken` + `boardWipe`, and refilling
 *    a fresh guaranteed-Set board synchronously inside the same reducer action.
 */
export const wipeBoard = (d: Draft, opts?: { noCoinRefund?: boolean; includeLocked?: boolean }): boolean => {
  if (d._wipesThisAction >= MAX_WIPES_PER_ACTION) return false;

  // 1. Single canonical anti-wipe interceptor (`interceptBoardWipe`, once per active evolution)
  const interceptors = wipeInterceptorsOf(d).filter(it => !d.ruleState[`__wipeIntercepted:${it.key}`]?.fired);
  if (interceptors.length > 0) {
    const chosen = interceptors[0];
    d.ruleState[`__wipeIntercepted:${chosen.key}`] = { fired: true };
    d.fightMetrics.wipesCancelled += 1;
    emit(d, 'wipe_cancelled', 1, 'Wipe Cancelled!');

    const mode = chosen.spec.mode;
    if (mode === 'ricochet_storm') {
      const hitSlots = areaIndices(d, { shape: 'random', count: 8 });
      destroyCards(d, hitSlots, 'ricochet');
      empowerSlotsByIndices(d, hitSlots, 1);
    } else if (mode === 'anchor_links') {
      const linked = [...new Set(d.connections.flatMap(c => [c.positionA, c.positionB]))];
      if (linked.length > 0) empowerSlotsByIndices(d, linked, 2);
    } else if (mode === 'wild_anchor') {
      const candidates = d.board
        .map((c, i) => (touchable(d, i) && !c.isWild ? i : -1))
        .filter(i => i >= 0);
      const picks = d._rng.shuffle(candidates).slice(0, 4);
      if (picks.length > 0) {
        updateCards(d, picks, c => ({ ...clearCardLocks(c), isWild: true, holo: true }));
      }
      empowerBoard(d, 15);
    } else if (mode === 'time_anchor') {
      d.frozenMs = Math.max(d.frozenMs, 6000);
      d.fightMetrics.freezes += 1;
      bumpSynergy(d, 'time', 6);
      emit(d, 'freeze', 6000);
      const dealt = dealDamage(d, 40 * d._setMultiplier * foeMultiplier(d));
      if (dealt > 0) emit(d, 'hit', dealt, 'Anchor Time!');
    }
    return false;
  }

  d._wipesThisAction += 1;
  const m = mods(d);
  const wipedSlots = d.board
    .map((c, i) => (touchable(d, i) && (opts?.includeLocked || !c.locked) ? i : -1))
    .filter(i => i >= 0);
  if (wipedSlots.length === 0) return false;

  const wipedCards = wipedSlots.map(i => d.board[i]);
  const wipedIds = new Set(wipedCards.map(c => c.id));
  const wipeBlastMult = Math.max(0.1, (d.fightScaling?.blastMult ?? 1) * (m.blastMult ?? 1));
  const rawWipeDmg = wipedSlots.length * (COLLATERAL_DAMAGE.explosion + (d.fightScaling?.blastDamageBonus ?? 0)) * wipeBlastMult;
  const wipeDmg = dealDamage(d, rawWipeDmg * d._setMultiplier * foeMultiplier(d));

  emit(d, 'board_wipe', wipeDmg, String(wipedSlots.length), {
    slots: wipedSlots,
    cards: wipedCards,
  });

  // Shatter EVERY Sticky card unconditionally, defuse bombs/snares, and pay all Piñata/Sticky/Wild/Chest-Wipe bounties synchronously
  const paidPinatas = new Set(d.paidPinataIds ?? []);
  const stickyBrokenEvents: boolean[] = [];
  const holoCrackSlots: number[] = [];
  for (let k = 0; k < wipedSlots.length; k++) {
    const slot = wipedSlots[k];
    const c = wipedCards[k];
    // Defuse any swept bombs or snares (important for cleanseBoard & full Board Wipes!)
    if (c.hasCountdown || c.hasBomb || d.timeBombIds.includes(c.id)) {
      d.trapsDefused += 1;
      d.fightMetrics.trapsDefused += 1;
      bumpSynergy(d, 'hazards', 1);
      notifyEvoEvent(d, { on: 'hazard', hazardKind: 'bomb' });
      emit(d, 'trap_defused', undefined, 'bomb', { slots: [slot] });
      enqueue(d, 'trapDefused');
    }
    if (c.snare) {
      d.trapsDefused += 1;
      d.fightMetrics.trapsDefused += 1;
      bumpSynergy(d, 'hazards', 1);
      notifyEvoEvent(d, { on: 'hazard', hazardKind: 'snare' });
      emit(d, 'trap_defused', undefined, 'snare', { slots: [slot] });
      enqueue(d, 'trapDefused');
    }
    const stickyOrCracked = isCardStickyOrCracked(c);
    const hasBounty = Boolean(c.bounty && !paidPinatas.has(c.id));
    if (stickyOrCracked) {
      d.roundStats.tripleCardsCleared += 1;
      stickyBrokenEvents.push(hasBounty);
      if (m.stickyProtectsSnowball) holoCrackSlots.push(slot);
      if (c.isWild && m.wildsArriveSticky) {
        addCoins(d, m.wildsArriveSticky.crackCoins);
      }
    }
    if (hasBounty) {
      if (!stickyOrCracked) {
        d.roundStats.tripleCardsCleared += 1;
        stickyBrokenEvents.push(true);
      }
      d.fightMetrics.pinatasBroken += 1;
      if (!(c.cairnTier && c.cairnTier > 0)) {
        d.pinatasMatched = (d.pinatasMatched ?? 0) + 1;
      }
      emit(d, 'pinata_break', dealDamage(d, c.bounty! * d._setMultiplier * foeMultiplier(d)), undefined, { slots: [slot] });
      notifyEvoEvent(d, { on: 'resource', action: 'pinata_broken' });
    }
    if ((c.cairnTier ?? 0) > 0) {
      d.passive.cairnShatteredCount += 1;
      d._lastTriggerSlot = slot;
      emit(d, 'cairn_shatter', c.cairnTier, `T${c.cairnTier} Shatter!`, { slots: [slot] });
      enqueue(d, 'cairnShattered');
    }
    // Greedy Chest Wipe Treasure: Board Wipes open all Chests at double payout!
    if (m.chestWipeDoubleAndRespawn && c.chest !== undefined && c.chest > 0) {
      const chestDmg = dealDamage(d, c.chest * 2 * d._setMultiplier * foeMultiplier(d));
      emit(d, 'hit', chestDmg, 'Wipe Treasure!', { slots: [slot] });
      enqueue(d, 'trick', undefined, 'chest');
    }
  }

  // Clear stale fire / time-bomb bookkeeping for wiped cards (Synchronous Fire Law)
  if (d.timeBombIds.length > 0) {
    d.timeBombIds = d.timeBombIds.filter(id => !wipedIds.has(id));
  }
  if (d.burnMults && Object.keys(d.burnMults).length > 0) {
    const nextMults: Record<string, number> = {};
    for (const [k, v] of Object.entries(d.burnMults)) {
      if (!wipedIds.has(k)) nextMults[k] = v;
    }
    d.burnMults = nextMults;
  }

  if (d.burnIgnitedBy && Object.keys(d.burnIgnitedBy).length > 0) {
    const nextIgnited: Record<string, string> = {};
    for (const [k, v] of Object.entries(d.burnIgnitedBy)) {
      if (!wipedIds.has(k)) nextIgnited[k] = v;
    }
    d.burnIgnitedBy = nextIgnited;
  }

  // Recycle entire wiped board synchronously into a guaranteed-Set fresh board
  recycle(d, wipedSlots, { skipFoeDrawEffects: Boolean(opts?.includeLocked) });

  // Apply Holo-on-crack refills if Permafrost Glue Sticky cards cracked in the wipe
  if (holoCrackSlots.length > 0) {
    updateCards(d, holoCrackSlots, c => ({ ...c, holo: true }));
    syncLiveSynergy(d);
  }

  // Greedy Chest Wipe Treasure: immediately spawn 2 fresh Chests on the new board
  if (m.chestWipeDoubleAndRespawn) {
    const floor = Math.max(10, Math.round(m.chestStart ?? 12));
    const free = d.board
      .map((c, i) => (touchable(d, i) && isSelectable(c) && c.chest === undefined ? i : -1))
      .filter(i => i >= 0);
    const chosen = d._rng.shuffle(free).slice(0, 2);
    if (chosen.length > 0) {
      updateCards(d, chosen, c => ({ ...c, chest: floor }));
    }
  }

  d.fightMetrics.boardWipes += 1;
  d._turnCardsDestroyed += wipedSlots.length;
  bumpSynergy(d, 'board_wipe', 1);
  bumpSynergy(d, 'destruction', wipedSlots.length);

  if (!opts?.noCoinRefund) {
    addCoins(d, wipedSlots.length);
  }
  if (stickyBrokenEvents.length > 0) {
    d.fightMetrics.stickyBroken += stickyBrokenEvents.length;
    bumpSynergy(d, 'sticky', stickyBrokenEvents.length);
    for (const hasBounty of stickyBrokenEvents) {
      enqueue(d, 'stickyBroken', undefined, undefined, hasBounty ? { bountyOnly: true } : undefined);
    }
  }
  enqueue(d, 'boardWipe');
  return true;
};

/** Re-deal every card that isn't armored, mid-trick or on its way out; lifts Fog cards via shared `liftFogSlots`. */
export const redeal = (d: Draft) => {
  let clearedDuds = 0;
  const fogSlots = d.board
    .map((c, i) => (c.isFaceDown && (c.fogFlipAt !== undefined || (c.fogBonus ?? 0) > 0) ? i : -1))
    .filter(i => i >= 0);
  if (fogSlots.length > 0) {
    liftFogSlots(d, fogSlots);
  }
  const keep = (c: Card) =>
    isCardSticky(c) ||
    (c.cairnTier ?? 0) > 0 ||
    (c.rust ?? 0) > 0 ||
    !!c.rusted ||
    (c.frozen ?? 0) > 0 ||
    !!c.thawed ||
    c.chest !== undefined ||
    !!c.doubler;
  // Preserve Giant shadow cards whenever their host card is kept (so redeal never tears a kept Giant Card)
  const keptGiantHostIds = new Set<string>(
    d.board.filter(c => c.isGiant && (d.replacing.includes(c.id) || keep(c))).map(c => c.id)
  );
  const idx = d.board
    .map((c, i) =>
      d.replacing.includes(c.id) || keep(c) || (c.giantHostId && keptGiantHostIds.has(c.giantHostId)) ? -1 : i
    )
    .filter(i => i >= 0);
  if (idx.length === 0) {
    syncLiveSynergy(d);
    return;
  }
  const returnedIds = new Set<string>();
  for (const i of idx) {
    returnedIds.add(d.board[i].id);
    if (d.board[i].isDud) clearedDuds += 1;
  }
  if (d.timeBombIds.length > 0) {
    d.timeBombIds = d.timeBombIds.filter(id => !returnedIds.has(id));
  }
  const deck = ensureMutableDeck(d);
  for (let k = 0; k < idx.length; k++) deck.push(toDeckCard(d.board[idx[k]]));
  d.deck = d._rng.shuffle(deck);
  d._deckCloned = true;
  refill(d, idx, { skipFoeDrawEffects: true, quiet: true });
  for (let k = 0; k < clearedDuds; k++) {
    bumpSynergy(d, 'hazards', 1);
    notifyEvoEvent(d, { on: 'hazard', hazardKind: 'dud' });
  }
  emit(d, 'redeal');
};

/** One active attribute becomes the same on every card (and on new cards) for a while. */
export const simplify = (d: Draft, ms: number) => {
  if (ms <= 0) return;
  const m = mods(d);
  d.fightMetrics.simplifies += 1;
  bumpSynergy(d, 'prism', 1);
  if (d.simplified) {
    d.simplified = { ...d.simplified, remainingMs: Math.max(d.simplified.remainingMs, ms) };
    if (!d.simplified.also) {
      const others = d.attributes.filter(a => a !== d.simplified!.attribute);
      const twice = m.doubleClarityChance ?? 0;
      if (others.length >= 2 && twice > 0 && d._rng.next() * 100 < twice) {
        const second = d._rng.pick(others);
        const also = { attribute: second, value: d._rng.pick(ATTRIBUTE_VALUES[second] as readonly (string | number)[]) };
        d.simplified = { ...d.simplified, also };
        d.board = d.board.map(c => withAttribute(c, also.attribute, also.value));
        reflashVeiledShells(d, 1500);
        emit(d, 'simplified', d.simplified.remainingMs, `${d.simplified.attribute} and ${also.attribute}`);
      }
    }
    enqueue(d, 'clarity');
    return;
  }
  // Clarity Lens All-Same Lens: lock 'number' across the entire board!
  const attribute: AttributeName =
    m.clarityLockSameNumber && d.attributes.includes('number') ? 'number' : d._rng.pick(d.attributes);
  const value = d._rng.pick(ATTRIBUTE_VALUES[attribute] as readonly (string | number)[]);
  d.simplified = { attribute, value, remainingMs: ms };
  d.board = d.board.map(c => withAttribute(c, attribute, value));
  const others = d.attributes.filter(a => a !== attribute);
  const twice = m.doubleClarityChance ?? 0;
  if (others.length >= 2 && twice > 0 && d._rng.next() * 100 < twice) {
    const second = d._rng.pick(others);
    const also = { attribute: second, value: d._rng.pick(ATTRIBUTE_VALUES[second] as readonly (string | number)[]) };
    d.simplified = { ...d.simplified, also };
    d.board = d.board.map(c => withAttribute(c, also.attribute, also.value));
  }
  emit(d, 'simplified', ms, d.simplified.also ? `${attribute} and ${d.simplified.also.attribute}` : attribute);
  reflashVeiledShells(d, 1500);
  enqueue(d, 'clarity');
};

let connSeq = 0;
const makeConnection = (posA: number, posB: number, createdAt: number, createdBy?: string): BoardConnection => ({
  id: `adv-conn-${++connSeq}`,
  positionA: Math.min(posA, posB),
  positionB: Math.max(posA, posB),
  createdAt,
  ...(createdBy ? { createdBy } : {}),
});

/** Save a destroyed/pruned Link into bounded history for Temporal Rift Parry Rewind (`rewindLink`). */
export const recordDestroyedLink = (d: Draft, conn: BoardConnection) => {
  const hist = d.destroyedLinksHistory ? [...d.destroyedLinksHistory] : [];
  hist.push({ ...conn });
  if (hist.length > 16) hist.splice(0, hist.length - 16);
  d.destroyedLinksHistory = hist;
};

export const addConnection = (d: Draft, posA: number, posB: number, createdBy?: string) => {
  const creator = createdBy ?? currentProvenanceSource(d, 'weapon:connector');
  d.connections = [...d.connections, makeConnection(posA, posB, d.elapsedMs, creator)];
  d.fightMetrics.linksCreated += 1;
  bumpSynergy(d, 'links', 1);
  d._lastEventSlots = [posA, posB];
  enqueue(d, 'linkCreated');
};

/** Board slots of the links added since there were `before` of them. */
export const newLinkSlots = (d: Draft, before: number): number[] =>
  d.connections.slice(before).flatMap(c => [c.positionA, c.positionB]);

export const addRandomConnections = (d: Draft, count: number, createdBy?: string): number => {
  if (count <= 0 || d.board.length < 2) return 0;
  let added = 0;
  for (let attempts = 0; added < count && attempts < count * 10; attempts++) {
    const posA = Math.floor(d._rng.next() * d.board.length);
    const posB = Math.floor(d._rng.next() * d.board.length);
    if (posA === posB || arePositionsConnected(d.connections, posA, posB)) continue;
    addConnection(d, posA, posB, createdBy);
    added += 1;
  }
  return added;
};

/**
 * Branch from an existing newly-created link pair (`anchorSlots`) into a 3rd unconnected board slot
 * (Neural Network true 3-card chaining). Falls back to a random pair only if no branch exists.
 */
export const addBranchingConnection = (
  d: Draft,
  anchorSlots: readonly number[],
  createdBy?: string
): number => {
  const branch = selectBranchingConnection(anchorSlots, d.connections, d.board.length, () => d._rng.next());
  if (branch) {
    addConnection(d, branch[0], branch[1], createdBy);
    return 1;
  }
  return addRandomConnections(d, 1, createdBy);
};

/**
 * Consume (snap) every active BoardConnection whose endpoints were both triggered by a match,
 * linked yank, blast, laser, ricochet, or fire cascade. Records snapped links into
 * `destroyedLinksHistory` (for Parry Rewind) and preserves their slots for refill/slot-power rules.
 */
export const consumeTriggeredConnections = (
  d: Draft,
  triggeredSlotSet: ReadonlySet<number>,
  opts?: { deferRefill?: boolean }
): { snappedCount: number; snappedSlots: number[]; snappedConnections: BoardConnection[] } => {
  if (d.connections.length === 0 || triggeredSlotSet.size === 0) {
    return { snappedCount: 0, snappedSlots: [], snappedConnections: [] };
  }
  const kept: BoardConnection[] = [];
  const snapped: BoardConnection[] = [];
  const slotSet = new Set<number>();
  for (const conn of d.connections) {
    if (triggeredSlotSet.has(conn.positionA) && triggeredSlotSet.has(conn.positionB)) {
      snapped.push(conn);
      recordDestroyedLink(d, conn);
      slotSet.add(conn.positionA);
      slotSet.add(conn.positionB);
    } else {
      kept.push(conn);
    }
  }
  if (snapped.length === 0) {
    return { snappedCount: 0, snappedSlots: [], snappedConnections: [] };
  }
  d.connections = kept;
  const snappedSlots = [...slotSet];
  d._lastDestroyedLinkSlots =
    d._lastDestroyedLinkSlots.length > 0
      ? [...new Set([...d._lastDestroyedLinkSlots, ...snappedSlots])]
      : snappedSlots;
  if (opts?.deferRefill) {
    d.pendingBrokenLinkSlots = [...new Set([...(d.pendingBrokenLinkSlots ?? []), ...snappedSlots])];
  }
  return { snappedCount: snapped.length, snappedSlots, snappedConnections: snapped };
};

export const pruneConnections = (d: Draft) => {
  const n = d.board.length;
  if (d.connections.some(c => c.positionA >= n || c.positionB >= n)) {
    for (const c of d.connections) {
      if (c.positionA >= n || c.positionB >= n) recordDestroyedLink(d, c);
    }
    d.connections = d.connections.filter(c => c.positionA < n && c.positionB < n);
  }
};

/**
 * Remove board slots where `keepMask[i]` is false while keeping slot-indexed state
 * (`slotBonus`, `slotBonusBySource`, `connections`, `replacing`, `timeBombIds`,
 * `burnMults`, `burnIgnitedBy`, `tarRow`, and traps) consistent with the shifted indices.
 */
export const removeBoardSlots = (d: Draft, keepMask: readonly boolean[]) => {
  const oldToNew: number[] = [];
  const removedIds = new Set<string>();
  let nextIdx = 0;
  for (let i = 0; i < d.board.length; i++) {
    if (keepMask[i]) {
      oldToNew[i] = nextIdx++;
    } else {
      oldToNew[i] = -1;
      removedIds.add(d.board[i].id);
    }
  }
  if (removedIds.size === 0) return;

  d.board = d.board.filter((_, i) => keepMask[i]);
  if (d.slotBonus) d.slotBonus = d.slotBonus.filter((_, i) => keepMask[i]);
  if (d.slotBonusBySource) d.slotBonusBySource = d.slotBonusBySource.filter((_, i) => keepMask[i]);
  if (d.replacing.length > 0) d.replacing = d.replacing.filter(id => !removedIds.has(id));
  if (d.timeBombIds.length > 0) d.timeBombIds = d.timeBombIds.filter(id => !removedIds.has(id));
  if (d.burnMults && Object.keys(d.burnMults).length > 0) {
    const nextMults: Record<string, number> = {};
    for (const [k, v] of Object.entries(d.burnMults)) {
      if (!removedIds.has(k)) nextMults[k] = v;
    }
    d.burnMults = nextMults;
  }
  if (d.burnIgnitedBy && Object.keys(d.burnIgnitedBy).length > 0) {
    const nextIgn: Record<string, string> = {};
    for (const [k, v] of Object.entries(d.burnIgnitedBy)) {
      if (!removedIds.has(k)) nextIgn[k] = v;
    }
    d.burnIgnitedBy = nextIgn;
  }
  if (d.connections.length > 0) {
    const remapped: BoardConnection[] = [];
    for (const conn of d.connections) {
      const a = oldToNew[conn.positionA] ?? -1;
      const b = oldToNew[conn.positionB] ?? -1;
      if (a < 0 || b < 0) {
        recordDestroyedLink(d, conn);
      } else {
        remapped.push(a === conn.positionA && b === conn.positionB ? conn : { ...conn, positionA: a, positionB: b });
      }
    }
    d.connections = remapped;
  }
  if (d.pendingBrokenLinkSlots && d.pendingBrokenLinkSlots.length > 0) {
    const remappedPending = [...new Set(d.pendingBrokenLinkSlots.map(s => oldToNew[s] ?? -1).filter(s => s >= 0))];
    d.pendingBrokenLinkSlots = remappedPending.length > 0 ? remappedPending : undefined;
  }
  const rows = Math.max(1, Math.ceil(d.board.length / GRID_COLS));
  if (d.gear.tarRow !== null && d.gear.tarRow >= rows) {
    d.gear.tarRow = Math.max(0, rows - 1);
  }
  if (d.gear.bingoStamps && d.gear.bingoStamps.length > 0) {
    d.gear.bingoStamps = [...new Set(d.gear.bingoStamps.map(s => oldToNew[s] ?? -1).filter(s => s >= 0))];
  }
  // Preserve intact 2×2 Giant Cards across slot removal (remapping `giantFootprint`),
  // and cleanly dissolve any clipped/shifted Giant Card (purging dissolved shadow IDs from `d.replacing`).
  if (d.board.some(c => c.isGiant || c.giantHostId)) {
    const validHosts = new Set<string>();
    const validFootprints = new Map<string, number[]>();
    for (let i = 0; i < d.board.length; i++) {
      const c = d.board[i];
      if (!c.isGiant) continue;
      const expected = [i, i + 1, i + GRID_COLS, i + GRID_COLS + 1];
      if (
        i % GRID_COLS < GRID_COLS - 1 &&
        expected[3] < d.board.length &&
        expected.slice(1).every(s => d.board[s]?.giantHostId === c.id)
      ) {
        validHosts.add(c.id);
        validFootprints.set(c.id, expected);
      }
    }
    const dissolvedShadowIds = new Set<string>();
    d.board = d.board.map(c => {
      if (c.isGiant) {
        if (validHosts.has(c.id)) {
          return { ...c, giantFootprint: validFootprints.get(c.id)! };
        }
        const { isGiant: _g, giantFootprint: _fp, giantHostId: _h, ...rest } = c;
        return rest;
      }
      if (c.giantHostId) {
        if (validHosts.has(c.giantHostId)) return c;
        dissolvedShadowIds.add(c.id);
        const { isGiant: _g, giantFootprint: _fp, giantHostId: _h, ...rest } = c;
        return rest;
      }
      return c;
    });
    if (dissolvedShadowIds.size > 0 && d.replacing.length > 0) {
      d.replacing = d.replacing.filter(id => !dissolvedShadowIds.has(id));
    }
  }
  if (d.passive.turtleSlot !== null) {
    const mapped = oldToNew[d.passive.turtleSlot] ?? -1;
    if (mapped >= 0) {
      d.passive.turtleSlot = mapped;
    } else if (d.board.length > 0) {
      const midRow = Math.floor((rows - 1) / 2);
      d.passive.turtleSlot = Math.min(d.board.length - 1, midRow * GRID_COLS + 1);
    } else {
      d.passive.turtleSlot = null;
    }
  }
  syncTraps(d);
};

/** Remove any Clarity Lens simplification targeting attributes that just left `d.attributes` (including Double Clarity `also`). */
export const pruneSimplifiedAttributes = (d: Draft, removedAttrs: readonly AttributeName[]) => {
  if (!d.simplified || removedAttrs.length === 0) return;
  const primaryRemoved = removedAttrs.includes(d.simplified.attribute);
  const alsoRemoved = d.simplified.also ? removedAttrs.includes(d.simplified.also.attribute) : false;
  if (!primaryRemoved && !alsoRemoved) return;
  if (primaryRemoved) {
    if (d.simplified.also && !alsoRemoved) {
      d.simplified = {
        attribute: d.simplified.also.attribute,
        value: d.simplified.also.value,
        remainingMs: d.simplified.remainingMs,
      };
    } else {
      d.simplified = null;
    }
  } else if (alsoRemoved) {
    const { also: _dropped, ...rest } = d.simplified;
    d.simplified = rest;
  }
};

// ─── Trap placement ─────────────────────────────────────────────────────────

export type SnareDir = NonNullable<Card['snare']>;

/** The board index a snare at `index` points at, if that neighbour exists. */
export const snareTarget = (index: number, dir: SnareDir, length: number): number | null => {
  const col = index % GRID_COLS;
  const t =
    dir === 'up' ? index - GRID_COLS : dir === 'down' ? index + GRID_COLS : dir === 'left' ? (col > 0 ? index - 1 : -1) : col < GRID_COLS - 1 ? index + 1 : -1;
  return t >= 0 && t < length ? t : null;
};

const SNARE_DIRS: SnareDir[] = ['up', 'down', 'left', 'right'];

/** Directions from `index` that point at an existing card, selectable neighbours first. */
export const snareDirections = (d: Draft, index: number): SnareDir[] => {
  const valid = SNARE_DIRS.filter(dir => snareTarget(index, dir, d.board.length) !== null);
  const good = valid.filter(dir => isSelectable(d.board[snareTarget(index, dir, d.board.length)!]));
  return good.length ? good : valid;
};

const trapEligible = (d: Draft, i: number) => {
  const c = d.board[i];
  return (
    !!c && isSelectable(c) && !isCardSticky(c) && !c.hasBomb && !c.hasCountdown && !c.snare && !isReplacing(d, c)
  );
};

export const timeBombsOnBoard = (d: Draft) => d.board.filter(c => c.hasCountdown && d.timeBombIds.includes(c.id)).length;
export const snaresOnBoard = (d: Draft) => d.board.filter(c => c.snare).length;

const pickTrapSlot = (d: Draft, candidates: number[]): number | null => {
  let eligible = candidates.filter(i => trapEligible(d, i));
  if (eligible.length === 0) eligible = d.board.map((_, i) => i).filter(i => trapEligible(d, i));
  return eligible.length ? d._rng.pick(eligible) : null;
};

export const placeTimeBomb = (d: Draft, candidates: number[]): boolean => {
  const bombs = d.level.rules.hazards?.timeBombs;
  if (!bombs || timeBombsOnBoard(d) >= MAX_TRAPS_PER_KIND) return false;
  const i = pickTrapSlot(d, candidates);
  if (i === null) return false;
  updateCards(d, [i], c => ({ ...c, hasCountdown: true, countdownTimer: bombs.seconds }));
  d.timeBombIds = [...d.timeBombIds, d.board[i].id];
  emit(d, 'trap_placed', bombs.seconds, 'bomb', { slots: [i] });
  return true;
};

export const placeSnare = (d: Draft, candidates: number[]): boolean => {
  if (!d.level.rules.hazards?.snares || snaresOnBoard(d) >= MAX_TRAPS_PER_KIND) return false;
  const usable = candidates.filter(i => snareDirections(d, i).length > 0);
  const all = d.board.map((_, i) => i).filter(i => snareDirections(d, i).length > 0);
  const i = pickTrapSlot(d, usable.length ? usable : all);
  if (i === null) return false;
  const dirs = snareDirections(d, i);
  if (dirs.length === 0) return false;
  const dir = d._rng.pick(dirs);
  updateCards(d, [i], c => ({ ...c, snare: dir }));
  emit(d, 'trap_placed', undefined, 'snare', { slots: [i] });
  return true;
};

/** `every` refilled cards bring a new trap of that kind (at most 2 of each on the board). */
const countHazardRefills = (d: Draft, indices: number[]) => {
  const hz = d.level.rules.hazards;
  if (!hz) return;
  if (hz.timeBombs) {
    d.hazardRefills.timeBombs += indices.length;
    if (d.hazardRefills.timeBombs >= hz.timeBombs.every) {
      d.hazardRefills.timeBombs = placeTimeBomb(d, indices) ? d.hazardRefills.timeBombs - hz.timeBombs.every : hz.timeBombs.every;
    }
  }
  if (hz.snares) {
    d.hazardRefills.snares += indices.length;
    if (d.hazardRefills.snares >= hz.snares.every) {
      d.hazardRefills.snares = placeSnare(d, indices) ? d.hazardRefills.snares - hz.snares.every : hz.snares.every;
    }
  }
};

/** Keep trap bookkeeping honest after the board moved: forget gone bombs, re-aim or clear stray snares. */
export const syncTraps = (d: Draft) => {
  const board = d.board;
  const len = board.length;
  if (d.timeBombIds.length > 0) {
    const live = new Set<string>();
    for (let i = 0; i < len; i++) {
      if (board[i].hasCountdown) live.add(board[i].id);
    }
    const kept = d.timeBombIds.filter(id => live.has(id));
    if (kept.length !== d.timeBombIds.length) d.timeBombIds = kept;
  }
  let fix: number[] | null = null;
  for (let i = 0; i < len; i++) {
    const snare = board[i].snare;
    if (snare && snareTarget(i, snare, len) === null) {
      if (!fix) fix = [];
      fix.push(i);
    }
  }
  if (fix) updateCards(d, fix, c => ({ ...c, snare: undefined }));
};
