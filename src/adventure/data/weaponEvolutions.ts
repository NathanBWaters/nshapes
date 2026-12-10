/**
 * Per-Weapon Evolutions: ALL 180 curated permanent/ascending & 1-shot evolutions across all
 * 60 Armory weapons (60 × 3: Slot 0, Slot 1, Slot 2) powering the 30-Node Synergy Graph and
 * NShapes' Exponential Scaling ("Big Number Go Up") 4-axis multiplier system.
 *
 * Design laws enforced by `npm run validate:synergies` (`docs/build-and-evolution-philosophy.md`):
 *  - Zero universal stat-stick chassis: every evolution's twist IS its reward.
 *  - Difficulty-to-Trigger ↔ Scaling Ceiling rubric:
 *      • Tier 1 Easy (`ascensionTargetStep: 2`): gentle stepped/additive scaling.
 *      • Tier 2 Tactical (`ascensionTargetStep: 1`): steady per-source `×Mult` + second-order engines.
 *      • Tier 3 Hard Mastery & 1-Shots (`ascensionTargetStep: 0`): steep compounding `×Mult`, Slot/Card
 *        multipliers, and permanent fight-long cash-ins.
 *  - Strict 1-sentence clarity (`<= 155` chars), `shortVerb <= 58` chars, clean 5% intervals, CVD-safe
 *    Orange/Blue/Pink & Circle/Triangle/Bolt.
 *  - Rare straightforward workhorses (`isWorkhorse: true`, strictly <= 10 of 180).
 *  - High-focus 1-shot finishers (`oneShot: true`, `lifecycle: 'one_shot'`, ending via `endEvolution`).
 *  - All 180 canonical IDs preserved 1-to-1 with `bounties.ts` and persisted saves.
 */
import type { Color, Shape } from '@/types';
import type { IconName } from '@/components/Icon';
import { cardColorCode, cardColorLabel } from '@/utils/cardColors';
import { formatShapeName } from '@/utils/cardVisuals';
import type { EvolutionCondition, WeaponEvolutionDef, WeaponEvolutionLifecycle } from '../types';
import type {
  Area,
  CardInSetTag,
  Condition,
  Effect,
  FightCounterKey,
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
import { EVO_COUNTER_PASS, type EvoCounterOverride } from './evoCounterPass';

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
  firstOfWave: { on: 'firstSetOfWave' } as Trigger,
  evoStart: (otherOnly?: boolean): Trigger => (otherOnly ? { on: 'evolutionStart', otherOnly: true } : { on: 'evolutionStart' }),
  evoAscend: (otherOnly?: boolean): Trigger => (otherOnly ? { on: 'evolutionAscend', otherOnly: true } : { on: 'evolutionAscend' }),
  evoEnd: (otherOnly?: boolean): Trigger => (otherOnly ? { on: 'evolutionEnd', otherOnly: true } : { on: 'evolutionEnd' }),
  rainbow: { on: 'rainbow' } as Trigger,
  mistake: { on: 'mistake' } as Trigger,
  healed: { on: 'healed' } as Trigger,
  overheal: { on: 'overheal' } as Trigger,
  healBlocked: { on: 'healBlocked' } as Trigger,
  hurt: { on: 'hurt' } as Trigger,
  shieldBlocked: { on: 'shieldBlocked' } as Trigger,
  shieldGained: { on: 'shieldGained' } as Trigger,
  bonusCard: { on: 'bonusCardMatched' } as Trigger,
  markedMatched: { on: 'markedMatched' } as Trigger,
  parry: (perfect?: boolean): Trigger => (perfect ? { on: 'parry', perfect: true } : { on: 'parry' }),
  parrySkipped: { on: 'parrySkipped' } as Trigger,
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
  hasShield: { kind: 'hasShield' } as Condition,
  fullHpAndShield: { kind: 'fullHpAndShield' } as Condition,
  board: (n: number): Condition => ({ kind: 'boardAtLeast', n }),
  boardAtMost: (n: number): Condition => ({ kind: 'boardAtMost', n }),
  rainbow: { kind: 'rainbowSet' } as Condition,
  trait: (match: TraitPredicate): Condition => ({ kind: 'traitMatch', match }),
  quick: (ms: number): Condition => ({ kind: 'timeSinceLastSetAtMost', ms }),
  slow: (ms: number): Condition => ({ kind: 'timeSinceLastSetAtLeast', ms }),
  diff: (n: number): Condition => ({ kind: 'diffCount', n }),
  hinted: { kind: 'hintedSet' } as Condition,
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
  heal: (amount: number | 'full', maxPerEvo?: number): Effect =>
    maxPerEvo !== undefined ? { do: 'heal', amount, maxPerEvo } : { do: 'heal', amount },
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
  times: (times: number): Effect => ({ do: 'nextSetMultiplier', times }),
  combo: (amount: number): Effect => ({ do: 'comboStep', amount }),
  link: (count: number): Effect => ({ do: 'link', count }),
  convert: (to: 'power' | 'gold' | 'holo', count: number, area?: Area): Effect =>
    area ? { do: 'convert', to, count, area } : { do: 'convert', to, count },
  mark: (count: number): Effect => ({ do: 'markCard', count }),
  shield: (amount: number, scope?: 'fight' | 'wave'): Effect =>
    scope ? { do: 'shield', amount, scope } : { do: 'shield', amount },
  forfeitShield: (amount: number, thenEffects?: Effect[]): Effect => ({
    do: 'forfeitShield',
    amount,
    ...(thenEffects ? { thenEffects } : {}),
  }),
  spendTime: (seconds: number, thenEffects?: Effect[]): Effect => ({
    do: 'spendTime',
    seconds,
    ...(thenEffects ? { thenEffects } : {}),
  }),
  emptyHeart: (amount: number, opts?: { fill?: boolean; maxPerFight?: number }): Effect => ({
    do: 'emptyHeart',
    amount,
    ...(opts?.fill ? { fill: true } : {}),
    ...(opts?.maxPerFight !== undefined ? { maxPerFight: opts.maxPerFight } : {}),
  }),
  shading: (ms: number): Effect => ({ do: 'triggerShading', ms }),
  bias: (
    bias: RefillBiasSpec,
    scope: 'next_refill' | 'matched_slots' | 'echo_slots' | 'burned_slots' | 'linked_slots' | 'reused_slots' = 'matched_slots',
  ): Effect => ({ do: 'setRefillBias', bias, scope }),
  scale: (stat: FightScalingKey, opts: { amount?: number; multiply?: number; cap?: number; oncePerFight?: boolean }): Effect => ({
    do: 'addFightScaling',
    stat,
    ...opts,
  }),
  multAdd: (
    amount: number,
    opts?: { key?: string; label?: string; per?: Scale; cap?: number; evoCounterKey?: FightCounterKey; oncePerFight?: boolean; synergy?: SynergyAttrId },
  ): Effect => ({
    do: 'addFightMult',
    mode: 'add',
    amount,
    ...opts,
  }),
  multX: (
    amount: number,
    opts?: { key?: string; label?: string; per?: Scale; cap?: number; evoCounterKey?: FightCounterKey; oncePerFight?: boolean; synergy?: SynergyAttrId },
  ): Effect => ({
    do: 'addFightMult',
    mode: 'multiply',
    amount,
    ...opts,
  }),
  scaleSlots: (
    factor: number,
    target: SlotPowerTarget = 'all',
    opts?: { minAdd?: number; capPerSlot?: number },
  ): Effect => ({
    do: 'scaleSlotPower',
    factor,
    target,
    ...opts,
  }),
  multCards: (
    factor: number,
    target: 'all' | 'holo' | 'marked' | 'sticky' | 'matched_row' = 'all',
    minAdd?: number,
  ): Effect => ({
    do: 'multiplyCardPower',
    factor,
    target,
    ...(minAdd !== undefined ? { minAdd } : {}),
  }),
  ascend: (target: 'self' | 'other' | 'all' = 'other', amount = 1): Effect => ({
    do: 'ascendEvolution',
    target,
    amount,
  }),
  echo: { do: 'autoSet' } as Effect,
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

const procTriggerText = (procKind: WeaponTriggerKind | 'own', target: number): string => {
  switch (procKind) {
    case 'explosion': return `Trigger ${target} explosions`;
    case 'laser': return `Fire ${target} lasers`;
    case 'fire': return `Start ${target} fires`;
    case 'ricochet': return `Trigger ${target} ricochets`;
    case 'echo': return `Trigger ${target} Echoes`;
    case 'heal': return `Trigger ${target} heals`;
    case 'coin': return `Gain coins ${target} times`;
    case 'time': return `Gain bonus time ${target} times`;
    case 'hint': return `Gain Hints ${target} times`;
    case 'grace': return `Gain Graces ${target} times`;
    case 'growth': return `Grow the board ${target} times`;
    case 'own': return `Trigger this weapon ${target} times`;
  }
};

const procTriggerShort = (procKind: WeaponTriggerKind, target: number): string => {
  switch (procKind) {
    case 'explosion': return `${target} explosions`;
    case 'laser': return `${target} lasers`;
    case 'fire': return `${target} fires`;
    case 'ricochet': return `${target} ricochets`;
    case 'echo': return `${target} Echoes`;
    case 'heal': return `${target} heals`;
    case 'coin': return `${target} coin gains`;
    case 'time': return `${target} time gains`;
    case 'hint': return `${target} Hint gains`;
    case 'grace': return `${target} Grace gains`;
    case 'growth': return `${target} board grows`;
  }
};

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
          ? `Make ${cond.target} matches without ${label} in a row`
          : `Make ${cond.target} matches without ${label}`;
      }
      return cond.consecutive
        ? `Make ${cond.target} ${label} matches in a row`
        : `Make ${cond.target} ${label} matches`;
    }
    case 'shape_set': {
      if (cond.shape === 'all_diff') {
        return cond.consecutive
          ? `Make ${cond.target} Geo Matches (3 different shapes) in a row`
          : `Make ${cond.target} Geo Matches (3 different shapes)`;
      }
      const label = cond.shape === 'any_same' ? 'same-shape' : shapeSingular(cond.shape);
      if (cond.exclude && cond.shape !== 'any_same') {
        return `Make ${cond.target} matches without ${shapePlural(cond.shape)}`;
      }
      return cond.consecutive
        ? `Make ${cond.target} ${label} matches in a row`
        : `Make ${cond.target} ${label} matches`;
    }
    case 'number_set':
      if (cond.mode === 'diff') {
        return cond.consecutive
          ? `Make ${cond.target} Ascending Matches (1-2-3) in a row`
          : `Make ${cond.target} Ascending Matches (1-2-3)`;
      }
      return cond.consecutive
        ? `Make ${cond.target} same-number matches in a row`
        : `Make ${cond.target} same-number matches`;
    case 'exact_diff_traits': {
      if (cond.onlyDiffAttr) {
        return cond.consecutive
          ? `Make ${cond.target} matches in a row where only the ${cond.onlyDiffAttr} differs`
          : `Make ${cond.target} matches where only the ${cond.onlyDiffAttr} differs`;
      }
      if (cond.onlySameAttr) {
        return `Make ${cond.target} matches with ${cond.diffCount} different features and the same ${cond.onlySameAttr}`;
      }
      const featLabel = cond.diffCount === 1 ? 'only 1 different feature' : `${cond.diffCount} different features`;
      return cond.consecutive
        ? `Make ${cond.target} matches in a row with ${featLabel}`
        : `Make ${cond.target} matches with ${featLabel}`;
    }
    case 'rainbow_set':
      return cond.consecutive
        ? `Make ${cond.target} Rainbow Matches in a row`
        : `Make ${cond.target} Rainbow Matches`;
    case 'board_geometry':
      return `Make ${cond.target} matches in a single row`;
    case 'trait_cycle':
      if (cond.attr === 'color') {
        return `Make an ${colorText('red', colorblind)}, ${colorText('green', colorblind)}, and ${colorText('purple', colorblind)} match`;
      }
      if (cond.attr === 'shape') {
        return `Make a ${shapeSingular('oval')}, ${shapeSingular('diamond')}, and ${shapeSingular('squiggle')} match`;
      }
      return 'Make an all-1s, all-2s, and all-3s match';
    case 'quick_sets':
      return `Make ${cond.target} quick matches (under ${cond.withinMs / 1000}s)`;
    case 'clean_streak':
      return `Make ${cond.target} clean matches`;
    case 'patient_sets':
      return `Make ${cond.target} slow matches (${cond.minGapMs / 1000}s+ wait)`;
    case 'combo_reach':
      return `Reach ${cond.minCombo}× Speed Combo ${cond.setsRequired ?? 3} times`;
    case 'snowball_reach':
      return `Reach ${cond.target} Snowball`;
    case 'special_cards_matched': {
      const label =
        cond.cardTag === 'boosted'
          ? 'boosted'
          : cond.cardTag === 'holo'
            ? 'Holo'
            : cond.cardTag === 'wild'
              ? 'Wild'
              : cond.cardTag === 'marked'
                ? 'Marked'
                : cond.cardTag === 'chained'
                  ? 'Chained'
                  : cond.cardTag;
      if (cond.exclude) return `Make ${cond.target} matches without ${label} cards`;
      if (cond.perSet) return `Make ${cond.target} matches on ${label} cards`;
      return cond.inSingleSet
        ? `Match ${cond.target}+ ${label} cards in one match`
        : `Match ${cond.target} ${label} cards`;
    }
    case 'trick_payout':
      return `Trigger ${cap(cond.trick)} ${cond.target} times`;
    case 'weapon_proc':
      return procTriggerText(cond.procKind, cond.target);
    case 'sets_or_proc':
      return `Make ${cond.altSetsTarget} matches or ${procTriggerText(cond.procKind, cond.target).toLowerCase()}`;
    case 'synergy_delta':
      if (cond.attr === 'coins') return `Earn ${cond.target} battle coins`;
      if (cond.attr === 'burn') return `Burn ${cond.target} cards`;
      return `Gain +${cond.target} ${SYNERGY_ATTR_META[cond.attr].label}`;
    case 'board_state': {
      const n = cond.setsRequired ?? 3;
      switch (cond.check) {
        case 'board_at_least': return `Score ${n} matches on a ${cond.threshold}+ card board`;
        case 'board_at_most': return `Score ${n} matches on ${cond.threshold} or fewer cards`;
        case 'hearts_full': return `Make ${n} matches at full hearts`;
        case 'graces_held_at_least': return `Make ${n} matches while holding ${cond.threshold}+ Grace`;
        case 'has_shield': return `Make ${n} matches while Shielded`;
      }
      return `Score ${n} matches meeting board state`;
    }
    case 'parry_feat':
      switch (cond.mode) {
        case 'full_hearts': return `Land ${cond.target} Parries at full hearts`;
        case 'parry_or_rainbow': return `Land ${cond.target} Parries or Rainbow Matches`;
        default: return `Land ${cond.target} Parries`;
      }
    case 'hazard_feat':
      return `Clear ${cond.target} ${cap(cond.hazardKind)} cards`;
    case 'resource_action':
      switch (cond.action) {
        case 'hint_used_or_gained': return `Use or gain ${cond.target} Hints`;
        case 'unhinted_set': return `Make ${cond.target} unhinted matches`;
        case 'hinted_set': return `Make ${cond.target} Hinted matches`;
        case 'non_marked_set': return `Make ${cond.target} matches without Marks`;
        case 'grace_gained': return `Gain ${cond.target} Graces`;
        case 'shield_gained': return `Gain ${cond.target} Overshields`;
        case 'shield_blocked': return `Block ${cond.target} hits with Overshields`;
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
      }
    case 'understudy_mirror':
      return `Trigger your left weapon ${cond.target ?? 3} times`;
  }
};

