/**
 * Weapon Swaps / Augmentations — pure runtime resolver, eligibility engine,
 * Cross-Weapon pair generator, Blueprint snapshotter, and CVD-safe Before->After
 * diff builder.
 *
 * Strictly pure (zero storage, zero React, zero mutation of input weapons or
 * evolution definitions). Shared across combat engine, Adventure Camp/Preview,
 * and Starfall Summit Swap Forge.
 */
import type { Color, Shape, Weapon } from '@/types';
import type { IconName } from '@/components/Icon';
import { cardColorCode, cardColorLabel } from '@/utils/cardColors';
import { formatShapeName } from '@/utils/cardVisuals';
import type {
  AdventureWeapon,
  EvolutionCondition,
  WeaponBuilds,
  WeaponEvolutionDef,
} from '../types';
import type {
  Condition,
  Effect,
  Modifiers,
  RefillBiasSpec,
  Rule,
  SynergyAttrId,
  TraitPredicate,
  Trigger,
} from '../rules/types';
import {
  evolutionsForWeapon,
  formatEvolutionConditionShort,
  formatEvolutionConditionText,
  getWeaponEvolution,
} from '../data/weaponEvolutions';
import { UNDERSTUDY_ID } from '../data/adventureWeapons';
import { armoryBaseWeapon } from '../data/armory';
import { weaponGuide } from '../data/weaponGuide';
import { BASE_BUILD, buildWeapon } from '../data/weaponStats';
import {
  FIXED_CADENCE_DONORS,
  SLOT_A_PROC_SPECS,
  SWAP_DEFS,
  SWAP_LENSES,
  getSwapLens,
  getWeaponSwapDef,
} from './catalog';
import type {
  AppliedWeaponSwap,
  BaseTriggerSwapSpec,
  CrossWeaponSwapPair,
  FixedCadenceDonorSpec,
  SlotAProcWeaponSpec,
  SwapLensDef,
  SwapSlotKind,
  TraitSwapPayload,
  WeaponSwapDef,
  WeaponSwapDiffSegment,
  WeaponSwapDiffVM,
  WeaponSwapSpec,
} from './types';

// ─── Swapped-Rule Tracking (Zero JSON Pollution) ────────────────────────────

const SWAPPED_RULES = new WeakSet<Rule>();

/** Mark a synthesized or patched rule so `sources.ts` tags its key with `#swap`. */
export const markSwappedRule = (rule: Rule): Rule => {
  SWAPPED_RULES.add(rule);
  return rule;
};

/** True when `rule` was produced or modified by an active Weapon Swap. */
export const isSwappedRule = (rule: Rule): boolean => SWAPPED_RULES.has(rule);

// ─── Collection & Factory Helpers ───────────────────────────────────────────

/** Filter an array (or map) of active swaps to those targeting `weaponId`. */
export const swapsForWeapon = (
  swaps: readonly AppliedWeaponSwap[] | Readonly<Record<string, AppliedWeaponSwap>> | undefined,
  weaponId: string
): AppliedWeaponSwap[] => {
  if (!swaps) return [];
  if (Array.isArray(swaps)) {
    return swaps.filter(s => s.weaponId === weaponId);
  }
  const byMap = (swaps as Readonly<Record<string, AppliedWeaponSwap>>)[weaponId];
  return byMap ? [byMap] : [];
};

/** Normalize either array or `Record<weaponId, AppliedWeaponSwap>` into a flat list. */
export const normalizeSwapList = (
  swaps: readonly AppliedWeaponSwap[] | Readonly<Record<string, AppliedWeaponSwap>> | undefined
): readonly AppliedWeaponSwap[] => {
  if (!swaps) return [];
  return Array.isArray(swaps) ? swaps : Object.values(swaps);
};

/** Power badge label for Slot A frequency scaling (100% / 150% / 200%). */
export const powerBadgeForScalePct = (pct?: number): string | undefined => {
  if (pct === 200) return '2× Power';
  if (pct === 150) return '+50% Power';
  if (pct === 100) return 'Guaranteed';
  return undefined;
};

/** Construct a concrete `AppliedWeaponSwap` from an Adventure `SwapLensDef`. */
export const appliedSwapFromLens = (
  lens: SwapLensDef,
  weaponId: string,
  evoId?: string
): AppliedWeaponSwap => {
  const payload =
    lens.payload.slot === 'evo_condition' && evoId
      ? { ...lens.payload, evoId }
      : lens.payload;
  const powerScalePct = payload.slot === 'base_trigger' ? payload.spec.powerScalePct : undefined;
  return {
    swapId: lens.id,
    weaponId,
    slot: lens.slot,
    payload,
    source: 'lens',
    lensId: lens.id,
    label: lens.name,
    ...(evoId ? { evoId } : {}),
    ...(powerScalePct !== undefined ? { powerScalePct } : {}),
  };
};

/** Construct a concrete `AppliedWeaponSwap` from a Summit Swap Forge `WeaponSwapDef`. */
export const appliedSwapFromDef = (
  def: WeaponSwapDef,
  weaponId: string,
  evoId?: string,
  source: AppliedWeaponSwap['source'] = 'summit_forge'
): AppliedWeaponSwap => {
  const payload =
    def.payload.slot === 'evo_condition' && evoId
      ? { ...def.payload, evoId }
      : def.payload;
  const powerScalePct = payload.slot === 'base_trigger' ? payload.spec.powerScalePct : undefined;
  const resolvedEvoId =
    evoId ?? (payload.slot === 'evo_rule' ? payload.patch.evoId : payload.slot === 'evo_condition' ? payload.evoId : undefined);
  return {
    swapId: def.id,
    weaponId,
    slot: def.slot,
    payload,
    source,
    label: def.name,
    ...(resolvedEvoId ? { evoId: resolvedEvoId } : {}),
    ...(powerScalePct !== undefined ? { powerScalePct } : {}),
  };
};

// ─── CVD-Safe Trait & Condition Formatting ──────────────────────────────────

const cap = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s);

const colorLabel = (color: Color, colorblind: boolean): string => {
  const name = cap(cardColorLabel(color, colorblind));
  return colorblind ? `${name} (${cardColorCode(color, true)})` : name;
};

const shapeSingular = (shape: Shape): string => cap(formatShapeName(shape));
const shapePlural = (shape: Shape): string => cap(formatShapeName(shape, true));

const COLOR_SYNERGY: Record<Color, SynergyAttrId> = {
  red: 'color_orange',
  green: 'color_blue',
  purple: 'color_purple',
};

const SHAPE_SYNERGY: Record<Shape, SynergyAttrId> = {
  oval: 'shape_circle',
  diamond: 'shape_triangle',
  squiggle: 'shape_bolt',
};

const NUMBER_SYNERGY: Record<'same' | 'diff', SynergyAttrId> = {
  same: 'number_same',
  diff: 'number_diff',
};

/** Format any `EvolutionCondition` cleanly into full Mom-readable text (handles singular target = 1). */
export const formatSwapConditionText = (cond: EvolutionCondition, colorblind = false): string => {
  if (cond.kind === 'rainbow_set' && cond.target === 1) {
    return 'Make 1 Rainbow Match';
  }
  if (cond.kind === 'parry_feat' && cond.target === 1) {
    return cond.mode === 'full_hearts'
      ? 'Land 1 Parry at full hearts'
      : cond.mode === 'parry_or_rainbow'
        ? 'Land 1 Parry or Rainbow Match'
        : 'Land 1 Parry';
  }
  if (cond.kind === 'color_set' && cond.target === 1) {
    const label = cond.color === 'any_same' ? 'single-color' : colorLabel(cond.color, colorblind);
    return cond.exclude && cond.color !== 'any_same'
      ? `Make 1 match without ${label}`
      : `Make 1 ${label} match`;
  }
  if (cond.kind === 'shape_set' && cond.target === 1) {
    if (cond.shape === 'all_diff') return 'Make 1 Geo Match (3 different shapes)';
    const label = cond.shape === 'any_same' ? 'same-shape' : shapeSingular(cond.shape);
    return cond.exclude && cond.shape !== 'any_same'
      ? `Make 1 match without ${formatShapeName(cond.shape, true)}`
      : `Make 1 ${label} match`;
  }
  return formatEvolutionConditionText(cond, colorblind);
};

/** Complete compact HUD label (`<= 22` chars) for EVERY `EvolutionCondition` kind. */
export const formatSwapConditionShort = (cond: EvolutionCondition, colorblind = false): string => {
  const fromBase = formatEvolutionConditionShort(cond, colorblind);
  if (fromBase) return fromBase;
  switch (cond.kind) {
    case 'rainbow_set':
      return cond.target === 1 ? '1 Rainbow' : `${cond.target} Rainbows`;
    case 'parry_feat':
      if (cond.mode === 'full_hearts') return `${cond.target} full-heart Parries`;
      if (cond.mode === 'parry_or_rainbow') return `${cond.target} Parry/Rainbow`;
      return cond.target === 1 ? '1 Parry' : `${cond.target} Parries`;
    case 'number_set':
      return cond.mode === 'diff' ? `${cond.target} 1-2-3 matches` : `${cond.target} same-number`;
    case 'exact_diff_traits':
      return cond.onlyDiffAttr
        ? `${cond.target} only-${cond.onlyDiffAttr}`
        : `${cond.target} (${cond.diffCount}-diff)`;
    case 'board_geometry':
      return `${cond.target} same-row`;
    case 'quick_sets':
      return `${cond.target} fast (<${cond.withinMs / 1000}s)`;
    case 'clean_streak':
      return `${cond.target} clean matches`;
    case 'patient_sets':
      return `${cond.target} slow (${cond.minGapMs / 1000}s+)`;
    case 'combo_reach':
      return `${cond.setsRequired ?? 3}× at ${cond.minCombo}× Combo`;
    case 'special_cards_matched': {
      const tag =
        cond.cardTag === 'holo'
          ? 'Holo'
          : cond.cardTag === 'wild'
            ? 'Wild'
            : cond.cardTag === 'marked'
              ? 'Marked'
              : cond.cardTag === 'chained'
                ? 'Chained'
                : 'boosted';
      return cond.exclude ? `${cond.target} no-${tag}` : `${cond.target} ${tag}`;
    }
    case 'trick_payout':
      return `${cond.target} ${cap(cond.trick)}`;
    case 'weapon_proc':
      return cond.procKind === 'own' ? `${cond.target} triggers` : `${cond.target} ${cond.procKind}s`;
    case 'synergy_delta':
      return cond.attr === 'coins'
        ? `Earn ${cond.target} coins`
        : cond.attr === 'burn'
          ? `Burn ${cond.target} cards`
          : `+${cond.target} ${cond.attr}`;
    case 'board_state': {
      const n = cond.setsRequired ?? 3;
      if (cond.check === 'hearts_full') return `${n} at full hearts`;
      if (cond.check === 'has_shield') return `${n} while Shielded`;
      if (cond.check === 'board_at_least') return `${n} on ${cond.threshold}+ board`;
      if (cond.check === 'board_at_most') return `${n} on ≤${cond.threshold} board`;
      return `${n} at low hearts`;
    }
    case 'hazard_feat':
      return `${cond.target} ${cap(cond.hazardKind)}s`;
    case 'resource_action':
      switch (cond.action) {
        case 'healed': return `${cond.target} heals`;
        case 'hurt': return `Lose ${cond.target} hearts`;
        case 'heart_lost_or_spent': return `${cond.target} hearts spent`;
        case 'shield_gained': return `${cond.target} Shields`;
        case 'shield_blocked': return `${cond.target} blocks`;
        case 'hint_used_or_gained': return `${cond.target} Hints`;
        case 'hinted_set': return `${cond.target} Hinted`;
        case 'unhinted_set': return `${cond.target} unhinted`;
        case 'non_marked_set': return `${cond.target} unmarked`;
        case 'any_evolution_started': return `${cond.target} evolutions`;
        case 'link_created': return `${cond.target} Links`;
        case 'link_destroyed': return `${cond.target} broken Links`;
        case 'link_created_or_destroyed': return `${cond.target} Link events`;
        case 'sticky_broken': return `${cond.target} Sticky`;
        case 'pinata_broken': return `${cond.target} Piñatas`;
        case 'double_triggered': return `${cond.target} doubles`;
      }
    default:
      return formatSwapConditionText(cond, colorblind).slice(0, 22);
  }
};

