/**
 * Per-Weapon Timed Evolutions runtime engine (28-Node Synergy Graph & 192-Evolution Redesign).
 *
 * Every equipped Armory weapon with an equipped evolution runs its own parallel
 * `WeaponEvolutionRuntime` (`charging` → `active` → `cooldown` → `charging`).
 * Zero global universal stat-stick chassis; supports 1-shot early-ending evolutions
 * (`endEvolution` → `evo_ended_early`), Encore Mask duration scaling, and all
 * deterministic `EvolutionCondition` kinds.
 */
import type { AttributeName, Card, Color, Shape, Weapon } from '@/types';
import { getAdjacentIndices } from '@/utils/weaponEffects';
import type {
  EvolutionCondition,
  RunState,
  SynergyCounters,
  WeaponEvolutionDef,
  WeaponEvolutionRuntime,
} from '../types';
import type { TrickKind, WeaponTriggerKind } from '../rules/types';
import { UNDERSTUDY_ID } from '../data/adventureWeapons';
import { evolutionsForWeapon, getWeaponEvolution } from '../data/evolutions';
import {
  addCoins,
  dealDamage,
  emit,
  enqueue,
  foeMultiplier,
  GRID_COLS,
  mods,
  notifyEvoEvent,
  refreshSources,
  setEvoEventHook,
  type Draft,
  type EvoHookEvent,
} from './fight';
import { activeWeaponEvolutions, EVOLUTION_CHASSIS } from './sources';
import { applyEffect, fireFinale, fireOpening } from '../rules/engine';
import { countDifferentAttributes, differingAttributes, isRainbow } from './sets';

/** The four corner cards of the 3-column board (the last row may be short). */
const cornerSlots = (boardLength: number): number[] => {
  if (boardLength <= 0) return [];
  const lastRow = Math.floor((boardLength - 1) / GRID_COLS) * GRID_COLS;
  return [...new Set([0, Math.min(GRID_COLS - 1, boardLength - 1), lastRow, boardLength - 1])];
};

/** Minimum required charge steps across all authored weapon evolutions. */
export const MIN_EVOLUTION_TARGET = 3;

const UNDERSTUDY_FALLBACK_CONDITION: EvolutionCondition = { kind: 'clean_streak', target: MIN_EVOLUTION_TARGET };

/** Numeric progress goal for any `EvolutionCondition`. */
export const conditionTarget = (cond: EvolutionCondition): number => {
  switch (cond.kind) {
    case 'trait_cycle': return Math.max(MIN_EVOLUTION_TARGET, 3);
    case 'base_damage_hit':
    case 'total_damage_hit':
    case 'multiplied_hit':
    case 'cards_destroyed_single_set':
      return Math.max(MIN_EVOLUTION_TARGET, cond.target ?? MIN_EVOLUTION_TARGET);
    case 'combo_reach':
    case 'board_state':
      return Math.max(MIN_EVOLUTION_TARGET, cond.setsRequired ?? MIN_EVOLUTION_TARGET);
    case 'snowball_reach':
      return Math.max(MIN_EVOLUTION_TARGET, cond.target);
    case 'sets_or_proc':
      return Math.max(MIN_EVOLUTION_TARGET, cond.target);
    case 'understudy_mirror':
      return cond.mode === 'left_weapon_proc' ? Math.max(MIN_EVOLUTION_TARGET, cond.target ?? MIN_EVOLUTION_TARGET) : 1;
    default:
      return Math.max(MIN_EVOLUTION_TARGET, cond.target);
  }
};

/** Resolve the equipped evolution ID for a weapon (explicit equip, else first unlocked evo for that weapon). */
export const resolveEquippedEvoId = (
  weaponId: string,
  equippedEvolutions: Readonly<Record<string, string>>,
  unlockedWeaponEvolutions: readonly string[]
): string | null => {
  const chosen = equippedEvolutions[weaponId];
  if (chosen) {
    const def = getWeaponEvolution(chosen);
    if (def && def.weaponId === weaponId && (unlockedWeaponEvolutions.length === 0 || unlockedWeaponEvolutions.includes(chosen))) {
      return chosen;
    }
  }
  const unlockedSet = new Set(unlockedWeaponEvolutions);
  const forW = evolutionsForWeapon(weaponId);
  const firstUnlocked = forW.find(e => unlockedSet.has(e.id));
  return firstUnlocked?.id ?? null;
};

/** Find the immediate left neighbor weapon's active condition (for Understudy `copy_condition`). */
const leftNeighborDef = (
  weapons: readonly Weapon[],
  trackers: readonly WeaponEvolutionRuntime[],
  weaponId: string
): { weaponId: string; def: WeaponEvolutionDef } | null => {
  const slot = weapons.findIndex(w => w.id === weaponId);
  if (slot <= 0) return null;
  const left = weapons[slot - 1];
  if (!left || left.id === UNDERSTUDY_ID) return null;
  const leftTracker = trackers.find(t => t.weaponId === left.id);
  if (!leftTracker) return null;
  const def = getWeaponEvolution(leftTracker.evoId);
  if (!def || def.condition.kind === 'understudy_mirror') return null;
  return { weaponId: left.id, def };
};

const leftNeighborWeapon = (weapons: readonly Weapon[], weaponId: string): Weapon | null => {
  const slot = weapons.findIndex(w => w.id === weaponId);
  if (slot <= 0) return null;
  const left = weapons[slot - 1];
  return left && left.id !== UNDERSTUDY_ID ? left : null;
};

const WEAPON_SPECIAL_TO_PROC: Partial<Record<NonNullable<Weapon['specialEffect']>, WeaponTriggerKind>> = {
  explosive: 'explosion',
  laser: 'laser',
  fire: 'fire',
  ricochet: 'ricochet',
  echo: 'echo',
  healing: 'heal',
  coinGain: 'coin',
  timeGain: 'time',
  hintGain: 'hint',
  graceGain: 'grace',
  xpGain: 'xp',
  boardGrowth: 'growth',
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
};

