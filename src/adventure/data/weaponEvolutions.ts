/**
 * Per-Weapon Timed Evolutions: ALL 192 curated evolutions across all 64 Armory weapons
 * (64 × 3: Slot 0, Slot 1, Slot 2) powering the 28-Node Granular Synergy Graph.
 *
 * Design laws enforced by `npm run validate:synergies` (`docs/build-and-evolution-philosophy.md`):
 *  - Zero universal stat-stick chassis (`+18/+8/+0.2×` removed): every evolution's twist IS its reward.
 *  - Strict 1-sentence clarity (`<= 155` chars), clean 5% intervals, CVD-safe Orange/Blue/Pink & Circle/Triangle/Bolt.
 *  - Rare straightforward workhorses (`isWorkhorse: true`, strictly <= 10 of 192).
 *  - 23 high-focus 1-shot finishers (`oneShot: true`, ending immediately via `endEvolution`).
 *  - All 192 canonical IDs preserved 1-to-1 with `bounties.ts` and persisted saves.
 */
import type { Color, Shape } from '@/types';
import type { IconName } from '@/components/Icon';
import { cardColorCode, cardColorLabel } from '@/utils/cardColors';
import { formatShapeName } from '@/utils/cardVisuals';
import type { EvolutionCondition, WeaponEvolutionDef } from '../types';
import type {
  Area,
  CardInSetTag,
  Condition,
  Effect,
  FightScalingKey,
  Modifiers,
  RefillBiasSpec,
  Rule,
  Scale,
  SlotPowerTarget,
  SynergyAttrId,
  TraitPredicate,
  TrickKind,
  Trigger,
  WeaponTriggerKind,
} from '../rules/types';
import { SYNERGY_ATTR_META } from './synergy';

// ─── Authoring DSL Helpers ──────────────────────────────────────────────────

interface RuleOpts {
  callout?: string;
  everyNth?: number;
  maxPerFight?: number;
  maxPerWave?: number;
  maxPerEvo?: number;
  maxPerTurn?: number;
}

const on = (
  trigger: Trigger,
  effects: Effect[],
  when?: Condition[],
  calloutOrOpts?: string | RuleOpts,
): Rule => {
  const opts: RuleOpts = typeof calloutOrOpts === 'string' ? { callout: calloutOrOpts } : (calloutOrOpts ?? {});
  return {
    trigger,
    effects,
    ...(when && when.length > 0 ? { when } : {}),
    ...(opts.callout ? { callout: opts.callout } : {}),
    ...(opts.everyNth !== undefined ? { everyNth: opts.everyNth } : {}),
    ...(opts.maxPerFight !== undefined ? { maxPerFight: opts.maxPerFight } : {}),
    ...(opts.maxPerWave !== undefined ? { maxPerWave: opts.maxPerWave } : {}),
    ...(opts.maxPerEvo !== undefined ? { maxPerEvo: opts.maxPerEvo } : {}),
    ...(opts.maxPerTurn !== undefined ? { maxPerTurn: opts.maxPerTurn } : {}),
  };
};

const T = {
  set: { on: 'set' } as Trigger,
  manualSet: { on: 'manualSet' } as Trigger,
  echoSet: { on: 'echoSet' } as Trigger,
  rowSet: { on: 'rowSet' } as Trigger,
  firstOfWave: { on: 'firstSetOfWave' } as Trigger,
  evoStart: (otherOnly?: boolean): Trigger => (otherOnly ? { on: 'evolutionStart', otherOnly: true } : { on: 'evolutionStart' }),
  evoEnd: (otherOnly?: boolean): Trigger => (otherOnly ? { on: 'evolutionEnd', otherOnly: true } : { on: 'evolutionEnd' }),
  rainbow: { on: 'rainbow' } as Trigger,
  mistake: { on: 'mistake' } as Trigger,
  healed: { on: 'healed' } as Trigger,
  overheal: { on: 'overheal' } as Trigger,
  healBlocked: { on: 'healBlocked' } as Trigger,
  hurt: { on: 'hurt' } as Trigger,
  bonusCard: { on: 'bonusCardMatched' } as Trigger,
  holoMatched: { on: 'holoMatched' } as Trigger,
  markedMatched: { on: 'markedMatched' } as Trigger,
  parry: (perfect?: boolean): Trigger => (perfect ? { on: 'parry', perfect: true } : { on: 'parry' }),
  parrySkipped: { on: 'parrySkipped' } as Trigger,
  broken: { on: 'cardBroken' } as Trigger,
  stickyBroken: { on: 'stickyBroken' } as Trigger,
  stickyBurned: { on: 'stickyBurned' } as Trigger,
  hintUsed: { on: 'hintUsed' } as Trigger,
  hintGained: { on: 'hintGained' } as Trigger,
  graceUsed: { on: 'graceUsed' } as Trigger,
  graceGained: { on: 'graceGained' } as Trigger,
  graceForfeited: { on: 'graceForfeited' } as Trigger,
  burned: { on: 'cardBurned' } as Trigger,
  linkCreated: { on: 'linkCreated' } as Trigger,
  linkGone: { on: 'linkDestroyed' } as Trigger,
  boardWipe: { on: 'boardWipe' } as Trigger,
  fieldGrew: { on: 'fieldGrew' } as Trigger,
  fieldShrank: { on: 'fieldShrank' } as Trigger,
  coinsMilestone: (every: number): Trigger => ({ on: 'coinsEarnedMilestone', every }),
  defused: { on: 'trapDefused' } as Trigger,
  rally: { on: 'rally' } as Trigger,
  clarity: { on: 'clarity' } as Trigger,
  glassReforged: { on: 'glassReforged' } as Trigger,
  fogFlipped: { on: 'fogFlipped' } as Trigger,
  albumComplete: { on: 'albumComplete' } as Trigger,
  laserHitHolo: { on: 'laserHitHolo' } as Trigger,
  offRopeSet: { on: 'offRopeSet' } as Trigger,
  singleChained: { on: 'singleChainedMatched' } as Trigger,
  chestUnopened: { on: 'chestUnopenedSet' } as Trigger,
  comboStep: { on: 'comboStep' } as Trigger,
  nth: (n: number): Trigger => ({ on: 'everyNthSet', n }),
  w: (kind: WeaponTriggerKind): Trigger => ({ on: 'weapon', kind }),
  trick: (kind: TrickKind): Trigger => ({ on: 'trick', kind }),
};

const C = {
  chance: (pct: number): Condition => ({ kind: 'chance', pct }),
  heartsAtMost: (n: number): Condition => ({ kind: 'heartsAtMost', n }),
  heartsAtLeast: (n: number): Condition => ({ kind: 'heartsAtLeast', n }),
  heartsFull: { kind: 'heartsFull' } as Condition,
  maxHeartsAtLeast: (n: number): Condition => ({ kind: 'maxHeartsAtLeast', n }),
  board: (n: number): Condition => ({ kind: 'boardAtLeast', n }),
  boardAtMost: (n: number): Condition => ({ kind: 'boardAtMost', n }),
  rainbow: { kind: 'rainbowSet' } as Condition,
  trait: (match: TraitPredicate): Condition => ({ kind: 'traitMatch', match }),
  quick: (ms: number): Condition => ({ kind: 'timeSinceLastSetAtMost', ms }),
  slow: (ms: number): Condition => ({ kind: 'timeSinceLastSetAtLeast', ms }),
  diff: (n: number): Condition => ({ kind: 'diffCount', n }),
  hinted: { kind: 'hintedSet' } as Condition,
  holoInSet: { kind: 'holoInSet' } as Condition,
  holdingZero: (resource: 'graces' | 'hints'): Condition => ({ kind: 'holdingZero', resource }),
  holdingAtLeast: (resource: 'graces' | 'hints' | 'coins', n: number): Condition => ({ kind: 'holdingAtLeast', resource, n }),
  cardInSet: (tag: CardInSetTag, exclude?: boolean): Condition => (exclude ? { kind: 'cardInSet', tag, exclude: true } : { kind: 'cardInSet', tag }),
  shadingActive: { kind: 'shadingActive' } as Condition,
  manualOnly: { kind: 'manualSetOnly' } as Condition,
  linksAtLeast: (n: number): Condition => ({ kind: 'linksAtLeast', n }),
  slotPowerAtLeast: (n: number): Condition => ({ kind: 'slotPowerAtLeast', n }),
  holoOnBoardAtLeast: (n: number): Condition => ({ kind: 'holoOnBoardAtLeast', n }),
  snowballAtLeast: (n: number): Condition => ({ kind: 'snowballAtLeast', n }),
};

const A = {
  block: (cols: number, rows: number): Area => ({ shape: 'block', cols, rows }),
  row: { shape: 'row' } as Area,
  column: { shape: 'column' } as Area,
  matchedRow: { shape: 'matched_row' } as Area,
  matchedCol: { shape: 'matched_column' } as Area,
  cross: { shape: 'cross' } as Area,
  magnetRow: { shape: 'magnet_row' } as Area,
  around: (cols: number, rows: number): Area => ({ shape: 'around_trigger', cols, rows }),
  random: (count: number): Area => ({ shape: 'random', count }),
};

const E = {
  damage: (amount: number, per?: Scale, cap?: number): Effect => ({
    do: 'damage',
    amount,
    ...(per ? { per } : {}),
    ...(cap !== undefined ? { cap } : {}),
  }),
  explode: (area: Area): Effect => ({ do: 'explode', area }),
  laser: (area: Area, bonusDamage?: number): Effect =>
    bonusDamage !== undefined ? { do: 'laser', area, bonusDamage } : { do: 'laser', area },
  ricochet: (count: number): Effect => ({ do: 'ricochet', count }),
  ignite: (count: number, target?: 'random' | 'neighbors' | 'row'): Effect =>
    target ? { do: 'ignite', count, target } : { do: 'ignite', count },
  heal: (amount: number | 'full'): Effect => ({ do: 'heal', amount }),
  coins: (amount: number): Effect => ({ do: 'coins', amount }),
  time: (seconds: number, noRiftRetrigger?: boolean): Effect =>
    noRiftRetrigger ? { do: 'time', seconds, noRiftRetrigger: true } : { do: 'time', seconds },
  hint: (amount: number): Effect => ({ do: 'hint', amount }),
  grace: (amount: number): Effect => ({ do: 'grace', amount }),
  grow: (count: number): Effect => ({ do: 'growBoard', count }),
  shrink: (count: number, damagePerPruned?: number): Effect =>
    damagePerPruned !== undefined ? { do: 'shrinkBoard', count, damagePerPruned } : { do: 'shrinkBoard', count },
  empowerCards: (amount: number): Effect => ({ do: 'empowerBoard', amount }),
  empowerSlots: (amount: number, target: SlotPowerTarget): Effect => ({ do: 'empowerSlots', amount, target }),
  wipe: (noCoinRefund?: boolean): Effect => (noCoinRefund ? { do: 'wipeBoard', noCoinRefund: true } : { do: 'wipeBoard' }),
  freeze: (ms: number): Effect => ({ do: 'freeze', ms }),
  extend: (ms: number, target?: 'all' | 'self' | 'other'): Effect =>
    target ? { do: 'extendEvolutions', ms, target } : { do: 'extendEvolutions', ms },
  times: (times: number): Effect => ({ do: 'nextSetMultiplier', times }),
  combo: (amount: number): Effect => ({ do: 'comboStep', amount }),
  link: (count: number): Effect => ({ do: 'link', count }),
  convert: (to: 'power' | 'gold' | 'holo', count: number, area?: Area): Effect =>
    area ? { do: 'convert', to, count, area } : { do: 'convert', to, count },
  mark: (count: number): Effect => ({ do: 'markCard', count }),
  shield: (count: number): Effect => ({ do: 'shield', count }),
  emptyHeart: (amount: number, opts?: { fill?: boolean; maxPerFight?: number }): Effect => ({
    do: 'emptyHeart',
    amount,
    ...(opts?.fill ? { fill: true } : {}),
    ...(opts?.maxPerFight !== undefined ? { maxPerFight: opts.maxPerFight } : {}),
  }),
  shading: (ms: number): Effect => ({ do: 'triggerShading', ms }),
  bias: (
    bias: RefillBiasSpec,
    scope: 'next_refill' | 'matched_slots' | 'echo_slots' | 'burned_slots' | 'linked_slots' | 'reused_slots' | 'evolution' = 'matched_slots',
  ): Effect => ({ do: 'setRefillBias', bias, scope }),
  scale: (stat: FightScalingKey, opts: { amount?: number; multiply?: number; cap?: number; oncePerFight?: boolean }): Effect => ({
    do: 'addFightScaling',
    stat,
    ...opts,
  }),
  echo: { do: 'trigger', kind: 'echo' } as Effect,
  doubleNext: { do: 'doubleNext' } as Effect,
  endEvo: { do: 'endEvolution' } as Effect,
};

// ─── Dynamic CVD-Safe Condition Formatting Helpers ──────────────────────────

const cap = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s);

const colorText = (color: Color, colorblind: boolean): string => {
  const name = cap(cardColorLabel(color, colorblind));
  return colorblind ? `${name} (${cardColorCode(color, true)})` : name;
};

const shapeSingular = (shape: Shape): string => cap(formatShapeName(shape));
const shapePlural = (shape: Shape): string => formatShapeName(shape, true);

/**
 * Format any `EvolutionCondition` into plain-English copy using the universal
 * CVD-safe palette (Orange (O) / Blue (B) / Pink (P), Circles / Triangles / Bolts).
 */
export const formatEvolutionConditionText = (cond: EvolutionCondition, colorblind = false): string => {
  switch (cond.kind) {
    case 'color_set': {
      const label = cond.color === 'any_same' ? 'single-color' : colorText(cond.color, colorblind);
      if (cond.exclude && cond.color !== 'any_same') {
        return cond.consecutive
          ? `Match ${cond.target} consecutive non-${label} Sets`
          : `Match ${cond.target} non-${label} Sets`;
      }
      return cond.consecutive
        ? `Hit ${cond.target} ${label} Sets in a row`
        : `Match ${cond.target} ${label} Sets`;
    }
    case 'shape_set': {
      if (cond.shape === 'all_diff') {
        return cond.consecutive
          ? `Match ${cond.target} consecutive all-different-shape Sets`
          : `Match ${cond.target} all-different-shape Sets`;
      }
      const label = cond.shape === 'any_same' ? 'same-shape' : shapeSingular(cond.shape);
      if (cond.exclude && cond.shape !== 'any_same') {
        return `Match ${cond.target} non-${label} Sets`;
      }
      return cond.consecutive
        ? `Match ${cond.target} consecutive ${label} Sets`
        : `Match ${cond.target} ${label} Sets`;
    }
    case 'number_set':
      if (cond.mode === 'diff') {
        return cond.consecutive
          ? `Match ${cond.target} consecutive 1-2-3 Sets`
          : `Match ${cond.target} 1-2-3 Sets`;
      }
      return cond.consecutive
        ? `Match ${cond.target} consecutive Same-Number Sets`
        : `Match ${cond.target} Same-Number Sets`;
    case 'exact_diff_traits': {
      if (cond.onlyDiffAttr) {
        return cond.consecutive
          ? `Match ${cond.target} consecutive Sets where ONLY the ${cond.onlyDiffAttr} differs`
          : `Match ${cond.target} Sets where ONLY the ${cond.onlyDiffAttr} differs`;
      }
      if (cond.onlySameAttr) {
        return `Score ${cond.target} Sets with ${cond.diffCount} features different & same ${cond.onlySameAttr}`;
      }
      if (cond.diffCount === 1) {
        return `Match ${cond.target} 1-diff Sets`;
      }
      return cond.consecutive
        ? `Match ${cond.target} consecutive ${cond.diffCount}-diff Sets`
        : `Match ${cond.target} ${cond.diffCount}-diff Sets`;
    }
    case 'rainbow_set':
      return cond.consecutive
        ? `Match ${cond.target} consecutive Rainbow Sets`
        : `Match ${cond.target} Rainbow Sets`;
    case 'purity_step':
      return (cond.minChain ?? 2) >= 3
        ? `Complete ${cond.target} 3-step Escalating Purity chains`
        : `Trigger ${cond.target} Escalating Purity chains`;
    case 'board_geometry':
      switch (cond.geometry) {
        case 'corners': return `Score ${cond.target} Sets using 2+ corner cards`;
        case 'same_row': return `Match ${cond.target} Sets in a single row`;
        case 'same_col': return `Match ${cond.target} Sets in a single column`;
        case 'adjacent_cluster': return `Score ${cond.target} adjacent-cluster Sets`;
        case 'reuse_last_slot': return `Reuse a slot from your last Set ${cond.target} times${cond.consecutive ? ' in a row' : ''}`;
        case 'touch_last_set': return `Make ${cond.target}${cond.consecutive ? ' consecutive' : ''} Sets touching your last Set`;
      }
    case 'trait_cycle':
      if (cond.attr === 'color') {
        return `Match an ${colorText('red', colorblind)}, ${colorText('green', colorblind)}, and ${colorText('purple', colorblind)} Set`;
      }
      if (cond.attr === 'shape') {
        return `Match an all-${shapeSingular('oval')}, all-${shapeSingular('diamond')}, and all-${shapeSingular('squiggle')} Set`;
      }
      return 'Match an all-1s, all-2s, and all-3s Set';
    case 'base_damage_hit':
      return `Hit a Set base damage of ${cond.threshold}+ ${cond.target ?? 3} times`;
    case 'total_damage_hit':
      return `Deal ${cond.threshold}+ damage in one Set turn ${cond.target ?? 3} times`;
    case 'multiplied_hit':
      return `Land ${cond.target ?? 3} Sets with a ≥${cond.threshold}× multiplier`;
    case 'cards_destroyed_single_set':
      return `Destroy ${cond.threshold}+ cards in one Set turn ${cond.target ?? 3} times`;
    case 'quick_sets':
      return `Make ${cond.target} quick Sets (<${cond.withinMs / 1000}s)`;
    case 'sets_in_window':
      return `Score ${cond.target} Sets within ${cond.windowMs / 1000}s`;
    case 'clean_streak':
      return `Make ${cond.target} clean Sets`;
    case 'patient_sets':
      return `Make ${cond.target} slow Sets (${cond.minGapMs / 1000}s+)`;
    case 'combo_reach':
      return `Reach ${cond.minCombo}× Speed Combo ${cond.setsRequired ?? 3} times`;
    case 'snowball_reach':
      return `Reach ${cond.target} Snowball stacks`;
    case 'special_cards_matched': {
      const label =
        cond.cardTag === 'any_special'
          ? 'special'
          : cond.cardTag === 'boosted'
            ? 'boosted slots/cards'
            : cond.cardTag === 'holo'
              ? 'Holo'
              : cond.cardTag === 'wild'
                ? 'Wild'
                : cond.cardTag === 'marked'
                  ? 'Marked'
                  : cond.cardTag === 'sticky'
                    ? 'Sticky'
                    : cond.cardTag === 'chained'
                      ? 'Chained'
                      : cond.cardTag;
      if (cond.exclude) return `Match ${cond.target} non-${label} Sets`;
      if (cond.perSet) return `Make ${cond.target} Sets on ${label}`;
      return cond.inSingleSet
        ? `Match ${cond.target}+ ${label} cards in one Set`
        : `Match ${cond.target} ${label} cards`;
    }
    case 'trick_payout':
      return `Trigger ${cond.target} ${cond.trick} payouts`;
    case 'weapon_proc':
      return `Trigger ${cond.target} ${cond.procKind} procs`;
    case 'sets_or_proc':
      return `Make ${cond.altSetsTarget} Sets or trigger ${cond.procKind} ${cond.target} times`;
    case 'synergy_delta':
      return `Gain +${cond.target} ${SYNERGY_ATTR_META[cond.attr].label}`;
    case 'board_state': {
      const n = cond.setsRequired ?? 3;
      switch (cond.check) {
        case 'board_at_least': return `Score ${n} Sets on a ${cond.threshold}+ card field`;
        case 'board_at_most': return `Score ${n} Sets on a ≤${cond.threshold}-card field`;
        case 'hearts_full': return `Match ${n} Sets at full hearts`;
        case 'hearts_at_most': return `Score ${n} Sets at ≤${cond.threshold} hearts`;
        case 'graces_held_at_least': return `Match ${n} Sets while holding ${cond.threshold}+ Grace`;
        case 'hints_held_at_least': return `Match ${n} Sets while holding ${cond.threshold}+ Hints`;
        case 'links_at_least': return `Score ${n} Sets with ${cond.threshold}+ active Links`;
        case 'holo_on_board_at_least': return `Score ${n} Sets with ${cond.threshold}+ Holo cards on board`;
        case 'burned_in_cascade_at_least': return `Burn ${cond.threshold}+ cards in one cascade ${n} times`;
      }
      return `Score ${n} Sets meeting board state`;
    }
    case 'parry_feat':
      switch (cond.mode) {
        case 'perfect': return `Land ${cond.target} Perfect Parries`;
        case 'staggered_set': return `Score ${cond.target} Sets while a foe is Staggered`;
        case 'full_hearts': return `Land ${cond.target} Parries at full hearts`;
        case 'parry_or_rainbow': return `Land ${cond.target} Parries or Rainbows`;
        default: return `Land ${cond.target} Parries`;
      }
    case 'hazard_feat':
      return `Defuse ${cond.target} ${cond.hazardKind === 'any' ? 'hazards' : `${cap(cond.hazardKind)} cards`}`;
    case 'resource_action':
      switch (cond.action) {
        case 'hint_used_or_gained': return `Use or gain ${cond.target} Hints`;
        case 'unhinted_set': return `Make ${cond.target} unhinted Sets`;
        case 'hinted_set': return `Match ${cond.target} Hinted Sets`;
        case 'non_marked_set': return `Match ${cond.target} non-Marked Sets`;
        case 'grace_gained': return `Gain ${cond.target} Graces`;
        case 'heart_lost_or_spent': return `Lose or spend ${cond.target} hearts`;
        case 'hurt': return `Lose ${cond.target} hearts`;
        case 'healed': return `Trigger ${cond.target} heals`;
        case 'any_evolution_started': return `Trigger ${cond.target} weapon evolutions`;
        case 'link_created': return `Create ${cond.target} Links`;
        case 'link_destroyed': return `Destroy ${cond.target} Links`;
        case 'link_created_or_destroyed': return `Create or destroy ${cond.target} Links`;
        case 'sticky_broken': return `Crack ${cond.target} Sticky cards`;
        case 'pinata_broken': return `Crack ${cond.target} Piñatas`;
        case 'double_triggered': return `Double ${cond.target} weapon triggers`;
        default: return `Complete ${cond.target} ${cond.action.replace(/_/g, ' ')}`;
      }
    case 'understudy_mirror':
      if (cond.mode === 'left_weapon_proc') {
        return `Trigger left weapon ${cond.target ?? 3} times`;
      }
      return cond.mode === 'ignite_with_left'
        ? 'Ignite automatically whenever your left neighbor weapon evolves'
        : 'Complete your left neighbor weapon’s evolution objective';
  }
};

/** Compact CVD-safe HUD condition badge (<= 22 chars). */
export const formatEvolutionConditionShort = (cond: EvolutionCondition, colorblind = false): string => {
  switch (cond.kind) {
    case 'color_set': {
      const label = cond.color === 'any_same' ? '1-color' : colorText(cond.color, colorblind);
      if (cond.exclude && cond.color !== 'any_same') {
        return `${cond.target} non-${label}`;
      }
      return cond.consecutive ? `${cond.target} ${label} row` : `${cond.target} ${label}`;
    }
    case 'shape_set': {
      if (cond.shape === 'all_diff') return `${cond.target} diff-shape`;
      const label = cond.shape === 'any_same' ? 'same-shape' : shapePlural(cond.shape);
      if (cond.exclude && cond.shape !== 'any_same') return `${cond.target} non-${shapeSingular(cond.shape)}`;
      return cond.consecutive ? `${cond.target} ${label} row` : `${cond.target} ${label}`;
    }
    case 'trait_cycle':
      if (cond.attr === 'color') return colorblind ? 'O + B + P Sets' : 'Orange + Blue + Pink';
      if (cond.attr === 'shape') return 'Circle + Tri + Bolt';
      return '1s + 2s + 3s Sets';
    case 'snowball_reach':
      return `${cond.target} Snowball`;
    case 'sets_or_proc':
      return `${cond.altSetsTarget} Sets / ${cond.target} ${cond.procKind}`;
    case 'understudy_mirror':
      return cond.mode === 'left_weapon_proc' ? `${cond.target ?? 3} left procs` : 'Mirror left';
    default:
      return '';
  }
};

interface EvoSpec {
  id: string;
  weaponId: string;
  slotIndex: 0 | 1 | 2;
  name: string;
  icon: IconName;
  condition: EvolutionCondition;
  conditionText: string;
  conditionShort: string;
  durationSec: number;
  oneShot?: boolean;
  isWorkhorse?: boolean;
  enables: readonly SynergyAttrId[];
  payoffs: readonly SynergyAttrId[];
  anti?: readonly SynergyAttrId[];
  tagline: string;
  shortVerb: string;
  rules?: Rule[];
  modifiers?: Modifiers;
  openingEffects?: Effect[];
  finaleEffects?: Effect[];
}

const evo = (spec: EvoSpec): WeaponEvolutionDef => {
  const anti = spec.anti ?? [];
  const synergyTags = [...new Set<SynergyAttrId>([...spec.enables, ...spec.payoffs, ...anti])];
  const primaryAttr = spec.enables[0] ?? spec.payoffs[0] ?? anti[0] ?? 'streaks';
  return {
    id: spec.id,
    weaponId: spec.weaponId,
    slotIndex: spec.slotIndex,
    name: spec.name,
    tagline: spec.tagline,
    shortVerb: spec.shortVerb,
    icon: spec.icon,
    accent: SYNERGY_ATTR_META[primaryAttr].color,
    condition: spec.condition,
    conditionText: spec.conditionText,
    conditionShort: spec.conditionShort,
    durationMs: spec.durationSec * 1000,
    ...(spec.oneShot ? { oneShot: true } : {}),
    ...(spec.isWorkhorse ? { isWorkhorse: true } : {}),
    enables: spec.enables,
    payoffs: spec.payoffs,
    anti,
    synergyTags,
    source: {
      ...(spec.rules && spec.rules.length > 0 ? { rules: spec.rules } : {}),
      ...(spec.modifiers ? { modifiers: spec.modifiers } : {}),
    },
    ...(spec.openingEffects && spec.openingEffects.length > 0 ? { openingEffects: spec.openingEffects } : {}),
    ...(spec.finaleEffects && spec.finaleEffects.length > 0 ? { finaleEffects: spec.finaleEffects } : {}),
  };
};