/** Apply CVD colorblind `(O)` / `(B)` / `(P)` suffixes cleanly to color phrases. */
const applyColorblindTokens = (text: string, colorblind: boolean): string => {
  if (!colorblind) return text;
  return text
    .replace(/\bOrange\b(?!\s*\(O\))/g, 'Orange (O)')
    .replace(/\bBlue\b(?!\s*\(B\))/g, 'Blue (B)')
    .replace(/\bPurple\b(?!\s*\(P\))/g, 'Purple (P)');
};

// ─── Slot A: Deterministic Scaled Effect Builder ────────────────────────────

const buildScaledSlotAEffects = (
  procSpec: SlotAProcWeaponSpec,
  weapon: Weapon,
  powerScale: 1 | 1.5 | 2
): Effect[] => {
  switch (procSpec.effectKind) {
    case 'explosion':
      if (powerScale >= 2) return [{ do: 'explode', area: { shape: 'cross' } }];
      if (powerScale >= 1.5) return [{ do: 'explode', area: { shape: 'around_trigger', cols: 3, rows: 2 } }];
      return [{ do: 'explode', area: { shape: 'around_trigger', cols: 2, rows: 2 } }];
    case 'laser':
      if (powerScale >= 2) return [{ do: 'laser', area: { shape: 'cross' } }];
      if (powerScale >= 1.5) {
        const bonus = Math.max(3, Math.round((weapon.effects.laserDamage ?? 3) + 2));
        return [{ do: 'laser', area: { shape: 'matched_row' }, bonusDamage: bonus }];
      }
      return [{ do: 'laser', area: { shape: 'matched_row' } }];
    case 'fire':
      if (powerScale >= 2) return [{ do: 'ignite', count: 3, target: 'row' }];
      if (powerScale >= 1.5) return [{ do: 'ignite', count: 2, target: 'neighbors' }];
      return [{ do: 'ignite', count: 1, target: 'random' }];
    case 'ricochet':
      return [{ do: 'ricochet', count: powerScale >= 2 ? 4 : powerScale >= 1.5 ? 3 : 2 }];
    case 'echo':
      if (powerScale >= 2) return [{ do: 'autoSet' }, { do: 'damage', amount: 12 }];
      if (powerScale >= 1.5) return [{ do: 'autoSet' }, { do: 'damage', amount: 6 }];
      return [{ do: 'autoSet' }];
    case 'heal':
      if (powerScale >= 2) return [{ do: 'heal', amount: 1 }, { do: 'shield', amount: 1, scope: 'wave' }];
      if (powerScale >= 1.5) return [{ do: 'heal', amount: 1 }, { do: 'empowerBoard', amount: 2 }];
      return [{ do: 'heal', amount: 1 }];
    case 'growth':
      if (powerScale >= 2) return [{ do: 'growBoard', count: 2 }];
      if (powerScale >= 1.5) return [{ do: 'growBoard', count: 1 }, { do: 'empowerBoard', amount: 3 }];
      return [{ do: 'growBoard', count: 1 }];
    case 'link':
      return [{ do: 'link', count: powerScale >= 2 ? 3 : powerScale >= 1.5 ? 2 : 1 }];
    case 'hint':
      if (powerScale >= 2) return [{ do: 'hint', amount: 2 }];
      if (powerScale >= 1.5) return [{ do: 'hint', amount: 1 }, { do: 'empowerBoard', amount: 2 }];
      return [{ do: 'hint', amount: 1 }];
    case 'coin':
      if (powerScale >= 2) return [{ do: 'coins', amount: 6 }, { do: 'convert', to: 'gold', count: 1 }];
      if (powerScale >= 1.5) return [{ do: 'coins', amount: 4 }];
      return [{ do: 'coins', amount: 2 }];
    case 'time': {
      const baseSec = Math.max(2, Math.round(weapon.effects.timeGainAmount || 4));
      return [{ do: 'time', seconds: Math.max(2, Math.round(baseSec * powerScale)) }];
    }
    case 'rule_amp':
    case 'rule_pinata':
      return [];
  }
};

const scaleRuleProcEffects = (
  effectKind: 'rule_amp' | 'rule_pinata',
  originalEffects: readonly Effect[],
  powerScale: 1 | 1.5 | 2
): Effect[] => {
  if (effectKind === 'rule_amp') {
    const scaled: Effect[] = originalEffects.map(e =>
      e.do === 'damage' ? { ...e, amount: Math.round(e.amount * powerScale) } : { ...e }
    );
    if (powerScale >= 2) scaled.push({ do: 'doubleNext' });
    return scaled;
  }
  return originalEffects.map(e => {
    if (e.do !== 'makeSticky') return { ...e };
    const bounty = e.bounty ?? 14;
    if (powerScale >= 2) return { ...e, count: Math.max(2, (e.count ?? 1) * 2), bounty };
    if (powerScale >= 1.5) return { ...e, bounty: Math.round(bounty * 1.5) };
    return { ...e };
  });
};

const scaleCadenceEffects = (
  originalEffects: readonly Effect[],
  powerScale: 1 | 1.5 | 2
): Effect[] => {
  if (powerScale === 1) return originalEffects.map(e => ({ ...e }));
  return originalEffects.map(e => {
    if (e.do === 'damage') {
      return { ...e, amount: Math.max(1, Math.round(e.amount * powerScale)) };
    }
    if (e.do === 'empowerBoard') {
      return { ...e, amount: Math.max(1, Math.round(e.amount * powerScale)) };
    }
    if (e.do === 'simplify') {
      return { ...e, ms: Math.max(1000, Math.round(e.ms * powerScale)) };
    }
    if (e.do === 'convert') {
      return {
        ...e,
        count: powerScale >= 2 ? Math.max(2, Math.round(e.count * 2)) : e.count,
      };
    }
    if (e.do === 'ascendEvolution') {
      return { ...e, amount: Math.max(1, Math.round((e.amount ?? 1) * powerScale)) };
    }
    if (e.do === 'explode' && e.area.shape === 'random') {
      return {
        ...e,
        area: { ...e.area, count: Math.max(1, Math.round(e.area.count * powerScale)) },
      };
    }
    if (e.do === 'link') {
      return { ...e, count: Math.max(1, Math.round(e.count * powerScale)) };
    }
    return { ...e };
  });
};

// ─── Slot C: Pure Trait AST Inspector & Rewriter ────────────────────────────

const collectRefillTraits = (
  bias: RefillBiasSpec | undefined,
  colors: Color[],
  shapes: Shape[],
  numbers: ('same' | 'diff')[]
) => {
  if (!bias) return;
  // Positive / rewarded traits only — banished traits are NOT rewrite sources (`from`),
  // though they ARE swapped bijectively (`from <-> to`) when rewriting so a swap can never
  // self-banish its own required/rewarded trait.
  if (bias.forceColor && !colors.includes(bias.forceColor)) colors.push(bias.forceColor);
  if (bias.forceShape && !shapes.includes(bias.forceShape)) shapes.push(bias.forceShape);
  if (bias.balanced123 || bias.forbidSameNumber) {
    if (!numbers.includes('diff')) numbers.push('diff');
  }
  if (bias.forceNumber === 'same_as_matched' || bias.forbid123) {
    if (!numbers.includes('same')) numbers.push('same');
  }
};

const collectConditionTraits = (
  conds: readonly Condition[] | undefined,
  colors: Color[],
  shapes: Shape[],
  numbers: ('same' | 'diff')[]
) => {
  for (const c of conds ?? []) {
    if (c.kind === 'traitMatch') {
      const m = c.match;
      // Positive traits only; negative predicates (`noColor`/`noShape`) are rewritten bijectively.
      if ('color' in m && !colors.includes(m.color)) colors.push(m.color);
      if ('shape' in m && !shapes.includes(m.shape)) shapes.push(m.shape);
      if ('number' in m && !numbers.includes(m.number)) numbers.push(m.number);
    } else if (c.kind === 'traitOnBoardAtLeast') {
      if (c.color && !colors.includes(c.color)) colors.push(c.color);
      if (c.shape && !shapes.includes(c.shape)) shapes.push(c.shape);
    }
  }
};

const collectEffectsTraits = (
  effects: readonly Effect[] | undefined,
  colors: Color[],
  shapes: Shape[],
  numbers: ('same' | 'diff')[]
) => {
  for (const e of effects ?? []) {
    if (e.do === 'setRefillBias') collectRefillTraits(e.bias, colors, shapes, numbers);
    if (e.do === 'transformBoardCards') {
      if (e.toColor && !colors.includes(e.toColor)) colors.push(e.toColor);
      // When transforming `fromShape -> toShape` (e.g. "turn all Bolts into Circles"), the
      // primary trait the player builds around is `fromShape`; otherwise `toShape` is positive.
      if (e.fromShape) {
        if (!shapes.includes(e.fromShape)) shapes.push(e.fromShape);
      } else if (e.toShape && !shapes.includes(e.toShape)) {
        shapes.push(e.toShape);
      }
    }
    if ('thenEffects' in e && e.thenEffects) {
      collectEffectsTraits(e.thenEffects, colors, shapes, numbers);
    }
  }
};

const collectModifiersTraits = (
  modifiers: Modifiers | undefined,
  colors: Color[],
  shapes: Shape[],
  numbers: ('same' | 'diff')[]
) => {
  if (!modifiers) return;
  collectRefillTraits(modifiers.refillBias, colors, shapes, numbers);
  collectRefillTraits(modifiers.echoRefillBias, colors, shapes, numbers);
  for (const x of modifiers.conditionalDamage ?? []) collectConditionTraits(x.when, colors, shapes, numbers);
  for (const x of modifiers.conditionalMultiplier ?? []) collectConditionTraits(x.when, colors, shapes, numbers);
  for (const x of modifiers.setDamagePerScale ?? []) collectConditionTraits(x.when, colors, shapes, numbers);
  for (const x of modifiers.setMultPerScale ?? []) collectConditionTraits(x.when, colors, shapes, numbers);
  for (const x of modifiers.evoDamage ?? []) collectConditionTraits(x.when, colors, shapes, numbers);
  for (const x of modifiers.evoMultiplier ?? []) collectConditionTraits(x.when, colors, shapes, numbers);
};

interface ReferencedTraits {
  colors: Color[];
  shapes: Shape[];
  numbers: ('same' | 'diff')[];
}

const referencedTraitsOfRules = (rules?: readonly Rule[], modifiers?: Modifiers): ReferencedTraits => {
  const colors: Color[] = [];
  const shapes: Shape[] = [];
  const numbers: ('same' | 'diff')[] = [];
  for (const r of rules ?? []) {
    collectConditionTraits(r.when, colors, shapes, numbers);
    collectEffectsTraits(r.effects, colors, shapes, numbers);
  }
  collectModifiersTraits(modifiers, colors, shapes, numbers);
  return { colors, shapes, numbers };
};

