/**
 * Set-Parrying engine:
 *  - Evaluates whether a matched Set satisfies a foe's Counter requirement
 *  - Advances calm → windup → golden Perfect Counter warning → unparried strike
 *  - Resolves explosive Counter & Perfect Counter bursts directly back to calm,
 *    Synergy `parries` updates, Parry window widening, Perfect-Parry upgrades,
 *    and Skipped-Parry (`parrySkipped` + wave Shield / `sacrificeDecoy`) hooks.
 *
 * Pure deterministic logic (uses only fight-clock ms and Draft state).
 */
import type { AttributeName, Card } from '@/types';
import type { FoeDef, LevelDef, ParryRequirement, ParrySpec, ParryState, TraitLocks } from '../types';
import { resolveParrySpec } from '../data/parry';
import { getEffectiveParryRules } from './devOverrides';
import { activeLocksOf, adaptParryRequirement, isParryCounterPossible } from './dimensions';
import {
  addCoins,
  addTime,
  bumpSynergy,
  emit,
  enqueue,
  hasPassive,
  hurt,
  mods,
  parryAvailabilityContextOf,
  tuning,
  type Draft,
} from './fight';
import { allSets, canMatchLockedCurse, countDifferentAttributes } from './sets';

export { adaptParryRequirement, isParryCounterPossible };

