/**
 * Per-Weapon Timed Evolutions runtime engine (30-Node Synergy Graph & 186-Evolution System).
 *
 * Every equipped Armory weapon with an equipped evolution runs its own parallel
 * `WeaponEvolutionRuntime` (`charging` → `active` → `cooldown` → `charging`).
 * Zero global universal stat-stick chassis; supports 1-shot early-ending evolutions
 * (`endEvolution` → `evo_ended_early`), Encore Mask duration scaling, and all
 * deterministic `EvolutionCondition` kinds.
 */
import type { AttributeName, Card, Color, Shape, Weapon } from '@/types';
import { getBoardSizeForAttributes } from '@/utils/gameConfig';
import type {
  AdventureWeapon,
  AppliedWeaponSwap,
  EvolutionCondition,
  RunState,
  SynergyCounters,
  WeaponEvolutionDef,
  WeaponEvolutionLifecycle,
  WeaponEvolutionRuntime,
} from '../types';
import type { Effect, TrickKind, WeaponTriggerKind } from '../rules/types';
import { UNDERSTUDY_ID } from '../data/adventureWeapons';
import { resolveWeaponEvolution, resolvedEquippedEvolution } from '../data/evolutions';
import { activeWeaponEvolutions, EVOLUTION_CHASSIS } from './sources';
import {
  addCoins,
  bumpEvoCounter,
  consumeEvoCounter,
  dealDamage,
  emit,
  enqueue,
  ensureMutableWeaponEvolutions,
  foeMultiplier,
  GRID_COLS,
  lastStandMultiplier,
  mods,
  notifyEvoEvent,
  recordFmWeaponEvo,
  refreshSources,
  type Draft,
  type EvoHookEvent,
} from './fight';
import { applyEffect, fireOpening } from '../rules/engine';
import { countDifferentAttributes, differingAttributes, isRainbow } from './sets';
import { isCardMarked, type BountyState } from './cardPredicates';
import { patientWindowMs } from './passives';

/** Minimum required charge steps across all authored weapon evolutions. */
export const MIN_EVOLUTION_TARGET = 3;

/** Numeric progress goal for any `EvolutionCondition` (`allowSubMin` lets Slot B swaps target 1–2). */
export const conditionTarget = (cond: EvolutionCondition, allowSubMin = false): number => {
  const floor = allowSubMin ? 1 : MIN_EVOLUTION_TARGET;
  switch (cond.kind) {
    case 'trait_cycle': return Math.max(MIN_EVOLUTION_TARGET, 3);
    case 'combo_reach':
    case 'board_state':
      return Math.max(floor, cond.setsRequired ?? MIN_EVOLUTION_TARGET);
    case 'snowball_reach':
      return Math.max(floor, cond.target);
    case 'sets_or_proc':
      return Math.max(floor, cond.target);
    case 'understudy_mirror':
      return Math.max(floor, cond.target ?? MIN_EVOLUTION_TARGET);
    default:
      return Math.max(floor, cond.target);
  }
};

/** Resolve the equipped evolution ID for a weapon (explicit equip, else first unlocked evo for that weapon). */
export const resolveEquippedEvoId = (
  weaponId: string,
  equippedEvolutions: Readonly<Record<string, string>>,
  unlockedWeaponEvolutions: readonly string[]
): string | null =>
  resolvedEquippedEvolution(weaponId, equippedEvolutions, unlockedWeaponEvolutions, {
    allowExplicitWhenEmptyUnlocked: true,
  })?.id ?? null;

const leftNeighborWeapon = (weapons: readonly Weapon[], weaponId: string): Weapon | null => {
  for (let i = 1; i < weapons.length; i++) {
    if (weapons[i].id === weaponId) {
      const left = weapons[i - 1];
      if (left && left.id !== UNDERSTUDY_ID) return left;
    }
  }
  return null;
};

const WEAPON_SPECIAL_TO_PROC: Partial<Record<NonNullable<Weapon['specialEffect']>, WeaponTriggerKind>> = {
  explosive: 'explosion',
  laser: 'laser',
  fire: 'fire',
  ricochet: 'ricochet',
  echo: 'echo',
  chainReaction: 'echo',
  healing: 'heal',
  coinGain: 'coin',
  timeGain: 'time',
  hintGain: 'hint',
  boardGrowth: 'growth',
};

const EFFECT_TO_PROC_KIND: Partial<Record<Effect['do'], WeaponTriggerKind>> = {
  explode: 'explosion',
  laser: 'laser',
  ignite: 'fire',
  ricochet: 'ricochet',
  autoSet: 'echo',
  heal: 'heal',
  coins: 'coin',
  time: 'time',
  hint: 'hint',
  growBoard: 'growth',
};

/** True when `weapon` natively produces or triggers `kind` (via `specialEffect`, proc chance in `effects`, or Slot A swapped rules). */
const weaponMatchesProcKind = (weapon: Weapon, kind: WeaponTriggerKind): boolean => {
  if (weapon.specialEffect && WEAPON_SPECIAL_TO_PROC[weapon.specialEffect] === kind) return true;
  const rules = (weapon as AdventureWeapon).rules;
  if (rules?.some(r => r.effects.some(e => EFFECT_TO_PROC_KIND[e.do] === kind))) return true;
  const eff = weapon.effects;
  switch (kind) {
    case 'explosion': return (eff.explosionChance ?? 0) > 0;
    case 'laser': return (eff.laserChance ?? 0) > 0;
    case 'fire': return (eff.fireSpreadChance ?? 0) > 0;
    case 'ricochet': return (eff.ricochetChance ?? 0) > 0;
    case 'echo': return (eff.echoChance ?? 0) > 0 || (eff.chainReactionChance ?? 0) > 0;
    case 'heal': return (eff.healingChance ?? 0) > 0;
    case 'coin': return (eff.coinGainChance ?? 0) > 0;
    case 'time': return (eff.timeGainChance ?? 0) > 0;
    case 'hint': return (eff.hintGainChance ?? 0) > 0;
    case 'growth': return (eff.boardGrowthChance ?? 0) > 0;
  }
};

const TRICK_BY_WEAPON_ID: Partial<Record<string, TrickKind>> = {
  magnet: 'magnet',
  'bounty-poster': 'bounty',
  'mirror-shard': 'mirror',
  'odd-one-out': 'odd',
  'collectors-album': 'album',
  'twin-seed': 'twin',
  'fog-lantern': 'fog',
  'cursed-idol': 'curse',
  'chain-gang': 'chain',
  'thorn-bush': 'thorn',
  rust: 'rust',
  'tar-pit': 'tar',
  decoy: 'decoy',
  'long-fuse': 'fuse',
  'ice-block': 'ice',
  'greedy-chest': 'chest',
  tightrope: 'tightrope',
  'hot-potato': 'potato',
  'wild-card': 'wild',
  'card-lasso': 'lasso',
  'bowling-ball': 'bowling',
  'board-pendulum': 'pendulum',
  'long-shot': 'long_shot',
  'bingo-card': 'bingo',
  'falling-tiles': 'gravity',
  'trash-compactor': 'compactor',
  'giant-card': 'giant_card',
  'paint-roller': 'paint_roller',
  'neat-freak': 'neat_freak',
  'polar-opposites': 'polar_opposites',
  'keystone-crown': 'keystone',
  'golden-goose': 'golden_goose',
};

/** Resolve an evolution's runtime lifecycle (`one_shot` if `oneShot: true`, else `'permanent'` by default). */
export const evolutionLifecycle = (def: WeaponEvolutionDef): WeaponEvolutionLifecycle =>
  def.lifecycle ?? (def.oneShot ? 'one_shot' : 'permanent');

/** True when this evolution stays permanently active once ignited and Ascends on subsequent triggers. */
export const isPermanentEvolution = (def: WeaponEvolutionDef): boolean =>
  evolutionLifecycle(def) === 'permanent';

/**
 * Effective One-Shot recharge cooldown (ms) after Workshop `Evolution Lab` Tier `0..3`:
 *  - Tier 0: 100% base cooldown
 *  - Tier 1: -20% cooldown
 *  - Tier 2: -35% cooldown
 *  - Tier 3: -50% cooldown
 */
export const effectiveCooldownMsFor = (def: WeaponEvolutionDef | undefined, labTier = 0): number => {
  const base = def?.cooldownMs ?? EVOLUTION_CHASSIS.defaultCooldownMs;
  const tier = Math.max(0, Math.min(3, Math.floor(labTier) || 0));
  if (tier <= 0) return base;
  const scale = tier === 1 ? 0.8 : tier === 2 ? 0.65 : 0.5;
  return Math.max(1000, Math.round((base * scale) / 250) * 250);
};

/**
 * Effective One-Shot re-charge target after its first cooldown completes:
 * initial Turn-0 ignition stays at full `conditionTarget` (preventing Set-1 blowouts),
 * while Lab Tiers 1–3 cut subsequent re-triggers (`-1` / `-2` / `-2`, floor `2`).
 */