const referencedTraitsOfEvo = (def: WeaponEvolutionDef): ReferencedTraits => {
  const colors: Color[] = [];
  const shapes: Shape[] = [];
  const numbers: ('same' | 'diff')[] = [];
  const cond = def.condition;
  // Positive required traits only — `exclude: true` ("without Orange", "non-Bolt") are anti-trait
  // banishes and must not be turned into a swap target by positive color/shape dye lenses.
  if (cond.kind === 'color_set' && !cond.exclude && cond.color !== 'any_same') colors.push(cond.color);
  if (cond.kind === 'shape_set' && !cond.exclude && cond.shape !== 'any_same' && cond.shape !== 'all_diff') shapes.push(cond.shape);
  if (cond.kind === 'number_set') numbers.push(cond.mode);
  for (const r of def.source.rules ?? []) {
    collectConditionTraits(r.when, colors, shapes, numbers);
    collectEffectsTraits(r.effects, colors, shapes, numbers);
  }
  collectEffectsTraits(def.openingEffects, colors, shapes, numbers);
  collectEffectsTraits(def.onAscend, colors, shapes, numbers);
  collectModifiersTraits(def.source.modifiers, colors, shapes, numbers);
  return { colors, shapes, numbers };
};

type ConcreteTraitSwap =
  | { axis: 'color'; from: Color; to: Color }
  | { axis: 'shape'; from: Shape; to: Shape }
  | { axis: 'number'; from: 'same' | 'diff'; to: 'same' | 'diff' };

/**
 * Resolve `'any'` deterministically to the primary positive trait on that axis if it differs
 * from `to`. If the primary positive trait already equals `to` (or no positive trait exists),
 * the swap is a no-op / ineligible.
 */
const resolveConcreteTraitSwap = (
  payload: TraitSwapPayload,
  refs: ReferencedTraits
): ConcreteTraitSwap | null => {
  if (payload.axis === 'color') {
    const from =
      payload.from === 'any'
        ? refs.colors.length > 0 && refs.colors[0] !== payload.to
          ? refs.colors[0]
          : undefined
        : refs.colors.includes(payload.from) && payload.from !== payload.to
          ? payload.from
          : undefined;
    return from ? { axis: 'color', from, to: payload.to } : null;
  }
  if (payload.axis === 'shape') {
    const from =
      payload.from === 'any'
        ? refs.shapes.length > 0 && refs.shapes[0] !== payload.to
          ? refs.shapes[0]
          : undefined
        : refs.shapes.includes(payload.from) && payload.from !== payload.to
          ? payload.from
          : undefined;
    return from ? { axis: 'shape', from, to: payload.to } : null;
  }
  const targetFrom: 'same' | 'diff' = payload.from === 'any' ? (payload.to === 'diff' ? 'same' : 'diff') : payload.from;
  if (targetFrom === payload.to || !refs.numbers.includes(targetFrom)) return null;
  return { axis: 'number', from: targetFrom, to: payload.to };
};

/** Bijective trait mapping (`from <-> to`) so banished / negative / partner traits never collide. */
const bijectColor = (c: Color, from: Color, to: Color): Color => (c === from ? to : c === to ? from : c);
const bijectShape = (s: Shape, from: Shape, to: Shape): Shape => (s === from ? to : s === to ? from : s);

const rewriteRefillBias = (bias: RefillBiasSpec | undefined, swap: ConcreteTraitSwap): RefillBiasSpec | undefined => {
  if (!bias) return bias;
  let changed = false;
  const next: RefillBiasSpec = { ...bias };
  if (swap.axis === 'color') {
    if (next.forceColor === swap.from || next.forceColor === swap.to) {
      next.forceColor = bijectColor(next.forceColor, swap.from, swap.to);
      changed = true;
    }
    if (next.banishColors?.some(c => c === swap.from || c === swap.to)) {
      next.banishColors = [...new Set(next.banishColors.map(c => bijectColor(c, swap.from, swap.to)))];
      changed = true;
    }
  } else if (swap.axis === 'shape') {
    if (next.forceShape === swap.from || next.forceShape === swap.to) {
      next.forceShape = bijectShape(next.forceShape, swap.from, swap.to);
      changed = true;
    }
    if (next.banishShapes?.some(s => s === swap.from || s === swap.to)) {
      next.banishShapes = [...new Set(next.banishShapes.map(s => bijectShape(s, swap.from, swap.to)))];
      changed = true;
    }
  } else {
    if (swap.from === 'same' && swap.to === 'diff') {
      if (next.forceNumber === 'same_as_matched') {
        delete next.forceNumber;
        next.balanced123 = true;
        changed = true;
      }
      if (next.forbid123) {
        delete next.forbid123;
        next.forbidSameNumber = true;
        changed = true;
      }
    } else if (swap.from === 'diff' && swap.to === 'same') {
      if (next.balanced123) {
        delete next.balanced123;
        next.forceNumber = 'same_as_matched';
        changed = true;
      }
      if (next.forbidSameNumber) {
        delete next.forbidSameNumber;
        next.forbid123 = true;
        changed = true;
      }
    }
  }
  return changed ? next : bias;
};

const rewriteTraitPredicate = (pred: TraitPredicate, swap: ConcreteTraitSwap): { pred: TraitPredicate; changed: boolean } => {
  if (swap.axis === 'color') {
    if ('color' in pred && (pred.color === swap.from || pred.color === swap.to)) {
      return { pred: { color: bijectColor(pred.color, swap.from, swap.to) }, changed: true };
    }
    if ('noColor' in pred && (pred.noColor === swap.from || pred.noColor === swap.to)) {
      return { pred: { noColor: bijectColor(pred.noColor, swap.from, swap.to) }, changed: true };
    }
  } else if (swap.axis === 'shape') {
    if ('shape' in pred && (pred.shape === swap.from || pred.shape === swap.to)) {
      return { pred: { shape: bijectShape(pred.shape, swap.from, swap.to) }, changed: true };
    }
    if ('noShape' in pred && (pred.noShape === swap.from || pred.noShape === swap.to)) {
      return { pred: { noShape: bijectShape(pred.noShape, swap.from, swap.to) }, changed: true };
    }
  } else {
    if ('number' in pred && pred.number === swap.from) return { pred: { number: swap.to }, changed: true };
  }
  return { pred, changed: false };
};

const rewriteConditions = (
  conds: readonly Condition[] | undefined,
  swap: ConcreteTraitSwap
): { conds: Condition[] | undefined; changed: boolean } => {
  if (!conds || conds.length === 0) return { conds: conds ? [...conds] : undefined, changed: false };
  let changed = false;
  const out = conds.map(c => {
    if (c.kind === 'traitMatch') {
      const res = rewriteTraitPredicate(c.match, swap);
      if (res.changed) {
        changed = true;
        return { ...c, match: res.pred };
      }
    } else if (c.kind === 'traitOnBoardAtLeast') {
      if (swap.axis === 'color' && c.color && (c.color === swap.from || c.color === swap.to)) {
        changed = true;
        return { ...c, color: bijectColor(c.color, swap.from, swap.to) };
      }
      if (swap.axis === 'shape' && c.shape && (c.shape === swap.from || c.shape === swap.to)) {
        changed = true;
        return { ...c, shape: bijectShape(c.shape, swap.from, swap.to) };
      }
    }
    return c;
  });
  return { conds: changed ? out : [...conds], changed };
};

const rewriteEffects = (
  effects: readonly Effect[] | undefined,
  swap: ConcreteTraitSwap
): { effects: Effect[] | undefined; changed: boolean } => {
  if (!effects) return { effects: undefined, changed: false };
  let changed = false;
  const out = effects.map(e => {
    if (e.do === 'setRefillBias') {
      const nb = rewriteRefillBias(e.bias, swap);
      if (nb && nb !== e.bias) {
        changed = true;
        return { ...e, bias: nb };
      }
    } else if (e.do === 'transformBoardCards') {
      let local = false;
      const copy = { ...e };
      if (swap.axis === 'color' && copy.toColor && (copy.toColor === swap.from || copy.toColor === swap.to)) {
        copy.toColor = bijectColor(copy.toColor, swap.from, swap.to);
        local = true;
      }
      if (swap.axis === 'shape') {
        if (copy.fromShape && (copy.fromShape === swap.from || copy.fromShape === swap.to)) {
          copy.fromShape = bijectShape(copy.fromShape, swap.from, swap.to);
          local = true;
        }
        if (copy.toShape && (copy.toShape === swap.from || copy.toShape === swap.to)) {
          copy.toShape = bijectShape(copy.toShape, swap.from, swap.to);
          local = true;
        }
      }
      if (local) {
        changed = true;
        return copy;
      }
    } else if ('thenEffects' in e && e.thenEffects) {
      const nested = rewriteEffects(e.thenEffects, swap);
      if (nested.changed && nested.effects) {
        changed = true;
        return { ...e, thenEffects: nested.effects } as Effect;
      }
    }
    return e;
  });
  return { effects: changed ? out : [...effects], changed };
};

const rewriteRules = (
  rules: readonly Rule[] | undefined,
  swap: ConcreteTraitSwap
): { rules: Rule[] | undefined; changed: boolean } => {
  if (!rules) return { rules: undefined, changed: false };
  let changed = false;
  const out = rules.map(r => {
    const wc = rewriteConditions(r.when, swap);
    const ec = rewriteEffects(r.effects, swap);
    if (!wc.changed && !ec.changed) return r;
    changed = true;
    const nextRule: Rule = {
      ...r,
      ...(wc.conds ? { when: wc.conds } : {}),
      effects: ec.effects ?? r.effects,
    };
    return markSwappedRule(nextRule);
  });
  return { rules: changed ? out : [...rules], changed };
};

const rewriteModifiers = (
  modifiers: Modifiers | undefined,
  swap: ConcreteTraitSwap
): { modifiers: Modifiers | undefined; changed: boolean } => {
  if (!modifiers) return { modifiers: undefined, changed: false };
  let changed = false;
  const next: Modifiers = { ...modifiers };
  if (next.refillBias) {
    const nb = rewriteRefillBias(next.refillBias, swap);
    if (nb && nb !== next.refillBias) {
      next.refillBias = nb;
      changed = true;
    }
  }
  if (next.echoRefillBias) {
    const nb = rewriteRefillBias(next.echoRefillBias, swap);
    if (nb && nb !== next.echoRefillBias) {
      next.echoRefillBias = nb;
      changed = true;
    }
  }
  if (next.conditionalDamage) {
    let any = false;
    const mapped = next.conditionalDamage.map(item => {
      const res = rewriteConditions(item.when, swap);
      if (res.changed && res.conds) {
        any = true;
        return { ...item, when: res.conds };
      }
      return item;
    });
    if (any) {
      next.conditionalDamage = mapped;
      changed = true;
    }
  }
  if (next.conditionalMultiplier) {
    let any = false;
    const mapped = next.conditionalMultiplier.map(item => {
      const res = rewriteConditions(item.when, swap);
      if (res.changed && res.conds) {
        any = true;
        return { ...item, when: res.conds };
      }
      return item;
    });
    if (any) {
      next.conditionalMultiplier = mapped;
      changed = true;
    }
  }
  if (next.setDamagePerScale) {
    let any = false;
    const mapped = next.setDamagePerScale.map(item => {
      const res = rewriteConditions(item.when, swap);
      if (res.changed && res.conds) {
        any = true;
        return { ...item, when: res.conds };
      }
      return item;
    });
    if (any) {
      next.setDamagePerScale = mapped;
      changed = true;
    }
  }
  if (next.setMultPerScale) {
    let any = false;
    const mapped = next.setMultPerScale.map(item => {
      const res = rewriteConditions(item.when, swap);
      if (res.changed && res.conds) {
        any = true;
        return { ...item, when: res.conds };
      }
      return item;
    });
    if (any) {
      next.setMultPerScale = mapped;
      changed = true;
    }
  }
  if (next.evoDamage) {
    let any = false;
    const mapped = next.evoDamage.map(item => {
      const res = rewriteConditions(item.when, swap);
      if (res.changed && res.conds) {
        any = true;
        return { ...item, when: res.conds };
      }
      return item;
    });
    if (any) {
      next.evoDamage = mapped;
      changed = true;
    }
  }
  if (next.evoMultiplier) {
    let any = false;
    const mapped = next.evoMultiplier.map(item => {
      const res = rewriteConditions(item.when, swap);
      if (res.changed && res.conds) {
        any = true;
        return { ...item, when: res.conds };
      }
      return item;
    });
    if (any) {
      next.evoMultiplier = mapped;
      changed = true;
    }
  }
  return { modifiers: changed ? next : modifiers, changed };
};