/** Compact CVD-safe HUD condition badge (plain English). */
export const formatEvolutionConditionShort = (cond: EvolutionCondition, colorblind = false): string => {
  switch (cond.kind) {
    case 'color_set': {
      const label = cond.color === 'any_same' ? 'same-color' : colorText(cond.color, colorblind);
      if (cond.exclude && cond.color !== 'any_same') {
        return `${cond.target} without ${label}`;
      }
      return cond.consecutive ? `${cond.target} ${label} in a row` : `${cond.target} ${label}`;
    }
    case 'shape_set': {
      if (cond.shape === 'all_diff') return `${cond.target} Geo Matches`;
      const label = cond.shape === 'any_same' ? 'same-shape' : shapePlural(cond.shape);
      if (cond.exclude && cond.shape !== 'any_same') return `${cond.target} without ${shapePlural(cond.shape)}`;
      return cond.consecutive ? `${cond.target} ${label} in a row` : `${cond.target} ${label}`;
    }
    case 'trait_cycle':
      if (cond.attr === 'color') return 'Orange + Blue + Pink';
      if (cond.attr === 'shape') return 'Circle, Triangle, Bolt';
      return '1s, 2s, and 3s';
    case 'snowball_reach':
      return `${cond.target} Snowball`;
    case 'sets_or_proc':
      return `${cond.altSetsTarget} matches or ${procTriggerShort(cond.procKind, cond.target)}`;
    case 'understudy_mirror':
      return cond.mode === 'left_weapon_proc' ? `Left weapon ${cond.target ?? 3}×` : 'Mirror left';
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
  cooldownMs?: number;
  oneShot?: boolean;
  lifecycle?: WeaponEvolutionLifecycle;
  difficultyTier?: 1 | 2 | 3;
  ascensionTargetStep?: number;
  isWorkhorse?: boolean;
  enables: readonly SynergyAttrId[];
  payoffs: readonly SynergyAttrId[];
  anti?: readonly SynergyAttrId[];
  tagline: string;
  shortVerb: string;
  rules?: Rule[];
  modifiers?: Modifiers;
  openingEffects?: Effect[];
  onAscend?: Effect[];
  resetCounters?: readonly FightCounterKey[];
}

const DEFAULT_ASCEND_STEP: Record<1 | 2 | 3, number> = { 1: 2, 2: 1, 3: 0 };

const stripEffectRecursive = (
  effects: readonly Effect[] | undefined,
  opts: { stripFightMult?: boolean; stripNextSetMult?: boolean }
): Effect[] | undefined => {
  if (!effects) return undefined;
  const out: Effect[] = [];
  for (const eff of effects) {
    if (opts.stripFightMult && eff.do === 'addFightMult') continue;
    if (opts.stripNextSetMult && eff.do === 'nextSetMultiplier') continue;
    if ('thenEffects' in eff && eff.thenEffects && eff.thenEffects.length > 0) {
      const nextThen = stripEffectRecursive(eff.thenEffects, opts);
      out.push({ ...eff, thenEffects: nextThen ?? [] } as Effect);
    } else {
      out.push(eff);
    }
  }
  return out;
};

const mergeOverrideModifiers = (
  base: Modifiers | undefined,
  ov: EvoCounterOverride | undefined
): Modifiers | undefined => {
  if (!ov) return base;
  const add = ov.addModifiers;
  if (!add && !ov.stripLegacySetMultPerScale && !ov.stripLegacyConditionalMult) return base;
  const out: Modifiers = { ...(base ?? {}) };
  if (ov.stripLegacySetMultPerScale) delete out.setMultPerScale;
  if (ov.stripLegacyConditionalMult) delete out.conditionalMultiplier;
  if (add?.evoDamage) out.evoDamage = [...(out.evoDamage ?? []), ...add.evoDamage];
  if (add?.evoMultiplier) out.evoMultiplier = [...(out.evoMultiplier ?? []), ...add.evoMultiplier];
  if (add?.conditionalDamage) out.conditionalDamage = [...(out.conditionalDamage ?? []), ...add.conditionalDamage];
  if (add?.conditionalMultiplier) {
    out.conditionalMultiplier = [...(out.conditionalMultiplier ?? []), ...add.conditionalMultiplier];
  }
  if (add?.evoGainBonus !== undefined) out.evoGainBonus = (out.evoGainBonus ?? 0) + add.evoGainBonus;
  if (add?.suppressOtherEvos !== undefined) out.suppressOtherEvos = Boolean(out.suppressOtherEvos || add.suppressOtherEvos);
  return Object.keys(out).length > 0 ? out : undefined;
};

const evo = (spec: EvoSpec): WeaponEvolutionDef => {
  const ov: EvoCounterOverride | undefined = EVO_COUNTER_PASS[spec.id];
  const enables = ov?.addEnables
    ? [...new Set<SynergyAttrId>([...spec.enables, ...ov.addEnables])]
    : spec.enables;
  const payoffs = ov?.addPayoffs
    ? [...new Set<SynergyAttrId>([...spec.payoffs, ...ov.addPayoffs])]
    : spec.payoffs;
  const baseAnti = spec.anti ?? [];
  const anti = ov?.addAnti
    ? [...new Set<SynergyAttrId>([...baseAnti, ...ov.addAnti])]
    : baseAnti;
  const synergyTags = [...new Set<SynergyAttrId>([...enables, ...payoffs, ...anti])];
  const primaryAttr = enables[0] ?? payoffs[0] ?? anti[0] ?? 'streaks';
  const tier: 1 | 2 | 3 = spec.difficultyTier ?? (spec.oneShot ? 3 : 2);
  const lifecycle: WeaponEvolutionLifecycle = spec.lifecycle ?? (spec.oneShot ? 'one_shot' : 'permanent');
  const ascStep =
    spec.ascensionTargetStep !== undefined
      ? spec.ascensionTargetStep
      : lifecycle === 'permanent'
        ? DEFAULT_ASCEND_STEP[tier]
        : 0;
  const strippedBaseRules =
    ov && (ov.stripLegacyFightMult || ov.stripLegacyNextSetMult) && spec.rules
      ? spec.rules
          .map(r => ({
            ...r,
            effects: stripEffectRecursive(r.effects, {
              stripFightMult: ov.stripLegacyFightMult,
              stripNextSetMult: ov.stripLegacyNextSetMult,
            }) ?? [],
          }))
          .filter(r => r.effects.length > 0)
      : spec.rules;
  const mergedRules = ov?.addRules
    ? [...(strippedBaseRules ?? []), ...ov.addRules]
    : strippedBaseRules;
  const mergedModifiers = mergeOverrideModifiers(spec.modifiers, ov);
  const strippedBaseOpening =
    ov && ((ov.stripLegacyFightMult && !ov.keepOpeningFightMult) || ov.stripLegacyNextSetMult) && spec.openingEffects
      ? stripEffectRecursive(spec.openingEffects, {
          stripFightMult: ov.stripLegacyFightMult && !ov.keepOpeningFightMult,
          stripNextSetMult: ov.stripLegacyNextSetMult,
        })
      : spec.openingEffects;
  const mergedOpening = ov?.addOpeningEffects
    ? [...(strippedBaseOpening ?? []), ...ov.addOpeningEffects]
    : strippedBaseOpening;
  // `replace_ascend` (~30%) strips old bespoke `onAscend` riders so the shared `{evo}` counter is the clean scaling lever;
  // `augment_ascend` (~50%) preserves existing `onAscend` and optionally appends extra ascend effects.
  const mergedAscend =
    ov?.mode === 'replace_ascend'
      ? ov.addAscendEffects
      : ov?.addAscendEffects
        ? [...(spec.onAscend ?? []), ...ov.addAscendEffects]
        : spec.onAscend;
  return {
    id: spec.id,
    weaponId: spec.weaponId,
    slotIndex: spec.slotIndex,
    name: spec.name,
    tagline: ov?.tagline ?? spec.tagline,
    shortVerb: ov?.shortVerb ?? spec.shortVerb,
    icon: spec.icon,
    accent: SYNERGY_ATTR_META[primaryAttr].color,
    condition: spec.condition,
    conditionText: spec.conditionText,
    conditionShort: spec.conditionShort,
    durationMs: spec.durationSec * 1000,
    ...(spec.cooldownMs !== undefined ? { cooldownMs: spec.cooldownMs } : {}),
    ...(spec.oneShot ? { oneShot: true } : {}),
    lifecycle,
    difficultyTier: tier,
    ...(lifecycle === 'permanent' ? { ascensionTargetStep: ascStep } : {}),
    ...(spec.isWorkhorse ? { isWorkhorse: true } : {}),
    enables,
    payoffs,
    anti,
    synergyTags,
    source: {
      ...(mergedRules && mergedRules.length > 0 ? { rules: mergedRules } : {}),
      ...(mergedModifiers ? { modifiers: mergedModifiers } : {}),
    },
    ...(mergedOpening && mergedOpening.length > 0 ? { openingEffects: mergedOpening } : {}),
    ...(mergedAscend && mergedAscend.length > 0 ? { onAscend: mergedAscend } : {}),
    ...(spec.resetCounters && spec.resetCounters.length > 0 ? { resetCounters: spec.resetCounters } : {}),
    ...(ov?.evoScaling ? { evoScaling: ov.evoScaling } : {}),
  };
};

// ─── ALL 180 CURATED PER-WEAPON EVOLUTIONS (60 Armory Weapons × 3) ──────────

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
    difficultyTier: 1,
    enables: ['destruction'],
    payoffs: ['marks'],
    tagline: 'Matching a Marked card blows up its whole column and adds +4 explosion damage for the rest of the fight.',
    shortVerb: 'Marked cards blow up their column (+4 blast damage)',
    rules: [on(T.markedMatched, [E.explode(A.matchedCol), E.scale('blastDamage', { amount: 4 })], undefined, 'Marked Column!')],
    onAscend: [E.multAdd(0.1)],
  }),
  evo({
    id: 'blast-powder:napalm-payload',
    weaponId: 'blast-powder',
    slotIndex: 1,
    name: 'Napalm Payload',
    icon: 'lorc/flame-tunnel',
    condition: { kind: 'color_set', color: 'red', target: 3 },
    conditionText: 'Make 3 Orange matches',

    conditionShort: '3 Orange matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['burn'],
    payoffs: ['destruction', 'color_orange'],
    tagline: 'Explosions have a 50% chance to light nearby cards on fire and multiply all Burn damage by ×1.25 for the rest of the fight.',
    shortVerb: 'Blasts 50% ignite neighbors & ×1.25 Burn damage',
    rules: [
      on(
        T.w('explosion'),
        [E.ignite(1, 'neighbors'), E.scale('burnMult', { multiply: 1.25 })],
        [C.chance(50)],
        { callout: 'Napalm!', maxPerTurn: 1 },
      ),
    ],
    onAscend: [E.scale('burnMult', { multiply: 1.25 })],
  }),
  evo({
    id: 'blast-powder:supernova-core',
    weaponId: 'blast-powder',
    slotIndex: 2,
    name: 'Supernova Core',
    icon: 'lorc/bombing-run',
    condition: { kind: 'number_set', mode: 'diff', target: 3 },
    conditionText: 'Make 3 Ascending Matches (1-2-3)',

    conditionShort: '3 Ascending Matches (1-2-3)',

    durationSec: 24,
    difficultyTier: 3,
    ascensionTargetStep: 1,
    enables: ['board_wipe'],
    payoffs: ['destruction', 'number_diff'],
    tagline: 'Explosions start with a 5% chance to wipe the board (+10% per Ascending Match (1-2-3)), and each Board Wipe boosts future matches by ×1.35.',

    shortVerb: 'Blasts wipe (+10%/Ascending); Wipes ×1.35',

    resetCounters: ['supernova123'],
    rules: [
      on(T.set, [{ do: 'addEvoCounter', key: 'supernova123', amount: 1 }], [C.trait({ number: 'diff' })]),
      on(
        T.w('explosion'),
        [E.wipe()],
        [{ kind: 'chance', pct: 5, bonusPerStack: { counter: 'supernova123', pctPerStack: 10, maxPct: 100 } }],
        'Supernova!',
      ),
      on(T.boardWipe, [E.multX(1.35)], undefined, { callout: 'Nova ×1.35!', maxPerTurn: 1 }),
    ],
    onAscend: [E.multX(1.25)],
  }),

  // ══ 2. RAINBOW CHARM ═════════════════════════════════════════════════════
  evo({
    id: 'rainbow-charm:spectrum-flare',
    weaponId: 'rainbow-charm',
    slotIndex: 0,
    name: 'Four-Way Prism',
    icon: 'lorc/rainbow-star',
    condition: { kind: 'rainbow_set', target: 3 },
    conditionText: 'Make 3 Rainbow Matches',

    conditionShort: '3 Rainbow Matches',

    durationSec: 20,
    difficultyTier: 3,
    enables: ['shading', 'board_power'],
    payoffs: ['prism', 'shading'],
    tagline: 'Turns Shading ON for 15s (×1.25 matches); 4-feature Rainbows grow their Board-Slot Power by ×1.5 and repeat the ×1.25 boost.',

    shortVerb: 'Shading ON 15s (×1.25); 4-feature Rainbows ×1.5 slots',
    openingEffects: [E.shading(15000), E.multX(1.25)],
    rules: [
      on(
        T.set,
        [E.scaleSlots(1.5, 'matched', { minAdd: 3 }), E.multX(1.25)],
        [C.trait({ fourFeatureRainbow: true })],
        'Four-Way ×1.25!',
      ),
    ],
    onAscend: [E.shading(15000), E.multX(1.25)],
  }),
  evo({
    id: 'rainbow-charm:chroma-cascade',
    weaponId: 'rainbow-charm',
    slotIndex: 1,
    name: 'Parry Refraction',
    icon: 'delapouite/sparkles',
    condition: { kind: 'trait_cycle', attr: 'color' },
    conditionText: 'Match an Orange, Blue, and Pink match',

    conditionShort: 'Orange + Blue + Pink',
    durationSec: 20,
    difficultyTier: 3,
    enables: ['holo', 'color_orange', 'color_blue', 'color_pink'],
    payoffs: ['prism', 'parries'],
    tagline: 'Boosts future matches by ×1.3; Rainbow Matches refill with Orange, Blue, and Pink Holo cards, and Rainbow Parries give 3× next match & ×1.5 future matches.',

    shortVerb: '×1.3 hits; Rainbows refill Holos & Rainbow Parry ×1.5',

    openingEffects: [E.multX(1.3)],
    rules: [
      on(T.rainbow, [E.bias({ triColorHolo: true }, 'matched_slots')], undefined, 'Tri-Holo!'),
      on(T.parry(), [E.times(3), E.multX(1.5)], [C.rainbow], 'Refraction ×1.5!'),
    ],
    onAscend: [E.multX(1.3)],
  }),
  evo({
    id: 'rainbow-charm:prismatic-apotheosis',
    weaponId: 'rainbow-charm',
    slotIndex: 2,
    name: 'Monochrome Collapse',
    icon: 'delapouite/galaxy',
    condition: { kind: 'exact_diff_traits', diffCount: 1, target: 3 },
    conditionText: 'Make 3 matches with only 1 different feature',

    conditionShort: '3 matches (1 differs)',

    durationSec: 20,
    oneShot: true,
    difficultyTier: 3,
    enables: ['destruction', 'board_wipe'],
    payoffs: ['prism'],
    anti: ['prism'],
    tagline: 'Your next single-color match with 1 different feature shatters that color (9+ wipes the board) and boosts future matches by ×1.5, then ends.',

    shortVerb: '1-shot: 1-color match shatters color & ×1.5 future matches',

    rules: [
      on(
        T.set,
        [{ do: 'shatterColor', wipeThreshold: 9 }, E.multX(1.5), E.endEvo],
        [C.diff(1), C.trait({ sameColor: true })],
        'Monochrome ×1.5!',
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
    difficultyTier: 2,
    ascensionTargetStep: 6,
    enables: ['color_orange', 'board_power'],
    payoffs: ['burn', 'field_size'],
    anti: ['field_size'],
    tagline: 'Burned cards refill Orange with +3 Board-Slot Power and shrink the board toward 6, adding +15% match damage per missing card.',

    shortVerb: 'Burns shrink board, refill Orange & +3 Slot Power',
    modifiers: { setMultPerScale: [{ scale: 'slotsBelow12', perUnit: 0.15 }] },
    openingEffects: [E.bias({ forceColor: 'red' }, 'burned_slots')],
    rules: [
      on(
        T.burned,
        [E.bias({ forceColor: 'red' }, 'burned_slots'), E.shrink(1), E.empowerSlots(3, 'last_burned')],
        undefined,
        'Scorched!',
      ),
    ],
    onAscend: [E.scale('burnMult', { multiply: 1.25 })],
  }),
  evo({
    id: 'flint-spark:smelting-forge',
    weaponId: 'flint-spark',
    slotIndex: 1,
    name: 'Steam Quench',
    icon: 'lorc/anvil',
    condition: { kind: 'color_set', color: 'green', target: 3 },
    conditionText: 'Make 3 Blue matches',

    conditionShort: '3 Blue matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['vitality'],
    payoffs: ['color_blue', 'burn'],
    anti: ['burn'],
    tagline: 'Puts out all Fires for ×2.5 future match damage; Blue matches heal 1 heart (up to twice per wave) and boost future matches by ×1.35.',

    shortVerb: 'Stops Fire (×2.5 hits); Blue matches heal 1 & ×1.35',

    openingEffects: [E.multX(2.5)],
    modifiers: { suppressFire: true },
    rules: [
      on(T.set, [E.heal(1)], [C.trait({ color: 'green' })], { callout: 'Steam Mend!', maxPerWave: 2 }),
      on(T.set, [E.multX(1.35)], [C.trait({ color: 'green' })], 'Steam ×1.35!'),
    ],
    onAscend: [E.multX(1.25)],
  }),
  evo({
    id: 'flint-spark:hellfire-corona',
    weaponId: 'flint-spark',
    slotIndex: 2,
    name: 'Wildfire Melt',
    icon: 'lorc/fire-ring',
    condition: { kind: 'weapon_proc', procKind: 'fire', target: 3 },
    conditionText: 'Start 3 fires',
    conditionShort: '3 fires',
    durationSec: 20,
    difficultyTier: 2,
    enables: ['burn', 'destruction'],
    payoffs: ['burn', 'sticky'],
    anti: ['sticky'],
    tagline: 'Burning a Sticky card melts it away, ignites its whole row, and multiplies all Burn damage by ×1.3 for the rest of the fight.',
    shortVerb: 'Burning Sticky melts it, ignites row & ×1.3 Burn',
    rules: [
      on(
        T.stickyBurned,
        [{ do: 'stripSticky', target: 'burned', igniteRow: true }, E.scale('burnMult', { multiply: 1.3 })],
        undefined,
        { callout: 'Meltdown!', maxPerTurn: 1 },
      ),
    ],
    onAscend: [E.scale('burnMult', { multiply: 1.25 })],
  }),

  // ══ 4. PRISMATIC RAY ═════════════════════════════════════════════════════
  evo({
    id: 'prismatic-ray:sweep-beam',
    weaponId: 'prismatic-ray',
    slotIndex: 0,
    name: 'Triangle Prism',
    icon: 'lorc/laser-blast',
    condition: { kind: 'shape_set', shape: 'diamond', target: 3 },
    conditionText: 'Make 3 Triangle matches',

    conditionShort: '3 Triangle matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['destruction', 'shape_triangle'],
    payoffs: ['shape_triangle', 'shape_circle'],
    anti: ['shape_circle'],
    tagline: 'Banishes Circle refills; Triangle matches fire a row laser, turn a row into Triangles, and multiply laser damage by ×1.25.',

    shortVerb: 'Banish Circles; Triangles fire laser & ×1.25 lasers',
    modifiers: {
      refillBias: { banishShapes: ['oval'] },
    },
    rules: [
      on(
        T.set,
        [
          E.laser(A.row),
          { do: 'transformBoardCards', target: 'random_row', toShape: 'diamond' },
          E.scale('blastMult', { multiply: 1.25 }),
        ],
        [C.trait({ shape: 'diamond' })],
        'Triangle Beam!',
      ),
    ],
    onAscend: [E.scale('blastMult', { multiply: 1.25 })],
  }),
  evo({
    id: 'prismatic-ray:prism-refraction',
    weaponId: 'prismatic-ray',
    slotIndex: 1,
    name: 'Holo Refraction',
    icon: 'lorc/beam-wake',
    condition: { kind: 'rainbow_set', target: 3 },
    conditionText: 'Make 3 Rainbow Matches',

    conditionShort: '3 Rainbow Matches',

    durationSec: 20,
    difficultyTier: 3,
    enables: ['destruction'],
    payoffs: ['holo', 'destruction', 'prism'],
    anti: ['holo'],
    tagline: 'Turns 2 cards Holo; lasers hitting a Holo drain it to fire a cross laser and multiply all Blast damage by ×1.35.',
    shortVerb: 'Holo 2; lasers drain Holo for cross laser & ×1.35 Blast',
    openingEffects: [E.convert('holo', 2)],
    rules: [
      on(
        T.laserHitHolo,
        [
          {
            do: 'drainHolo',
            count: 1,
            firePerpLaser: true,
            thenEffects: [E.scale('blastMult', { multiply: 1.35 })],
          },
        ],
        undefined,
        'Refracted ×1.35!',
      ),
    ],
    onAscend: [E.convert('holo', 2), E.multX(1.25)],
  }),
  evo({
    id: 'prismatic-ray:orbital-lance',
    weaponId: 'prismatic-ray',
    slotIndex: 2,
    name: 'Dull the Beam',
    icon: 'delapouite/beam-satellite',
    condition: { kind: 'weapon_proc', procKind: 'laser', target: 3 },
    conditionText: 'Fire 3 lasers',
    conditionShort: '3 lasers',
    durationSec: 20,
    difficultyTier: 1,
    enables: ['marks', 'board_power'],
    payoffs: ['destruction'],
    anti: ['destruction'],
    tagline: 'Instead of destroying cards, lasers Mark them with +80 Card Power and add +35% to all Card Power each time a laser fires.',
    shortVerb: 'Lasers Mark cards (+80 Card Power) & +35% Card Power',
    modifiers: { dullLasers: { markCards: true, cardPowerBonus: 80 } },
    rules: [on(T.w('laser'), [E.scale('cardPowerMult', { amount: 0.35 })], undefined, { callout: 'Marked Beam!', maxPerTurn: 1 })],
    onAscend: [E.scale('cardPowerMult', { amount: 0.35 })],
  }),

  // ══ 5. CHAOS SHARD ═══════════════════════════════════════════════════════
  evo({
    id: 'chaos-shard:pinball-frenzy',
    weaponId: 'chaos-shard',
    slotIndex: 0,
    name: 'Circle Pinball',
    icon: 'lorc/bouncing-sword',
    condition: { kind: 'shape_set', shape: 'oval', target: 3 },
    conditionText: 'Make 3 Circle matches',

    conditionShort: '3 Circle matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['shape_circle', 'destruction'],
    payoffs: ['shape_circle', 'shape_triangle'],
    anti: ['shape_triangle'],
    tagline: 'Banishes Triangles; ricochets hitting Circles bounce +20% more as Circles, and Circle matches multiply Blast damage by ×1.25.',

    shortVerb: 'Banish Triangles; Circle hits bounce & ×1.25 Blast',
    modifiers: {
      refillBias: { banishShapes: ['diamond'] },
      ricochetCircleBonus: { pct: 20, maxPct: 80, refillCircle: true },
    },
    rules: [
      on(T.set, [E.scale('blastMult', { multiply: 1.25 })], [C.trait({ shape: 'oval' })], 'Pinball ×1.25!'),
    ],
    onAscend: [E.scale('blastMult', { multiply: 1.2 })],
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
    difficultyTier: 2,
    enables: ['destruction'],
    payoffs: ['destruction', 'field_size'],
    anti: ['field_size'],
    tagline: 'Ricochets shrink the board toward 6 cards; every card missing below 12 adds +10% bounce chance and +15% match damage.',

    shortVerb: 'Ricochets shrink board, bounce more & boost small-board',
    modifiers: {
      ricochetCompactRebounce: { pctPerMissingSlot: 10, maxPct: 80, shrinkPerHit: 1 },
      setMultPerScale: [{ scale: 'slotsBelow12', perUnit: 0.15 }],
    },
    onAscend: [E.scale('blastMult', { multiply: 1.2 })],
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
    difficultyTier: 3,
    ascensionTargetStep: 1,
    enables: ['destruction', 'board_power'],
    payoffs: ['board_wipe'],
    anti: ['board_wipe'],
    tagline: 'Turns Board Wipes into 8 ricochets with +1 Board-Slot Power, and fires 3 ricochets plus ×1.35 future match damage on activation.',

    shortVerb: 'Board Wipes become 8 ricochets; fire 3 & ×1.35 matches',

    modifiers: { interceptBoardWipe: { mode: 'ricochet_storm' } },
    openingEffects: [E.ricochet(3), E.multX(1.35)],
    onAscend: [E.ricochet(3), E.multX(1.35)],
  }),

  // ══ 6. WAR DRUM (Anchor) ═════════════════════════════════════════════════
  evo({
    id: 'war-drum:battle-cadence',
    weaponId: 'war-drum',
    slotIndex: 0,
    name: 'Battle Cadence',
    icon: 'delapouite/drum',
    condition: { kind: 'quick_sets', withinMs: 5000, target: 3 },
    conditionText: 'Make 3 quick matches (under 5s)',

    conditionShort: '3 quick matches',

    durationSec: 18,
    difficultyTier: 2,
    enables: ['board_power'],
    payoffs: ['streaks'],
    tagline: 'Quick matches (under 5s) add +3 Board-Slot Power in a 3×3 area, and every 3rd quick match multiplies all Board-Slot Power by ×1.35.',

    shortVerb: 'Quick matches add +3 Slot Power (3×3); every 3rd ×1.35 all',

    rules: [
      on(T.set, [E.empowerSlots(3, 'block3x3')], [C.quick(5000)], 'Cadence +3!'),
      on(T.set, [E.scaleSlots(1.35, 'all', { minAdd: 1 })], [C.quick(5000)], { everyNth: 3, callout: 'Cadence ×1.35!' }),
    ],
    onAscend: [E.scaleSlots(1.35, 'all', { minAdd: 1 })],
  }),
  evo({
    id: 'war-drum:thunder-anthem',
    weaponId: 'war-drum',
    slotIndex: 1,
    name: 'Thunder Anthem',
    icon: 'skoll/sound-waves',
    condition: { kind: 'combo_reach', minCombo: 3, setsRequired: 3 },
    conditionText: 'Reach 3× Speed Combo 3 times',
    conditionShort: '3 matches at 3× Combo',

    durationSec: 20,
    difficultyTier: 3,
    ascensionTargetStep: 2,
    enables: ['board_power', 'streaks', 'parries'],
    payoffs: ['streaks', 'parries'],
    tagline: 'Each Speed Combo step adds +15 Card Power to the board; Parries add +2 Combo, +1.5s Stagger, and ×1.35 future match damage.',

    shortVerb: 'Combo adds +15 Card Power; Parries +2 Combo & ×1.35',
    rules: [
      on(T.comboStep, [E.empowerCards(15)], undefined, 'Anthem +15!'),
      on(T.parry(), [E.combo(2), { do: 'extendStagger', ms: 1500 }, E.multX(1.35)], undefined, 'Thunder ×1.35!'),
    ],
    onAscend: [E.multX(1.25)],
  }),
  evo({
    id: 'war-drum:warpath-crescendo',
    weaponId: 'war-drum',
    slotIndex: 2,
    name: 'Warpath Crescendo',
    icon: 'delapouite/trumpet-flag',
    condition: { kind: 'special_cards_matched', cardTag: 'boosted', target: 3, perSet: true },
    conditionText: 'Make 3 matches on boosted cards',

    conditionShort: '3 boosted matches',

    durationSec: 20,
    oneShot: true,
    difficultyTier: 3,
    enables: ['board_power'],
    payoffs: ['streaks', 'board_power'],
    anti: ['streaks'],
    tagline: 'Resets your Speed Combo to add +25% future match damage per step lost and +4 Board-Slot Power everywhere, then ends.',

    shortVerb: '1-shot: cash in Combo for +25% each & +4 Slot Power',
    openingEffects: [
      {
        do: 'resetCombo',
        damagePerStep: 0,
        fightMultPerStep: 0.25,
        thenEffects: [E.empowerSlots(4, 'all')],
      },
      E.endEvo,
    ],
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
    difficultyTier: 1,
    isWorkhorse: true,
    enables: ['streaks', 'shape_bolt'],
    payoffs: ['streaks', 'shape_bolt'],
    tagline: 'Rally Horn sounds every 2nd match instead of every 4th and permanently adds +5 Rally damage each time it fires.',

    shortVerb: 'Rally every 2nd match and +5 permanent Rally damage',

    modifiers: { rallyEveryN: 2 },
    rules: [on(T.rally, [E.scale('rallyDamage', { amount: 5 })], undefined, 'Vanguard +5!')],
    onAscend: [E.scale('rallyDamage', { amount: 5 })],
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
    difficultyTier: 3,
    enables: ['streaks'],
    payoffs: ['parries', 'streaks'],
    tagline: 'Perfect Parrying on a Rally doubles your Rally damage for the rest of the fight, then this evolution ends.',
    shortVerb: '1-shot: Perfect Parry on Rally doubles Rally damage',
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
    conditionText: 'Make 3 same-number matches',

    conditionShort: '3 same-number matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['echoes', 'destruction'],
    payoffs: ['streaks', 'number_same'],
    tagline: 'Every Rally blasts a row, triggers an Echo Match, and multiplies Echo damage by ×1.25 for the rest of the fight.',

    shortVerb: 'Rally blasts a row, fires an Echo & ×1.25 Echo damage',
    rules: [
      on(
        T.rally,
        [E.explode(A.row), E.echo, E.scale('echoDamageMult', { multiply: 1.25 })],
        undefined,
        'Brass Blast!',
      ),
    ],
    onAscend: [E.scale('echoDamageMult', { multiply: 1.25 })],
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
    difficultyTier: 3,
    enables: ['sticky', 'marks'],
    payoffs: ['parries', 'sticky'],
    tagline: 'Parrying with a Piñata fills the whole right column with Piñatas and boosts all future matches by ×1.4 for the rest of the fight.',

    shortVerb: 'Parry with a Piñata: fill right column & ×1.4 matches',

    rules: [
      on(
        T.parry(),
        [
          { do: 'makeSticky', target: 'right_col', extraHealth: 1, bounty: 16, asPinata: true },
          E.multX(1.4),
        ],
        [C.cardInSet('pinata')],
        'Candy Column ×1.4!',
      ),
    ],
    onAscend: [
      { do: 'makeSticky', target: 'random', count: 2, extraHealth: 1, bounty: 16, asPinata: true },
      E.multX(1.25),
    ],
  }),
  evo({
    id: 'pinata:powder-keg',
    weaponId: 'pinata',
    slotIndex: 1,
    name: 'Powder Keg',
    icon: 'delapouite/barrel',
    condition: { kind: 'shape_set', shape: 'oval', target: 3 },
    conditionText: 'Make 3 Circle matches',

    conditionShort: '3 Circle matches',

    durationSec: 20,
    difficultyTier: 3,
    ascensionTargetStep: 1,
    enables: ['board_wipe'],
    payoffs: ['sticky', 'marks', 'shape_circle'],
    tagline: 'Circle matches hang a Piñata; matching 2 Piñatas in one match wipes the whole board and boosts future matches by ×1.5.',

    shortVerb: 'Circles hang Piñata; match 2 to wipe board & ×1.5 matches',

    rules: [
      on(
        T.set,
        [{ do: 'makeSticky', target: 'random', count: 1, extraHealth: 1, bounty: 14, asPinata: true }],
        [C.trait({ shape: 'oval' })],
        'Hang Piñata!',
      ),
      on(
        T.set,
        [E.wipe(), E.multX(1.5)],
        [{ kind: 'cardInSet', tag: 'pinata', min: 2 }],
        'Powder Keg ×1.5!',
      ),
    ],
    onAscend: [E.multX(1.25)],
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
    difficultyTier: 2,
    enables: ['holo'],
    payoffs: ['sticky', 'marks'],
    tagline: 'Cracking a Piñata turns its whole 3×3 area Holo and permanently adds +15% to every Holo shine bonus.',
    shortVerb: 'Cracking a Piñata turns 3×3 Holo (+15% Holo shine)',
    rules: [
      on(
        { on: 'stickyBroken', bountyOnly: true },
        [E.convert('holo', 9, A.around(3, 3)), E.scale('holoMultBonus', { amount: 0.15 })],
        undefined,
        'Holo Jackpot!',
      ),
    ],
    onAscend: [E.scale('holoMultBonus', { amount: 0.15 })],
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
    conditionShort: '3 doubled triggers',
    durationSec: 20,
    difficultyTier: 2,
    enables: ['shape_bolt'],
    payoffs: ['echoes'],
    tagline: 'Whenever Amplifier Coil fires, those slots refill as all Bolts and all future matches grow ×1.15 stronger.',

    shortVerb: 'Amplifier refills all Bolts & ×1.15 future matches',

    rules: [
      on(
        T.set,
        [E.bias({ forceShape: 'squiggle' }, 'matched_slots'), E.multX(1.15)],
        [{ kind: 'weaponTriggeredThisSet', weaponId: 'amplifier-coil' }],
        { callout: 'Overvolt!', maxPerTurn: 1 },
      ),
    ],
    onAscend: [E.doubleNext, E.multX(1.2)],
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
    difficultyTier: 2,
    enables: ['links', 'echoes'],
    payoffs: ['links'],
    tagline: 'Links 3 card pairs; breaking any Link doubles your next weapon trigger and multiplies Link damage by ×1.25.',
    shortVerb: 'Link 3 pairs; broken Links double triggers & ×1.25 Links',
    openingEffects: [E.link(3)],
    rules: [
      on(
        T.linkGone,
        [E.doubleNext, E.scale('linkDamageMult', { multiply: 1.25 })],
        undefined,
        { callout: 'Grid ×2!', maxPerTurn: 2 },
      ),
    ],
    onAscend: [E.link(2), E.scale('linkDamageMult', { multiply: 1.25 })],
  }),
  evo({
    id: 'amplifier-coil:harmonic-overload',
    weaponId: 'amplifier-coil',
    slotIndex: 2,
    name: 'Harmonic Overload',
    icon: 'lorc/lightning-helix',
    condition: { kind: 'resource_action', action: 'any_evolution_started', target: 3 },
    conditionText: 'Trigger 3 weapon evolutions',
    conditionShort: '3 evolutions',
    durationSec: 20,
    oneShot: true,
    difficultyTier: 3,
    enables: ['echoes'],
    payoffs: ['echoes', 'time'],
    anti: ['time'],
    tagline: 'Spends 5 seconds to make your next match deal 3× damage and permanently boost all future matches by ×1.4, then ends.',

    shortVerb: '1-shot: spend 5s for 3× next match & ×1.4 future matches',

    openingEffects: [E.spendTime(5), E.times(3), E.multX(1.4)],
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
    difficultyTier: 2,
    enables: ['links', 'color_pink', 'marks'],
    payoffs: ['marks'],
    tagline: 'Matching a Magnet links its old spot to its new spot, turns the new Magnet Pink, and multiplies Link damage by ×1.25.',
    shortVerb: 'Magnet links old to new spot, turns Pink & ×1.25 Links',
    rules: [
      on(
        T.trick('magnet'),
        [
          { do: 'linkMatchedSlots', oldToNewMagnet: true },
          { do: 'transformBoardCards', target: 'new_magnet', toColor: 'purple' },
          E.scale('linkDamageMult', { multiply: 1.25 }),
        ],
        undefined,
        'Tethered ×1.25!',
      ),
    ],
    onAscend: [E.link(2), E.scale('linkDamageMult', { multiply: 1.25 })],
  }),
  evo({
    id: 'magnet:shrapnel-magnet',
    weaponId: 'magnet',
    slotIndex: 1,
    name: 'Repel Field',
    icon: 'lorc/magnet-blast',
    condition: { kind: 'resource_action', action: 'non_marked_set', target: 3 },
    conditionText: 'Make 3 matches without Marks',

    conditionShort: '3 unmarked matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['destruction'],
    payoffs: ['marks'],
    anti: ['marks'],
    tagline: 'Matches without Marked cards fire a laser down the Magnet row and multiply all Blast and laser damage by ×1.2.',

    shortVerb: 'Unmarked matches fire a Magnet-row laser & ×1.2 Blasts',

    rules: [
      on(
        T.set,
        [E.laser(A.magnetRow, 20), E.scale('blastMult', { multiply: 1.2 })],
        [C.cardInSet('marked', true)],
        'Repel Beam!',
      ),
    ],
    onAscend: [E.scale('blastMult', { multiply: 1.25 })],
  }),
  evo({
    id: 'magnet:gold-detector',
    weaponId: 'magnet',
    slotIndex: 2,
    name: 'Bolt Lodestone',
    icon: 'delapouite/metal-detector',
    condition: { kind: 'shape_set', shape: 'squiggle', target: 3 },
    conditionText: 'Make 3 Bolt matches',

    conditionShort: '3 Bolt matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['shape_bolt', 'marks'],
    payoffs: ['shape_bolt', 'marks'],
    tagline: 'Matching a Magnet in an all-Bolt match refills 2 slots as Bolts and multiplies all Mark damage by ×1.35 for the fight.',

    shortVerb: 'Bolt Magnet Matches refill 2 Bolts & ×1.35 Mark damage',

    rules: [
      on(
        T.trick('magnet'),
        [
          E.bias({ forceShape: 'squiggle', count: 2 }, 'matched_slots'),
          E.scale('markMult', { multiply: 1.35 }),
        ],
        [C.trait({ shape: 'squiggle' })],
        'Lodestone ×1.35!',
      ),
    ],
    onAscend: [E.scale('markMult', { multiply: 1.25 })],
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
    difficultyTier: 2,
    enables: ['echoes'],
    payoffs: ['marks', 'coins'],
    anti: ['coins'],
    tagline: 'Matching a Wanted card spends 10 coins to trigger an Echo Match and multiply Echo damage by ×1.3 for the rest of the fight.',

    shortVerb: 'Wanted spends 10 coins for an Echo & ×1.3 Echo damage',
    rules: [
      on(
        T.trick('bounty'),
        [
          {
            do: 'spendCoins',
            amount: 10,
            requireHeld: true,
            thenEffects: [E.echo, E.scale('echoDamageMult', { multiply: 1.3 })],
          },
        ],
        [C.holdingAtLeast('coins', 10)],
        { callout: 'Hired Gun!', maxPerTurn: 1 },
      ),
    ],
    onAscend: [E.coins(10), E.scale('echoDamageMult', { multiply: 1.25 })],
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
    difficultyTier: 3,
    enables: ['coins'],
    payoffs: ['parries', 'marks'],
    anti: ['marks'],
    tagline: 'Parrying with a Wanted card claims every Wanted card on the board and multiplies all future matches by ×1.45.',

    shortVerb: 'Parry a Wanted card: claim all Wanted & ×1.45 matches',

    rules: [
      on(
        T.parry(),
        [{ do: 'purgeMarks', claimWanted: true }, E.multX(1.45)],
        [C.cardInSet('wanted')],
        'Dead-Eye ×1.45!',
      ),
    ],
    onAscend: [E.multX(1.3)],
  }),
  evo({
    id: 'bounty-poster:witch-hunt',
    weaponId: 'bounty-poster',
    slotIndex: 2,
    name: 'Bribe the Boss',
    icon: 'delapouite/pitchfork',
    condition: { kind: 'synergy_delta', attr: 'coins', target: 30 },
    conditionText: 'Earn 30 battle coins',
    conditionShort: 'Earn 30 coins',
    durationSec: 20,
    difficultyTier: 2,
    ascensionTargetStep: 15,
    enables: ['shields', 'marks'],
    payoffs: ['parries', 'coins'],
    anti: ['parries', 'coins'],
    tagline: 'Skipping a Parry spends 20 coins for an Overshield this wave, 3 Marked cards, and ×1.35 future match damage.',

    shortVerb: 'Skip Parry: spend 20 coins for Shield, 3 Marks & ×1.35',
    rules: [
      on(
        T.parrySkipped,
        [
          {
            do: 'spendCoins',
            amount: 20,
            requireHeld: true,
            thenEffects: [E.shield(1, 'wave'), E.mark(3), E.multX(1.35)],
          },
        ],
        [C.holdingAtLeast('coins', 20)],
        'Bribed ×1.35!',
      ),
    ],
    onAscend: [E.multX(1.2), E.mark(2)],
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
    conditionShort: '3 Mirror Matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['holo', 'board_power'],
    payoffs: ['board_power'],
    tagline: 'Left-right mirror spots trigger Mirror Shard with a 25% Holo chance, and each Mirror trigger boosts Board-Slot Power by +15%.',
    shortVerb: 'Left-right spots trigger Mirror (25% Holo) & +15% Slots',
    modifiers: { mirrorSymmetricAxis: { holoChancePct: 25 } },
    rules: [
      on(
        T.trick('mirror'),
        [E.scale('slotPowerMult', { amount: 0.15 })],
        undefined,
        { callout: 'Mirrored!', maxPerTurn: 1 },
      ),
    ],
    onAscend: [E.scaleSlots(1.25, 'all', { minAdd: 1 })],
  }),
  evo({
    id: 'mirror-shard:looking-glass',
    weaponId: 'mirror-shard',
    slotIndex: 1,
    name: 'Twin Number Lock',
    icon: 'delapouite/door',
    condition: { kind: 'number_set', mode: 'same', target: 3 },
    conditionText: 'Make 3 same-number matches',

    conditionShort: '3 same-number matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['number_same', 'board_power'],
    payoffs: ['number_same', 'number_diff'],
    anti: ['number_diff'],
    tagline: 'Reused Mirror spots never deal 1-2-3 spreads — instead they refill with the same number and gain +4 Board-Slot Power.',
    shortVerb: 'Reused spots refill same number & gain +4 Slot Power',
    rules: [
      on(
        T.trick('mirror'),
        [
          E.bias({ forceNumber: 'same_as_matched', forbid123: true }, 'reused_slots'),
          E.empowerSlots(4, 'reused_slots'),
        ],
        undefined,
        'Locked Slot +4!',
      ),
    ],
    onAscend: [E.scaleSlots(1.3, 'all', { minAdd: 1 })],
  }),
  evo({
    id: 'mirror-shard:silver-reflection',
    weaponId: 'mirror-shard',
    slotIndex: 2,
    name: 'Shattered Glass',
    icon: 'lorc/water-splash',
    condition: { kind: 'trick_payout', trick: 'mirror', target: 4 },
    conditionText: 'Trigger Mirror Shard 4 times',
    conditionShort: '4 Mirror Matches',

    durationSec: 20,
    oneShot: true,
    difficultyTier: 3,
    enables: [],
    payoffs: ['board_power'],
    anti: ['board_power'],
    tagline: 'At 6+ total Board-Slot Power, drains it all for 2.5× damage and +30% future match damage per 10 power drained, then ends.',

    shortVerb: '1-shot: drain 6+ Slot Power for 2.5× & +30% per 10',
    rules: [
      on(
        T.set,
        [
          { do: 'drainSlotPower', mode: 'next_set_mult_damage', damageMult: 2.5, fightMultPerTen: 0.3 },
          E.endEvo,
        ],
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
    conditionText: 'Make 3 matches with only 1 different feature',

    conditionShort: '3 matches (1 differs)',

    durationSec: 20,
    difficultyTier: 3,
    enables: ['hints'],
    payoffs: ['prism', 'shading'],
    anti: ['prism', 'shading'],
    tagline: 'Matches with only 1 different feature deal 1.35× damage; making one during Shading turns Shading off for +1 Hint and ×1.5 future matches.',

    shortVerb: 'One-change matches 1.35×; end Shading for Hint & ×1.5',

    modifiers: { conditionalMultiplier: [{ when: [C.diff(1)], multiplier: 1.35 }] },
    rules: [
      on(
        T.set,
        [{ do: 'quenchShading', thenEffects: [E.hint(1), E.multX(1.5)] }],
        [C.diff(1), C.shadingActive],
        'Flattened ×1.5!',
      ),
    ],
    onAscend: [E.multX(1.25), E.hint(1)],
  }),
  evo({
    id: 'odd-one-out:outlier-surge',
    weaponId: 'odd-one-out',
    slotIndex: 1,
    name: 'Banish Orange',
    icon: 'lorc/spectacle-lenses',
    condition: { kind: 'color_set', color: 'red', exclude: true, target: 3 },
    conditionText: 'Make 3 matches without Orange',

    conditionShort: '3 without Orange',
    durationSec: 22,
    difficultyTier: 2,
    enables: ['streaks'],
    payoffs: ['color_orange', 'prism'],
    anti: ['color_orange', 'prism'],
    tagline: 'Banishes Orange refills; matches without Orange and only 1 different feature add +1 Speed Combo and multiply future matches by ×1.2.',

    shortVerb: 'Banish Orange; one-change matches add +1 Combo & ×1.2',

    modifiers: {
      refillBias: { banishColors: ['red'] },
    },
    rules: [
      on(
        T.set,
        [E.combo(1), E.multX(1.2)],
        [C.diff(1), C.trait({ noColor: 'red' })],
        'Outlier ×1.2!',
      ),
    ],
    onAscend: [E.multX(1.2)],
  }),
  evo({
    id: 'odd-one-out:purity-conductor',
    weaponId: 'odd-one-out',
    slotIndex: 2,
    name: 'Number Lock',
    icon: 'delapouite/puzzle',
    condition: { kind: 'number_set', mode: 'same', target: 3 },
    conditionText: 'Make 3 same-number matches',

    conditionShort: '3 same-number matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['number_same'],
    payoffs: ['number_same', 'number_diff', 'prism'],
    anti: ['number_diff', 'prism'],
    tagline: 'Stops 1-2-3 refills; same-number matches with 1 different feature refill 2 matching numbers and multiply future matches by ×1.2.',

    shortVerb: 'No 1-2-3 refills; same-number matches refill 2 & ×1.2',

    modifiers: {
      refillBias: { forbid123: true },
    },
    rules: [
      on(
        T.set,
        [
          E.bias({ forceNumber: 'same_as_matched', count: 2, forbid123: true }, 'matched_slots'),
          E.multX(1.2),
        ],
        [C.diff(1), C.trait({ number: 'same' })],
        'Number Lock ×1.2!',
      ),
    ],
    onAscend: [E.multX(1.2)],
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
    difficultyTier: 3,
    enables: ['board_wipe', 'prism'],
    payoffs: ['prism'],
    tagline: 'Finishing your Album wipes the whole board, starts a fresh Album, and multiplies all future matches by ×1.75, then ends.',

    shortVerb: '1-shot: finish Album to wipe board, reset & ×1.75 matches',

    rules: [
      on(
        T.albumComplete,
        [E.wipe(), { do: 'resetAlbum' }, E.multX(1.75), E.endEvo],
        undefined,
        'Collection ×1.75!',
      ),
    ],
  }),
  evo({
    id: 'collectors-album:foil-edition',
    weaponId: 'collectors-album',
    slotIndex: 1,
    name: 'Foil Sleeves',
    icon: 'quoting/card-pickup',
    condition: { kind: 'shape_set', shape: 'all_diff', target: 3 },
    conditionText: 'Make 3 matches with 3 different shapes',

    conditionShort: '3 different shapes',
    durationSec: 20,
    difficultyTier: 3,
    ascensionTargetStep: 1,
    enables: ['holo', 'echoes'],
    payoffs: ['prism', 'holo'],
    tagline: 'Each Album page stamped turns 2 cards Holo; finishing your Album fires an Echo Match and multiplies future matches by ×1.5.',

    shortVerb: 'Album pages Holo 2; finishing fires Echo & ×1.5 matches',

    rules: [
      on(
        T.trick('album'),
        [E.convert('holo', 2)],
        undefined,
        'Foil Sleeve!',
      ),
      on(T.albumComplete, [E.echo, E.multX(1.5)], undefined, 'Album Echo ×1.5!'),
    ],
    onAscend: [E.convert('holo', 2), E.multX(1.25)],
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
    difficultyTier: 3,
    enables: ['prism'],
    payoffs: ['color_orange', 'color_blue', 'color_pink'],
    anti: ['color_orange', 'color_blue', 'color_pink'],
    tagline: 'Banishes up to 2 stamped colors for +40% match damage each, and finishing your Album multiplies all future matches by ×1.4.',

    shortVerb: 'Banish 2 stamped colors (+40% each); finish Album ×1.4',
    modifiers: {
      banishStampedAlbumColors: { maxBanished: 2, damagePerBanished: 0 },
      setMultPerScale: [{ scale: 'banishedColors', perUnit: 0.4, cap: 2 }],
    },
    rules: [on(T.albumComplete, [E.multX(1.4)], undefined, 'Mint ×1.4!')],
    onAscend: [E.multX(1.25)],
  }),

  // ══ 15. SNOWBALL ═════════════════════════════════════════════════════════
  evo({
    id: 'snowball:avalanche-roll',
    weaponId: 'snowball',
    slotIndex: 0,
    name: 'Circle Roll',
    icon: 'lorc/snowing',
    condition: { kind: 'snowball_reach', target: 6 },
    conditionText: 'Reach 6 Snowball',
    conditionShort: '6 Snowball',
    durationSec: 20,
    difficultyTier: 3,
    enables: ['shape_circle', 'streaks'],
    payoffs: ['streaks', 'shape_circle', 'shape_triangle'],
    anti: ['shape_triangle'],
    tagline: 'Banishes Triangle refills; Circle matches refill as Circles, add +2 Snowball, and multiply all future matches by ×1.2.',

    shortVerb: 'Banish Triangles; Circles refill Circles, +2 & ×1.2',
    modifiers: {
      refillBias: { banishShapes: ['diamond'] },
    },
    rules: [
      on(
        T.set,
        [
          { do: 'addSnowball', amount: 2 },
          E.bias({ forceShape: 'oval' }, 'matched_slots'),
          E.multX(1.2),
        ],
        [C.trait({ shape: 'oval' })],
        'Circle Roll ×1.2!',
      ),
    ],
    onAscend: [E.multX(1.25), { do: 'addSnowball', amount: 2 }],
  }),
  evo({
    id: 'snowball:frostbite-glide',
    weaponId: 'snowball',
    slotIndex: 1,
    name: 'Permafrost Glue',
    icon: 'lorc/snowflake-1',
    condition: { kind: 'color_set', color: 'green', target: 3 },
    conditionText: 'Make 3 Blue matches',

    conditionShort: '3 Blue matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['sticky', 'holo', 'color_blue'],
    payoffs: ['color_blue', 'streaks', 'sticky'],
    tagline: 'Blue matches freeze a card Sticky (turns Holo when cracked); Sticky cards protect Snowball and add +15% match damage each.',

    shortVerb: 'Blue freezes Sticky Holo; Sticky guards Snowball & +15%',
    modifiers: {
      stickyProtectsSnowball: true,
      setMultPerScale: [{ scale: 'stickyOnBoard', perUnit: 0.15 }],
    },
    rules: [
      on(
        T.set,
        [{ do: 'makeSticky', target: 'random', count: 1, extraHealth: 1, holoOnCrack: true }],
        [C.trait({ color: 'green' })],
        'Permafrost!',
      ),
    ],
    onAscend: [E.scale('holoMultBonus', { amount: 0.15 })],
  }),
  evo({
    id: 'snowball:glacier-juggernaut',
    weaponId: 'snowball',
    slotIndex: 2,
    name: 'Avalanche Crash',
    icon: 'lorc/pine-tree',
    condition: { kind: 'snowball_reach', target: 6 },
    conditionText: 'Reach 6 Snowball',
    conditionShort: '6 Snowball',
    durationSec: 20,
    oneShot: true,
    difficultyTier: 3,
    enables: ['board_wipe'],
    payoffs: ['streaks'],
    anti: ['streaks'],
    tagline: 'At 6+ Snowball, resets Snowball to wipe the whole board and add +20% future match damage for each Snowball spent, then ends.',

    shortVerb: '1-shot: spend 6+ Snowball to wipe board & +20% each',
    rules: [
      on(
        T.set,
        [
          { do: 'resetSnowball', damagePerStack: 0, fightMultPerStack: 0.2, triggerWipe: true },
          E.endEvo,
        ],
        [C.snowballAtLeast(6)],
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
    conditionShort: '3 Parry or Rainbow',
    durationSec: 22,
    difficultyTier: 3,
    enables: ['holo', 'parries'],
    payoffs: ['parries', 'prism'],
    tagline: 'When Glass Sword reforges, turn 2 cards Holo, widen your next Parry by 50%, and boost all future matches by ×1.4.',

    shortVerb: 'Reforge turns 2 Holo, widens Parry, boosts matches ×1.4',

    rules: [
      on(
        T.glassReforged,
        [E.convert('holo', 2), { do: 'widenParryWindow', pct: 50, uses: 1 }, E.multX(1.4)],
        undefined,
        'Kintsugi ×1.4!',
      ),
    ],
    onAscend: [E.multX(1.3), E.convert('holo', 2)],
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
    difficultyTier: 3,
    enables: ['parries', 'shields'],
    payoffs: ['parries', 'max_hearts'],
    anti: ['max_hearts'],
    tagline: 'Give up 1 Max Heart so Glass never breaks and every Parry counts as Perfect; Perfect Parries grant a Shield and ×1.4 matches.',

    shortVerb: 'Lose 1 Max Heart: every Parry is Perfect, Shield, ×1.4',
    openingEffects: [{ do: 'cutMaxHearts', amount: 1, minRemaining: 1 }],
    modifiers: { unbreakableGlass: true, upgradeParryToPerfect: true },
    rules: [on(T.parry(true), [E.shield(1), E.multX(1.4)], undefined, 'Razor ×1.4!')],
    onAscend: [E.multX(1.3), E.shield(1)],
  }),
  evo({
    id: 'glass-sword:diamond-cleave',
    weaponId: 'glass-sword',
    slotIndex: 2,
    name: 'Intentional Shatter',
    icon: 'lorc/diamond-hard',
    condition: { kind: 'clean_streak', target: 4 },
    conditionText: 'Hit 4 clean matches',

    conditionShort: '4 clean matches',

    durationSec: 20,
    oneShot: true,
    difficultyTier: 3,
    enables: ['destruction'],
    payoffs: ['streaks'],
    anti: ['streaks'],
    tagline: 'Shatter Glass Sword on your next manual match for 3× damage, a 3×3 blast, and ×1.5 future match damage, then ends.',

    shortVerb: '1-Shot: shatter Glass for 3×, 3×3 blast, ×1.5 matches',

    modifiers: { conditionalMultiplier: [{ when: [C.manualOnly], multiplier: 3 }] },
    rules: [
      on(
        T.manualSet,
        [{ do: 'shatterGlass', blastArea: A.block(3, 3) }, E.multX(1.5), E.endEvo],
        undefined,
        'Shatter 3×!',
      ),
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
    conditionShort: 'Lose 3 hearts',
    durationSec: 20,
    difficultyTier: 3,
    enables: ['destruction'],
    payoffs: ['parries', 'vitality', 'shields'],
    anti: ['parries', 'vitality', 'shields'],
    tagline: 'Skip a Parry or spend a Shield on a manual match to fire a 2×2 blast and boost all future matches by ×1.45.',

    shortVerb: 'Skip Parry or spend a Shield: 2×2 blast and ×1.45',
    rules: [
      on(
        T.parrySkipped,
        [E.explode(A.block(2, 2)), E.multX(1.45)],
        undefined,
        'Grudge ×1.45!',
      ),
      on(
        T.manualSet,
        [E.forfeitShield(1, [E.explode(A.block(2, 2)), E.multX(1.45)])],
        [C.hasShield],
        { callout: 'Shattered ×1.45!', maxPerTurn: 1 },
      ),
    ],
    onAscend: [E.multX(1.3)],
  }),
  evo({
    id: 'devils-bargain:brimstone-contract',
    weaponId: 'devils-bargain',
    slotIndex: 1,
    name: 'Brimstone Pact',
    icon: 'skoll/pentacle',
    condition: { kind: 'color_set', color: 'red', target: 3 },
    conditionText: 'Make 3 Orange matches',

    conditionShort: '3 Orange matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['burn', 'color_orange'],
    payoffs: ['vitality', 'color_orange', 'color_blue'],
    anti: ['color_blue'],
    tagline: 'Banish Blue cards; Orange matches (or any match at 1 heart) ignite 3 cards, refill Orange, and boost all future Burn by ×1.25.',

    shortVerb: 'Banish Blue; Orange or 1-heart matches ignite 3, ×1.25',

    modifiers: { refillBias: { banishColors: ['green'] } },
    rules: [
      on(
        T.set,
        [E.ignite(3), E.bias({ forceColor: 'red' }, 'matched_slots'), E.scale('burnMult', { multiply: 1.25 })],
        [C.heartsAtMost(1)],
        'Brimstone!',
      ),
      on(
        T.set,
        [E.ignite(3), E.bias({ forceColor: 'red' }, 'matched_slots'), E.scale('burnMult', { multiply: 1.25 })],
        [C.trait({ color: 'red' }), C.heartsAtLeast(2)],
        'Brimstone!',
      ),
    ],
    onAscend: [E.scale('burnMult', { multiply: 1.25 }), E.ignite(3)],
  }),
  evo({
    id: 'devils-bargain:faustian-zenith',
    weaponId: 'devils-bargain',
    slotIndex: 2,
    name: 'Hollow Vessel',
    icon: 'delapouite/devil-mask',
    condition: { kind: 'resource_action', action: 'heart_lost_or_spent', target: 3 },
    conditionText: 'Lose or spend 3 hearts',
    conditionShort: 'Lose 3 hearts',
    durationSec: 20,
    difficultyTier: 3,
    enables: ['max_hearts', 'destruction'],
    payoffs: ['vitality', 'max_hearts'],
    anti: ['vitality'],
    tagline: 'You can no longer heal; every blocked heal triggers a 2×2 blast, adds an empty Max Heart, and boosts future matches by ×1.4.',

    shortVerb: 'No healing; blocked heals blast 2×2, +1 Max Heart, ×1.4',
    modifiers: { blockHealing: true },
    rules: [
      on(
        T.healBlocked,
        [E.explode(A.block(2, 2)), E.emptyHeart(1, { maxPerFight: 4 }), E.multX(1.4)],
        undefined,
        'Hollow ×1.4!',
      ),
    ],
    onAscend: [E.multX(1.3)],
  }),

  // ══ 18. TIGHTROPE ════════════════════════════════════════════════════════
  evo({
    id: 'tightrope:high-wire-act',
    weaponId: 'tightrope',
    slotIndex: 0,
    name: 'Tighter Rope',
    icon: 'darkzaitzev/acrobatic',
    condition: { kind: 'trick_payout', trick: 'tightrope', target: 3 },
    conditionText: 'Land 3 Tightrope Matches',

    conditionShort: '3 Tightrope Matches',

    durationSec: 20,
    difficultyTier: 2,
    ascensionTargetStep: 2,
    enables: ['streaks'],
    payoffs: ['streaks', 'field_size'],
    anti: ['field_size'],
    tagline: 'Tightrope Matches shrink the board by 1 card (down to 6), and every missing slot below 12 adds +25% match damage.',

    shortVerb: 'Tightrope shrinks board; +25% damage per slot below 12',
    modifiers: { setMultPerScale: [{ scale: 'slotsBelow12', perUnit: 0.25, cap: 2.5 }] },
    rules: [on(T.trick('tightrope'), [E.shrink(1)], undefined, 'Tighter Rope!')],
    onAscend: [E.multX(1.2)],
  }),
  evo({
    id: 'tightrope:compass-walk',
    weaponId: 'tightrope',
    slotIndex: 1,
    name: 'Row Tightrope',
    icon: 'delapouite/direction-signs',
    condition: { kind: 'board_geometry', geometry: 'same_row', target: 3 },
    conditionText: 'Make 3 matches in a single row',

    conditionShort: '3 same-row matches',

    durationSec: 20,
    difficultyTier: 3,
    enables: ['board_power', 'streaks'],
    payoffs: ['board_power', 'streaks'],
    tagline: 'Matching a Tightrope Match across one row adds +4 permanent Board-Slot Power to that row and boosts all future matches by ×1.4.',

    shortVerb: 'Same-row Tightrope: +4 row Slot Power and ×1.4 matches',

    rules: [
      on(
        T.trick('tightrope'),
        [E.empowerSlots(4, 'matched_row'), E.multX(1.4)],
        [{ kind: 'setInSingleRow' }],
        'Row Walk ×1.4!',
      ),
    ],
    onAscend: [E.scaleSlots(1.3, 'all', { minAdd: 2 }), E.multX(1.25)],
  }),
  evo({
    id: 'tightrope:acrobat-encore',
    weaponId: 'tightrope',
    slotIndex: 2,
    name: 'Leap of Faith',
    icon: 'delapouite/tightrope',
    condition: { kind: 'trick_payout', trick: 'tightrope', target: 4 },
    conditionText: 'Land 4 Tightrope Matches',

    conditionShort: '4 Tightrope Matches',

    durationSec: 20,
    oneShot: true,
    difficultyTier: 3,
    enables: ['destruction'],
    payoffs: ['streaks'],
    anti: ['streaks'],
    tagline: 'After 4 Tightrope Matches in a row, step off the rope for a 3×3 blast and +30% future match damage per streak step, then ends.',

    shortVerb: '1-Shot: step off 4-match streak for 3×3 blast, +30% each',

    rules: [
      on(
        T.offRopeSet,
        [E.explode(A.block(3, 3)), E.multAdd(0.3, { per: 'tightropeStreak' }), E.endEvo],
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
    conditionShort: 'Left weapon 4×',
    durationSec: 20,
    difficultyTier: 2,
    enables: ['echoes'],
    payoffs: ['echoes', 'field_size'],
    anti: ['field_size'],
    tagline: 'Shrink the board by 3 cards; while under 12 cards, copy both your left and right weapons.',
    shortVerb: 'Shrink 3 cards; under 12, copy left and right weapons',
    openingEffects: [E.shrink(3)],
    modifiers: {
      understudyCopyBothWhenCompact: true,
    },
    onAscend: [E.multX(1.25), E.doubleNext],
  }),
  evo({
    id: 'understudy:body-double',
    weaponId: 'understudy',
    slotIndex: 1,
    name: 'Shaded Double',
    icon: 'lorc/backup',
    condition: { kind: 'understudy_mirror', mode: 'left_weapon_proc', target: 3 },
    conditionText: 'Trigger left weapon 3 times',
    conditionShort: 'Left weapon 3×',
    durationSec: 20,
    difficultyTier: 2,
    enables: ['shading', 'echoes'],
    payoffs: ['shading', 'echoes'],
    tagline: 'Turn Shading on for 12 seconds; during Shading, your left weapon fires twice and every match boosts future matches by ×1.2.',

    shortVerb: 'Shading 12s; left weapon fires twice and matches add ×1.2',

    openingEffects: [E.shading(12000)],
    modifiers: { understudyDoubleLeftInShading: true },
    rules: [
      on(T.set, [E.multX(1.2)], [C.shadingActive], 'Shaded ×1.2!'),
    ],
    onAscend: [E.shading(12000), E.multX(1.2)],
  }),
  evo({
    id: 'understudy:doppelganger-cast',
    weaponId: 'understudy',
    slotIndex: 2,
    name: 'Holo Encore',
    icon: 'lorc/double-face-mask',
    condition: { kind: 'understudy_mirror', mode: 'left_weapon_proc', target: 3 },
    conditionText: 'Trigger left weapon 3 times',
    conditionShort: 'Left weapon 3×',
    durationSec: 20,
    difficultyTier: 3,
    ascensionTargetStep: 1,
    enables: ['echoes'],
    payoffs: ['holo', 'echoes'],
    anti: ['holo'],
    tagline: 'Every manual match drains 1 Holo card to fire your left weapon twice and boost all future matches by ×1.25.',

    shortVerb: 'Manual matches drain 1 Holo: left weapon twice, ×1.25',

    rules: [
      on(
        T.manualSet,
        [{ do: 'drainHolo', count: 1, thenEffects: [{ do: 'refireLeftWeapon', times: 2 }, E.multX(1.25)] }],
        [C.holoOnBoardAtLeast(1)],
        'Holo Encore ×1.25!',
      ),
    ],
    onAscend: [E.convert('holo', 2), E.multX(1.2)],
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
    difficultyTier: 2,
    enables: ['vitality', 'max_hearts'],
    payoffs: ['hazards'],
    tagline: 'Every 3rd unlocked Curse you match heals 1 heart, adds +1 Max Heart, and boosts all future matches by ×1.4.',

    shortVerb: 'Every 3rd Curse heals 1, +1 Max Heart, boosts matches ×1.4',

    rules: [
      on(
        T.trick('curse'),
        [E.heal(1), E.emptyHeart(1, { maxPerFight: 3 }), E.multX(1.4)],
        undefined,
        { callout: 'Hex ×1.4!', everyNth: 3 },
      ),
    ],
    onAscend: [E.multX(1.25), E.heal(1)],
  }),
  evo({
    id: 'cursed-idol:ancient-relic',
    weaponId: 'cursed-idol',
    slotIndex: 1,
    name: 'Pink Hex',
    icon: 'lorc/tribal-mask',
    condition: { kind: 'color_set', color: 'purple', target: 3 },
    conditionText: 'Make 3 Pink matches',

    conditionShort: '3 Pink matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['color_pink'],
    payoffs: ['color_pink', 'hazards'],
    anti: ['hazards'],
    tagline: 'Unlocked Curses turn Pink; every Pink match breaks all locked Curses for +20 each and boosts future matches by ×1.2.',

    shortVerb: 'Curses turn Pink; Pink matches unlock all and boost ×1.2',

    modifiers: {
      curseFlipPink: true,
    },
    rules: [
      on(T.set, [{ do: 'unlockAllCurses', damageEach: 20 }, E.multX(1.2)], [C.trait({ color: 'purple' })], 'Pink Hex ×1.2!'),
    ],
    onAscend: [E.multX(1.25)],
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
    difficultyTier: 3,
    enables: ['graces'],
    payoffs: ['hazards', 'vitality'],
    anti: ['vitality', 'hazards'],
    tagline: 'Spend 1 heart to match locked Curses for 3× damage and +1 Grace; every heart you lose boosts all future matches by ×1.3.',

    shortVerb: 'Spend 1 heart on locked Curses (3×, Grace); loss ×1.3',
    modifiers: { matchLockedCursesWithHeart: { damageMult: 3, graceOnce: true } },
    rules: [on(T.hurt, [E.multX(1.3)], undefined, 'Blood ×1.3!')],
    onAscend: [E.multX(1.3)],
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
    difficultyTier: 3,
    enables: ['sticky', 'marks'],
    payoffs: ['sticky', 'links'],
    anti: ['links'],
    tagline: 'Matching just one Chained card turns its partner into a +20 Piñata and boosts all future matches by ×1.35.',

    shortVerb: 'Match 1 Chained card: partner becomes Piñata and ×1.35',
    rules: [
      on(
        T.singleChained,
        [
          { do: 'makeSticky', target: 'chained_partner', extraHealth: 1, bounty: 20, asPinata: true },
          E.multX(1.35),
        ],
        undefined,
        'Shackled ×1.35!',
      ),
    ],
    onAscend: [E.multX(1.25)],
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
    difficultyTier: 2,
    enables: ['board_power', 'links'],
    payoffs: ['board_wipe', 'links'],
    anti: ['board_wipe'],
    tagline: 'Cancel your next Board Wipe to save and power up your Links; every active Link adds +20% match damage.',

    shortVerb: 'Cancel next Wipe to keep Links; +20% damage per Link',
    modifiers: {
      interceptBoardWipe: { mode: 'anchor_links' },
      setMultPerScale: [{ scale: 'activeLinks', perUnit: 0.2 }],
    },
    onAscend: [E.link(2), E.scaleSlots(1.5, 'linked', { minAdd: 2 })],
  }),
  evo({
    id: 'chain-gang:iron-brotherhood',
    weaponId: 'chain-gang',
    slotIndex: 2,
    name: 'Twin Count Gang',
    icon: 'lorc/crossed-chains',
    condition: { kind: 'number_set', mode: 'same', target: 3 },
    conditionText: 'Make 3 Same-Number matches',

    conditionShort: '3 same-number matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['number_same', 'links'],
    payoffs: ['number_same', 'number_diff'],
    anti: ['number_diff'],
    tagline: 'Chained pairs always share the same number (no 1-2-3 refills); every same-number match boosts future matches by ×1.15.',

    shortVerb: 'Chained pairs share numbers; same-number boosts ×1.15',

    modifiers: {
      chainSameNumberLock: { sameNumberBonus: 0 },
      refillBias: { forbid123: true },
    },
    rules: [
      on(T.set, [E.multX(1.15)], [C.trait({ number: 'same' })], 'Brotherhood ×1.15!'),
    ],
    onAscend: [E.multX(1.2)],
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
    difficultyTier: 3,
    enables: ['vitality', 'color_pink', 'holo'],
    payoffs: ['hazards'],
    anti: ['hazards'],
    tagline: 'Clearing a Thorn in its last 3 seconds deals 3× damage, heals 1 heart with a Pink Holo refill, and boosts future matches by ×1.5.',

    shortVerb: 'Last-3s Thorn: 3× damage, heal 1, Pink Holo, ×1.5 matches',

    modifiers: { conditionalMultiplier: [{ when: [C.cardInSet('thorn_final_3s')], multiplier: 3 }] },
    rules: [
      on(
        T.trick('thorn'),
        [E.heal(1), E.bias({ forceColor: 'purple', makeHolo: true, count: 1 }, 'matched_slots'), E.multX(1.5)],
        [C.cardInSet('thorn_final_3s')],
        'Rose ×1.5!',
      ),
    ],
    onAscend: [E.multX(1.25), E.convert('holo', 1)],
  }),
  evo({
    id: 'thorn-bush:bramble-patch',
    weaponId: 'thorn-bush',
    slotIndex: 1,
    name: 'Triangle Briars',
    icon: 'lorc/thorny-tentacle',
    condition: { kind: 'shape_set', shape: 'diamond', target: 3 },
    conditionText: 'Make 3 Triangle matches',

    conditionShort: '3 Triangle matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['hazards', 'shape_triangle'],
    payoffs: ['shape_triangle', 'color_pink'],
    anti: ['color_pink'],
    tagline: 'Banish Pink cards; Triangle matches refill 2 Triangles, sprout 2 Thorns worth +20 extra damage, and boost matches by ×1.25.',

    shortVerb: 'Banish Pink; Triangles refill 2, sprout Thorns, ×1.25',
    modifiers: {
      refillBias: { banishColors: ['purple'] },
    },
    rules: [
      on(
        T.set,
        [
          { do: 'sproutThorns', count: 2, bonusDamage: 20 },
          E.bias({ forceShape: 'diamond', count: 2 }, 'matched_slots'),
          E.multX(1.25),
        ],
        [C.trait({ shape: 'diamond' })],
        'Briars ×1.25!',
      ),
    ],
    onAscend: [E.multX(1.2)],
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
    difficultyTier: 3,
    enables: ['destruction'],
    payoffs: ['shields', 'vitality', 'hazards'],
    anti: ['vitality'],
    tagline: 'Losing a heart or blocking with a Shield blasts a whole row and boosts all future matches by ×1.4 (once per match).',

    shortVerb: 'Heart loss or Shield block: blast a row and ×1.4 matches',

    rules: [
      on(
        T.hurt,
        [E.explode(A.row), E.multX(1.4)],
        undefined,
        { callout: 'Martyr ×1.4!', maxPerTurn: 1 },
      ),
      on(
        T.shieldBlocked,
        [E.explode(A.row), E.multX(1.4)],
        undefined,
        { callout: 'Thorn ×1.4!', maxPerTurn: 1 },
      ),
    ],
    onAscend: [E.multX(1.25), E.explode(A.row)],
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
    difficultyTier: 2,
    enables: ['coins'],
    payoffs: ['destruction', 'hazards'],
    anti: ['destruction'],
    tagline: 'Blasts protect Rusted cards and age them 2 matches closer to Gold; every Golden card you match boosts all future matches by ×1.25.',

    shortVerb: 'Blasts age Rust 2 steps to Gold; Gold cards boost ×1.25',
    modifiers: { blastShieldSpec: { protect: 'rusting', ageRustSteps: 2 } },
    rules: [
      on(T.trick('rust'), [E.multX(1.25)], undefined, 'Patina ×1.25!'),
    ],
    onAscend: [E.multX(1.25), { do: 'advanceTricks', ms: 10000 }],
  }),
  evo({
    id: 'rust:old-powder',
    weaponId: 'rust',
    slotIndex: 1,
    name: 'Coin Detonator',
    icon: 'lorc/powder',
    condition: { kind: 'synergy_delta', attr: 'coins', target: 25 },
    conditionText: 'Earn 25 battle coins',
    conditionShort: 'Earn 25 coins',
    durationSec: 20,
    difficultyTier: 2,
    ascensionTargetStep: 25,
    enables: ['destruction'],
    payoffs: ['coins', 'hazards'],
    anti: ['coins'],
    tagline: 'Each match, spend 5 battle coins so Golden cards blast their neighbors without breaking and boost all Blast damage by +25%.',

    shortVerb: 'Spend 5 coins per match: Gold blasts neighbors, +25% Blast',

    rules: [
      on(
        T.set,
        [
          {
            do: 'spendCoins',
            amount: 5,
            requireHeld: true,
            thenEffects: [{ do: 'goldenBlastAdjacent' }, E.scale('blastMult', { amount: 0.25 })],
          },
        ],
        [C.holdingAtLeast('coins', 5)],
        { callout: 'Gold Blast!', maxPerTurn: 1 },
      ),
    ],
    onAscend: [E.scale('blastMult', { multiply: 1.25 })],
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
    difficultyTier: 3,
    enables: ['board_wipe'],
    payoffs: ['coins'],
    anti: ['coins'],
    tagline: 'Spend 45 battle coins on your next match to shatter every Rusted card, wipe the board, and boost future matches by ×1.75, then ends.',

    shortVerb: '1-Shot: spend 45 coins to wipe the board and ×1.75 matches',

    rules: [
      on(
        T.set,
        [
          {
            do: 'spendCoins',
            amount: 45,
            requireHeld: true,
            thenEffects: [
              { do: 'shatterRusted', triggerWipe: true, noCoinRefund: true },
              E.multX(1.75),
              E.endEvo,
            ],
          },
        ],
        [C.holdingAtLeast('coins', 45)],
        'Liquidated ×1.75!',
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
    conditionShort: '3 Tar Pit Matches',

    durationSec: 20,
    difficultyTier: 3,
    enables: ['board_power', 'sticky'],
    payoffs: ['sticky'],
    tagline: 'Matching all 3 cards inside the Tar row adds +4 permanent Board-Slot Power to that row and boosts all future matches by ×1.5.',

    shortVerb: 'Full Tar-row: +4 row Slot Power & ×1.5 future hits',

    rules: [on(T.set, [E.empowerSlots(4, 'tar_row'), E.multX(1.5)], [{ kind: 'setInTarRow' }], 'Mire ×1.5!')],
    onAscend: [E.scaleSlots(1.5, 'tar_row', { minAdd: 2 }), E.multX(1.25)],
  }),
  evo({
    id: 'tar-pit:mangrove-mire',
    weaponId: 'tar-pit',
    slotIndex: 1,
    name: 'Oil Slick Ignition',
    icon: 'delapouite/swamp',
    condition: { kind: 'color_set', color: 'red', target: 3 },
    conditionText: 'Make 3 Orange matches',

    conditionShort: '3 Orange matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['burn', 'color_orange'],
    payoffs: ['sticky', 'color_orange'],
    anti: ['sticky'],
    tagline: 'Matching an Orange card in the Tar row clears its Sticky, sets the whole row on fire, and boosts all future Burn by ×1.3.',
    shortVerb: 'Orange in Tar clears Sticky, burns row, ×1.3 Burn',
    rules: [
      on(
        T.set,
        [{ do: 'stripSticky', target: 'tar_row', igniteRow: true }, E.scale('burnMult', { multiply: 1.3 })],
        [C.cardInSet('tar_orange')],
        'Oil Slick!',
      ),
    ],
    onAscend: [E.scale('burnMult', { multiply: 1.25 })],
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
    difficultyTier: 2,
    enables: ['field_size', 'number_diff'],
    payoffs: ['sticky'],
    tagline: 'Cracking a Sticky card adds 2 cards to the board (dealt as 1-2-3), and every card past 12 adds +15% match damage.',

    shortVerb: 'Crack Sticky: +2 cards (1-2-3); +15% per card past 12',
    modifiers: { setMultPerScale: [{ scale: 'cardsAbove12', perUnit: 0.15 }] },
    rules: [
      on(
        T.stickyBroken,
        [E.grow(2), E.bias({ balanced123: true }, 'next_refill')],
        undefined,
        { callout: 'Amber Growth!', maxPerTurn: 2 },
      ),
    ],
    onAscend: [E.multX(1.2), E.grow(1)],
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
    difficultyTier: 3,
    enables: ['marks', 'holo'],
    payoffs: ['hints'],
    anti: ['hints'],
    tagline: 'Using a Hint exposes all Decoy pairs as Marked Holo cards and boosts all future matches by ×1.35.',

    shortVerb: 'Hints reveal Decoys as Marked Holo and boost matches ×1.35',

    rules: [
      on(
        T.hintUsed,
        [
          { do: 'transformBoardCards', target: 'decoy_pairs', makeMarked: true, makeHolo: true },
          E.multX(1.35),
        ],
        undefined,
        'Unmasked ×1.35!',
      ),
    ],
    onAscend: [E.hint(1), E.multX(1.25)],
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
    difficultyTier: 3,
    enables: ['shields', 'destruction'],
    payoffs: ['parries', 'shields'],
    anti: ['parries'],
    tagline: 'Skip a Parry to sacrifice a Decoy: gain a wave Shield, blast its row for 35 damage, and boost all future matches by ×1.5.',

    shortVerb: 'Skip Parry: Decoy gives Shield, 35 row blast, ×1.5 matches',

    rules: [
      on(
        T.parrySkipped,
        [{ do: 'sacrificeDecoy', blastRowDamage: 35, thenEffects: [E.shield(1, 'wave'), E.multX(1.5)] }],
        undefined,
        'Decoy Trap ×1.5!',
      ),
    ],
    onAscend: [E.multX(1.3)],
  }),
  evo({
    id: 'decoy:master-counterfeit',
    weaponId: 'decoy',
    slotIndex: 2,
    name: 'Shading Mirage',
    icon: 'lorc/domino-mask',
    condition: { kind: 'exact_diff_traits', diffCount: 1, target: 3 },
    conditionText: 'Make 3 matches where only 1 feature differs',

    conditionShort: '3 one-feature matches',

    durationSec: 20,
    difficultyTier: 3,
    enables: ['shading', 'echoes', 'holo'],
    payoffs: ['shading', 'prism'],
    anti: ['prism'],
    tagline: 'Turn Shading on for 12 seconds; catching a Decoy in Shading fires an Echo, turns 2 cards Holo, and boosts matches by ×1.5.',

    shortVerb: 'Shading 12s; Decoys in Shading Echo, 2 Holo, ×1.5 matches',

    openingEffects: [E.shading(12000)],
    rules: [
      on(T.trick('decoy'), [E.echo, E.convert('holo', 2), E.multX(1.5)], [C.shadingActive], 'Mirage ×1.5!'),
    ],
    onAscend: [E.shading(12000), E.multX(1.3)],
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
    difficultyTier: 3,
    enables: ['burn', 'hazards'],
    payoffs: ['hazards', 'burn'],
    tagline: 'Matching a Fuse in its final 2 seconds deals 3× damage, ignites 3 cards, and boosts all future matches by ×1.5.',

    shortVerb: 'Final-2s Fuse: 3× damage, ignite 3, boost matches ×1.5',

    modifiers: { conditionalMultiplier: [{ when: [C.cardInSet('hot_fuse_final_2s')], multiplier: 3 }] },
    rules: [
      on(
        T.trick('fuse'),
        [E.ignite(3), E.multX(1.5)],
        [C.cardInSet('hot_fuse_final_2s')],
        'Final 2s ×1.5!',
      ),
    ],
    onAscend: [E.multX(1.3), E.ignite(2)],
  }),
  evo({
    id: 'long-fuse:playing-with-fire',
    weaponId: 'long-fuse',
    slotIndex: 1,
    name: 'Blue Douse',
    icon: 'delapouite/matchbox',
    condition: { kind: 'color_set', color: 'green', target: 3 },
    conditionText: 'Make 3 Blue matches',

    conditionShort: '3 Blue matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['vitality', 'hints'],
    payoffs: ['color_blue', 'burn', 'hazards'],
    anti: ['burn', 'hazards'],
    tagline: 'Immediately defuses Fuses for ×1.45 future match damage; Blue matches defuse Fuses (heal 1, +1 Hint) and boost future matches by ×1.35.',

    shortVerb: 'Defuses Fuses (×1.45); Blue matches defuse & ×1.35',

    openingEffects: [{ do: 'defuseFuses', healIfAny: 1, hintIfAny: 1 }, E.multX(1.45)],
    rules: [
      on(
        T.set,
        [{ do: 'defuseFuses', healIfAny: 1, hintIfAny: 1 }, E.multX(1.35)],
        [C.trait({ color: 'green' })],
        'Doused ×1.35!',
      ),
    ],
    onAscend: [E.multX(1.25), E.hint(1)],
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
    difficultyTier: 3,
    enables: ['board_wipe', 'burn'],
    payoffs: ['hazards', 'burn'],
    tagline: 'With 2 hot Fuses on the board, matching one blows them all up, wipes the board, and doubles all future match damage, then ends.',

    shortVerb: '1-Shot: with 2 hot Fuses, match one to wipe and double',
    rules: [
      on(
        T.trick('fuse'),
        [{ do: 'detonateFuses', triggerWipe: true }, E.multX(2), E.endEvo],
        [{ kind: 'hotFusesOnBoardAtLeast', n: 2 }],
        'Grand Finale ×2!',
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
    conditionText: 'Make 3 Blue matches',

    conditionShort: '3 Blue matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['color_blue', 'time'],
    payoffs: ['color_blue', 'hazards', 'time'],
    tagline: 'Matching a thawed Ice card refills all Blue, freezes time for 3 seconds, and boosts all future matches by ×1.3.',

    shortVerb: 'Thawed Ice refills Blue, freezes 3s, boosts matches ×1.3',

    rules: [
      on(
        T.trick('ice'),
        [E.bias({ forceColor: 'green' }, 'matched_slots'), E.freeze(3000), E.multX(1.3)],
        undefined,
        'Glacial ×1.3!',
      ),
    ],
    onAscend: [E.freeze(3000), E.multX(1.25)],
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
    difficultyTier: 3,
    enables: ['holo', 'destruction'],
    payoffs: ['burn', 'hazards'],
    anti: ['hazards', 'burn'],
    tagline: 'Fire or blasts while Ice is frozen put out fires, thaw the Ice in a 2×2 Holo blast, and boost all future matches by ×1.4.',

    shortVerb: 'Fire or blast thaws Ice in 2×2 Holo blast, ×1.4 matches',

    rules: [
      on(
        T.w('fire'),
        [
          { do: 'quenchFires' },
          { do: 'advanceTricks', ms: 60000 },
          E.explode(A.block(2, 2)),
          E.convert('holo', 2),
          E.multX(1.4),
        ],
        [{ kind: 'frozenIceOnBoard' }],
        'Steam ×1.4!',
      ),
      on(
        T.w('explosion'),
        [
          { do: 'advanceTricks', ms: 60000 },
          E.explode(A.block(2, 2)),
          E.convert('holo', 2),
          E.multX(1.4),
        ],
        [{ kind: 'frozenIceOnBoard' }],
        'Steam ×1.4!',
      ),
    ],
    onAscend: [E.convert('holo', 2), E.multX(1.25)],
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
    difficultyTier: 3,
    enables: ['echoes'],
    payoffs: ['echoes', 'hazards'],
    anti: ['echoes'],
    tagline: 'Echo Matches freeze in storage until Ice thaws; matching thawed Ice unleashes up to 3 Echoes and boosts future matches by ×1.45.',

    shortVerb: 'Store Echoes while frozen; thaw unleashes 3 and ×1.45',
    modifiers: { suppressEchoesWhileFrozen: { maxBank: 3 } },
    rules: [
      on(T.trick('ice'), [{ do: 'releaseBankedEchoes', max: 3 }, E.multX(1.45)], undefined, 'Thaw ×1.45!'),
    ],
    onAscend: [E.multX(1.25)],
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
    difficultyTier: 2,
    enables: ['field_size', 'coins'],
    payoffs: ['marks', 'coins'],
    tagline: 'Every match you leave a Chest unopened adds 1 card to the board, pays 5 battle coins, and boosts all future matches by ×1.1.',

    shortVerb: 'Unopened Chest: +1 card, +5 coins, ×1.1 matches each match',

    rules: [
      on(T.chestUnopened, [E.grow(1), E.coins(5), E.multX(1.1)], undefined, { callout: 'Gilded ×1.1!', maxPerTurn: 1 }),
    ],
    onAscend: [{ do: 'spawnChests', count: 1 }, E.multX(1.2)],
  }),
  evo({
    id: 'greedy-chest:mimic-bite',
    weaponId: 'greedy-chest',
    slotIndex: 1,
    name: 'Mimic Compact',
    icon: 'delapouite/mimic-chest',
    condition: { kind: 'synergy_delta', attr: 'coins', target: 25 },
    conditionText: 'Earn 25 battle coins',
    conditionShort: 'Earn 25 coins',
    durationSec: 20,
    difficultyTier: 3,
    ascensionTargetStep: 10,
    enables: ['coins'],
    payoffs: ['marks', 'field_size', 'vitality'],
    anti: ['field_size', 'vitality'],
    tagline: 'Shrink the board by 3; under 12 cards Chests grow +14 per match (costs 1 heart under 24 damage) and opening one boosts matches by ×1.45.',

    shortVerb: 'Shrink 3; Chests +14 (costs 1 heart under 24), ×1.45',
    openingEffects: [E.shrink(3)],
    modifiers: {
      chestCompactMode: { growthPerSet: 14, biteThreshold: 24, biteHearts: 1 },
    },
    rules: [on(T.trick('chest'), [E.multX(1.45)], undefined, 'Mimic ×1.45!')],
    onAscend: [E.multX(1.25)],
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
    difficultyTier: 3,
    enables: ['marks', 'coins'],
    payoffs: ['board_wipe', 'marks'],
    tagline: 'Board Wipes crack all Chests for double loot, spawn 2 fresh Chests, and boost all future matches by ×1.5.',

    shortVerb: 'Board Wipes double Chest loot, +2 Chests & ×1.5 hits',

    modifiers: { chestWipeDoubleAndRespawn: true },
    rules: [
      on(T.boardWipe, [{ do: 'spawnChests', count: 2 }, E.multX(1.5)], undefined, 'Vault ×1.5!'),
    ],
    onAscend: [{ do: 'spawnChests', count: 1 }, E.multX(1.25)],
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
    difficultyTier: 2,
    enables: ['color_orange', 'burn'],
    payoffs: ['marks', 'color_orange'],
    tagline: 'Orange matches automatically toss the Hot Potato for +20 damage (refilling Orange) and boost all future Burn by ×1.25.',

    shortVerb: 'Orange tosses Potato (+20), refills Orange, ×1.25 Burn',

    rules: [
      on(
        T.set,
        [
          { do: 'passHotPotato', damage: 20 },
          E.bias({ forceColor: 'red' }, 'matched_slots'),
          E.scale('burnMult', { multiply: 1.25 }),
        ],
        [C.trait({ color: 'red' })],
        'Orange Toss!',
      ),
    ],
    onAscend: [E.scale('burnMult', { multiply: 1.25 })],
  }),
  evo({
    id: 'hot-potato:sizzle-sprint',
    weaponId: 'hot-potato',
    slotIndex: 1,
    name: 'Bolt Toss',
    icon: 'delapouite/speedometer',
    condition: { kind: 'quick_sets', withinMs: 5000, target: 3 },
    conditionText: 'Make 3 quick matches (under 5s)',

    conditionShort: '3 quick matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['shape_bolt', 'streaks'],
    payoffs: ['marks', 'streaks', 'shape_circle'],
    anti: ['shape_circle'],
    tagline: 'Banish Circles; fast Hot Potato matches (under 5s) refill 2 Bolts, add +2 Speed Combo, and boost future matches by ×1.3.',

    shortVerb: 'Banish Circles; fast Potato gives 2 Bolts, Combo, ×1.3',
    modifiers: {
      refillBias: { banishShapes: ['oval'] },
    },
    rules: [
      on(
        T.trick('potato'),
        [E.bias({ forceShape: 'squiggle', count: 2 }, 'matched_slots'), E.combo(2), E.multX(1.3)],
        [C.quick(5000)],
        'Bolt Toss ×1.3!',
      ),
    ],
    onAscend: [E.multX(1.2)],
  }),
  evo({
    id: 'hot-potato:volcanic-toss',
    weaponId: 'hot-potato',
    slotIndex: 2,
    name: 'Cool Off',
    icon: 'delapouite/fire-gem',
    condition: { kind: 'color_set', color: 'green', target: 3 },
    conditionText: 'Make 3 Blue matches',

    conditionShort: '3 Blue matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['graces', 'vitality'],
    payoffs: ['color_blue', 'burn', 'marks'],
    anti: ['burn'],
    tagline: 'Matching a Blue Hot Potato puts out fire to heal 1 heart, grant 1 Grace, and boost all future matches by ×1.4.',

    shortVerb: 'Blue Potato puts out fires, heals 1, +1 Grace & ×1.4',

    rules: [
      on(
        T.trick('potato'),
        [{ do: 'quenchFires', thenEffects: [E.heal(1), E.grace(1), E.multX(1.4)] }],
        [C.trait({ color: 'green' })],
        { callout: 'Cooled Off!', maxPerWave: 2 },
      ),
    ],
    onAscend: [E.grace(1), E.multX(1.2)],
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
    conditionShort: '3 Twin cards',
    durationSec: 20,
    difficultyTier: 2,
    enables: ['links', 'destruction'],
    payoffs: ['links', 'destruction'],
    tagline: 'Twins arrive Linked (+12 damage per Link when matched), and every Twin you pop boosts all future Link damage by ×1.25.',
    shortVerb: 'Twins arrive Linked; matching one boosts Links ×1.25',
    modifiers: {
      twinAutoLink: { damagePerLink: 12 },
    },
    rules: [on(T.trick('twin'), [E.scale('linkDamageMult', { multiply: 1.25 })], undefined, 'Twin Link ×1.25!')],
    onAscend: [E.link(2), E.scale('linkDamageMult', { multiply: 1.2 })],
  }),
  evo({
    id: 'twin-seed:sprouting-doubles',
    weaponId: 'twin-seed',
    slotIndex: 1,
    name: 'Circle Twins',
    icon: 'lorc/sprout',
    condition: { kind: 'shape_set', shape: 'oval', target: 3 },
    conditionText: 'Make 3 Circle matches',

    conditionShort: '3 Circle matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['shape_circle', 'sticky'],
    payoffs: ['shape_circle', 'shape_triangle'],
    anti: ['shape_triangle'],
    tagline: 'Banish Triangles; every Circle match creates 2 Sticky Twins worth +16 damage and boosts all future matches by ×1.2.',

    shortVerb: 'Banish Triangles; Circles make 2 Sticky Twins & ×1.2',

    modifiers: {
      refillBias: { banishShapes: ['diamond'] },
    },
    rules: [
      on(
        T.set,
        [{ do: 'duplicateCards', count: 2, makeSticky: true, bounty: 16 }, E.multX(1.2)],
        [C.trait({ shape: 'oval' })],
        'Circle Twins ×1.2!',
      ),
    ],
    onAscend: [{ do: 'duplicateCards', count: 2, makeSticky: true, bounty: 16 }, E.multX(1.2)],
  }),
  evo({
    id: 'twin-seed:mirrored-echo',
    weaponId: 'twin-seed',
    slotIndex: 2,
    name: 'Twin Echoes',
    icon: 'lorc/body-swapping',
    condition: { kind: 'trick_payout', trick: 'twin', target: 3 },
    conditionText: 'Match 3 Twin cards',
    conditionShort: '3 Twin cards',
    durationSec: 20,
    difficultyTier: 2,
    enables: ['echoes', 'number_same'],
    payoffs: ['destruction', 'echoes'],
    tagline: 'Matching a Twin has a 50% chance to fire a same-number Echo Match, and every Twin boosts all future Echoes by ×1.25.',

    shortVerb: 'Twins have 50% same-number Echo and boost Echoes ×1.25',
    rules: [
      on(T.trick('twin'), [{ do: 'autoSet', priority: 'same_number' }], [C.chance(50)], 'Twin Echo!'),
      on(T.trick('twin'), [E.scale('echoDamageMult', { multiply: 1.25 })], undefined, 'Echo ×1.25!'),
    ],
    onAscend: [E.scale('echoDamageMult', { multiply: 1.25 })],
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
    difficultyTier: 3,
    enables: ['color_blue', 'destruction'],
    payoffs: ['hazards', 'streaks'],
    tagline: 'Fog cards flip Blue; matching a Fog card within 4 seconds fires a column laser and boosts all future matches by ×1.3.',

    shortVerb: 'Fog flips Blue; fast Fog fires column laser & ×1.3 matches',

    modifiers: {
      fogFlipBlue: true,
    },
    rules: [
      on(
        T.trick('fog'),
        [E.laser(A.matchedCol), E.multX(1.3)],
        [C.cardInSet('fog_within_4s')],
        'Lighthouse ×1.3!',
      ),
    ],
    onAscend: [E.scale('laserDamage', { amount: 4 }), E.multX(1.2)],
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
    difficultyTier: 2,
    enables: ['marks', 'board_power'],
    payoffs: ['hints', 'hazards'],
    anti: ['hints', 'hazards'],
    tagline: 'Using a Hint flips and Marks all Fog cards, adds +15 Card Power, and boosts all future matches by ×1.2.',

    shortVerb: 'Hints flip & Mark Fog, +15 Card Power & ×1.2 matches',

    rules: [
      on(
        T.hintUsed,
        [
          { do: 'transformBoardCards', target: 'flipped_fog', makeMarked: true },
          E.empowerCards(15),
          E.multX(1.2),
        ],
        undefined,
        'Fog Horn ×1.2!',
      ),
    ],
    onAscend: [E.hint(1), E.multX(1.15)],
  }),
  evo({
    id: 'fog-lantern:whiteout-mirage',
    weaponId: 'fog-lantern',
    slotIndex: 2,
    name: 'Shading Mist',
    icon: 'lorc/fluffy-cloud',
    condition: { kind: 'patient_sets', minGapMs: 5000, target: 3 },
    conditionText: 'Make 3 slow matches (5s+)',

    conditionShort: '3 slow matches (5s+)',

    durationSec: 20,
    difficultyTier: 3,
    ascensionTargetStep: 2,
    enables: ['shading', 'holo', 'board_power'],
    payoffs: ['hazards', 'shading', 'time'],
    anti: ['streaks'],
    tagline: 'Flipping a Fog card turns Shading ON for 8 seconds, makes it Holo, and adds +2 Board-Slot Power; every 2nd slow match boosts future matches by ×1.15.',

    shortVerb: 'Fog flips turn Shading ON & Holo; 2nd slow match ×1.15',

    rules: [
      on(
        T.fogFlipped,
        [
          E.shading(8000),
          { do: 'transformBoardCards', target: 'last_event_slots', makeHolo: true },
          E.empowerSlots(2, 'last_slot'),
        ],
        undefined,
        { callout: 'Shading Mist!', maxPerTurn: 1 },
      ),
      on(T.set, [E.multX(1.15)], [C.slow(5000)], { callout: 'Mirage ×1.15!', everyNth: 2 }),
    ],
    onAscend: [E.convert('holo', 2), E.multX(1.15)],
  }),

  // ══ 32. FIELD STONE (Anchor) ═════════════════════════════════════════════
  evo({
    id: 'field-stone:fertile-expanse',
    weaponId: 'field-stone',
    slotIndex: 0,
    name: 'Fertile Expanse',
    icon: 'lorc/field',
    condition: { kind: 'board_state', check: 'board_at_least', threshold: 15, setsRequired: 3 },
    conditionText: 'Score 3 matches on a 15+ card field',

    conditionShort: '3 matches on 15+ cards',

    durationSec: 20,
    difficultyTier: 1,
    isWorkhorse: true,
    enables: ['field_size'],
    payoffs: ['field_size'],
    tagline: 'Add 3 cards to the board right away, and deal +10% more match damage for every extra card past 12.',

    shortVerb: 'Add 3 cards; +10% match damage per card past 12',

    openingEffects: [E.grow(3)],
    modifiers: {
      setMultPerScale: [{ scale: 'cardsAbove12', perUnit: 0.1 }],
    },
    onAscend: [E.grow(1), E.multAdd(0.1)],
  }),
  evo({
    id: 'field-stone:megalith-quiver',
    weaponId: 'field-stone',
    slotIndex: 1,
    name: 'Row by Row',
    icon: 'lorc/stone-sphere',
    condition: { kind: 'board_geometry', geometry: 'same_row', target: 3 },
    conditionText: 'Make 3 matches inside a single row',

    conditionShort: '3 same-row matches',

    durationSec: 20,
    difficultyTier: 3,
    enables: ['field_size', 'board_power'],
    payoffs: ['field_size', 'board_power'],
    tagline: 'Making a match across one horizontal row adds 3 cards to the board and permanently gives every spot in that row +3 Board-Slot Power.',

    shortVerb: 'Same-row match adds 3 cards & +3 Board-Slot Power to row',

    rules: [
      on(
        T.set,
        [E.grow(3), E.empowerSlots(3, 'matched_row')],
        [{ kind: 'setInSingleRow' }],
        'Row by Row!',
      ),
    ],
    onAscend: [E.scaleSlots(1.35, 'all', { minAdd: 3 })],
  }),
  evo({
    id: 'field-stone:horizon-monolith',
    weaponId: 'field-stone',
    slotIndex: 2,
    name: 'Horizon Monolith',
    icon: 'lorc/stone-tablet',
    condition: { kind: 'board_state', check: 'board_at_least', threshold: 18, setsRequired: 3 },
    conditionText: 'Score 3 matches on an 18+ card field',

    conditionShort: '3 matches on 18+ cards',

    durationSec: 22,
    difficultyTier: 3,
    ascensionTargetStep: 1,
    enables: ['field_size', 'sticky'],
    payoffs: ['field_size', 'sticky'],
    tagline: 'Add 6 cards and make the whole board Sticky; every 3 Sticky cards you clear boost all future matches by ×1.3 for the rest of the fight.',

    shortVerb: 'Add 6 cards & make all Sticky; 3 cleared → ×1.3 matches',

    openingEffects: [E.grow(6), { do: 'makeSticky', target: 'all', extraHealth: 1 }],
    rules: [on(T.stickyBroken, [E.multX(1.3)], undefined, { callout: 'Monolith ×1.3!', everyNth: 3 })],
    onAscend: [{ do: 'makeSticky', target: 'random', count: 3, extraHealth: 1 }, E.multX(1.25)],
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
    difficultyTier: 1,
    enables: ['board_power', 'field_size'],
    payoffs: ['field_size', 'board_wipe'],
    tagline: 'Growing the board gives the bottom row +3 Board-Slot Power; Board Wipes add 3 cards and boost all Board-Slot Power by ×1.3.',
    shortVerb: 'Growth +3 bottom slots; Wipes add 3 cards & ×1.3 slots',
    rules: [
      on(T.fieldGrew, [E.empowerSlots(3, 'bottom_row')], undefined, { callout: 'Overgrowth +3!', maxPerTurn: 2 }),
      on(T.boardWipe, [E.grow(3), E.scaleSlots(1.3, 'all', { minAdd: 1 })], undefined, 'Regrowth ×1.3!'),
    ],
    onAscend: [E.grow(2), E.multAdd(0.1)],
  }),
  evo({
    id: 'growth-seed:sunflower-harvest',
    weaponId: 'growth-seed',
    slotIndex: 1,
    name: 'Prune & Harvest',
    icon: 'delapouite/sunflower',
    condition: { kind: 'board_state', check: 'board_at_least', threshold: 15, setsRequired: 3 },
    conditionText: 'Score 3 matches on a 15+ card field',

    conditionShort: '3 matches on 15+ cards',

    durationSec: 20,
    oneShot: true,
    difficultyTier: 3,
    enables: ['vitality'],
    payoffs: ['field_size'],
    anti: ['field_size'],
    tagline: 'Shrink the board by 6 cards for 25 damage each, heal 1 heart, and boost all future matches by ×1.5, then this evolution ends.',

    shortVerb: '1-shot: shrink 6 cards, heal 1 heart & ×1.5 future matches',

    openingEffects: [E.shrink(6, 25), E.heal(1), E.multX(1.5), E.endEvo],
  }),
  evo({
    id: 'growth-seed:world-tree',
    weaponId: 'growth-seed',
    slotIndex: 2,
    name: '1-2-3 Sprout',
    icon: 'lorc/oak',
    condition: { kind: 'number_set', mode: 'diff', target: 3 },
    conditionText: 'Make 3 Ascending Matches (1-2-3)',

    conditionShort: '3× Ascending Matches (1-2-3)',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['field_size', 'holo', 'number_diff'],
    payoffs: ['number_diff', 'number_same'],
    anti: ['number_same'],
    tagline: 'Refills avoid repeating numbers, and every Ascending Match (1-2-3) adds 2 cards, turns 1 card Holo, and boosts future matches by ×1.15.',

    shortVerb: 'Refills favor 1-2-3; Ascending +2 cards, Holo 1 & ×1.15',

    modifiers: {
      refillBias: { forbidSameNumber: true },
    },
    rules: [
      on(
        T.set,
        [E.grow(2), E.convert('holo', 1), E.multX(1.15)],
        [C.trait({ number: 'diff' })],
        '1-2-3 Sprout!',
      ),
    ],
    onAscend: [E.convert('holo', 2), E.multX(1.2)],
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
    conditionShort: 'Trigger Clarity 3×',
    durationSec: 20,
    difficultyTier: 2,
    enables: ['shields', 'holo'],
    payoffs: ['prism', 'shading'],
    anti: ['shading'],
    tagline: 'Clarity turns 2 cards Holo, and if Shading is ON it clears Shading for an Overshield and ×1.4 future match damage.',

    shortVerb: 'Clarity Holos 2; clears Shading for Shield & ×1.4 matches',

    rules: [
      on(T.clarity, [E.convert('holo', 2)], undefined, 'Crystal Holo!'),
      on(
        T.clarity,
        [{ do: 'quenchShading', thenEffects: [E.shield(1), E.multX(1.4)] }],
        [C.shadingActive],
        'Quench ×1.4!',
      ),
    ],
    onAscend: [E.convert('holo', 2), E.multX(1.15)],
  }),
  evo({
    id: 'clarity-lens:prism-optics',
    weaponId: 'clarity-lens',
    slotIndex: 1,
    name: 'All-Same Lens',
    icon: 'lorc/burning-eye',
    condition: { kind: 'number_set', mode: 'same', target: 3 },
    conditionText: 'Make 3 Same-Number matches',

    conditionShort: '3 same-number matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['number_same'],
    payoffs: ['number_same', 'number_diff'],
    anti: ['number_diff'],
    tagline: 'Clarity locks the board to matching numbers; same-number matches deal double damage and add +20% to all future matches.',

    shortVerb: 'Clarity locks matching numbers; same-number 2× & +20%',
    modifiers: { clarityLockSameNumber: { sameNumberMult: 2 } },
    rules: [
      on(T.set, [E.multAdd(0.2)], [C.trait({ number: 'same' })], 'All-Same +20%!'),
    ],
    onAscend: [{ do: 'simplify', ms: 6000 }, E.multX(1.2)],
  }),
  evo({
    id: 'clarity-lens:omniscient-sweep',
    weaponId: 'clarity-lens',
    slotIndex: 2,
    name: 'Omniscient Purge',
    icon: 'delapouite/broom',
    condition: { kind: 'weapon_proc', procKind: 'own', target: 3 },
    conditionText: 'Trigger Clarity 3 times',
    conditionShort: 'Trigger Clarity 3×',
    durationSec: 20,
    oneShot: true,
    difficultyTier: 3,
    enables: ['board_wipe'],
    payoffs: ['hints', 'prism'],
    anti: ['hints'],
    tagline: 'Triggering Clarity with 3+ Hints spends 3 Hints to wipe the board and boost all future matches by ×1.75, then this evolution ends.',

    shortVerb: '1-shot: Clarity spends 3 Hints for Board Wipe & ×1.75',
    rules: [
      on(
        T.clarity,
        [
          {
            do: 'forfeitHints',
            count: 3,
            minRequired: 3,
            thenEffects: [E.wipe(), E.multX(1.75), E.endEvo],
          },
        ],
        [C.holdingAtLeast('hints', 3)],
        'Omniscient ×1.75!',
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
    difficultyTier: 3,
    ascensionTargetStep: 2,
    enables: ['shading', 'prism', 'holo'],
    payoffs: ['holo', 'prism', 'shading'],
    tagline: 'Wild cards count as Rainbow Matches, turn Shading ON for 10 seconds, and boost all future matches by ×1.15.',

    shortVerb: 'Wilds count as Rainbows, Shading ON 10s & ×1.15 matches',

    modifiers: { wildCountsAsRainbow: true },
    rules: [
      on(
        T.trick('wild'),
        [E.shading(10000), E.multX(1.15)],
        undefined,
        "Joker's ×1.15!",
      ),
    ],
    onAscend: [E.multX(1.15)],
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
    difficultyTier: 2,
    ascensionTargetStep: 2,
    enables: ['sticky', 'coins', 'holo'],
    payoffs: ['holo', 'sticky'],
    tagline: 'Wild cards arrive Sticky and drop 10 coins when cracked; each Wild matched adds +20% to all future match damage.',

    shortVerb: 'Wilds arrive Sticky (+10 coins) & add +20% match damage',

    modifiers: { wildsArriveSticky: { crackCoins: 10 } },
    rules: [on(T.trick('wild'), [E.multAdd(0.2)], undefined, 'Wild Piñata +20%!')],
    onAscend: [E.convert('holo', 1), E.multX(1.15)],
  }),
  evo({
    id: 'wild-card:chaos-royal',
    weaponId: 'wild-card',
    slotIndex: 2,
    name: 'Wild Anchor',
    icon: 'delapouite/card-joker',
    condition: { kind: 'rainbow_set', target: 3 },
    conditionText: 'Make 3 Rainbow Matches',

    conditionShort: '3 Rainbow Matches',

    durationSec: 20,
    difficultyTier: 3,
    enables: ['holo', 'board_power'],
    payoffs: ['board_wipe', 'prism'],
    anti: ['board_wipe'],
    tagline: 'Cancel your next Board Wipe to create 4 Wild cards and add +15 Card Power; Rainbow Matches boost all future matches by ×1.3.',

    shortVerb: 'Cancel Wipe for 4 Wilds & +15 power; Rainbows ×1.3 matches',

    modifiers: {
      interceptBoardWipe: { mode: 'wild_anchor' },
    },
    rules: [on(T.rainbow, [E.multX(1.3)], undefined, 'Wild Anchor ×1.3!')],
    onAscend: [E.multCards(1.5, 'all', 5), E.multX(1.25)],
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
    conditionShort: '3 full-heart Parries',
    durationSec: 20,
    difficultyTier: 3,
    enables: ['field_size'],
    payoffs: ['parries', 'vitality'],
    anti: ['vitality'],
    tagline: 'Parrying at full hearts costs 1 heart, adds 3 cards to the board, and boosts all future matches by ×1.4 for the rest of the fight.',

    shortVerb: 'Full-heart Parry: -1 heart, +3 cards & ×1.4 matches',

    rules: [
      on(
        T.parry(),
        [{ do: 'sacrificeHeart', amount: 1, minRemaining: 1, thenEffects: [E.grow(3), E.multX(1.4)] }],
        [C.heartsFull],
        'Sanctuary ×1.4!',
      ),
    ],
    onAscend: [E.grow(2), E.multX(1.25)],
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
    difficultyTier: 2,
    enables: ['vitality', 'marks', 'sticky'],
    payoffs: ['vitality'],
    tagline: 'Every 2nd match heals 1 heart; each heal Marks 2 cards, makes 1 random row Sticky, and adds +15% to all future match damage.',

    shortVerb: '2nd match heals; heals Mark 2, Sticky row & +15% matches',

    rules: [
      on(T.nth(2), [E.heal(1)], undefined, 'Phoenix Mend!'),
      on(
        T.healed,
        [E.mark(2), { do: 'makeSticky', target: 'row', extraHealth: 1 }, E.multAdd(0.15)],
        undefined,
        { callout: 'Phoenix Pyre!', maxPerTurn: 1 },
      ),
    ],
    onAscend: [E.mark(2), E.multX(1.2)],
  }),
  evo({
    id: 'mending-charm:immortal-bloom',
    weaponId: 'mending-charm',
    slotIndex: 2,
    name: 'Immortal Bloom',
    icon: 'lorc/heart-bottle',
    condition: { kind: 'shape_set', shape: 'all_diff', target: 3 },
    conditionText: 'Make 3 all-different-shape matches',

    conditionShort: '3 all-different shapes',
    durationSec: 22,
    difficultyTier: 2,
    enables: ['max_hearts'],
    payoffs: ['prism', 'color_orange'],
    anti: ['field_size'],
    tagline: 'Matches with 3 different shapes have a 35% chance for +1 Max Heart (up to +4) and +25% future match damage; Orange matches shrink the board by 1.',

    shortVerb: '3-shape matches 35% +1 Max Heart & +25%; Orange shrinks -1',

    rules: [
      on(
        T.set,
        [E.emptyHeart(1, { fill: true, maxPerFight: 4 }), E.multAdd(0.25)],
        [C.trait({ allDiffShape: true }), C.chance(35)],
        'Immortal Bloom!',
      ),
      on(T.set, [E.shrink(1)], [C.trait({ color: 'red' })], 'Wither -1!'),
    ],
    onAscend: [E.multX(1.2)],
  }),

  // ══ 37. LIFE VESSEL ══════════════════════════════════════════════════════
  evo({
    id: 'life-vessel:vital-bastion',
    weaponId: 'life-vessel',
    slotIndex: 0,
    name: 'Pristine Edge',
    icon: 'skoll/hearts',
    condition: { kind: 'board_state', check: 'hearts_full', threshold: 1, setsRequired: 3 },
    conditionText: 'Make 3 matches at full hearts',

    conditionShort: '3 full-heart matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: [],
    payoffs: ['max_hearts', 'vitality', 'shields'],
    tagline: 'While at full hearts, gain +20% match damage for each Max Heart, plus ×1.4 damage while you hold an Overshield.',

    shortVerb: 'Full hearts: +20% per Max Heart, and ×1.4 with Shield',
    modifiers: {
      setMultPerScale: [{ scale: 'maxHearts', perUnit: 0.2, when: [C.heartsFull] }],
      conditionalMultiplier: [{ when: [C.fullHpAndShield], multiplier: 1.4 }],
    },
    onAscend: [E.shield(1, 'wave'), E.multAdd(0.15)],
  }),
  evo({
    id: 'life-vessel:bloodline-beam',
    weaponId: 'life-vessel',
    slotIndex: 1,
    name: 'Heartline Laser',
    icon: 'lorc/broken-heart-zone',
    condition: { kind: 'board_state', check: 'hearts_full', threshold: 1, setsRequired: 4 },
    conditionText: 'Make 4 matches at full hearts',

    conditionShort: '4 full-heart matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['destruction', 'board_power'],
    payoffs: ['max_hearts', 'vitality'],
    tagline: 'While at full hearts, every 2nd match fires a row laser and permanently gives every spot in that row +3 Board-Slot Power.',

    shortVerb: 'Full hearts: every 2nd match row-lasers & +3 row slots',

    rules: [
      on(
        T.set,
        [E.laser(A.matchedRow), E.empowerSlots(3, 'matched_row')],
        [C.heartsFull],
        { callout: 'Heartline Laser!', everyNth: 2 },
      ),
    ],
    onAscend: [E.scaleSlots(1.3, 'all', { minAdd: 2 })],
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
    difficultyTier: 3,
    enables: ['vitality'],
    payoffs: ['max_hearts'],
    anti: ['max_hearts'],
    tagline: 'Give up 1 Max Heart to heal to full; each Max Heart left deals 35 damage and adds +30% to all future matches, then this evolution ends.',

    shortVerb: '1-shot: -1 Max Heart → full heal & +30% per heart left',
    openingEffects: [
      {
        do: 'cutMaxHearts',
        amount: 1,
        minRemaining: 1,
        damagePerRemaining: 35,
        healToFull: true,
        thenEffects: [E.multAdd(0.3, { per: 'maxHearts' })],
      },
      E.endEvo,
    ],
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
    conditionShort: 'Lose or spend 3 hearts',
    durationSec: 20,
    difficultyTier: 3,
    enables: ['destruction', 'links'],
    payoffs: ['parries', 'vitality', 'shields'],
    anti: ['parries', 'vitality', 'shields'],
    tagline: 'Skipping a Parry or spending an Overshield on a match blasts 4 cards, Links 2 cards, and boosts all future matches by ×1.35.',

    shortVerb: 'Skip Parry or spend Shield: blast 4, Link 2 & ×1.35',
    rules: [
      on(
        T.parrySkipped,
        [E.explode(A.random(4)), E.link(2), E.multX(1.35)],
        undefined,
        'Grudge ×1.35!',
      ),
      on(
        T.manualSet,
        [
          E.forfeitShield(1, [
            E.explode(A.random(4)),
            E.link(2),
            E.multX(1.35),
          ]),
        ],
        [C.hasShield],
        { callout: 'Shield Shatter ×1.35!', maxPerTurn: 1 },
      ),
    ],
    onAscend: [E.link(2), E.multX(1.25)],
  }),
  evo({
    id: 'life-link:martyrs-retort',
    weaponId: 'life-link',
    slotIndex: 1,
    name: 'Crimson Buffer',
    icon: 'lorc/broken-heart',
    condition: { kind: 'resource_action', action: 'link_created_or_destroyed', target: 4 },
    conditionText: 'Create or destroy 4 Links',
    conditionShort: '4 Link actions',
    durationSec: 20,
    difficultyTier: 2,
    enables: ['shields', 'board_power', 'destruction', 'links'],
    payoffs: ['links', 'shields'],
    tagline: 'Breaking a Link gives an Overshield (once per match) and +2 Linked Board-Slot Power; blocking a hit blasts 3 cards and boosts future matches by ×1.3.',

    shortVerb: 'Broken Links grant Shield; Shield blocks blast 3 & ×1.3',
    rules: [
      on(T.linkGone, [E.shield(1), E.empowerSlots(2, 'linked')], undefined, { callout: 'Crimson Ward!', maxPerTurn: 1 }),
      on(T.shieldBlocked, [E.explode(A.random(3)), E.multX(1.3)], undefined, 'Retort ×1.3!'),
    ],
    onAscend: [E.shield(1), E.multX(1.2)],
  }),
  evo({
    id: 'life-link:crimson-superpulse',
    weaponId: 'life-link',
    slotIndex: 2,
    name: 'Heart Sacrifice Beam',
    icon: 'lorc/burning-passion',
    condition: { kind: 'color_set', color: 'purple', target: 3 },
    conditionText: 'Make 3 Pink matches',

    conditionShort: '3 Pink matches',

    durationSec: 20,
    difficultyTier: 3,
    ascensionTargetStep: 1,
    enables: ['destruction', 'links', 'color_pink'],
    payoffs: ['color_pink', 'color_orange', 'vitality'],
    anti: ['color_orange', 'vitality'],
    tagline: 'Banish Orange cards; Pink matches spend 1 heart (if at 2+) to fire a cross laser, refill Pink, and boost future matches by ×1.4.',

    shortVerb: 'Banish Orange; Pink spends 1 heart for cross laser & ×1.4',
    modifiers: { refillBias: { banishColors: ['red'] } },
    rules: [
      on(
        T.set,
        [
          {
            do: 'sacrificeHeart',
            amount: 1,
            minRemaining: 1,
            thenEffects: [
              E.laser(A.cross),
              E.bias({ forceColor: 'purple' }, 'matched_slots'),
              E.multX(1.4),
            ],
          },
        ],
        [C.trait({ color: 'purple' }), C.heartsAtLeast(2)],
        'Heart Beam ×1.4!',
      ),
    ],
    onAscend: [E.link(2), E.multX(1.25)],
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
    difficultyTier: 1,
    ascensionTargetStep: 6,
    enables: ['max_hearts'],
    payoffs: ['vitality', 'destruction'],
    tagline: 'Every 3 heals at full hearts burst for 30 damage, add +1 Max Heart (once), and add +30% to all future match damage.',

    shortVerb: '3 full-heart heals: 30 damage, +1 Max Heart & +30% matches',

    rules: [
      on(T.overheal, [{ do: 'bankSoul', triggerAt: 3, maxHeartOnce: true, burstDamage: 30 }], undefined, { callout: 'Soul Banked!', maxPerTurn: 1 }),
      on(T.overheal, [E.multAdd(0.3)], undefined, { callout: 'Soul Harvest +30%!', everyNth: 3, maxPerTurn: 1 }),
    ],
    onAscend: [E.heal(1), E.multAdd(0.1)],
  }),
  evo({
    id: 'soul-harvest:pyre-of-souls',
    weaponId: 'soul-harvest',
    slotIndex: 1,
    name: 'Ash Harvest',
    icon: 'skoll/burning-skull',
    condition: { kind: 'color_set', color: 'red', target: 3 },
    conditionText: 'Make 3 Orange matches',

    conditionShort: '3 Orange matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['burn', 'vitality'],
    payoffs: ['burn', 'color_orange'],
    tagline: 'Orange matches light 2 cards on fire; every 4 burned cards heal 1 heart and boost all Burn damage by ×1.3.',

    shortVerb: 'Orange matches light 2 fires; 4 burns heal 1 & ×1.3 Burn',

    rules: [
      on(T.set, [E.ignite(2)], [C.trait({ color: 'red' })], 'Ash Spark!'),
      on(T.burned, [E.heal(1), E.scale('burnMult', { multiply: 1.3 })], undefined, { callout: 'Ash Harvest ×1.3!', everyNth: 4 }),
    ],
    onAscend: [E.scale('burnMult', { multiply: 1.2 }), E.multX(1.15)],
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
    difficultyTier: 2,
    ascensionTargetStep: 6,
    enables: ['vitality', 'max_hearts'],
    payoffs: ['board_wipe', 'destruction'],
    tagline: 'Board Wipes heal 2 hearts, grant +1 Max Heart (up to +2), and boost all future matches by ×1.4.',

    shortVerb: 'Board Wipes heal 2, +1 Max Heart & ×1.4 future matches',

    rules: [
      on(
        T.boardWipe,
        [E.heal(2), E.emptyHeart(1, { maxPerFight: 2 }), E.multX(1.4)],
        undefined,
        'Resurrect ×1.4!',
      ),
    ],
    onAscend: [E.heal(1), E.multX(1.2)],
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
    difficultyTier: 1,
    enables: ['links', 'shape_triangle'],
    payoffs: ['links', 'hazards'],
    tagline: 'Every 4th match or defused trap Links 2 cards, refills 2 Triangles, and adds +20% to Link damage.',

    shortVerb: '4th match or trap defuse: Link 2, 2 Triangles & +20% Link',

    rules: [
      on(T.nth(4), [E.link(2), E.bias({ forceShape: 'diamond', count: 2 }, 'matched_slots'), E.scale('linkDamageMult', { amount: 0.2 })], undefined, 'Tripwire!'),
      on(T.defused, [E.link(2), E.bias({ forceShape: 'diamond', count: 2 }, 'matched_slots'), E.scale('linkDamageMult', { amount: 0.2 })], undefined, 'Tripwire!'),
    ],
    onAscend: [E.link(2), E.multAdd(0.1)],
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
    difficultyTier: 3,
    enables: ['shields', 'board_power', 'links'],
    payoffs: ['parries', 'hazards', 'links'],
    anti: ['hazards'],
    tagline: 'Parrying grants a wave Overshield, clears 1 trap for +3 Linked Board-Slot Power (or Links 2), and boosts future matches by ×1.3.',

    shortVerb: 'Parry: Shield, clear trap (+3 slot) & ×1.3 future matches',

    rules: [
      on(
        T.parry(),
        [
          { do: 'cleanseOneHazard', empowerLinkedSlot: 3, fallbackLinks: 2 },
          E.shield(1, 'wave'),
          E.multX(1.3),
        ],
        undefined,
        'Counter Snare ×1.3!',
      ),
    ],
    onAscend: [E.scaleSlots(1.4, 'linked', { minAdd: 2 }), E.multX(1.25)],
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
    difficultyTier: 3,
    enables: ['links'],
    payoffs: ['parries', 'links'],
    tagline: 'Perfect Parrying with 3+ Links on the board doubles all Link damage for the rest of the fight, then this evolution ends.',
    shortVerb: '1-shot: Perfect Parry with 3+ Links doubles Link damage',
    rules: [
      on(
        T.parry(true),
        [E.scale('linkDamageMult', { multiply: 2 }), E.endEvo],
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
    conditionText: 'Make 3 Circle matches',

    conditionShort: '3 Circle matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['graces', 'parries'],
    payoffs: ['shape_circle', 'graces'],
    tagline: 'Each Grace you hold adds +15% match damage; Circle matches widen your next Parry by 50%, grant +1 Grace, and boost future matches by ×1.15.',

    shortVerb: '+15%/Grace; Circles +50% Parry, +1 Grace & ×1.15 hits',

    modifiers: { setMultPerScale: [{ scale: 'grace', perUnit: 0.15 }] },
    rules: [
      on(
        T.set,
        [{ do: 'widenParryWindow', pct: 50, uses: 1 }, E.grace(1), E.multX(1.15)],
        [C.trait({ shape: 'oval' })],
        'Lucky Circle ×1.15!',
      ),
    ],
    onAscend: [E.grace(1), E.multX(1.2)],
  }),
  evo({
    id: 'second-chance:iron-will',
    weaponId: 'second-chance',
    slotIndex: 1,
    name: 'No Safety Net',
    icon: 'delapouite/stone-wall',
    condition: { kind: 'clean_streak', target: 3 },
    conditionText: 'Make 3 clean matches',

    conditionShort: '3 clean matches',

    durationSec: 22,
    difficultyTier: 3,
    ascensionTargetStep: 2,
    enables: ['vitality'],
    payoffs: ['graces', 'parries', 'shields'],
    anti: ['graces', 'shields'],
    tagline: 'Give up all Graces and 1 Overshield; while at 0 Graces, Parries heal 1 heart and every 3rd match boosts future matches by ×1.25.',

    shortVerb: 'Give up Graces & Shield; at 0 Graces 3rd match ×1.25',

    openingEffects: [{ do: 'forfeitGrace', count: 'all' }, E.forfeitShield(1)],
    rules: [
      on(T.parry(), [E.heal(1)], [C.holdingZero('graces')], 'Iron Heal!'),
      on(T.set, [E.multX(1.25)], [C.holdingZero('graces')], { callout: 'Iron Will ×1.25!', everyNth: 3 }),
    ],
    onAscend: [E.multX(1.25)],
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
    difficultyTier: 3,
    enables: ['board_wipe'],
    payoffs: ['graces', 'parries'],
    anti: ['graces'],
    tagline: 'Parrying with 3+ Graces spends them all to wipe the board and add +35% future match damage per Grace spent, then this evolution ends.',

    shortVerb: '1-shot: Parry spends 3+ Graces for Wipe & +35% each',
    rules: [
      on(
        T.parry(),
        [
          E.multAdd(0.35, { per: 'grace' }),
          { do: 'forfeitGrace', count: 'all', minRequired: 3, thenEffects: [E.wipe(), E.endEvo] },
        ],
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
    difficultyTier: 2,
    enables: ['coins', 'color_pink'],
    payoffs: ['graces'],
    tagline: 'Once per match when you gain a Grace, drop 15 coins, turn 1 card Pink, and boost all future matches by ×1.15.',

    shortVerb: 'Gaining Grace drops 15 coins, turns 1 Pink & ×1.15',
    rules: [
      on(
        T.graceGained,
        [
          E.coins(15),
          { do: 'transformBoardCards', target: 'random', count: 1, toColor: 'purple' },
          E.multX(1.15),
        ],
        undefined,
        { callout: 'Grace Mint ×1.15!', maxPerTurn: 1 },
      ),
    ],
    onAscend: [E.grace(1), E.coins(15)],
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
    difficultyTier: 2,
    enables: ['field_size', 'board_power'],
    payoffs: ['graces', 'field_size'],
    anti: ['graces'],
    tagline: 'Every 2nd match spends 1 Grace to add 3 cards to the board and give the bottom row +3 permanent Board-Slot Power.',

    shortVerb: '2nd match spends 1 Grace for +3 cards & +3 bottom slots',

    rules: [
      on(
        T.set,
        [{ do: 'forfeitGrace', count: 1, minRequired: 1, thenEffects: [E.grow(3), E.empowerSlots(3, 'bottom_row')] }],
        [C.holdingAtLeast('graces', 1)],
        { callout: 'Clover Field +3!', everyNth: 2 },
      ),
    ],
    onAscend: [E.grace(1), E.scaleSlots(1.3, 'all', { minAdd: 2 })],
  }),
  evo({
    id: 'fortune-token:wishing-well',
    weaponId: 'fortune-token',
    slotIndex: 2,
    name: 'Wishing Well',
    icon: 'delapouite/well',
    condition: { kind: 'synergy_delta', attr: 'coins', target: 25 },
    conditionText: 'Earn 25 battle coins',
    conditionShort: 'Earn 25 coins',
    durationSec: 20,
    difficultyTier: 2,
    ascensionTargetStep: 15,
    enables: ['graces', 'echoes'],
    payoffs: ['coins'],
    anti: ['coins'],
    tagline: 'Every 3rd match spends 10 coins to gain +1 Grace, double your next weapon trigger, and boost future matches by ×1.2.',

    shortVerb: '3rd match spends 10 coins: +1 Grace, 2× trigger & ×1.2',

    rules: [
      on(
        T.set,
        [
          {
            do: 'spendCoins',
            amount: 10,
            requireHeld: true,
            thenEffects: [E.grace(1), E.doubleNext, E.multX(1.2)],
          },
        ],
        [C.holdingAtLeast('coins', 10)],
        { callout: 'Wish ×1.2!', everyNth: 3 },
      ),
    ],
    onAscend: [E.grace(1), E.coins(10), E.multX(1.2)],
  }),

  // ══ 43. GRACE CONDUIT ════════════════════════════════════════════════════
  evo({
    id: 'grace-conduit:judgement-beam',
    weaponId: 'grace-conduit',
    slotIndex: 0,
    name: 'Judgement Beam',
    icon: 'lorc/angel-outfit',
    condition: { kind: 'shape_set', shape: 'diamond', target: 3 },
    conditionText: 'Make 3 Triangle matches',

    conditionShort: '3 Triangle matches',

    durationSec: 20,
    difficultyTier: 3,
    ascensionTargetStep: 1,
    enables: ['destruction'],
    payoffs: ['graces', 'shape_triangle'],
    anti: ['graces'],
    tagline: 'Triangle matches spend 1 Grace to fire a cross laser and boost all future matches by ×1.35.',

    shortVerb: 'Triangles spend 1 Grace for cross laser & ×1.35 matches',

    rules: [
      on(
        T.set,
        [
          {
            do: 'forfeitGrace',
            count: 1,
            minRequired: 1,
            thenEffects: [E.laser(A.cross), E.multX(1.35)],
          },
        ],
        [C.trait({ shape: 'diamond' }), C.holdingAtLeast('graces', 1)],
        'Judgement ×1.35!',
      ),
    ],
    onAscend: [E.grace(1), E.multX(1.25)],
  }),
  evo({
    id: 'grace-conduit:hymn-of-light',
    weaponId: 'grace-conduit',
    slotIndex: 1,
    name: 'Shaded Grace',
    icon: 'delapouite/church',
    condition: { kind: 'board_state', check: 'graces_held_at_least', threshold: 1, setsRequired: 4 },
    conditionText: 'Make 4 matches while holding 1+ Grace',

    conditionShort: '4 matches with Grace',

    durationSec: 20,
    difficultyTier: 3,
    ascensionTargetStep: 1,
    enables: ['shading', 'destruction'],
    payoffs: ['graces', 'shading'],
    anti: ['shading', 'graces'],
    tagline: 'Turns Shading ON for 20 seconds; spending a Grace clears Shading to fire a row laser and boost all future matches by ×1.4.',

    shortVerb: 'Shading ON 20s; spend Grace for row laser & ×1.4 matches',

    openingEffects: [E.shading(20000)],
    rules: [
      on(
        T.graceUsed,
        [{ do: 'quenchShading', thenEffects: [E.laser(A.row), E.multX(1.4)] }],
        [C.shadingActive],
        'Shaded Grace ×1.4!',
      ),
      on(
        T.graceForfeited,
        [{ do: 'quenchShading', thenEffects: [E.laser(A.row), E.multX(1.4)] }],
        [C.shadingActive],
        'Shaded Grace ×1.4!',
      ),
    ],
    onAscend: [E.shading(20000), E.multX(1.2)],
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
    difficultyTier: 3,
    enables: ['graces', 'shields', 'board_power'],
    payoffs: ['parries', 'destruction'],
    anti: ['destruction'],
    tagline: 'Blasts spare Marked and Holo cards (+2 Board-Slot Power); Parries grant +1 Grace, a wave Overshield, and ×1.3 future matches.',

    shortVerb: 'Blasts spare Marks & Holos (+2); Parries +Grace & ×1.3',
    modifiers: {
      blastShieldSpec: { protect: 'marked_and_holo', slotBonus: 2 },
    },
    rules: [on(T.parry(), [E.grace(1), E.shield(1, 'wave'), E.multX(1.3)], undefined, 'Seraph ×1.3!')],
    onAscend: [E.grace(1), E.scaleSlots(1.25, 'all', { minAdd: 1 })],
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
    difficultyTier: 1,
    enables: ['graces', 'board_power'],
    payoffs: ['destruction'],
    anti: ['destruction'],
    tagline: 'Blasts spare cards (+2 Board-Slot Power) and grant +1 Grace every 2nd blast; each Grace you hold adds +15% match damage.',

    shortVerb: 'Blasts spare cards (+2 slots, +Grace); +15% per Grace',
    modifiers: {
      blastShieldSpec: { protect: 'all', slotBonus: 2, graceEveryNth: 2 },
      setMultPerScale: [{ scale: 'grace', perUnit: 0.15 }],
    },
    onAscend: [E.grace(1), E.multAdd(0.1)],
  }),
  evo({
    id: 'chaos-conduit:static-discharge',
    weaponId: 'chaos-conduit',
    slotIndex: 1,
    name: 'Bolt Conduit',
    icon: 'sbed/electric',
    condition: { kind: 'shape_set', shape: 'squiggle', target: 3 },
    conditionText: 'Make 3 Bolt matches',

    conditionShort: '3 Bolt matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['shape_bolt'],
    payoffs: ['graces', 'shape_bolt'],
    tagline: 'Whenever you gain or spend a Grace (once per match), your refills arrive all Bolts and add +20% to all future match damage.',

    shortVerb: 'Gain or spend Grace: refill Bolts & +20% match damage',

    rules: [
      on(T.graceUsed, [E.bias({ forceShape: 'squiggle' }, 'matched_slots'), E.multAdd(0.2)], undefined, { callout: 'Bolt Surge +20%!', maxPerTurn: 1 }),
      on(T.graceGained, [E.bias({ forceShape: 'squiggle' }, 'matched_slots'), E.multAdd(0.2)], undefined, { callout: 'Bolt Surge +20%!', maxPerTurn: 1 }),
      on(T.graceForfeited, [E.bias({ forceShape: 'squiggle' }, 'matched_slots'), E.multAdd(0.2)], undefined, { callout: 'Bolt Surge +20%!', maxPerTurn: 1 }),
    ],
    onAscend: [E.grace(1), E.multX(1.2)],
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
    difficultyTier: 2,
    enables: ['echoes', 'holo'],
    payoffs: ['graces', 'destruction'],
    tagline: 'While holding 3+ Graces, explosions have a 50% chance to fire an Echo Match, turn 1 refill Holo, and boost Echo damage by ×1.25.',

    shortVerb: '3+ Graces: blasts 50% Echo, Holo 1 & ×1.25 Echo damage',
    rules: [
      on(
        T.w('explosion'),
        [E.echo, E.bias({ makeHolo: true, count: 1 }, 'next_refill'), E.scale('echoDamageMult', { multiply: 1.25 })],
        [C.holdingAtLeast('graces', 3), C.manualOnly, C.chance(50)],
        { callout: 'Stormglass Echo!', maxPerTurn: 1 },
      ),
    ],
    onAscend: [E.grace(1), E.scale('echoDamageMult', { multiply: 1.2 })],
  }),

  // ══ 45. SEEKER LENS ══════════════════════════════════════════════════════
  evo({
    id: 'seeker-lens:hoarders-glare',
    weaponId: 'seeker-lens',
    slotIndex: 0,
    name: "Hoarder's Glare",
    icon: 'lorc/light-bulb',
    condition: { kind: 'resource_action', action: 'unhinted_set', target: 4 },
    conditionText: 'Make 4 unhinted matches',

    conditionShort: '4 unhinted matches',

    durationSec: 20,
    difficultyTier: 1,
    isWorkhorse: true,
    enables: ['hints'],
    payoffs: ['hints'],
    tagline: 'Every Hint you hold adds +20% to your match damage, up to ×2.5 total.',

    shortVerb: '+20% match damage per Hint you hold (up to ×2.5)',

    modifiers: {
      setMultPerScale: [{ scale: 'heldHints', perUnit: 0.2, cap: 2.5 }],
    },
    onAscend: [E.hint(1), E.multAdd(0.1)],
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
    difficultyTier: 2,
    enables: ['marks', 'sticky'],
    payoffs: ['hints'],
    anti: ['hints'],
    tagline: 'Using a Hint Marks all 3 hinted cards as Sticky (+25 bounty) and boosts all future matches by ×1.2.',

    shortVerb: 'Hints Mark 3 cards Sticky (+25) & boost matches ×1.2',

    rules: [
      on(
        T.hintUsed,
        [{ do: 'makeSticky', target: 'hinted', extraHealth: 1, bounty: 25, alsoMark: true }, E.multX(1.2)],
        undefined,
        'Hint Bounty ×1.2!',
      ),
    ],
    onAscend: [E.hint(1), E.scale('markMult', { multiply: 1.2 })],
  }),
  evo({
    id: 'seeker-lens:eureka-flash',
    weaponId: 'seeker-lens',
    slotIndex: 2,
    name: 'Blind Genius',
    icon: 'delapouite/idea',
    condition: { kind: 'resource_action', action: 'unhinted_set', target: 3 },
    conditionText: 'Make 3 unhinted matches',

    conditionShort: '3 unhinted matches',

    durationSec: 22,
    difficultyTier: 3,
    ascensionTargetStep: 2,
    enables: ['board_power'],
    payoffs: ['hints'],
    anti: ['hints'],
    tagline: 'Burn all Hints for +10 Board-Slot Power on every spot and ×1.35 future match damage; while at 0 Hints, matches deal ×1.65 and boost future matches by ×1.2.',

    shortVerb: 'Burn Hints (+10 slots, ×1.35); 0 Hints: ×1.65 & ×1.2',
    openingEffects: [{ do: 'forfeitHints', count: 'all' }, E.empowerSlots(10, 'all'), E.multX(1.35)],
    modifiers: { conditionalMultiplier: [{ when: [C.holdingZero('hints')], multiplier: 1.65 }] },
    rules: [
      on(T.set, [E.multX(1.2)], [C.holdingZero('hints')], 'Blind Genius ×1.2!'),
    ],
    onAscend: [E.scaleSlots(1.25, 'all', { minAdd: 2 }), E.multX(1.25)],
  }),

  // ══ 46. CRYSTAL ORB ══════════════════════════════════════════════════════
  evo({
    id: 'crystal-orb:time-stop-vault',
    weaponId: 'crystal-orb',
    slotIndex: 0,
    name: 'Crystal Circles',
    icon: 'lorc/floating-crystal',
    condition: { kind: 'shape_set', shape: 'oval', target: 3 },
    conditionText: 'Make 3 Circle matches',

    conditionShort: '3 Circle matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['hints', 'shape_circle', 'holo'],
    payoffs: ['shape_circle', 'hints'],
    tagline: 'Deal +10% more match damage for each Hint you hold (up to double); Circle matches refill a Holo Circle and grant +1 Hint.',

    shortVerb: '+10% damage per Hint; Circles refill Holo Circle & Hint',
    modifiers: { setMultPerScale: [{ scale: 'heldHints', perUnit: 0.1, cap: 2 }] },
    rules: [
      on(
        T.set,
        [E.bias({ forceShape: 'oval', makeHolo: true, count: 1 }, 'matched_slots'), E.hint(1)],
        [C.trait({ shape: 'oval' })],
        { callout: 'Crystal Circle!', maxPerTurn: 1 },
      ),
    ],
    onAscend: [E.scale('maxHints', { amount: 1, cap: 4 }), E.hint(1), E.multX(1.2)],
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
    difficultyTier: 2,
    enables: [],
    payoffs: ['hints', 'field_size'],
    anti: ['hints', 'field_size'],
    tagline: 'Using a Hint shrinks the board by 1 card and boosts all future matches by ×1.2 for the rest of the fight.',

    shortVerb: 'Using a Hint shrinks the board by 1 & boosts hits ×1.2',

    rules: [on(T.hintUsed, [E.shrink(1), E.multX(1.2)], undefined, 'Compact ×1.2!')],
    onAscend: [E.hint(1), E.multX(1.2)],
  }),
  evo({
    id: 'crystal-orb:astral-archive',
    weaponId: 'crystal-orb',
    slotIndex: 2,
    name: 'Astral Cash-In',
    icon: 'lorc/crystal-ball',
    condition: { kind: 'resource_action', action: 'unhinted_set', target: 6 },
    conditionText: 'Make 6 unhinted matches',

    conditionShort: '6 unhinted matches',

    durationSec: 20,
    oneShot: true,
    difficultyTier: 3,
    enables: ['echoes'],
    payoffs: ['hints'],
    anti: ['hints'],
    tagline: 'With 2+ Hints held, your next match spends up to 3 Hints to fire 1 Echo Match each and boost all future matches by ×1.5, then ends.',

    shortVerb: '1-shot: spend 2–3 Hints for Echoes and ×1.5 future matches',

    rules: [
      on(
        T.set,
        [
          {
            do: 'forfeitHints',
            count: 'all',
            minRequired: 2,
            maxSpent: 3,
            echoPerSpent: true,
            thenEffects: [E.multX(1.5), E.endEvo],
          },
        ],
        [C.holdingAtLeast('hints', 2)],
        'Astral Cash-In!',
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
    conditionShort: 'Earn 25 coins',
    durationSec: 20,
    difficultyTier: 2,
    ascensionTargetStep: 25,
    enables: ['coins'],
    payoffs: ['coins', 'board_power'],
    anti: ['board_power'],
    tagline: 'Deal +5% more match damage for every 10 battle coins earned (up to double); at 10+ Board-Slot Power, spend all Board-Slot Power for double coins.',

    shortVerb: 'Coins boost damage (up to ×2); spend 10+ Slot Power',
    modifiers: {
      setMultPerScale: [{ scale: 'coinsEarned', perUnit: 0.05, cap: 2 }],
    },
    rules: [
      on(
        T.set,
        [{ do: 'drainSlotPower', mode: 'coins_and_base', coinMult: 2, baseDamagePerTen: 0 }],
        [C.slotPowerAtLeast(10)],
        'Golden Touch!',
      ),
    ],
    onAscend: [E.multX(1.15)],
  }),
  evo({
    id: 'fortunes-favor:gold-rush-blast',
    weaponId: 'fortunes-favor',
    slotIndex: 1,
    name: 'Paid Explosives',
    icon: 'delapouite/coins-pile',
    condition: { kind: 'synergy_delta', attr: 'coins', target: 25 },
    conditionText: 'Earn 25 battle coins',
    conditionShort: 'Earn 25 coins',
    durationSec: 20,
    difficultyTier: 2,
    ascensionTargetStep: 25,
    enables: ['destruction', 'burn'],
    payoffs: ['coins'],
    anti: ['coins'],
    tagline: 'Each match, spend 5 coins to blast a 2×2 area, ignite 1 neighbor, and boost all future Blast damage by +15%.',

    shortVerb: 'Spend 5 coins per match: 2×2 blast, ignite 1, +15% Blasts',

    rules: [
      on(
        T.set,
        [
          {
            do: 'spendCoins',
            amount: 5,
            requireHeld: true,
            thenEffects: [E.explode(A.block(2, 2)), E.ignite(1, 'neighbors'), E.scale('blastMult', { amount: 0.15 })],
          },
        ],
        [C.holdingAtLeast('coins', 5)],
        { callout: 'Gold Rush!', maxPerTurn: 1 },
      ),
    ],
    onAscend: [E.scale('blastMult', { multiply: 1.2 })],
  }),
  evo({
    id: 'fortunes-favor:midas-cascade',
    weaponId: 'fortunes-favor',
    slotIndex: 2,
    name: 'Golden Numbers',
    icon: 'lorc/gold-scarab',
    condition: { kind: 'number_set', mode: 'same', target: 3 },
    conditionText: 'Make 3 Same-Number matches',

    conditionShort: '3 Same-Number matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['coins', 'number_same'],
    payoffs: ['number_same', 'coins'],
    anti: ['number_diff'],
    tagline: 'Same-Number matches drop +10 coins, deal 2 matching-number cards (no 1-2-3), and add +15% match damage for the fight.',

    shortVerb: 'Same-Number matches give +10 coins, 2 same numbers & +15%',

    rules: [
      on(
        T.set,
        [E.coins(10), E.bias({ forceNumber: 'same_as_matched', count: 2, forbid123: true }, 'matched_slots'), E.multAdd(0.15)],
        [C.trait({ number: 'same' })],
        'Midas +15%!',
      ),
    ],
    onAscend: [E.coins(15), E.multX(1.2)],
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
    conditionShort: 'Earn 25 coins',
    durationSec: 20,
    difficultyTier: 2,
    ascensionTargetStep: 25,
    enables: ['marks', 'coins', 'hints'],
    payoffs: ['hints', 'marks'],
    tagline: 'Marked cards pay +5 bonus coins; once per match, gaining a Hint Marks 2 cards and adds +15% Mark damage for the fight.',

    shortVerb: 'Marks pay +5 coins; gaining a Hint Marks 2 & boosts Marks',
    modifiers: { markedCardBonusCoins: 5 },
    rules: [
      on(
        T.hintGained,
        [E.mark(2), E.scale('markMult', { amount: 0.15 })],
        undefined,
        { callout: 'Bounty Atlas!', maxPerTurn: 1 },
      ),
    ],
    onAscend: [E.hint(1), E.scale('markMult', { multiply: 1.15 })],
  }),
  evo({
    id: 'fortunes-blessing:treasure-map',
    weaponId: 'fortunes-blessing',
    slotIndex: 1,
    name: 'Buy-a-Row',
    icon: 'lorc/treasure-map',
    condition: { kind: 'synergy_delta', attr: 'coins', target: 30 },
    conditionText: 'Earn 30 battle coins',
    conditionShort: 'Earn 30 coins',
    durationSec: 20,
    difficultyTier: 2,
    ascensionTargetStep: 25,
    enables: ['field_size', 'board_power'],
    payoffs: ['coins'],
    anti: ['coins'],
    tagline: 'Every 3rd match, spend 15 coins to add 3 cards with +3 permanent Board-Slot Power each and boost future matches by ×1.2.',

    shortVerb: 'Every 3rd match: spend 15¢ for +3 Power cards & ×1.2',

    rules: [
      on(
        T.set,
        [
          {
            do: 'spendCoins',
            amount: 15,
            requireHeld: true,
            thenEffects: [E.grow(3), E.empowerSlots(3, 'new_row'), E.multX(1.2)],
          },
        ],
        [C.holdingAtLeast('coins', 15)],
        { callout: 'Buy-a-Row ×1.2!', everyNth: 3 },
      ),
    ],
    onAscend: [E.scaleSlots(1.2, 'all', { minAdd: 1 })],
  }),
  evo({
    id: 'fortunes-blessing:sovereign-mint',
    weaponId: 'fortunes-blessing',
    slotIndex: 2,
    name: 'Mint Circles',
    icon: 'lorc/gems',
    condition: { kind: 'shape_set', shape: 'oval', target: 3 },
    conditionText: 'Make 3 Circle matches',

    conditionShort: '3 Circle matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['shape_circle', 'coins'],
    payoffs: ['shape_circle', 'shape_bolt', 'coins'],
    anti: ['shape_bolt'],
    tagline: 'Banish Bolts; Circle matches refill 2 Circles and drop +8 coins, and every 20 coins earned adds +20% match damage.',

    shortVerb: 'Banish Bolts; Circles pay +8 coins; 20 coins adds +20%',
    modifiers: {
      refillBias: { banishShapes: ['squiggle'] },
    },
    rules: [
      on(T.set, [E.coins(8), E.bias({ forceShape: 'oval', count: 2 }, 'matched_slots')], [C.trait({ shape: 'oval' })], 'Mint +8 coins!'),
      on(T.coinsMilestone(20), [E.multAdd(0.2)], undefined, 'Mint +20%!'),
    ],
    onAscend: [E.coins(15), E.multX(1.2)],
  }),

  // ══ 51. CHRONO SHARD ═════════════════════════════════════════════════════
  evo({
    id: 'chrono-shard:tempo-lock',
    weaponId: 'chrono-shard',
    slotIndex: 0,
    name: 'Blue Freeze Clock',
    icon: 'delapouite/metronome',
    condition: { kind: 'color_set', color: 'green', target: 3 },
    conditionText: 'Make 3 Blue matches',

    conditionShort: '3 Blue matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['color_blue', 'time'],
    payoffs: ['color_blue', 'color_orange', 'time'],
    anti: ['color_orange'],
    tagline: 'Banish Orange cards; Blue matches freeze the clock for 3 seconds, refill 2 Blue cards, and add +20% match damage for the fight.',

    shortVerb: 'Banish Orange; Blue matches freeze 3s, deal 2 Blue & +20%',

    modifiers: {
      refillBias: { banishColors: ['red'] },
    },
    rules: [
      on(
        T.set,
        [E.freeze(3000), E.bias({ forceColor: 'green', count: 2 }, 'matched_slots'), E.multAdd(0.2)],
        [C.trait({ color: 'green' })],
        { callout: 'Blue Freeze!', maxPerTurn: 1 },
      ),
    ],
    onAscend: [E.freeze(3000), E.multX(1.2)],
  }),
  evo({
    id: 'chrono-shard:time-sight',
    weaponId: 'chrono-shard',
    slotIndex: 1,
    name: 'Anchor Time',
    icon: 'delapouite/time-synchronization',
    condition: { kind: 'quick_sets', withinMs: 5000, target: 3 },
    conditionText: 'Make 3 quick matches (under 5s)',

    conditionShort: '3 quick (under 5s)',
    durationSec: 20,
    difficultyTier: 3,
    ascensionTargetStep: 2,
    enables: ['time'],
    payoffs: ['board_wipe', 'time'],
    anti: ['board_wipe'],
    tagline: 'Freeze time for 4 seconds (and turn Board Wipes into a 6-second Freeze); every match while Frozen boosts all future matches by ×1.3.',

    shortVerb: 'Turn Wipes into 6s Freeze; Frozen hits boost ×1.3',

    openingEffects: [E.freeze(4000)],
    modifiers: {
      interceptBoardWipe: { mode: 'time_anchor' },
    },
    rules: [
      on(T.set, [E.multX(1.3)], [{ kind: 'frozen' }], { callout: 'Frozen ×1.3!', maxPerTurn: 1 }),
    ],
    onAscend: [E.freeze(4000), E.multX(1.25)],
  }),
  evo({
    id: 'chrono-shard:chronosphere',
    weaponId: 'chrono-shard',
    slotIndex: 2,
    name: 'Bolt Overclock',
    icon: 'lorc/sands-of-time',
    condition: { kind: 'shape_set', shape: 'squiggle', target: 3 },
    conditionText: 'Make 3 Bolt matches',

    conditionShort: '3 Bolt matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['shape_bolt', 'time'],
    payoffs: ['shape_bolt', 'time'],
    tagline: 'Bolt matches refill 1 Bolt, add +2 seconds to the clock, and charge your other evolutions.',

    shortVerb: 'Bolt matches deal 1 Bolt, +2s & charge evolutions',

    rules: [
      on(
        T.set,
        [E.bias({ forceShape: 'squiggle', count: 1 }, 'matched_slots'), E.time(2), E.ascend('other', 1)],
        [C.trait({ shape: 'squiggle' })],
        'Bolt Overclock!',
      ),
    ],
    onAscend: [E.time(3), E.ascend('other', 1), E.multX(1.25)],
  }),

  // ══ 54. TIME DROP ════════════════════════════════════════════════════════
  evo({
    id: 'time-drop:golden-hour',
    weaponId: 'time-drop',
    slotIndex: 0,
    name: 'Patient Dew',
    icon: 'lorc/stopwatch',
    condition: { kind: 'patient_sets', minGapMs: 5000, target: 3 },
    conditionText: 'Make 3 slow matches (5+ seconds)',

    conditionShort: '3 slow (5+ sec)',
    durationSec: 20,
    difficultyTier: 3,
    ascensionTargetStep: 2,
    enables: ['vitality', 'time'],
    payoffs: ['time', 'streaks', 'burn'],
    anti: ['streaks', 'burn'],
    tagline: 'Slow matches (5+ seconds) reset your Speed Combo for +4 seconds and +20% match damage per Combo step, and put out all Fires to heal 1 heart.',

    shortVerb: 'Slow matches trade Combo for time & damage; put out Fires',

    rules: [
      on(
        T.set,
        [
          { do: 'resetCombo', fightMultPerStep: 0.2, thenEffects: [E.time(4)] },
          { do: 'quenchFires', thenEffects: [E.heal(1, 2)] },
        ],
        [C.slow(5000)],
        'Patient Dew!',
      ),
    ],
    onAscend: [E.time(3), E.multX(1.2)],
  }),
  evo({
    id: 'time-drop:broken-hourglass',
    weaponId: 'time-drop',
    slotIndex: 1,
    name: 'Sand Shrink',
    icon: 'lorc/shattered-glass',
    condition: { kind: 'sets_or_proc', procKind: 'time', target: 3, altSetsTarget: 5 },
    conditionText: 'Make 5 matches or gain time 3 times',

    conditionShort: '5 matches or 3 Time',

    durationSec: 20,
    difficultyTier: 2,
    ascensionTargetStep: 2,
    enables: ['holo'],
    payoffs: ['field_size', 'time'],
    anti: ['field_size', 'time'],
    tagline: 'Every 2nd match spends 5 seconds to shrink the board by 1, turn 1 card Holo, and add +20% match damage for the fight.',

    shortVerb: 'Every 2nd match spends 5s: shrink 1, Holo 1 & +20% damage',

    rules: [
      on(
        T.set,
        [E.spendTime(5, [E.shrink(1), E.convert('holo', 1), E.multAdd(0.2)])],
        undefined,
        { callout: 'Sand Shrink!', everyNth: 2 },
      ),
    ],
    onAscend: [E.convert('holo', 1), E.multX(1.15)],
  }),
  evo({
    id: 'time-drop:second-spring',
    weaponId: 'time-drop',
    slotIndex: 2,
    name: 'Shading Dew',
    icon: 'lorc/flower-twirl',
    condition: { kind: 'color_set', color: 'green', target: 3 },
    conditionText: 'Make 3 Blue matches',

    conditionShort: '3 Blue matches',

    durationSec: 20,
    difficultyTier: 3,
    ascensionTargetStep: 1,
    enables: ['shading', 'vitality', 'echoes'],
    payoffs: ['shading', 'color_blue', 'time'],
    anti: ['shading'],
    tagline: 'Turn Shading ON for 15 seconds; gaining Time during Shading turns Shading off to heal 1 heart, fire an Echo Match, and boost matches by ×1.2.',

    shortVerb: 'Shading 15s; Time gain clears Shading: heal, Echo & ×1.2',
    openingEffects: [E.shading(15000)],
    rules: [
      on(
        T.w('time'),
        [{ do: 'quenchShading', thenEffects: [E.heal(1), E.echo, E.multX(1.2)] }],
        [C.shadingActive],
        { callout: 'Dew ×1.2!', maxPerTurn: 1 },
      ),
    ],
    onAscend: [E.shading(15000)],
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
    difficultyTier: 2,
    enables: ['number_diff', 'time', 'echoes'],
    payoffs: ['echoes', 'time'],
    tagline: 'Echo Matches refill as 1-2-3 cards, add +2 seconds to the clock, and boost all future Echo damage by +15%.',

    shortVerb: 'Echoes deal 1-2-3 cards, add +2s & +15% Echo damage',
    modifiers: { echoRefillBias: { balanced123: true } },
    rules: [on(T.echoSet, [E.time(2, true), E.scale('echoDamageMult', { amount: 0.15 })], undefined, { callout: 'Déjà Vu!', maxPerTurn: 2 })],
    onAscend: [E.scale('echoDamageMult', { multiply: 1.2 })],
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
    difficultyTier: 3,
    enables: ['links', 'echoes', 'parries', 'time'],
    payoffs: ['parries', 'links'],
    tagline: 'Parries add +2 seconds of Stagger, restore a Link with a 50% Echo chance, and boost all future matches by ×1.3.',

    shortVerb: 'Parries add 2s Stagger, restore a Link, 50% Echo & ×1.3',
    rules: [
      on(
        T.parry(),
        [
          { do: 'extendStagger', ms: 2000 },
          { do: 'rewindLink', count: 1, fallbackCreate: true },
          E.multX(1.3),
        ],
        undefined,
        'Rewind ×1.3!',
      ),
      on(T.parry(), [E.echo], [C.chance(50)], 'Parry Echo!'),
    ],
    onAscend: [E.link(2), E.multX(1.25)],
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
    difficultyTier: 3,
    enables: ['board_wipe'],
    payoffs: ['echoes'],
    anti: ['echoes'],
    tagline: 'Store your next 3 Echo Matches; your next manual match unleashes them as a Board Wipe and boosts all future matches by ×1.5, then ends.',

    shortVerb: '1-shot: bank 3 Echoes for a Board Wipe & ×1.5 hits',

    modifiers: { suppressEchoBankCount: 3 },
    rules: [
      on(
        T.manualSet,
        [{ do: 'releaseBankedEchoes', wipeAtCount: 3 }, E.multX(1.5), E.endEvo],
        [{ kind: 'bankedEchoesAtLeast', n: 3 }],
        'Echo Bank ×1.5!',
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
    conditionText: 'Make 3 matches with a Holo card',

    conditionShort: '3 Holo matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['board_power', 'time'],
    payoffs: ['holo'],
    anti: ['holo'],
    tagline: 'Each match drains 1 Holo card to charge your other evolutions and add +4 permanent Board-Slot Power to those spots.',

    shortVerb: 'Drain 1 Holo per match: charge evolutions & +4 Slot Power',

    rules: [
      on(
        T.set,
        [
          {
            do: 'drainHolo',
            count: 1,
            thenEffects: [E.empowerSlots(4, 'matched'), E.ascend('other', 1)],
          },
        ],
        [C.holoOnBoardAtLeast(1)],
        'Holo Siphon!',
      ),
    ],
    onAscend: [E.convert('holo', 2), E.scaleSlots(1.25, 'all', { minAdd: 1 })],
  }),
  evo({
    id: 'catalyst-prism:prism-cannon',
    weaponId: 'catalyst-prism',
    slotIndex: 1,
    name: 'Triangle Prism Beam',
    icon: 'skoll/laser-burst',
    condition: { kind: 'shape_set', shape: 'diamond', target: 3 },
    conditionText: 'Make 3 Triangle matches',

    conditionShort: '3 Triangle matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['destruction', 'shape_triangle', 'holo'],
    payoffs: ['prism', 'shape_triangle'],
    tagline: 'Rainbow and Triangle matches fire a row laser, refill 1 Holo Triangle, and boost future Blast damage by +15%.',

    shortVerb: 'Rainbows & Triangles: laser, Holo Triangle & +15% Blasts',
    rules: [
      on(
        T.rainbow,
        [
          E.laser(A.row),
          E.bias({ forceShape: 'diamond', makeHolo: true, count: 1 }, 'matched_slots'),
          E.scale('blastMult', { amount: 0.15 }),
        ],
        undefined,
        { callout: 'Prism Beam!', maxPerTurn: 1 },
      ),
      on(
        T.set,
        [
          E.laser(A.row),
          E.bias({ forceShape: 'diamond', makeHolo: true, count: 1 }, 'matched_slots'),
          E.scale('blastMult', { amount: 0.15 }),
        ],
        [C.trait({ shape: 'diamond' })],
        { callout: 'Triangle Beam!', maxPerTurn: 1 },
      ),
    ],
    onAscend: [E.convert('holo', 2), E.scale('blastMult', { multiply: 1.2 })],
  }),
  evo({
    id: 'catalyst-prism:harmonic-convergence',
    weaponId: 'catalyst-prism',
    slotIndex: 2,
    name: 'Spectrum Collapse',
    icon: 'delapouite/star-formation',
    condition: { kind: 'special_cards_matched', cardTag: 'holo', target: 4, perSet: true },
    conditionText: 'Make 4 matches with a Holo card',

    conditionShort: '4 Holo matches',

    durationSec: 20,
    oneShot: true,
    difficultyTier: 3,
    enables: ['board_power'],
    payoffs: ['holo'],
    anti: ['holo'],
    tagline: 'With 3+ Holo cards on the board, your next match drains them all for +5 Board-Slot Power and +30% future match damage each, then ends.',

    shortVerb: '1-shot: drain 3+ Holos for +5 Slot Power & +30% match each',

    rules: [
      on(
        T.set,
        [
          {
            do: 'drainHolo',
            count: 'all',
            slotBonusEach: 5,
            fightMultEach: 0.3,
          },
          E.endEvo,
        ],
        [C.holoOnBoardAtLeast(3)],
        'Spectrum Collapse!',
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
    conditionShort: '3 Evolutions',
    durationSec: 20,
    difficultyTier: 2,
    enables: ['echoes', 'color_pink'],
    payoffs: ['echoes'],
    tagline: 'When another evolution powers up or ends, fire an Echo Match that refills 2 Pink cards and boosts all future matches by ×1.25.',

    shortVerb: 'Other evolutions power up: Echo, 2 Pink cards & ×1.25',
    rules: [
      on(
        T.evoEnd(true),
        [E.bias({ forceColor: 'purple', count: 2 }, 'echo_slots'), E.echo, E.multX(1.25)],
        undefined,
        { callout: 'Encore ×1.25!', maxPerTurn: 1 },
      ),
    ],
    onAscend: [E.echo, E.multX(1.25)],
  }),
  evo({
    id: 'encore-mask:curtain-of-gold',
    weaponId: 'encore-mask',
    slotIndex: 1,
    name: 'Quick Curtain',
    icon: 'delapouite/theater-curtains',
    condition: { kind: 'quick_sets', withinMs: 5000, target: 3 },
    conditionText: 'Make 3 quick matches (under 5s)',

    conditionShort: '3 quick (under 5s)',
    durationSec: 20,
    difficultyTier: 3,
    ascensionTargetStep: 2,
    enables: ['coins'],
    payoffs: ['time', 'streaks'],
    anti: ['time'],
    tagline: 'Other evolutions recharge 25% faster for +15 coins; when one powers up or ends, trade 3 seconds for ×1.2 matches and +10% stronger future upgrades.',

    shortVerb: 'Other evolutions 25% faster; trade 3s for ×1.2 matches',

    modifiers: { otherEvoDurationScale: 0.75, encoreFinaleCoins: 15 },
    rules: [
      on(
        T.evoEnd(true),
        [E.spendTime(3, [E.multX(1.2), E.scale('scalingGainMult', { amount: 0.1 })])],
        undefined,
        { callout: 'Curtain ×1.2!', maxPerTurn: 1 },
      ),
    ],
    onAscend: [E.coins(15), E.multX(1.2)],
  }),
  evo({
    id: 'encore-mask:standing-ovation',
    weaponId: 'encore-mask',
    slotIndex: 2,
    name: 'Standing Ovation',
    icon: 'delapouite/hand-ok',
    condition: { kind: 'color_set', color: 'purple', target: 3 },
    conditionText: 'Make 3 Pink matches',

    conditionShort: '3 Pink matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['vitality', 'max_hearts'],
    payoffs: ['color_pink'],
    tagline: 'Whenever another weapon evolves or powers up, heal 1 heart (plus up to +2 Max Hearts) and add +20% match damage for the fight.',

    shortVerb: 'Other evolutions heal 1 heart, +2 Max Hearts & +20%',
    rules: [
      on(T.evoStart(true), [E.heal(1), E.multAdd(0.2)], undefined, { callout: 'Ovation +20%!', maxPerWave: 2 }),
      on(T.evoAscend(true), [E.heal(1), E.multAdd(0.2)], undefined, { callout: 'Ovation +20%!', maxPerWave: 2 }),
      on(T.evoStart(true), [E.emptyHeart(1, { fill: true, maxPerFight: 2 })], undefined, {
        callout: '+1 Max Heart!',
        maxPerFight: 2,
      }),
    ],
    onAscend: [E.heal(1), E.multAdd(0.2)],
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
    difficultyTier: 2,
    enables: ['echoes'],
    payoffs: ['hazards', 'marks', 'holo'],
    tagline: 'Echo Matches target traps, Marks, and Holo cards first, and every trap you defuse permanently adds +20% Echo chance.',

    shortVerb: 'Echoes target traps, Marks & Holos; defuse adds +20% Echo',
    modifiers: { echoPriority: 'hazards_marks_holo' },
    rules: [
      on(T.defused, [E.scale('echoChance', { amount: 20 })], undefined, 'Resonance +20%!'),
    ],
    onAscend: [E.scale('echoDamageMult', { multiply: 1.25 })],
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
    difficultyTier: 1,
    enables: ['echoes'],
    payoffs: ['echoes'],
    tagline: 'Echo Matches automatically charge your other evolutions, and each one triggered adds +10% Echo chance (up to +50%).',

    shortVerb: 'Echoes charge other evolutions; each adds +10% Echo',
    modifiers: { echoPriority: 'evo_charge' },
    rules: [
      on(T.evoStart(true), [E.scale('echoChance', { amount: 10, cap: 50 })], undefined, 'Buddy +10%!'),
      on(T.evoAscend(true), [E.scale('echoChance', { amount: 10, cap: 50 })], undefined, 'Buddy +10%!'),
    ],
    onAscend: [E.ascend('other', 1), E.multAdd(0.15)],
  }),
  evo({
    id: 'echo-stone:echo-bomb-chorus',
    weaponId: 'echo-stone',
    slotIndex: 2,
    name: 'Red Rum',
    icon: 'lorc/echo-ripples',
    condition: { kind: 'color_set', color: 'red', target: 3 },
    conditionText: 'Make 3 Orange matches',

    conditionShort: '3 Orange matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['color_orange'],
    payoffs: ['echoes'],
    tagline: 'Every card cleared by an Echo Match is replaced with an Orange card, and each Echo boosts future Echo damage by +15%.',

    shortVerb: 'Echoes refill all Orange cards and add +15% Echo damage',
    modifiers: {
      echoRefillBias: { forceColor: 'red' },
    },
    rules: [
      on(T.echoSet, [E.scale('echoDamageMult', { amount: 0.15 })], undefined, { callout: 'Red Rum!', maxPerTurn: 1 }),
    ],
    onAscend: [E.scale('echoDamageMult', { multiply: 1.2 })],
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
    difficultyTier: 1,
    isWorkhorse: true,
    enables: ['echoes'],
    payoffs: ['echoes'],
    tagline: 'Every Echo Match adds +10% Echo chance (up to +40%) and +8 bonus Echo damage for the rest of the fight.',

    shortVerb: 'Each Echo adds +10% Echo chance (max +40%) & +8 damage',
    resetCounters: ['feedbackEchoes'],
    modifiers: { evoLocalEchoChancePerStack: { pctPerEcho: 10, maxPct: 40, damagePerEcho: 8 } },
    onAscend: [E.multAdd(0.15)],
  }),
  evo({
    id: 'chain-reaction:cascade-beam',
    weaponId: 'chain-reaction',
    slotIndex: 1,
    name: 'Bolt Chain',
    icon: 'lorc/lightning-arc',
    condition: { kind: 'shape_set', shape: 'squiggle', target: 3 },
    conditionText: 'Make 3 Bolt matches',

    conditionShort: '3 Bolt matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['echoes', 'shape_bolt'],
    payoffs: ['shape_bolt', 'echoes'],
    tagline: 'Manual Bolt matches always fire an Echo Match (50% chance for two) and add +20% Echo damage; Echoes deal 1 Bolt card.',

    shortVerb: 'Manual Bolts Echo (50% twice) & +20% Echo; deal 1 Bolt',
    modifiers: { echoRefillBias: { forceShape: 'squiggle', count: 1 } },
    rules: [
      on(T.manualSet, [E.echo, E.scale('echoDamageMult', { amount: 0.2 })], [C.trait({ shape: 'squiggle' })], 'Bolt Echo!'),
      on(T.manualSet, [E.echo], [C.trait({ shape: 'squiggle' }), C.chance(50)], 'Double Bolt!'),
    ],
    onAscend: [E.scale('echoDamageMult', { multiply: 1.2 })],
  }),
  evo({
    id: 'chain-reaction:crystal-choir',
    weaponId: 'chain-reaction',
    slotIndex: 2,
    name: 'Ground the Circuit',
    icon: 'lorc/crystal-wand',
    condition: { kind: 'shape_set', shape: 'squiggle', exclude: true, target: 3 },
    conditionText: 'Make 3 non-Bolt matches',

    conditionShort: '3 non-Bolt',
    durationSec: 22,
    difficultyTier: 2,
    enables: ['destruction'],
    payoffs: ['shape_bolt', 'echoes'],
    anti: ['shape_bolt'],
    tagline: 'Banish Bolts from new cards for ×1.3 future match damage; Echo Matches without Bolts fire a row laser and boost future Blasts by +20%.',

    shortVerb: 'Banish Bolts (×1.3 matches); non-Bolt Echoes laser & +20%',

    openingEffects: [E.multX(1.3)],
    modifiers: { refillBias: { banishShapes: ['squiggle'] } },
    rules: [
      on(
        T.echoSet,
        [E.laser(A.row), E.scale('blastMult', { amount: 0.2 })],
        [C.trait({ noShape: 'squiggle' })],
        { callout: 'Circuit Beam!', maxPerTurn: 1 },
      ),
    ],
    onAscend: [E.scale('blastMult', { multiply: 1.2 })],
  }),

  // ══ 60. CASCADE CORE ═════════════════════════════════════════════════════
  evo({
    id: 'cascade-core:wildfire-echo',
    weaponId: 'cascade-core',
    slotIndex: 0,
    name: 'Wildfire Echo',
    icon: 'lorc/flame-spin',
    condition: { kind: 'color_set', color: 'red', target: 3 },
    conditionText: 'Make 3 Orange matches',

    conditionShort: '3 Orange matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['color_orange', 'echoes', 'burn'],
    payoffs: ['color_orange', 'echoes', 'burn', 'color_blue'],
    anti: ['color_blue'],
    tagline: 'Banish Blue cards; manual Orange matches have a 50% chance to Echo, and every Echo ignites 2 cards and adds +20% Burn damage.',

    shortVerb: 'Banish Blue; Orange 50% Echo; Echoes burn 2 & +20% Burn',
    modifiers: { refillBias: { banishColors: ['green'] } },
    rules: [
      on(T.manualSet, [E.echo], [C.trait({ color: 'red' }), C.chance(50)], 'Wildfire Echo!'),
      on(T.echoSet, [E.ignite(2), E.scale('burnMult', { amount: 0.2 })], undefined, { callout: 'Wildfire +20%!', maxPerTurn: 1 }),
    ],
    onAscend: [E.scale('burnMult', { multiply: 1.2 })],
  }),
  evo({
    id: 'cascade-core:ember-swarm',
    weaponId: 'cascade-core',
    slotIndex: 1,
    name: 'Number Cascade',
    icon: 'delapouite/burning-forest',
    condition: { kind: 'number_set', mode: 'diff', target: 3 },
    conditionText: 'Make 3 Ascending Matches (1-2-3)',

    conditionShort: 'Three Ascending Matches (1-2-3)',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['burn', 'number_diff'],
    payoffs: ['number_diff', 'number_same', 'echoes'],
    anti: ['number_same'],
    tagline: 'Stop same-number refills; Echo Matches deal 1-2-3 cards, ignite 2 cards, and boost future Burn damage by +20%.',

    shortVerb: 'No same-number refills; Echoes deal 1-2-3, burn 2 & +20%',
    modifiers: {
      echoRefillBias: { balanced123: true },
      refillBias: { forbidSameNumber: true },
    },
    rules: [
      on(T.echoSet, [E.ignite(2), E.scale('burnMult', { amount: 0.2 })], undefined, { callout: 'Ember +20%!', maxPerTurn: 1 }),
    ],
    onAscend: [E.scale('burnMult', { multiply: 1.2 })],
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
    difficultyTier: 3,
    enables: ['vitality'],
    payoffs: ['burn', 'echoes'],
    anti: ['burn', 'echoes'],
    tagline: 'Boost all future Echoes by ×1.5; cancel your next 2 Echo fires to heal 1 heart and add +15 permanent Echo damage each, then ends.',
    shortVerb: '1-shot: ×1.5 Echoes; stop 2 fires for +15 damage & heal',
    openingEffects: [E.scale('echoDamageMult', { multiply: 1.5 })],
    modifiers: { cancelEchoIgnitions: { count: 2, bonusEchoDamage: 15, healAmount: 1 } },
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
    difficultyTier: 1,
    enables: ['links', 'board_power'],
    payoffs: ['links'],
    tagline: 'Every match creates 1 Link, and whenever a Link breaks, those spots gain +2 permanent Board-Slot Power.',

    shortVerb: 'Every match adds 1 Link; broken Links add +2 Slot Power',

    rules: [
      on(T.set, [E.link(1)], undefined, 'Loom Link!'),
      on(T.linkGone, [E.empowerSlots(2, 'linked')], undefined, { callout: 'Loom +2!', maxPerTurn: 2 }),
    ],
    onAscend: [E.scaleSlots(1.25, 'linked', { minAdd: 1 }), E.multAdd(0.1)],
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
    difficultyTier: 2,
    enables: ['vitality'],
    payoffs: ['links', 'sticky'],
    anti: ['sticky'],
    tagline: 'Every 3rd Link broken heals 1 heart, strips Sticky from Linked cards (+18 damage each), and adds +25% Link damage.',
    shortVerb: 'Every 3rd Link broken: heal 1, strip Sticky & +25% Links',
    rules: [
      on(
        T.linkGone,
        [E.heal(1), { do: 'stripSticky', target: 'linked', damageEach: 18 }, E.scale('linkDamageMult', { amount: 0.25 })],
        undefined,
        { callout: 'Stitched +25%!', everyNth: 3 },
      ),
    ],
    onAscend: [E.heal(1), E.scale('linkDamageMult', { multiply: 1.2 })],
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
    difficultyTier: 3,
    enables: ['board_wipe'],
    payoffs: ['links'],
    anti: ['links'],
    tagline: 'Snap every Link on your next match for +15 damage and +25% future match damage per Link (5+ Links wipe the board), then ends.',

    shortVerb: '1-shot: snap all Links for +15 & +25% each (5+ wipes)',
    rules: [
      on(
        T.set,
        [{ do: 'snapAllLinks', damagePerLink: 15, fightMultPerLink: 0.25, wipeAtCount: 5 }, E.endEvo],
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
    difficultyTier: 2,
    ascensionTargetStep: 3,
    enables: ['sticky', 'marks'],
    payoffs: ['links', 'sticky'],
    tagline: 'New cards in Linked spots arrive Sticky and Marked (+12 damage); cracking a Sticky card adds +10% Link damage (up to double).',
    shortVerb: 'Linked refills Sticky & Marked (+12); cracking +10% Links',
    modifiers: { linkedRefillStickyMarked: { bounty: 12 } },
    rules: [
      on(T.stickyBroken, [E.scale('linkDamageMult', { amount: 0.1, cap: 2 })], undefined, { callout: 'Sticky Web!', maxPerTurn: 1 }),
    ],
    onAscend: [E.link(1), E.scale('markMult', { amount: 0.15, cap: 2.5 })],
  }),
  evo({
    id: 'web-weaver:web-of-echoes',
    weaponId: 'web-weaver',
    slotIndex: 1,
    name: 'Triangle Web',
    icon: 'lorc/spider-web',
    condition: { kind: 'shape_set', shape: 'diamond', target: 3 },
    conditionText: 'Make 3 Triangle matches',

    conditionShort: '3 Triangle matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['shape_triangle', 'echoes'],
    payoffs: ['shape_triangle', 'links'],
    tagline: 'Matching a Linked Triangle refills both Linked spots as Triangles, adds +20% Link damage, and has a 50% chance to Echo.',
    shortVerb: 'Linked Triangles refill Triangles, +20% Links & 50% Echo',
    rules: [
      on(
        T.manualSet,
        [E.bias({ forceShape: 'diamond' }, 'linked_slots'), E.scale('linkDamageMult', { amount: 0.2 })],
        [C.cardInSet('link_triangle')],
        'Triangle Web!',
      ),
      on(T.manualSet, [E.echo], [C.cardInSet('link_triangle'), C.chance(50)], 'Web Echo!'),
    ],
    onAscend: [E.link(2), E.multX(1.2)],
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
    difficultyTier: 2,
    ascensionTargetStep: 3,
    enables: ['coins', 'links'],
    payoffs: ['links', 'board_wipe'],
    tagline: 'Broken Links drop +4 coins, and every Board Wipe weaves 3 Links and boosts all future matches by ×1.3.',

    shortVerb: 'Broken Links drop 4 coins; Wipes weave 3 Links & ×1.3',
    rules: [
      on(T.linkGone, [E.coins(4)], undefined, { callout: '+4 coins', maxPerTurn: 3 }),
      on(T.boardWipe, [E.link(3), E.multX(1.3)], undefined, 'Gilded Web!'),
    ],
    onAscend: [E.link(1), E.multAdd(0.15)],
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
    difficultyTier: 1,
    enables: ['shape_bolt', 'streaks'],
    payoffs: ['links'],
    tagline: 'Creating a Link refills 1 Bolt card and adds +1 Speed Combo; every 3rd Link permanently adds +2 Combo damage.',
    shortVerb: 'New Links deal 1 Bolt & +1 Combo; every 3rd +2 Combo',
    rules: [
      on(T.linkCreated, [E.bias({ forceShape: 'squiggle', count: 1 }, 'linked_slots'), E.combo(1)], undefined, 'Synapse!'),
      on(T.linkCreated, [E.scale('comboStepDamage', { amount: 2 })], undefined, { callout: 'Synapse +2!', everyNth: 3 }),
    ],
    onAscend: [E.link(2), E.multAdd(0.15)],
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
    difficultyTier: 2,
    ascensionTargetStep: 3,
    enables: ['shading', 'links', 'hints'],
    payoffs: ['shading', 'links'],
    tagline: 'Turn Shading ON for 15 seconds; Shaded matches create 2 Links, boost Link damage by +20%, and give +1 Hint every 2nd match.',

    shortVerb: 'Shading 15s; Shaded matches Link 2, +20% Links & Hints',

    openingEffects: [E.shading(15000)],
    rules: [
      on(T.set, [E.link(2), E.scale('linkDamageMult', { amount: 0.2 })], [C.shadingActive], 'Shading Links!'),
      on(T.set, [E.hint(1)], [C.shadingActive], { callout: '+1 Hint!', everyNth: 2 }),
    ],
    onAscend: [E.shading(15000), E.link(2)],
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
    difficultyTier: 3,
    ascensionTargetStep: 2,
    enables: ['echoes'],
    payoffs: ['links', 'field_size'],
    anti: ['field_size'],
    tagline: 'Shrink the board by 3; with 9 or fewer cards, broken Links have a 50% chance to fire an Echo Match and boost all future matches by ×1.35.',

    shortVerb: 'Shrink 3; on 9 or fewer cards, broken Links 50% Echo',
    openingEffects: [E.shrink(3)],
    rules: [
      on(T.linkGone, [E.echo, E.multX(1.35)], [C.boardAtMost(9), C.chance(50)], { callout: 'Hivemind ×1.35!', maxPerTurn: 1 }),
    ],
    onAscend: [E.link(2), E.multX(1.25)],
  }),

  // ══ 64. ECHO CHAMBER ═════════════════════════════════════════════════════
  evo({
    id: 'echo-chamber:overclock-web',
    weaponId: 'echo-chamber',
    slotIndex: 0,
    name: 'Same-Number Chamber',
    icon: 'lorc/radar-sweep',
    condition: { kind: 'number_set', mode: 'same', target: 3 },
    conditionText: 'Make 3 Same-Number matches',

    conditionShort: '3 Same-Number matches',

    durationSec: 20,
    difficultyTier: 2,
    enables: ['number_same', 'board_power'],
    payoffs: ['number_same', 'links'],
    tagline: 'Refills in Linked spots keep the same number and gain +2 permanent Board-Slot Power; Same-Number matches add +20% match damage.',

    shortVerb: 'Linked refills stay same number (+2 slots); +20% matches',

    modifiers: {
      linkedRefillSameNumber: { slotBonus: 2 },
    },
    rules: [
      on(T.set, [E.multAdd(0.2)], [C.trait({ number: 'same' })], 'Chamber +20%!'),
    ],
    onAscend: [E.scaleSlots(1.3, 'linked', { minAdd: 2 })],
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
    difficultyTier: 2,
    ascensionTargetStep: 3,
    enables: ['board_power', 'time'],
    payoffs: ['destruction', 'links'],
    anti: ['destruction'],
    tagline: 'Blasts protect Linked cards (+2 Board-Slot Power and +1 second), and each active Link adds +10% match damage (up to double).',

    shortVerb: 'Blasts shield Links (+2 Slot Power & +1s); +10% per Link',
    modifiers: {
      blastShieldSpec: { protect: 'linked', slotBonus: 2, secondsOncePerSet: 1 },
      setMultPerScale: [{ scale: 'activeLinks', perUnit: 0.1, cap: 2 }],
    },
    onAscend: [E.link(2), E.empowerSlots(2, 'linked')],
  }),
  evo({
    id: 'echo-chamber:chrono-symphony',
    weaponId: 'echo-chamber',
    slotIndex: 2,
    name: 'Ground & Echo',
    icon: 'lorc/psychic-waves',
    condition: { kind: 'shape_set', shape: 'squiggle', target: 3 },
    conditionText: 'Make 3 Bolt matches',

    conditionShort: '3 Bolt matches',

    durationSec: 20,
    oneShot: true,
    difficultyTier: 3,
    enables: ['shape_circle', 'echoes', 'time'],
    payoffs: ['shape_bolt'],
    anti: ['shape_bolt'],
    tagline: 'With 3+ Bolts on board, turn all Bolts into Circles for +3 seconds, 1 Echo per 3 Bolts (up to 2), and ×1.4 future matches, then ends.',

    shortVerb: '1-shot: turn 3+ Bolts to Circles for Echoes, +3s & ×1.4',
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
          E.multX(1.4),
          E.endEvo,
        ],
        [{ kind: 'traitOnBoardAtLeast', shape: 'squiggle', n: 3 }],
        'Grounded ×1.4!',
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

/** Total count of authored per-weapon evolutions (180). */
export const EVOLUTION_COUNT = WEAPON_EVOLUTIONS.length;

/** Total count of Armory weapons with authored evolutions (60). */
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

/** True when `id` is one of the 180 canonical per-weapon evolution IDs. */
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