const effectiveConditionFor = (
  weapons: readonly Weapon[],
  trackers: readonly WeaponEvolutionRuntime[],
  tracker: WeaponEvolutionRuntime,
  def: WeaponEvolutionDef
): { cond: EvolutionCondition; ownerWeaponId: string } => {
  if (def.condition.kind === 'understudy_mirror' && def.condition.mode === 'copy_condition') {
    const left = leftNeighborDef(weapons, trackers, tracker.weaponId);
    if (left) return { cond: left.def.condition, ownerWeaponId: left.weaponId };
    return { cond: UNDERSTUDY_FALLBACK_CONDITION, ownerWeaponId: tracker.weaponId };
  }
  return { cond: def.condition, ownerWeaponId: tracker.weaponId };
};

const isAlmostReady = (progress: number, target: number): boolean =>
  target > 1 ? progress >= target - 1 || progress / target >= 0.75 : false;

const makeTracker = (
  weaponId: string,
  evoId: string,
  def: WeaponEvolutionDef,
  synergy: SynergyCounters,
  effCond: EvolutionCondition
): WeaponEvolutionRuntime => ({
  weaponId,
  evoId,
  phase: 'charging',
  progress: 0,
  target: conditionTarget(effCond),
  almostReady: false,
  activeRemainingMs: 0,
  durationMs: def.durationMs,
  cooldownRemainingMs: 0,
  triggersCount: 0,
  ...(effCond.kind === 'synergy_delta' ? { synergyBaseline: synergy[effCond.attr] ?? 0 } : {}),
  ...(effCond.kind === 'sets_or_proc' ? { altSetsProgress: 0 } : {}),
});

/** Build initial per-weapon evolution trackers at fight start. */
export const initWeaponEvolutions = (
  weapons: readonly Weapon[],
  equippedEvolutions: Readonly<Record<string, string>>,
  unlockedWeaponEvolutions: readonly string[],
  synergy: SynergyCounters,
  enabled: boolean
): WeaponEvolutionRuntime[] => {
  if (!enabled) return [];
  const raw: { weaponId: string; evoId: string; def: WeaponEvolutionDef }[] = [];
  const seen = new Set<string>();
  for (const w of weapons) {
    if (seen.has(w.id)) continue;
    seen.add(w.id);
    const evoId = resolveEquippedEvoId(w.id, equippedEvolutions, unlockedWeaponEvolutions);
    if (!evoId) continue;
    const def = getWeaponEvolution(evoId);
    if (!def) continue;
    raw.push({ weaponId: w.id, evoId, def });
  }
  // Two-pass so Understudy `copy_condition` can read its left neighbor's tracker target
  const trackers: WeaponEvolutionRuntime[] = raw.map(r => makeTracker(r.weaponId, r.evoId, r.def, synergy, r.def.condition));
  return trackers.map((t, i) => {
    const { cond } = effectiveConditionFor(weapons, trackers, t, raw[i].def);
    return makeTracker(t.weaponId, t.evoId, raw[i].def, synergy, cond);
  });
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
    const def = getWeaponEvolution(evoId);
    if (!def) continue;
    if (existing && existing.evoId === evoId) {
      next.push(existing);
    } else {
      next.push(makeTracker(w.id, evoId, def, d.synergy, def.condition));
    }
  }
  // Refresh Understudy `copy_condition` target if its left neighbor changed
  d.weaponEvolutions = next.map(t => {
    const def = getWeaponEvolution(t.evoId);
    if (!def || def.condition.kind !== 'understudy_mirror' || def.condition.mode !== 'copy_condition') return t;
    const { cond } = effectiveConditionFor(d.weapons, next, t, def);
    const target = conditionTarget(cond);
    return t.target === target
      ? t
      : {
          ...t,
          target,
          ...(cond.kind === 'synergy_delta' && t.synergyBaseline === undefined
            ? { synergyBaseline: d.synergy[cond.attr] ?? 0 }
            : {}),
        };
  });
};

/** External/bonus evolution charge ticks are disabled; evolutions charge strictly via authored challenges (+1 step). */
const evolutionChargeBonusFor = (_d: Draft): number => 0;

/** Compute total active duration (ms) for an igniting weapon evolution (honors Encore Mask `otherEvoDurationScale`). */
const effectiveDurationMsFor = (d: Draft, def: WeaponEvolutionDef): number => {
  let otherScale = 1;
  if (!d.blankEvolutionRules) {
    for (const active of d.weaponEvolutions) {
      if (active.phase !== 'active' || active.weaponId === def.weaponId) continue;
      const otherDef = getWeaponEvolution(active.evoId);
      const s = otherDef?.source.modifiers?.otherEvoDurationScale;
      if (s !== undefined && s > 0) otherScale *= s;
    }
  }
  const baseMs =
    def.durationMs +
    d.evolutionLabTier * EVOLUTION_CHASSIS.labDurationMsPerTier +
    (mods(d).evolutionDurationMs ?? 0) +
    (d.level.rules.extraEvolutionDurationMs ?? 0);
  return Math.max(2000, Math.round(baseMs * otherScale));
};