const rewriteEvoConditionTrait = (
  cond: EvolutionCondition,
  swap: ConcreteTraitSwap
): { cond: EvolutionCondition; changed: boolean } => {
  if (swap.axis === 'color' && cond.kind === 'color_set' && cond.color === swap.from) {
    return { cond: { ...cond, color: swap.to }, changed: true };
  }
  if (swap.axis === 'shape' && cond.kind === 'shape_set' && cond.shape === swap.from) {
    return { cond: { ...cond, shape: swap.to }, changed: true };
  }
  if (swap.axis === 'number' && cond.kind === 'number_set' && cond.mode === swap.from) {
    return { cond: { ...cond, mode: swap.to }, changed: true };
  }
  return { cond, changed: false };
};

const rewriteTraitProse = (text: string, swap: ConcreteTraitSwap, colorblind = false): string => {
  if (swap.axis === 'color') {
    const fromWord = cap(cardColorLabel(swap.from, false));
    const toWord = cap(cardColorLabel(swap.to, false));
    const fromOut = colorLabel(swap.from, colorblind);
    const toOut = colorLabel(swap.to, colorblind);
    // Atomic single-pass bijective swap (`from <-> to`) so banished / partner colors never collide.
    const re = new RegExp(`\\b(?:(${fromWord})(?:\\s*\\([OBP]\\))?|(${toWord})(?:\\s*\\([OBP]\\))?)\\b`, 'g');
    return text.replace(re, (_m, isFrom) => (isFrom ? toOut : fromOut));
  }
  if (swap.axis === 'shape') {
    const fromPl = shapePlural(swap.from);
    const toPl = shapePlural(swap.to);
    const fromSg = shapeSingular(swap.from);
    const toSg = shapeSingular(swap.to);
    const re = new RegExp(`\\b(?:(${fromPl})|(${fromSg})|(${toPl})|(${toSg}))\\b`, 'g');
    return text.replace(re, (_m, fPl, fSg, tPl) => (fPl ? toPl : fSg ? toSg : tPl ? fromPl : fromSg));
  }
  if (swap.from === 'same' && swap.to === 'diff') {
    return text
      .replace(/\bsame-number matches\b/gi, 'Ascending Matches (1-2-3)')
      .replace(/\bsame-number\b/gi, '1-2-3 Ascending');
  }
  return text
    .replace(/\bAscending Matches \(1-2-3\)/g, 'same-number matches')
    .replace(/\bAscending Match \(1-2-3\)/g, 'same-number match')
    .replace(/\b1-2-3\b/g, 'same-number');
};

const replaceSynergyList = (
  list: readonly SynergyAttrId[] | undefined,
  fromAttr: SynergyAttrId,
  toAttr: SynergyAttrId
): readonly SynergyAttrId[] | undefined => {
  if (!list) return list;
  const mapped = list.map(a => (a === fromAttr ? toAttr : a === toAttr ? fromAttr : a));
  return [...new Set(mapped)];
};

const synergyForTrait = (swap: ConcreteTraitSwap): { fromAttr: SynergyAttrId; toAttr: SynergyAttrId } => {
  if (swap.axis === 'color') return { fromAttr: COLOR_SYNERGY[swap.from], toAttr: COLOR_SYNERGY[swap.to] };
  if (swap.axis === 'shape') return { fromAttr: SHAPE_SYNERGY[swap.from], toAttr: SHAPE_SYNERGY[swap.to] };
  return { fromAttr: NUMBER_SYNERGY[swap.from], toAttr: NUMBER_SYNERGY[swap.to] };
};

// ─── Runtime Weapon Resolver (`applySwapsToWeapon`) ─────────────────────────

/**
 * Apply active Weapon Swaps (Slot A `base_trigger` & Slot C `trait`) onto a built
 * Armory weapon without mutating the input. Preserves all damage, bridge, and rider stats.
 */
export const applySwapsToWeapon = (
  weapon: Weapon,
  swaps?: readonly AppliedWeaponSwap[] | Readonly<Record<string, AppliedWeaponSwap>>,
  _build?: unknown,
  _grown?: Readonly<Record<string, number>>
): Weapon => {
  const active = swapsForWeapon(swaps, weapon.id);
  if (active.length === 0) return weapon;

  let next: AdventureWeapon = {
    ...(weapon as AdventureWeapon),
    effects: { ...weapon.effects },
    ...( (weapon as AdventureWeapon).rules ? { rules: [...(weapon as AdventureWeapon).rules!] } : {}),
    ...( (weapon as AdventureWeapon).modifiers ? { modifiers: { ...(weapon as AdventureWeapon).modifiers! } } : {}),
  };
  let mutated = false;

  for (const swap of active) {
    const payload = swap.payload;

    if (payload.slot === 'base_trigger') {
      const spec = payload.spec;
      const procSpec = SLOT_A_PROC_SPECS[weapon.id];
      const cadenceDonor = FIXED_CADENCE_DONORS[weapon.id];

      if (procSpec) {
        // Hard loop-safety guard: reject self-referential proc triggers (e.g. healed on Mending Charm)
        if (procSpec.procKind && spec.forbidsProcKinds?.includes(procSpec.procKind)) {
          continue;
        }
        if (procSpec.chanceStat) {
          // Zero ONLY primary chance stat; preserve damage, bridge, maxHealth, chain, and riders
          (next.effects as Record<string, unknown>)[procSpec.chanceStat] = 0;
          const scaledEffects = buildScaledSlotAEffects(procSpec, next, spec.powerScale);
          const swapRule: Rule = markSwappedRule({
            trigger: spec.trigger,
            ...(spec.when && spec.when.length > 0 ? { when: [...spec.when] } : {}),
            effects: scaledEffects,
            callout: procSpec.callout,
            maxPerTurn: spec.maxPerTurn ?? 2,
          });
          next.rules = [...(next.rules ?? []), swapRule];
          const badge = powerBadgeForScalePct(spec.powerScalePct);
          const powerSuffix = badge && badge !== 'Guaranteed' ? ` (${badge})` : '';
          next.description = `${spec.leadIn} ${procSpec.payoffSummary}${powerSuffix}.`;
          next.shortDescription = `${spec.phrase}: ${procSpec.payoffSummary}${powerSuffix}`;
          mutated = true;
        } else if (procSpec.procRuleIndex !== undefined && next.rules?.[procSpec.procRuleIndex]) {
          const orig = next.rules[procSpec.procRuleIndex];
          const effectKind = procSpec.effectKind as 'rule_amp' | 'rule_pinata';
          const scaledEffects = scaleRuleProcEffects(effectKind, orig.effects, spec.powerScale);
          const patched = markSwappedRule({
            ...orig,
            trigger: spec.trigger,
            when: spec.when && spec.when.length > 0 ? [...spec.when] : undefined,
            effects: scaledEffects,
            callout: procSpec.callout,
            maxPerTurn: spec.maxPerTurn ?? 2,
          });
          next.rules = next.rules.map((r, i) => (i === procSpec.procRuleIndex ? patched : r));
          const badge = powerBadgeForScalePct(spec.powerScalePct);
          const powerSuffix = badge && badge !== 'Guaranteed' ? ` (${badge})` : '';
          next.description = `${spec.leadIn} ${procSpec.payoffSummary}${powerSuffix}.`;
          next.shortDescription = `${spec.phrase}: ${procSpec.payoffSummary}${powerSuffix}`;
          mutated = true;
        }
      } else if (cadenceDonor && next.rules?.[cadenceDonor.donorRuleIndex]) {
        const orig = next.rules[cadenceDonor.donorRuleIndex];
        if (!spec.when?.length && triggersEqual(orig.trigger, spec.trigger)) {
          continue;
        }
        const scaledEffects = scaleCadenceEffects(orig.effects, spec.powerScale);
        const patched = markSwappedRule({
          ...orig,
          trigger: spec.trigger,
          when: spec.when && spec.when.length > 0 ? [...spec.when] : undefined,
          effects: scaledEffects,
          maxPerTurn: spec.maxPerTurn ?? 2,
        });
        next.rules = next.rules.map((r, i) => (i === cadenceDonor.donorRuleIndex ? patched : r));
        const badge = powerBadgeForScalePct(spec.powerScalePct);
        const powerSuffix = badge && badge !== 'Guaranteed' ? ` (${badge})` : '';
        next.description = `${spec.leadIn} ${cadenceDonor.payoffSummary}${powerSuffix}.`;
        next.shortDescription = `${spec.phrase}: ${cadenceDonor.payoffSummary}${powerSuffix}`;
        mutated = true;
      }
    } else if (payload.slot === 'trait' && payload.scope !== 'evo_only') {
      const refs = referencedTraitsOfRules(next.rules, next.modifiers);
      const concrete = resolveConcreteTraitSwap(payload.trait, refs);
      if (concrete) {
        const rr = rewriteRules(next.rules, concrete);
        const rm = rewriteModifiers(next.modifiers, concrete);
        if (rr.changed || rm.changed) {
          if (rr.rules) next.rules = rr.rules;
          if (rm.modifiers) next.modifiers = rm.modifiers;
          next.description = rewriteTraitProse(next.description, concrete, false);
          next.shortDescription = rewriteTraitProse(next.shortDescription, concrete, false);
          mutated = true;
        }
      }
    }
  }

  return mutated ? next : weapon;
};

// ─── Slot B Condition Target Helper ─────────────────────────────────────────

const reduceEvolutionConditionTarget = (
  cond: EvolutionCondition,
  delta: number
): EvolutionCondition | null => {
  if (delta <= 0) return null;
  switch (cond.kind) {
    case 'trait_cycle':
      return null;
    case 'combo_reach':
    case 'board_state': {
      const cur = cond.setsRequired ?? 3;
      const nextTarget = Math.max(2, cur - delta);
      if (nextTarget === cur) return null;
      return { ...cond, setsRequired: nextTarget };
    }
    case 'sets_or_proc': {
      const nextTarget = Math.max(2, cond.target - delta);
      const nextAlt = Math.max(2, cond.altSetsTarget - delta);
      if (nextTarget === cond.target && nextAlt === cond.altSetsTarget) return null;
      return { ...cond, target: nextTarget, altSetsTarget: nextAlt };
    }
    case 'understudy_mirror': {
      const cur = cond.target ?? 3;
      const nextTarget = Math.max(2, cur - delta);
      if (nextTarget === cur) return null;
      return { ...cond, target: nextTarget };
    }
    default: {
      const nextTarget = Math.max(2, cond.target - delta);
      if (nextTarget === cond.target) return null;
      return { ...cond, target: nextTarget };
    }
  }
};