export const retriggerOneShotTargetFor = (def: WeaponEvolutionDef, labTier = 0): number => {
  const base = conditionTarget(def.condition, Boolean(def.swappedCondition));
  const tier = Math.max(0, Math.min(3, Math.floor(labTier) || 0));
  if (tier <= 0) return base;
  const reduction = tier === 1 ? 1 : 2;
  const raw = Math.max(2, base - reduction);
  if (
    def.condition.kind === 'trait_cycle' ||
    (def.condition.kind === 'special_cards_matched' && def.condition.inSingleSet)
  ) {
    return Math.min(3, raw);
  }
  return raw;
};

const overchargeTargetFor = (d: Draft, def: WeaponEvolutionDef, currentTier: number): number => {
  const base =
    def.swappedOverchargeTarget !== undefined
      ? Math.max(1, def.swappedOverchargeTarget)
      : conditionTarget(def.condition, Boolean(def.swappedCondition));
  // Escalate Ascension thresholds past Tier 1 by default so self-feeding evolutions
  // (coins/links/procs) cannot loop 12-20 Ascensions in a single fight while keeping
  // initial ignition and Tier 1 -> Tier 2 responsive.
  const defaultStep = Math.max(1, Math.ceil(base * 0.5));
  const stepAdd = (def.ascensionTargetStep ?? defaultStep) * Math.max(0, currentTier - 1);
  const labReduction = Math.max(0, Math.floor(d.evolutionLabTier ?? 0));
  const modReduction = Math.max(0, Math.round(mods(d).overchargeTargetReduction ?? 0));
  let otherScale = 1;
  if (!d.blankEvolutionRules) {
    for (const active of d.weaponEvolutions) {
      if (active.phase !== 'active' || active.weaponId === def.weaponId) continue;
      const otherDef = resolveWeaponEvolution(active.evoId, d.weaponSwaps);
      const s = otherDef?.source.modifiers?.otherEvoDurationScale;
      if (s !== undefined && s > 0 && s < 1) otherScale *= s;
    }
  }
  const scaled = Math.round((base + stepAdd) * otherScale);
  // Lab Tier 2+ unlocks a floor of 1 on Ascension thresholds (safe: `_ascendedThisAction` enforces max 1 Ascension/turn)
  // so Tiers 2 and 3 genuinely accelerate base-3 evolutions instead of hitting a dead Tier 1 floor!
  const minFloor = labReduction >= 2 ? 1 : 2;
  const rawTarget = Math.max(minFloor, scaled - labReduction - modReduction);
  // A trait only has 3 distinct values (`trait_cycle`), and a single Set only has 3 cards (`inSingleSet`) —
  // cap Ascension targets at 3 so permanent evolutions never soft-lock past Tier 2.
  if (
    def.condition.kind === 'trait_cycle' ||
    (def.condition.kind === 'special_cards_matched' && def.condition.inSingleSet)
  ) {
    return Math.min(3, rawTarget);
  }
  return rawTarget;
};

const isAlmostReady = (progress: number, target: number): boolean =>
  target > 1 ? progress >= target - 1 || progress / target >= 0.75 : false;

const makeTracker = (
  weaponId: string,
  evoId: string,
  def: WeaponEvolutionDef,
  synergy: SynergyCounters
): WeaponEvolutionRuntime => {
  const target = conditionTarget(def.condition, Boolean(def.swappedCondition));
  const permanent = isPermanentEvolution(def);
  const initialOverchargeTarget =
    def.swappedOverchargeTarget !== undefined ? Math.max(2, def.swappedOverchargeTarget) : target;
  return {
    weaponId,
    evoId,
    phase: 'charging',
    progress: 0,
    target,
    almostReady: false,
    activeRemainingMs: 0,
    durationMs: def.durationMs,
    cooldownRemainingMs: 0,
    triggersCount: 0,
    permanent,
    ascensionTier: 0,
    overchargeProgress: 0,
    overchargeTarget: initialOverchargeTarget,
    ...(def.condition.kind === 'synergy_delta' ? { synergyBaseline: synergy[def.condition.attr] ?? 0 } : {}),
    ...(def.condition.kind === 'sets_or_proc' ? { altSetsProgress: 0 } : {}),
  };
};

/** Build initial per-weapon evolution trackers at fight start. */
export const initWeaponEvolutions = (
  weapons: readonly Weapon[],
  equippedEvolutions: Readonly<Record<string, string>>,
  unlockedWeaponEvolutions: readonly string[],
  synergy: SynergyCounters,
  enabled: boolean,
  weaponSwaps?: readonly AppliedWeaponSwap[]
): WeaponEvolutionRuntime[] => {
  if (!enabled) return [];
  const trackers: WeaponEvolutionRuntime[] = [];
  const seen = new Set<string>();
  for (const w of weapons) {
    if (seen.has(w.id)) continue;
    seen.add(w.id);
    const evoId = resolveEquippedEvoId(w.id, equippedEvolutions, unlockedWeaponEvolutions);
    if (!evoId) continue;
    const def = resolveWeaponEvolution(evoId, weaponSwaps);
    if (!def) continue;
    trackers.push(makeTracker(w.id, evoId, def, synergy));
  }
  return trackers;
};

/** Synchronize `d.weaponEvolutions` after acquiring/swapping weapons mid-fight (preserves existing trackers). */
export const syncWeaponEvolutions = (d: Draft) => {
  if (!d.features.has('evolutions')) {
    d.weaponEvolutions = [];
    return;
  }
  const byWeapon = new Map(d.weaponEvolutions.map(t => [t.weaponId, t]));
  const next: WeaponEvolutionRuntime[] = [];
  const seen = new Set<string>();
  for (const w of d.weapons) {
    if (seen.has(w.id)) continue;
    seen.add(w.id);
    const existing = byWeapon.get(w.id);
    const evoId = resolveEquippedEvoId(w.id, d.equippedEvolutions, d.unlockedWeaponEvolutions);
    if (!evoId) continue;
    const def = resolveWeaponEvolution(evoId, d.weaponSwaps);
    if (!def) continue;
    if (existing && existing.evoId === evoId) {
      next.push(existing);
    } else {
      next.push(makeTracker(w.id, evoId, def, d.synergy));
    }
  }
  d.weaponEvolutions = next;
};

/** Compute total active duration (ms) for an igniting weapon evolution (honors Encore Mask `otherEvoDurationScale`). */
const effectiveDurationMsFor = (d: Draft, def: WeaponEvolutionDef): number => {
  let otherScale = 1;
  if (!d.blankEvolutionRules) {
    for (const active of d.weaponEvolutions) {
      if (active.phase !== 'active' || active.weaponId === def.weaponId) continue;
      const otherDef = resolveWeaponEvolution(active.evoId, d.weaponSwaps);
      const s = otherDef?.source.modifiers?.otherEvoDurationScale;
      if (s !== undefined && s > 0) otherScale *= s;
    }
  }
  const baseMs =
    def.durationMs +
    (mods(d).evolutionDurationMs ?? 0) +
    (d.level.rules.extraEvolutionDurationMs ?? 0);
  return Math.max(2000, Math.round(baseMs * otherScale));
};

const currentProgressOf = (t: WeaponEvolutionRuntime): number =>
  t.phase === 'active' ? (t.overchargeProgress ?? 0) : t.progress;

const currentTargetOf = (t: WeaponEvolutionRuntime): number =>
  t.phase === 'active' ? (t.overchargeTarget ?? t.target) : t.target;

const canAdvanceTracker = (d: Draft, t: WeaponEvolutionRuntime, def: WeaponEvolutionDef): boolean => {
  if (d._ascendingEvoId === t.evoId) return false;
  // Anti-Evo suppression: when another active evolution enforces `suppressOtherEvos`,
  // non-owner weapons cannot charge or ascend while it is active.
  if (mods(d).suppressOtherEvos) {
    const isSuppressOwner = d.weaponEvolutions.some(
      e =>
        e.phase === 'active' &&
        e.weaponId === t.weaponId &&
        Boolean(resolveWeaponEvolution(e.evoId, d.weaponSwaps)?.source.modifiers?.suppressOtherEvos)
    );
    if (!isSuppressOwner) return false;
  }
  if (t.phase === 'charging') return true;
  if (t.phase === 'active' && (t.permanent ?? isPermanentEvolution(def))) {
    return !d._ascendedThisAction.has(t.evoId);
  }
  return false;
};