// ─── ALL 192 CURATED PER-WEAPON EVOLUTIONS (64 Armory Weapons × 3) ──────────

export const WEAPON_EVOLUTIONS: readonly WeaponEvolutionDef[] = [
  // ══ 1. BLAST POWDER (Anchor) ═════════════════════════════════════════════
  evo({
    id: 'blast-powder:cluster-charge',
    weaponId: 'blast-powder',
    slotIndex: 0,
    name: 'Marked Column',
    icon: 'lorc/sparky-bomb',
    condition: { kind: 'weapon_proc', procKind: 'explosion', target: 3 },
    conditionText: 'Trigger 3 explosions',
    conditionShort: '3 explosions',
    durationSec: 18,
    enables: ['destruction'],
    payoffs: ['marks'],
    tagline: 'Marked cards blow up their entire column when matched.',
    shortVerb: 'Marked cards blast their entire column',
    rules: [on(T.markedMatched, [E.explode(A.matchedCol)], undefined, 'Marked Column!')],
  }),
  evo({
    id: 'blast-powder:napalm-payload',
    weaponId: 'blast-powder',
    slotIndex: 1,
    name: 'Napalm Payload',
    icon: 'lorc/flame-tunnel',
    condition: { kind: 'color_set', color: 'red', target: 3 },
    conditionText: 'Match 3 Orange Sets',
    conditionShort: '3 Orange Sets',
    durationSec: 20,
    enables: ['burn'],
    payoffs: ['destruction'],
    tagline: 'Explosions have a 50% chance to ignite surviving neighbors.',
    shortVerb: 'Explosions: 50% ignite surviving neighbors',
    rules: [on(T.w('explosion'), [E.ignite(1, 'neighbors')], [C.chance(50)], 'Napalm!')],
  }),
  evo({
    id: 'blast-powder:supernova-core',
    weaponId: 'blast-powder',
    slotIndex: 2,
    name: 'Supernova Core',
    icon: 'lorc/bombing-run',
    condition: { kind: 'number_set', mode: 'diff', target: 3 },
    conditionText: 'Match 3 1-2-3 Sets',
    conditionShort: '3× 1-2-3 Sets',
    durationSec: 24,
    enables: ['board_wipe'],
    payoffs: ['destruction', 'number_diff'],
    tagline: 'Explosions have a 5% chance to Wipe the Board (+10% per 1-2-3 Set during this evolution).',
    shortVerb: 'Blasts: 5% Board Wipe (+10%/1-2-3 Set)',
    rules: [
      on(T.set, [{ do: 'addEvoCounter', key: 'supernova123', amount: 1 }], [C.trait({ number: 'diff' })]),
      on(
        T.w('explosion'),
        [E.wipe()],
        [{ kind: 'chance', pct: 5, bonusPerStack: { counter: 'supernova123', pctPerStack: 10, maxPct: 100 } }],
        'Supernova!',
      ),
    ],
  }),

  // ══ 2. RAINBOW CHARM ═════════════════════════════════════════════════════
  evo({
    id: 'rainbow-charm:spectrum-flare',
    weaponId: 'rainbow-charm',
    slotIndex: 0,
    name: 'Four-Way Prism',
    icon: 'lorc/rainbow-star',
    condition: { kind: 'rainbow_set', target: 3 },
    conditionText: 'Match 3 Rainbow Sets',
    conditionShort: '3 Rainbow Sets',
    durationSec: 20,
    enables: ['shading', 'board_power'],
    payoffs: ['prism', 'shading'],
    tagline: 'Switch Shading ON for 15s; every 4-feature Rainbow Set deals +25 damage and permanently adds +2 damage to its 3 board slots.',
    shortVerb: 'Shading ON 15s; 4-way Rainbow +25 & +2 perm slots',
    openingEffects: [E.shading(15000)],
    rules: [
      on(T.set, [E.damage(25), E.empowerSlots(2, 'matched')], [C.trait({ fourFeatureRainbow: true })], 'Four-Way!'),
    ],
  }),
  evo({
    id: 'rainbow-charm:chroma-cascade',
    weaponId: 'rainbow-charm',
    slotIndex: 1,
    name: 'Parry Refraction',
    icon: 'delapouite/sparkles',
    condition: { kind: 'trait_cycle', attr: 'color' },
    conditionText: 'Match an Orange, Blue, and Pink Set',
    conditionShort: 'Orange + Blue + Pink',
    durationSec: 20,
    enables: ['holo', 'color_orange', 'color_blue', 'color_pink'],
    payoffs: ['prism', 'parries'],
    tagline: 'Parrying with a Rainbow Set deals 2× damage and refills its 3 slots as one Orange, one Blue, and one Pink Holo card.',
    shortVerb: 'Rainbow Parry: 2× & refill O/B/P Holos',
    rules: [
      on(T.parry(), [E.times(2), E.bias({ triColorHolo: true }, 'matched_slots')], [C.rainbow], 'Refraction!'),
    ],
  }),
  evo({
    id: 'rainbow-charm:prismatic-apotheosis',
    weaponId: 'rainbow-charm',
    slotIndex: 2,
    name: 'Monochrome Collapse',
    icon: 'delapouite/galaxy',
    condition: { kind: 'exact_diff_traits', diffCount: 1, target: 3 },
    conditionText: 'Match 3 Sets with only 1 feature different',
    conditionShort: '3× 1-diff Sets',
    durationSec: 20,
    oneShot: true,
    enables: ['destruction', 'board_wipe'],
    payoffs: ['prism'],
    anti: ['prism'],
    tagline: 'Your next same-color 1-diff Set shatters every card of that color and Wipes the Board only if 9+ shatter, then ends.',
    shortVerb: '1-shot: 1-color 1-diff shatters color (9+ Wipes)',
    rules: [
      on(
        T.set,
        [{ do: 'shatterColor', wipeThreshold: 9 }, E.endEvo],
        [C.diff(1), C.trait({ sameColor: true })],
        'Monochrome!',
      ),
    ],
  }),

  // ══ 3. FLINT SPARK ═══════════════════════════════════════════════════════
  evo({
    id: 'flint-spark:cinder-trail',
    weaponId: 'flint-spark',
    slotIndex: 0,
    name: 'Scorched Earth',
    icon: 'lorc/campfire',
    condition: { kind: 'synergy_delta', attr: 'burn', target: 18 },
    conditionText: 'Burn 18 cards',
    conditionShort: 'Burn 18 cards',
    durationSec: 20,
    enables: ['color_orange', 'board_power'],
    payoffs: ['burn', 'field_size'],
    anti: ['field_size'],
    tagline: 'Every burned card refills Orange, shrinks the field by 1 (down to 6), and permanently adds +1 damage to its board slot.',
    shortVerb: 'Burned cards refill Orange, shrink -1 & +1 perm slot',
    openingEffects: [E.bias({ forceColor: 'red' }, 'burned_slots')],
    rules: [
      on(
        T.burned,
        [E.bias({ forceColor: 'red' }, 'burned_slots'), E.shrink(1), E.empowerSlots(1, 'last_burned')],
        undefined,
        'Scorched!',
      ),
    ],
  }),
  evo({
    id: 'flint-spark:smelting-forge',
    weaponId: 'flint-spark',
    slotIndex: 1,
    name: 'Steam Quench',
    icon: 'lorc/anvil',
    condition: { kind: 'color_set', color: 'green', target: 3 },
    conditionText: 'Match 3 Blue Sets',
    conditionShort: '3 Blue Sets',
    durationSec: 20,
    enables: ['vitality'],
    payoffs: ['color_blue', 'color_orange', 'burn'],
    anti: ['burn'],
    tagline: 'Suppress all Fire ignitions while active; all-Blue Sets heal +1 heart (max 2) and deal +6 steam damage per Orange card.',
    shortVerb: 'No fires; Blue Sets heal +1 & +6/Orange card',
    modifiers: { suppressFire: true },
    rules: [
      on(T.set, [E.heal(1)], [C.trait({ color: 'green' })], { callout: 'Steam Mend!', maxPerEvo: 2 }),
      on(T.set, [E.damage(6, 'orangeOnBoard')], [C.trait({ color: 'green' })], 'Steam Burst!'),
    ],
  }),
  evo({
    id: 'flint-spark:hellfire-corona',
    weaponId: 'flint-spark',
    slotIndex: 2,
    name: 'Wildfire Melt',
    icon: 'lorc/fire-ring',
    condition: { kind: 'weapon_proc', procKind: 'fire', target: 3 },
    conditionText: 'Ignite 3 fires',
    conditionShort: 'Ignite 3 fires',
    durationSec: 20,
    enables: ['burn', 'destruction'],
    payoffs: ['burn', 'sticky'],
    anti: ['sticky'],
    tagline: 'Burning a Sticky card melts its extra health instantly, spreads fire across its row once, and adds +1 permanent burn damage.',
    shortVerb: 'Burning Sticky melts HP, ignites row & +1 perm burn',
    rules: [
      on(
        T.stickyBurned,
        [{ do: 'stripSticky', target: 'burned', igniteRow: true }, E.scale('burnDamage', { amount: 1 })],
        undefined,
        { callout: 'Meltdown!', maxPerTurn: 1 },
      ),
    ],
  }),

  // ══ 4. PRISMATIC RAY ═════════════════════════════════════════════════════
  evo({
    id: 'prismatic-ray:sweep-beam',
    weaponId: 'prismatic-ray',
    slotIndex: 0,
    name: 'Triangle Prism',
    icon: 'lorc/laser-blast',
    condition: { kind: 'shape_set', shape: 'diamond', target: 3 },
    conditionText: 'Match 3 Triangle Sets',
    conditionShort: '3 Triangle Sets',
    durationSec: 20,
    enables: ['destruction', 'shape_triangle'],
    payoffs: ['shape_triangle', 'shape_circle'],
    anti: ['shape_circle'],
    tagline: 'Banish Circles from refills; all-Triangle Sets deal +15 damage, fire a laser, and turn one random row into Triangles.',
    shortVerb: 'Banish Circles; Triangle Sets +15, laser & sculpt row',
    modifiers: { refillBias: { banishShapes: ['oval'] } },
    rules: [
      on(
        T.set,
        [E.damage(15), E.laser(A.row), { do: 'transformBoardCards', target: 'random_row', toShape: 'diamond' }],
        [C.trait({ shape: 'diamond' })],
        'Triangle Beam!',
      ),
    ],
  }),
  evo({
    id: 'prismatic-ray:prism-refraction',
    weaponId: 'prismatic-ray',
    slotIndex: 1,
    name: 'Holo Refraction',
    icon: 'lorc/beam-wake',
    condition: { kind: 'rainbow_set', target: 3 },
    conditionText: 'Match 3 Rainbow Sets',
    conditionShort: '3 Rainbow Sets',
    durationSec: 20,
    enables: ['destruction'],
    payoffs: ['holo', 'destruction'],
    anti: ['holo'],
    tagline: 'Firing a laser through a Holo card drains its Holo to fire a perpendicular laser and permanently add +3 laser damage.',
    shortVerb: 'Laser hits Holo: drain Holo → cross laser & +3 perm',
    rules: [
      on(
        T.laserHitHolo,
        [{ do: 'drainHolo', count: 1, firePerpLaser: true, permanentLaserBonus: 3 }],
        undefined,
        'Refracted!',
      ),
    ],
  }),
  evo({
    id: 'prismatic-ray:orbital-lance',
    weaponId: 'prismatic-ray',
    slotIndex: 2,
    name: 'Dull the Beam',
    icon: 'delapouite/beam-satellite',
    condition: { kind: 'weapon_proc', procKind: 'laser', target: 3 },
    conditionText: 'Fire 3 lasers',
    conditionShort: 'Fire 3 lasers',
    durationSec: 20,
    enables: ['marks', 'board_power'],
    payoffs: ['destruction'],
    anti: ['destruction'],
    tagline: 'Lasers no longer destroy cards; instead every crossed card becomes Marked and current board cards hit gain +10 damage.',
    shortVerb: 'Lasers Mark & add +10 to hit cards (no destroy)',
    modifiers: { dullLasers: { markCards: true, cardPowerBonus: 10 } },
  }),

  // ══ 5. CHAOS SHARD ═══════════════════════════════════════════════════════
  evo({
    id: 'chaos-shard:pinball-frenzy',
    weaponId: 'chaos-shard',
    slotIndex: 0,
    name: 'Circle Pinball',
    icon: 'lorc/bouncing-sword',
    condition: { kind: 'shape_set', shape: 'oval', target: 3 },
    conditionText: 'Match 3 Circle Sets',
    conditionShort: '3 Circle Sets',
    durationSec: 20,
    enables: ['shape_circle', 'destruction'],
    payoffs: ['shape_circle', 'shape_triangle'],
    anti: ['shape_triangle'],
    tagline: 'Banish Triangles from refills; ricochets hitting Circles get +20% rebounce (max 80%) and replace hit cards with Circles.',
    shortVerb: 'Banish Triangles; Circle ricochets +20% bounce',
    modifiers: {
      refillBias: { banishShapes: ['diamond'] },
      ricochetCircleBonus: { pct: 20, maxPct: 80, refillCircle: true },
    },
  }),
  evo({
    id: 'chaos-shard:butterfly-effect',
    weaponId: 'chaos-shard',
    slotIndex: 1,
    name: 'Pinball Cage',
    icon: 'lorc/vortex',
    condition: { kind: 'weapon_proc', procKind: 'ricochet', target: 3 },
    conditionText: 'Trigger 3 ricochets',
    conditionShort: '3 ricochets',
    durationSec: 20,
    enables: ['destruction'],
    payoffs: ['destruction', 'field_size'],
    anti: ['field_size'],
    tagline: 'Each ricochet shrinks the field by 1 (down to 6) and gains +10% rebounce chance per missing slot below 12 (max 80%).',
    shortVerb: 'Ricochets shrink -1 & +10% bounce/missing slot',
    modifiers: {
      ricochetCompactRebounce: { pctPerMissingSlot: 10, maxPct: 80, shrinkPerHit: 1 },
    },
  }),
  evo({
    id: 'chaos-shard:shatterstorm',
    weaponId: 'chaos-shard',
    slotIndex: 2,
    name: 'Wipe Catcher',
    icon: 'lorc/spiral-arrow',
    condition: { kind: 'weapon_proc', procKind: 'ricochet', target: 4 },
    conditionText: 'Trigger 4 ricochets',
    conditionShort: '4 ricochets',
    durationSec: 20,
    enables: ['destruction', 'board_power'],
    payoffs: ['board_wipe'],
    anti: ['board_wipe'],
    tagline: 'Cancel the next Board Wipe to instead launch 8 ricochets that each add +1 permanent damage to hit board slots.',
    shortVerb: 'Cancel next Wipe → 8 ricochets & +1 perm slots',
    modifiers: { interceptBoardWipe: { mode: 'ricochet_storm' } },
    openingEffects: [
      { do: 'cancelNextWipe', onCancelEffects: [E.ricochet(8), E.empowerSlots(1, 'last_hit')] },
    ],
  }),

  // ══ 6. WAR DRUM (Anchor) ═════════════════════════════════════════════════
  evo({
    id: 'war-drum:battle-cadence',
    weaponId: 'war-drum',
    slotIndex: 0,
    name: 'Battle Cadence',
    icon: 'delapouite/drum',
    condition: { kind: 'quick_sets', withinMs: 5000, target: 3 },
    conditionText: 'Make 3 quick Sets (<5s)',
    conditionShort: '3 quick (<5s)',
    durationSec: 18,
    enables: ['board_power'],
    payoffs: ['streaks'],
    tagline: 'Quick Sets (<5s) add +1 permanent damage to every board slot in a 3×3 area.',
    shortVerb: 'Quick Sets (<5s): +1 perm damage to 3×3 slots',
    rules: [on(T.set, [E.empowerSlots(1, 'block3x3')], [C.quick(5000)], 'Cadence +1!')],
  }),
  evo({
    id: 'war-drum:thunder-anthem',
    weaponId: 'war-drum',
    slotIndex: 1,
    name: 'Thunder Anthem',
    icon: 'skoll/sound-waves',
    condition: { kind: 'combo_reach', minCombo: 3, setsRequired: 3 },
    conditionText: 'Reach 3× Speed Combo 3 times',
    conditionShort: '3× at 3× Combo',
    durationSec: 20,
    enables: ['board_power', 'streaks'],
    payoffs: ['streaks', 'parries'],
    tagline: 'Every Speed Combo step adds +10 damage to current board cards, and Parries add +2 Speed Combo.',
    shortVerb: 'Combo steps: +10 current cards; Parries +2 Combo',
    rules: [
      on(T.comboStep, [E.empowerCards(10)], undefined, 'Anthem +10!'),
      on(T.parry(), [E.combo(2)], undefined, 'Combo +2!'),
    ],
  }),
  evo({
    id: 'war-drum:warpath-crescendo',
    weaponId: 'war-drum',
    slotIndex: 2,
    name: 'Warpath Crescendo',
    icon: 'delapouite/trumpet-flag',
    condition: { kind: 'special_cards_matched', cardTag: 'boosted', target: 3, perSet: true },
    conditionText: 'Make 3 Sets on boosted slots/cards',
    conditionShort: '3 boosted Sets',
    durationSec: 20,
    oneShot: true,
    enables: ['board_power'],
    payoffs: ['streaks'],
    anti: ['streaks'],
    tagline: 'Reset your Speed Combo to deal +15 damage per step lost and add +2 permanent damage to all board slots.',
    shortVerb: '1-shot: reset Combo (+15/step) & +2 perm all slots',
    openingEffects: [{ do: 'resetCombo', damagePerStep: 15, empowerAllSlots: 2 }, E.endEvo],
  }),

  // ══ 7. RALLY HORN (Anchor) ═══════════════════════════════════════════════
  evo({
    id: 'rally-horn:vanguard-blast',
    weaponId: 'rally-horn',
    slotIndex: 0,
    name: 'Vanguard Blast',
    icon: 'lorc/hunting-horn',
    condition: { kind: 'weapon_proc', procKind: 'own', target: 3 },
    conditionText: 'Sound Rally Horn 3 times',
    conditionShort: '3 Rally triggers',
    durationSec: 20,
    isWorkhorse: true,
    enables: ['streaks', 'shape_bolt'],
    payoffs: ['streaks', 'shape_bolt'],
    tagline: 'Rally Horn fires every 2nd Set instead of every 4th.',
    shortVerb: 'Rally Horn fires every 2nd Set',
    modifiers: { rallyEveryN: 2 },
  }),
  evo({
    id: 'rally-horn:counter-fanfare',
    weaponId: 'rally-horn',
    slotIndex: 1,
    name: 'Counter Fanfare',
    icon: 'lorc/sonic-shout',
    condition: { kind: 'parry_feat', mode: 'any', target: 3 },
    conditionText: 'Land 3 Parries',
    conditionShort: 'Land 3 Parries',
    durationSec: 20,
    oneShot: true,
    enables: ['streaks'],
    payoffs: ['parries', 'streaks'],
    tagline: "Perfect Parrying on a Rally trigger doubles Rally Horn's base damage for the fight, then ends this evolution.",
    shortVerb: '1-shot: Perfect Parry on Rally → 2× perm Rally dmg',
    rules: [
      on(
        T.parry(true),
        [E.scale('rallyDamage', { multiply: 2 }), E.endEvo],
        [{ kind: 'onRallyTrigger' }],
        'Fanfare 2×!',
      ),
    ],
  }),
  evo({
    id: 'rally-horn:brass-apocalypse',
    weaponId: 'rally-horn',
    slotIndex: 2,
    name: 'Brass Apocalypse',
    icon: 'lorc/sonic-boom',
    condition: { kind: 'number_set', mode: 'same', target: 3 },
    conditionText: 'Match 3 Same-Number Sets',
    conditionShort: '3 Same-# Sets',
    durationSec: 20,
    enables: ['echoes', 'marks', 'destruction'],
    payoffs: ['streaks', 'number_same'],
    tagline: 'Every Rally triggers an Echo Set, adds 1 Mark, and blasts a random row.',
    shortVerb: 'Rally triggers: Echo Set, Mark 1 & blast row',
    rules: [on(T.rally, [E.echo, E.mark(1), E.explode(A.row)], undefined, 'Brass Blast!')],
  }),

  // ══ 8. PIÑATA (Anchor) ═══════════════════════════════════════════════════
  evo({
    id: 'pinata:candy-barrage',
    weaponId: 'pinata',
    slotIndex: 0,
    name: 'Candy Barrage',
    icon: 'delapouite/pinata',
    condition: { kind: 'resource_action', action: 'pinata_broken', target: 3 },
    conditionText: 'Crack 3 Piñatas',
    conditionShort: 'Crack 3 Piñatas',
    durationSec: 20,
    enables: ['sticky', 'marks'],
    payoffs: ['parries', 'sticky'],
    tagline: 'Parrying while cracking a Piñata hangs Piñatas across the entire right column.',
    shortVerb: 'Parry + Piñata: hang Piñatas on right column',
    rules: [
      on(
        T.parry(),
        [{ do: 'makeSticky', target: 'right_col', extraHealth: 1, bounty: 14, asPinata: true }],
        [C.cardInSet('pinata')],
        'Candy Column!',
      ),
    ],
  }),
  evo({
    id: 'pinata:powder-keg',
    weaponId: 'pinata',
    slotIndex: 1,
    name: 'Powder Keg',
    icon: 'delapouite/barrel',
    condition: { kind: 'shape_set', shape: 'oval', target: 3 },
    conditionText: 'Match 3 Circle Sets',
    conditionShort: '3 Circle Sets',
    durationSec: 20,
    enables: ['board_wipe'],
    payoffs: ['sticky', 'marks'],
    tagline: 'Matching a Set containing 2+ Piñatas Wipes the entire Board.',
    shortVerb: 'Set with 2+ Piñatas → full Board Wipe',
    rules: [on(T.set, [E.wipe()], [{ kind: 'twoPinatasInSet' }], 'Powder Keg!')],
  }),
  evo({
    id: 'pinata:gilded-jackpot',
    weaponId: 'pinata',
    slotIndex: 2,
    name: 'Gilded Jackpot',
    icon: 'delapouite/present',
    condition: { kind: 'special_cards_matched', cardTag: 'marked', target: 3 },
    conditionText: 'Match 3 Marked cards',
    conditionShort: '3 Marked cards',
    durationSec: 20,
    enables: ['holo'],
    payoffs: ['sticky', 'marks'],
    tagline: 'Cracking a Piñata turns the 3×3 area around it Holographic.',
    shortVerb: 'Cracking a Piñata Holos the 3×3 around it',
    rules: [on(T.broken, [E.convert('holo', 9, A.around(3, 3))], undefined, 'Holo Jackpot!')],
  }),

  // ══ 9. AMPLIFIER COIL (Anchor) ═══════════════════════════════════════════
  evo({
    id: 'amplifier-coil:overvolt-arc',
    weaponId: 'amplifier-coil',
    slotIndex: 0,
    name: 'Overvolt Arc',
    icon: 'lorc/tesla-coil',
    condition: { kind: 'resource_action', action: 'double_triggered', target: 3 },
    conditionText: 'Double 3 weapon triggers',
    conditionShort: '3 doubled procs',
    durationSec: 20,
    enables: ['shape_bolt'],
    payoffs: ['echoes'],
    tagline: 'Any Set that triggers Amplifier Coil is replaced by all-Bolt cards.',
    shortVerb: 'Amplifier procs replace Set with all-Bolt cards',
    rules: [
      on(
        T.set,
        [E.bias({ forceShape: 'squiggle' }, 'matched_slots')],
        [{ kind: 'weaponTriggeredThisSet', weaponId: 'amplifier-coil' }],
        'Overvolt!',
      ),
    ],
  }),
  evo({
    id: 'amplifier-coil:power-grid',
    weaponId: 'amplifier-coil',
    slotIndex: 1,
    name: 'Power Grid',
    icon: 'lorc/power-lightning',
    condition: { kind: 'resource_action', action: 'link_created_or_destroyed', target: 4 },
    conditionText: 'Create or destroy 4 Links',
    conditionShort: '4 Link events',
    durationSec: 20,
    enables: ['links', 'echoes'],
    payoffs: ['links'],
    tagline: 'Links 3 pairs on start; every destroyed Link doubles your next weapon trigger.',
    shortVerb: 'Link 3 pairs; destroyed Links double next trigger',
    openingEffects: [E.link(3)],
    rules: [on(T.linkGone, [E.doubleNext], undefined, 'Grid ×2!')],
  }),
  evo({
    id: 'amplifier-coil:harmonic-overload',
    weaponId: 'amplifier-coil',
    slotIndex: 2,
    name: 'Harmonic Overload',
    icon: 'lorc/lightning-helix',
    condition: { kind: 'resource_action', action: 'any_evolution_started', target: 3 },
    conditionText: 'Trigger 3 weapon evolutions',
    conditionShort: 'Trigger 3 Evos',
    durationSec: 20,
    oneShot: true,
    enables: ['streaks'],
    payoffs: ['echoes'],
    anti: ['echoes'],
    tagline: 'Your next Set deals 3× damage, then this evolution ends immediately.',
    shortVerb: '1-shot: next Set deals 3× damage',
    openingEffects: [E.times(3)],
    rules: [on(T.set, [E.endEvo], undefined, 'Overload 3×!')],
  }),

  // ══ 10. MAGNET ═══════════════════════════════════════════════════════════
  evo({
    id: 'magnet:lodestone-pull',
    weaponId: 'magnet',
    slotIndex: 0,
    name: 'Polarity Tether',
    icon: 'lorc/magnet',
    condition: { kind: 'trick_payout', trick: 'magnet', target: 3 },
    conditionText: 'Match 3 Magnet cards',
    conditionShort: '3 Magnet cards',
    durationSec: 20,
    enables: ['links', 'color_pink', 'marks'],
    payoffs: ['marks'],
    tagline: 'Matching the Magnet permanently Links its old slot to its new slot and turns the new Magnet card Pink.',
    shortVerb: 'Magnet Links old→new slot & turns new Magnet Pink',
    rules: [
      on(
        T.trick('magnet'),
        [
          { do: 'linkMatchedSlots', oldToNewMagnet: true },
          { do: 'transformBoardCards', target: 'new_magnet', toColor: 'purple' },
        ],
        undefined,
        'Tethered!',
      ),
    ],
  }),
  evo({
    id: 'magnet:shrapnel-magnet',
    weaponId: 'magnet',
    slotIndex: 1,
    name: 'Repel Field',
    icon: 'lorc/magnet-blast',
    condition: { kind: 'resource_action', action: 'non_marked_set', target: 3 },
    conditionText: 'Match 3 non-Marked Sets',
    conditionShort: '3 non-Marked Sets',
    durationSec: 20,
    enables: ['destruction'],
    payoffs: ['marks'],
    anti: ['marks'],
    tagline: "Matching a Set with zero Marked cards repels the Magnet, firing a laser along the Magnet's row for +15 damage.",
    shortVerb: 'Unmarked Sets fire Magnet-row laser (+15 dmg)',
    rules: [
      on(T.set, [E.laser(A.magnetRow, 15)], [C.cardInSet('marked', true)], 'Repel Beam!'),
    ],
  }),
  evo({
    id: 'magnet:gold-detector',
    weaponId: 'magnet',
    slotIndex: 2,
    name: 'Bolt Lodestone',
    icon: 'delapouite/metal-detector',
    condition: { kind: 'shape_set', shape: 'squiggle', target: 3 },
    conditionText: 'Match 3 Bolt Sets',
    conditionShort: '3 Bolt Sets',
    durationSec: 20,
    enables: ['shape_bolt', 'marks'],
    payoffs: ['shape_bolt', 'marks'],
    tagline: 'Matching the Magnet in an all-Bolt Set permanently adds +6 Magnet damage for the fight and refills 2 Bolt cards.',
    shortVerb: 'Bolt + Magnet: +6 perm Magnet dmg & refill 2 Bolts',
    rules: [
      on(
        T.trick('magnet'),
        [E.scale('magnetDamage', { amount: 6 }), E.bias({ forceShape: 'squiggle', count: 2 }, 'matched_slots')],
        [C.trait({ shape: 'squiggle' })],
        'Lodestone +6!',
      ),
    ],
  }),

  // ══ 11. BOUNTY POSTER ════════════════════════════════════════════════════
  evo({
    id: 'bounty-poster:dead-or-alive',
    weaponId: 'bounty-poster',
    slotIndex: 0,
    name: 'Hired Gun',
    icon: 'delapouite/cowboy-holster',
    condition: { kind: 'trick_payout', trick: 'bounty', target: 3 },
    conditionText: 'Match 3 Wanted cards',
    conditionShort: '3 Wanted cards',
    durationSec: 20,
    enables: ['echoes', 'board_power'],
    payoffs: ['marks', 'coins'],
    anti: ['coins'],
    tagline: 'Clearing a Wanted card spends 10 battle coins (if held) to fire an Echo Set and add +1 permanent damage to its slot.',
    shortVerb: 'Wanted cards: spend 10¢ → Echo & +1 perm slot',
    rules: [
      on(
        T.trick('bounty'),
        [{ do: 'spendCoins', amount: 10, requireHeld: true, thenEffects: [E.echo, E.empowerSlots(1, 'matched_one')] }],
        [C.holdingAtLeast('coins', 10)],
        { callout: 'Hired Gun!', maxPerTurn: 1 },
      ),
    ],
  }),
  evo({
    id: 'bounty-poster:most-wanted',
    weaponId: 'bounty-poster',
    slotIndex: 1,
    name: 'Dead-Eye Parry',
    icon: 'delapouite/prisoner',
    condition: { kind: 'parry_feat', mode: 'any', target: 3 },
    conditionText: 'Land 3 Parries',
    conditionShort: 'Land 3 Parries',
    durationSec: 20,
    enables: ['coins', 'marks'],
    payoffs: ['parries', 'marks'],
    tagline: 'Parrying while matching a Wanted card immediately claims all remaining Wanted cards on the board for full payout.',
    shortVerb: 'Wanted Parry claims every Wanted card on board',
    rules: [
      on(T.parry(), [{ do: 'purgeMarks', claimWanted: true }], [C.cardInSet('wanted')], 'Dead-Eye!'),
    ],
  }),
  evo({
    id: 'bounty-poster:witch-hunt',
    weaponId: 'bounty-poster',
    slotIndex: 2,
    name: 'Bribe the Boss',
    icon: 'delapouite/pitchfork',
    condition: { kind: 'synergy_delta', attr: 'coins', target: 30 },
    conditionText: 'Earn 30 battle coins',
    conditionShort: 'Earn 30¢',
    durationSec: 20,
    enables: ['marks', 'streaks'],
    payoffs: ['parries', 'coins'],
    anti: ['parries', 'coins'],
    tagline: 'Skipping a Parry spends 20 battle coins (if held) to dodge heart loss, Mark 3 cards, and add +2 Speed Combo.',
    shortVerb: 'Skip Parry: spend 20¢ to dodge, Mark 3 & +2 Combo',
    rules: [
      on(
        T.parrySkipped,
        [{ do: 'spendCoins', amount: 20, requireHeld: true, thenEffects: [{ do: 'dodgeFoeStrike' }, E.mark(3), E.combo(2)] }],
        [C.holdingAtLeast('coins', 20)],
        'Bribed!',
      ),
    ],
  }),

  // ══ 12. MIRROR SHARD ═════════════════════════════════════════════════════
  evo({
    id: 'mirror-shard:hall-of-mirrors',
    weaponId: 'mirror-shard',
    slotIndex: 0,
    name: 'Symmetric Axis',
    icon: 'lorc/portal',
    condition: { kind: 'trick_payout', trick: 'mirror', target: 3 },
    conditionText: 'Trigger Mirror Shard 3 times',
    conditionShort: '3 Mirror Sets',
    durationSec: 20,
    enables: ['holo', 'board_power'],
    payoffs: ['board_power'],
    tagline: "Matching a slot's left-right mirror position also triggers Mirror Shard with a 25% chance to turn both refills Holo.",
    shortVerb: 'Left-right mirror slots proc Mirror & 25% Holo',
    modifiers: { mirrorSymmetricAxis: { holoChancePct: 25 } },
  }),
  evo({
    id: 'mirror-shard:looking-glass',
    weaponId: 'mirror-shard',
    slotIndex: 1,
    name: 'Twin Number Lock',
    icon: 'delapouite/door',
    condition: { kind: 'number_set', mode: 'same', target: 3 },
    conditionText: 'Match 3 Same-Number Sets',
    conditionShort: '3 Same-# Sets',
    durationSec: 20,
    enables: ['number_same', 'board_power'],
    payoffs: ['number_same', 'number_diff'],
    anti: ['number_diff'],
    tagline: 'Forbid 1-2-3 refills on reused slots; reused slots refill with the same Number and gain +1 permanent board-slot damage.',
    shortVerb: 'Reused slots lock Same-# & gain +1 perm damage',
    rules: [
      on(
        T.trick('mirror'),
        [E.bias({ forceNumber: 'same_as_matched', forbid123: true }, 'reused_slots'), E.empowerSlots(1, 'reused_slots')],
        undefined,
        'Locked Slot!',
      ),
    ],
  }),
  evo({
    id: 'mirror-shard:silver-reflection',
    weaponId: 'mirror-shard',
    slotIndex: 2,
    name: 'Shattered Glass',
    icon: 'lorc/water-splash',
    condition: { kind: 'trick_payout', trick: 'mirror', target: 4 },
    conditionText: 'Trigger Mirror Shard 4 times',
    conditionShort: '4 Mirror Sets',
    durationSec: 20,
    oneShot: true,
    enables: ['streaks'],
    payoffs: ['board_power'],
    anti: ['board_power'],
    tagline: 'When board slots hold 6+ permanent damage, drain it all into your next Set as 2.5× bonus damage, then ends.',
    shortVerb: '1-shot: drain 6+ perm slot power into 2.5× Set',
    rules: [
      on(
        T.set,
        [{ do: 'drainSlotPower', mode: 'next_set_mult_damage', damageMult: 2.5 }, E.endEvo],
        [C.slotPowerAtLeast(6)],
        'Shattered!',
      ),
    ],
  }),

  // ══ 13. ODD ONE OUT ══════════════════════════════════════════════════════
  evo({
    id: 'odd-one-out:spot-the-difference',
    weaponId: 'odd-one-out',
    slotIndex: 0,
    name: 'Flat World',
    icon: 'lorc/spectacles',
    condition: { kind: 'exact_diff_traits', diffCount: 1, target: 3 },
    conditionText: 'Match 3 1-diff Sets',
    conditionShort: '3× 1-diff Sets',
    durationSec: 20,
    enables: ['hints'],
    payoffs: ['prism', 'shading'],
    anti: ['prism', 'shading'],
    tagline: 'Matching a 1-diff Set while Shading is ON flattens Shading back to Solid immediately for +35 damage and +1 Hint.',
    shortVerb: '1-diff during Shading → flatten for +35 & +1 Hint',
    rules: [
      on(
        T.set,
        [{ do: 'quenchShading', bonusDamage: 35, hintAmount: 1 }],
        [C.diff(1), C.shadingActive],
        'Flattened!',
      ),
    ],
  }),
  evo({
    id: 'odd-one-out:outlier-surge',
    weaponId: 'odd-one-out',
    slotIndex: 1,
    name: 'Banish Orange',
    icon: 'lorc/spectacle-lenses',
    condition: { kind: 'color_set', color: 'red', exclude: true, target: 3 },
    conditionText: 'Match 3 non-Orange Sets',
    conditionShort: '3 non-Orange',
    durationSec: 22,
    enables: ['streaks'],
    payoffs: ['color_orange', 'prism'],
    anti: ['color_orange', 'prism'],
    tagline: 'Refills deal zero Orange cards; every non-Orange 1-diff Set deals +22 damage and adds +1 Speed Combo.',
    shortVerb: 'Banish Orange; non-Orange 1-diff +22 & +1 Combo',
    modifiers: { refillBias: { banishColors: ['red'] } },
    rules: [
      on(T.set, [E.damage(22), E.combo(1)], [C.diff(1), C.trait({ noColor: 'red' })], 'Outlier +22!'),
    ],
  }),
  evo({
    id: 'odd-one-out:purity-conductor',
    weaponId: 'odd-one-out',
    slotIndex: 2,
    name: 'Number Lock',
    icon: 'delapouite/puzzle',
    condition: { kind: 'number_set', mode: 'same', target: 3 },
    conditionText: 'Match 3 Same-Number Sets',
    conditionShort: '3 Same-# Sets',
    durationSec: 20,
    enables: ['number_same'],
    payoffs: ['number_same', 'number_diff', 'prism'],
    anti: ['number_diff', 'prism'],
    tagline: 'Forbid 1-2-3 refills; Same-Number 1-diff Sets refill 2 cards with that Number and permanently add +2 Same-Number damage.',
    shortVerb: 'No 1-2-3 refills; Same-# 1-diff +2 perm Same-# dmg',
    modifiers: { refillBias: { forbid123: true } },
    rules: [
      on(
        T.set,
        [
          E.bias({ forceNumber: 'same_as_matched', count: 2, forbid123: true }, 'matched_slots'),
          E.scale('sameNumberDamage', { amount: 2 }),
        ],
        [C.diff(1), C.trait({ number: 'same' })],
        'Number Lock!',
      ),
    ],
  }),

  // ══ 14. COLLECTOR'S ALBUM ════════════════════════════════════════════════
  evo({
    id: 'collectors-album:sticker-book',
    weaponId: 'collectors-album',
    slotIndex: 0,
    name: 'Complete Collection Wipe',
    icon: 'delapouite/notebook',
    condition: { kind: 'trick_payout', trick: 'album', target: 4 },
    conditionText: 'Stamp 4 Album pages',
    conditionShort: '4 Album pages',
    durationSec: 20,
    oneShot: true,
    enables: ['board_wipe', 'prism'],
    payoffs: ['prism'],
    tagline: 'Finish all 6 Album pages to trigger a full Board Wipe and start a fresh Album, then this evolution ends.',
    shortVerb: '1-shot: finish 6 Album pages → Board Wipe & reset',
    rules: [on(T.albumComplete, [E.wipe(), { do: 'resetAlbum' }, E.endEvo], undefined, 'Collection Wipe!')],
  }),
  evo({
    id: 'collectors-album:foil-edition',
    weaponId: 'collectors-album',
    slotIndex: 1,
    name: 'Foil Sleeves',
    icon: 'quoting/card-pickup',
    condition: { kind: 'shape_set', shape: 'all_diff', target: 3 },
    conditionText: 'Match 3 all-different-shape Sets',
    conditionShort: '3 diff-shape',
    durationSec: 20,
    enables: ['holo', 'shape_circle', 'echoes'],
    payoffs: ['prism', 'holo'],
    tagline: 'Every new Album page stamped turns 2 board cards Holo and 1 refill Circle; finishing the Album triggers an Echo Set.',
    shortVerb: 'Album pages: Holo 2 & 1 Circle; finish → Echo',
    rules: [
      on(T.trick('album'), [E.convert('holo', 2), E.bias({ forceShape: 'oval', count: 1 }, 'matched_slots')], undefined, 'Foil Sleeve!'),
      on(T.albumComplete, [E.echo], undefined, 'Album Echo!'),
    ],
  }),
  evo({
    id: 'collectors-album:mint-completion',
    weaponId: 'collectors-album',
    slotIndex: 2,
    name: 'Banish the Commons',
    icon: 'delapouite/stamper',
    condition: { kind: 'trick_payout', trick: 'album', target: 3 },
    conditionText: 'Stamp 3 Album pages',
    conditionShort: '3 Album pages',
    durationSec: 22,
    enables: ['prism'],
    payoffs: ['color_orange', 'color_blue', 'color_pink'],
    anti: ['color_orange', 'color_blue', 'color_pink'],
    tagline: 'Stamped Colors are banished from refills (up to 2 at once) until the Album finishes, dealing +15 damage per banished Color.',
    shortVerb: 'Banish stamped Colors (max 2); +15/banished Color',
    modifiers: {
      banishStampedAlbumColors: { maxBanished: 2, damagePerBanished: 15 },
      setDamagePerScale: [{ scale: 'banishedColors', amount: 15, cap: 30 }],
    },
  }),

  // ══ 15. SNOWBALL ═════════════════════════════════════════════════════════
  evo({
    id: 'snowball:avalanche-roll',
    weaponId: 'snowball',
    slotIndex: 0,
    name: 'Circle Roll',
    icon: 'lorc/snowing',
    condition: { kind: 'snowball_reach', target: 6 },
    conditionText: 'Reach 6 Snowball stacks',
    conditionShort: '6 Snowball',
    durationSec: 20,
    enables: ['shape_circle', 'streaks'],
    payoffs: ['streaks', 'shape_circle', 'shape_triangle'],
    anti: ['shape_triangle'],
    tagline: 'Banish Triangles from refills; all-Circle Sets deal +15 damage, add +2 Snowball stacks, and refill Circles.',
    shortVerb: 'Banish Triangles; Circle Sets +15, +2 Snowball & Circles',
    modifiers: { refillBias: { banishShapes: ['diamond'] } },
    rules: [
      on(
        T.set,
        [E.damage(15), { do: 'addSnowball', amount: 2 }, E.bias({ forceShape: 'oval' }, 'matched_slots')],
        [C.trait({ shape: 'oval' })],
        'Circle Roll!',
      ),
    ],
  }),
  evo({
    id: 'snowball:frostbite-glide',
    weaponId: 'snowball',
    slotIndex: 1,
    name: 'Permafrost Glue',
    icon: 'lorc/snowflake-1',
    condition: { kind: 'color_set', color: 'green', target: 3 },
    conditionText: 'Match 3 Blue Sets',
    conditionShort: '3 Blue Sets',
    durationSec: 20,
    enables: ['sticky', 'holo', 'color_blue'],
    payoffs: ['color_blue', 'streaks', 'sticky'],
    tagline: 'All-Blue Sets freeze 1 card Sticky (Holo when cracked); while any Sticky card is on board, mistakes never halve Snowball.',
    shortVerb: 'Blue Sets freeze 1 Sticky Holo; Sticky guards Snowball',
    modifiers: { stickyProtectsSnowball: true },
    rules: [
      on(
        T.set,
        [{ do: 'makeSticky', target: 'random', count: 1, extraHealth: 1, holoOnCrack: true }],
        [C.trait({ color: 'green' })],
        'Permafrost!',
      ),
    ],
  }),
  evo({
    id: 'snowball:glacier-juggernaut',
    weaponId: 'snowball',
    slotIndex: 2,
    name: 'Avalanche Crash',
    icon: 'lorc/pine-tree',
    condition: { kind: 'snowball_reach', target: 6 },
    conditionText: 'Reach 6 Snowball stacks',
    conditionShort: '6 Snowball',
    durationSec: 20,
    oneShot: true,
    enables: ['board_wipe'],
    payoffs: ['streaks'],
    anti: ['streaks'],
    tagline: 'At 8+ Snowball stacks, your next Set resets Snowball to 0 for +6 damage per stack and Wipes the Board, then ends.',
    shortVerb: '1-shot: 8+ Snowball → reset (+6/stack) & Board Wipe',
    rules: [
      on(
        T.set,
        [{ do: 'resetSnowball', damagePerStack: 6, triggerWipe: true }, E.endEvo],
        [C.snowballAtLeast(8)],
        'Avalanche!',
      ),
    ],
  }),

  // ══ 16. GLASS SWORD ══════════════════════════════════════════════════════
  evo({
    id: 'glass-sword:tempered-edge',
    weaponId: 'glass-sword',
    slotIndex: 0,
    name: 'Kintsugi Blade',
    icon: 'lorc/anvil-impact',
    condition: { kind: 'parry_feat', mode: 'parry_or_rainbow', target: 3 },
    conditionText: 'Land 3 Parries or Rainbows',
    conditionShort: '3 Parry/Rainbow',
    durationSec: 22,
    enables: ['holo', 'parries'],
    payoffs: ['parries', 'prism'],
    tagline: 'Every time Glass Sword reforges from shattered, it permanently gains +5 damage (max +30) and turns 2 cards Holo.',
    shortVerb: 'Reforging Glass adds +5 perm (max +30) & Holo 2',
    rules: [
      on(T.glassReforged, [E.scale('glassDamage', { amount: 5, cap: 30 }), E.convert('holo', 2)], undefined, 'Kintsugi +5!'),
    ],
  }),
  evo({
    id: 'glass-sword:knife-edge-parry',
    weaponId: 'glass-sword',
    slotIndex: 1,
    name: 'Razor Sacrifice',
    icon: 'lorc/bowie-knife',
    condition: { kind: 'parry_feat', mode: 'any', target: 3 },
    conditionText: 'Land 3 Parries',
    conditionShort: 'Land 3 Parries',
    durationSec: 20,
    enables: ['parries'],
    payoffs: ['parries', 'max_hearts'],
    anti: ['max_hearts'],
    tagline: 'Sacrifice 1 Max Heart (requires >=2) on start to make Glass Sword unbreakable and upgrade every Parry to a Perfect Parry.',
    shortVerb: '-1 Max Heart → Unbreakable Glass & Perfect Parries',
    openingEffects: [{ do: 'cutMaxHearts', amount: 1, minRemaining: 1 }],
    modifiers: { unbreakableGlass: true, upgradeParryToPerfect: true },
  }),
  evo({
    id: 'glass-sword:diamond-cleave',
    weaponId: 'glass-sword',
    slotIndex: 2,
    name: 'Intentional Shatter',
    icon: 'lorc/diamond-hard',
    condition: { kind: 'clean_streak', target: 4 },
    conditionText: 'Hit 4 clean Sets',
    conditionShort: '4 clean Sets',
    durationSec: 20,
    oneShot: true,
    enables: ['destruction'],
    payoffs: ['streaks'],
    anti: ['streaks'],
    tagline: 'Intentionally shatter Glass Sword on your next Set to deal 2.5× damage and blast a 3×3 block, then this evolution ends.',
    shortVerb: '1-shot: shatter Glass for 2.5× & 3×3 blast',
    rules: [
      on(T.set, [{ do: 'shatterGlass', nextSetMult: 2.5, blastArea: A.block(3, 3) }, E.endEvo], undefined, 'Shatter 2.5×!'),
    ],
  }),

  // ══ 17. DEVIL'S BARGAIN ══════════════════════════════════════════════════
  evo({
    id: 'devils-bargain:blood-tithe',
    weaponId: 'devils-bargain',
    slotIndex: 0,
    name: 'Skipped-Parry Grudge',
    icon: 'zeromancer/heart-minus',
    condition: { kind: 'resource_action', action: 'heart_lost_or_spent', target: 3 },
    conditionText: 'Lose or spend 3 hearts',
    conditionShort: 'Lose/spend 3♥',
    durationSec: 20,
    enables: ['destruction'],
    payoffs: ['parries', 'vitality'],
    anti: ['parries', 'vitality'],
    tagline: 'Intentionally skipping a Parry deals +30 grudge damage, blasts a 2×2 area, and permanently adds +4 Bargain damage.',
    shortVerb: 'Skip Parry: +30 dmg, 2×2 blast & +4 perm Bargain',
    rules: [
      on(
        T.parrySkipped,
        [E.damage(30), E.explode(A.block(2, 2)), E.scale('bargainDamage', { amount: 4 })],
        undefined,
        'Grudge +30!',
      ),
    ],
  }),
  evo({
    id: 'devils-bargain:brimstone-contract',
    weaponId: 'devils-bargain',
    slotIndex: 1,
    name: 'Brimstone Pact',
    icon: 'skoll/pentacle',
    condition: { kind: 'color_set', color: 'red', target: 3 },
    conditionText: 'Match 3 Orange Sets',
    conditionShort: '3 Orange Sets',
    durationSec: 20,
    enables: ['burn', 'color_orange'],
    payoffs: ['vitality', 'color_orange', 'color_blue'],
    anti: ['color_blue'],
    tagline: 'Banish Blue from refills; at 1 heart or on an all-Orange Set, ignite 3 cards and refill cleared slots Orange.',
    shortVerb: 'Banish Blue; 1♥ or Orange Set ignites 3 & refills Orange',
    modifiers: { refillBias: { banishColors: ['green'] } },
    rules: [
      on(T.set, [E.ignite(3), E.bias({ forceColor: 'red' }, 'matched_slots')], [C.heartsAtMost(1)], 'Brimstone!'),
      on(
        T.set,
        [E.ignite(3), E.bias({ forceColor: 'red' }, 'matched_slots')],
        [C.trait({ color: 'red' }), C.heartsAtLeast(2)],
        'Brimstone!',
      ),
    ],
  }),
  evo({
    id: 'devils-bargain:faustian-zenith',
    weaponId: 'devils-bargain',
    slotIndex: 2,
    name: 'Hollow Vessel',
    icon: 'delapouite/devil-mask',
    condition: { kind: 'resource_action', action: 'heart_lost_or_spent', target: 3 },
    conditionText: 'Lose or spend 3 hearts',
    conditionShort: 'Lose/spend 3♥',
    durationSec: 20,
    enables: ['max_hearts', 'destruction'],
    payoffs: ['vitality', 'max_hearts'],
    anti: ['vitality'],
    tagline: 'Block all healing while active; each blocked heal blasts a 2×2 area and adds +1 empty Max Heart (max +2 per fight).',
    shortVerb: 'Block heals → 2×2 blast & +1 Max Heart (max +2)',
    modifiers: { blockHealing: true },
    rules: [
      on(T.healBlocked, [E.explode(A.block(2, 2)), E.emptyHeart(1, { maxPerFight: 2 })], undefined, 'Hollow Blast!'),
    ],
  }),

  // ══ 18. TIGHTROPE ════════════════════════════════════════════════════════
  evo({
    id: 'tightrope:high-wire-act',
    weaponId: 'tightrope',
    slotIndex: 0,
    name: 'Tighter Rope',
    icon: 'darkzaitzev/acrobatic',
    condition: { kind: 'trick_payout', trick: 'tightrope', target: 3 },
    conditionText: 'Land 3 Tightrope Sets',
    conditionShort: '3 Tightrope Sets',
    durationSec: 20,
    enables: ['streaks'],
    payoffs: ['streaks', 'field_size'],
    anti: ['field_size'],
    tagline: 'Each Tightrope Set shrinks the field by 1 (down to 6) and deals +3 bonus damage per slot missing below 12.',
    shortVerb: 'Tightrope Sets shrink -1 & +3/missing slot below 12',
    rules: [on(T.trick('tightrope'), [E.shrink(1), E.damage(3, 'slotsBelow12')], undefined, 'Tighter Rope!')],
  }),
  evo({
    id: 'tightrope:compass-walk',
    weaponId: 'tightrope',
    slotIndex: 1,
    name: 'Row Tightrope',
    icon: 'delapouite/direction-signs',
    condition: { kind: 'board_geometry', geometry: 'same_row', target: 3 },
    conditionText: 'Match 3 Sets in a single row',
    conditionShort: '3 same-row Sets',
    durationSec: 20,
    enables: ['links', 'field_size', 'board_power'],
    payoffs: ['board_power', 'field_size'],
    tagline: 'Tightrope Sets inside one row Link 2 matched slots, grow the field by +1, and add +1 permanent damage to that row.',
    shortVerb: 'Same-row Tightrope: Link 2, grow +1 & +1 perm row',
    rules: [
      on(
        T.trick('tightrope'),
        [{ do: 'linkMatchedSlots', count: 1 }, E.grow(1), E.empowerSlots(1, 'matched_row')],
        [{ kind: 'setInSingleRow' }],
        'Row Walk!',
      ),
    ],
  }),
  evo({
    id: 'tightrope:acrobat-encore',
    weaponId: 'tightrope',
    slotIndex: 2,
    name: 'Leap of Faith',
    icon: 'delapouite/tightrope',
    condition: { kind: 'trick_payout', trick: 'tightrope', target: 4 },
    conditionText: 'Land 4 Tightrope Sets',
    conditionShort: '4 Tightrope Sets',
    durationSec: 20,
    oneShot: true,
    enables: ['destruction'],
    payoffs: ['streaks'],
    anti: ['streaks'],
    tagline: 'After 4+ consecutive Tightrope Sets, intentionally step off-rope for +15 damage/step (max +120) and a 3×3 blast, then ends.',
    shortVerb: '1-shot: step off 4+ streak → +15/step & 3×3 blast',
    rules: [
      on(
        T.offRopeSet,
        [E.damage(15, 'tightropeStreak', 120), E.explode(A.block(3, 3)), E.endEvo],
        [{ kind: 'tightropeStreakAtLeast', n: 4 }],
        'Leap of Faith!',
      ),
    ],
  }),

  // ══ 19. UNDERSTUDY ═══════════════════════════════════════════════════════
  evo({
    id: 'understudy:dress-rehearsal',
    weaponId: 'understudy',
    slotIndex: 0,
    name: 'Tight Stage',
    icon: 'delapouite/theater',
    condition: { kind: 'understudy_mirror', mode: 'left_weapon_proc', target: 4 },
    conditionText: 'Trigger left weapon 4 times',
    conditionShort: '4 left procs',
    durationSec: 20,
    enables: ['echoes'],
    payoffs: ['echoes', 'field_size'],
    anti: ['field_size'],
    tagline: 'Shrink the field by 3 (down to 6); while on a compact board (<12), Understudy copies both your left and right weapons.',
    shortVerb: 'Shrink -3; on <12 cards copy BOTH left & right',
    openingEffects: [E.shrink(3)],
    modifiers: { understudyCopyBothWhenCompact: true },
  }),
  evo({
    id: 'understudy:body-double',
    weaponId: 'understudy',
    slotIndex: 1,
    name: 'Shaded Double',
    icon: 'lorc/backup',
    condition: { kind: 'understudy_mirror', mode: 'left_weapon_proc', target: 3 },
    conditionText: 'Trigger left weapon 3 times',
    conditionShort: '3 left procs',
    durationSec: 20,
    enables: ['shading', 'echoes', 'board_power'],
    payoffs: ['shading', 'echoes'],
    tagline: 'Switch Shading ON for 12s; during Shading, your left weapon fires twice on manual Sets and current board cards gain +6 on start.',
    shortVerb: 'Shading 12s & +6 cards; left weapon fires 2×',
    openingEffects: [E.shading(12000), E.empowerCards(6)],
    modifiers: { understudyDoubleLeftInShading: true },
  }),
  evo({
    id: 'understudy:doppelganger-cast',
    weaponId: 'understudy',
    slotIndex: 2,
    name: 'Holo Encore',
    icon: 'lorc/double-face-mask',
    condition: { kind: 'understudy_mirror', mode: 'left_weapon_proc', target: 3 },
    conditionText: 'Trigger left weapon 3 times',
    conditionShort: '3 left procs',
    durationSec: 20,
    enables: ['echoes', 'board_power'],
    payoffs: ['holo', 'echoes'],
    anti: ['holo'],
    tagline: "On manual Set, drain 1 Holo card to re-fire your left weapon twice and add +1 permanent damage to that Holo's board slot.",
    shortVerb: 'Manual Set: drain 1 Holo → left weapon 2× & +1 slot',
    rules: [
      on(
        T.manualSet,
        [{ do: 'drainHolo', count: 1, slotBonusEach: 1, refireLeftCount: 2 }],
        [C.holoOnBoardAtLeast(1)],
        'Holo Encore!',
      ),
    ],
  }),

  // ══ 20. CURSED IDOL ══════════════════════════════════════════════════════
  evo({
    id: 'cursed-idol:evil-eye',
    weaponId: 'cursed-idol',
    slotIndex: 0,
    name: 'Hex Vitality',
    icon: 'skoll/evil-eyes',
    condition: { kind: 'trick_payout', trick: 'curse', target: 3 },
    conditionText: 'Match 3 unlocked Cursed cards',
    conditionShort: '3 Curse cards',
    durationSec: 20,
    enables: ['vitality', 'max_hearts', 'holo'],
    payoffs: ['hazards'],
    tagline: 'Every 3rd unlocked Curse matched heals +1 heart, turns 1 refill Holo, and adds +1 Max Heart (once per fight).',
    shortVerb: 'Every 3rd Curse: heal +1, Holo 1 & +1 Max Heart',
    rules: [
      on(
        T.trick('curse'),
        [E.heal(1), E.bias({ makeHolo: true, count: 1 }, 'matched_slots'), E.emptyHeart(1, { maxPerFight: 1 })],
        undefined,
        { callout: 'Hex Vitality!', everyNth: 3 },
      ),
    ],
  }),
  evo({
    id: 'cursed-idol:ancient-relic',
    weaponId: 'cursed-idol',
    slotIndex: 1,
    name: 'Pink Hex',
    icon: 'lorc/tribal-mask',
    condition: { kind: 'color_set', color: 'purple', target: 3 },
    conditionText: 'Match 3 Pink Sets',
    conditionShort: '3 Pink Sets',
    durationSec: 20,
    enables: ['color_pink'],
    payoffs: ['color_pink', 'hazards'],
    anti: ['hazards'],
    tagline: 'Cursed cards flip Pink on unlock; all-Pink Sets unlock every locked Curse immediately for +12 damage each.',
    shortVerb: 'Curses flip Pink; Pink Sets unlock all Curses (+12 ea)',
    rules: [
      on(T.set, [{ do: 'unlockAllCurses', damageEach: 12 }], [C.trait({ color: 'purple' })], 'Pink Hex!'),
      on(T.trick('curse'), [E.bias({ forceColor: 'purple', count: 1 }, 'matched_slots')]),
    ],
  }),
  evo({
    id: 'cursed-idol:hex-monolith',
    weaponId: 'cursed-idol',
    slotIndex: 2,
    name: 'Blood Curse',
    icon: 'lorc/cursed-star',
    condition: { kind: 'trick_payout', trick: 'curse', target: 3 },
    conditionText: 'Match 3 unlocked Cursed cards',
    conditionShort: '3 Curse cards',
    durationSec: 20,
    enables: ['graces'],
    payoffs: ['hazards', 'vitality'],
    anti: ['vitality', 'hazards'],
    tagline: 'Match still-locked Cursed cards by spending 1 heart (requires >=2) to smash the lock for 2.5× damage and +1 Grace (once per evo).',
    shortVerb: 'Spend 1♥ to match locked Curses: 2.5× & +1 Grace',
    modifiers: { matchLockedCursesWithHeart: { damageMult: 2.5, graceOnce: true } },
  }),

  // ══ 21. CHAIN GANG ═══════════════════════════════════════════════════════
  evo({
    id: 'chain-gang:shackle-line',
    weaponId: 'chain-gang',
    slotIndex: 0,
    name: 'Sticky Sentence',
    icon: 'lorc/manacles',
    condition: { kind: 'special_cards_matched', cardTag: 'chained', target: 3 },
    conditionText: 'Match 3 Chained cards',
    conditionShort: '3 Chained cards',
    durationSec: 20,
    enables: ['sticky', 'marks', 'board_power'],
    payoffs: ['sticky', 'links'],
    anti: ['links'],
    tagline: 'Intentionally matching only 1 Chained card turns its Sticky partner into a +15 bounty Piñata and adds +1 permanent slot damage.',
    shortVerb: 'Match 1 Chained → partner +15 Piñata & +1 perm slot',
    rules: [
      on(
        T.singleChained,
        [{ do: 'makeSticky', target: 'chained_partner', extraHealth: 1, bounty: 15, asPinata: true }, E.empowerSlots(1, 'matched_one')],
        undefined,
        'Shackled!',
      ),
    ],
  }),
  evo({
    id: 'chain-gang:ball-and-chain',
    weaponId: 'chain-gang',
    slotIndex: 1,
    name: 'Heavy Iron Anchor',
    icon: 'delapouite/flail',
    condition: { kind: 'trick_payout', trick: 'chain', target: 3 },
    conditionText: 'Match 3 Chained pairs',
    conditionShort: '3 Chained pairs',
    durationSec: 20,
    enables: ['board_power', 'links'],
    payoffs: ['board_wipe', 'links'],
    anti: ['board_wipe'],
    tagline: 'Cancel the next Board Wipe to instead keep Chained & Linked cards intact and add +2 permanent damage to Linked slots.',
    shortVerb: 'Cancel Wipe → keep Links & +2 perm Linked slots',
    modifiers: { interceptBoardWipe: { mode: 'anchor_links' } },
    openingEffects: [{ do: 'cancelNextWipe', keepLinked: true, onCancelEffects: [E.empowerSlots(2, 'linked')] }],
  }),
  evo({
    id: 'chain-gang:iron-brotherhood',
    weaponId: 'chain-gang',
    slotIndex: 2,
    name: 'Twin Count Gang',
    icon: 'lorc/crossed-chains',
    condition: { kind: 'number_set', mode: 'same', target: 3 },
    conditionText: 'Match 3 Same-Number Sets',
    conditionShort: '3 Same-# Sets',
    durationSec: 20,
    enables: ['number_same', 'links'],
    payoffs: ['number_same', 'number_diff'],
    anti: ['number_diff'],
    tagline: 'Forbid 1-2-3 refills on Chained slots; Chained pairs always share the exact same Number and pay +15 on Same-Number Sets.',
    shortVerb: 'Chained share exact #; Same-# Sets +15 (no 1-2-3)',
    modifiers: { chainSameNumberLock: { sameNumberBonus: 15 }, refillBias: { forbid123: true } },
  }),

  // ══ 22. THORN BUSH ═══════════════════════════════════════════════════════
  evo({
    id: 'thorn-bush:rose-garden',
    weaponId: 'thorn-bush',
    slotIndex: 0,
    name: 'Last-Second Prune',
    icon: 'lorc/rose',
    condition: { kind: 'hazard_feat', hazardKind: 'thorn', target: 3 },
    conditionText: 'Defuse 3 Thorn cards',
    conditionShort: '3 Thorn cards',
    durationSec: 20,
    enables: ['vitality', 'color_pink', 'holo'],
    payoffs: ['hazards'],
    anti: ['hazards'],
    tagline: 'Defusing a Thorn in its final 3s deals 2.5× damage, heals +1 heart, and turns its replacement Pink and Holo.',
    shortVerb: 'Final-3s Thorn: 2.5×, heal +1 & refill Pink Holo',
    modifiers: { conditionalMultiplier: [{ when: [C.cardInSet('thorn_final_3s')], multiplier: 2.5 }] },
    rules: [
      on(
        T.trick('thorn'),
        [E.heal(1), E.bias({ forceColor: 'purple', makeHolo: true, count: 1 }, 'matched_slots')],
        [C.cardInSet('thorn_final_3s')],
        'Pruned 2.5×!',
      ),
    ],
  }),
  evo({
    id: 'thorn-bush:bramble-patch',
    weaponId: 'thorn-bush',
    slotIndex: 1,
    name: 'Triangle Briars',
    icon: 'lorc/thorny-tentacle',
    condition: { kind: 'shape_set', shape: 'diamond', target: 3 },
    conditionText: 'Match 3 Triangle Sets',
    conditionShort: '3 Triangle Sets',
    durationSec: 20,
    enables: ['hazards', 'shape_triangle'],
    payoffs: ['shape_triangle', 'color_pink'],
    anti: ['color_pink'],
    tagline: 'Banish Pink from refills; all-Triangle Sets sprout 2 Thorns (+15 defuse damage each) and refill 2 Triangles.',
    shortVerb: 'Banish Pink; Triangle Sets sprout 2 Thorns (+15 ea)',
    modifiers: { refillBias: { banishColors: ['purple'] } },
    rules: [
      on(
        T.set,
        [{ do: 'sproutThorns', count: 2, bonusDamage: 15 }, E.bias({ forceShape: 'diamond', count: 2 }, 'matched_slots')],
        [C.trait({ shape: 'diamond' })],
        'Briars!',
      ),
    ],
  }),
  evo({
    id: 'thorn-bush:crown-of-thorns',
    weaponId: 'thorn-bush',
    slotIndex: 2,
    name: "Martyr's Crown",
    icon: 'lorc/crown-of-thorns',
    condition: { kind: 'hazard_feat', hazardKind: 'thorn', target: 3 },
    conditionText: 'Defuse 3 Thorn cards',
    conditionShort: '3 Thorn cards',
    durationSec: 20,
    enables: ['destruction'],
    payoffs: ['parries', 'vitality', 'hazards'],
    anti: ['parries', 'vitality'],
    tagline: 'Taking a Thorn prick or skipping a Parry blasts a full row and permanently adds +6 damage to Thorn Bush.',
    shortVerb: 'Thorn hit or skipped Parry: row blast & +6 perm Thorn',
    rules: [
      on(T.hurt, [E.explode(A.row), E.scale('thornDamage', { amount: 6 })], undefined, 'Martyr Blast!'),
      on(T.parrySkipped, [E.explode(A.row), E.scale('thornDamage', { amount: 6 })], undefined, 'Martyr Blast!'),
    ],
  }),

  // ══ 23. RUST ═════════════════════════════════════════════════════════════
  evo({
    id: 'rust:patina-polish',
    weaponId: 'rust',
    slotIndex: 0,
    name: 'Blast-Proof Gold',
    icon: 'delapouite/amphora',
    condition: { kind: 'trick_payout', trick: 'rust', target: 3 },
    conditionText: 'Match 3 Golden Rusted cards',
    conditionShort: '3 Golden Rust',
    durationSec: 20,
    enables: ['coins'],
    payoffs: ['destruction', 'hazards'],
    anti: ['destruction'],
    tagline: 'Explosions cannot destroy rusting cards; instead each blast ages hit cards +2 Rust steps immediately toward Gold.',
    shortVerb: 'Blasts shield Rust cards & age them +2 toward Gold',
    modifiers: { blastShieldSpec: { protect: 'rusting', ageRustSteps: 2 } },
  }),
  evo({
    id: 'rust:old-powder',
    weaponId: 'rust',
    slotIndex: 1,
    name: 'Coin Detonator',
    icon: 'lorc/powder',
    condition: { kind: 'synergy_delta', attr: 'coins', target: 25 },
    conditionText: 'Earn 25 battle coins',
    conditionShort: 'Earn 25¢',
    durationSec: 20,
    enables: ['destruction'],
    payoffs: ['coins', 'hazards'],
    anti: ['coins'],
    tagline: 'Spend 5 battle coins (if held) on every Set to make all Golden Rusted cards blast adjacent cards without clearing themselves.',
    shortVerb: 'Spend 5¢/Set: Golden cards blast neighbors intact',
    rules: [
      on(
        T.set,
        [{ do: 'spendCoins', amount: 5, requireHeld: true, thenEffects: [{ do: 'goldenBlastAdjacent' }] }],
        [C.holdingAtLeast('coins', 5)],
        'Gold Blast!',
      ),
    ],
  }),
  evo({
    id: 'rust:alchemical-gold',
    weaponId: 'rust',
    slotIndex: 2,
    name: 'Gilded Liquidation',
    icon: 'delapouite/gold-stack',
    condition: { kind: 'trick_payout', trick: 'rust', target: 3 },
    conditionText: 'Match 3 Golden Rusted cards',
    conditionShort: '3 Golden Rust',
    durationSec: 20,
    oneShot: true,
    enables: ['board_wipe'],
    payoffs: ['coins'],
    anti: ['coins'],
    tagline: 'When holding 45+ coins, spend 45 on your next Set to shatter all Rusted cards and Wipe (no coin refund), then ends.',
    shortVerb: '1-shot: spend 45¢ → shatter Rusted & Board Wipe',
    rules: [
      on(
        T.set,
        [
          {
            do: 'spendCoins',
            amount: 45,
            requireHeld: true,
            thenEffects: [{ do: 'shatterRusted', triggerWipe: true, noCoinRefund: true }, E.endEvo],
          },
        ],
        [C.holdingAtLeast('coins', 45)],
        'Liquidated!',
      ),
    ],
  }),

  // ══ 24. TAR PIT ══════════════════════════════════════════════════════════
  evo({
    id: 'tar-pit:quicksand-snare',
    weaponId: 'tar-pit',
    slotIndex: 0,
    name: 'Full Mire Wade',
    icon: 'lorc/quicksand',
    condition: { kind: 'trick_payout', trick: 'tar', target: 3 },
    conditionText: 'Match 3 Tar Pit cards',
    conditionShort: '3 Tar Pit Sets',
    durationSec: 20,
    enables: ['board_power', 'sticky'],
    payoffs: ['sticky'],
    tagline: 'Matching a Set all inside the Sticky Tar row deals 2× damage and permanently adds +1 damage to every Tar row slot.',
    shortVerb: 'Full Tar-row Set: 2× & +1 perm Tar row slots',
    modifiers: { conditionalMultiplier: [{ when: [{ kind: 'setInTarRow' }], multiplier: 2 }] },
    rules: [on(T.set, [E.empowerSlots(1, 'tar_row')], [{ kind: 'setInTarRow' }], 'Mire 2×!')],
  }),
  evo({
    id: 'tar-pit:mangrove-mire',
    weaponId: 'tar-pit',
    slotIndex: 1,
    name: 'Oil Slick Ignition',
    icon: 'delapouite/swamp',
    condition: { kind: 'color_set', color: 'red', target: 3 },
    conditionText: 'Match 3 Orange Sets',
    conditionShort: '3 Orange Sets',
    durationSec: 20,
    enables: ['burn', 'color_orange'],
    payoffs: ['sticky', 'color_orange'],
    anti: ['sticky'],
    tagline: 'Matching an Orange card in the Tar row strips Sticky off the entire row and ignites every card in that row.',
    shortVerb: 'Orange in Tar row strips Sticky & ignites full row',
    rules: [
      on(T.set, [{ do: 'stripSticky', target: 'tar_row', igniteRow: true }], [C.cardInSet('tar_orange')], 'Oil Slick!'),
    ],
  }),
  evo({
    id: 'tar-pit:fossil-amber',
    weaponId: 'tar-pit',
    slotIndex: 2,
    name: 'Amber Expansion',
    icon: 'delapouite/sticky-boot',
    condition: { kind: 'resource_action', action: 'sticky_broken', target: 3 },
    conditionText: 'Crack 3 Sticky cards',
    conditionShort: 'Crack 3 Sticky',
    durationSec: 20,
    enables: ['field_size', 'number_diff', 'coins'],
    payoffs: ['sticky'],
    tagline: 'Cracking a Sticky card grows the field by +2, deals balanced 1-2-3 refills, and drops +4 battle coins.',
    shortVerb: 'Crack Sticky: grow +2, 1-2-3 refills & +4¢',
    rules: [
      on(T.stickyBroken, [E.grow(2), E.bias({ balanced123: true }, 'next_refill'), E.coins(4)], undefined, 'Amber +2!'),
    ],
  }),

  // ══ 25. DECOY ════════════════════════════════════════════════════════════
  evo({
    id: 'decoy:private-eye',
    weaponId: 'decoy',
    slotIndex: 0,
    name: 'Marked Surveillance',
    icon: 'lorc/fedora',
    condition: { kind: 'trick_payout', trick: 'decoy', target: 3 },
    conditionText: 'Match 3 Decoy pairs',
    conditionShort: '3 Decoy pairs',
    durationSec: 20,
    enables: ['marks', 'holo'],
    payoffs: ['hints', 'hazards'],
    anti: ['hints'],
    tagline: 'Spending a Hint reveals every Decoy pair as Marked Holo cards and permanently adds +5 damage to Decoy.',
    shortVerb: 'Hints reveal Decoys Marked+Holo & +5 perm Decoy',
    rules: [
      on(
        T.hintUsed,
        [{ do: 'transformBoardCards', target: 'decoy_pairs', makeMarked: true, makeHolo: true }, E.scale('decoyDamage', { amount: 5 })],
        undefined,
        'Unmasked!',
      ),
    ],
  }),
  evo({
    id: 'decoy:red-herring',
    weaponId: 'decoy',
    slotIndex: 1,
    name: 'Decoy Trap',
    icon: 'delapouite/plastic-duck',
    condition: { kind: 'trick_payout', trick: 'decoy', target: 3 },
    conditionText: 'Match 3 Decoy pairs',
    conditionShort: '3 Decoy pairs',
    durationSec: 20,
    enables: ['destruction'],
    payoffs: ['parries', 'marks', 'hazards'],
    anti: ['parries', 'marks'],
    tagline: "Skipping a Parry sacrifices a live Decoy to absorb the hit (0 hearts lost) and blasts that Decoy's row for +25 damage.",
    shortVerb: 'Skip Parry: sacrifice Decoy to block & blast row +25',
    rules: [
      on(
        T.parrySkipped,
        [{ do: 'dodgeFoeStrike', sacrificeDecoy: true, blastDecoyRowDamage: 25 }],
        undefined,
        'Decoy Trap!',
      ),
    ],
  }),
  evo({
    id: 'decoy:master-counterfeit',
    weaponId: 'decoy',
    slotIndex: 2,
    name: 'Shading Mirage',
    icon: 'lorc/domino-mask',
    condition: { kind: 'exact_diff_traits', diffCount: 1, target: 3 },
    conditionText: 'Match 3 1-diff Sets',
    conditionShort: '3× 1-diff Sets',
    durationSec: 20,
    enables: ['shading', 'echoes', 'holo'],
    payoffs: ['shading', 'hazards'],
    tagline: 'Switch Shading ON for 12s; catching a Decoy pair during Shading triggers an Echo Set and turns 2 cards Holo.',
    shortVerb: 'Shading 12s; Decoy pairs Echo & turn 2 cards Holo',
    openingEffects: [E.shading(12000)],
    rules: [on(T.trick('decoy'), [E.echo, E.convert('holo', 2)], [C.shadingActive], 'Mirage Echo!')],
  }),

  // ══ 26. LONG FUSE ════════════════════════════════════════════════════════
  evo({
    id: 'long-fuse:countdown-rush',
    weaponId: 'long-fuse',
    slotIndex: 0,
    name: 'Final Two Seconds',
    icon: 'delapouite/alarm-clock',
    condition: { kind: 'trick_payout', trick: 'fuse', target: 3 },
    conditionText: 'Match 3 hot Fuse cards',
    conditionShort: '3 hot Fuses',
    durationSec: 20,
    enables: ['burn', 'hazards'],
    payoffs: ['hazards', 'burn'],
    tagline: 'Matching a Fuse in its final 2s deals 2× damage, ignites 3 cards, and permanently adds +5 Long Fuse damage.',
    shortVerb: 'Final-2s Fuse: 2×, ignite 3 & +5 perm Fuse dmg',
    modifiers: { conditionalMultiplier: [{ when: [C.cardInSet('hot_fuse_final_2s')], multiplier: 2 }] },
    rules: [
      on(
        T.trick('fuse'),
        [E.ignite(3), E.scale('fuseDamage', { amount: 5 })],
        [C.cardInSet('hot_fuse_final_2s')],
        'Final 2s!',
      ),
    ],
  }),
  evo({
    id: 'long-fuse:playing-with-fire',
    weaponId: 'long-fuse',
    slotIndex: 1,
    name: 'Blue Douse',
    icon: 'delapouite/matchbox',
    condition: { kind: 'color_set', color: 'green', target: 3 },
    conditionText: 'Match 3 Blue Sets',
    conditionShort: '3 Blue Sets',
    durationSec: 20,
    enables: ['vitality', 'hints'],
    payoffs: ['color_blue', 'burn', 'hazards'],
    anti: ['burn', 'hazards'],
    tagline: 'All-Blue Sets defuse all live Fuses safely (canceling fire) to heal +1 heart and grant +1 Hint if 1+ Fuse was defused.',
    shortVerb: 'Blue Sets defuse Fuses safely → +1♥ & +1 Hint',
    rules: [
      on(T.set, [{ do: 'defuseFuses', healIfAny: 1, hintIfAny: 1 }], [C.trait({ color: 'green' })], 'Doused!'),
    ],
  }),
  evo({
    id: 'long-fuse:demolition-clock',
    weaponId: 'long-fuse',
    slotIndex: 2,
    name: 'Grand Finale Fuse',
    icon: 'delapouite/time-dynamite',
    condition: { kind: 'trick_payout', trick: 'fuse', target: 4 },
    conditionText: 'Match 4 hot Fuse cards',
    conditionShort: '4 hot Fuses',
    durationSec: 20,
    oneShot: true,
    enables: ['board_wipe', 'burn'],
    payoffs: ['hazards', 'burn'],
    tagline: 'Let 2+ Fuses turn hot (last 4s) at once, then match one to detonate every Fuse on board and Wipe the Board, then ends.',
    shortVerb: '1-shot: 2+ hot Fuses → detonate all & Board Wipe',
    rules: [
      on(
        T.trick('fuse'),
        [{ do: 'detonateFuses', triggerWipe: true }, E.endEvo],
        [{ kind: 'hotFusesOnBoardAtLeast', n: 2 }],
        'Grand Finale!',
      ),
    ],
  }),

  // ══ 27. ICE BLOCK (canonical IDs preserved 1-to-1 with bounties/saves) ═══
  evo({
    id: 'ice-block:glacier-clock',
    weaponId: 'ice-block',
    slotIndex: 0,
    name: 'Glacial Refill',
    icon: 'delapouite/iceberg',
    condition: { kind: 'color_set', color: 'green', target: 3 },
    conditionText: 'Match 3 Blue Sets',
    conditionShort: '3 Blue Sets',
    durationSec: 20,
    enables: ['color_blue', 'holo'],
    payoffs: ['color_blue', 'sticky'],
    tagline: 'Matching a thawed Ice Block refills all 3 slots Blue, freezes the foe clock 3s, and permanently adds +4 Ice Block damage.',
    shortVerb: 'Thawed Ice: refill Blue, freeze 3s & +4 perm Ice',
    rules: [
      on(
        T.trick('ice'),
        [E.bias({ forceColor: 'green' }, 'matched_slots'), E.freeze(3000), E.scale('iceDamage', { amount: 4 })],
        undefined,
        'Glacial +4!',
      ),
    ],
  }),
  evo({
    id: 'ice-block:cryo-prism',
    weaponId: 'ice-block',
    slotIndex: 1,
    name: 'Steam Shatter',
    icon: 'lorc/frozen-orb',
    condition: { kind: 'trick_payout', trick: 'ice', target: 3 },
    conditionText: 'Thaw 3 Ice Blocks',
    conditionShort: 'Thaw 3 Ice',
    durationSec: 20,
    enables: ['holo', 'destruction'],
    payoffs: ['burn', 'sticky'],
    anti: ['sticky', 'burn'],
    tagline: 'Whenever a fire cascade or blast hits an Ice Block, quench the fire to thaw it instantly into a 2×2 Holo blast.',
    shortVerb: 'Fire/blast on Ice quenches → instant thaw & 2×2 Holo',
    rules: [
      on(
        T.w('fire'),
        [{ do: 'quenchFires' }, { do: 'advanceTricks', ms: 60000 }, E.explode(A.block(2, 2)), E.convert('holo', 2)],
        [{ kind: 'frozenIceOnBoard' }],
        'Steam Shatter!',
      ),
      on(
        T.w('explosion'),
        [{ do: 'advanceTricks', ms: 60000 }, E.explode(A.block(2, 2)), E.convert('holo', 2)],
        [{ kind: 'frozenIceOnBoard' }],
        'Steam Shatter!',
      ),
    ],
  }),
  evo({
    id: 'ice-block:absolute-zero',
    weaponId: 'ice-block',
    slotIndex: 2,
    name: 'Frozen Echo Bank',
    icon: 'lorc/ice-cube',
    condition: { kind: 'trick_payout', trick: 'ice', target: 3 },
    conditionText: 'Thaw 3 Ice Blocks',
    conditionShort: 'Thaw 3 Ice',
    durationSec: 20,
    enables: ['echoes'],
    payoffs: ['echoes', 'sticky'],
    anti: ['echoes'],
    tagline: 'Suppress Echoes while any Ice Block is frozen; when an Ice Block thaws, unleash all banked Echoes at once (max 3).',
    shortVerb: 'Bank Echoes while frozen → unleash all on thaw (max 3)',
    modifiers: { suppressEchoesWhileFrozen: { maxBank: 3 } },
    rules: [on(T.trick('ice'), [{ do: 'releaseBankedEchoes', max: 3 }], undefined, 'Thaw Echoes!')],
  }),

  // ══ 28. GREEDY CHEST (canonical IDs preserved 1-to-1 with bounties/saves) ═
  evo({
    id: 'greedy-chest:treasure-hunt',
    weaponId: 'greedy-chest',
    slotIndex: 0,
    name: 'Gilded Expansion',
    icon: 'skoll/open-treasure-chest',
    condition: { kind: 'trick_payout', trick: 'chest', target: 3 },
    conditionText: 'Open 3 Greedy Chests',
    conditionShort: 'Open 3 Chests',
    durationSec: 20,
    enables: ['field_size', 'coins'],
    payoffs: ['marks', 'coins'],
    tagline: 'Every Set you leave a Chest unopened grows the field by +1 (up to 21) and stuffs +4 battle coins inside it.',
    shortVerb: 'Leave Chest closed: grow +1 & +4¢ each Set',
    rules: [on(T.chestUnopened, [E.grow(1), E.coins(4)], undefined, 'Gilded +1!')],
  }),
  evo({
    id: 'greedy-chest:mimic-bite',
    weaponId: 'greedy-chest',
    slotIndex: 1,
    name: 'Mimic Compact',
    icon: 'delapouite/mimic-chest',
    condition: { kind: 'synergy_delta', attr: 'coins', target: 25 },
    conditionText: 'Earn 25 battle coins',
    conditionShort: 'Earn 25¢',
    durationSec: 20,
    enables: ['marks', 'coins'],
    payoffs: ['marks', 'field_size', 'vitality'],
    anti: ['field_size', 'vitality'],
    tagline: 'Shrink the field by 3 (down to 6); the Chest grows +10 per Set on <12 cards, but bites for 1 heart if opened below 24.',
    shortVerb: 'Shrink -3; Chest +10/Set on <12 (bites 1♥ below 24)',
    openingEffects: [E.shrink(3)],
    modifiers: { chestCompactMode: { growthPerSet: 10, biteThreshold: 24, biteHearts: 1 } },
  }),
  evo({
    id: 'greedy-chest:kings-vault',
    weaponId: 'greedy-chest',
    slotIndex: 2,
    name: 'Wipe Treasure',
    icon: 'lorc/crown',
    condition: { kind: 'trick_payout', trick: 'chest', target: 3 },
    conditionText: 'Open 3 Greedy Chests',
    conditionShort: 'Open 3 Chests',
    durationSec: 20,
    enables: ['marks', 'coins'],
    payoffs: ['board_wipe', 'marks'],
    tagline: 'Every Board Wipe opens all Chests at double payout and immediately spawns 2 fresh Chests on the new board.',
    shortVerb: 'Board Wipes open Chests at 2× & spawn 2 fresh',
    modifiers: { chestWipeDoubleAndRespawn: true },
    rules: [on(T.boardWipe, [{ do: 'spawnChests', count: 2 }], undefined, 'Vault 2×!')],
  }),

  // ══ 29. HOT POTATO ═══════════════════════════════════════════════════════
  evo({
    id: 'hot-potato:hot-shrapnel',
    weaponId: 'hot-potato',
    slotIndex: 0,
    name: 'Orange Toss',
    icon: 'delapouite/fried-eggs',
    condition: { kind: 'trick_payout', trick: 'potato', target: 3 },
    conditionText: 'Match 3 Hot cards',
    conditionShort: '3 Hot cards',
    durationSec: 20,
    enables: ['color_orange', 'board_power', 'burn'],
    payoffs: ['marks', 'color_orange'],
    tagline: 'All-Orange Sets pass the Hot Potato automatically (+15 damage), refill Orange, and add +1 permanent damage to its slot.',
    shortVerb: 'Orange Sets auto-pass Potato (+15), Orange & +1 slot',
    rules: [
      on(
        T.set,
        [{ do: 'passHotPotato', damage: 15, empowerSlot: 1 }, E.bias({ forceColor: 'red' }, 'matched_slots')],
        [C.trait({ color: 'red' })],
        'Orange Toss!',
      ),
    ],
  }),
  evo({
    id: 'hot-potato:sizzle-sprint',
    weaponId: 'hot-potato',
    slotIndex: 1,
    name: 'Bolt Toss',
    icon: 'delapouite/speedometer',
    condition: { kind: 'quick_sets', withinMs: 5000, target: 3 },
    conditionText: 'Make 3 quick Sets (<5s)',
    conditionShort: '3 quick (<5s)',
    durationSec: 20,
    enables: ['shape_bolt', 'streaks'],
    payoffs: ['marks', 'streaks', 'shape_circle'],
    anti: ['shape_circle'],
    tagline: 'Banish Circles from refills; quick Hot Potato matches (<5s) refill 2 Bolts and add +2 Speed Combo.',
    shortVerb: 'Banish Circles; quick Potato refills 2 Bolts & +2 Combo',
    modifiers: { refillBias: { banishShapes: ['oval'] } },
    rules: [
      on(
        T.trick('potato'),
        [E.bias({ forceShape: 'squiggle', count: 2 }, 'matched_slots'), E.combo(2)],
        [C.quick(5000)],
        'Bolt Toss!',
      ),
    ],
  }),
  evo({
    id: 'hot-potato:volcanic-toss',
    weaponId: 'hot-potato',
    slotIndex: 2,
    name: 'Cool Off',
    icon: 'delapouite/fire-gem',
    condition: { kind: 'color_set', color: 'green', target: 3 },
    conditionText: 'Match 3 Blue Sets',
    conditionShort: '3 Blue Sets',
    durationSec: 20,
    enables: ['graces', 'vitality'],
    payoffs: ['color_blue', 'burn', 'marks'],
    anti: ['burn'],
    tagline: 'Matching Hot Potato in an all-Blue Set cancels its fire ignition to heal +1 heart and grant +1 Grace (once per evo).',
    shortVerb: 'Blue Potato cancels fire → heal +1 & +1 Grace',
    rules: [
      on(
        T.trick('potato'),
        [{ do: 'quenchFires', healAmount: 1, graceAmount: 1 }],
        [C.trait({ color: 'green' })],
        { callout: 'Cooled Off!', maxPerEvo: 1 },
      ),
    ],
  }),

  // ══ 30. TWIN SEED ════════════════════════════════════════════════════════
  evo({
    id: 'twin-seed:burning-twins',
    weaponId: 'twin-seed',
    slotIndex: 0,
    name: 'Twin Links',
    icon: 'lorc/twin-shell',
    condition: { kind: 'trick_payout', trick: 'twin', target: 3 },
    conditionText: 'Match 3 Twin cards',
    conditionShort: '3 Twin pops',
    durationSec: 20,
    enables: ['links', 'destruction'],
    payoffs: ['links', 'destruction'],
    tagline: 'Every Twin pair spawns automatically Linked and deals +8 damage per active Link on the board when popped.',
    shortVerb: 'Twins spawn Linked & deal +8/active Link on pop',
    modifiers: { twinAutoLink: { damagePerLink: 8 } },
  }),
  evo({
    id: 'twin-seed:sprouting-doubles',
    weaponId: 'twin-seed',
    slotIndex: 1,
    name: 'Circle Twins',
    icon: 'lorc/sprout',
    condition: { kind: 'shape_set', shape: 'oval', target: 3 },
    conditionText: 'Match 3 Circle Sets',
    conditionShort: '3 Circle Sets',
    durationSec: 20,
    enables: ['shape_circle', 'sticky'],
    payoffs: ['shape_circle', 'shape_triangle'],
    anti: ['shape_triangle'],
    tagline: 'Banish Triangles from refills; all-Circle Sets duplicate 2 board cards as Sticky Twins (+12 bounty each).',
    shortVerb: 'Banish Triangles; Circle Sets spawn 2 Sticky Twins',
    modifiers: { refillBias: { banishShapes: ['diamond'] } },
    rules: [
      on(
        T.set,
        [{ do: 'duplicateCards', count: 2, makeSticky: true, bounty: 12 }],
        [C.trait({ shape: 'oval' })],
        'Circle Twins!',
      ),
    ],
  }),
  evo({
    id: 'twin-seed:mirrored-echo',
    weaponId: 'twin-seed',
    slotIndex: 2,
    name: 'Twin Echoes',
    icon: 'lorc/body-swapping',
    condition: { kind: 'trick_payout', trick: 'twin', target: 3 },
    conditionText: 'Match 3 Twin cards',
    conditionShort: '3 Twin pops',
    durationSec: 20,
    enables: ['echoes', 'number_same'],
    payoffs: ['destruction', 'echoes'],
    tagline: 'Popping a Twin triggers a 50% Echo Set that prioritizes Same-Number Sets.',
    shortVerb: 'Twin pops: 50% Same-# Echo Set',
    rules: [
      on(T.trick('twin'), [{ do: 'trigger', kind: 'echo', priority: 'same_number' }], [C.chance(50)], 'Twin Echo!'),
    ],
  }),

  // ══ 31. FOG LANTERN ══════════════════════════════════════════════════════
  evo({
    id: 'fog-lantern:lighthouse-beam',
    weaponId: 'fog-lantern',
    slotIndex: 0,
    name: 'Lighthouse Sweep',
    icon: 'delapouite/fog-light',
    condition: { kind: 'trick_payout', trick: 'fog', target: 3 },
    conditionText: 'Match 3 Fog-revealed cards',
    conditionShort: '3 Fog cards',
    durationSec: 20,
    enables: ['color_blue', 'destruction'],
    payoffs: ['hazards', 'streaks'],
    tagline: 'Fog-revealed cards flip up Blue and fire a column laser when matched within 4s of flipping.',
    shortVerb: 'Fog flips Blue; match within 4s → column laser',
    modifiers: { fogFlipBlue: true },
    rules: [on(T.trick('fog'), [E.laser(A.matchedCol)], [C.cardInSet('fog_within_4s')], 'Lighthouse!')],
  }),
  evo({
    id: 'fog-lantern:smoke-bomb',
    weaponId: 'fog-lantern',
    slotIndex: 1,
    name: 'Fog Horn Hint',
    icon: 'darkzaitzev/smoke-bomb',
    condition: { kind: 'trick_payout', trick: 'fog', target: 3 },
    conditionText: 'Match 3 Fog-revealed cards',
    conditionShort: '3 Fog cards',
    durationSec: 20,
    enables: ['marks', 'board_power'],
    payoffs: ['hints', 'hazards'],
    anti: ['hints', 'hazards'],
    tagline: 'Spending a Hint flips every Fog card face-up immediately, Marks them, and adds +12 damage to current board cards.',
    shortVerb: 'Hints flip & Mark all Fog + add +12 current cards',
    rules: [
      on(
        T.hintUsed,
        [{ do: 'transformBoardCards', target: 'flipped_fog', makeMarked: true }, E.empowerCards(12)],
        undefined,
        'Fog Horn!',
      ),
    ],
  }),
  evo({
    id: 'fog-lantern:whiteout-mirage',
    weaponId: 'fog-lantern',
    slotIndex: 2,
    name: 'Shading Mist',
    icon: 'lorc/fluffy-cloud',
    condition: { kind: 'patient_sets', minGapMs: 5000, target: 3 },
    conditionText: 'Make 3 slow Sets (5s+)',
    conditionShort: '3 slow (5s+)',
    durationSec: 20,
    enables: ['shading', 'holo', 'board_power'],
    payoffs: ['hazards', 'shading'],
    tagline: 'Flipping a Fog card switches Shading ON for 8s, turns the flipped card Holo, and adds +1 permanent damage to its slot.',
    shortVerb: 'Fog flips: Shading 8s, Holo card & +1 perm slot',
    rules: [
      on(
        T.fogFlipped,
        [E.shading(8000), { do: 'transformBoardCards', target: 'flipped_fog', makeHolo: true }, E.empowerSlots(1, 'last_slot')],
        undefined,
        'Shading Mist!',
      ),
    ],
  }),

  // ══ 32. FIELD STONE (Anchor) ═════════════════════════════════════════════
  evo({
    id: 'field-stone:fertile-expanse',
    weaponId: 'field-stone',
    slotIndex: 0,
    name: 'Fertile Expanse',
    icon: 'lorc/field',
    condition: { kind: 'board_state', check: 'board_at_least', threshold: 15, setsRequired: 3 },
    conditionText: 'Score 3 Sets on a 15+ card field',
    conditionShort: '3 Sets on 15+',
    durationSec: 20,
    isWorkhorse: true,
    enables: ['field_size'],
    payoffs: ['field_size'],
    tagline: 'Grow the field by +3 now; every Set deals +1 base damage per card above 12.',
    shortVerb: 'Grow +3 now; Sets +1 base dmg per card over 12',
    openingEffects: [E.grow(3)],
    modifiers: { setDamagePerScale: [{ scale: 'cardsAbove12', amount: 1 }] },
  }),
  evo({
    id: 'field-stone:megalith-quiver',
    weaponId: 'field-stone',
    slotIndex: 1,
    name: 'Row by Row',
    icon: 'lorc/stone-sphere',
    condition: { kind: 'board_geometry', geometry: 'same_row', target: 3 },
    conditionText: 'Match 3 Sets inside a single row',
    conditionShort: '3 same-row Sets',
    durationSec: 20,
    enables: ['field_size'],
    payoffs: ['board_power'],
    tagline: 'Matching a Set all inside one horizontal row grows the field by +3.',
    shortVerb: 'Same-row Sets grow the field by +3',
    rules: [on(T.rowSet, [E.grow(3)], undefined, 'Row +3!')],
  }),
  evo({
    id: 'field-stone:horizon-monolith',
    weaponId: 'field-stone',
    slotIndex: 2,
    name: 'Horizon Monolith',
    icon: 'lorc/stone-tablet',
    condition: { kind: 'board_state', check: 'board_at_least', threshold: 18, setsRequired: 3 },
    conditionText: 'Score 3 Sets on an 18+ card field',
    conditionShort: '3 Sets on 18+',
    durationSec: 22,
    enables: ['field_size', 'sticky'],
    payoffs: ['field_size'],
    tagline: 'Grow the field by +6 immediately and make every card on the board Sticky (+1 health).',
    shortVerb: 'Grow +6 now & make whole board Sticky (+1 HP)',
    openingEffects: [E.grow(6), { do: 'makeSticky', target: 'all', extraHealth: 1 }],
  }),

  // ══ 33. GROWTH SEED ══════════════════════════════════════════════════════
  evo({
    id: 'growth-seed:overgrowth-bloom',
    weaponId: 'growth-seed',
    slotIndex: 0,
    name: 'Overgrowth Bloom',
    icon: 'lorc/vine-flower',
    condition: { kind: 'weapon_proc', procKind: 'growth', target: 3 },
    conditionText: 'Grow the field 3 times',
    conditionShort: 'Grow field 3×',
    durationSec: 20,
    enables: ['board_power', 'field_size'],
    payoffs: ['field_size', 'board_wipe'],
    tagline: 'Growing the field adds +1 permanent damage to the bottom row; every Board Wipe grows the field by +3 immediately.',
    shortVerb: 'Growth adds +1 perm bottom row; Wipes grow +3',
    rules: [
      on(T.fieldGrew, [E.empowerSlots(1, 'bottom_row')], undefined, 'Overgrowth +1!'),
      on(T.boardWipe, [E.grow(3)], undefined, 'Regrowth +3!'),
    ],
  }),
  evo({
    id: 'growth-seed:sunflower-harvest',
    weaponId: 'growth-seed',
    slotIndex: 1,
    name: 'Prune & Harvest',
    icon: 'delapouite/sunflower',
    condition: { kind: 'board_state', check: 'board_at_least', threshold: 15, setsRequired: 3 },
    conditionText: 'Score 3 Sets on a 15+ card field',
    conditionShort: '3 Sets on 15+',
    durationSec: 20,
    oneShot: true,
    enables: ['vitality'],
    payoffs: ['field_size'],
    anti: ['field_size'],
    tagline: 'Shrink the field by 6 cards (down to 6) to deal +15 damage per card pruned and heal +1 heart, then ends.',
    shortVerb: '1-shot: shrink -6 (+15/pruned card) & heal +1♥',
    openingEffects: [E.shrink(6, 15), E.heal(1), E.endEvo],
  }),
  evo({
    id: 'growth-seed:world-tree',
    weaponId: 'growth-seed',
    slotIndex: 2,
    name: '1-2-3 Sprout',
    icon: 'lorc/oak',
    condition: { kind: 'number_set', mode: 'diff', target: 3 },
    conditionText: 'Match 3 1-2-3 Sets',
    conditionShort: '3× 1-2-3 Sets',
    durationSec: 20,
    enables: ['field_size', 'holo', 'number_diff'],
    payoffs: ['number_diff', 'number_same'],
    anti: ['number_same'],
    tagline: 'Forbid Same-Number refills; every 1-2-3 Set grows the field by +2 and spawns 1 Holo card.',
    shortVerb: 'No Same-# refills; 1-2-3 Sets grow +2 & Holo 1',
    modifiers: { refillBias: { forbidSameNumber: true } },
    rules: [on(T.set, [E.grow(2), E.convert('holo', 1)], [C.trait({ number: 'diff' })], '1-2-3 Sprout!')],
  }),

  // ══ 34. CLARITY LENS ═════════════════════════════════════════════════════
  evo({
    id: 'clarity-lens:crystal-focus',
    weaponId: 'clarity-lens',
    slotIndex: 0,
    name: 'Quench Clarity',
    icon: 'lorc/magnifying-glass',
    condition: { kind: 'weapon_proc', procKind: 'own', target: 3 },
    conditionText: 'Trigger Clarity 3 times',
    conditionShort: '3 Clarity procs',
    durationSec: 20,
    enables: ['hints'],
    payoffs: ['prism', 'shading'],
    anti: ['shading'],
    tagline: 'If Shading is ON when Clarity activates, flatten Shading back to Solid immediately for +35 damage and +1 Hint.',
    shortVerb: 'Clarity during Shading → flatten for +35 & +1 Hint',
    rules: [on(T.clarity, [{ do: 'quenchShading', bonusDamage: 35, hintAmount: 1 }], [C.shadingActive], 'Quenched!')],
  }),
  evo({
    id: 'clarity-lens:prism-optics',
    weaponId: 'clarity-lens',
    slotIndex: 1,
    name: 'All-Same Lens',
    icon: 'lorc/burning-eye',
    condition: { kind: 'number_set', mode: 'same', target: 3 },
    conditionText: 'Match 3 Same-Number Sets',
    conditionShort: '3 Same-# Sets',
    durationSec: 20,
    enables: ['number_same'],
    payoffs: ['number_same', 'number_diff'],
    anti: ['number_diff'],
    tagline: 'Clarity locks every card on board to the same Number, disabling 1-2-3 while Same-Number Sets deal 2× damage.',
    shortVerb: 'Clarity locks board to Same-#; Same-# Sets 2×',
    modifiers: { clarityLockSameNumber: { sameNumberMult: 2 } },
  }),
  evo({
    id: 'clarity-lens:omniscient-sweep',
    weaponId: 'clarity-lens',
    slotIndex: 2,
    name: 'Omniscient Purge',
    icon: 'delapouite/broom',
    condition: { kind: 'weapon_proc', procKind: 'own', target: 3 },
    conditionText: 'Trigger Clarity 3 times',
    conditionShort: '3 Clarity procs',
    durationSec: 20,
    oneShot: true,
    enables: ['board_wipe'],
    payoffs: ['hints', 'prism'],
    anti: ['hints'],
    tagline: 'Activating Clarity while holding 3+ Hints burns 3 Hints to trigger a full Board Wipe on your next Set, then ends.',
    shortVerb: '1-shot: Clarity w/ 3+ Hints burns 3 → Board Wipe',
    rules: [
      on(
        T.clarity,
        [{ do: 'forfeitHints', count: 3, minRequired: 3, thenEffects: [E.wipe(), E.endEvo] }],
        [C.holdingAtLeast('hints', 3)],
        'Omniscient Purge!',
      ),
    ],
  }),

  // ══ 35. WILD CARD ════════════════════════════════════════════════════════
  evo({
    id: 'wild-card:jokers-rainbow',
    weaponId: 'wild-card',
    slotIndex: 0,
    name: "Joker's Shading",
    icon: 'delapouite/jester-hat',
    condition: { kind: 'special_cards_matched', cardTag: 'wild', target: 3 },
    conditionText: 'Match 3 Wild cards',
    conditionShort: '3 Wild cards',
    durationSec: 20,
    enables: ['shading', 'prism', 'holo'],
    payoffs: ['holo', 'prism', 'shading'],
    tagline: 'Matching a Wild card switches Shading ON for 10s, counts as a Rainbow Set, and adds +5% permanent Wild odds (max +20%).',
    shortVerb: 'Wilds: Shading 10s, Rainbow & +5% perm Wild odds',
    rules: [
      on(T.trick('wild'), [E.shading(10000), E.scale('wildChance', { amount: 5, cap: 20 })], undefined, "Joker's Shading!"),
    ],
  }),
  evo({
    id: 'wild-card:stacked-deck',
    weaponId: 'wild-card',
    slotIndex: 1,
    name: 'Wild Piñata',
    icon: 'lorc/poker-hand',
    condition: { kind: 'special_cards_matched', cardTag: 'wild', target: 3 },
    conditionText: 'Match 3 Wild cards',
    conditionShort: '3 Wild cards',
    durationSec: 20,
    enables: ['sticky', 'coins', 'holo'],
    payoffs: ['holo', 'sticky'],
    tagline: 'Wild cards arrive Sticky (+1 health) so you can match each Wild twice and collect +10 coins on the crack.',
    shortVerb: 'Wilds arrive Sticky (+1 HP) & pay +10¢ on crack',
    modifiers: { wildsArriveSticky: { crackCoins: 10 } },
  }),
  evo({
    id: 'wild-card:chaos-royal',
    weaponId: 'wild-card',
    slotIndex: 2,
    name: 'Wild Anchor',
    icon: 'delapouite/card-joker',
    condition: { kind: 'rainbow_set', target: 3 },
    conditionText: 'Match 3 Rainbow Sets',
    conditionShort: '3 Rainbow Sets',
    durationSec: 20,
    enables: ['holo', 'board_power'],
    payoffs: ['board_wipe', 'prism'],
    anti: ['board_wipe'],
    tagline: 'Cancel the next Board Wipe to instead turn 4 board cards Wild and add +15 damage to current board cards.',
    shortVerb: 'Cancel Wipe → 4 Wilds & +15 current board cards',
    modifiers: { interceptBoardWipe: { mode: 'wild_anchor' } },
    openingEffects: [
      {
        do: 'cancelNextWipe',
        onCancelEffects: [{ do: 'transformBoardCards', target: 'random', count: 4, makeWild: true }, E.empowerCards(15)],
      },
    ],
  }),

  // ══ 36. MENDING CHARM (Anchor) ═══════════════════════════════════════════
  evo({
    id: 'mending-charm:sanctuary-pulse',
    weaponId: 'mending-charm',
    slotIndex: 0,
    name: 'Sanctuary Pulse',
    icon: 'lorc/shining-heart',
    condition: { kind: 'parry_feat', mode: 'full_hearts', target: 3 },
    conditionText: 'Land 3 Parries at full hearts',
    conditionShort: '3 full-HP Parries',
    durationSec: 20,
    enables: ['field_size'],
    payoffs: ['parries', 'vitality'],
    anti: ['vitality'],
    tagline: 'Parrying while at full hearts grows the field by +3, but costs 1 heart.',
    shortVerb: 'Full-HP Parry grows field +3 (costs 1♥)',
    rules: [
      on(
        T.parry(),
        [{ do: 'sacrificeHeart', amount: 1, minRemaining: 1, thenEffects: [E.grow(3)] }],
        [C.heartsFull],
        'Sanctuary +3!',
      ),
    ],
  }),
  evo({
    id: 'mending-charm:phoenix-pyre',
    weaponId: 'mending-charm',
    slotIndex: 1,
    name: 'Phoenix Pyre',
    icon: 'lorc/fireball',
    condition: { kind: 'resource_action', action: 'healed', target: 3 },
    conditionText: 'Trigger 3 heals',
    conditionShort: 'Trigger 3 heals',
    durationSec: 20,
    enables: ['vitality', 'marks', 'sticky'],
    payoffs: ['vitality'],
    tagline: 'Every 2nd Set heals +1 heart; every heal adds 2 Marks and makes one random row Sticky (+1 health).',
    shortVerb: 'Every 2nd Set heals; heals Mark 2 & Sticky 1 row',
    rules: [
      on(T.nth(2), [E.heal(1)], undefined, 'Phoenix Mend!'),
      on(T.healed, [E.mark(2), { do: 'makeSticky', target: 'row', extraHealth: 1 }], undefined, 'Pyre Sticky!'),
    ],
  }),
  evo({
    id: 'mending-charm:immortal-bloom',
    weaponId: 'mending-charm',
    slotIndex: 2,
    name: 'Immortal Bloom',
    icon: 'lorc/heart-bottle',
    condition: { kind: 'shape_set', shape: 'all_diff', target: 3 },
    conditionText: 'Match 3 all-different-shape Sets',
    conditionShort: '3 diff-shape',
    durationSec: 22,
    enables: ['max_hearts'],
    payoffs: ['prism', 'color_orange'],
    anti: ['field_size'],
    tagline: 'All-different-shape Sets have a 30% chance to add +1 Max Heart; all-Orange Sets shrink the field by 1.',
    shortVerb: 'Diff-shape: 30% +1 Max♥; Orange Sets shrink -1',
    rules: [
      on(T.set, [E.emptyHeart(1, { fill: true })], [C.trait({ allDiffShape: true }), C.chance(30)], 'Bloom +1 Max♥!'),
      on(T.set, [E.shrink(1)], [C.trait({ color: 'red' })], 'Wither -1!'),
    ],
  }),

  // ══ 37. LIFE VESSEL ══════════════════════════════════════════════════════
  evo({
    id: 'life-vessel:vital-bastion',
    weaponId: 'life-vessel',
    slotIndex: 0,
    name: 'Pristine Edge',
    icon: 'skoll/hearts',
    condition: { kind: 'board_state', check: 'hearts_full', threshold: 1, setsRequired: 3 },
    conditionText: 'Match 3 Sets at full hearts',
    conditionShort: '3 full-HP Sets',
    durationSec: 20,
    enables: ['vitality', 'max_hearts'],
    payoffs: ['max_hearts', 'vitality'],
    tagline: 'While at full hearts, every Set deals +4 damage per Max Heart; taking even 1 hit disables this until healed back to full.',
    shortVerb: 'At full hearts: every Set +4 dmg per Max Heart',
    modifiers: { setDamagePerScale: [{ scale: 'maxHearts', amount: 4, when: [C.heartsFull] }] },
  }),
  evo({
    id: 'life-vessel:bloodline-beam',
    weaponId: 'life-vessel',
    slotIndex: 1,
    name: 'Heartline Laser',
    icon: 'lorc/broken-heart-zone',
    condition: { kind: 'board_state', check: 'hearts_full', threshold: 1, setsRequired: 4 },
    conditionText: 'Match 4 Sets at full hearts',
    conditionShort: '4 full-HP Sets',
    durationSec: 20,
    enables: ['destruction', 'board_power'],
    payoffs: ['max_hearts', 'vitality'],
    tagline: 'At full hearts, every 2nd Set fires a laser and permanently adds +1 damage to every board slot in that row.',
    shortVerb: 'Full hearts: every 2nd Set lasers & +1 perm row',
    rules: [
      on(T.set, [E.laser(A.matchedRow), E.empowerSlots(1, 'matched_row')], [C.heartsFull], {
        callout: 'Heartline!',
        everyNth: 2,
      }),
    ],
  }),
  evo({
    id: 'life-vessel:titans-pulse',
    weaponId: 'life-vessel',
    slotIndex: 2,
    name: 'Crack the Vessel',
    icon: 'lorc/heart-organ',
    condition: { kind: 'resource_action', action: 'hurt', target: 3 },
    conditionText: 'Lose 3 hearts',
    conditionShort: 'Lose 3 hearts',
    durationSec: 20,
    oneShot: true,
    enables: ['vitality'],
    payoffs: ['max_hearts'],
    anti: ['max_hearts'],
    tagline: 'Sacrifice 1 Max Heart (requires >=2) to deal +25 damage per remaining Max Heart and heal to full, then ends.',
    shortVerb: '1-shot: -1 Max♥ → +25/remaining Max♥ & full heal',
    openingEffects: [{ do: 'cutMaxHearts', amount: 1, minRemaining: 1, damagePerRemaining: 25, healToFull: true }, E.endEvo],
  }),

  // ══ 38. LIFE LINK ════════════════════════════════════════════════════════
  evo({
    id: 'life-link:heartblast-ward',
    weaponId: 'life-link',
    slotIndex: 0,
    name: 'Grudge Counter',
    icon: 'lorc/bleeding-heart',
    condition: { kind: 'resource_action', action: 'heart_lost_or_spent', target: 3 },
    conditionText: 'Lose or spend 3 hearts',
    conditionShort: 'Lose/spend 3♥',
    durationSec: 20,
    enables: ['destruction', 'links'],
    payoffs: ['parries', 'vitality'],
    anti: ['parries', 'vitality'],
    tagline: "Intentionally skipping a Parry triggers Life Link's blast at 100% odds, Links 2 pairs, and permanently adds +5 blast damage.",
    shortVerb: 'Skip Parry: 100% blast, Link 2 & +5 perm blast dmg',
    rules: [
      on(T.parrySkipped, [E.explode(A.random(4)), E.link(2), E.scale('blastDamage', { amount: 5 })], undefined, 'Grudge Blast!'),
    ],
  }),
  evo({
    id: 'life-link:martyrs-retort',
    weaponId: 'life-link',
    slotIndex: 1,
    name: 'Crimson Buffer',
    icon: 'lorc/broken-heart',
    condition: { kind: 'resource_action', action: 'link_created_or_destroyed', target: 4 },
    conditionText: 'Create or destroy 4 Links',
    conditionShort: '4 Link events',
    durationSec: 20,
    enables: ['board_power', 'vitality'],
    payoffs: ['links'],
    tagline: 'Destroying a Link shields your next mistake from heart loss and permanently adds +1 damage to both linked slots.',
    shortVerb: 'Link kills grant mistake Shield & +1 perm slots',
    rules: [on(T.linkGone, [E.shield(1), E.empowerSlots(1, 'linked')], undefined, 'Crimson Ward!')],
  }),
  evo({
    id: 'life-link:crimson-superpulse',
    weaponId: 'life-link',
    slotIndex: 2,
    name: 'Heart Sacrifice Beam',
    icon: 'lorc/burning-passion',
    condition: { kind: 'color_set', color: 'purple', target: 3 },
    conditionText: 'Match 3 Pink Sets',
    conditionShort: '3 Pink Sets',
    durationSec: 20,
    enables: ['destruction', 'links', 'color_pink'],
    payoffs: ['color_pink', 'color_orange', 'vitality'],
    anti: ['color_orange', 'vitality'],
    tagline: 'Banish Orange from refills; all-Pink Sets spend 1 heart (requires >=2) to fire a cross-laser, Link 2 pairs, and refill Pink.',
    shortVerb: 'Banish Orange; Pink Sets spend 1♥ → cross-laser & Link 2',
    modifiers: { refillBias: { banishColors: ['red'] } },
    rules: [
      on(
        T.set,
        [
          {
            do: 'sacrificeHeart',
            amount: 1,
            minRemaining: 1,
            thenEffects: [E.laser(A.row), E.laser(A.column), E.link(2), E.bias({ forceColor: 'purple' }, 'matched_slots')],
          },
        ],
        [C.trait({ color: 'purple' }), C.heartsAtLeast(2)],
        'Blood Beam!',
      ),
    ],
  }),

  // ══ 39. SOUL HARVEST ═════════════════════════════════════════════════════
  evo({
    id: 'soul-harvest:reapers-toll',
    weaponId: 'soul-harvest',
    slotIndex: 0,
    name: 'Overstuffed Soul',
    icon: 'lorc/scythe',
    condition: { kind: 'synergy_delta', attr: 'destruction', target: 9 },
    conditionText: 'Destroy 9 cards',
    conditionShort: 'Destroy 9 cards',
    durationSec: 20,
    enables: ['max_hearts'],
    payoffs: ['vitality', 'destruction'],
    tagline: 'Healing while at full hearts banks 1 Soul; banking 3 Souls grants +1 Max Heart (once per fight) and deals +15 burst.',
    shortVerb: 'Full-HP heals bank Souls; 3 Souls → +1 Max♥ & +15',
    rules: [on(T.overheal, [{ do: 'bankSoul', triggerAt: 3, maxHeartOnce: true, burstDamage: 15 }], undefined, 'Soul Banked!')],
  }),
  evo({
    id: 'soul-harvest:pyre-of-souls',
    weaponId: 'soul-harvest',
    slotIndex: 1,
    name: 'Ash Harvest',
    icon: 'skoll/burning-skull',
    condition: { kind: 'color_set', color: 'red', target: 3 },
    conditionText: 'Match 3 Orange Sets',
    conditionShort: '3 Orange Sets',
    durationSec: 20,
    enables: ['burn', 'vitality'],
    payoffs: ['burn', 'max_hearts', 'color_orange'],
    tagline: 'All-Orange Sets ignite 2 cards; every 4th card destroyed by Fire heals +1 heart and deals +4 damage per Max Heart.',
    shortVerb: 'Orange ignites 2; every 4th burn heals +1 & +4/Max♥',
    rules: [
      on(T.set, [E.ignite(2)], [C.trait({ color: 'red' })], 'Ash Spark!'),
      on(T.burned, [E.heal(1), E.damage(4, 'maxHearts')], undefined, { callout: 'Ash Harvest!', everyNth: 4 }),
    ],
  }),
  evo({
    id: 'soul-harvest:spectral-choir',
    weaponId: 'soul-harvest',
    slotIndex: 2,
    name: 'Wipe Resurrection',
    icon: 'lorc/ghost',
    condition: { kind: 'synergy_delta', attr: 'destruction', target: 12 },
    conditionText: 'Destroy 12 cards',
    conditionShort: 'Destroy 12 cards',
    durationSec: 20,
    enables: ['vitality', 'max_hearts', 'holo'],
    payoffs: ['board_wipe', 'destruction'],
    tagline: 'Every Board Wipe heals +2 hearts, adds +1 Max Heart (once per fight), and turns 2 fresh cards Holo.',
    shortVerb: 'Board Wipes heal +2♥, +1 Max♥ (once) & Holo 2',
    rules: [
      on(T.boardWipe, [E.heal(2), E.emptyHeart(1, { maxPerFight: 1 }), E.convert('holo', 2)], undefined, 'Resurrect!'),
    ],
  }),

  // ══ 40. REVENGE LINKER ═══════════════════════════════════════════════════
  evo({
    id: 'revenge-linker:tripwire-web',
    weaponId: 'revenge-linker',
    slotIndex: 0,
    name: 'Tripwire Triangles',
    icon: 'lorc/linked-rings',
    condition: { kind: 'resource_action', action: 'link_created', target: 3 },
    conditionText: 'Create 3 Links',
    conditionShort: 'Create 3 Links',
    durationSec: 20,
    enables: ['links', 'shape_triangle'],
    payoffs: ['links', 'hazards'],
    anti: ['hazards'],
    tagline: 'Every 4th Set or Hazard defusal Links 2 pairs and replaces 2 matched cards with Triangles.',
    shortVerb: 'Every 4th Set/defuse: Link 2 & refill 2 Triangles',
    rules: [
      on(T.nth(4), [E.link(2), E.bias({ forceShape: 'diamond', count: 2 }, 'matched_slots')], undefined, 'Tripwire!'),
      on(T.defused, [E.link(2), E.bias({ forceShape: 'diamond', count: 2 }, 'matched_slots')], undefined, 'Tripwire!'),
    ],
  }),
  evo({
    id: 'revenge-linker:trap-counter',
    weaponId: 'revenge-linker',
    slotIndex: 1,
    name: 'Counter Snare',
    icon: 'lorc/wolf-trap',
    condition: { kind: 'parry_feat', mode: 'any', target: 3 },
    conditionText: 'Land 3 Parries',
    conditionShort: 'Land 3 Parries',
    durationSec: 20,
    enables: ['board_power', 'links'],
    payoffs: ['parries', 'hazards', 'links'],
    anti: ['hazards'],
    tagline: 'Every Parry cleanses 1 Hazard to add +2 permanent damage to a Linked slot, or Links 2 pairs if no Hazards exist.',
    shortVerb: 'Parry cleanses 1 Hazard (+2 perm Link) or Links 2',
    rules: [
      on(T.parry(), [{ do: 'cleanseOneHazard', empowerLinkedSlot: 2, fallbackLinks: 2 }], undefined, 'Counter Snare!'),
    ],
  }),
  evo({
    id: 'revenge-linker:vendetta-matrix',
    weaponId: 'revenge-linker',
    slotIndex: 2,
    name: 'Vendetta Counter',
    icon: 'lorc/crossed-swords',
    condition: { kind: 'parry_feat', mode: 'any', target: 3 },
    conditionText: 'Land 3 Parries',
    conditionShort: 'Land 3 Parries',
    durationSec: 20,
    oneShot: true,
    enables: ['links'],
    payoffs: ['parries', 'links'],
    tagline: 'Perfect Parrying while 3+ Links exist permanently doubles all Link destruction damage (once per fight), then ends.',
    shortVerb: '1-shot: Perfect Parry w/ 3+ Links → 2× perm Link dmg',
    rules: [
      on(
        T.parry(true),
        [E.scale('linkDamageMult', { multiply: 2, oncePerFight: true }), E.endEvo],
        [C.linksAtLeast(3)],
        'Vendetta 2×!',
      ),
    ],
  }),

  // ══ 41. SECOND CHANCE ════════════════════════════════════════════════════
  evo({
    id: 'second-chance:steady-hands',
    weaponId: 'second-chance',
    slotIndex: 0,
    name: 'Lucky Circles',
    icon: 'lorc/meditation',
    condition: { kind: 'shape_set', shape: 'oval', target: 3 },
    conditionText: 'Match 3 Circle Sets',
    conditionShort: '3 Circle Sets',
    durationSec: 20,
    enables: ['graces', 'parries'],
    payoffs: ['shape_circle', 'graces'],
    tagline: 'All-Circle Sets widen your next Parry window by +50%, deal +8 per Grace held, and grant +1 Grace every 3rd Circle Set.',
    shortVerb: 'Circles: +50% Parry window, +8/Grace & +1/3rd Set',
    rules: [
      on(T.set, [{ do: 'widenParryWindow', pct: 50, uses: 1 }, E.damage(8, 'grace')], [C.trait({ shape: 'oval' })], 'Lucky Circle!'),
      on(T.set, [E.grace(1)], [C.trait({ shape: 'oval' })], { callout: 'Clover +1!', everyNth: 3 }),
    ],
  }),
  evo({
    id: 'second-chance:iron-will',
    weaponId: 'second-chance',
    slotIndex: 1,
    name: 'No Safety Net',
    icon: 'delapouite/stone-wall',
    condition: { kind: 'clean_streak', target: 3 },
    conditionText: 'Make 3 clean Sets',
    conditionShort: '3 clean Sets',
    durationSec: 22,
    enables: ['vitality'],
    payoffs: ['graces', 'parries'],
    anti: ['graces'],
    tagline: 'Burn all Graces on start; while holding 0 Graces, every Set deals +20 damage and every Parry heals +1 heart.',
    shortVerb: 'Burn all Graces; at 0 Graces: +20/Set & Parry heals',
    openingEffects: [{ do: 'forfeitGrace', count: 'all' }],
    modifiers: { conditionalDamage: [{ when: [C.holdingZero('graces')], amount: 20 }] },
    rules: [on(T.parry(), [E.heal(1)], [C.holdingZero('graces')], 'Iron Heal!')],
  }),
  evo({
    id: 'second-chance:clover-miracle',
    weaponId: 'second-chance',
    slotIndex: 2,
    name: 'Three-Leaf Miracle',
    icon: 'lorc/clover',
    condition: { kind: 'parry_feat', mode: 'any', target: 3 },
    conditionText: 'Land 3 Parries',
    conditionShort: 'Land 3 Parries',
    durationSec: 20,
    oneShot: true,
    enables: ['board_wipe'],
    payoffs: ['graces', 'parries'],
    anti: ['graces'],
    tagline: 'Parrying while holding 3+ Graces burns all Graces (min 3) to trigger a full Board Wipe, then this evolution ends.',
    shortVerb: '1-shot: Parry w/ 3+ Graces burns all → Board Wipe',
    rules: [
      on(
        T.parry(),
        [{ do: 'forfeitGrace', count: 'all', minRequired: 3, thenEffects: [E.wipe(), E.endEvo] }],
        [C.holdingAtLeast('graces', 3)],
        'Clover Wipe!',
      ),
    ],
  }),

  // ══ 42. FORTUNE TOKEN ════════════════════════════════════════════════════
  evo({
    id: 'fortune-token:lucky-coin',
    weaponId: 'fortune-token',
    slotIndex: 0,
    name: 'Grace Mint',
    icon: 'delapouite/token',
    condition: { kind: 'resource_action', action: 'grace_gained', target: 3 },
    conditionText: 'Gain 3 Graces',
    conditionShort: 'Gain 3 Graces',
    durationSec: 20,
    enables: ['coins', 'color_pink', 'board_power'],
    payoffs: ['graces'],
    tagline: 'Every Grace gained drops +10 battle coins, turns 1 card Pink, and adds +6 damage to current board cards.',
    shortVerb: 'Gaining Grace: +10¢, 1 Pink card & +6 current cards',
    rules: [
      on(
        T.graceGained,
        [E.coins(10), { do: 'transformBoardCards', target: 'random', count: 1, toColor: 'purple' }, E.empowerCards(6)],
        undefined,
        'Grace Mint!',
      ),
    ],
  }),
  evo({
    id: 'fortune-token:clover-field',
    weaponId: 'fortune-token',
    slotIndex: 1,
    name: 'Clover Expansion',
    icon: 'delapouite/flower-emblem',
    condition: { kind: 'resource_action', action: 'grace_gained', target: 3 },
    conditionText: 'Gain 3 Graces',
    conditionShort: 'Gain 3 Graces',
    durationSec: 20,
    enables: ['field_size', 'board_power'],
    payoffs: ['graces', 'field_size'],
    anti: ['graces'],
    tagline: 'Forfeit 1 Grace (if held) on every 2nd Set to grow the field by +3 (up to 21) and add +1 permanent damage to the bottom row.',
    shortVerb: 'Every 2nd Set: spend 1 Grace → grow +3 & +1 row',
    rules: [
      on(
        T.set,
        [{ do: 'forfeitGrace', count: 1, minRequired: 1, thenEffects: [E.grow(3), E.empowerSlots(1, 'bottom_row')] }],
        [C.holdingAtLeast('graces', 1)],
        { callout: 'Clover +3!', everyNth: 2 },
      ),
    ],
  }),
  evo({
    id: 'fortune-token:wishing-well',
    weaponId: 'fortune-token',
    slotIndex: 2,
    name: 'Wishing Well',
    icon: 'delapouite/well',
    condition: { kind: 'synergy_delta', attr: 'coins', target: 25 },
    conditionText: 'Earn 25 battle coins',
    conditionShort: 'Earn 25¢',
    durationSec: 20,
    enables: ['graces', 'echoes'],
    payoffs: ['coins'],
    anti: ['coins'],
    tagline: 'Spend 10 battle coins (if held) on every 3rd Set to gain +1 Grace and double your next weapon trigger.',
    shortVerb: 'Every 3rd Set: spend 10¢ → +1 Grace & next proc ×2',
    rules: [
      on(
        T.set,
        [{ do: 'spendCoins', amount: 10, requireHeld: true, thenEffects: [E.grace(1), E.doubleNext] }],
        [C.holdingAtLeast('coins', 10)],
        { callout: 'Wish Granted!', everyNth: 3 },
      ),
    ],
  }),

  // ══ 43. GRACE CONDUIT ════════════════════════════════════════════════════
  evo({
    id: 'grace-conduit:judgement-beam',
    weaponId: 'grace-conduit',
    slotIndex: 0,
    name: 'Judgement Beam',
    icon: 'lorc/angel-outfit',
    condition: { kind: 'shape_set', shape: 'diamond', target: 3 },
    conditionText: 'Match 3 Triangle Sets',
    conditionShort: '3 Triangle Sets',
    durationSec: 20,
    enables: ['destruction'],
    payoffs: ['graces', 'shape_triangle'],
    anti: ['graces'],
    tagline: 'Forfeit 1 Grace (if held) on any all-Triangle Set to fire crossing row-and-column lasers and permanently add +4 laser damage.',
    shortVerb: 'Triangle Set spends 1 Grace → cross lasers & +4 perm',
    rules: [
      on(
        T.set,
        [
          {
            do: 'forfeitGrace',
            count: 1,
            minRequired: 1,
            thenEffects: [E.laser(A.cross), E.scale('laserDamage', { amount: 4 })],
          },
        ],
        [C.trait({ shape: 'diamond' }), C.holdingAtLeast('graces', 1)],
        'Judgement!',
      ),
    ],
  }),
  evo({
    id: 'grace-conduit:hymn-of-light',
    weaponId: 'grace-conduit',
    slotIndex: 1,
    name: 'Shaded Grace',
    icon: 'delapouite/church',
    condition: { kind: 'board_state', check: 'graces_held_at_least', threshold: 1, setsRequired: 4 },
    conditionText: 'Match 4 Sets while holding 1+ Grace',
    conditionShort: '4 Sets w/ Grace',
    durationSec: 20,
    enables: ['shading', 'destruction'],
    payoffs: ['graces', 'shading'],
    anti: ['shading', 'graces'],
    tagline: 'Switch Shading ON for 20s; using or forfeiting a Grace flattens Shading back to Solid for +40 damage and a guaranteed laser.',
    shortVerb: 'Shading 20s; spend Grace → flatten (+40 & laser)',
    openingEffects: [E.shading(20000)],
    rules: [
      on(T.graceUsed, [{ do: 'quenchShading', bonusDamage: 40, triggerLaser: true }], [C.shadingActive], 'Hymn Beam!'),
      on(T.graceForfeited, [{ do: 'quenchShading', bonusDamage: 40, triggerLaser: true }], [C.shadingActive], 'Hymn Beam!'),
    ],
  }),
  evo({
    id: 'grace-conduit:seraph-halo',
    weaponId: 'grace-conduit',
    slotIndex: 2,
    name: 'Seraph Halo',
    icon: 'lorc/spiked-halo',
    condition: { kind: 'parry_feat', mode: 'any', target: 3 },
    conditionText: 'Land 3 Parries',
    conditionShort: 'Land 3 Parries',
    durationSec: 20,
    enables: ['graces', 'board_power'],
    payoffs: ['parries', 'destruction'],
    anti: ['destruction'],
    tagline: 'Every Parry grants +1 Grace and shields Marked and Holo cards from blasts, adding +1 permanent slot damage per shield.',
    shortVerb: 'Parries +1 Grace; shield Marked/Holos (+1 perm slot)',
    modifiers: { blastShieldSpec: { protect: 'marked_and_holo', slotBonus: 1 } },
    rules: [on(T.parry(), [E.grace(1)], undefined, 'Seraph +1!')],
  }),

  // ══ 44. CHAOS CONDUIT ════════════════════════════════════════════════════
  evo({
    id: 'chaos-conduit:short-fuse-mercy',
    weaponId: 'chaos-conduit',
    slotIndex: 0,
    name: 'Blast Shielding',
    icon: 'delapouite/dynamite',
    condition: { kind: 'weapon_proc', procKind: 'explosion', target: 3 },
    conditionText: 'Trigger 3 explosions',
    conditionShort: '3 explosions',
    durationSec: 20,
    enables: ['graces', 'board_power'],
    payoffs: ['destruction'],
    anti: ['destruction'],
    tagline: 'Convert every explosion into +1 Grace (every 2nd blast) and +1 permanent damage to adjacent slots instead of destroying cards.',
    shortVerb: 'Blasts shield cards → +1 Grace/2nd & +1 perm slots',
    modifiers: { blastShieldSpec: { protect: 'all', slotBonus: 1, graceEveryNth: 2 } },
  }),
  evo({
    id: 'chaos-conduit:static-discharge',
    weaponId: 'chaos-conduit',
    slotIndex: 1,
    name: 'Bolt Conduit',
    icon: 'sbed/electric',
    condition: { kind: 'shape_set', shape: 'squiggle', target: 3 },
    conditionText: 'Match 3 Bolt Sets',
    conditionShort: '3 Bolt Sets',
    durationSec: 20,
    enables: ['shape_bolt'],
    payoffs: ['graces', 'shape_bolt'],
    tagline: 'Spending or gaining a Grace replaces the matched Set with all-Bolt cards and shocks for +15 damage.',
    shortVerb: 'Spend/gain Grace: refill all-Bolts & shock +15',
    rules: [
      on(T.graceUsed, [E.bias({ forceShape: 'squiggle' }, 'matched_slots'), E.damage(15)], undefined, 'Bolt Surge!'),
      on(T.graceGained, [E.bias({ forceShape: 'squiggle' }, 'matched_slots'), E.damage(15)], undefined, 'Bolt Surge!'),
      on(T.graceForfeited, [E.bias({ forceShape: 'squiggle' }, 'matched_slots'), E.damage(15)], undefined, 'Bolt Surge!'),
    ],
  }),
  evo({
    id: 'chaos-conduit:stormglass-core',
    weaponId: 'chaos-conduit',
    slotIndex: 2,
    name: 'Stormglass Echo',
    icon: 'lorc/glass-heart',
    condition: { kind: 'weapon_proc', procKind: 'explosion', target: 3 },
    conditionText: 'Trigger 3 explosions',
    conditionShort: '3 explosions',
    durationSec: 20,
    enables: ['echoes', 'holo'],
    payoffs: ['graces', 'destruction'],
    tagline: 'While holding 3+ Graces, every manual explosion triggers a 50% Echo Set and turns 1 replaced card Holo.',
    shortVerb: '3+ Graces: manual blasts 50% Echo & Holo 1 refill',
    rules: [
      on(
        T.w('explosion'),
        [E.echo, E.bias({ makeHolo: true, count: 1 }, 'next_refill')],
        [C.holdingAtLeast('graces', 3), C.manualOnly, C.chance(50)],
        'Stormglass!',
      ),
    ],
  }),

  // ══ 45. SEEKER LENS ══════════════════════════════════════════════════════
  evo({
    id: 'seeker-lens:hoarders-glare',
    weaponId: 'seeker-lens',
    slotIndex: 0,
    name: "Hoarder's Glare",
    icon: 'lorc/light-bulb',
    condition: { kind: 'resource_action', action: 'unhinted_set', target: 4 },
    conditionText: 'Make 4 unhinted Sets',
    conditionShort: '4 unhinted Sets',
    durationSec: 20,
    isWorkhorse: true,
    enables: ['hints'],
    payoffs: ['hints'],
    tagline: 'Every Set deals +4 base damage per Hint you hold.',
    shortVerb: 'Every Set +4 base damage per Hint held',
    modifiers: { hintHeldDamage: 4 },
  }),
  evo({
    id: 'seeker-lens:seeker-swarm',
    weaponId: 'seeker-lens',
    slotIndex: 1,
    name: 'Hint Bounties',
    icon: 'lorc/chained-arrow-heads',
    condition: { kind: 'resource_action', action: 'hint_used_or_gained', target: 3 },
    conditionText: 'Use or gain 3 Hints',
    conditionShort: '3 Hint actions',
    durationSec: 20,
    enables: ['marks', 'sticky'],
    payoffs: ['hints'],
    anti: ['hints'],
    tagline: 'Using a Hint places Marks on all 3 hinted cards and makes them Sticky (+15 bounty each).',
    shortVerb: 'Using Hint Marks all 3 cards & makes Sticky (+15)',
    rules: [
      on(T.hintUsed, [{ do: 'makeSticky', target: 'hinted', extraHealth: 1, bounty: 15, alsoMark: true }], undefined, 'Hint Bounty!'),
    ],
  }),
  evo({
    id: 'seeker-lens:eureka-flash',
    weaponId: 'seeker-lens',
    slotIndex: 2,
    name: 'Blind Genius',
    icon: 'delapouite/idea',
    condition: { kind: 'resource_action', action: 'unhinted_set', target: 3 },
    conditionText: 'Make 3 unhinted Sets',
    conditionShort: '3 unhinted Sets',
    durationSec: 22,
    enables: ['board_power'],
    payoffs: ['hints'],
    anti: ['hints'],
    tagline: 'Burn all Hints on start; while at 0 Hints, every Set permanently adds +2 damage to all 3 matched board slots.',
    shortVerb: 'Burn all Hints; at 0 Hints: +2 perm all 3 matched slots',
    openingEffects: [{ do: 'forfeitHints', count: 'all' }],
    rules: [on(T.set, [E.empowerSlots(2, 'matched')], [C.holdingZero('hints')], 'Eureka +2!')],
  }),

  // ══ 46. CRYSTAL ORB ══════════════════════════════════════════════════════
  evo({
    id: 'crystal-orb:time-stop-vault',
    weaponId: 'crystal-orb',
    slotIndex: 0,
    name: 'Crystal Circles',
    icon: 'lorc/floating-crystal',
    condition: { kind: 'shape_set', shape: 'oval', target: 3 },
    conditionText: 'Match 3 Circle Sets',
    conditionShort: '3 Circle Sets',
    durationSec: 20,
    enables: ['hints', 'shape_circle', 'holo'],
    payoffs: ['shape_circle', 'hints'],
    tagline: 'All-Circle Sets grant +1 Hint (every 2nd Set), refill 1 Circle Holo, and permanently raise your max Hints by +1 (max +3).',
    shortVerb: 'Circles: +1 Hint/2nd, 1 Circle Holo & +1 Max Hints',
    rules: [
      on(
        T.set,
        [E.bias({ forceShape: 'oval', makeHolo: true, count: 1 }, 'matched_slots'), E.scale('maxHints', { amount: 1, cap: 3 })],
        [C.trait({ shape: 'oval' })],
        'Crystal Circle!',
      ),
      on(T.set, [E.hint(1)], [C.trait({ shape: 'oval' })], { callout: '+1 Hint!', everyNth: 2 }),
    ],
  }),
  evo({
    id: 'crystal-orb:crystal-garden',
    weaponId: 'crystal-orb',
    slotIndex: 1,
    name: 'Compact Vision',
    icon: 'lorc/gem-pendant',
    condition: { kind: 'resource_action', action: 'hint_used_or_gained', target: 3 },
    conditionText: 'Use or gain 3 Hints',
    conditionShort: '3 Hint actions',
    durationSec: 20,
    enables: ['hints'],
    payoffs: ['hints', 'field_size'],
    anti: ['hints', 'field_size'],
    tagline: 'Using a Hint shrinks the field by 1 (down to 6) and deals +10 damage per missing slot below 12.',
    shortVerb: 'Using Hint shrinks -1 & deals +10/missing slot',
    rules: [on(T.hintUsed, [E.shrink(1), E.damage(10, 'slotsBelow12')], undefined, 'Compact Vision!')],
  }),
  evo({
    id: 'crystal-orb:astral-archive',
    weaponId: 'crystal-orb',
    slotIndex: 2,
    name: 'Astral Cash-In',
    icon: 'lorc/crystal-ball',
    condition: { kind: 'resource_action', action: 'unhinted_set', target: 6 },
    conditionText: 'Make 6 unhinted Sets',
    conditionShort: '6 unhinted Sets',
    durationSec: 20,
    oneShot: true,
    enables: ['echoes'],
    payoffs: ['hints'],
    anti: ['hints'],
    tagline: 'Spend every Hint you hold (min 2, max 3) on your next Set to fire 1 Echo Set per Hint spent, then this evolution ends.',
    shortVerb: '1-shot: spend 2-3 Hints → 1 Echo per Hint spent',
    rules: [
      on(
        T.set,
        [{ do: 'forfeitHints', count: 'all', minRequired: 2, maxSpent: 3, echoPerSpent: true, thenEffects: [E.endEvo] }],
        [C.holdingAtLeast('hints', 2)],
        'Astral Echo!',
      ),
    ],
  }),

  // ══ 49. FORTUNE'S FAVOR ══════════════════════════════════════════════════
  evo({
    id: 'fortunes-favor:golden-touch',
    weaponId: 'fortunes-favor',
    slotIndex: 0,
    name: 'Golden Touch',
    icon: 'willdabeast/gold-bar',
    condition: { kind: 'synergy_delta', attr: 'coins', target: 25 },
    conditionText: 'Earn 25 battle coins',
    conditionShort: 'Earn 25¢',
    durationSec: 20,
    enables: ['coins'],
    payoffs: ['coins', 'board_wipe', 'board_power'],
    anti: ['board_power'],
    tagline: 'Sets deal +1 base per 5 coins (max +20), Board Wipes pay +15 coins, and 10+ permanent slot damage drains into 2× coins and +2 base per 10.',
    shortVerb: '+1/5¢ (max +20); Wipe +15¢; drain 10+ slot → 2×¢',
    modifiers: { setDamagePerScale: [{ scale: 'coinsDiv5', amount: 1, cap: 20 }] },
    rules: [
      on(T.boardWipe, [E.coins(15)], undefined, 'Golden Wipe +15¢!'),
      on(
        T.set,
        [{ do: 'drainSlotPower', mode: 'coins_and_base', coinMult: 2, baseDamagePerTen: 2 }],
        [C.slotPowerAtLeast(10)],
        'Golden Cash-In!',
      ),
    ],
  }),
  evo({
    id: 'fortunes-favor:gold-rush-blast',
    weaponId: 'fortunes-favor',
    slotIndex: 1,
    name: 'Paid Explosives',
    icon: 'delapouite/coins-pile',
    condition: { kind: 'synergy_delta', attr: 'coins', target: 25 },
    conditionText: 'Earn 25 battle coins',
    conditionShort: 'Earn 25¢',
    durationSec: 20,
    enables: ['destruction', 'burn'],
    payoffs: ['coins'],
    anti: ['coins'],
    tagline: 'Spend 5 battle coins (if held) on every Set to blast a 2×2 area and ignite 1 adjacent card.',
    shortVerb: 'Spend 5¢/Set → 2×2 blast & ignite 1 neighbor',
    rules: [
      on(
        T.set,
        [{ do: 'spendCoins', amount: 5, requireHeld: true, thenEffects: [E.explode(A.block(2, 2)), E.ignite(1, 'neighbors')] }],
        [C.holdingAtLeast('coins', 5)],
        'Gold Rush!',
      ),
    ],
  }),
  evo({
    id: 'fortunes-favor:midas-cascade',
    weaponId: 'fortunes-favor',
    slotIndex: 2,
    name: 'Golden Numbers',
    icon: 'lorc/gold-scarab',
    condition: { kind: 'number_set', mode: 'same', target: 3 },
    conditionText: 'Match 3 Same-Number Sets',
    conditionShort: '3 Same-# Sets',
    durationSec: 20,
    enables: ['coins', 'number_same'],
    payoffs: ['number_same', 'coins'],
    anti: ['number_diff'],
    tagline: 'Same-Number Sets drop +8 battle coins and refill 2 cleared slots with Same-Number cards (banning 1-2-3 on them).',
    shortVerb: 'Same-# Sets: +8¢ & refill 2 Same-# (no 1-2-3)',
    rules: [
      on(
        T.set,
        [E.coins(8), E.bias({ forceNumber: 'same_as_matched', count: 2, forbid123: true }, 'matched_slots')],
        [C.trait({ number: 'same' })],
        'Midas +8¢!',
      ),
    ],
  }),

  // ══ 50. FORTUNE'S BLESSING ═══════════════════════════════════════════════
  evo({
    id: 'fortunes-blessing:gilded-oracle',
    weaponId: 'fortunes-blessing',
    slotIndex: 0,
    name: 'Bounty Atlas',
    icon: 'delapouite/two-coins',
    condition: { kind: 'synergy_delta', attr: 'coins', target: 25 },
    conditionText: 'Earn 25 battle coins',
    conditionShort: 'Earn 25¢',
    durationSec: 20,
    enables: ['marks', 'coins', 'hints'],
    payoffs: ['hints', 'marks'],
    tagline: 'Every Hint gained Marks 2 cards, adds +5 coins to every Marked card, and raises Hint bridge odds +5% (max +25%).',
    shortVerb: 'Hints gained Mark 2 (+5¢/Mark) & +5% bridge odds',
    modifiers: { markedCardBonusCoins: 5 },
    rules: [on(T.hintGained, [E.mark(2), E.scale('hintBridgeChance', { amount: 5, cap: 25 })], undefined, 'Bounty Atlas!')],
  }),
  evo({
    id: 'fortunes-blessing:treasure-map',
    weaponId: 'fortunes-blessing',
    slotIndex: 1,
    name: 'Buy-a-Row',
    icon: 'lorc/treasure-map',
    condition: { kind: 'synergy_delta', attr: 'coins', target: 30 },
    conditionText: 'Earn 30 battle coins',
    conditionShort: 'Earn 30¢',
    durationSec: 20,
    enables: ['field_size', 'board_power'],
    payoffs: ['coins'],
    anti: ['coins'],
    tagline: 'Spend 15 battle coins (if held) on every 3rd Set to grow the field by +3 and add +1 permanent damage to the new row.',
    shortVerb: 'Every 3rd Set: spend 15¢ → grow +3 & +1 perm row',
    rules: [
      on(
        T.set,
        [{ do: 'spendCoins', amount: 15, requireHeld: true, thenEffects: [E.grow(3), E.empowerSlots(1, 'new_row')] }],
        [C.holdingAtLeast('coins', 15)],
        { callout: 'Buy-a-Row!', everyNth: 3 },
      ),
    ],
  }),
  evo({
    id: 'fortunes-blessing:sovereign-mint',
    weaponId: 'fortunes-blessing',
    slotIndex: 2,
    name: 'Mint Circles',
    icon: 'lorc/gems',
    condition: { kind: 'shape_set', shape: 'oval', target: 3 },
    conditionText: 'Match 3 Circle Sets',
    conditionShort: '3 Circle Sets',
    durationSec: 20,
    enables: ['shape_circle', 'coins', 'vitality'],
    payoffs: ['shape_circle', 'shape_bolt', 'coins'],
    anti: ['shape_bolt'],
    tagline: 'Banish Bolts from refills; all-Circle Sets drop +5 battle coins, refill 2 Circles, and heal +1 heart every 20 coins earned.',
    shortVerb: 'Banish Bolts; Circles +5¢, 2 Circles & heal/20¢',
    modifiers: { refillBias: { banishShapes: ['squiggle'] } },
    rules: [
      on(T.set, [E.coins(5), E.bias({ forceShape: 'oval', count: 2 }, 'matched_slots')], [C.trait({ shape: 'oval' })], 'Mint +5¢!'),
      on(T.coinsMilestone(20), [E.heal(1)], undefined, 'Mint Heal!'),
    ],
  }),

  // ══ 51. CHRONO SHARD ═════════════════════════════════════════════════════
  evo({
    id: 'chrono-shard:tempo-lock',
    weaponId: 'chrono-shard',
    slotIndex: 0,
    name: 'Blue Freeze Clock',
    icon: 'delapouite/metronome',
    condition: { kind: 'color_set', color: 'green', target: 3 },
    conditionText: 'Match 3 Blue Sets',
    conditionShort: '3 Blue Sets',
    durationSec: 20,
    enables: ['color_blue', 'streaks'],
    payoffs: ['color_blue', 'color_orange', 'streaks'],
    anti: ['color_orange'],
    tagline: 'Banish Orange from refills; all-Blue Sets freeze the foe clock for 3s, refill 2 Blue cards, and add +1 Speed Combo.',
    shortVerb: 'Banish Orange; Blue Sets freeze 3s, 2 Blue & +1 Combo',
    modifiers: { refillBias: { banishColors: ['red'] } },
    rules: [
      on(
        T.set,
        [E.freeze(3000), E.bias({ forceColor: 'green', count: 2 }, 'matched_slots'), E.combo(1)],
        [C.trait({ color: 'green' })],
        'Blue Freeze!',
      ),
    ],
  }),
  evo({
    id: 'chrono-shard:time-sight',
    weaponId: 'chrono-shard',
    slotIndex: 1,
    name: 'Anchor Time',
    icon: 'delapouite/time-synchronization',
    condition: { kind: 'quick_sets', withinMs: 5000, target: 3 },
    conditionText: 'Make 3 quick Sets (<5s)',
    conditionShort: '3 quick (<5s)',
    durationSec: 20,
    enables: ['parries', 'streaks'],
    payoffs: ['board_wipe', 'streaks'],
    anti: ['board_wipe'],
    tagline: 'Cancel the next Board Wipe while active to instead freeze the foe clock 6s and deal +40 damage.',
    shortVerb: 'Cancel next Wipe → freeze foe 6s & deal +40 dmg',
    modifiers: { interceptBoardWipe: { mode: 'time_anchor' } },
    openingEffects: [{ do: 'cancelNextWipe', onCancelEffects: [E.freeze(6000), E.damage(40)] }],
  }),
  evo({
    id: 'chrono-shard:chronosphere',
    weaponId: 'chrono-shard',
    slotIndex: 2,
    name: 'Bolt Overclock',
    icon: 'lorc/sands-of-time',
    condition: { kind: 'shape_set', shape: 'squiggle', target: 3 },
    conditionText: 'Match 3 Bolt Sets',
    conditionShort: '3 Bolt Sets',
    durationSec: 20,
    enables: ['shape_bolt', 'streaks'],
    payoffs: ['shape_bolt', 'streaks'],
    tagline: 'Every all-Bolt Set adds +2 Speed Combo, refills 1 Bolt card, and extends every other active evolution by +2s.',
    shortVerb: 'Bolt Sets: +2 Combo, 1 Bolt & extend other evos +2s',
    rules: [
      on(
        T.set,
        [E.combo(2), E.bias({ forceShape: 'squiggle', count: 1 }, 'matched_slots'), E.extend(2000, 'other')],
        [C.trait({ shape: 'squiggle' })],
        'Overclock!',
      ),
    ],
  }),

  // ══ 54. TIME DROP ════════════════════════════════════════════════════════
  evo({
    id: 'time-drop:golden-hour',
    weaponId: 'time-drop',
    slotIndex: 0,
    name: 'Patient Dew',
    icon: 'lorc/stopwatch',
    condition: { kind: 'patient_sets', minGapMs: 5000, target: 3 },
    conditionText: 'Make 3 slow Sets (5s+)',
    conditionShort: '3 slow (5s+)',
    durationSec: 20,
    enables: ['vitality', 'streaks'],
    payoffs: ['streaks', 'burn'],
    anti: ['streaks', 'burn'],
    tagline: 'Slow Sets (5s+) reset Speed Combo for +4s and +1 heart (max 2/evo), and quench your next Fire cascade for +25 damage.',
    shortVerb: 'Slow Sets reset Combo → +4s, +1♥ & quench fire (+25)',
    rules: [
      on(
        T.set,
        [{ do: 'resetCombo', addSeconds: 4, healAmount: 1, maxHealPerEvo: 2 }, { do: 'quenchFires', bonusDamage: 25 }],
        [C.slow(5000)],
        'Patient Dew!',
      ),
    ],
  }),
  evo({
    id: 'time-drop:broken-hourglass',
    weaponId: 'time-drop',
    slotIndex: 1,
    name: 'Sand Shrink',
    icon: 'lorc/shattered-glass',
    condition: { kind: 'sets_or_proc', procKind: 'time', target: 3, altSetsTarget: 5 },
    conditionText: 'Make 5 Sets or gain time 3 times',
    conditionShort: '5 Sets / 3 Time',
    durationSec: 20,
    enables: ['holo'],
    payoffs: ['field_size', 'streaks'],
    anti: ['field_size'],
    tagline: 'Every Time gain shrinks the field by 1 (down to 6) and turns 1 random card Holographic.',
    shortVerb: 'Time gains shrink field -1 & turn 1 card Holo',
    rules: [on(T.w('time'), [E.shrink(1), E.convert('holo', 1)], undefined, 'Sand Shrink!')],
  }),
  evo({
    id: 'time-drop:second-spring',
    weaponId: 'time-drop',
    slotIndex: 2,
    name: 'Shading Dew',
    icon: 'lorc/flower-twirl',
    condition: { kind: 'color_set', color: 'green', target: 3 },
    conditionText: 'Match 3 Blue Sets',
    conditionShort: '3 Blue Sets',
    durationSec: 20,
    enables: ['shading', 'vitality', 'echoes'],
    payoffs: ['shading', 'color_blue', 'streaks'],
    anti: ['shading'],
    tagline: 'Switch Shading ON for 15s; gaining time during Shading flattens Shading back to Solid to heal +1 heart and fire an Echo Set.',
    shortVerb: 'Shading 15s; Time gain flattens → +1♥ & Echo Set',
    openingEffects: [E.shading(15000)],
    rules: [
      on(T.w('time'), [{ do: 'quenchShading', healAmount: 1, triggerEcho: true }], [C.shadingActive], 'Shading Dew!'),
    ],
  }),

  // ══ 55. TEMPORAL RIFT ════════════════════════════════════════════════════
  evo({
    id: 'temporal-rift:deja-vu',
    weaponId: 'temporal-rift',
    slotIndex: 0,
    name: 'Déjà Vu Trio',
    icon: 'delapouite/backward-time',
    condition: { kind: 'weapon_proc', procKind: 'echo', target: 3 },
    conditionText: 'Trigger 3 Echoes',
    conditionShort: 'Trigger 3 Echoes',
    durationSec: 20,
    enables: ['number_diff', 'streaks', 'echoes'],
    payoffs: ['echoes', 'streaks'],
    tagline: 'Every Echo Set adds +2s to the clock (without re-triggering Rift) and refills its 3 cleared slots as a 1-2-3 trio.',
    shortVerb: 'Echo Sets add +2s clock & refill a 1-2-3 trio',
    modifiers: { echoRefillBias: { balanced123: true } },
    rules: [on(T.echoSet, [E.time(2, true), E.bias({ balanced123: true }, 'echo_slots')], undefined, 'Déjà Vu +2s!')],
  }),
  evo({
    id: 'temporal-rift:rewind-ward',
    weaponId: 'temporal-rift',
    slotIndex: 1,
    name: 'Parry Rewind',
    icon: 'lorc/clockwork',
    condition: { kind: 'parry_feat', mode: 'any', target: 3 },
    conditionText: 'Land 3 Parries',
    conditionShort: 'Land 3 Parries',
    durationSec: 20,
    enables: ['links', 'echoes'],
    payoffs: ['parries', 'links'],
    tagline: 'Parrying rewinds 1 destroyed Link back onto the board (or creates 1 Link) and triggers a 50% Echo Set.',
    shortVerb: 'Parries rewind/create 1 Link & 50% Echo Set',
    rules: [
      on(T.parry(), [{ do: 'rewindLink', count: 1, fallbackCreate: true }], undefined, 'Rewind!'),
      on(T.parry(), [E.echo], [C.chance(50)], 'Parry Echo!'),
    ],
  }),
  evo({
    id: 'temporal-rift:paradox-loop',
    weaponId: 'temporal-rift',
    slotIndex: 2,
    name: 'Echo Bank',
    icon: 'lorc/time-trap',
    condition: { kind: 'weapon_proc', procKind: 'echo', target: 3 },
    conditionText: 'Trigger 3 Echoes',
    conditionShort: 'Trigger 3 Echoes',
    durationSec: 20,
    oneShot: true,
    enables: ['board_wipe'],
    payoffs: ['echoes'],
    anti: ['echoes'],
    tagline: 'Suppress your next 3 Echoes to store them; your next manual Set detonates them into a full Board Wipe, then ends.',
    shortVerb: '1-shot: bank 3 Echoes → next manual Set Wipes Board',
    modifiers: { suppressEchoBankCount: 3 },
    rules: [
      on(
        T.manualSet,
        [{ do: 'releaseBankedEchoes', wipeAtCount: 3 }, E.endEvo],
        [{ kind: 'bankedEchoesAtLeast', n: 3 }],
        'Paradox Wipe!',
      ),
    ],
  }),

  // ══ 56. CATALYST PRISM ═══════════════════════════════════════════════════
  evo({
    id: 'catalyst-prism:ignition-catalyst',
    weaponId: 'catalyst-prism',
    slotIndex: 0,
    name: 'Holo Siphon',
    icon: 'delapouite/prism',
    condition: { kind: 'special_cards_matched', cardTag: 'holo', target: 3, perSet: true },
    conditionText: 'Match 3 Sets with a Holo card',
    conditionShort: '3 Holo Sets',
    durationSec: 20,
    enables: ['board_power', 'streaks'],
    payoffs: ['holo'],
    anti: ['holo'],
    tagline: 'Drain 1 Holo card from the board on Set to add +1 permanent damage to all 3 matched slots and extend other evos +2s.',
    shortVerb: 'Sets drain 1 Holo → +1 perm slots & +2s other evos',
    rules: [
      on(
        T.set,
        [{ do: 'drainHolo', count: 1 }, E.empowerSlots(1, 'matched'), E.extend(2000, 'other')],
        [C.holoOnBoardAtLeast(1)],
        'Holo Siphon!',
      ),
    ],
  }),
  evo({
    id: 'catalyst-prism:prism-cannon',
    weaponId: 'catalyst-prism',
    slotIndex: 1,
    name: 'Triangle Prism Beam',
    icon: 'skoll/laser-burst',
    condition: { kind: 'shape_set', shape: 'diamond', target: 3 },
    conditionText: 'Match 3 Triangle Sets',
    conditionShort: '3 Triangle Sets',
    durationSec: 20,
    enables: ['destruction', 'shape_triangle', 'holo'],
    payoffs: ['prism', 'shape_triangle'],
    tagline: 'Rainbow Sets and all-Triangle Sets both fire a row laser and turn 1 replaced card into a Triangle Holo.',
    shortVerb: 'Rainbows & Triangles fire row laser + 1 Triangle Holo',
    rules: [
      on(
        T.rainbow,
        [E.laser(A.row), E.bias({ forceShape: 'diamond', makeHolo: true, count: 1 }, 'matched_slots')],
        undefined,
        'Prism Beam!',
      ),
      on(
        T.set,
        [E.laser(A.row), E.bias({ forceShape: 'diamond', makeHolo: true, count: 1 }, 'matched_slots')],
        [C.trait({ shape: 'diamond' })],
        { callout: 'Triangle Beam!', maxPerTurn: 1 },
      ),
    ],
  }),
  evo({
    id: 'catalyst-prism:harmonic-convergence',
    weaponId: 'catalyst-prism',
    slotIndex: 2,
    name: 'Spectrum Collapse',
    icon: 'delapouite/star-formation',
    condition: { kind: 'special_cards_matched', cardTag: 'holo', target: 4, perSet: true },
    conditionText: 'Match 4 Sets with a Holo card',
    conditionShort: '4 Holo Sets',
    durationSec: 20,
    oneShot: true,
    enables: ['board_power'],
    payoffs: ['holo'],
    anti: ['holo'],
    tagline: 'When 3+ Holo cards sit on board, drain them all on your next Set for +20 damage each and +2 permanent slot damage, then ends.',
    shortVerb: '1-shot: drain 3+ Holos → +20 ea & +2 perm slots',
    rules: [
      on(
        T.set,
        [{ do: 'drainHolo', count: 'all', damageEach: 20, slotBonusEach: 2 }, E.endEvo],
        [C.holoOnBoardAtLeast(3)],
        'Collapse!',
      ),
    ],
  }),

  // ══ 57. ENCORE MASK ══════════════════════════════════════════════════════
  evo({
    id: 'encore-mask:second-act',
    weaponId: 'encore-mask',
    slotIndex: 0,
    name: 'Encore Echo',
    icon: 'delapouite/ticket',
    condition: { kind: 'resource_action', action: 'any_evolution_started', target: 3 },
    conditionText: 'Trigger 3 evolutions',
    conditionShort: 'Trigger 3 Evos',
    durationSec: 20,
    enables: ['echoes', 'color_pink'],
    payoffs: ['streaks', 'echoes'],
    tagline: "Whenever another weapon's evolution ends, fire 1 Echo Set (max 1 per turn) and replace 2 cleared cards with Pink cards.",
    shortVerb: 'Ally evo ends → Echo Set (max 1/turn) & 2 Pink refills',
    rules: [
      on(
        T.evoEnd(true),
        [E.echo, E.bias({ forceColor: 'purple', count: 2 }, 'echo_slots')],
        undefined,
        { callout: 'Encore Echo!', maxPerTurn: 1 },
      ),
    ],
  }),
  evo({
    id: 'encore-mask:curtain-of-gold',
    weaponId: 'encore-mask',
    slotIndex: 1,
    name: 'Quick Curtain',
    icon: 'delapouite/theater-curtains',
    condition: { kind: 'quick_sets', withinMs: 5000, target: 3 },
    conditionText: 'Make 3 quick Sets (<5s)',
    conditionShort: '3 quick (<5s)',
    durationSec: 20,
    enables: ['coins', 'streaks'],
    payoffs: ['streaks'],
    anti: ['streaks'],
    tagline: "Cut other evolutions' duration in half so Encore Mask's +20 & ×1.3 finale triggers twice as often and pays +10 battle coins.",
    shortVerb: 'Halve ally evo duration → 2× finales & +10¢ each',
    modifiers: { otherEvoDurationScale: 0.5, encoreFinaleCoins: 10 },
  }),
  evo({
    id: 'encore-mask:standing-ovation',
    weaponId: 'encore-mask',
    slotIndex: 2,
    name: 'Standing Ovation',
    icon: 'delapouite/hand-ok',
    condition: { kind: 'color_set', color: 'purple', target: 3 },
    conditionText: 'Match 3 Pink Sets',
    conditionShort: '3 Pink Sets',
    durationSec: 20,
    enables: ['vitality', 'max_hearts'],
    payoffs: ['color_pink', 'streaks'],
    tagline: 'Whenever another evolution ignites, heal +1 heart (max 2 per wave) and permanently add +1 Max Heart (once per fight).',
    shortVerb: 'Ally evo starts → heal +1♥ (2/wave) & +1 Max♥ (once)',
    rules: [
      on(T.evoStart(true), [E.heal(1)], undefined, { callout: 'Ovation +1♥!', maxPerWave: 2 }),
      on(T.evoStart(true), [E.emptyHeart(1, { fill: true, maxPerFight: 1 })], undefined, {
        callout: '+1 Max♥!',
        maxPerFight: 1,
      }),
    ],
  }),

  // ══ 58. ECHO STONE (Anchor) ══════════════════════════════════════════════
  evo({
    id: 'echo-stone:resonance-wave',
    weaponId: 'echo-stone',
    slotIndex: 0,
    name: 'Resonance Wave',
    icon: 'lorc/resonance',
    condition: { kind: 'weapon_proc', procKind: 'echo', target: 3 },
    conditionText: 'Trigger 3 Echoes',
    conditionShort: 'Trigger 3 Echoes',
    durationSec: 22,
    enables: ['echoes'],
    payoffs: ['hazards', 'marks', 'holo'],
    tagline: 'Echoes prioritize Traps, Marks, and Holo cards; each trap defused permanently adds +20% Echo chance.',
    shortVerb: 'Smart Echoes (Traps/Marks/Holo); defuse → +20% perm',
    modifiers: { echoPriority: 'hazards_marks_holo' },
    rules: [on(T.defused, [E.scale('echoChance', { amount: 20 })], undefined, 'Resonance +20%!')],
  }),
  evo({
    id: 'echo-stone:lullaby-chime',
    weaponId: 'echo-stone',
    slotIndex: 1,
    name: 'Buddy Gem',
    icon: 'delapouite/harp',
    condition: { kind: 'weapon_proc', procKind: 'echo', target: 3 },
    conditionText: 'Trigger 3 Echoes',
    conditionShort: 'Trigger 3 Echoes',
    durationSec: 22,
    enables: ['echoes', 'streaks'],
    payoffs: ['echoes'],
    tagline: 'Echoes seek Sets that charge your other evolutions; each evolution triggered adds +10% Echo chance.',
    shortVerb: 'Echoes charge ally evos; each evo +10% perm Echo',
    modifiers: { echoPriority: 'evo_charge' },
    rules: [on(T.evoStart(), [E.scale('echoChance', { amount: 10 })], undefined, 'Buddy +10%!')],
  }),
  evo({
    id: 'echo-stone:echo-bomb-chorus',
    weaponId: 'echo-stone',
    slotIndex: 2,
    name: 'Red Rum',
    icon: 'lorc/echo-ripples',
    condition: { kind: 'color_set', color: 'red', target: 3 },
    conditionText: 'Match 3 Orange Sets',
    conditionShort: '3 Orange Sets',
    durationSec: 20,
    enables: ['color_orange'],
    payoffs: ['echoes'],
    tagline: 'Every card cleared by an Echo Set is replaced by an Orange card.',
    shortVerb: 'Echo Sets replace cleared cards with Orange cards',
    modifiers: { echoRefillBias: { forceColor: 'red' } },
  }),

  // ══ 59. CHAIN REACTION ═══════════════════════════════════════════════════
  evo({
    id: 'chain-reaction:feedback-loop',
    weaponId: 'chain-reaction',
    slotIndex: 0,
    name: 'Feedback Loop',
    icon: 'various-artists/infinity',
    condition: { kind: 'weapon_proc', procKind: 'echo', target: 3 },
    conditionText: 'Trigger 3 Echoes',
    conditionShort: 'Trigger 3 Echoes',
    durationSec: 20,
    isWorkhorse: true,
    enables: ['echoes'],
    payoffs: ['echoes'],
    tagline: 'Every Echo Set adds +10% Echo chance (capped at +40%) and +6 bonus damage for the rest of this evolution.',
    shortVerb: 'Each Echo: +10% Echo (max +40%) & +6 dmg this evo',
    modifiers: { evoLocalEchoChancePerStack: { pctPerEcho: 10, maxPct: 40, damagePerEcho: 6 } },
  }),
  evo({
    id: 'chain-reaction:cascade-beam',
    weaponId: 'chain-reaction',
    slotIndex: 1,
    name: 'Bolt Chain',
    icon: 'lorc/lightning-arc',
    condition: { kind: 'shape_set', shape: 'squiggle', target: 3 },
    conditionText: 'Match 3 Bolt Sets',
    conditionShort: '3 Bolt Sets',
    durationSec: 20,
    enables: ['echoes', 'shape_bolt'],
    payoffs: ['shape_bolt', 'echoes'],
    tagline: 'Manual all-Bolt Sets always Echo once (50% double-Echo), and every Echo replaces 1 cleared card with a Bolt.',
    shortVerb: 'Manual Bolts Echo (50% double); Echoes refill 1 Bolt',
    modifiers: { echoRefillBias: { forceShape: 'squiggle', count: 1 } },
    rules: [
      on(T.manualSet, [E.echo], [C.trait({ shape: 'squiggle' })], 'Bolt Echo!'),
      on(T.manualSet, [E.echo], [C.trait({ shape: 'squiggle' }), C.chance(50)], 'Double Bolt!'),
    ],
  }),
  evo({
    id: 'chain-reaction:crystal-choir',
    weaponId: 'chain-reaction',
    slotIndex: 2,
    name: 'Ground the Circuit',
    icon: 'lorc/crystal-wand',
    condition: { kind: 'shape_set', shape: 'squiggle', exclude: true, target: 3 },
    conditionText: 'Match 3 non-Bolt Sets',
    conditionShort: '3 non-Bolt',
    durationSec: 22,
    enables: ['destruction'],
    payoffs: ['shape_bolt', 'echoes'],
    anti: ['shape_bolt'],
    tagline: 'Banish Bolts from refills; every non-Bolt Echo discharges for +25 damage and fires a full row laser.',
    shortVerb: 'Banish Bolts; non-Bolt Echoes +25 & full row laser',
    modifiers: { refillBias: { banishShapes: ['squiggle'] } },
    rules: [on(T.echoSet, [E.damage(25), E.laser(A.row)], [C.trait({ noShape: 'squiggle' })], 'Discharged!')],
  }),

  // ══ 60. CASCADE CORE ═════════════════════════════════════════════════════
  evo({
    id: 'cascade-core:wildfire-echo',
    weaponId: 'cascade-core',
    slotIndex: 0,
    name: 'Wildfire Echo',
    icon: 'lorc/flame-spin',
    condition: { kind: 'color_set', color: 'red', target: 3 },
    conditionText: 'Match 3 Orange Sets',
    conditionShort: '3 Orange Sets',
    durationSec: 20,
    enables: ['color_orange', 'board_power', 'burn'],
    payoffs: ['burn', 'color_blue'],
    anti: ['color_blue'],
    tagline: 'Banish Blue from refills; every burned card refills Orange and permanently adds +1 damage to its board slot.',
    shortVerb: 'Banish Blue; burned cards refill Orange & +1 perm slot',
    modifiers: { refillBias: { banishColors: ['green'] } },
    rules: [
      on(T.burned, [E.bias({ forceColor: 'red' }, 'burned_slots'), E.empowerSlots(1, 'last_burned')], undefined, 'Wildfire +1!'),
    ],
  }),
  evo({
    id: 'cascade-core:ember-swarm',
    weaponId: 'cascade-core',
    slotIndex: 1,
    name: 'Number Cascade',
    icon: 'delapouite/burning-forest',
    condition: { kind: 'number_set', mode: 'diff', target: 3 },
    conditionText: 'Match 3 1-2-3 Sets',
    conditionShort: '3× 1-2-3 Sets',
    durationSec: 20,
    enables: ['burn', 'number_diff'],
    payoffs: ['number_diff', 'number_same', 'echoes'],
    anti: ['number_same'],
    tagline: 'Forbid Same-Number refills; every Echo Set ignites 2 cards synchronously and refills its 3 cleared slots as a balanced 1-2-3 trio.',
    shortVerb: 'No Same-#; Echo Sets ignite 2 & refill 1-2-3 trio',
    modifiers: { echoRefillBias: { balanced123: true }, refillBias: { forbidSameNumber: true } },
    rules: [on(T.echoSet, [E.ignite(2), E.bias({ balanced123: true }, 'echo_slots')], undefined, 'Ember 1-2-3!')],
  }),
  evo({
    id: 'cascade-core:solar-flare-loop',
    weaponId: 'cascade-core',
    slotIndex: 2,
    name: 'Vent the Core',
    icon: 'lorc/sun',
    condition: { kind: 'weapon_proc', procKind: 'echo', target: 3 },
    conditionText: 'Trigger 3 Echoes',
    conditionShort: 'Trigger 3 Echoes',
    durationSec: 20,
    oneShot: true,
    enables: ['vitality'],
    payoffs: ['burn', 'echoes'],
    anti: ['burn', 'echoes'],
    tagline: "Cancel your next 2 Echo ignitions to permanently add +10 damage to Cascade Core's Echoes and heal +1 heart, then ends.",
    shortVerb: '1-shot: cancel 2 Echo fires → +10 perm Echo & +1♥',
    modifiers: { cancelEchoIgnitions: { count: 2, bonusEchoDamage: 10, healAmount: 1 } },
  }),

  // ══ 61. LINK STONE (connector) ═══════════════════════════════════════════
  evo({
    id: 'connector:living-loom',
    weaponId: 'connector',
    slotIndex: 0,
    name: 'Living Loom',
    icon: 'lorc/chained-heart',
    condition: { kind: 'resource_action', action: 'link_created', target: 4 },
    conditionText: 'Create 4 Links',
    conditionShort: 'Create 4 Links',
    durationSec: 20,
    enables: ['links', 'board_power'],
    payoffs: ['links'],
    tagline: 'Every Set creates +1 Link; Linked board slots permanently gain +1 damage whenever either linked partner is cleared.',
    shortVerb: 'Every Set Links +1; Link kills add +1 perm slots',
    rules: [
      on(T.set, [E.link(1)], undefined, 'Loom Link!'),
      on(T.linkGone, [E.empowerSlots(1, 'linked')], undefined, 'Loom +1!'),
    ],
  }),
  evo({
    id: 'connector:stitch-and-mend',
    weaponId: 'connector',
    slotIndex: 1,
    name: 'Stitch & Mend',
    icon: 'lorc/sewing-needle',
    condition: { kind: 'resource_action', action: 'link_destroyed', target: 4 },
    conditionText: 'Destroy 4 Links',
    conditionShort: 'Destroy 4 Links',
    durationSec: 20,
    enables: ['vitality'],
    payoffs: ['links', 'sticky'],
    anti: ['sticky'],
    tagline: 'Every 3rd Link destroyed heals +1 heart and strips Sticky health off both Linked cards for +12 damage each.',
    shortVerb: 'Every 3rd Link kill: heal +1♥ & strip Sticky (+12 ea)',
    rules: [
      on(T.linkGone, [E.heal(1), { do: 'stripSticky', target: 'linked', damageEach: 12 }], undefined, {
        callout: 'Stitched!',
        everyNth: 3,
      }),
    ],
  }),
  evo({
    id: 'connector:circuit-breaker',
    weaponId: 'connector',
    slotIndex: 2,
    name: 'Circuit Breaker',
    icon: 'lorc/circuitry',
    condition: { kind: 'resource_action', action: 'link_destroyed', target: 4 },
    conditionText: 'Destroy 4 Links',
    conditionShort: 'Destroy 4 Links',
    durationSec: 20,
    oneShot: true,
    enables: ['board_wipe'],
    payoffs: ['links'],
    anti: ['links'],
    tagline: 'Snap every active Link on board at once for +8 damage each; if 5+ Links snap, trigger a full Board Wipe, then ends.',
    shortVerb: '1-shot: snap all Links (+8 ea; 5+ Wipes Board)',
    rules: [
      on(
        T.set,
        [{ do: 'snapAllLinks', damagePerLink: 8, wipeAtCount: 5 }, E.endEvo],
        [C.linksAtLeast(1)],
        'Circuit Break!',
      ),
    ],
  }),

  // ══ 62. WEB SPINNER (web-weaver) ═════════════════════════════════════════
  evo({
    id: 'web-weaver:silk-snare',
    weaponId: 'web-weaver',
    slotIndex: 0,
    name: 'Sticky Web',
    icon: 'lorc/cobweb',
    condition: { kind: 'resource_action', action: 'link_destroyed', target: 4 },
    conditionText: 'Destroy 4 Links',
    conditionShort: 'Destroy 4 Links',
    durationSec: 20,
    enables: ['sticky', 'marks'],
    payoffs: ['links', 'sticky'],
    tagline: 'Linked positions automatically catch newly dealt cards as Sticky (+12 bounty) and Marked.',
    shortVerb: 'Linked refills arrive Sticky (+12 bounty) & Marked',
    modifiers: { linkedRefillStickyMarked: { bounty: 12 } },
  }),
  evo({
    id: 'web-weaver:web-of-echoes',
    weaponId: 'web-weaver',
    slotIndex: 1,
    name: 'Triangle Web',
    icon: 'lorc/spider-web',
    condition: { kind: 'shape_set', shape: 'diamond', target: 3 },
    conditionText: 'Match 3 Triangle Sets',
    conditionShort: '3 Triangle Sets',
    durationSec: 20,
    enables: ['shape_triangle', 'echoes'],
    payoffs: ['shape_triangle', 'links'],
    tagline: 'Manual Sets matching a Triangle inside a Link replace both linked slots with Triangles and fire a 50% Echo Set.',
    shortVerb: 'Linked Triangle Set → refill Triangles & 50% Echo',
    rules: [
      on(T.manualSet, [E.bias({ forceShape: 'diamond' }, 'linked_slots')], [C.cardInSet('link_triangle')], 'Triangle Web!'),
      on(T.manualSet, [E.echo], [C.cardInSet('link_triangle'), C.chance(50)], 'Web Echo!'),
    ],
  }),
  evo({
    id: 'web-weaver:gilded-gossamer',
    weaponId: 'web-weaver',
    slotIndex: 2,
    name: 'Gilded Web',
    icon: 'lorc/gem-chain',
    condition: { kind: 'resource_action', action: 'link_destroyed', target: 4 },
    conditionText: 'Destroy 4 Links',
    conditionShort: 'Destroy 4 Links',
    durationSec: 20,
    enables: ['coins', 'holo', 'links'],
    payoffs: ['links', 'board_wipe'],
    tagline: 'Linked cards destroyed drop +3 battle coins; every Board Wipe instantly Links 3 new pairs and turns 2 cards Holo.',
    shortVerb: 'Link kills +3¢; Board Wipes Link 3 & Holo 2',
    rules: [
      on(T.linkGone, [E.coins(3)], undefined, '+3¢'),
      on(T.boardWipe, [E.link(3), E.convert('holo', 2)], undefined, 'Gilded Web!'),
    ],
  }),

  // ══ 63. NEURAL NETWORK ═══════════════════════════════════════════════════
  evo({
    id: 'neural-network:synapse-surge',
    weaponId: 'neural-network',
    slotIndex: 0,
    name: 'Synapse Bolts',
    icon: 'lorc/brain',
    condition: { kind: 'resource_action', action: 'link_created', target: 4 },
    conditionText: 'Create 4 Links',
    conditionShort: 'Create 4 Links',
    durationSec: 20,
    enables: ['shape_bolt', 'streaks'],
    payoffs: ['links'],
    tagline: 'Creating a Link replaces 1 linked card with a Bolt and adds +1 Speed Combo.',
    shortVerb: 'New Links convert 1 card to Bolt & add +1 Combo',
    rules: [
      on(T.linkCreated, [E.bias({ forceShape: 'squiggle', count: 1 }, 'linked_slots'), E.combo(1)], undefined, 'Synapse!'),
    ],
  }),
  evo({
    id: 'neural-network:deep-learning',
    weaponId: 'neural-network',
    slotIndex: 1,
    name: 'Shading Network',
    icon: 'lorc/processor',
    condition: { kind: 'resource_action', action: 'link_created', target: 4 },
    conditionText: 'Create 4 Links',
    conditionShort: 'Create 4 Links',
    durationSec: 20,
    enables: ['shading', 'links', 'hints'],
    payoffs: ['shading', 'links'],
    tagline: 'Switch Shading ON for 15s; every Shaded Set Links 2 pairs and grants +1 Hint (every 2nd Shaded Set).',
    shortVerb: 'Shading 15s; Shaded Sets Link 2 & +1 Hint/2nd',
    openingEffects: [E.shading(15000)],
    rules: [
      on(T.set, [E.link(2)], [C.trait({ shaded: true })], 'Neural Link!'),
      on(T.set, [E.hint(1)], [C.trait({ shaded: true })], { callout: '+1 Hint!', everyNth: 2 }),
    ],
  }),
  evo({
    id: 'neural-network:hivemind-singularity',
    weaponId: 'neural-network',
    slotIndex: 2,
    name: 'Compact Hivemind',
    icon: 'lorc/brainstorm',
    condition: { kind: 'resource_action', action: 'link_destroyed', target: 4 },
    conditionText: 'Destroy 4 Links',
    conditionShort: 'Destroy 4 Links',
    durationSec: 20,
    enables: ['echoes'],
    payoffs: ['links', 'field_size'],
    anti: ['field_size'],
    tagline: 'Shrink the field by 3 (down to 6); Links pulled on <=9-card boards deal 2× damage and trigger a 50% Echo Set (max 1/turn).',
    shortVerb: 'Shrink -3; on ≤9 cards Links 2× & 50% Echo (1/turn)',
    openingEffects: [E.shrink(3)],
    modifiers: { conditionalMultiplier: [{ when: [C.boardAtMost(9), C.linksAtLeast(1)], multiplier: 2 }] },
    rules: [
      on(T.linkGone, [E.echo], [C.boardAtMost(9), C.chance(50)], { callout: 'Hivemind Echo!', maxPerTurn: 1 }),
    ],
  }),

  // ══ 64. ECHO CHAMBER ═════════════════════════════════════════════════════
  evo({
    id: 'echo-chamber:overclock-web',
    weaponId: 'echo-chamber',
    slotIndex: 0,
    name: 'Same-Number Chamber',
    icon: 'lorc/radar-sweep',
    condition: { kind: 'number_set', mode: 'same', target: 3 },
    conditionText: 'Match 3 Same-Number Sets',
    conditionShort: '3 Same-# Sets',
    durationSec: 20,
    enables: ['number_same', 'board_power'],
    payoffs: ['number_same', 'links'],
    tagline: 'Cards pulled through a Link refill with the same Number and permanently add +1 damage to their board slot.',
    shortVerb: 'Linked refills keep Same-# & gain +1 perm slot dmg',
    modifiers: { linkedRefillSameNumber: { slotBonus: 1 } },
  }),
  evo({
    id: 'echo-chamber:acoustic-vault',
    weaponId: 'echo-chamber',
    slotIndex: 1,
    name: 'Silent Chamber',
    icon: 'lorc/satellite',
    condition: { kind: 'resource_action', action: 'link_destroyed', target: 4 },
    conditionText: 'Destroy 4 Links',
    conditionShort: 'Destroy 4 Links',
    durationSec: 20,
    enables: ['board_power', 'streaks'],
    payoffs: ['destruction', 'links'],
    anti: ['destruction'],
    tagline: 'Prevent blasts from destroying Linked cards; instead, blasts add +1 permanent damage to hit Linked slots and +2s clock (1/Set).',
    shortVerb: 'Blasts shield Linked cards → +1 perm slot & +2s',
    modifiers: { blastShieldSpec: { protect: 'linked', slotBonus: 1, secondsOncePerSet: 2 } },
  }),
  evo({
    id: 'echo-chamber:chrono-symphony',
    weaponId: 'echo-chamber',
    slotIndex: 2,
    name: 'Ground & Echo',
    icon: 'lorc/psychic-waves',
    condition: { kind: 'shape_set', shape: 'squiggle', target: 3 },
    conditionText: 'Match 3 Bolt Sets',
    conditionShort: '3 Bolt Sets',
    durationSec: 20,
    oneShot: true,
    enables: ['shape_circle', 'echoes', 'streaks'],
    payoffs: ['shape_bolt'],
    anti: ['shape_bolt'],
    tagline: 'When 3+ Bolts sit on board, ground all Bolts into Circles for 1 Echo Set per 3 discharged (max 2) and +3s clock, then ends.',
    shortVerb: '1-shot: ground 3+ Bolts → Circles, up to 2 Echo & +3s',
    rules: [
      on(
        T.set,
        [
          {
            do: 'transformBoardCards',
            target: 'all_of_shape',
            fromShape: 'squiggle',
            toShape: 'oval',
            echoPerDischarged: { divisor: 3, maxEchoes: 2 },
            bonusSeconds: 3,
          },
          E.endEvo,
        ],
        [{ kind: 'traitOnBoardAtLeast', shape: 'squiggle', n: 3 }],
        'Grounded!',
      ),
    ],
  }),
];