// ─── Runtime Evolution Resolver (`resolveWeaponEvolution`) ──────────────────

/**
 * Resolve a Per-Weapon Evolution definition with all active Slot B (`evo_condition`),
 * Slot C (`trait`), and Slot D (`evo_rule`) swaps applied. Pure and zero-mutation.
 */
export const resolveWeaponEvolution = (
  evoId: string,
  swaps?: readonly AppliedWeaponSwap[] | Readonly<Record<string, AppliedWeaponSwap>>
): WeaponEvolutionDef | undefined => {
  const base = getWeaponEvolution(evoId);
  if (!base) return undefined;
  const active = swapsForWeapon(swaps, base.weaponId).filter(
    s => !s.evoId || s.evoId === evoId
  );
  if (active.length === 0) return base;

  let next: WeaponEvolutionDef = base;
  let mutated = false;

  const ensureClone = () => {
    if (!mutated) {
      next = {
        ...base,
        source: {
          ...(base.source.rules ? { rules: [...base.source.rules] } : {}),
          ...(base.source.modifiers ? { modifiers: { ...base.source.modifiers } } : {}),
        },
        ...(base.openingEffects ? { openingEffects: [...base.openingEffects] } : {}),
        ...(base.onAscend ? { onAscend: [...base.onAscend] } : {}),
        ...(base.enables ? { enables: [...base.enables] } : {}),
        ...(base.payoffs ? { payoffs: [...base.payoffs] } : {}),
        ...(base.anti ? { anti: [...base.anti] } : {}),
        synergyTags: [...base.synergyTags],
      };
      mutated = true;
    }
  };

  for (const swap of active) {
    const payload = swap.payload;

    if (payload.slot === 'evo_condition') {
      if (payload.evoId && payload.evoId !== evoId) continue;
      if (payload.mode === 'replace' && payload.condition) {
        ensureClone();
        next.condition = payload.condition;
        next.swappedCondition = true;
        if (payload.overchargeTarget !== undefined) {
          next.swappedOverchargeTarget = payload.overchargeTarget;
        }
        next.conditionText = formatSwapConditionText(payload.condition, false);
        next.conditionShort = formatSwapConditionShort(payload.condition, false);
        if (payload.addsSynergy.length > 0) {
          next.payoffs = [...new Set([...(next.payoffs ?? []), ...payload.addsSynergy])];
          next.synergyTags = [...new Set([...next.synergyTags, ...payload.addsSynergy])];
        }
      } else if (payload.mode === 'reduce_target') {
        const reduced = reduceEvolutionConditionTarget(next.condition, payload.targetDelta ?? 1);
        if (reduced) {
          ensureClone();
          next.condition = reduced;
          next.swappedCondition = true;
          next.conditionText = formatSwapConditionText(reduced, false);
          next.conditionShort = formatSwapConditionShort(reduced, false);
        }
      }
    } else if (payload.slot === 'trait') {
      const refs = referencedTraitsOfEvo(next);
      const concrete = resolveConcreteTraitSwap(payload.trait, refs);
      if (concrete) {
        const rc = rewriteEvoConditionTrait(next.condition, concrete);
        const rr = rewriteRules(next.source.rules, concrete);
        const ro = rewriteEffects(next.openingEffects, concrete);
        const ra = rewriteEffects(next.onAscend, concrete);
        const rm = rewriteModifiers(next.source.modifiers, concrete);
        if (rc.changed || rr.changed || ro.changed || ra.changed || rm.changed) {
          ensureClone();
          if (rc.changed) {
            next.condition = rc.cond;
            next.conditionText = formatSwapConditionText(rc.cond, false);
            next.conditionShort = formatSwapConditionShort(rc.cond, false);
          }
          if (rr.changed && rr.rules) next.source = { ...next.source, rules: rr.rules };
          if (rm.changed && rm.modifiers) next.source = { ...next.source, modifiers: rm.modifiers };
          if (ro.changed && ro.effects) next.openingEffects = ro.effects;
          if (ra.changed && ra.effects) next.onAscend = ra.effects;
          next.tagline = rewriteTraitProse(next.tagline, concrete, false);
          if (next.shortVerb) next.shortVerb = rewriteTraitProse(next.shortVerb, concrete, false);
          const { fromAttr, toAttr } = synergyForTrait(concrete);
          next.enables = replaceSynergyList(next.enables, fromAttr, toAttr);
          next.payoffs = replaceSynergyList(next.payoffs, fromAttr, toAttr);
          next.anti = replaceSynergyList(next.anti, fromAttr, toAttr);
          next.synergyTags = [...new Set(next.synergyTags.map(a => (a === fromAttr ? toAttr : a === toAttr ? fromAttr : a)))];
        }
      }
    } else if (payload.slot === 'evo_rule') {
      const patch = payload.patch;
      if (patch.evoId !== evoId) continue;
      const rules = next.source.rules;
      if (!rules || patch.ruleIndex < 0 || patch.ruleIndex >= rules.length) continue;
      ensureClone();
      const targetIndices = new Set<number>([patch.ruleIndex, ...(patch.alsoRuleIndices ?? [])]);
      const applyRulePatch = (orig: Rule, idx: number): Rule => {
        const isPrimary = idx === patch.ruleIndex;
        const siblingChanceWhen = !isPrimary ? orig.when?.filter(c => c.kind === 'chance') : undefined;
        const nextWhen =
          patch.when && patch.when.length > 0
            ? [...patch.when, ...(siblingChanceWhen ?? [])]
            : siblingChanceWhen && siblingChanceWhen.length > 0
              ? [...siblingChanceWhen]
              : undefined;
        const patched: Rule = {
          ...orig,
          trigger: patch.trigger,
          when: nextWhen,
        };
        if (isPrimary) {
          if (patch.everyNth !== undefined) patched.everyNth = patch.everyNth;
          else delete patched.everyNth;
          if (patch.effectsOverride) patched.effects = [...patch.effectsOverride];
        }
        return markSwappedRule(patched);
      };
      next.source = {
        ...next.source,
        rules: next.source.rules!.map((r, i) => (targetIndices.has(i) ? applyRulePatch(r, i) : r)),
      };
      if (next.tagline.includes(patch.beforePhrase)) {
        next.tagline = next.tagline.replace(patch.beforePhrase, patch.afterPhrase);
      }
      next.shortVerb = patch.afterShortVerb;
      if (patch.addsSynergy.length > 0) {
        next.payoffs = [...new Set([...(next.payoffs ?? []), ...patch.addsSynergy])];
        next.synergyTags = [...new Set([...next.synergyTags, ...patch.addsSynergy])];
      }
    }
  }

  return next;
};

// ─── Before -> After Diff Builder (`buildWeaponSwapDiff`) ───────────────────

const SLOT_LABELS: Record<SwapSlotKind, string> = {
  base_trigger: 'TRIGGER SWAP',
  evo_condition: 'EVOLUTION UNLOCK SWAP',
  trait: 'TRAIT SWAP',
  evo_rule: 'EVOLUTION RULE SWAP',
  cross_weapon: 'CROSS-WEAPON SWAP',
};

const buildSegments = (
  prefixText: string,
  beforePhrase: string,
  afterPhrase: string,
  suffixText: string
): WeaponSwapDiffSegment[] => {
  const segs: WeaponSwapDiffSegment[] = [];
  if (prefixText) segs.push({ text: prefixText, tone: 'plain' });
  if (beforePhrase) segs.push({ text: beforePhrase, tone: 'removed' });
  if (afterPhrase) segs.push({ text: afterPhrase, tone: 'added' });
  if (suffixText) segs.push({ text: suffixText, tone: 'plain' });
  return segs;
};

/** Split two strings into maximal common word-boundary prefix + changed middle + common suffix. */
const splitCommonAffixes = (
  before: string,
  after: string
): { prefixText: string; beforePhrase: string; afterPhrase: string; suffixText: string } => {
  if (before === after) {
    return { prefixText: '', beforePhrase: before, afterPhrase: after, suffixText: '' };
  }
  const bTokens = before.split(/(\s+)/);
  const aTokens = after.split(/(\s+)/);
  let start = 0;
  while (start < bTokens.length && start < aTokens.length && bTokens[start] === aTokens[start]) {
    start++;
  }
  let end = 0;
  while (
    end < bTokens.length - start &&
    end < aTokens.length - start &&
    bTokens[bTokens.length - 1 - end] === aTokens[aTokens.length - 1 - end]
  ) {
    end++;
  }
  const prefixText = bTokens.slice(0, start).join('');
  const suffixText = end > 0 ? bTokens.slice(bTokens.length - end).join('') : '';
  const beforePhrase = bTokens.slice(start, bTokens.length - end).join('');
  const afterPhrase = aTokens.slice(start, aTokens.length - end).join('');
  return { prefixText, beforePhrase, afterPhrase, suffixText };
};

const ordinal = (n: number): string => {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1: return `${n}st`;
    case 2: return `${n}nd`;
    case 3: return `${n}rd`;
    default: return `${n}th`;
  }
};

const extractWeaponTriggerPhrase = (
  weapon: Weapon,
  procSpec: SlotAProcWeaponSpec | undefined,
  cadenceDonor: FixedCadenceDonorSpec | undefined
): string => {
  if (cadenceDonor && !procSpec) {
    const liveRule = (weapon as AdventureWeapon).rules?.[cadenceDonor.donorRuleIndex];
    if (liveRule?.trigger.on === 'everyNthSet') {
      return `On every ${ordinal(liveRule.trigger.n)} match,`;
    }
    if (liveRule?.trigger.on === 'setsWithin') {
      const secs = Math.round((liveRule.trigger.withinMs / 1000) * 10) / 10;
      return `After ${liveRule.trigger.count} matches within ${secs}s,`;
    }
    return cap(cadenceDonor.beforeTriggerPhrase);
  }
  const desc = weapon.description;
  const traitPctMatch = /(All-(?:Circle|Triangle|Bolt|Orange|Blue|Purple) matches have an? \d+% chance)/i.exec(desc);
  if (traitPctMatch) return cap(traitPctMatch[1]);
  if (procSpec?.chanceStat) {
    const pct = Math.round(Number((weapon.effects as Record<string, unknown>)[procSpec.chanceStat] ?? 0));
    if (pct > 0) return `${pct}% chance per match`;
  }
  const pctMatch = /(?:Each match has an? \d+% chance|\d+% (?:blast )?chance per match)/i.exec(desc);
  if (pctMatch) return cap(pctMatch[0]);
  return 'Chance per match';
};

const resolveVisualMeta = (
  swap: AppliedWeaponSwap
): { icon: IconName; accent: string; name: string } => {
  if (swap.lensId) {
    const lens = getSwapLens(swap.lensId);
    if (lens) return { icon: lens.icon, accent: lens.accent, name: lens.name };
  }
  const def = getWeaponSwapDef(swap.swapId);
  if (def) return { icon: def.icon, accent: def.accent, name: def.name };
  if (swap.slot === 'cross_weapon') {
    return { icon: 'lorc/body-swapping', accent: '#B45309', name: swap.label };
  }
  return { icon: 'delapouite/card-exchange', accent: '#0F766E', name: swap.label };
};

const unswappedWeapon = (weaponId: string, builds?: WeaponBuilds): Weapon | undefined => {
  const base = armoryBaseWeapon(weaponId);
  if (!base) return undefined;
  return buildWeapon(base, builds?.[weaponId] ?? BASE_BUILD);
};

export interface BuildSwapDiffOptions {
  evoId?: string;
  builds?: WeaponBuilds;
  colorblind?: boolean;
}