const updateTrackerProgress = (
  d: Draft,
  index: number,
  nextProgress: number,
  def: WeaponEvolutionDef
): boolean => {
  const t = d.weaponEvolutions[index];
  if (!t || !canAdvanceTracker(d, t, def)) return false;

  if (t.phase === 'active') {
    const ocTarget = t.overchargeTarget ?? overchargeTargetFor(d, def, t.ascensionTier ?? 1);
    const clamped = Math.max(0, Math.min(ocTarget, nextProgress));
    if (clamped >= ocTarget) {
      ascendWeaponEvolution(d, index);
      return true;
    }
    const prev = t.overchargeProgress ?? 0;
    const wasAlmost = t.almostReady;
    const nowAlmost = isAlmostReady(clamped, ocTarget);
    if (clamped !== prev || nowAlmost !== wasAlmost || t.overchargeTarget !== ocTarget) {
      ensureMutableWeaponEvolutions(d)[index] = {
        ...t,
        overchargeProgress: clamped,
        overchargeTarget: ocTarget,
        almostReady: nowAlmost,
      };
      if (clamped > prev) {
        const prevChain = d._chain;
        d._chain = [...prevChain, `weapon:${t.weaponId}`];
        emit(d, 'evo_progress', clamped, `${clamped}/${ocTarget}`);
        if (nowAlmost && !wasAlmost) emit(d, 'evo_almost', clamped, def.name);
        d._chain = prevChain;
      }
    }
    return false;
  }

  const clamped = Math.max(0, Math.min(t.target, nextProgress));
  if (clamped >= t.target) {
    igniteWeaponEvolution(d, index);
    return true;
  }
  const prev = t.progress;
  const wasAlmost = t.almostReady;
  const nowAlmost = isAlmostReady(clamped, t.target);
  if (clamped !== prev || nowAlmost !== wasAlmost) {
    ensureMutableWeaponEvolutions(d)[index] = { ...t, progress: clamped, almostReady: nowAlmost };
    if (clamped > prev) {
      const prevChain = d._chain;
      d._chain = [...prevChain, `weapon:${t.weaponId}`];
      emit(d, 'evo_progress', clamped, `${clamped}/${t.target}`);
      if (nowAlmost && !wasAlmost) emit(d, 'evo_almost', clamped, def.name);
      d._chain = prevChain;
    }
  }
  return false;
};

const resetEvoScopedRuleCounters = (d: Draft, evoId: string) => {
  const prefix = `evo:${evoId}#`;
  for (const key of Object.keys(d.ruleState)) {
    if (key.startsWith(prefix)) {
      d.ruleState[key] = { ...d.ruleState[key], evoFirings: 0 };
    }
  }
  delete d.ruleState[`__wipeIntercepted:evo:${evoId}`];
  delete d.ruleState[`__evoHeal:${evoId}`];
  if (resolveWeaponEvolution(evoId, d.weaponSwaps)?.source.modifiers?.matchLockedCursesWithHeart) {
    delete d.ruleState.__bloodCurseShield;
  }
};

/** Immediately ignite the weapon evolution at `index` (zero universal stat-stick burst; runs evolutionStart BEFORE openingEffects). */
export const igniteWeaponEvolution = (
  d: Draft,
  index: number,
  opts?: { extraOpeningEffects?: readonly import('../rules/types').Effect[] }
) => {
  const t = d.weaponEvolutions[index];
  if (!t || t.phase === 'active') return;
  const def = resolveWeaponEvolution(t.evoId, d.weaponSwaps);
  if (!def) return;
  // Don't ignite dead-on-arrival evolutions after the final foe already hit 0 HP
  const finalFoeAlreadyDefeated = !d.level.rules.sandbox && d.foeHp <= 0 && d.wave >= d.level.foes.length - 1;
  if (finalFoeAlreadyDefeated) return;

  const durationMs = effectiveDurationMsFor(d, def);
  const triggersCount = t.triggersCount + 1;
  const permanent = isPermanentEvolution(def);
  const ocTarget = overchargeTargetFor(d, def, 1);
  ensureMutableWeaponEvolutions(d)[index] = {
    ...t,
    phase: 'active',
    progress: t.target,
    almostReady: false,
    activeRemainingMs: durationMs,
    durationMs,
    cooldownRemainingMs: 0,
    triggersCount,
    permanent,
    ascensionTier: 1,
    overchargeProgress: 0,
    overchargeTarget: ocTarget,
    overchargeExtendMs: 0,
    seenCycleValues: undefined,
    altSetsProgress: 0,
    ...(permanent && def.condition.kind === 'synergy_delta'
      ? { synergyBaseline: d.synergy[def.condition.attr] ?? 0 }
      : {}),
  };
  // Prevent the same Set/action that ignited this evolution from also Ascending it on the same action
  if (permanent) d._ascendedThisAction.add(def.id);

  resetEvoScopedRuleCounters(d, def.id);

  if (def.resetCounters && def.resetCounters.length > 0) {
    const nextCounters = { ...(d.evoCounters ?? {}) };
    for (const counter of def.resetCounters) {
      nextCounters[counter] = 0;
    }
    d.evoCounters = nextCounters;
  }
  if (def.source.modifiers?.cancelEchoIgnitions) {
    d.suppressedEchoIgnitionsLeft = def.source.modifiers.cancelEchoIgnitions.count;
  }

  d.evolutionsTriggered += 1;
  d.fightMetrics.evolutionsTriggered += 1;
  recordFmWeaponEvo(d, t.weaponId, true);
  const activeCount = activeWeaponEvolutions(d.weaponEvolutions).length;
  if (activeCount > d.fightMetrics.maxSimultaneousEvos) {
    d.fightMetrics.maxSimultaneousEvos = activeCount;
  }
  if (!d.forgedEvolutions.includes(def.id)) {
    d.forgedEvolutions = [...d.forgedEvolutions, def.id];
  }

  refreshSources(d);
  const evoGain = 1 + Math.max(0, Math.round(mods(d).evoGainBonus ?? 0));
  bumpEvoCounter(d, evoGain);

  const prevChain = d._chain;
  d._chain = [...prevChain, `evo:${def.id}`];
  emit(d, 'evolution_start', durationMs, def.name);

  // Queue evolutionStart & notify any_evolution_started BEFORE running openingEffects so instant 1-shot `endEvolution`
  // finishers preserve strict start -> end chronological event order!
  enqueue(d, 'evolutionStart', undefined, undefined, { weaponId: t.weaponId });
  notifyEvoEvent(d, { on: 'resource', action: 'any_evolution_started', sourceWeaponId: t.weaponId });

  // Run declarative openingEffects
  if (!d.blankEvolutionRules) {
    for (const eff of def.openingEffects ?? []) applyEffect(d, eff, def.name, t.weaponId);
    for (const eff of opts?.extraOpeningEffects ?? []) applyEffect(d, eff, def.name, t.weaponId);
  }
  d._chain = prevChain;
};

/** Run Encore Mask's blast + finale coins attributed to `weapon:encore-mask`, then replay the finished/ascended evolution's opening. */
const triggerEncoreFinale = (
  d: Draft,
  evoId: string,
  encoreDamage: number,
  encoreCoins: number
) => {
  if (encoreDamage <= 0) return;
  const prevChain = d._chain;
  d._chain = ['weapon:encore-mask'];
  try {
    emit(d, 'hit', dealDamage(d, encoreDamage * lastStandMultiplier(d) * foeMultiplier(d)), 'Encore!');
    if (encoreCoins > 0) addCoins(d, encoreCoins);
  } finally {
    d._chain = prevChain;
  }
  notifyEvoEvent(d, { on: 'own', weaponId: 'encore-mask' });
  fireOpening(d, evoId);
};

/**
 * Ascend an already-active permanent weapon evolution (`Tier N -> Tier N+1`),
 * running `onAscend` effects, firing Encore Mask bonuses, and emitting `evolution_ascend`
 * with strict 1-per-action re-entrancy & self-charge protection.
 */
export const ascendWeaponEvolution = (d: Draft, index: number): boolean => {
  const t = d.weaponEvolutions[index];
  if (!t || t.phase !== 'active') return false;
  const def = resolveWeaponEvolution(t.evoId, d.weaponSwaps);
  if (!def || !(t.permanent ?? isPermanentEvolution(def))) return false;
  if (d._ascendedThisAction.has(def.id)) return false;
  const finalFoeAlreadyDefeated = !d.level.rules.sandbox && d.foeHp <= 0 && d.wave >= d.level.foes.length - 1;
  if (finalFoeAlreadyDefeated) return false;

  d._ascendedThisAction.add(def.id);
  const nextTier = (t.ascensionTier ?? 1) + 1;
  const nextOcTarget = overchargeTargetFor(d, def, nextTier);

  ensureMutableWeaponEvolutions(d)[index] = {
    ...t,
    ascensionTier: nextTier,
    triggersCount: t.triggersCount + 1,
    overchargeProgress: 0,
    overchargeTarget: nextOcTarget,
    overchargeExtendMs: 0,
    almostReady: false,
    seenCycleValues: undefined,
    altSetsProgress: 0,
    ...(def.condition.kind === 'synergy_delta'
      ? { synergyBaseline: d.synergy[def.condition.attr] ?? 0 }
      : {}),
  };

  d.evolutionsTriggered += 1;
  d.fightMetrics.evolutionsTriggered += 1;
  recordFmWeaponEvo(d, t.weaponId, false);
  refreshSources(d);
  const evoGain = 1 + Math.max(0, Math.round(mods(d).evoGainBonus ?? 0));
  bumpEvoCounter(d, evoGain);

  const prevChain = d._chain;
  const prevAscending = d._ascendingEvoId;
  d._chain = [...prevChain, `evo:${def.id}`];
  d._ascendingEvoId = def.id;
  try {
    emit(d, 'evolution_ascend', nextTier, `${def.name} ★${nextTier}`);
    enqueue(d, 'evolutionAscend', undefined, undefined, { weaponId: t.weaponId });
    notifyEvoEvent(d, { on: 'resource', action: 'any_evolution_started', sourceWeaponId: t.weaponId });

    if (!d.blankEvolutionRules) {
      for (const eff of def.onAscend ?? []) applyEffect(d, eff, def.name, t.weaponId);
    }

    // Encore Mask triggers on permanent Ascension as well as 1-shot finishes
    const mNow = mods(d);
    const encoreDamage = mNow.encoreDamage ?? 0;
    const encoreCoins = mNow.encoreFinaleCoins ?? 0;
    triggerEncoreFinale(d, def.id, encoreDamage, encoreCoins);
  } finally {
    d._ascendingEvoId = prevAscending;
    d._chain = prevChain;
  }
  return true;
};

