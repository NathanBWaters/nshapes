/**
 * Weapon Swaps / Augmentations — canonical shared types.
 *
 * Single source of truth consumed by:
 *  - Core combat engine (`src/adventure/engine/*`, `src/adventure/rules/engine.ts`)
 *  - Adventure Swap Lenses, persistence & Camp/LevelPreview UI (`src/adventure/**`)
 *  - Starfall Summit Swap Forge & Trophy Blueprint Vault (`src/spire/**`)
 */
import type { CharacterName, Color, PlayerStats, Shape } from '@/types';
import type { IconName } from '@/components/Icon';
import type { Condition, Effect, SynergyAttrId, Trigger, WeaponTriggerKind } from '../rules/types';
import type { EvolutionCondition } from '../types';

export type SwapSlotKind = 'base_trigger' | 'evo_condition' | 'trait' | 'evo_rule' | 'cross_weapon';

/** Frequency tier for Slot A base-trigger replacements (`powerScale`: 1 | 1.5 | 2). */
export type SwapFrequencyTier = 'common' | 'tactical' | 'rare';

export interface BaseTriggerSwapSpec {
  id: string;
  trigger: Trigger;
  when?: readonly Condition[];
  tier: SwapFrequencyTier;
  powerScale: 1 | 1.5 | 2;
  /** Clean 5% multiple for UI badge: 100 ("Guaranteed"), 150 ("+50% Power"), 200 ("2× Power") */
  powerScalePct: 100 | 150 | 200;
  /** Per-turn loop guard (default 2; 1 for healed / hurt / echoSet / boardWipe) */
  maxPerTurn?: number;
  addsSynergy: readonly SynergyAttrId[];
  /** Rejects self-referential swaps (e.g. healed trigger on Mending Charm / Life Vessel; echoSet on Echo weapons) */
  forbidsProcKinds?: readonly WeaponTriggerKind[];
  /** Compact Mom-readable trigger label (<= 32 chars, e.g. "Every Parry") */
  phrase: string;
  /** Sentence opener replacing "% chance per match" (e.g. "Whenever you Parry,") */
  leadIn: string;
}

export type TraitSwapPayload =
  | { axis: 'color'; from: Color | 'any'; to: Color }
  | { axis: 'shape'; from: Shape | 'any'; to: Shape }
  | { axis: 'number'; from: 'same' | 'diff' | 'any'; to: 'same' | 'diff' };

export interface EvoRuleTriggerPatch {
  evoId: string;
  ruleIndex: number;
  /** Optional sibling rule indices on multi-rule evolutions whose trigger/when also switch in lockstep. */
  alsoRuleIndices?: readonly number[];
  trigger: Trigger;
  when?: readonly Condition[];
  /** Optional explicit cadence (`everyNth`); omitted clears any inherited `everyNth` from the original rule. */
  everyNth?: number;
  /** Optional replacement effects when the original rule's effect depends on the old trigger's event context. */
  effectsOverride?: readonly Effect[];
  /** Exact verified substring in `def.tagline` replaced by `afterPhrase` (unit-tested, zero regex prose hacks) */
  beforePhrase: string;
  afterPhrase: string;
  /** Compact trigger label for card titles/badges when `afterPhrase` spans a full clause (defaults to `afterPhrase`). */
  shortTriggerLabel?: string;
  afterShortVerb: string;
  addsSynergy: readonly SynergyAttrId[];
}

export type WeaponSwapSpec =
  | { slot: 'base_trigger'; spec: BaseTriggerSwapSpec }
  | {
      slot: 'evo_condition';
      evoId?: string;
      mode: 'replace' | 'reduce_target';
      condition?: EvolutionCondition;
      /** Target step reduction for `reduce_target` (e.g. 1 turns 3 -> 2, floor 2) */
      targetDelta?: number;
      /** Custom Overcharge target for sub-min replacements (e.g. 2 for 1-Rainbow ignition) */
      overchargeTarget?: number;
      addsSynergy: readonly SynergyAttrId[];
    }
  | { slot: 'trait'; trait: TraitSwapPayload; scope?: 'weapon_and_evo' | 'evo_only' }
  | { slot: 'evo_rule'; patch: EvoRuleTriggerPatch }
  | { slot: 'cross_weapon'; exchange: 'base_triggers' | 'evo_conditions'; partnerWeaponId: string };

export interface WeaponSwapDef {
  id: string;
  name: string;
  icon: IconName;
  accent: string;
  slot: SwapSlotKind;
  /** Compact Mom-readable summary (<= 44 chars) */
  summary: string;
  /** Plain-English compatibility & play hint (<= 90 chars) */
  hint: string;
  forgeBucket?: 'synergy_bridge' | 'wild_pivot' | 'efficiency' | 'cross_weapon';
  payload: WeaponSwapSpec;
}