const buildSingleDiff = (
  weaponId: string,
  swap: AppliedWeaponSwap,
  opts?: BuildSwapDiffOptions
): WeaponSwapDiffVM => {
  const colorblind = Boolean(opts?.colorblind);
  const visual = resolveVisualMeta(swap);
  const slotLabel = SLOT_LABELS[swap.slot];
  const baseWeapon = unswappedWeapon(weaponId, opts?.builds);
  const payload = swap.payload;

  // ── Slot A (`base_trigger`) ──
  if (payload.slot === 'base_trigger') {
    const spec = payload.spec;
    const procSpec = SLOT_A_PROC_SPECS[weaponId];
    const cadenceDonor = FIXED_CADENCE_DONORS[weaponId];
    const isCadenceLeadIn = Boolean(!procSpec && cadenceDonor);
    const beforeTrigger = cap(
      baseWeapon
        ? extractWeaponTriggerPhrase(baseWeapon, procSpec, cadenceDonor)
        : 'Chance per match'
    );
    const afterLeadIn = cap(applyColorblindTokens(spec.leadIn, colorblind));
    const payoff = procSpec?.payoffSummary ?? cadenceDonor?.payoffSummary ?? 'trigger this weapon';
    const powerBadge = powerBadgeForScalePct(spec.powerScalePct);
    const suffixPower = powerBadge && powerBadge !== 'Guaranteed' ? ` (${powerBadge})` : '';
    const prefixText = '';
    const beforePhrase = beforeTrigger;
    const afterPhrase = afterLeadIn;
    const suffixText = ` ${payoff}${suffixPower}.`;
    const beforeText = isCadenceLeadIn
      ? `${beforeTrigger} ${payoff}.`
      : `${beforeTrigger} to ${payoff}.`;
    const afterText = `${afterLeadIn} ${payoff}${suffixPower}.`;
    return {
      slot: swap.slot,
      slotLabel,
      targetScope: 'weapon',
      swapName: visual.name,
      icon: visual.icon,
      accent: visual.accent,
      beforeText,
      afterText,
      prefixText,
      beforePhrase,
      afterPhrase,
      suffixText,
      segments: buildSegments(prefixText, beforePhrase, afterPhrase, suffixText),
      ...(powerBadge ? { powerBadge } : {}),
      addedSynergies: [...spec.addsSynergy],
      removedSynergies: [],
      badgeLabel: applyColorblindTokens(spec.phrase, colorblind),
    };
  }

  // ── Slot B (`evo_condition`) ──
  if (payload.slot === 'evo_condition') {
    const targetEvoId = swap.evoId ?? payload.evoId ?? opts?.evoId ?? evolutionsForWeapon(weaponId)[0]?.id;
    const baseEvo = targetEvoId ? getWeaponEvolution(targetEvoId) : undefined;
    const resolvedEvo = targetEvoId ? resolveWeaponEvolution(targetEvoId, [swap]) : undefined;
    const beforeText = baseEvo ? formatSwapConditionText(baseEvo.condition, colorblind) : 'Evolution goal';
    const afterText = resolvedEvo
      ? formatSwapConditionText(resolvedEvo.condition, colorblind)
      : payload.condition
        ? formatSwapConditionText(payload.condition, colorblind)
        : beforeText;
    const split =
      payload.mode === 'reduce_target'
        ? splitCommonAffixes(beforeText, afterText)
        : { prefixText: '', beforePhrase: beforeText, afterPhrase: afterText, suffixText: '' };
    const badgeLabel = resolvedEvo
      ? formatSwapConditionShort(resolvedEvo.condition, colorblind)
      : payload.condition
        ? formatSwapConditionShort(payload.condition, colorblind)
        : visual.name;
    return {
      slot: swap.slot,
      slotLabel,
      targetScope: 'evo_condition',
      ...(baseEvo ? { targetEvoName: baseEvo.name } : {}),
      swapName: visual.name,
      icon: visual.icon,
      accent: visual.accent,
      beforeText,
      afterText,
      ...split,
      segments: buildSegments(split.prefixText, split.beforePhrase, split.afterPhrase, split.suffixText),
      addedSynergies: [...payload.addsSynergy],
      removedSynergies: [],
      badgeLabel,
    };
  }

  // ── Slot C (`trait`) ──
  if (payload.slot === 'trait') {
    const targetEvoId = swap.evoId ?? opts?.evoId ?? evolutionsForWeapon(weaponId)[0]?.id;
    const baseEvo = targetEvoId ? getWeaponEvolution(targetEvoId) : undefined;
    const weaponAdv = baseWeapon as AdventureWeapon | undefined;
    const weaponRefs = referencedTraitsOfRules(weaponAdv?.rules, weaponAdv?.modifiers);
    const weaponConcrete =
      payload.scope !== 'evo_only' ? resolveConcreteTraitSwap(payload.trait, weaponRefs) : null;
    const evoConcrete = baseEvo ? resolveConcreteTraitSwap(payload.trait, referencedTraitsOfEvo(baseEvo)) : null;
    const concrete = weaponConcrete ?? evoConcrete;

    const targetScope: WeaponSwapDiffVM['targetScope'] = weaponConcrete
      ? 'weapon'
      : baseEvo && evoConcrete && rewriteEvoConditionTrait(baseEvo.condition, evoConcrete).changed
        ? 'evo_condition'
        : 'evo_rule';

    let beforeText = baseWeapon?.description ?? '';
    let afterText = beforeText;
    if (concrete) {
      if (targetScope === 'weapon' && baseWeapon) {
        beforeText = applyColorblindTokens(baseWeapon.description, colorblind);
        afterText = rewriteTraitProse(beforeText, concrete, colorblind);
      } else if (targetScope === 'evo_condition' && baseEvo) {
        beforeText = formatSwapConditionText(baseEvo.condition, colorblind);
        const rc = rewriteEvoConditionTrait(baseEvo.condition, concrete);
        afterText = formatSwapConditionText(rc.cond, colorblind);
      } else if (baseEvo) {
        beforeText = applyColorblindTokens(baseEvo.tagline, colorblind);
        afterText = rewriteTraitProse(beforeText, concrete, colorblind);
      }
    }

    const split = splitCommonAffixes(beforeText, afterText);
    const syn = concrete ? synergyForTrait(concrete) : null;
    const badgeLabel = concrete
      ? concrete.axis === 'color'
        ? `${colorLabel(concrete.from, colorblind)} → ${colorLabel(concrete.to, colorblind)}`
        : concrete.axis === 'shape'
          ? `${shapePlural(concrete.from)} → ${shapePlural(concrete.to)}`
          : concrete.to === 'diff'
            ? 'Same-Number → 1-2-3'
            : '1-2-3 → Same-Number'
      : visual.name;

    return {
      slot: swap.slot,
      slotLabel,
      targetScope,
      ...(targetScope !== 'weapon' && baseEvo ? { targetEvoName: baseEvo.name } : {}),
      swapName: visual.name,
      icon: visual.icon,
      accent: visual.accent,
      beforeText,
      afterText,
      ...split,
      segments: buildSegments(split.prefixText, split.beforePhrase, split.afterPhrase, split.suffixText),
      addedSynergies: syn ? [syn.toAttr] : [],
      removedSynergies: syn ? [syn.fromAttr] : [],
      badgeLabel,
    };
  }

  // ── Slot D (`evo_rule`) ──
  if (payload.slot === 'evo_rule') {
    const patch = payload.patch;
    const baseEvo = getWeaponEvolution(patch.evoId);
    const rawTagline = baseEvo?.tagline ?? patch.beforePhrase;
    const idx = rawTagline.indexOf(patch.beforePhrase);
    const prefixText = idx >= 0 ? applyColorblindTokens(rawTagline.slice(0, idx), colorblind) : '';
    const beforePhrase = applyColorblindTokens(patch.beforePhrase, colorblind);
    const afterPhrase = applyColorblindTokens(patch.afterPhrase, colorblind);
    const suffixText =
      idx >= 0 ? applyColorblindTokens(rawTagline.slice(idx + patch.beforePhrase.length), colorblind) : '';
    const beforeText = `${prefixText}${beforePhrase}${suffixText}`;
    const afterText = `${prefixText}${afterPhrase}${suffixText}`;
    return {
      slot: swap.slot,
      slotLabel,
      targetScope: 'evo_rule',
      ...(baseEvo ? { targetEvoName: baseEvo.name } : {}),
      swapName: visual.name,
      icon: visual.icon,
      accent: visual.accent,
      beforeText,
      afterText,
      prefixText,
      beforePhrase,
      afterPhrase,
      suffixText,
      segments: buildSegments(prefixText, beforePhrase, afterPhrase, suffixText),
      addedSynergies: [...patch.addsSynergy],
      removedSynergies: [],
      badgeLabel: patch.shortTriggerLabel ?? afterPhrase,
    };
  }

  // Fallback for unresolved symbolic `cross_weapon` spec
  return {
    slot: swap.slot,
    slotLabel,
    targetScope: 'weapon',
    swapName: visual.name,
    icon: visual.icon,
    accent: visual.accent,
    beforeText: baseWeapon?.description ?? '',
    afterText: swap.label,
    prefixText: '',
    beforePhrase: baseWeapon?.description ?? '',
    afterPhrase: swap.label,
    suffixText: '',
    segments: buildSegments('', baseWeapon?.description ?? '', swap.label, ''),
    addedSynergies: [],
    removedSynergies: [],
    badgeLabel: swap.label,
  };
};

const normalizeDiffCasing = (vm: WeaponSwapDiffVM): WeaponSwapDiffVM => {
  const beforeText = cap(vm.beforeText);
  const afterText = cap(vm.afterText);
  const beforePhrase = !vm.prefixText ? cap(vm.beforePhrase) : vm.beforePhrase;
  const afterPhrase = !vm.prefixText ? cap(vm.afterPhrase) : vm.afterPhrase;
  if (
    beforeText === vm.beforeText &&
    afterText === vm.afterText &&
    beforePhrase === vm.beforePhrase &&
    afterPhrase === vm.afterPhrase
  ) {
    return vm;
  }
  return {
    ...vm,
    beforeText,
    afterText,
    beforePhrase,
    afterPhrase,
    segments: buildSegments(vm.prefixText, beforePhrase, afterPhrase, vm.suffixText),
  };
};

export function buildWeaponSwapDiff(
  weaponId: string,
  swap: AppliedWeaponSwap,
  opts?: BuildSwapDiffOptions
): WeaponSwapDiffVM;
export function buildWeaponSwapDiff(
  weaponId: string,
  swaps: readonly AppliedWeaponSwap[] | Readonly<Record<string, AppliedWeaponSwap>> | undefined,
  opts?: BuildSwapDiffOptions
): WeaponSwapDiffVM | null;
export function buildWeaponSwapDiff(
  weaponId: string,
  swaps: AppliedWeaponSwap | readonly AppliedWeaponSwap[] | Readonly<Record<string, AppliedWeaponSwap>> | undefined,
  opts?: BuildSwapDiffOptions
): WeaponSwapDiffVM | null {
  if (!swaps) return null;
  if (!Array.isArray(swaps) && 'payload' in swaps && 'weaponId' in swaps) {
    return normalizeDiffCasing(buildSingleDiff(weaponId, swaps as AppliedWeaponSwap, opts));
  }
  const list = swapsForWeapon(
    swaps as readonly AppliedWeaponSwap[] | Readonly<Record<string, AppliedWeaponSwap>>,
    weaponId
  );
  if (list.length === 0) return null;
  // Most recently applied swap for this weapon drives the primary diff view
  return normalizeDiffCasing(buildSingleDiff(weaponId, list[list.length - 1], opts));
}