/**
 * Immediately end an active 1-shot evolution early (`{ do: 'endEvolution' }`),
 * transition it into recharge cooldown, run Encore hooks, and emit `evo_ended_early` + `evolutionEnd`.
 */
export const endEvolution = (d: Draft, weaponId?: string): boolean => {
  const index = weaponId
    ? d.weaponEvolutions.findIndex(e => e.phase === 'active' && e.weaponId === weaponId)
    : d.weaponEvolutions.findIndex(e => e.phase === 'active');
  if (index < 0) return false;
  const t = d.weaponEvolutions[index];
  const def = resolveWeaponEvolution(t.evoId, d.weaponSwaps);
  const cd = effectiveCooldownMsFor(def, d.evolutionLabTier);

  // Snapshot Encore Mask modifiers BEFORE refreshing the ended evolution out of live sources
  const mBefore = mods(d);
  const encoreDamage = mBefore.encoreDamage ?? 0;
  const encoreCoins = mBefore.encoreFinaleCoins ?? 0;

  d.weaponEvolutions = d.weaponEvolutions.map((e, i) =>
    i === index
      ? {
          ...e,
          phase: 'cooldown' as const,
          activeRemainingMs: 0,
          cooldownRemainingMs: cd,
          progress: 0,
          overchargeExtendMs: 0,
          almostReady: false,
          altSetsProgress: 0,
        }
      : e
  );
  d.fightMetrics.evosEndedEarly += 1;
  refreshSources(d);
  if (!mods(d).evoLocalEchoChancePerStack && d.evoCounters?.feedbackEchoes) {
    d.evoCounters = { ...d.evoCounters, feedbackEchoes: 0 };
  }
  // Never swallow banked Echoes when ending an Echo-banking evolution early
  if (
    (d.bankedEchoes ?? 0) > 0 &&
    !mods(d).suppressEchoBankCount &&
    !mods(d).suppressEchoesWhileFrozen
  ) {
    const releaseCount = d.bankedEchoes ?? 0;
    d.bankedEchoes = 0;
    d.evoCounters = { ...(d.evoCounters ?? {}), bankedEchoes: 0 };
    for (let k = 0; k < releaseCount; k++) {
      d._hooks.autoSet(d, { bypassBank: true, source: `evo:${t.evoId}` });
    }
  }

  triggerEncoreFinale(d, t.evoId, encoreDamage, encoreCoins);
  emit(d, 'evo_ended_early', undefined, def?.name ?? t.evoId);
  emit(d, 'evolution_end', undefined, def?.name ?? t.evoId);
  enqueue(d, 'evolutionEnd', undefined, undefined, { weaponId: t.weaponId });
  return true;
};

/**
 * Anti-Evo suppression: suppress another (or own) evolution to fuel a cross-system payoff.
 * Ends an active 1-shot evolution early into cooldown; for permanent evolutions (which must
 * never enter cooldown once active), wipes their Ascension/charge progress and drains 1 EVO Counter.
 */
export const suppressEvolution = (
  d: Draft,
  target: 'other' | 'self' = 'other',
  ownerWeaponId?: string
): boolean => {
  const candidates = d.weaponEvolutions.filter(e =>
    target === 'self'
      ? !ownerWeaponId || e.weaponId === ownerWeaponId
      : !ownerWeaponId || e.weaponId !== ownerWeaponId
  );
  const activeOneShot = candidates.find(e => e.phase === 'active' && !e.permanent);
  if (activeOneShot) {
    return endEvolution(d, activeOneShot.weaponId);
  }
  const suppressible = candidates.find(
    e =>
      (e.phase === 'active' && ((e.overchargeProgress ?? 0) > 0 || d.evoCounter > 0)) ||
      (e.phase === 'charging' && e.progress > 0)
  );
  if (!suppressible) return false;
  const idx = d.weaponEvolutions.findIndex(e => e.evoId === suppressible.evoId);
  if (idx < 0) return false;
  const def = resolveWeaponEvolution(suppressible.evoId, d.weaponSwaps);
  const resetBaseline =
    def?.condition.kind === 'synergy_delta'
      ? d.synergy[def.condition.attr] ?? 0
      : suppressible.synergyBaseline;
  if (suppressible.phase === 'active') {
    ensureMutableWeaponEvolutions(d)[idx] = {
      ...suppressible,
      overchargeProgress: 0,
      almostReady: false,
      synergyBaseline: resetBaseline,
      seenCycleValues: [],
      altSetsProgress: 0,
    };
    if (d.evoCounter > 0) {
      consumeEvoCounter(d, 1, 1);
    }
  } else {
    ensureMutableWeaponEvolutions(d)[idx] = {
      ...suppressible,
      progress: 0,
      almostReady: false,
      synergyBaseline: resetBaseline,
      seenCycleValues: [],
      altSetsProgress: 0,
    };
  }
  emit(d, 'evo_ended_early', undefined, def?.name ?? suppressible.evoId);
  return true;
};

/** Hard upper ceiling (ms) on active remaining time reachable via `extendEvolutions`. */
export const MAX_EXTENDED_EVO_REMAINING_MS = 35_000;

/** Extend active weapon evolution timers (or advance Overcharge on permanent evos). */
export const extendEvolutions = (
  d: Draft,
  ms: number,
  target: 'all' | 'self' | 'other' = 'all',
  sourceWeaponId?: string,
  opts?: { advancePermanent?: boolean }
): boolean => {
  if (!Number.isFinite(ms) || ms <= 0) return false;
  const advancePermanent = opts?.advancePermanent ?? true;
  let extended = false;
  const permAdvanceIndices: { idx: number; def: WeaponEvolutionDef; ticks: number }[] = [];
  d.weaponEvolutions = d.weaponEvolutions.map((e, idx) => {
    if (e.phase !== 'active') return e;
    if (target === 'self' && sourceWeaponId && e.weaponId !== sourceWeaponId) return e;
    if (target === 'other' && sourceWeaponId && e.weaponId === sourceWeaponId) return e;
    const def = resolveWeaponEvolution(e.evoId, d.weaponSwaps);
    const initialDurationMs = def ? effectiveDurationMsFor(d, def) : e.durationMs;
    const cap = Math.min(MAX_EXTENDED_EVO_REMAINING_MS, initialDurationMs * 2);
    const nextRemaining = Math.max(e.activeRemainingMs, Math.min(cap, e.activeRemainingMs + ms));
    const isPerm = Boolean(e.permanent ?? (def ? isPermanentEvolution(def) : false));
    if (isPerm && def) {
      let nextE = e;
      let changed = false;
      if (advancePermanent && canAdvanceTracker(d, e, def)) {
        const bank = (e.overchargeExtendMs ?? 0) + ms;
        const ticks = Math.floor(bank / 3000);
        const remainder = Math.round(bank) % 3000;
        if (ticks > 0) {
          permAdvanceIndices.push({ idx, def, ticks });
        }
        if (remainder !== (e.overchargeExtendMs ?? 0) || ticks > 0) {
          nextE = { ...nextE, overchargeExtendMs: remainder };
          changed = true;
          extended = true;
        }
      }
      if (nextRemaining > e.activeRemainingMs) {
        nextE = {
          ...nextE,
          activeRemainingMs: nextRemaining,
          durationMs: Math.max(e.durationMs, nextRemaining),
        };
        changed = true;
        extended = true;
      }
      return changed ? nextE : e;
    }
    if (nextRemaining <= e.activeRemainingMs) return e;
    extended = true;
    return { ...e, activeRemainingMs: nextRemaining, durationMs: Math.max(e.durationMs, nextRemaining) };
  });
  for (const item of permAdvanceIndices) {
    const cur = d.weaponEvolutions[item.idx];
    if (cur && canAdvanceTracker(d, cur, item.def)) {
      updateTrackerProgress(d, item.idx, (cur.overchargeProgress ?? 0) + item.ticks, item.def);
    }
  }
  return extended;
};