// ─── Lookup Tables & Clean Helper Exports ───────────────────────────────────

export const WEAPON_EVOLUTION_MAP: ReadonlyMap<string, WeaponEvolutionDef> = new Map(
  WEAPON_EVOLUTIONS.map(e => [e.id, e]),
);

const EVOLUTIONS_BY_WEAPON: ReadonlyMap<string, readonly WeaponEvolutionDef[]> = (() => {
  const map = new Map<string, WeaponEvolutionDef[]>();
  for (const e of WEAPON_EVOLUTIONS) {
    const list = map.get(e.weaponId) ?? [];
    list.push(e);
    map.set(e.weaponId, list);
  }
  for (const list of map.values()) {
    list.sort((a, b) => a.slotIndex - b.slotIndex);
  }
  return map;
})();

/** Total count of authored per-weapon evolutions (192). */
export const EVOLUTION_COUNT = WEAPON_EVOLUTIONS.length;

/** Total count of Armory weapons with authored evolutions (64). */
export const EVOLUTION_WEAPON_COUNT = EVOLUTIONS_BY_WEAPON.size;

/** Return the 3 evolutions (`slotIndex: 0 | 1 | 2`) for an Armory weapon, in slot order. */
export const evolutionsForWeapon = (weaponId: string): readonly WeaponEvolutionDef[] =>
  EVOLUTIONS_BY_WEAPON.get(weaponId) ?? [];