/** Does this valid 3-card Set satisfy the foe's Counter requirement? */
export const setMatchesCounter = (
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
      return attrs.length > 0 && countDifferentAttributes(set, attrs as AttributeName[]) === attrs.length;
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

/** Does the current board contain at least one valid selectable Set satisfying `req` directly? */
export const boardHasCounterSet = (
  board: readonly Card[],
  attrs: AttributeName[],
  req: ParryRequirement,
  _locks?: TraitLocks | null,
  allowLockedCurse = false
): boolean => {
  const sets = allSets(board as Card[], attrs, allowLockedCurse);
  if (req.kind === 'any') return sets.length > 0;
  return sets.some(s => setMatchesCounter(s, attrs, req));
};

/** Resolve a wave's effective ParrySpec including optional `forcedCounterParry` Challenge Modifier. */
export const resolveEffectiveParrySpec = (
  level: LevelDef,
  foe?: FoeDef,
  forcedCounter?: ParryRequirement
): ParrySpec | null => {
  const base = resolveParrySpec(level, foe);
  if (!forcedCounter) return base;
  if (base) {
    return { ...base, counter: forcedCounter };
  }
  return {
    attackName: 'Challenge Strike',
    icon: 'lorc/crossed-swords',
    counter: forcedCounter,
    cooldownMs: 11000,
    windupMs: 13000,
    perfectWindowMs: 2600,
    penalty: 'heart',
    penaltyAmount: 1,
  };
};

/** Build the opening ParryState for a wave's foe (starts calm so the player reads the board first). */
export const initParryState = (
  level: LevelDef,
  foe?: FoeDef,
  windupScale = 1,
  forcedCounter?: ParryRequirement
): ParryState | null => {
  const rawSpec = resolveEffectiveParrySpec(level, foe, forcedCounter);
  if (!rawSpec) return null;
  const spec: ParrySpec =
    windupScale !== 1
      ? { ...rawSpec, windupMs: Math.max(4000, Math.round(rawSpec.windupMs * windupScale)) }
      : rawSpec;
  const initialCalm = Math.max(5000, Math.round(spec.cooldownMs * 0.7));
  return {
    spec,
    phase: 'calm',
    msLeft: initialCalm,
    durationMs: initialCalm,
    warned: false,
    stallsUsed: 0,
    parries: 0,
    perfectParries: 0,
  };
};

const effectiveCooldownMs = (d: Draft, spec: ParrySpec): number => {
  if (spec.bossEnrageDeltaMs && d.foeMaxHp > 0 && d.foeHp > 0 && d.foeHp / d.foeMaxHp < 0.5) {
    return Math.max(4000, spec.cooldownMs - spec.bossEnrageDeltaMs);
  }
  return spec.cooldownMs;
};

/** Effective Perfect Parry window (ms) including Tidal Counter and queued `widenParryWindow`. */
export const effectivePerfectWindowMs = (d: Draft, spec: ParrySpec): number => {
  const tidalPct = hasPassive(d, 'tidal_counter') ? Math.max(0, tuning(d, 'tidalCounter.windowPct')) : 0;
  const bonusPct = tidalPct + (d.nextParryWindowBonusPct ?? 0);
  if (bonusPct <= 0) return spec.perfectWindowMs;
  return Math.min(spec.windupMs, Math.round(spec.perfectWindowMs * (1 + bonusPct / 100)));
};

/**
 * Queue a `widenParryWindow` bonus and, if a foe wind-up is already in progress,
 * immediately expand its stamped `[perfectStartPct, perfectEndPct]` sweet-spot.
 */
export const applyParryWindowBonus = (d: Draft, pct: number): void => {
  if (pct <= 0) return;
  d.nextParryWindowBonusPct = (d.nextParryWindowBonusPct ?? 0) + pct;
  syncActiveParryWindow(d);
};

/**
 * Compute the clutch final golden Perfect Parry sweet-spot along the wind-up bar:
 * anchored cleanly to the final `[1 - widthFrac, 1]` window (matching `data/parry.ts`
 * "Final golden window" and `bot.ts` clutch timing).
 */
export const pickPerfectWindowRange = (
  windupMs: number,
  perfectWindowMs: number,
  _seedBits: number,
  _attackIndex: number
): { startPct: number; endPct: number } => {
  const safeWindup = Math.max(1, windupMs);
  const widthFrac = Math.max(0.18, Math.min(0.65, perfectWindowMs / safeWindup));
  const startPct = Math.max(0.15, 1 - widthFrac);
  return {
    startPct: Math.round(startPct * 1000) / 1000,
    endPct: 1,
  };
};

/** Resolve the active [startPct, endPct] (0..1 windup progress) for a ParryState's Perfect Parry zone. */
export const perfectWindowBounds = (p: ParryState): { startPct: number; endPct: number } => {
  if (
    typeof p.perfectStartPct === 'number' &&
    typeof p.perfectEndPct === 'number' &&
    p.perfectEndPct > p.perfectStartPct
  ) {
    return { startPct: p.perfectStartPct, endPct: p.perfectEndPct };
  }
  // Fallback for legacy / hand-constructed test states that didn't stamp explicit bounds
  const perfectMs = p.effectivePerfectWindowMs ?? p.spec.perfectWindowMs;
  const widthFrac = p.durationMs > 0 ? Math.max(0.1, Math.min(1, perfectMs / p.durationMs)) : 0.25;
  return { startPct: Math.max(0, 1 - widthFrac), endPct: 1 };
};

/**
 * When `effectivePerfectWindowMs` increases mid-windup (e.g. via `widenParryWindow`),
 * expand `[perfectStartPct, perfectEndPct]` backward from the final golden edge (`1.0`)
 * so active wind-up bars immediately widen their clutch golden sweet-spot.
 */
export const widenActiveParryBounds = (p: ParryState, nextPerfectMs: number): ParryState => {
  if (p.phase !== 'windup' || p.durationMs <= 0) {
    return { ...p, effectivePerfectWindowMs: nextPerfectMs };
  }
  const prevPerfectMs = Math.max(1, p.effectivePerfectWindowMs ?? p.spec.perfectWindowMs);
  if (
    nextPerfectMs <= prevPerfectMs ||
    typeof p.perfectStartPct !== 'number' ||
    typeof p.perfectEndPct !== 'number' ||
    p.perfectEndPct <= p.perfectStartPct
  ) {
    return { ...p, effectivePerfectWindowMs: nextPerfectMs };
  }
  const oldWidth = p.perfectEndPct - p.perfectStartPct;
  const ratio = nextPerfectMs / prevPerfectMs;
  const minStart = 0.10;
  const maxEnd = 1;
  const maxSpan = maxEnd - minStart;
  const targetWidth = Math.min(
    maxSpan,
    Math.max(oldWidth, oldWidth * ratio, nextPerfectMs / Math.max(1, p.durationMs))
  );
  let startPct: number;
  let endPct: number;
  if (p.perfectEndPct >= 0.99) {
    endPct = maxEnd;
    startPct = Math.max(minStart, endPct - targetWidth);
  } else {
    const customMin = 0.16;
    const customMax = 0.92;
    const clampedWidth = Math.min(customMax - customMin, targetWidth);
    const center = (p.perfectStartPct + p.perfectEndPct) / 2;
    startPct = center - clampedWidth / 2;
    endPct = center + clampedWidth / 2;
    if (startPct < customMin) {
      startPct = customMin;
      endPct = Math.min(customMax, startPct + clampedWidth);
    }
    if (endPct > customMax) {
      endPct = customMax;
      startPct = Math.max(customMin, endPct - clampedWidth);
    }
  }
  return {
    ...p,
    effectivePerfectWindowMs: nextPerfectMs,
    perfectStartPct: Math.round(startPct * 1000) / 1000,
    perfectEndPct: Math.round(endPct * 1000) / 1000,
  };
};

/** Sync an active wind-up's golden Perfect Parry bounds immediately after `nextParryWindowBonusPct` increases. */
export const syncActiveParryWindow = (d: Draft): void => {
  const p = d.parry;
  if (!p || p.phase !== 'windup') return;
  const perfectMs = effectivePerfectWindowMs(d, p.spec);
  const widened = widenActiveParryBounds(p, perfectMs);
  let warned = widened.warned;
  if (!warned && isInPerfectWindow(widened)) {
    warned = true;
    emit(d, 'parry_warn', Math.ceil(widened.msLeft / 1000), widened.spec.attackName);
  }
  d.parry = { ...widened, warned };
};

/** True while the foe's wind-up progress is inside its glowing golden Perfect Parry sweet-spot. */
export const isInPerfectWindow = (p: ParryState | null): boolean => {
  if (!p || p.phase !== 'windup' || p.durationMs <= 0) return false;
  const progress = Math.max(0, Math.min(1, 1 - p.msLeft / p.durationMs));
  const { startPct, endPct } = perfectWindowBounds(p);
  return progress >= startPct - 1e-6 && progress <= endPct + 1e-6;
};

/** Apply an unparried foe strike (wave/persistent Overshields absorb heart loss inside `hurt`). */
export const applyUnparriedStrike = (d: Draft, spec: ParrySpec): void => {
  emit(d, 'foe_strike', 1, spec.attackName);
  if (spec.penalty === 'time') {
    if (d.timeLeft !== null) {
      addTime(d, -(spec.penaltyAmount ?? getEffectiveParryRules().timePenaltySeconds));
    } else if (d.hearts !== null) {
      // Untimed / moves-only fallback: never treat seconds as lethal multi-heart damage
      hurt(d, 1, 'parry');
    }
    return;
  }
  if (spec.penalty === 'glancing') {
    if (d.hearts !== null && d.hearts > 1) {
      hurt(d, Math.min(spec.penaltyAmount ?? 1, d.hearts - 1), 'parry');
    }
    return;
  }
  if (d.hearts !== null) hurt(d, spec.penaltyAmount ?? 1, 'parry');
};

const nextAlternatedSpec = (d: Draft, spec: ParrySpec): ParrySpec => {
  if (!spec.alternateCounter) return spec;
  // Swap primary & alternate counters cleanly between wind-ups so alternating bosses
  // (All the Brains: All-Unique <-> Exact-2-Same; Chrono-Architect Zero: Exact-2-Diff <-> Same-Number)
  // always display their exact active counter in `parry.spec.counter`.
  return {
    ...spec,
    counter: spec.alternateCounter,
    alternateCounter: spec.counter,
  };
};

const syncSpecForBossEra = (d: Draft, spec: ParrySpec): ParrySpec => {
  if (!spec.alternateCounter) return spec;
  // Chrono-Architect Zero aligns its Chrono-Paradox counter to Hyper-Era (exact_diff) vs Stasis-Era (same_number)
  const uiMods = d.foe?.getUIModifiers?.();
  if (uiMods?.stasisClockFreeze !== undefined) {
    const wantStasis = Boolean(uiMods.stasisClockFreeze);
    const desiredKind = wantStasis ? 'same_number' : 'exact_diff';
    if (spec.counter.kind !== desiredKind && spec.alternateCounter.kind === desiredKind) {
      return { ...spec, counter: spec.alternateCounter, alternateCounter: spec.counter };
    }
  }
  return spec;
};

const restoreCanonicalCounter = (d: Draft, spec: ParrySpec): ParrySpec => {
  if (spec.counter.kind !== 'any') return spec;
  const canonical = resolveEffectiveParrySpec(
    d.level,
    d.level.foes[d.wave],
    d.activeChallengeModifier?.forcedCounterParry
  );
  if (!canonical || canonical.counter.kind === 'any') return spec;
  return {
    ...spec,
    counter: canonical.counter,
    ...(canonical.alternateCounter ? { alternateCounter: canonical.alternateCounter } : {}),
  };
};

const resolveTriggerableSpec = (d: Draft, rawSpec: ParrySpec): ParrySpec | null => {
  const ctx = parryAvailabilityContextOf(d);
  const restored = restoreCanonicalCounter(d, rawSpec);
  const synced = syncSpecForBossEra(d, restored);
  if (isParryCounterPossible(synced.counter, ctx)) {
    return synced;
  }
  if (synced.alternateCounter && isParryCounterPossible(synced.alternateCounter, ctx)) {
    return {
      ...synced,
      counter: synced.alternateCounter,
      alternateCounter: synced.counter,
    };
  }
  // When an enemy's signature counter is temporarily locked ONLY by pending opening dimension
  // escalation steps (and NOT by player Clarity Lens or trait banishments), telegraph a fair
  // opening Timing Parry (`any`, 1.35×/+10) instead of freezing the enemy pacifist for 24–38s.
  if (d.dimension && d.dimension.nextStepIndex < d.dimension.profile.steps.length) {
    const futureAttrs = [
      ...new Set<AttributeName>([
        ...ctx.attributes,
        ...d.dimension.profile.steps.slice(d.dimension.nextStepIndex).map(s => s.addTrait),
      ]),
    ];
    const futureCtx = { ...ctx, attributes: futureAttrs };
    if (
      isParryCounterPossible(synced.counter, futureCtx) ||
      (synced.alternateCounter !== undefined && isParryCounterPossible(synced.alternateCounter, futureCtx))
    ) {
      return { ...synced, counter: { kind: 'any' } };
    }
  }
  return null;
};

/**
 * If an active wind-up's Counter requirement becomes impossible mid-fight (e.g. Clarity Lens,
 * Trait Surge / Voltaic Storm ending, or a trait-banishing Evolution with no live Counter-Set
 * already on board), cleanly stand down to `calm` with zero strike penalty.
 */
export const reconcileActiveParryWindup = (d: Draft): boolean => {
  const p = d.parry;
  if (!p || p.phase !== 'windup' || d.status !== 'playing') return false;
  const ctx = parryAvailabilityContextOf(d);
  if (isParryCounterPossible(p.spec.counter, ctx)) return false;
  const live = d.board.filter(c => !d.replacing.includes(c.id));
  if (boardHasCounterSet(live, d.attributes, p.spec.counter, ctx.locks, canMatchLockedCurse(d))) {
    return false;
  }
  const restoredSpec = restoreCanonicalCounter(d, p.spec);
  const cd = effectiveCooldownMs(d, restoredSpec);
  d.nextParryWindowBonusPct = 0;
  d.parry = {
    ...p,
    spec: restoredSpec,
    phase: 'calm',
    msLeft: cd,
    durationMs: cd,
    perfectStartPct: undefined,
    perfectEndPct: undefined,
    warned: false,
    stallsUsed: 0,
  };
  return true;
};

/** Advance the foe's telegraph timer on every fight clock tick (pauses while frozen; loops phase overshoot for time-step additivity). */
export const tickParry = (d: Draft, ms: number): void => {
  let rem = ms;
  let guard = 0;
  while (rem > 0 && d.status === 'playing' && d.parry && guard++ < 64) {
    const p = d.parry;

    if (p.phase === 'calm') {
      if (p.msLeft > rem) {
        d.parry = { ...p, msLeft: p.msLeft - rem };
        return;
      }
      rem -= p.msLeft;
      const triggerSpec = resolveTriggerableSpec(d, p.spec);
      if (!triggerSpec) {
        // Required dimension or trait is not available right now — do NOT trigger the counter.
        if (p.msLeft !== 0) {
          d.parry = { ...p, msLeft: 0 };
        }
        return;
      }
      const perfectMs = effectivePerfectWindowMs(d, triggerSpec);
      const attackIndex = p.parries + d.fightMetrics.parriesSkipped + d.wave * 7;
      const seedBits = (d.rng ^ (triggerSpec.attackName.length * 131) ^ triggerSpec.windupMs) >>> 0;
      const { startPct, endPct } = pickPerfectWindowRange(triggerSpec.windupMs, perfectMs, seedBits, attackIndex);
      d.parry = {
        ...p,
        spec: triggerSpec,
        phase: 'windup',
        msLeft: triggerSpec.windupMs,
        durationMs: triggerSpec.windupMs,
        effectivePerfectWindowMs: perfectMs,
        perfectStartPct: startPct,
        perfectEndPct: endPct,
        warned: false,
        stallsUsed: 0,
      };
      continue;
    }

    // phase === 'windup'
    if (reconcileActiveParryWindup(d)) return;

    if (p.msLeft <= rem) {
      rem -= p.msLeft;
      d.nextParryWindowBonusPct = 0;
      d.fightMetrics.parriesSkipped += 1;
      emit(d, 'parry_skipped', 1, p.spec.attackName);
      // Defer the actual strike penalty until after `parrySkipped` rules drain so wave Shields / sacrificeDecoy absorb it in `hurt`.
      // If a huge synthetic TICK crosses two windups in one action, resolve the earlier queued strike before storing the next.
      if (d._pendingStrikeSpec) {
        const prevStrike = d._pendingStrikeSpec;
        d._pendingStrikeSpec = null;
        applyUnparriedStrike(d, prevStrike);
        if (d.status !== 'playing') return;
      }
      d._pendingStrikeSpec = p.spec;
      enqueue(d, 'parrySkipped');
      const nextSpec = nextAlternatedSpec(d, restoreCanonicalCounter(d, p.spec));
      const cd = effectiveCooldownMs(d, nextSpec);
      d.parry = {
        ...p,
        spec: nextSpec,
        phase: 'calm',
        msLeft: cd,
        durationMs: cd,
        perfectStartPct: undefined,
        perfectEndPct: undefined,
        warned: false,
        stallsUsed: 0,
      };
      continue;
    }

    const nextMs = p.msLeft - rem;
    let warned = p.warned;
    const perfectMs = effectivePerfectWindowMs(d, p.spec);
    const widened = widenActiveParryBounds(p, perfectMs);
    const nextParry: ParryState = { ...widened, msLeft: nextMs, warned };
    if (!warned && isInPerfectWindow(nextParry)) {
      warned = true;
      emit(d, 'parry_warn', Math.ceil(nextMs / 1000), p.spec.attackName);
    }
    d.parry = { ...nextParry, warned };
    return;
  }
};

export interface ParryResolution {
  kind: 'parry' | 'perfect' | 'stalled' | null;
  /** Direct multiplier applied to the countering Set (×1.35 / ×1.65 / ×2.0) */
  multiplier: number;
  /** Elevated flat base damage added BEFORE multipliers on a Counter (+10 / +20 / +30) */
  flatBonus: number;
  /** Axolotl Tidal Counter flat splash damage added BEFORE multipliers on a Counter */
  tidalCounterBonus: number;
}

/**
 * Evaluate a valid player Set against the foe's live telegraph.
 * Called inside `applyMatch` BEFORE final Set damage is calculated so a
 * Counter / Perfect Counter immediately boosts that Set's base + multiplier AND shows up in
 * the Live Multiplier Ignition breakdown!
 */
export const resolveParryOnSet = (
  d: Draft,
  matched: readonly Card[],
  auto: boolean
): ParryResolution => {
  const p = d.parry;
  if (!p || auto || p.phase !== 'windup') {
    return { kind: null, multiplier: 1, flatBonus: 0, tidalCounterBonus: 0 };
  }

  const rules = getEffectiveParryRules();
  const locks = activeLocksOf(d);
  const effectiveReq = adaptParryRequirement(p.spec.counter, d.attributes, locks, d.simplified);
  const counterHit = setMatchesCounter(matched, d.attributes, effectiveReq);
  if (!counterHit) {
    // Include `matched` cards (already pushed into `d.replacing` before `resolveParryOnSet`) while excluding stale replacing cards from prior moves.
    const matchedIds = new Set(matched.map(c => c.id));
    const preMatchBoard =
      d.replacing.length === 0
        ? d.board
        : d.board.filter(c => matchedIds.has(c.id) || !d.replacing.includes(c.id));
    if (
      effectiveReq.kind !== 'any' &&
      p.stallsUsed < rules.maxFairnessStalls &&
      !boardHasCounterSet(preMatchBoard, d.attributes, effectiveReq, locks, canMatchLockedCurse(d))
    ) {
      d.parry = {
        ...p,
        msLeft: Math.min(p.durationMs, p.msLeft + rules.fairnessStallMs),
        stallsUsed: p.stallsUsed + 1,
      };
      return { kind: 'stalled', multiplier: 1, flatBonus: 0, tidalCounterBonus: 0 };
    }
    return { kind: null, multiplier: 1, flatBonus: 0, tidalCounterBonus: 0 };
  }

  const m = mods(d);
  const queuedPerfect = Boolean(d.ruleState.__upgradeNextParryPerfect?.fired);
  if (queuedPerfect) {
    d.ruleState.__upgradeNextParryPerfect = { ...d.ruleState.__upgradeNextParryPerfect, fired: false };
  }
  syncActiveParryWindow(d);
  const liveParry = d.parry ?? p;
  const perfect = Boolean(m.upgradeParryToPerfect || queuedPerfect || isInPerfectWindow(liveParry));
  d.nextParryWindowBonusPct = 0;

  const isSpecific = effectiveReq.kind !== 'any';
  const multiplier = perfect
    ? rules.perfectParryMult
    : isSpecific
      ? rules.counterParryMult
      : rules.anyParryMult;
  const flatBonus = perfect
    ? rules.perfectParryFlat
    : isSpecific
      ? rules.counterParryFlat
      : rules.anyParryFlat;
  const bonusCoins = perfect ? rules.perfectParryCoins : rules.parryCoins;

  d.parriesLanded += 1;
  d.fightMetrics.parries += 1;
  if (perfect) {
    d.perfectParriesLanded += 1;
    d.fightMetrics.perfectParries += 1;
  }
  bumpSynergy(d, 'parries', perfect ? 2 : 1);

  const nextSpec = nextAlternatedSpec(d, restoreCanonicalCounter(d, p.spec));
  const cd = effectiveCooldownMs(d, nextSpec);
  d.parry = {
    ...p,
    spec: nextSpec,
    phase: 'calm',
    msLeft: cd,
    durationMs: cd,
    perfectStartPct: undefined,
    perfectEndPct: undefined,
    warned: false,
    stallsUsed: 0,
    parries: p.parries + 1,
    perfectParries: p.perfectParries + (perfect ? 1 : 0),
  };

  const tidalCounterBonus = hasPassive(d, 'tidal_counter') ? Math.max(0, tuning(d, 'tidalCounter.damage')) : 0;
  if (bonusCoins > 0) addCoins(d, bonusCoins);
  if (perfect && p.spec.perfectParryTimeStealSec && p.spec.perfectParryTimeStealSec > 0 && d.timeLeft !== null) {
    addTime(d, p.spec.perfectParryTimeStealSec);
  }
  emit(d, perfect ? 'perfect_parry' : 'parry', multiplier, p.spec.attackName);
  enqueue(d, 'parry', undefined, undefined, { perfect });
  return { kind: perfect ? 'perfect' : 'parry', multiplier, flatBonus, tidalCounterBonus };
};