/** Advance charging evolutions AND Overcharge/Ascension on active permanent evolutions (or active-only for base weapons). */
export const ascendEvolutions = (
  d: Draft,
  target: 'all' | 'self' | 'other',
  amount: number,
  sourceWeaponId?: string,
  activeOnly = false
): boolean => {
  if (amount <= 0 || !d.features.has('evolutions')) return false;
  let advancedAny = false;
  for (let i = 0; i < d.weaponEvolutions.length; i++) {
    const t = d.weaponEvolutions[i];
    if (activeOnly && t.phase !== 'active') continue;
    if (target === 'self' && sourceWeaponId && t.weaponId !== sourceWeaponId) continue;
    if (target === 'other' && sourceWeaponId && t.weaponId === sourceWeaponId) continue;
    const def = resolveWeaponEvolution(t.evoId, d.weaponSwaps);
    if (!def || !canAdvanceTracker(d, t, def)) continue;
    advancedAny = true;
    if (def.condition.kind === 'synergy_delta') {
      const base = (t.synergyBaseline ?? d.synergy[def.condition.attr] ?? 0) - amount;
      ensureMutableWeaponEvolutions(d)[i] = { ...t, synergyBaseline: base };
    }
    const prevChain = d._chain;
    d._chain = [...prevChain, `weapon:${t.weaponId}`];
    emit(d, 'evo_charge', amount, def.name);
    d._chain = prevChain;
    updateTrackerProgress(d, i, currentProgressOf(t) + amount, def);
  }
  return advancedAny;
};

/** Dev/sandbox-only helper (`DEV_ADVANCE_EVO`): advances charging weapon evolutions directly. */
export const chargeWeaponEvolutions = (
  d: Draft,
  target: 'all' | 'self' | 'other',
  amount: number,
  sourceWeaponId?: string
): boolean => {
  if (amount <= 0 || !d.features.has('evolutions')) return false;
  let chargedAny = false;
  for (let i = 0; i < d.weaponEvolutions.length; i++) {
    const t = d.weaponEvolutions[i];
    if (t.phase !== 'charging') continue;
    if (target === 'self' && sourceWeaponId && t.weaponId !== sourceWeaponId) continue;
    if (target === 'other' && sourceWeaponId && t.weaponId === sourceWeaponId) continue;
    const def = resolveWeaponEvolution(t.evoId, d.weaponSwaps);
    if (!def) continue;
    chargedAny = true;
    if (def.condition.kind === 'synergy_delta') {
      const base = (t.synergyBaseline ?? d.synergy[def.condition.attr] ?? 0) - amount;
      ensureMutableWeaponEvolutions(d)[i] = { ...t, synergyBaseline: base };
    }
    const prevChain = d._chain;
    d._chain = [...prevChain, `weapon:${t.weaponId}`];
    emit(d, 'evo_charge', amount, def.name);
    d._chain = prevChain;
    updateTrackerProgress(d, i, t.progress + amount, def);
  }
  return chargedAny;
};

/** Complete telemetry captured for a single Set to evaluate all Set-based Evolution Conditions. */
export interface SetEvalTelemetry {
  matched: readonly Card[];
  slots: readonly number[];
  prevSetSlots: readonly number[];
  diffCount: number;
  differingAttrs: readonly AttributeName[];
  sameColor: boolean;
  color: Color | null;
  sameShape: boolean;
  shape: Shape | null;
  allDiffShape?: boolean;
  numberMode: 'same' | 'diff' | 'none';
  numberValue: 1 | 2 | 3 | null;
  rainbow: boolean;
  sinceLastMs: number;
  /** Real wall-clock ms since last Set (advances even while Deep Freeze / `frozenMs > 0`) */
  sinceLastRealMs: number;
  combo: number;
  cleanStreak: number;
  hinted: boolean;
  parryKind: 'parry' | 'perfect' | 'stalled' | null;
  tricksPaid: ReadonlySet<TrickKind>;
  /** Board & resource snapshots captured BEFORE the Set leaves the board */
  boardLength: number;
  linkedSlotSet: ReadonlySet<number>;
  slotBonuses?: readonly number[];
  hearts: number | null;
  maxHearts: number | null;
  shields: number;
  /** Bounty Poster snapshot captured before gear rotation on this match */
  bounty?: BountyState | null;
}

export const cardHasEvoTag = (
  c: Card,
  slot: number,
  tag: Extract<EvolutionCondition, { kind: 'special_cards_matched' }>['cardTag'],
  _linkedSlotSet: ReadonlySet<number>,
  slotBonuses?: readonly number[],
  bounty?: BountyState | null
): boolean => {
  switch (tag) {
    case 'holo': return !!c.holo;
    case 'wild': return !!c.isWild;
    case 'boosted':
      return (c.bonusPoints ?? 0) > 0 || (c.bonusMoney ?? 0) > 0 || (slot >= 0 && (slotBonuses?.[slot] ?? 0) > 0);
    case 'chained': return !!c.shackle;
    case 'marked': return isCardMarked(c, bounty);
  }
};

const boardStateHolds = (
  cond: Extract<EvolutionCondition, { kind: 'board_state' }>,
  tel: SetEvalTelemetry
): boolean => {
  switch (cond.check) {
    case 'board_at_least': return tel.boardLength >= cond.threshold;
    case 'board_at_most': return tel.boardLength <= cond.threshold;
    case 'hearts_full': return tel.hearts !== null && tel.maxHearts !== null && tel.hearts >= tel.maxHearts;
    case 'hearts_low': return tel.hearts !== null && tel.maxHearts !== null && tel.hearts <= Math.ceil(tel.maxHearts / 2);
    case 'has_shield': return tel.shields > 0;
  }
};

const isSetAdvanceableCondition = (cond: EvolutionCondition): boolean => {
  switch (cond.kind) {
    case 'color_set':
    case 'shape_set':
    case 'number_set':
    case 'exact_diff_traits':
    case 'rainbow_set':
    case 'trait_cycle':
    case 'board_geometry':
    case 'special_cards_matched':
      return true;
    case 'parry_feat':
      return cond.mode === 'parry_or_rainbow';
    case 'resource_action':
      return cond.action === 'non_marked_set';
    default:
      return false;
  }
};

export interface PreppedSetEvo {
  tracker: WeaponEvolutionRuntime;
  cond: EvolutionCondition;
  weight: number;
}

/** Pre-resolve charging / permanent-active evolutions whose condition can be advanced by a Set. */
export const prepSetAdvancingEvos = (
  weaponEvolutions: readonly WeaponEvolutionRuntime[],
  weaponSwaps?: readonly AppliedWeaponSwap[]
): PreppedSetEvo[] | null => {
  if (weaponEvolutions.length === 0) return null;
  let out: PreppedSetEvo[] | null = null;
  for (let i = 0; i < weaponEvolutions.length; i++) {
    const t = weaponEvolutions[i];
    let weight = 0;
    if (t.phase === 'charging') {
      weight = t.almostReady ? 2 : 1;
    } else if (t.phase === 'active' && t.permanent) {
      weight = t.almostReady ? 1.5 : 0.75;
    } else {
      continue;
    }
    const def = resolveWeaponEvolution(t.evoId, weaponSwaps);
    if (!def || !isSetAdvanceableCondition(def.condition)) continue;
    if (!out) out = [];
    out.push({ tracker: t, cond: def.condition, weight });
  }
  return out;
};