/**
 * Self-contained concrete swap applied to one weapon in a fight, Summit climb, or Blueprint.
 * Cross-Weapon swaps produce paired `{ swapA, swapB }` stored per weapon with concrete payloads
 * so selling, replacing, or snapshotting either partner never dangles.
 */
export interface AppliedWeaponSwap {
  swapId: string;
  weaponId: string;
  slot: SwapSlotKind;
  payload: WeaponSwapSpec;
  source: 'lens' | 'summit_forge' | 'blueprint';
  label: string;
  evoId?: string;
  partnerWeaponId?: string;
  partnerEvoId?: string;
  lensId?: string;
  powerScalePct?: number;
}

/** Adventure Mode singleton collectible Swap Lens (12 total across Worlds 3–5). */
export interface SwapLensDef {
  id: string;
  name: string;
  icon: IconName;
  accent: string;
  slot: 'base_trigger' | 'evo_condition' | 'trait';
  payload: Exclude<WeaponSwapSpec, { slot: 'cross_weapon' }>;
  summary: string;
  compatibleHint: string;
  exampleBefore: string;
  exampleAfter: string;
  synergyTags: readonly SynergyAttrId[];
  unlockSourceLabel: string;
}

/** Saved Starfall Summit Trophy Blueprint imported into Adventure Armory (1 per weaponId, max 12). */
export interface SummitBlueprint {
  id: string;
  weaponId: string;
  name: string;
  /** Snapshot of concrete standalone swaps (cross_weapon flattened via `snapshotBlueprintSwaps`) */
  swaps: readonly AppliedWeaponSwap[];
  evoId?: string;
  provenance: {
    fighter: CharacterName;
    ascension: number;
    actCleared: number;
    wonClimb: boolean;
    seed: number;
    savedAt: number;
  };
}

export interface WeaponSwapDiffSegment {
  text: string;
  tone: 'plain' | 'removed' | 'added';
}

export interface WeaponSwapDiffVM {
  slot: SwapSlotKind;
  slotLabel: string;
  targetScope: 'weapon' | 'evo_condition' | 'evo_rule';
  /** Display name of the affected Evolution when `targetScope !== 'weapon'`. */
  targetEvoName?: string;
  swapName: string;
  icon: IconName;
  accent: string;
  beforeText: string;
  afterText: string;
  prefixText: string;
  beforePhrase: string;
  afterPhrase: string;
  suffixText: string;
  segments: WeaponSwapDiffSegment[];
  powerBadge?: string;
  addedSynergies: SynergyAttrId[];
  removedSynergies: SynergyAttrId[];
  badgeLabel: string;
}

export type SlotAEffectKind =
  | 'explosion'
  | 'laser'
  | 'fire'
  | 'ricochet'
  | 'echo'
  | 'heal'
  | 'coin'
  | 'time'
  | 'hint'
  | 'growth'
  | 'link'
  | 'rule_amp'
  | 'rule_pinata';

export interface SlotAProcWeaponSpec {
  weaponId: string;
  /** Primary PlayerStats chance key zeroed out when Slot A swaps this weapon */
  chanceStat?: keyof PlayerStats;
  /** Primary chance rule index replaced directly on rule-proc weapons (amplifier-coil, pinata) */
  procRuleIndex?: number;
  /** Canonical WeaponTriggerKind for self-referential loop rejection */
  procKind?: WeaponTriggerKind;
  effectKind: SlotAEffectKind;
  callout: string;
  /** Plain-English payoff clause (used cleanly in Before -> After diff sentences) */
  payoffSummary: string;
}

export interface FixedCadenceDonorSpec {
  weaponId: string;
  /** Primary trigger rule index donated & replaceable in Cross-Weapon swaps */
  donorRuleIndex: number;
  /** Trigger spec donated to partner weapon */
  donatedSpec: BaseTriggerSwapSpec;
  /** Plain-English before-trigger phrase for diff rendering */
  beforeTriggerPhrase: string;
  /** Plain-English payoff clause for diff rendering */
  payoffSummary: string;
}

export interface CrossWeaponSwapPair {
  id: string;
  exchange: 'base_triggers' | 'evo_conditions';
  weaponAId: string;
  weaponBId: string;
  swapA: AppliedWeaponSwap;
  swapB: AppliedWeaponSwap;
  summary: string;
  addedSynergies: readonly SynergyAttrId[];
}