const updateTrackerProgress = (
  d: Draft,
  index: number,
  nextProgress: number,
  def: WeaponEvolutionDef
): boolean => {
  const t = d.weaponEvolutions[index];
  if (!t || t.phase !== 'charging') return false;
  const clamped = Math.max(0, Math.min(t.target, nextProgress));
  if (clamped >= t.target) {
    igniteWeaponEvolution(d, index);
    return true;
  }
  const prev = t.progress;
  const wasAlmost = t.almostReady;
  const nowAlmost = isAlmostReady(clamped, t.target);
  if (clamped !== prev || nowAlmost !== wasAlmost) {
    d.weaponEvolutions[index] = { ...t, progress: clamped, almostReady: nowAlmost };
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
  if (evoId === 'cursed-idol:blood-curse') delete d.ruleState.__bloodCurseGrace;
};

/** Immediately ignite the weapon evolution at `index` (zero universal stat-stick burst; runs openingEffects & Understudy mirror). */
export const igniteWeaponEvolution = (
  d: Draft,
  index: number,
  opts?: { fromMirror?: boolean; extraOpeningEffects?: readonly import('../rules/types').Effect[] }
) => {
  const t = d.weaponEvolutions[index];
  if (!t || t.phase === 'active') return;
  const def = getWeaponEvolution(t.evoId);
  if (!def) return;
  // Don't ignite dead-on-arrival evolutions after the final foe already hit 0 HP
  const finalFoeAlreadyDefeated = !d.level.rules.sandbox && d.foeHp <= 0 && d.wave >= d.level.foes.length - 1;
  if (finalFoeAlreadyDefeated) return;

  const durationMs = effectiveDurationMsFor(d, def);
  const triggersCount = t.triggersCount + 1;
  d.weaponEvolutions[index] = {
    ...t,
    phase: 'active',
    progress: t.target,
    almostReady: false,
    activeRemainingMs: durationMs,
    durationMs,
    cooldownRemainingMs: 0,
    triggersCount,
    windowTimes: undefined,
    seenCycleValues: undefined,
    altSetsProgress: 0,
  };

  resetEvoScopedRuleCounters(d, def.id);

  // Reset per-evolution counters for evos that track stacks within one activation
  if (def.id === 'blast-powder:supernova-core') {
    d.evoCounters = { ...(d.evoCounters ?? {}), supernova123: 0 };
  } else if (def.id === 'chain-reaction:feedback-loop') {
    d.evoCounters = { ...(d.evoCounters ?? {}), feedbackEchoes: 0 };
  }
  if (def.source.modifiers?.cancelEchoIgnitions) {
    d.suppressedEchoIgnitionsLeft = def.source.modifiers.cancelEchoIgnitions.count;
  }

  d.evolutionsTriggered += 1;
  d.fightMetrics.evolutionsTriggered += 1;
  d.fightMetrics.weaponEvos[t.weaponId] = (d.fightMetrics.weaponEvos[t.weaponId] ?? 0) + 1;
  d.fightMetrics.distinctWeaponsEvolved = Object.keys(d.fightMetrics.weaponEvos).length;
  const activeCount = activeWeaponEvolutions(d.weaponEvolutions).length;
  if (activeCount > d.fightMetrics.maxSimultaneousEvos) {
    d.fightMetrics.maxSimultaneousEvos = activeCount;
  }
  if (!d.forgedEvolutions.includes(def.id)) {
    d.forgedEvolutions = [...d.forgedEvolutions, def.id];
  }

  refreshSources(d);

  const prevChain = d._chain;
  d._chain = [...prevChain, `evo:${def.id}`];
  emit(d, 'evolution_start', durationMs, def.name);

  // Zero universal stat-stick burst: only fires if EVOLUTION_CHASSIS.ignitionBurstDamage > 0 (now 0)
  if (EVOLUTION_CHASSIS.ignitionBurstDamage > 0) {
    const dealt = dealDamage(d, EVOLUTION_CHASSIS.ignitionBurstDamage * d._setMultiplier * foeMultiplier(d));
    if (dealt > 0) emit(d, 'hit', dealt, def.name);
  }

  // Run declarative openingEffects (and any mirrored openingEffects for Understudy)
  if (!d.blankEvolutionRules) {
    for (const eff of def.openingEffects ?? []) applyEffect(d, eff, def.name, t.weaponId);
    for (const eff of opts?.extraOpeningEffects ?? []) applyEffect(d, eff, def.name, t.weaponId);
  }
  d._chain = prevChain;

  enqueue(d, 'evolutionStart', undefined, undefined, { weaponId: t.weaponId });
  enqueue(d, 'weaponEvolutionStart', undefined, undefined, { weaponId: t.weaponId });

  // Notify ally weapons watching `ally_evolution_started` and `any_evolution_started`
  notifyEvoEvent(d, { on: 'resource', action: 'ally_evolution_started', sourceWeaponId: t.weaponId });
  notifyEvoEvent(d, { on: 'resource', action: 'any_evolution_started', sourceWeaponId: t.weaponId });

  // Understudy `ignite_with_left`: if the weapon immediately to the right is Understudy with `ignite_with_left`, ignite it too!
  if (!opts?.fromMirror) {
    const slot = d.weapons.findIndex(w => w.id === t.weaponId);
    const right = slot >= 0 ? d.weapons[slot + 1] : undefined;
    if (right?.id === UNDERSTUDY_ID) {
      const usIdx = d.weaponEvolutions.findIndex(x => x.weaponId === UNDERSTUDY_ID);
      if (usIdx >= 0 && d.weaponEvolutions[usIdx].phase !== 'active') {
        const usDef = getWeaponEvolution(d.weaponEvolutions[usIdx].evoId);
        if (usDef?.condition.kind === 'understudy_mirror' && usDef.condition.mode === 'ignite_with_left') {
          igniteWeaponEvolution(d, usIdx, { fromMirror: true, extraOpeningEffects: def.openingEffects });
        }
      }
    }
  }
};

/**
 * Immediately end an active 1-shot evolution early (`{ do: 'endEvolution' }`),
 * transition it into recharge cooldown, run finale/Encore hooks, and emit `evo_ended_early` + `evolutionEndedEarly`.
 */
export const endEvolution = (d: Draft, weaponId?: string): boolean => {
  const index = weaponId
    ? d.weaponEvolutions.findIndex(e => e.phase === 'active' && e.weaponId === weaponId)
    : d.weaponEvolutions.findIndex(e => e.phase === 'active');
  if (index < 0) return false;
  const t = d.weaponEvolutions[index];
  const def = getWeaponEvolution(t.evoId);
  const cd = def?.cooldownMs ?? EVOLUTION_CHASSIS.defaultCooldownMs;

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
          almostReady: false,
          altSetsProgress: 0,
        }
      : e
  );
  if (d.refillBias?.scope === 'evolution') {
    d.refillBias = null;
  }
  d.fightMetrics.evosEndedEarly += 1;
  refreshSources(d);
  if (!mods(d).evoLocalEchoChancePerStack && d.evoCounters?.feedbackEchoes) {
    d.evoCounters = { ...d.evoCounters, feedbackEchoes: 0 };
  }

  fireFinale(d, t.evoId);
  if (encoreDamage > 0) {
    emit(d, 'hit', dealDamage(d, encoreDamage * foeMultiplier(d)), 'Encore!');
    if (encoreCoins > 0) addCoins(d, encoreCoins);
    fireOpening(d, t.evoId);
  }
  emit(d, 'evo_ended_early', undefined, def?.name ?? t.evoId);
  emit(d, 'evolution_end', undefined, def?.name ?? t.evoId);
  enqueue(d, 'evolutionEndedEarly', undefined, undefined, { weaponId: t.weaponId });
  enqueue(d, 'evolutionEnd', undefined, undefined, { weaponId: t.weaponId });
  enqueue(d, 'weaponEvolutionEnd', undefined, undefined, { weaponId: t.weaponId });
  return true;
};