const evalSetEvoCondition = (
  s: Pick<RunState, 'attributes' | 'board' | 'gear' | 'slotBonus' | 'weapons' | 'weaponEvolutions'>,
  set: readonly Card[],
  slots: readonly number[],
  linkedSlots: ReadonlySet<number>,
  tracker: WeaponEvolutionRuntime,
  cond: EvolutionCondition
): boolean => {
  switch (cond.kind) {
    case 'color_set': {
      if (cond.exclude && cond.color !== 'any_same') {
        for (let i = 0; i < set.length; i++) {
          const c = set[i];
          if (!c.isWild && c.color === cond.color) return false;
        }
        return true;
      }
      let first: Color | null = null;
      for (let i = 0; i < set.length; i++) {
        const c = set[i];
        if (c.isWild) continue;
        if (first === null) first = c.color;
        else if (c.color !== first) return false;
      }
      return cond.color === 'any_same' || first === cond.color;
    }
    case 'shape_set': {
      if (cond.exclude && cond.shape !== 'any_same' && cond.shape !== 'all_diff') {
        for (let i = 0; i < set.length; i++) {
          const c = set[i];
          if (!c.isWild && c.shape === cond.shape) return false;
        }
        return true;
      }
      if (cond.shape === 'all_diff') {
        let s0: Shape | null = null;
        let s1: Shape | null = null;
        for (let i = 0; i < set.length; i++) {
          const c = set[i];
          if (c.isWild) continue;
          if (s0 === null) s0 = c.shape;
          else if (s1 === null) {
            if (c.shape === s0) return false;
            s1 = c.shape;
          } else if (c.shape === s0 || c.shape === s1) return false;
        }
        return true;
      }
      let first: Shape | null = null;
      for (let i = 0; i < set.length; i++) {
        const c = set[i];
        if (c.isWild) continue;
        if (first === null) first = c.shape;
        else if (c.shape !== first) return false;
      }
      return cond.shape === 'any_same' || first === cond.shape;
    }
    case 'number_set': {
      if (!s.attributes.includes('number')) return false;
      if (cond.mode === 'same') {
        let first: 1 | 2 | 3 | null = null;
        for (let i = 0; i < set.length; i++) {
          const c = set[i];
          if (c.isWild) continue;
          if (first === null) first = c.number;
          else if (c.number !== first) return false;
        }
        return cond.value === undefined || first === cond.value;
      }
      let n0 = 0;
      let n1 = 0;
      for (let i = 0; i < set.length; i++) {
        const c = set[i];
        if (c.isWild) continue;
        if (n0 === 0) n0 = c.number;
        else if (n1 === 0) {
          if (c.number === n0) return false;
          n1 = c.number;
        } else if (c.number === n0 || c.number === n1) return false;
      }
      return true;
    }
    case 'exact_diff_traits': {
      if (
        (cond.onlyDiffAttr && !s.attributes.includes(cond.onlyDiffAttr)) ||
        (cond.onlySameAttr && !s.attributes.includes(cond.onlySameAttr)) ||
        cond.diffCount > s.attributes.length
      ) {
        return false;
      }
      const diffCount = countDifferentAttributes(set as Card[], s.attributes);
      if (diffCount !== cond.diffCount) return false;
      if (cond.onlyDiffAttr) {
        const diffs = differingAttributes(set as Card[], s.attributes);
        return diffs.length === 1 && diffs[0] === cond.onlyDiffAttr;
      }
      if (cond.onlySameAttr) {
        const diffs = differingAttributes(set as Card[], s.attributes);
        const sames = s.attributes.filter(a => !diffs.includes(a));
        return sames.length === 1 && sames[0] === cond.onlySameAttr;
      }
      return true;
    }
    case 'rainbow_set':
      return isRainbow(set as Card[], s.attributes);
    case 'trait_cycle': {
      if (!s.attributes.includes(cond.attr)) return false;
      const seen = tracker.seenCycleValues;
      let v: string | number | null = null;
      for (let i = 0; i < set.length; i++) {
        const c = set[i];
        if (c.isWild) continue;
        const val = cond.attr === 'color' ? c.color : cond.attr === 'shape' ? c.shape : c.number;
        if (v === null) v = val;
        else if (val !== v) return false;
      }
      return v !== null && (!seen || !seen.includes(v));
    }
    case 'board_geometry': {
      if (slots.length !== 3) return false;
      const s0 = slots[0];
      const s1 = slots[1];
      const s2 = slots[2];
      const r0 = Math.floor(s0 / GRID_COLS);
      if (r0 === Math.floor(s1 / GRID_COLS) && r0 === Math.floor(s2 / GRID_COLS)) return true;
      const c0 = s0 % GRID_COLS;
      return c0 === s1 % GRID_COLS && c0 === s2 % GRID_COLS;
    }
    case 'special_cards_matched': {
      let count = 0;
      for (let idx = 0; idx < set.length; idx++) {
        if (cardHasEvoTag(set[idx], slots[idx] ?? -1, cond.cardTag, linkedSlots, s.slotBonus, s.gear.bounty)) {
          count++;
        }
      }
      if (cond.exclude) return count === 0;
      return cond.inSingleSet ? count >= cond.target : count > 0;
    }
    case 'parry_feat':
      return cond.mode === 'parry_or_rainbow' && isRainbow(set as Card[], s.attributes);
    case 'resource_action':
      if (cond.action === 'non_marked_set') {
        for (let i = 0; i < set.length; i++) {
          if (isCardMarked(set[i], s.gear.bounty)) return false;
        }
        return true;
      }
      return false;
    default:
      return false;
  }
};

/** Score how many pre-resolved charging / permanent-active evolutions a Set advances (zero lookup overhead). */
export const scorePreppedSetEvos = (
  s: Pick<RunState, 'attributes' | 'board' | 'gear' | 'slotBonus' | 'weapons' | 'weaponEvolutions'>,
  set: readonly Card[],
  slots: readonly number[],
  linkedSlots: ReadonlySet<number>,
  prepped: readonly PreppedSetEvo[]
): number => {
  let hits = 0;
  for (let i = 0; i < prepped.length; i++) {
    const item = prepped[i];
    if (evalSetEvoCondition(s, set, slots, linkedSlots, item.tracker, item.cond)) {
      hits += item.weight;
    }
  }
  return hits;
};

/**
 * Pure predictor: would matching `set` at `slots` advance `tracker`'s charging evolution condition?
 * Shared by Echo Stone Buddy Gem (`echoPriority: 'evo_charge'`) and the headless balance bot (`bot.ts`).
 */
export const setAdvancesChargingEvo = (
  s: Pick<RunState, 'attributes' | 'board' | 'gear' | 'slotBonus' | 'weapons' | 'weaponEvolutions'> &
    Partial<Pick<RunState, 'weaponSwaps'>>,
  set: readonly Card[],
  slots: readonly number[],
  linkedSlots: ReadonlySet<number>,
  tracker: WeaponEvolutionRuntime
): boolean => {
  const def = resolveWeaponEvolution(tracker.evoId, s.weaponSwaps);
  if (!def) return false;
  if (tracker.phase !== 'charging' && !(tracker.phase === 'active' && (tracker.permanent ?? isPermanentEvolution(def)))) {
    return false;
  }
  return evalSetEvoCondition(s, set, slots, linkedSlots, tracker, def.condition);
};