/** Return the default Slot A (`slotIndex: 0`) evolution for an Armory weapon. */
export const defaultEvolutionForWeapon = (weaponId: string): WeaponEvolutionDef | undefined =>
  EVOLUTIONS_BY_WEAPON.get(weaponId)?.[0];

/** Look up a single evolution definition by ID (or undefined if not found). */
export const getWeaponEvolution = (evoId: string): WeaponEvolutionDef | undefined =>
  WEAPON_EVOLUTION_MAP.get(evoId);

/** True when `id` is one of the 192 canonical per-weapon evolution IDs. */
export const isWeaponEvolutionId = (id: string): boolean => WEAPON_EVOLUTION_MAP.has(id);

/** Ultra-concise HUD verb (<= 58 chars) with safe fallback to `tagline`. */
export const evolutionShortVerb = (def: WeaponEvolutionDef): string => def.shortVerb ?? def.tagline;

/** Player-facing CVD-safe trigger description for `def`. */
export const evolutionConditionText = (def: WeaponEvolutionDef, colorblind = false): string => {
  if (def.condition.kind === 'color_set' || def.condition.kind === 'trait_cycle') {
    return formatEvolutionConditionText(def.condition, colorblind);
  }
  return def.conditionText;
};

/** Compact CVD-safe HUD condition badge for `def` (<= 22 chars). */
export const evolutionConditionShort = (def: WeaponEvolutionDef, colorblind = false): string => {
  if (def.condition.kind === 'color_set' || (def.condition.kind === 'trait_cycle' && def.condition.attr === 'color')) {
    return formatEvolutionConditionShort(def.condition, colorblind);
  }
  return def.conditionShort ?? def.conditionText;
};