/** Alias aligned with Starfall Summit / UI architecture specs. */
export const describeWeaponSwapDiff = buildWeaponSwapDiff;

// ─── Eligibility Checks (Zero No-Ops, Zero Self-Referential Loops) ──────────

const conditionsEqual = (a: EvolutionCondition, b: EvolutionCondition): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

const triggersEqual = (a: Trigger, b: Trigger): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

export interface ListEligibleSwapsOptions {
  evoId?: string;
  builds?: WeaponBuilds;
  existingSwaps?: readonly AppliedWeaponSwap[] | Readonly<Record<string, AppliedWeaponSwap>>;
  includeSlots?: readonly SwapSlotKind[];
  /** Pass `SWAP_LENSES` to check Adventure Lens compatibility, or omit for full Summit `SWAP_DEFS` pool. */
  lensesOnly?: boolean;
  allowCadenceDonors?: boolean;
}

/** Pure compatibility check for a single `WeaponSwapSpec` against `(weaponId, evoId)`. */
export const isSwapSpecEligibleForWeapon = (
  weaponId: string,
  payload: WeaponSwapSpec,
  opts?: {
    evoId?: string;
    builds?: WeaponBuilds;
    existingSwaps?: readonly AppliedWeaponSwap[] | Readonly<Record<string, AppliedWeaponSwap>>;
    allowCadenceDonors?: boolean;
  }
): boolean => {
  if (weaponId === UNDERSTUDY_ID) return false;
  const baseWeapon = unswappedWeapon(weaponId, opts?.builds) as AdventureWeapon | undefined;
  if (!baseWeapon) return false;
  const existing = swapsForWeapon(opts?.existingSwaps, weaponId);

  if (payload.slot === 'base_trigger') {
    const procSpec = SLOT_A_PROC_SPECS[weaponId];
    const cadenceDonor = opts?.allowCadenceDonors === false ? undefined : FIXED_CADENCE_DONORS[weaponId];
    if (!procSpec && !cadenceDonor) return false;
    if (procSpec?.procKind && payload.spec.forbidsProcKinds?.includes(procSpec.procKind)) {
      return false;
    }
    if (weaponId === 'blast-powder' && payload.spec.id === 'trigger:all-circles') return false;
    if (weaponId === 'flint-spark' && payload.spec.id === 'trigger:all-orange') return false;
    if (cadenceDonor && !payload.spec.when?.length) {
      const liveRule = baseWeapon.rules?.[cadenceDonor.donorRuleIndex];
      if (
        triggersEqual(cadenceDonor.donatedSpec.trigger, payload.spec.trigger) ||
        (liveRule && triggersEqual(liveRule.trigger, payload.spec.trigger))
      ) {
        return false;
      }
    }
    // Reject duplicate identical trigger already applied to this weapon
    const existingTrigger = existing.find(s => s.payload.slot === 'base_trigger');
    if (
      existingTrigger &&
      existingTrigger.payload.slot === 'base_trigger' &&
      existingTrigger.payload.spec.id === payload.spec.id
    ) {
      return false;
    }
    return true;
  }

  if (payload.slot === 'evo_condition') {
    const targetEvoId = opts?.evoId ?? payload.evoId;
    if (!targetEvoId) return false;
    const baseEvo = resolveWeaponEvolution(targetEvoId, existing) ?? getWeaponEvolution(targetEvoId);
    if (!baseEvo || baseEvo.weaponId !== weaponId) return false;
    if (payload.mode === 'reduce_target') {
      return reduceEvolutionConditionTarget(baseEvo.condition, payload.targetDelta ?? 1) !== null;
    }
    if (payload.mode === 'replace' && payload.condition) {
      return !conditionsEqual(baseEvo.condition, payload.condition);
    }
    return false;
  }

  if (payload.slot === 'trait') {
    const weaponHasMatch =
      payload.scope !== 'evo_only' &&
      resolveConcreteTraitSwap(payload.trait, referencedTraitsOfRules(baseWeapon.rules, baseWeapon.modifiers)) !== null;
    if (weaponHasMatch) return true;
    const targetEvoId = opts?.evoId;
    if (!targetEvoId) return false;
    const baseEvo = resolveWeaponEvolution(targetEvoId, existing) ?? getWeaponEvolution(targetEvoId);
    if (!baseEvo || baseEvo.weaponId !== weaponId) return false;
    return resolveConcreteTraitSwap(payload.trait, referencedTraitsOfEvo(baseEvo)) !== null;
  }

  if (payload.slot === 'evo_rule') {
    const targetEvoId = opts?.evoId;
    if (!targetEvoId || payload.patch.evoId !== targetEvoId) return false;
    const baseEvo = getWeaponEvolution(targetEvoId);
    if (!baseEvo || baseEvo.weaponId !== weaponId) return false;
    if (!baseEvo.source.rules || payload.patch.ruleIndex >= baseEvo.source.rules.length) return false;
    return baseEvo.tagline.includes(payload.patch.beforePhrase);
  }

  return false;
};

const PASSIVE_BONUS_WEAPON_IDS = new Set([
  'field-stone',
  'crystal-orb',
  'chrono-shard',
  'web-weaver',
  'echo-chamber',
  'life-link',
  'fortunes-blessing',
  'rainbow-charm',
  'encore-mask',
  'falling-tiles',
  'neat-freak',
  'keystone-crown',
  'devils-bargain',
]);

export interface ExplainSwapIneligibilityOptions {
  evoId?: string;
  builds?: WeaponBuilds;
  existingSwaps?: readonly AppliedWeaponSwap[] | Readonly<Record<string, AppliedWeaponSwap>>;
  allowCadenceDonors?: boolean;
  colorblind?: boolean;
}

/**
 * Pure helper returning a warm, 1-sentence, 70-year-old-Mom-readable explanation of
 * WHY `weaponId` cannot take `payload` (or `''` when the weapon IS eligible).
 */
export const explainSwapIneligibility = (
  weaponId: string,
  payload: WeaponSwapSpec,
  opts?: ExplainSwapIneligibilityOptions
): string => {
  if (isSwapSpecEligibleForWeapon(weaponId, payload, opts)) return '';

  if (weaponId === UNDERSTUDY_ID) {
    return "Understudy copies your left weapon, so it can't hold its own Lens.";
  }

  const baseWeapon = unswappedWeapon(weaponId, opts?.builds) as AdventureWeapon | undefined;
  const name = baseWeapon?.name ?? armoryBaseWeapon(weaponId)?.name ?? weaponId;
  if (!baseWeapon) {
    return `${name} can't hold this Lens right now.`;
  }
  const colorblind = Boolean(opts?.colorblind);
  const existing = swapsForWeapon(opts?.existingSwaps, weaponId);

  if (payload.slot === 'base_trigger') {
    const procSpec = SLOT_A_PROC_SPECS[weaponId];
    const cadenceDonor =
      opts?.allowCadenceDonors === false ? undefined : FIXED_CADENCE_DONORS[weaponId];

    if (procSpec || cadenceDonor) {
      if (procSpec?.procKind && payload.spec.forbidsProcKinds?.includes(procSpec.procKind)) {
        if (procSpec.procKind === 'heal') {
          return `${name} already heals on its own, so a Heal trigger would loop — try a different Lens!`;
        }
        if (procSpec.procKind === 'echo') {
          return `${name} already creates Echo Matches, so an Echo trigger would loop — try a different Lens!`;
        }
        return `${name} can't trigger off its own effect — try a different Lens!`;
      }
      if (weaponId === 'blast-powder' && payload.spec.id === 'trigger:all-circles') {
        return `${name} already triggers on all-Circle matches — try a different Lens!`;
      }
      if (weaponId === 'flint-spark' && payload.spec.id === 'trigger:all-orange') {
        return `${name} already triggers on all-Orange matches — try a different Lens!`;
      }
      if (cadenceDonor && !payload.spec.when?.length) {
        const liveRule = baseWeapon.rules?.[cadenceDonor.donorRuleIndex];
        if (
          triggersEqual(cadenceDonor.donatedSpec.trigger, payload.spec.trigger) ||
          (liveRule && triggersEqual(liveRule.trigger, payload.spec.trigger))
        ) {
          return `${name} already uses that exact trigger — try a different Lens!`;
        }
      }
      const existingTrigger = existing.find(s => s.payload.slot === 'base_trigger');
      if (
        existingTrigger &&
        existingTrigger.payload.slot === 'base_trigger' &&
        existingTrigger.payload.spec.id === payload.spec.id
      ) {
        return `${name} already has that trigger swapped onto it — pick another weapon or Lens!`;
      }
    }

    const guideKind = weaponGuide(weaponId).kind;
    if (
      PASSIVE_BONUS_WEAPON_IDS.has(weaponId) ||
      guideKind === 'always' ||
      guideKind === 'reaction'
    ) {
      return `${name} is a passive bonus with no match trigger to swap — try an Evolution or Trait Lens!`;
    }
    return `${name} uses its own board trick instead of a random trigger — try an Evolution or Trait Lens!`;
  }

  if (payload.slot === 'evo_condition') {
    const targetEvoId = opts?.evoId ?? payload.evoId;
    if (!targetEvoId) {
      return `${name} needs an equipped evolution first — pick an evolution on its card to use this Lens!`;
    }
    const baseEvo = resolveWeaponEvolution(targetEvoId, existing) ?? getWeaponEvolution(targetEvoId);
    if (!baseEvo || baseEvo.weaponId !== weaponId) {
      return `${name} needs an equipped evolution first — pick an evolution on its card to use this Lens!`;
    }
    if (payload.mode === 'reduce_target') {
      return `${name}'s equipped evolution goal is already as short as it can get — try switching evolutions or picking another weapon.`;
    }
    return `${name}'s equipped evolution already uses that unlock goal — try switching evolutions or picking another weapon.`;
  }

  if (payload.slot === 'trait') {
    const targetEvoId = opts?.evoId;
    const baseEvo = targetEvoId
      ? resolveWeaponEvolution(targetEvoId, existing) ?? getWeaponEvolution(targetEvoId)
      : undefined;
    const wRefs = referencedTraitsOfRules(baseWeapon.rules, baseWeapon.modifiers);
    const eRefs = baseEvo ? referencedTraitsOfEvo(baseEvo) : { colors: [], shapes: [], numbers: [] };
    const allColors = [...wRefs.colors, ...eRefs.colors];
    const allShapes = [...wRefs.shapes, ...eRefs.shapes];
    const allNumbers = [...wRefs.numbers, ...eRefs.numbers];

    if (payload.trait.axis === 'color' && allColors.includes(payload.trait.to)) {
      return `${name} already uses ${colorLabel(payload.trait.to, colorblind)} — try switching evolutions or picking a weapon that asks for another color.`;
    }
    if (payload.trait.axis === 'shape' && allShapes.includes(payload.trait.to)) {
      return `${name} already uses ${shapePlural(payload.trait.to)} — try switching evolutions or picking a weapon that asks for another shape.`;
    }
    if (payload.trait.axis === 'number' && allNumbers.includes(payload.trait.to)) {
      return `${name} already uses ${payload.trait.to === 'diff' ? '1-2-3 Ascending' : 'same-number'} matches — try switching evolutions or picking another weapon.`;
    }
    if (!baseEvo) {
      return `${name} doesn't use that color, shape, or goal right now — equip an evolution on it or pick another weapon.`;
    }
    return `${name}'s equipped evolution doesn't use that color, shape, or goal — try switching evolutions or picking another weapon.`;
  }

  return `${name}'s equipped evolution doesn't use that color, shape, or goal — try switching evolutions or picking another weapon.`;
};