/** Hard upper ceiling (ms) on active remaining time reachable via `extendEvolutions`. */
export const MAX_EXTENDED_EVO_REMAINING_MS = 35_000;

/** Extend active weapon evolution timers (`target`: 'all' | 'self' | 'other'), capped at `min(35s, 2× initial duration)`. */
export const extendEvolutions = (
  d: Draft,
  ms: number,
  target: 'all' | 'self' | 'other' = 'all',
  sourceWeaponId?: string
): boolean => {
  if (ms <= 0) return false;
  let extended = false;
  d.weaponEvolutions = d.weaponEvolutions.map(e => {
    if (e.phase !== 'active') return e;
    if (target === 'self' && sourceWeaponId && e.weaponId !== sourceWeaponId) return e;
    if (target === 'other' && sourceWeaponId && e.weaponId === sourceWeaponId) return e;
    const def = getWeaponEvolution(e.evoId);
    const initialDurationMs = def ? effectiveDurationMsFor(d, def) : e.durationMs;
    const cap = Math.min(MAX_EXTENDED_EVO_REMAINING_MS, initialDurationMs * 2);
    const nextRemaining = Math.max(e.activeRemainingMs, Math.min(cap, e.activeRemainingMs + ms));
    if (nextRemaining <= e.activeRemainingMs) return e;
    extended = true;
    return { ...e, activeRemainingMs: nextRemaining, durationMs: Math.max(e.durationMs, nextRemaining) };
  });
  return extended;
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
    const def = getWeaponEvolution(t.evoId);
    if (!def) continue;
    const { cond } = effectiveConditionFor(d.weapons, d.weaponEvolutions, t, def);
    chargedAny = true;
    if (cond.kind === 'sets_in_window') {
      const times = [...(t.windowTimes ?? [])];
      for (let k = 0; k < amount; k++) times.push(d.elapsedMs);
      d.weaponEvolutions[i] = { ...t, windowTimes: times };
    } else if (cond.kind === 'synergy_delta') {
      const base = (t.synergyBaseline ?? d.synergy[cond.attr] ?? 0) - amount;
      d.weaponEvolutions[i] = { ...t, synergyBaseline: base };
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
  purityChain: number;
  baseDamage: number;
  totalDamage: number;
  combinedMultiplier: number;
  cardsDestroyedInSet: number;
  sinceLastMs: number;
  combo: number;
  cleanStreak: number;
  graceUsed: boolean;
  hinted: boolean;
  surgeSet: boolean;
  parryKind: 'parry' | 'perfect' | 'stalled' | null;
  wasStaggered: boolean;
  tricksPaid: ReadonlySet<TrickKind>;
  /** Board & resource snapshots captured BEFORE the Set leaves the board */
  boardLength: number;
  activeLinks: number;
  linkedSlotSet: ReadonlySet<number>;
  slotBonuses?: readonly number[];
  cardsBurnedInSet: number;
  holoOnBoard: number;
  hearts: number | null;
  maxHearts: number | null;
  hints: number;
  graces: number;
}

const isAdjacentCluster = (slots: readonly number[], boardLength: number): boolean => {
  if (slots.length < 3) return false;
  const set = new Set(slots);
  const visited = new Set<number>([slots[0]]);
  const queue = [slots[0]];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const adj of getAdjacentIndices(cur, boardLength)) {
      if (set.has(adj) && !visited.has(adj)) {
        visited.add(adj);
        queue.push(adj);
      }
    }
  }
  return visited.size === slots.length;
};

const matchesBoardGeometry = (
  geometry: Extract<EvolutionCondition, { kind: 'board_geometry' }>['geometry'],
  tel: SetEvalTelemetry
): boolean => {
  switch (geometry) {
    case 'corners': {
      const corners = cornerSlots(tel.boardLength);
      return tel.slots.filter(s => corners.includes(s)).length >= 2;
    }
    case 'same_row':
      return tel.slots.length === 3 && new Set(tel.slots.map(s => Math.floor(s / GRID_COLS))).size === 1;
    case 'same_col':
      return tel.slots.length === 3 && new Set(tel.slots.map(s => s % GRID_COLS)).size === 1;
    case 'adjacent_cluster':
      return isAdjacentCluster(tel.slots, tel.boardLength);
    case 'reuse_last_slot':
      return tel.prevSetSlots.length > 0 && tel.slots.some(s => tel.prevSetSlots.includes(s));
    case 'touch_last_set':
      return (
        tel.prevSetSlots.length > 0 &&
        tel.slots.some(
          s =>
            tel.prevSetSlots.includes(s) ||
            getAdjacentIndices(s, tel.boardLength).some(adj => tel.prevSetSlots.includes(adj))
        )
      );
  }
};

export const cardHasEvoTag = (
  c: Card,
  slot: number,
  tag: Extract<EvolutionCondition, { kind: 'special_cards_matched' }>['cardTag'],
  linkedSlotSet: ReadonlySet<number>,
  slotBonuses?: readonly number[]
): boolean => {
  switch (tag) {
    case 'power': return (c.bonusPoints ?? 0) > 0;
    case 'gold': return (c.bonusMoney ?? 0) > 0;
    case 'holo': return !!c.holo;
    case 'burning': return !!c.onFire;
    case 'linked': return slot >= 0 && linkedSlotSet.has(slot);
    case 'wild': return !!c.isWild;
    case 'armored': return (c.health ?? 1) > 1 || (c.bounty ?? 0) > 0;
    case 'sticky': return (c.health !== undefined && c.health >= 1) || c.tar !== undefined || (c.bounty ?? 0) > 0;
    case 'boosted':
      return (c.charge ?? 0) > 0 || (c.bonusPoints ?? 0) > 0 || (slot >= 0 && (slotBonuses?.[slot] ?? 0) > 0);
    case 'chained': return !!c.shackle;
    case 'marked': return !!c.marked || !!c.magnet || !!c.doubler || !!c.hot || c.chest !== undefined || (c.bounty ?? 0) > 0;
    case 'any_special':
      return (
        (c.bonusPoints ?? 0) > 0 ||
        (c.bonusMoney ?? 0) > 0 ||
        !!c.holo ||
        !!c.onFire ||
        (slot >= 0 && linkedSlotSet.has(slot)) ||
        !!c.isWild ||
        (c.health ?? 1) > 1 ||
        (c.bounty ?? 0) > 0 ||
        !!c.marked ||
        !!c.magnet ||
        !!c.doubler ||
        !!c.hot ||
        c.chest !== undefined ||
        !!c.shackle
      );
  }
};