/** Evaluate every charging (or Overcharging permanent) per-weapon evolution after a Set (manual or Echo) finishes resolving. */
export const evaluateWeaponEvolutionsOnSet = (d: Draft, tel: SetEvalTelemetry) => {
  if (!d.features.has('evolutions') || d.weaponEvolutions.length === 0) return;
  const step = 1 + Math.max(0, Math.round(mods(d).evoChargeSpeedBonus ?? 0));
  const allDiffShape =
    tel.allDiffShape ??
    (() => {
      const concrete = tel.matched.filter(c => !c.isWild);
      return concrete.length <= 1 || new Set(concrete.map(c => c.shape)).size === concrete.length;
    })();

  for (let i = 0; i < d.weaponEvolutions.length; i++) {
    const t = d.weaponEvolutions[i];
    const def = resolveWeaponEvolution(t.evoId, d.weaponSwaps);
    if (!def || !canAdvanceTracker(d, t, def)) continue;
    const cond = def.condition;
    const curProg = currentProgressOf(t);
    const curTarget = currentTargetOf(t);

    switch (cond.kind) {
      case 'color_set': {
        const hit = cond.exclude && cond.color !== 'any_same'
          ? tel.matched.every(c => c.isWild || c.color !== cond.color)
          : tel.sameColor && (cond.color === 'any_same' || tel.color === cond.color);
        if (hit) updateTrackerProgress(d, i, curProg + step, def);
        else if (cond.consecutive && curProg > 0) updateTrackerProgress(d, i, 0, def);
        break;
      }
      case 'shape_set': {
        const hit =
          cond.exclude && cond.shape !== 'any_same' && cond.shape !== 'all_diff'
            ? tel.matched.every(c => c.isWild || c.shape !== cond.shape)
            : cond.shape === 'all_diff'
              ? allDiffShape
              : tel.sameShape && (cond.shape === 'any_same' || tel.shape === cond.shape);
        if (hit) updateTrackerProgress(d, i, curProg + step, def);
        else if (cond.consecutive && curProg > 0) updateTrackerProgress(d, i, 0, def);
        break;
      }
      case 'number_set': {
        if (!d.attributes.includes('number')) break;
        const hit =
          cond.mode === 'same'
            ? tel.numberMode === 'same' && (cond.value === undefined || tel.numberValue === cond.value)
            : tel.numberMode === 'diff';
        if (hit) updateTrackerProgress(d, i, curProg + step, def);
        else if (cond.consecutive && curProg > 0) updateTrackerProgress(d, i, 0, def);
        break;
      }
      case 'exact_diff_traits': {
        if (
          (cond.onlyDiffAttr && !d.attributes.includes(cond.onlyDiffAttr)) ||
          (cond.onlySameAttr && !d.attributes.includes(cond.onlySameAttr)) ||
          cond.diffCount > d.attributes.length
        ) {
          break;
        }
        let hit = tel.diffCount === cond.diffCount;
        if (hit && cond.onlyDiffAttr) {
          hit = tel.differingAttrs.length === 1 && tel.differingAttrs[0] === cond.onlyDiffAttr;
        }
        if (hit && cond.onlySameAttr) {
          const sameAttrs = d.attributes.filter(a => !tel.differingAttrs.includes(a));
          hit = sameAttrs.length === 1 && sameAttrs[0] === cond.onlySameAttr;
        }
        if (hit) updateTrackerProgress(d, i, curProg + step, def);
        else if (cond.consecutive && curProg > 0) updateTrackerProgress(d, i, 0, def);
        break;
      }
      case 'rainbow_set': {
        const hit = tel.rainbow;
        if (hit) updateTrackerProgress(d, i, curProg + step, def);
        else if (cond.consecutive && curProg > 0) updateTrackerProgress(d, i, 0, def);
        break;
      }
      case 'board_geometry': {
        const hit =
          tel.slots.length === 3 &&
          (new Set(tel.slots.map(s => Math.floor(s / GRID_COLS))).size === 1 ||
            new Set(tel.slots.map(s => s % GRID_COLS)).size === 1);
        if (hit) updateTrackerProgress(d, i, curProg + step, def);
        else if (cond.consecutive && curProg > 0) updateTrackerProgress(d, i, 0, def);
        break;
      }
      case 'trait_cycle': {
        if (!d.attributes.includes(cond.attr)) break;
        let val: string | number | null = null;
        if (cond.attr === 'color' && tel.sameColor) val = tel.color;
        else if (cond.attr === 'shape' && tel.sameShape) val = tel.shape;
        else if (cond.attr === 'number' && tel.numberMode === 'same') val = tel.numberValue;
        if (val !== null) {
          const seen = [...(t.seenCycleValues ?? [])];
          if (!seen.includes(val)) {
            seen.push(val);
            const nextProg = Math.max(curProg + step, seen.length);
            // If all 3 distinct trait values were seen before reaching `curTarget`, wrap `seen` so progress never stalls
            const wrappedSeen = seen.length >= 3 && nextProg < curTarget ? [] : seen;
            ensureMutableWeaponEvolutions(d)[i] = { ...t, seenCycleValues: wrappedSeen };
            updateTrackerProgress(d, i, nextProg, def);
          }
        }
        break;
      }
      case 'quick_sets': {
        const hit = tel.sinceLastMs <= cond.withinMs;
        if (hit) updateTrackerProgress(d, i, curProg + step, def);
        else if (cond.consecutive && curProg > 0) updateTrackerProgress(d, i, 0, def);
        break;
      }
      case 'clean_streak': {
        updateTrackerProgress(d, i, curProg + step, def);
        break;
      }
      case 'patient_sets': {
        const windowMs = Math.min(cond.minGapMs, patientWindowMs(d));
        const hit = tel.sinceLastRealMs >= windowMs;
        if (hit) updateTrackerProgress(d, i, curProg + step, def);
        else if (cond.consecutive && curProg > 0) updateTrackerProgress(d, i, 0, def);
        break;
      }
      case 'combo_reach': {
        if (tel.combo >= cond.minCombo) updateTrackerProgress(d, i, curProg + step, def);
        break;
      }
      case 'snowball_reach': {
        if (t.phase === 'active') {
          if (d.gear.snowball >= cond.target) updateTrackerProgress(d, i, curProg + step, def);
        } else {
          updateTrackerProgress(d, i, d.gear.snowball, def);
        }
        break;
      }
      case 'sets_or_proc': {
        const altTarget =
          t.phase === 'active'
            ? curTarget + Math.max(0, cond.altSetsTarget - cond.target)
            : cond.altSetsTarget;
        const nextAlt = (t.altSetsProgress ?? 0) + step;
        if (nextAlt >= altTarget) {
          if (t.phase === 'active') ascendWeaponEvolution(d, i);
          else igniteWeaponEvolution(d, i);
        } else {
          const almost = isAlmostReady(curProg, curTarget) || isAlmostReady(nextAlt, altTarget);
          ensureMutableWeaponEvolutions(d)[i] = { ...t, altSetsProgress: nextAlt, almostReady: almost };
        }
        break;
      }
      case 'special_cards_matched': {
        let count = 0;
        for (let k = 0; k < tel.matched.length; k++) {
          if (cardHasEvoTag(tel.matched[k], tel.slots[k] ?? -1, cond.cardTag, tel.linkedSlotSet, tel.slotBonuses, tel.bounty)) {
            count += 1;
          }
        }
        if (cond.exclude) {
          if (count === 0) updateTrackerProgress(d, i, curProg + step, def);
          else if (cond.consecutive && curProg > 0) updateTrackerProgress(d, i, 0, def);
        } else if (cond.inSingleSet) {
          if (count >= curTarget) updateTrackerProgress(d, i, curTarget, def);
          else if (cond.consecutive && curProg > 0) updateTrackerProgress(d, i, 0, def);
        } else if (cond.perSet) {
          if (count > 0) updateTrackerProgress(d, i, curProg + step, def);
          else if (cond.consecutive && curProg > 0) updateTrackerProgress(d, i, 0, def);
        } else {
          if (count > 0) updateTrackerProgress(d, i, curProg + count * step, def);
          else if (cond.consecutive && curProg > 0) updateTrackerProgress(d, i, 0, def);
        }
        break;
      }
      case 'trick_payout': {
        // Increments happen on the `trick` event hook; here we only enforce `consecutive` resets on Sets with no matching payout.
        if (cond.consecutive && curProg > 0) {
          const hit = cond.trick === 'any' ? tel.tricksPaid.size > 0 : tel.tricksPaid.has(cond.trick);
          if (!hit) updateTrackerProgress(d, i, 0, def);
        }
        break;
      }
      case 'board_state': {
        if (boardStateHolds(cond, tel)) updateTrackerProgress(d, i, curProg + step, def);
        break;
      }
      case 'parry_feat': {
        const isParry = tel.parryKind === 'parry' || tel.parryKind === 'perfect';
        const isFullHearts = tel.hearts !== null && tel.maxHearts !== null && tel.hearts >= tel.maxHearts;
        const hit =
          (cond.mode === 'any' && isParry) ||
          (cond.mode === 'full_hearts' && isParry && isFullHearts) ||
          (cond.mode === 'parry_or_rainbow' && (isParry || tel.rainbow));
        if (hit) updateTrackerProgress(d, i, curProg + step, def);
        break;
      }
      case 'resource_action': {
        if (cond.action === 'hinted_set' && tel.hinted) {
          updateTrackerProgress(d, i, curProg + step, def);
        } else if (cond.action === 'unhinted_set' && !tel.hinted) {
          updateTrackerProgress(d, i, curProg + step, def);
        } else if (
          cond.action === 'non_marked_set' &&
          !tel.matched.some(c => isCardMarked(c, tel.bounty))
        ) {
          updateTrackerProgress(d, i, curProg + step, def);
        }
        break;
      }
      case 'synergy_delta': {
        const base = t.synergyBaseline ?? 0;
        const delta = Math.max(0, (d.synergy[cond.attr] ?? 0) - base);
        if (delta > curProg) updateTrackerProgress(d, i, delta, def);
        break;
      }
      case 'understudy_mirror': {
        const left = leftNeighborWeapon(d.weapons, t.weaponId);
        if (!left) break;
        const baseBoardSize =
          d.level.rules.boardSize ?? getBoardSizeForAttributes(d.level.rules.attributes.length);
        const setContributed =
          (left.id === 'field-stone' && d.board.length > baseBoardSize) ||
          (left.id === 'chrono-shard' && (d.timeLeft !== null || tel.sinceLastMs <= 5000)) ||
          (left.id === 'rainbow-charm' && tel.rainbow) ||
          (left.id === 'snowball' && d.gear.snowball > 0) ||
          (left.id === 'glass-sword' && !d.gear.glassBroken) ||
          (left.id === 'devils-bargain' &&
            d.hearts !== null &&
            d.maxHearts !== null &&
            d.hearts < d.maxHearts);
        if (setContributed) updateTrackerProgress(d, i, curProg + step, def);
        break;
      }
      default:
        break;
    }
  }
};