/** List all eligible Summit Swap Forge definitions for `weaponId` (zero no-ops, zero self-loops). */
export const listEligibleSwapsForWeapon = (
  weaponId: string,
  opts?: ListEligibleSwapsOptions
): WeaponSwapDef[] => {
  const slotFilter = opts?.includeSlots ? new Set(opts.includeSlots) : null;
  const pool: readonly WeaponSwapDef[] = opts?.lensesOnly
    ? SWAP_LENSES.map(l => ({
        id: l.id,
        name: l.name,
        icon: l.icon,
        accent: l.accent,
        slot: l.slot,
        summary: l.summary,
        hint: l.compatibleHint,
        payload: l.payload,
      }))
    : SWAP_DEFS;

  return pool.filter(def => {
    if (slotFilter && !slotFilter.has(def.slot)) return false;
    return isSwapSpecEligibleForWeapon(weaponId, def.payload, {
      evoId: opts?.evoId,
      builds: opts?.builds,
      existingSwaps: opts?.existingSwaps,
      allowCadenceDonors: opts?.allowCadenceDonors,
    });
  });
};

/** Alias aligned with Starfall Summit / UI architecture specs. */
export const listCompatibleSwapsForWeapon = listEligibleSwapsForWeapon;

/** List eligible Adventure Swap Lenses for `weaponId` (subset of `unlockedLensIds` when provided). */
export const listEligibleLensesForWeapon = (
  weaponId: string,
  opts?: { evoId?: string; builds?: WeaponBuilds; unlockedLensIds?: readonly string[] }
): SwapLensDef[] => {
  const allowed = opts?.unlockedLensIds ? new Set(opts.unlockedLensIds) : null;
  return SWAP_LENSES.filter(lens => {
    if (allowed && !allowed.has(lens.id)) return false;
    return isSwapSpecEligibleForWeapon(weaponId, lens.payload, {
      evoId: opts?.evoId,
      builds: opts?.builds,
    });
  });
};

// ─── Cross-Weapon Swap Pair Generator ───────────────────────────────────────

const buildProcChanceDonorSpec = (weapon: Weapon, procSpec: SlotAProcWeaponSpec): BaseTriggerSwapSpec => {
  let pct = 20;
  if (procSpec.chanceStat) {
    const raw = Number((weapon.effects as Record<string, unknown>)[procSpec.chanceStat] ?? 20);
    pct = Math.max(10, Math.min(50, Math.round(raw / 5) * 5));
  } else if (procSpec.procRuleIndex !== undefined) {
    const rule = (weapon as AdventureWeapon).rules?.[procSpec.procRuleIndex];
    const chanceCond = rule?.when?.find(c => c.kind === 'chance');
    if (chanceCond && chanceCond.kind === 'chance') {
      pct = Math.max(10, Math.min(50, Math.round(chanceCond.pct / 5) * 5));
    }
  }
  return {
    id: `donor:chance-${weapon.id}-${pct}`,
    trigger: { on: 'set' },
    when: [{ kind: 'chance', pct }],
    tier: 'common',
    powerScale: 1,
    powerScalePct: 100,
    maxPerTurn: 2,
    addsSynergy: ['streaks'],
    phrase: `${pct}% chance per match`,
    leadIn: `Each match has a ${pct}% chance to`,
  };
};

/**
 * Generate all legal Cross-Weapon Swap pairs across currently held belt weapons:
 *  - `base_triggers`: exchanges triggers between fixed-cadence donors and proc weapons (or 2 distinct cadence donors)
 *  - `evo_conditions`: exchanges equipped evolution unlock goals between any 2 weapons with distinct goals
 *
 * Every pair produces two self-contained concrete `AppliedWeaponSwap` objects (`swapA`, `swapB`)
 * so selling, replacing, or snapshotting either weapon never leaves dangling partner refs.
 */
export const listEligibleCrossWeaponSwaps = (
  weaponIds: readonly string[],
  equippedEvos: Readonly<Record<string, string>> = {},
  builds?: WeaponBuilds
): CrossWeaponSwapPair[] => {
  const uniqueIds = [...new Set(weaponIds)].filter(id => id !== UNDERSTUDY_ID && Boolean(armoryBaseWeapon(id)));
  const pairs: CrossWeaponSwapPair[] = [];

  for (let i = 0; i < uniqueIds.length; i++) {
    for (let j = i + 1; j < uniqueIds.length; j++) {
      const aId = uniqueIds[i];
      const bId = uniqueIds[j];
      const wA = unswappedWeapon(aId, builds);
      const wB = unswappedWeapon(bId, builds);
      if (!wA || !wB) continue;

      // 1) Base-trigger cross-weapon exchange
      const donorA = FIXED_CADENCE_DONORS[aId];
      const donorB = FIXED_CADENCE_DONORS[bId];
      const procA = SLOT_A_PROC_SPECS[aId];
      const procB = SLOT_A_PROC_SPECS[bId];

      const specForA: BaseTriggerSwapSpec | null = donorB
        ? donorB.donatedSpec
        : donorA && procB
          ? buildProcChanceDonorSpec(wB, procB)
          : null;
      const specForB: BaseTriggerSwapSpec | null = donorA
        ? donorA.donatedSpec
        : donorB && procA
          ? buildProcChanceDonorSpec(wA, procA)
          : null;

      if (
        specForA &&
        specForB &&
        !(procA?.procKind && specForA.forbidsProcKinds?.includes(procA.procKind)) &&
        !(procB?.procKind && specForB.forbidsProcKinds?.includes(procB.procKind)) &&
        !(
          donorA &&
          donorB &&
          triggersEqual(donorA.donatedSpec.trigger, donorB.donatedSpec.trigger)
        )
      ) {
        const pairId = `cross:trigger:${aId}:${bId}`;
        const swapA: AppliedWeaponSwap = {
          swapId: `${pairId}:a`,
          weaponId: aId,
          slot: 'cross_weapon',
          payload: { slot: 'base_trigger', spec: specForA },
          source: 'summit_forge',
          partnerWeaponId: bId,
          powerScalePct: specForA.powerScalePct,
          label: `${wB.name}'s Trigger`,
        };
        const swapB: AppliedWeaponSwap = {
          swapId: `${pairId}:b`,
          weaponId: bId,
          slot: 'cross_weapon',
          payload: { slot: 'base_trigger', spec: specForB },
          source: 'summit_forge',
          partnerWeaponId: aId,
          powerScalePct: specForB.powerScalePct,
          label: `${wA.name}'s Trigger`,
        };
        pairs.push({
          id: pairId,
          exchange: 'base_triggers',
          weaponAId: aId,
          weaponBId: bId,
          swapA,
          swapB,
          summary: `Swap triggers between ${wA.name} and ${wB.name}.`,
          addedSynergies: [...new Set([...specForA.addsSynergy, ...specForB.addsSynergy])],
        });
      }

      // 2) Evolution-condition cross-weapon exchange
      const evoAId = equippedEvos[aId];
      const evoBId = equippedEvos[bId];
      const evoA = evoAId ? getWeaponEvolution(evoAId) : undefined;
      const evoB = evoBId ? getWeaponEvolution(evoBId) : undefined;
      if (
        evoA &&
        evoB &&
        evoA.weaponId === aId &&
        evoB.weaponId === bId &&
        evoA.condition.kind !== 'understudy_mirror' &&
        evoB.condition.kind !== 'understudy_mirror' &&
        !conditionsEqual(evoA.condition, evoB.condition)
      ) {
        const pairId = `cross:evo:${aId}:${bId}`;
        const addsA = evoB.payoffs ? [...evoB.payoffs] : [];
        const addsB = evoA.payoffs ? [...evoA.payoffs] : [];
        const swapA: AppliedWeaponSwap = {
          swapId: `${pairId}:a`,
          weaponId: aId,
          evoId: evoA.id,
          slot: 'cross_weapon',
          payload: {
            slot: 'evo_condition',
            evoId: evoA.id,
            mode: 'replace',
            condition: evoB.condition,
            addsSynergy: addsA,
          },
          source: 'summit_forge',
          partnerWeaponId: bId,
          partnerEvoId: evoB.id,
          label: `${wB.name}'s Evolution Goal`,
        };
        const swapB: AppliedWeaponSwap = {
          swapId: `${pairId}:b`,
          weaponId: bId,
          evoId: evoB.id,
          slot: 'cross_weapon',
          payload: {
            slot: 'evo_condition',
            evoId: evoB.id,
            mode: 'replace',
            condition: evoA.condition,
            addsSynergy: addsB,
          },
          source: 'summit_forge',
          partnerWeaponId: aId,
          partnerEvoId: evoA.id,
          label: `${wA.name}'s Evolution Goal`,
        };
        pairs.push({
          id: pairId,
          exchange: 'evo_conditions',
          weaponAId: aId,
          weaponBId: bId,
          swapA,
          swapB,
          summary: `Swap evolution goals between ${wA.name} and ${wB.name}.`,
          addedSynergies: [...new Set([...addsA, ...addsB])],
        });
      }
    }
  }

  return pairs;
};

/** Alias aligned with Starfall Summit / UI architecture specs. */
export const listCrossWeaponSwapPairs = listEligibleCrossWeaponSwaps;

// ─── Blueprint Snapshotter (`snapshotBlueprintSwaps`) ───────────────────────

/**
 * Flatten a weapon's active swaps into concrete standalone `AppliedWeaponSwap[]`
 * safe to persist inside a `SummitBlueprint` (zero dangling partner dependencies).
 */
export const snapshotBlueprintSwaps = (
  weaponId: string,
  swaps: readonly AppliedWeaponSwap[] | Readonly<Record<string, AppliedWeaponSwap>> | undefined,
  weapons?: readonly Weapon[],
  equippedEvos?: Readonly<Record<string, string>>
): AppliedWeaponSwap[] => {
  const mine = swapsForWeapon(swaps, weaponId);
  const out: AppliedWeaponSwap[] = [];

  for (const s of mine) {
    let payload: WeaponSwapSpec = s.payload;
    if (payload.slot === 'cross_weapon') {
      // Resolve symbolic cross_weapon spec into a concrete standalone payload
      const partnerId = payload.partnerWeaponId;
      if (payload.exchange === 'base_triggers') {
        const donor = FIXED_CADENCE_DONORS[partnerId];
        const procPartner = SLOT_A_PROC_SPECS[partnerId];
        const partnerW = weapons?.find(w => w.id === partnerId) ?? unswappedWeapon(partnerId);
        const concreteSpec = donor
          ? donor.donatedSpec
          : procPartner && partnerW
            ? buildProcChanceDonorSpec(partnerW, procPartner)
            : null;
        if (!concreteSpec) continue;
        payload = { slot: 'base_trigger', spec: concreteSpec };
      } else {
        const partnerEvoId = s.partnerEvoId ?? equippedEvos?.[partnerId];
        const partnerEvo = partnerEvoId ? getWeaponEvolution(partnerEvoId) : undefined;
        if (!partnerEvo) continue;
        payload = {
          slot: 'evo_condition',
          evoId: s.evoId ?? equippedEvos?.[weaponId],
          mode: 'replace',
          condition: partnerEvo.condition,
          addsSynergy: [...(partnerEvo.payoffs ?? [])],
        };
      }
    }

    const powerScalePct =
      payload.slot === 'base_trigger' ? payload.spec.powerScalePct : s.powerScalePct;
    out.push({
      swapId: s.swapId,
      weaponId,
      slot: payload.slot,
      payload,
      source: 'blueprint',
      label: s.label,
      ...(s.evoId ? { evoId: s.evoId } : {}),
      ...(powerScalePct !== undefined ? { powerScalePct } : {}),
    });
  }

  return out;
};