const boardStateHolds = (
  cond: Extract<EvolutionCondition, { kind: 'board_state' }>,
  tel: SetEvalTelemetry
): boolean => {
  switch (cond.check) {
    case 'board_at_least': return tel.boardLength >= cond.threshold;
    case 'board_at_most': return tel.boardLength <= cond.threshold;
    case 'links_at_least': return tel.activeLinks >= cond.threshold;
    case 'burned_in_cascade_at_least': return tel.cardsBurnedInSet >= cond.threshold;
    case 'holo_on_board_at_least': return tel.holoOnBoard >= cond.threshold;
    case 'hints_held_at_least': return tel.hints >= cond.threshold;
    case 'graces_held_at_least': return tel.graces >= cond.threshold;
    case 'hearts_full': return tel.hearts !== null && tel.maxHearts !== null && tel.hearts >= tel.maxHearts;
    case 'hearts_at_most': return tel.hearts !== null && tel.hearts <= cond.threshold;
  }
};

/**
 * Pure predictor: would matching `set` at `slots` advance `tracker`'s charging evolution condition?
 * Shared by Echo Stone Buddy Gem (`echoPriority: 'evo_charge'`) and the headless balance bot (`bot.ts`).
 */
export const setAdvancesChargingEvo = (
  s: Pick<RunState, 'attributes' | 'board' | 'gear' | 'slotBonus' | 'weapons' | 'weaponEvolutions'>,
  set: readonly Card[],
  slots: readonly number[],
  linkedSlots: ReadonlySet<number>,
  tracker: WeaponEvolutionRuntime
): boolean => {
  if (tracker.phase !== 'charging') return false;
  const def = getWeaponEvolution(tracker.evoId);
  if (!def) return false;
  const { cond } = effectiveConditionFor(s.weapons, s.weaponEvolutions, tracker, def);
  const concrete = set.filter(c => !c.isWild);
  const sameColor = concrete.length <= 1 || concrete.every(c => c.color === concrete[0].color);
  const setColor = sameColor && concrete.length > 0 ? concrete[0].color : null;
  const sameShape = concrete.length <= 1 || concrete.every(c => c.shape === concrete[0].shape);
  const setShape = sameShape && concrete.length > 0 ? concrete[0].shape : null;
  const allDiffShape = concrete.length <= 1 || new Set(concrete.map(c => c.shape)).size === concrete.length;
  const numVals = concrete.map(c => c.number);
  const sameNum = concrete.length <= 1 || numVals.every(v => v === numVals[0]);
  const diffNum = new Set(numVals).size === concrete.length;
  const diffCount = countDifferentAttributes(set as Card[], s.attributes);
  const isRb = isRainbow(set as Card[], s.attributes);

  switch (cond.kind) {
    case 'color_set':
      if (cond.exclude && cond.color !== 'any_same') {
        return set.every(c => c.isWild || c.color !== cond.color);
      }
      return sameColor && (cond.color === 'any_same' || setColor === cond.color);
    case 'shape_set':
      if (cond.exclude && cond.shape !== 'any_same' && cond.shape !== 'all_diff') {
        return set.every(c => c.isWild || c.shape !== cond.shape);
      }
      if (cond.shape === 'all_diff') return allDiffShape;
      return sameShape && (cond.shape === 'any_same' || setShape === cond.shape);
    case 'number_set':
      return cond.mode === 'same'
        ? sameNum && (cond.value === undefined || concrete[0]?.number === cond.value)
        : diffNum;
    case 'exact_diff_traits': {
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
      return isRb;
    case 'trait_cycle': {
      const seen = tracker.seenCycleValues ?? [];
      const v =
        cond.attr === 'color'
          ? sameColor
            ? setColor
            : null
          : cond.attr === 'shape'
            ? sameShape
              ? setShape
              : null
            : sameNum
              ? (concrete[0]?.number ?? null)
              : null;
      return v !== null && !seen.includes(v);
    }
    case 'board_geometry': {
      if (cond.geometry === 'corners') {
        const corners = cornerSlots(s.board.length);
        return slots.filter(sl => corners.includes(sl)).length >= 2;
      }
      if (cond.geometry === 'same_row') {
        return slots.length === 3 && new Set(slots.map(sl => Math.floor(sl / GRID_COLS))).size === 1;
      }
      if (cond.geometry === 'same_col') {
        return slots.length === 3 && new Set(slots.map(sl => sl % GRID_COLS)).size === 1;
      }
      if (cond.geometry === 'adjacent_cluster') {
        return isAdjacentCluster(slots, s.board.length);
      }
      if (cond.geometry === 'reuse_last_slot') {
        return s.gear.lastSetSlots.length > 0 && slots.some(sl => s.gear.lastSetSlots.includes(sl));
      }
      if (cond.geometry === 'touch_last_set') {
        return (
          s.gear.lastSetSlots.length > 0 &&
          slots.some(
            sl =>
              s.gear.lastSetSlots.includes(sl) ||
              getAdjacentIndices(sl, s.board.length).some(a => s.gear.lastSetSlots.includes(a))
          )
        );
      }
      return false;
    }
    case 'special_cards_matched': {
      const count = set.filter((c, idx) =>
        cardHasEvoTag(c, slots[idx] ?? -1, cond.cardTag, linkedSlots, s.slotBonus)
      ).length;
      if (cond.exclude) return count === 0;
      return cond.inSingleSet ? count >= cond.target : count > 0;
    }
    case 'parry_feat':
      return cond.mode === 'parry_or_rainbow' && isRb;
    case 'resource_action':
      if (cond.action === 'non_marked_set') {
        return !set.some(c => c.marked || c.magnet || c.doubler || c.hot || c.chest !== undefined);
      }
      return false;
    default:
      return false;
  }
};

/** Evaluate every charging per-weapon evolution after a Set (manual or Echo) finishes resolving. */
export const evaluateWeaponEvolutionsOnSet = (d: Draft, tel: SetEvalTelemetry) => {
  if (!d.features.has('evolutions') || d.weaponEvolutions.length === 0) return;
  const chargeBonus = evolutionChargeBonusFor(d);
  const step = 1 + chargeBonus;
  const allDiffShape =
    tel.allDiffShape ??
    (() => {
      const concrete = tel.matched.filter(c => !c.isWild);
      return concrete.length <= 1 || new Set(concrete.map(c => c.shape)).size === concrete.length;
    })();

  for (let i = 0; i < d.weaponEvolutions.length; i++) {
    const t = d.weaponEvolutions[i];
    if (t.phase !== 'charging') continue;
    const def = getWeaponEvolution(t.evoId);
    if (!def) continue;
    const { cond } = effectiveConditionFor(d.weapons, d.weaponEvolutions, t, def);

    switch (cond.kind) {
      case 'color_set': {
        const hit = cond.exclude && cond.color !== 'any_same'
          ? !tel.graceUsed && tel.matched.every(c => c.isWild || c.color !== cond.color)
          : !tel.graceUsed && tel.sameColor && (cond.color === 'any_same' || tel.color === cond.color);
        if (hit) updateTrackerProgress(d, i, t.progress + step, def);
        else if (cond.consecutive && t.progress > 0) updateTrackerProgress(d, i, 0, def);
        break;
      }
      case 'shape_set': {
        const hit =
          cond.exclude && cond.shape !== 'any_same' && cond.shape !== 'all_diff'
            ? !tel.graceUsed && tel.matched.every(c => c.isWild || c.shape !== cond.shape)
            : cond.shape === 'all_diff'
              ? !tel.graceUsed && allDiffShape
              : !tel.graceUsed && tel.sameShape && (cond.shape === 'any_same' || tel.shape === cond.shape);
        if (hit) updateTrackerProgress(d, i, t.progress + step, def);
        else if (cond.consecutive && t.progress > 0) updateTrackerProgress(d, i, 0, def);
        break;
      }
      case 'number_set': {
        if (!d.attributes.includes('number')) break;
        const hit =
          !tel.graceUsed &&
          (cond.mode === 'same'
            ? tel.numberMode === 'same' && (cond.value === undefined || tel.numberValue === cond.value)
            : tel.numberMode === 'diff');
        if (hit) updateTrackerProgress(d, i, t.progress + step, def);
        else if (cond.consecutive && t.progress > 0) updateTrackerProgress(d, i, 0, def);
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
        let hit = !tel.graceUsed && tel.diffCount === cond.diffCount;
        if (hit && cond.onlyDiffAttr) {
          hit = tel.differingAttrs.length === 1 && tel.differingAttrs[0] === cond.onlyDiffAttr;
        }
        if (hit && cond.onlySameAttr) {
          const sameAttrs = d.attributes.filter(a => !tel.differingAttrs.includes(a));
          hit = sameAttrs.length === 1 && sameAttrs[0] === cond.onlySameAttr;
        }
        if (hit) updateTrackerProgress(d, i, t.progress + step, def);
        else if (cond.consecutive && t.progress > 0) updateTrackerProgress(d, i, 0, def);
        break;
      }
      case 'rainbow_set': {
        const hit = !tel.graceUsed && tel.rainbow;
        if (hit) updateTrackerProgress(d, i, t.progress + step, def);
        else if (cond.consecutive && t.progress > 0) updateTrackerProgress(d, i, 0, def);
        break;
      }
      case 'purity_step': {
        const minChain = cond.minChain ?? 2;
        const hit = !tel.graceUsed && tel.purityChain >= minChain;
        if (hit) updateTrackerProgress(d, i, t.progress + step, def);
        else if (cond.consecutive && t.progress > 0) updateTrackerProgress(d, i, 0, def);
        break;
      }
      case 'board_geometry': {
        const needsPrev = cond.geometry === 'reuse_last_slot' || cond.geometry === 'touch_last_set';
        if (needsPrev && tel.prevSetSlots.length === 0) break;
        const hit = matchesBoardGeometry(cond.geometry, tel);
        if (hit) updateTrackerProgress(d, i, t.progress + step, def);
        else if (cond.consecutive && t.progress > 0) updateTrackerProgress(d, i, 0, def);
        break;
      }
      case 'trait_cycle': {
        if (tel.graceUsed || !d.attributes.includes(cond.attr)) break;
        let val: string | number | null = null;
        if (cond.attr === 'color' && tel.sameColor) val = tel.color;
        else if (cond.attr === 'shape' && tel.sameShape) val = tel.shape;
        else if (cond.attr === 'number' && tel.numberMode === 'same') val = tel.numberValue;
        if (val !== null) {
          const seen = [...(t.seenCycleValues ?? [])];
          if (!seen.includes(val)) {
            seen.push(val);
            d.weaponEvolutions[i] = { ...t, seenCycleValues: seen };
            updateTrackerProgress(d, i, Math.max(t.progress + step, seen.length), def);
          }
        }
        break;
      }
      case 'base_damage_hit': {
        if (tel.baseDamage >= cond.threshold) updateTrackerProgress(d, i, t.progress + step, def);
        break;
      }
      case 'total_damage_hit': {
        if (tel.totalDamage >= cond.threshold) updateTrackerProgress(d, i, t.progress + step, def);
        break;
      }
      case 'multiplied_hit': {
        if (tel.combinedMultiplier >= cond.threshold - 1e-6) updateTrackerProgress(d, i, t.progress + step, def);
        break;
      }
      case 'cards_destroyed_single_set': {
        if (tel.cardsDestroyedInSet >= cond.threshold) updateTrackerProgress(d, i, t.progress + step, def);
        break;
      }
      case 'quick_sets': {
        const hit = !tel.graceUsed && tel.sinceLastMs <= cond.withinMs;
        if (hit) updateTrackerProgress(d, i, t.progress + step, def);
        else if (cond.consecutive && t.progress > 0) updateTrackerProgress(d, i, 0, def);
        break;
      }
      case 'sets_in_window': {
        const nextTimes = [...(t.windowTimes ?? []), d.elapsedMs].filter(ts => d.elapsedMs - ts <= cond.windowMs);
        for (let k = 0; k < chargeBonus; k++) nextTimes.push(d.elapsedMs);
        d.weaponEvolutions[i] = { ...t, windowTimes: nextTimes };
        updateTrackerProgress(d, i, nextTimes.length, def);
        break;
      }
      case 'clean_streak': {
        if (!tel.graceUsed) updateTrackerProgress(d, i, t.progress + step, def);
        else if (t.progress > 0) updateTrackerProgress(d, i, 0, def);
        break;
      }
      case 'patient_sets': {
        const hit = !tel.graceUsed && tel.sinceLastMs >= cond.minGapMs;
        if (hit) updateTrackerProgress(d, i, t.progress + step, def);
        else if (cond.consecutive && t.progress > 0) updateTrackerProgress(d, i, 0, def);
        break;
      }
      case 'combo_reach': {
        if (tel.combo >= cond.minCombo) updateTrackerProgress(d, i, t.progress + step, def);
        break;
      }
      case 'snowball_reach': {
        updateTrackerProgress(d, i, d.gear.snowball, def);
        break;
      }
      case 'sets_or_proc': {
        const nextAlt = (t.altSetsProgress ?? 0) + step;
        if (nextAlt >= cond.altSetsTarget) {
          igniteWeaponEvolution(d, i);
        } else {
          const almost = isAlmostReady(t.progress, t.target) || isAlmostReady(nextAlt, cond.altSetsTarget);
          d.weaponEvolutions[i] = { ...t, altSetsProgress: nextAlt, almostReady: almost };
        }
        break;
      }
      case 'special_cards_matched': {
        let count = 0;
        for (let k = 0; k < tel.matched.length; k++) {
          if (cardHasEvoTag(tel.matched[k], tel.slots[k] ?? -1, cond.cardTag, tel.linkedSlotSet, tel.slotBonuses)) {
            count += 1;
          }
        }
        if (cond.exclude) {
          if (count === 0) updateTrackerProgress(d, i, t.progress + step, def);
          else if (cond.consecutive && t.progress > 0) updateTrackerProgress(d, i, 0, def);
        } else if (cond.inSingleSet) {
          if (count >= t.target) updateTrackerProgress(d, i, t.target, def);
          else if (cond.consecutive && t.progress > 0) updateTrackerProgress(d, i, 0, def);
        } else if (cond.perSet) {
          if (count > 0) updateTrackerProgress(d, i, t.progress + step, def);
          else if (cond.consecutive && t.progress > 0) updateTrackerProgress(d, i, 0, def);
        } else {
          if (count > 0) updateTrackerProgress(d, i, t.progress + count + chargeBonus, def);
          else if (cond.consecutive && t.progress > 0) updateTrackerProgress(d, i, 0, def);
        }
        break;
      }
      case 'trick_payout': {
        // Increments happen on the `trick` event hook; here we only enforce `consecutive` resets on Sets with no matching payout.
        if (cond.consecutive && t.progress > 0) {
          const hit = cond.trick === 'any' ? tel.tricksPaid.size > 0 : tel.tricksPaid.has(cond.trick);
          if (!hit) updateTrackerProgress(d, i, 0, def);
        }
        break;
      }
      case 'board_state': {
        if (boardStateHolds(cond, tel)) updateTrackerProgress(d, i, t.progress + step, def);
        break;
      }
      case 'parry_feat': {
        const isParry = tel.parryKind === 'parry' || tel.parryKind === 'perfect';
        const isFullHearts = tel.hearts !== null && tel.maxHearts !== null && tel.hearts >= tel.maxHearts;
        const hit =
          (cond.mode === 'any' && isParry) ||
          (cond.mode === 'perfect' && tel.parryKind === 'perfect') ||
          (cond.mode === 'staggered_set' && tel.wasStaggered) ||
          (cond.mode === 'full_hearts' && isParry && isFullHearts) ||
          (cond.mode === 'parry_or_rainbow' && (isParry || (!tel.graceUsed && tel.rainbow)));
        if (hit) updateTrackerProgress(d, i, t.progress + step, def);
        break;
      }
      case 'resource_action': {
        if (cond.action === 'hinted_set' && tel.hinted) {
          updateTrackerProgress(d, i, t.progress + step, def);
        } else if (cond.action === 'unhinted_set' && !tel.hinted) {
          updateTrackerProgress(d, i, t.progress + step, def);
        } else if (
          cond.action === 'non_marked_set' &&
          !tel.matched.some(c => c.marked || c.magnet || c.doubler || c.hot || c.chest !== undefined)
        ) {
          updateTrackerProgress(d, i, t.progress + step, def);
        } else if (cond.action === 'surge_set') {
          // On non-Surge levels, Rainbows serve as clean fallback progress so Surge conditions never soft-lock
          const hit = d.surge ? tel.surgeSet : !tel.graceUsed && tel.rainbow;
          if (hit) updateTrackerProgress(d, i, t.progress + step, def);
        }
        break;
      }
      case 'synergy_delta': {
        const base = t.synergyBaseline ?? 0;
        const delta = Math.max(0, (d.synergy[cond.attr] ?? 0) - base);
        if (delta > t.progress) updateTrackerProgress(d, i, delta, def);
        break;
      }
      case 'understudy_mirror': {
        if (cond.mode === 'ignite_with_left') {
          const slot = d.weapons.findIndex(w => w.id === t.weaponId);
          const left = slot > 0 ? d.weapons[slot - 1] : undefined;
          const leftTracker = left ? d.weaponEvolutions.find(x => x.weaponId === left.id) : undefined;
          if (leftTracker && leftTracker.phase === 'charging') {
            const nextAlmost = leftTracker.almostReady;
            if (t.almostReady !== nextAlmost) d.weaponEvolutions[i] = { ...t, almostReady: nextAlmost };
          }
        }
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
  if (d.status !== 'playing' && d.status !== 'pick' && d.status !== 'intermission') return;
  const chargeBonus = evolutionChargeBonusFor(d);
  const step = 1 + chargeBonus;

  for (let i = 0; i < d.weaponEvolutions.length; i++) {
    const t = d.weaponEvolutions[i];
    if (t.phase !== 'charging') continue;
    const def = getWeaponEvolution(t.evoId);
    if (!def) continue;
    const { cond, ownerWeaponId } = effectiveConditionFor(d.weapons, d.weaponEvolutions, t, def);

    if (ev.on === 'mistake') {
      if (
        cond.kind === 'clean_streak' ||
        ('consecutive' in cond && cond.consecutive)
      ) {
        if (t.progress > 0) updateTrackerProgress(d, i, 0, def);
      }
      if (cond.kind === 'snowball_reach' && d.gear.snowball < t.progress) {
        updateTrackerProgress(d, i, d.gear.snowball, def);
      }
      continue;
    }

    if (ev.on === 'weapon') {
      if (cond.kind === 'weapon_proc' && cond.procKind === ev.kind) {
        updateTrackerProgress(d, i, t.progress + step, def);
        continue;
      }
      if (cond.kind === 'sets_or_proc' && cond.procKind === ev.kind) {
        updateTrackerProgress(d, i, t.progress + step, def);
        continue;
      }
      if (cond.kind === 'understudy_mirror' && cond.mode === 'left_weapon_proc') {
        const left = leftNeighborWeapon(d.weapons, t.weaponId);
        if (left && left.specialEffect && WEAPON_SPECIAL_TO_PROC[left.specialEffect] === ev.kind) {
          updateTrackerProgress(d, i, t.progress + step, def);
        }
        continue;
      }
    }

    if (ev.on === 'own') {
      if (cond.kind === 'weapon_proc' && cond.procKind === 'own') {
        if (ev.weaponId === t.weaponId || ev.weaponId === ownerWeaponId) {
          updateTrackerProgress(d, i, t.progress + step, def);
        }
        continue;
      }
      if (cond.kind === 'understudy_mirror' && cond.mode === 'left_weapon_proc') {
        const left = leftNeighborWeapon(d.weapons, t.weaponId);
        if (left && ev.weaponId === left.id) {
          updateTrackerProgress(d, i, t.progress + step, def);
        }
        continue;
      }
    }

    if (ev.on === 'trick') {
      if (cond.kind === 'trick_payout') {
        if (cond.trick === 'any' || cond.trick === ev.kind) {
          updateTrackerProgress(d, i, t.progress + step, def);
        }
        continue;
      }
      if (cond.kind === 'understudy_mirror' && cond.mode === 'left_weapon_proc') {
        const left = leftNeighborWeapon(d.weapons, t.weaponId);
        if (left && TRICK_BY_WEAPON_ID[left.id] === ev.kind) {
          updateTrackerProgress(d, i, t.progress + step, def);
        }
        continue;
      }
    }

    if (ev.on === 'synergy' && cond.kind === 'synergy_delta' && cond.attr === ev.attr) {
      const base = t.synergyBaseline ?? 0;
      const delta = Math.max(0, (d.synergy[cond.attr] ?? 0) - base);
      if (delta > t.progress) updateTrackerProgress(d, i, delta, def);
      continue;
    }

    if (ev.on === 'hazard' && cond.kind === 'hazard_feat') {
      if (cond.hazardKind === 'any' || cond.hazardKind === ev.hazardKind) {
        updateTrackerProgress(d, i, t.progress + step, def);
      }
      continue;
    }

    if (ev.on === 'resource' && cond.kind === 'resource_action' && cond.action === ev.action) {
      if (ev.action === 'ally_evolution_started' && ev.sourceWeaponId === t.weaponId) continue;
      updateTrackerProgress(d, i, t.progress + step, def);
      continue;
    }
  }
};

// Register non-Set evolution listener with fight.ts
setEvoEventHook(evaluateWeaponEvolutionsOnEvent);

/** Advance active evolution timers and post-expiry recharge cooldowns on every fight clock tick. */
export const tickEvolutions = (d: Draft, ms: number) => {
  if (d.weaponEvolutions.length === 0 || ms <= 0) return;

  const expired: { index: number; weaponId: string; evoId: string; def: WeaponEvolutionDef | undefined }[] = [];
  let sourcesDirty = false;

  const next = d.weaponEvolutions.map((e, index) => {
    if (e.phase === 'active') {
      const rem = e.activeRemainingMs - ms;
      if (rem > 0) return { ...e, activeRemainingMs: rem };
      const def = getWeaponEvolution(e.evoId);
      const cd = def?.cooldownMs ?? EVOLUTION_CHASSIS.defaultCooldownMs;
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
      const def = getWeaponEvolution(e.evoId);
      const effCond = def ? effectiveConditionFor(d.weapons, d.weaponEvolutions, e, def).cond : undefined;
      return {
        ...e,
        phase: 'charging' as const,
        cooldownRemainingMs: 0,
        progress: 0,
        almostReady: false,
        windowTimes: undefined,
        seenCycleValues: undefined,
        altSetsProgress: 0,
        pendingHeadStart: 0,
        ...(effCond?.kind === 'synergy_delta' ? { synergyBaseline: d.synergy[effCond.attr] ?? 0 } : {}),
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
    if (d.refillBias?.scope === 'evolution') d.refillBias = null;
    refreshSources(d);
    if (!mods(d).evoLocalEchoChancePerStack && d.evoCounters?.feedbackEchoes) {
      d.evoCounters = { ...d.evoCounters, feedbackEchoes: 0 };
    }
  }

  for (const ex of expired) {
    fireFinale(d, ex.evoId);
    if (encoreDamage > 0) {
      emit(d, 'hit', dealDamage(d, encoreDamage * foeMultiplier(d)), 'Encore!');
      if (encoreCoins > 0) addCoins(d, encoreCoins);
      fireOpening(d, ex.evoId);
    }
    emit(d, 'evolution_end', undefined, ex.def?.name ?? ex.evoId);
    enqueue(d, 'evolutionEnd', undefined, undefined, { weaponId: ex.weaponId });
    enqueue(d, 'weaponEvolutionEnd', undefined, undefined, { weaponId: ex.weaponId });
  }
};