/** Evaluate event-driven evolution conditions (procs, tricks, synergy deltas, hazards, resources, mistake resets). */
export const evaluateWeaponEvolutionsOnEvent = (d: Draft, ev: EvoHookEvent) => {
  if (!d.features.has('evolutions') || d.weaponEvolutions.length === 0) return;
  if (d.status !== 'playing' && d.status !== 'intermission') return;
  const step = 1 + Math.max(0, Math.round(mods(d).evoChargeSpeedBonus ?? 0));

  for (let i = 0; i < d.weaponEvolutions.length; i++) {
    const t = d.weaponEvolutions[i];
    const def = resolveWeaponEvolution(t.evoId, d.weaponSwaps);
    if (!def || !canAdvanceTracker(d, t, def)) continue;
    const cond = def.condition;
    const curProg = currentProgressOf(t);

    if (ev.on === 'mistake') {
      if (
        cond.kind === 'clean_streak' ||
        ('consecutive' in cond && cond.consecutive)
      ) {
        if (curProg > 0) updateTrackerProgress(d, i, 0, def);
      }
      if (cond.kind === 'snowball_reach' && t.phase === 'charging' && d.gear.snowball < curProg) {
        updateTrackerProgress(d, i, d.gear.snowball, def);
      }
      continue;
    }

    if (ev.on === 'weapon') {
      if (cond.kind === 'weapon_proc' && cond.procKind === ev.kind) {
        updateTrackerProgress(d, i, curProg + step, def);
        continue;
      }
      if (cond.kind === 'sets_or_proc' && cond.procKind === ev.kind) {
        updateTrackerProgress(d, i, curProg + step, def);
        continue;
      }
      if (cond.kind === 'understudy_mirror') {
        const left = leftNeighborWeapon(d.weapons, t.weaponId);
        if (left && weaponMatchesProcKind(left, ev.kind)) {
          updateTrackerProgress(d, i, curProg + step, def);
        }
        continue;
      }
    }

    if (ev.on === 'own') {
      if (cond.kind === 'weapon_proc' && cond.procKind === 'own') {
        if (ev.weaponId === t.weaponId) {
          updateTrackerProgress(d, i, curProg + step, def);
        }
        continue;
      }
      if (cond.kind === 'understudy_mirror') {
        const left = leftNeighborWeapon(d.weapons, t.weaponId);
        if (left && ev.weaponId === left.id) {
          updateTrackerProgress(d, i, curProg + step, def);
        }
        continue;
      }
    }

    if (ev.on === 'trick') {
      // Echo Parity: match evaluateWeaponEvolutionsOnSet — only the 1st Echo per manual turn charges trick evolutions
      if (d._echoDepth > 0 && d._echoesThisAction > 1) continue;
      if (cond.kind === 'trick_payout') {
        if (cond.trick === 'any' || cond.trick === ev.kind) {
          updateTrackerProgress(d, i, curProg + step, def);
        }
        continue;
      }
      if (cond.kind === 'understudy_mirror') {
        const left = leftNeighborWeapon(d.weapons, t.weaponId);
        if (left && TRICK_BY_WEAPON_ID[left.id] === ev.kind) {
          updateTrackerProgress(d, i, curProg + step, def);
        }
        continue;
      }
    }

    if (ev.on === 'synergy' && cond.kind === 'synergy_delta' && cond.attr === ev.attr) {
      const base = t.synergyBaseline ?? 0;
      const delta = Math.max(0, (d.synergy[cond.attr] ?? 0) - base);
      if (delta > curProg) updateTrackerProgress(d, i, delta, def);
      continue;
    }

    if (ev.on === 'hazard' && cond.kind === 'hazard_feat') {
      if (cond.hazardKind === ev.hazardKind) {
        updateTrackerProgress(d, i, curProg + step, def);
      }
      continue;
    }

    if (ev.on === 'resource') {
      if (cond.kind === 'resource_action' && cond.action === ev.action) {
        if (ev.action === 'any_evolution_started' && ev.sourceWeaponId === t.weaponId) continue;
        updateTrackerProgress(d, i, curProg + step, def);
        continue;
      }
      if (cond.kind === 'understudy_mirror') {
        const left = leftNeighborWeapon(d.weapons, t.weaponId);
        if (!left) continue;
        const linkMatch =
          (ev.action === 'link_created' && (left.id === 'connector' || left.id === 'neural-network')) ||
          (ev.action === 'link_destroyed' &&
            (left.id === 'connector' || left.id === 'web-weaver' || left.id === 'echo-chamber'));
        const resourceMatch =
          linkMatch ||
          (ev.action === 'hurt' && left.id === 'devils-bargain') ||
          (ev.action === 'any_evolution_started' &&
            left.id === 'encore-mask' &&
            ev.sourceWeaponId !== t.weaponId);
        if (resourceMatch) {
          updateTrackerProgress(d, i, curProg + step, def);
        }
        continue;
      }
    }
  }
};

/** Advance timed/1-shot evolution timers and post-expiry recharge cooldowns (permanent evolutions never expire). */
export const tickEvolutions = (d: Draft, ms: number) => {
  const evos = d.weaponEvolutions;
  if (evos.length === 0 || ms <= 0) return;

  // Fast pre-scan: skip array allocation when every evolution is charging or permanent-active
  let needsTick = false;
  for (let i = 0; i < evos.length; i++) {
    const e = evos[i];
    if (e.phase === 'cooldown') {
      needsTick = true;
      break;
    }
    if (e.phase === 'active') {
      const def = resolveWeaponEvolution(e.evoId, d.weaponSwaps);
      const isPerm = Boolean(e.permanent ?? (def ? isPermanentEvolution(def) : false));
      if (!isPerm) {
        needsTick = true;
        break;
      }
    }
  }
  if (!needsTick) return;

  const expired: { index: number; weaponId: string; evoId: string; def: WeaponEvolutionDef | undefined }[] = [];
  let sourcesDirty = false;

  const next = evos.map((e, index) => {
    if (e.phase === 'active') {
      const def = resolveWeaponEvolution(e.evoId, d.weaponSwaps);
      const isPerm = Boolean(e.permanent ?? (def ? isPermanentEvolution(def) : false));
      if (isPerm) return e;
      const rem = e.activeRemainingMs - ms;
      if (rem > 0) return { ...e, activeRemainingMs: rem };
      const cd = effectiveCooldownMsFor(def, d.evolutionLabTier);
      expired.push({ index, weaponId: e.weaponId, evoId: e.evoId, def });
      sourcesDirty = true;
      return {
        ...e,
        phase: 'cooldown' as const,
        activeRemainingMs: 0,
        cooldownRemainingMs: cd,
        progress: 0,
        almostReady: false,
        altSetsProgress: 0,
      };
    }
    if (e.phase === 'cooldown') {
      const rem = e.cooldownRemainingMs - ms;
      if (rem > 0) return { ...e, cooldownRemainingMs: rem };
      const def = resolveWeaponEvolution(e.evoId, d.weaponSwaps);
      const nextTarget = def ? retriggerOneShotTargetFor(def, d.evolutionLabTier) : e.target;
      return {
        ...e,
        phase: 'charging' as const,
        target: nextTarget,
        cooldownRemainingMs: 0,
        progress: 0,
        almostReady: false,
        seenCycleValues: undefined,
        altSetsProgress: 0,
        ...(def?.condition.kind === 'synergy_delta' ? { synergyBaseline: d.synergy[def.condition.attr] ?? 0 } : {}),
      };
    }
    return e;
  });

  if (expired.length === 0) {
    d.weaponEvolutions = next;
    return;
  }

  // Snapshot Encore Mask modifiers BEFORE refreshing expired evolutions out of live sources
  const mBefore = mods(d);
  const encoreDamage = mBefore.encoreDamage ?? 0;
  const encoreCoins = mBefore.encoreFinaleCoins ?? 0;

  d.weaponEvolutions = next;
  if (sourcesDirty) {
    refreshSources(d);
    if (!mods(d).evoLocalEchoChancePerStack && d.evoCounters?.feedbackEchoes) {
      d.evoCounters = { ...d.evoCounters, feedbackEchoes: 0 };
    }
    // Never swallow banked Echoes when an Echo-banking evolution expires before reaching full bank
    if (
      (d.bankedEchoes ?? 0) > 0 &&
      !mods(d).suppressEchoBankCount &&
      !mods(d).suppressEchoesWhileFrozen
    ) {
      const releaseCount = d.bankedEchoes ?? 0;
      d.bankedEchoes = 0;
      d.evoCounters = { ...(d.evoCounters ?? {}), bankedEchoes: 0 };
      const bankEvo = expired.find(ex => ex.def?.source.modifiers?.suppressEchoBankCount);
      for (let k = 0; k < releaseCount; k++) {
        d._hooks.autoSet(d, { bypassBank: true, source: bankEvo ? `evo:${bankEvo.evoId}` : 'bonus:echo_bank' });
      }
    }
  }

  for (const ex of expired) {
    // An unspent 1-shot timing out idle did NOT finish its payoff (`endEvolution` finishes it):
    // never replay its opening effects, fire Encore Mask blast/coins, or trigger Curtain Call / Quick Curtain while idle.
    const isIdleOneShotExpiry = Boolean(ex.def?.oneShot);
    if (!isIdleOneShotExpiry) {
      triggerEncoreFinale(d, ex.evoId, encoreDamage, encoreCoins);
    }
    emit(d, 'evolution_end', undefined, ex.def?.name ?? ex.evoId);
    if (!isIdleOneShotExpiry) {
      enqueue(d, 'evolutionEnd', undefined, undefined, { weaponId: ex.weaponId });
    }
  }
};
