/**
 * Fighter passives (original 6 dual-passive fighters + 8 Brotato +/- single-root fighters).
 * Each is a deterministic behaviour hooked into the fight at fixed reducer points;
 * every number comes from `tuning`, so skill nodes reshape them cleanly.
 * The combo counter itself runs for every fighter (it feeds the HUD, Synergy Streaks,
 * and `comboReach` challenges); Sly Fox turns it into damage.
 */
import type { AttributeName, Card, Shape } from '@/types';
import { ATTRIBUTE_VALUES } from '@/utils/gameUtils';
import { getAdjacentIndices } from '@/utils/weaponEffects';
import { comboWindowFor, getScalingPassive } from '../data/passives';
import type { FightLogMathItem, PassiveId, PassiveState, RunState, ScalingPassiveId } from '../types';
import { BASE_RULES } from '../data/rules';
import {
  addCoins,
  addShields,
  applyFightMult,
  areaIndices,
  bumpSynergy,
  dealDamage,
  destroyCards,
  emit,
  empowerBoard,
  empowerSlotsByIndices,
  enqueue,
  foeMultiplier,
  GRID_COLS,
  growBoard,
  hasPassive,
  hurt,
  isCardEmber,
  kindleEmberSlots,
  mods,
  passiveTuningOf,
  powerCardBonusFor,
  pruneSimplifiedAttributes,
  recycle,
  redeal,
  reflashVeiledShells,
  scaleSlotPower,
  setFightMult,
  syncLiveSynergy,
  totalShields,
  touchable,
  tuning,
  updateCards,
  type Draft,
  type ScalingPassiveEventType,
} from './fight';
import { triggerShading } from './surge';
import { isCardHazard, isCardMarked, isCardSticky, isCardStickyOrCracked, type BountyState } from './cardPredicates';
import { allSets, countDifferentAttributes, hasAnySet, isSelectable } from './sets';

export const restingPassiveState = (): PassiveState => ({
  nineLivesLeft: 0,
  hotStreak: false,
  grudge: 0,
  zoomiesIn: 0,
  scoopIn: 0,
  tidalCounters: 0,
  cairnShatteredCount: 0,
  prismPrevDiff: 0,
  prismRung: 0,
  prismFreeNote: false,
  stampReady: false,
  stampProgress: 0,
  stormTier: 0,
  stormMsLeft: 0,
  stormSatisfied: false,
  stormAddedAttrs: [],
  stormSetsLeft: 0,
  viperCoilMult: 1,
  viperFlurryStep: 0,
  viperChainMsLeft: 0,
  hareHarmony: 0,
  hareBeatElapsedMs: 0,
  hareFermataShield: false,
  harePeakToggle: false,
  platypusBlindChain: 0,
  scalingStacks: 0,
  scalingMult: 1,
  scalingAux: 0,
  scalingAux2: 0,
});

// ─── Late-Term Scaling Passive Helpers (42 Stances, 1 Active at a Time) ──────

const hasScaling = (d: Draft, id: ScalingPassiveId): boolean => d.scalingPassive === id;

/** True when the fighter has equipped their additive 1-Max-HP Glass Cannon keystone node. */
export const hasOneHpLock = (d: Draft): boolean =>
  (mods(d).passiveTuning?.['glass.lockOneHp'] ?? 0) > 0;

const hasGlassKeystone = (d: Draft, key: string): boolean =>
  (mods(d).passiveTuning?.[key] ?? 0) > 0;

/** Strictly locks `maxHearts` and `hearts` to at most 1 whenever a 1-Max-HP keystone is active. */
export const enforceOneHpLock = (d: Draft): void => {
  if (!hasOneHpLock(d)) return;
  if (d.maxHearts !== null && d.maxHearts > 1) {
    d.maxHearts = 1;
  }
  if (d.hearts !== null && d.hearts > 1) {
    d.hearts = 1;
  }
};

const spTune = (id: ScalingPassiveId, key: string, fallback: number): number =>
  getScalingPassive(id)?.tuning?.[key] ?? fallback;

const ensureFightScaling = (d: Draft) => {
  if (!d.fightScaling) d.fightScaling = {};
  return d.fightScaling;
};

/** Per-manual-turn guard (`max 1/Set` stances keyed on `_setCtx.manualMatchNo ?? d.manualMatches` so same-turn Echoes cannot double-fire). */
const consumeOncePerSetScaling = (
  d: Draft,
  id: ScalingPassiveId,
  matchOverride?: number
): boolean => {
  const key = `__spOnce:${id}`;
  const curMatch = matchOverride ?? d._setCtx?.manualMatchNo ?? d.manualMatches;
  if (d.ruleState[key]?.matchCount === curMatch) return false;
  d.ruleState[key] = { matchCount: curMatch };
  return true;
};

/** Compound the active Scaling Passive's Axis-3 `fightMults` bucket and mirror onto `PassiveState` for HUD chips. */
const compoundScalingPassive = (
  d: Draft,
  id: ScalingPassiveId,
  opts?: { factor?: number; stacksDelta?: number; cap?: number; emitLabel?: string }
): number => {
  const def = getScalingPassive(id);
  if (!def) return 1;
  const factor = opts?.factor ?? def.tuning?.step ?? 1.15;
  const cap = opts?.cap ?? def.tuning?.cap ?? 8.0;
  const times = Math.max(1, opts?.stacksDelta ?? 1);
  const key = `scaling_passive:${id}`;
  const val = applyFightMult(d, {
    key,
    label: def.name,
    sourceRef: key,
    mode: 'multiply',
    amount: factor,
    times,
    cap,
  });
  d.passive.scalingStacks = (d.passive.scalingStacks ?? 0) + times;
  d.passive.scalingMult = val;
  if (opts?.emitLabel) emit(d, 'power_up', d.passive.scalingStacks, opts.emitLabel);
  return val;
};

/** Exact setter for stances whose stacks decay or halve on mistakes/busts/off-beat/skipped Parries. */
const setScalingPassiveStacks = (
  d: Draft,
  id: ScalingPassiveId,
  nextStacks: number,
  stepOverride?: number
): number => {
  const def = getScalingPassive(id);
  if (!def) return 1;
  const clamped = Math.max(0, Math.floor(nextStacks));
  const step = stepOverride ?? def.tuning?.step ?? 1.15;
  const cap = def.tuning?.cap ?? 8.0;
  const val = clamped <= 0 ? 1 : Math.min(cap, Math.round(Math.pow(step, clamped) * 10000) / 10000);
  const key = `scaling_passive:${id}`;
  setFightMult(d, key, val, def.name, key);
  d.passive.scalingStacks = clamped;
  d.passive.scalingMult = val;
  return val;
};

/**
 * Decay helper for stances whose stacks subtract or halve on drawbacks.
 * Clamps effective stacks to the `cap` threshold before decaying so hitting `cap`
 * plus extra triggers never makes decay a no-op, and preserves `boostStep` gains
 * on variable-step stances (`penguin_permafrost_canvas`).
 */
const decayScalingPassive = (
  d: Draft,
  id: ScalingPassiveId,
  mode: { kind: 'halve' } | { kind: 'sub'; amount: number }
): number => {
  const def = getScalingPassive(id);
  if (!def) return 1;
  const curStacks = d.passive.scalingStacks ?? 0;
  const curMult = d.passive.scalingMult ?? 1;
  if (curStacks <= 0 && curMult <= 1) return 1;
  const step = def.tuning?.step ?? 1.15;
  const cap = def.tuning?.cap ?? 8.0;
  const maxCapStacks =
    step > 1 && cap > 1 ? Math.max(1, Math.ceil(Math.log(cap) / Math.log(step) - 1e-9)) : curStacks;
  const effStacks = Math.min(curStacks, maxCapStacks);
  const nextStacks =
    mode.kind === 'halve'
      ? Math.floor(effStacks / 2)
      : Math.max(0, effStacks - mode.amount);

  if (nextStacks <= 0) {
    return setScalingPassiveStacks(d, id, 0);
  }
  if (def.tuning?.boostStep && mode.kind === 'sub') {
    const decayed = Math.max(
      1,
      Math.min(cap, Math.round((Math.min(cap, curMult) / Math.pow(step, mode.amount)) * 10000) / 10000)
    );
    const key = `scaling_passive:${id}`;
    setFightMult(d, key, decayed, def.name, key);
    d.passive.scalingStacks = nextStacks;
    d.passive.scalingMult = decayed;
    return decayed;
  }
  return setScalingPassiveStacks(d, id, nextStacks);
};

const triggerCorgiEstate = (d: Draft) => {
  if (!consumeOncePerSetScaling(d, 'corgi_royal_kennel')) return;
  const power = spTune('corgi_royal_kennel', 'allSlotPower', 2);
  empowerSlotsByIndices(
    d,
    d.board.map((_, i) => i),
    power,
    { sourceRef: 'scaling_passive:corgi_royal_kennel' }
  );
  compoundScalingPassive(d, 'corgi_royal_kennel', { emitLabel: 'Grand Estate!' });
};

const triggerArcCapacitor = (d: Draft) => {
  if (!consumeOncePerSetScaling(d, 'jellyfish_voltaic_conduit')) return;
  const add = spTune('jellyfish_voltaic_conduit', 'laserRallyAdd', 4);
  const fs = ensureFightScaling(d);
  fs.laserDamageBonus = (fs.laserDamageBonus ?? 0) + add;
  fs.rallyDamageBonus = (fs.rallyDamageBonus ?? 0) + add;
  d.refillBias = {
    bias: { forceShape: 'squiggle', count: 1 },
    scope: 'next_refill',
  };
  compoundScalingPassive(d, 'jellyfish_voltaic_conduit', { emitLabel: 'Arc Capacitor!' });
};

const triggerAshPhoenix = (d: Draft) => {
  if (!consumeOncePerSetScaling(d, 'drake_ash_phoenix')) return;
  compoundScalingPassive(d, 'drake_ash_phoenix', { emitLabel: 'Ash Phoenix!' });
  const pool = d.board
    .map((c, i) => (touchable(d, i) && isSelectable(c) && !isCardEmber(c) ? i : -1))
    .filter(i => i >= 0);
  if (pool.length > 0) kindleEmberSlots(d, [d._rng.pick(pool)], { ignoreCap: true });
};

/** Fresh state for the start of a fight (call once the run's sources are known). */
export const initPassives = (d: Draft) => {
  enforceOneHpLock(d);
  const has = (id: PassiveId) => hasPassive(d, id);
  d.passive = {
    ...restingPassiveState(),
    nineLivesLeft: has('nine_lives') ? Math.max(0, tuning(d, 'nineLives.charges')) : 0,
    zoomiesIn: has('zoomies') ? Math.max(1, tuning(d, 'zoomies.every')) : 0,
    scoopIn: has('big_scoop') ? Math.max(1, tuning(d, 'scoop.every')) : 0,
    stampReady: has('counterfeit_stamp'),
    viperCoilMult: 1,
    hareFermataShield: has('four_four_pocket') && tuning(d, 'beat.waveStartFermata') > 0,
    scalingStacks: 0,
    scalingMult: 1,
    scalingAux: hasScaling(d, 'panda_seismic_weight') ? (d.maxHearts ?? 0) : 0,
    scalingAux2: hasScaling(d, 'tabby_demolition_fervor') ? 1 : 0,
  };
  // Orange Tabby Stance I (`tabby_scar_ledger`): start with -1 Max Heart (floor 2)
  if (hasScaling(d, 'tabby_scar_ledger') && !d.ruleState.__spTabbyScarHp?.fired && d.maxHearts !== null && d.maxHearts > 2) {
    d.ruleState.__spTabbyScarHp = { fired: true };
    d.maxHearts = Math.max(2, d.maxHearts - 1);
    if (d.hearts !== null) d.hearts = Math.min(d.hearts, d.maxHearts);
  }
  enforceOneHpLock(d);
  // Wave-expiring Overshields (Panda Thick Hide per-wave Shield + Tabby Wave-1 Shield)
  // Panda Stance II (`panda_seismic_weight`): No Wave-1 Thick Hide Shield (activates from Wave 2+)
  // Level 1-2 (`Red Clover`, Hearts intro): gate Orange Tabby's Wave-1 Shield OFF so a mistake
  // genuinely costs a Heart as taught without an unexplained blue Shield chip before Passives/Shields exist.
  const thickHideWave1 = has('thick_hide') && !hasScaling(d, 'panda_seismic_weight')
    ? Math.max(0, tuning(d, 'thickHide.perWave'))
    : 0;
  const tabbyWave1 =
    has('nine_lives') && d.level.id !== '1-2'
      ? Math.max(0, tuning(d, 'nineLives.waveShield'))
      : 0;
  const waveShields = thickHideWave1 + tabbyWave1;
  d.waveShields = waveShields;

  // Bandit Raccoon: always enables Graces and grants +startGraces at fight start
  if (has('counterfeit_stamp')) {
    if (!d.features.has('graces')) {
      d.features = new Set([...d.features, 'graces']);
    }
    const extraGraces = Math.max(0, Math.round(tuning(d, 'contraband.startGraces')));
    if (extraGraces > 0) {
      const nextGraces = d.stats.graces + extraGraces;
      d.stats = { ...d.stats, graces: nextGraces, maxGraces: Math.max(d.stats.maxGraces, nextGraces) };
      d.synergy.graces = nextGraces;
      if (nextGraces > d.synergyPeak.graces) d.synergyPeak.graces = nextGraces;
      d.fightMetrics.synergy.graces = nextGraces;
      if (nextGraces > d.fightMetrics.synergyPeak.graces) d.fightMetrics.synergyPeak.graces = nextGraces;
      d.roundStats.gracesRemaining = nextGraces;
    }
  }
};

/** Called right after the opening board or wave board is dealt & foe start has run. */
export const onBoardReadyPassives = (d: Draft) => {
  enforceOneHpLock(d);
  if (hasPassive(d, 'living_monument') && tuning(d, 'cairn.waveStartCenter') > 0) {
    petrifyCenterCard(d);
  }
  if (hasPassive(d, 'chromatic_ladder')) {
    updatePrismFreeNote(d);
  }
  if (hasPassive(d, 'three_shell_finale') && tuning(d, 'mimic.waveStartShells') > 0) {
    const count = Math.max(0, Math.round(tuning(d, 'mimic.waveStartShells')));
    const maxShells = Math.min(
      Math.max(1, Math.round(tuning(d, 'mimic.shellMax') || 9)),
      Math.max(3, d.board.length - 2)
    );
    const currentShells = d.board.filter(
      (c, i) => touchable(d, i) && (c.veiled || c.veiledFlashUntilMs !== undefined)
    ).length;
    const toSpawn = Math.min(count, Math.max(0, maxShells - currentShells));
    if (toSpawn > 0) {
      const candidates = d.board
        .map((c, i) =>
          touchable(d, i) && isSelectable(c) && !isCardHazard(c) && !c.veiled && c.veiledFlashUntilMs === undefined ? i : -1
        )
        .filter(i => i >= 0);
      const chosen = d._rng.shuffle(candidates).slice(0, toSpawn);
      if (chosen.length > 0) {
        const baseFlash = tuning(d, 'mimic.shellFlashMs') || tuning(d, 'mimic.flashMs') || 2500;
        const flashMs = Math.max(3000, baseFlash) + 500 * Math.max(0, d.attributes.length - 3);
        updateCards(d, chosen, c => ({ ...c, veiled: false, veiledFlashUntilMs: d.elapsedMs + flashMs }));
        emit(d, 'shell_veil', flashMs, undefined, { slots: chosen });
      }
    }
  }
  // Cinder Drake Stance II (`drake_ash_phoenix`): start each wave with 1 safe temporary Ash Dud
  if (hasScaling(d, 'drake_ash_phoenix')) {
    const candidates = d.board
      .map((c, i) => (touchable(d, i) && isSelectable(c) && !isCardHazard(c) && !c.cairnTier ? i : -1))
      .filter(i => i >= 0);
    for (const slot of d._rng.shuffle(candidates)) {
      const beforeDuds = d.board.filter(c => c.isDud).length;
      scorchCardToTempDud(d, slot, true);
      if (d.board.filter(c => c.isDud).length > beforeDuds) break;
    }
  }
};

/** Cleanly restore any wave-scoped passive timers/traits on NEXT_WAVE. */
export const onWaveStartPassives = (d: Draft) => {
  enforceOneHpLock(d);
  d.waveShields = hasPassive(d, 'thick_hide') ? Math.max(0, tuning(d, 'thickHide.perWave')) : 0;
  if (hasScaling(d, 'viper_hydra_shedding')) {
    d.passive.scalingAux = 0;
  }
  if (hasScaling(d, 'corgi_golden_retriever')) {
    d.passive.scalingAux2 = 0;
  } else if (hasScaling(d, 'tabby_demolition_fervor')) {
    d.passive.scalingAux2 = 1; // Wave Set-1 grace before quiet-Set tax
  }

  if (d.passive.stormTier > 0 || d.passive.stormAddedAttrs.length > 0) {
    endStorm(d, { backlash: false, silent: true });
  }
  if (hasPassive(d, 'coiled_ambush')) {
    d.passive.viperFlurryStep = 0;
    d.passive.viperChainMsLeft = 0;
    d.passive.viperCoilMult = 1;
  }
  if (hasPassive(d, 'counterfeit_stamp')) {
    d.passive.stampReady = true;
    d.passive.stampProgress = 0;
  }
  if (hasPassive(d, 'chromatic_ladder')) {
    d.passive.prismPrevDiff = 0;
    d.passive.prismRung = 0;
    d.passive.prismFreeNote = false;
  }
  if (hasPassive(d, 'four_four_pocket')) {
    d.passive.hareBeatElapsedMs = 0;
    d.passive.hareHarmony = 0;
    d.passive.harePeakToggle = false;
    if (tuning(d, 'beat.waveStartFermata') > 0) {
      d.passive.hareFermataShield = true;
    }
  }
  if (hasPassive(d, 'three_shell_finale')) {
    d.passive.platypusBlindChain = 0;
  }
  // Strip any lingering timed Embers, temporary Ash/Rubble Duds, and Veiled shells across wave transitions
  if (
    d.board.some(
      c =>
        c.emberUntil !== undefined ||
        c.emberSetsLeft !== undefined ||
        c.ashSetsLeft !== undefined ||
        c.ashUntil !== undefined ||
        c.veiled ||
        c.veiledFlashUntilMs !== undefined
    )
  ) {
    d.board = d.board.map(c => {
      const isTempDud = c.ashSetsLeft !== undefined || c.ashUntil !== undefined;
      return {
        ...c,
        ...(isTempDud ? { isDud: false } : {}),
        emberUntil: undefined,
        emberSetsLeft: undefined,
        ashSetsLeft: undefined,
        ashUntil: undefined,
        veiled: false,
        veiledFlashUntilMs: undefined,
      };
    });
  }
  delete d.ruleState.__stormMoveRefunds;
  delete d.ruleState.__viperMoveRefunds;
  delete d.ruleState.__shellChainSavedThisWave;
  delete d.ruleState.__monkeyThirdEchoThisWave;
};

/** Safely disarm active lethal countdowns when a foe is KO'd or stage ends (zero unfair backlash!). */
export const onFoeOrStageEndPassives = (d: Draft) => {
  if (d.passive.viperFlurryStep > 0) {
    d.passive.viperFlurryStep = 0;
    d.passive.viperChainMsLeft = 0;
    d.passive.viperCoilMult = 1;
  }
  if (d.passive.stormTier > 0) {
    endStorm(d, { backlash: false, silent: true });
  }
};

// ─── Combo & Hot Streak ─────────────────────────────────────────────────────

const comboSteps = (d: Draft) => Math.max(0, d.combo - 1);

const noteCombo = (d: Draft, prevSteps: number) => {
  d.maxCombo = Math.max(d.maxCombo, d.combo);
  d.fightMetrics.maxCombo = Math.max(d.fightMetrics.maxCombo, d.combo);
  syncLiveSynergy(d);
  if (d.combo > 1) emit(d, 'combo', d.combo);
  const maxSteps = Math.max(1, tuning(d, 'combo.max'));
  const curSteps = comboSteps(d);
  if (
    hasPassive(d, 'hot_streak') &&
    !d.passive.hotStreak &&
    Math.floor(curSteps / maxSteps) > Math.floor(prevSteps / maxSteps)
  ) {
    d.passive.hotStreak = true;
    emit(d, 'hot_streak');
  }
};

export const comboWindowMs = (d: Draft) =>
  Math.max(2500, comboWindowFor(tuning(d, 'combo.windowMs'), d.attributes.length));

/** A Set extends the chain if it lands inside the window, else starts a new one. */
export const advanceCombo = (d: Draft) => {
  const prevCombo = d.combo;
  const prevSteps = comboSteps(d);
  const continued = d.combo > 0 && d.elapsedMs - d.lastMatchAtMs <= comboWindowMs(d);
  d.combo = continued ? d.combo + 1 : 1;
  if (!continued && prevCombo >= 2 && hasScaling(d, 'fox_afterburner') && (d.passive.scalingStacks ?? 0) > 0) {
    decayScalingPassive(d, 'fox_afterburner', { kind: 'halve' });
  }
  noteCombo(d, d.combo === 1 ? 0 : prevSteps);
};

export const addComboSteps = (d: Draft, n: number) => {
  if (n <= 0) return;
  const prevSteps = comboSteps(d);
  d.combo = Math.max(1, d.combo) + n;
  d.bonusCombo = (d.bonusCombo ?? 0) + n;
  noteCombo(d, prevSteps);
};

export const decayCombo = (d: Draft) => {
  if (d.combo > 0 && d.elapsedMs - d.lastMatchAtMs > comboWindowMs(d)) {
    const prevCombo = d.combo;
    d.combo = 0;
    d.bonusCombo = 0;
    if (prevCombo >= 2 && hasScaling(d, 'fox_afterburner') && (d.passive.scalingStacks ?? 0) > 0) {
      decayScalingPassive(d, 'fox_afterburner', { kind: 'halve' });
    }
    syncLiveSynergy(d);
  }
};

/** Hot Streak: returns the flat base bonus (+10/+16) AND multiplier (×1.35+) for this manual match, and disarms it. */
export const consumeHotStreak = (d: Draft): { mult: number; flat: number } => {
  if (!d.passive.hotStreak) return { mult: 1, flat: 0 };
  d.passive.hotStreak = false;
  d.ruleState.__glassHotStreakMatch = { matchCount: d.matches };
  let mult = Math.max(1, tuning(d, 'hotStreak.multiplier') || 1.35);
  if (hasScaling(d, 'fox_afterburner')) {
    const stacks = d.passive.scalingStacks ?? 0;
    const extra = Math.min(spTune('fox_afterburner', 'hotStreakCap', 1.5), stacks * spTune('fox_afterburner', 'hotStreakStep', 0.15));
    mult = Math.round((mult + extra) * 100) / 100;
    compoundScalingPassive(d, 'fox_afterburner', { emitLabel: 'Overclock!' });
  }
  return {
    mult,
    flat: Math.max(0, tuning(d, 'hotStreak.damage') || 0),
  };
};

// ─── Set scoring (original 6) ───────────────────────────────────────────────

export const BASE_PATIENCE_MS = 5000;
export const MIN_PATIENCE_MS = 2500;

/** Shared pure Patience window computation (5000ms base, floor 2500ms). */
export const patientWindowMsForMods = (
  pt: Readonly<Partial<Record<string, number>>> | undefined,
  traits: number
): number => {
  const directDelta = pt?.['patience.windowMs'] ?? 0;
  const legacyPerTraitDelta = pt?.['patience.msPerTrait'] ?? 0;
  return Math.max(MIN_PATIENCE_MS, BASE_PATIENCE_MS + directDelta + legacyPerTraitDelta * traits);
};

/**
 * Unified Patience / Slow-Set window (5000ms base, shortened by Penguin skills, floor 2500ms).
 * Shared across `C.patient`, `timeSinceLastSetAtLeast`, `patient_sets`, and `fightMetrics.patientSets`.
 */
export const patientWindowMs = (d: Draft): number => patientWindowMsForMods(mods(d).passiveTuning, d.attributes.length);

/** Flat damage the original passives add to the Set being scored (Scrappy, Combo, Grudge, Patience). */
export const passiveSetDamageBreakdown = (
  d: Draft,
  sinceLastMs: number,
  opts?: { auto?: boolean }
): { bonus: number; items: FightLogMathItem[] } => {
  let bonus = 0;
  const items: FightLogMathItem[] = [];
  if (hasPassive(d, 'scrappy') && d.hearts !== null && d.maxHearts !== null) {
    // Orange Tabby Stance III (`tabby_cataclysm_purr`): Scrappy flat sleeps above half Hearts
    const scrappySleeps = hasScaling(d, 'tabby_cataclysm_purr') && d.hearts > d.maxHearts / 2;
    const base = scrappySleeps ? 0 : tuning(d, 'scrappy.base');
    const missing = Math.max(0, d.maxHearts - d.hearts);
    const perHeart = scrappySleeps ? 0 : tuning(d, 'scrappy.perHeart');
    const add = base + missing * perHeart;
    if (add !== 0) {
      bonus += add;
      const note =
        base > 0 && missing > 0
          ? `+${base} base + ${missing} missing heart${missing === 1 ? '' : 's'}`
          : missing > 0
            ? `${missing} missing heart${missing === 1 ? '' : 's'}`
            : 'feral baseline bonus';
      items.push({ label: 'Scrappy', amount: add, note, scalingTier: 'base' });
    }
  }
  if (hasPassive(d, 'combo')) {
    const steps = Math.min(comboSteps(d), tuning(d, 'combo.max'));
    const perStep = tuning(d, 'combo.perStep');
    const add = steps * perStep;
    if (add !== 0) {
      bonus += add;
      items.push({ label: 'Combo', amount: add, note: `${steps}-match speed streak`, scalingTier: 'base' });
    }
  } else if ((d.bonusCombo ?? 0) > 0) {
    const steps = Math.min(d.bonusCombo!, tuning(d, 'combo.max'));
    if (steps > 0) {
      bonus += steps;
      items.push({ label: 'Combo', amount: steps, note: `${steps} bonus Combo step${steps === 1 ? '' : 's'}`, scalingTier: 'base' });
    }
  }
  if (!opts?.auto && !d._setCtx?.isEcho && hasPassive(d, 'grudge') && d.passive.grudge > 0) {
    const count = d.passive.grudge;
    // Panda Stance III (`panda_zen_counterweight`): Grudge gives +0.30× mult instead of flat damage
    const release = hasScaling(d, 'panda_zen_counterweight') ? 0 : count * tuning(d, 'grudge.damage');
    emit(d, 'grudge_release', release);
    d.passive.grudge = 0;
    if (d._setCtx) d._setCtx.grudgeReleased = count;
    enqueue(d, 'grudgeRelease');
    bonus += release;
    if (release !== 0) {
      items.push({ label: 'Grudge release', amount: release, note: `${count} stored mistake${count === 1 ? '' : 's'}`, scalingTier: 'base' });
    }
  }
  if (hasPassive(d, 'patience') && sinceLastMs >= patientWindowMs(d) && !hasScaling(d, 'penguin_aurora_refraction')) {
    const p = tuning(d, 'patience.damage');
    emit(d, 'patience', p);
    bonus += p;
    if (p !== 0) {
      items.push({ label: 'Patience', amount: p, note: 'slow careful match bonus', scalingTier: 'base' });
    }
  }
  return { bonus, items };
};

export const passiveSetDamage = (d: Draft, sinceLastMs: number): number => passiveSetDamageBreakdown(d, sinceLastMs).bonus;

// ─── 8 Brotato Fighter Helpers ──────────────────────────────────────────────

/** Cairn Turtle: maximum reachable Cairn tier (3 base, 4 with Tall Monolith). */
export const cairnMaxTier = (d: Draft): 1 | 2 | 3 | 4 =>
  Math.min(4, Math.max(2, Math.round(tuning(d, 'cairn.maxTier') || 3))) as 1 | 2 | 3 | 4;

const cairnBountyScale = (d: Draft): number =>
  hasScaling(d, 'cairn_tectonic_heirloom')
    ? 1 + Math.min(spTune('cairn_tectonic_heirloom', 'bountyPctCap', 2.1), (d.passive.scalingStacks ?? 0) * spTune('cairn_tectonic_heirloom', 'bountyPctStep', 0.35))
    : 1;

const cairnMaxCountOf = (d: Draft): number =>
  Math.max(1, Math.round(tuning(d, 'cairn.maxCount') || 2)) +
  (hasScaling(d, 'cairn_avalanche_quarry')
    ? Math.min(spTune('cairn_avalanche_quarry', 'maxExtraCairns', 2), d.passive.scalingStacks ?? 0)
    : 0);

/** Cairn Turtle: petrify the board's center-most selectable card (Mossy Base wave start). */
const petrifyCenterCard = (d: Draft): boolean => {
  const maxCount = cairnMaxCountOf(d);
  const liveCairns = d.board.filter((c, i) => (touchable(d, i) || isCardSticky(c)) && (c.cairnTier ?? 0) > 0).length;
  if (liveCairns >= maxCount) return false;
  const rows = Math.max(1, Math.ceil(d.board.length / GRID_COLS));
  const midRow = (rows - 1) / 2;
  const candidates = d.board
    .map((c, i) => ({ c, i }))
    .filter(x => touchable(d, x.i) && isSelectable(x.c) && !x.c.cairnTier && !x.c.snare)
    .sort((a, b) => {
      const ca = Math.abs((a.i % GRID_COLS) - 1);
      const cb = Math.abs((b.i % GRID_COLS) - 1);
      if (ca !== cb) return ca - cb;
      const ra = Math.abs(Math.floor(a.i / GRID_COLS) - midRow);
      const rb = Math.abs(Math.floor(b.i / GRID_COLS) - midRow);
      return ra - rb || a.i - b.i;
    });
  if (candidates.length === 0) return false;
  const slot = candidates[0].i;
  const baseBounty = Math.max(4, Math.round((tuning(d, 'cairn.baseBounty') || 14) * cairnBountyScale(d)));
  const erosion = Math.max(1, Math.round(tuning(d, 'cairn.erosionSets') || 2));
  updateCards(d, [slot], c => ({
    ...c,
    health: 2,
    wasSticky: undefined,
    cairnTier: 1,
    bounty: (c.bounty ?? 0) + baseBounty,
    cairnErosion: erosion,
    selected: false,
  }));
  if (hasScaling(d, 'cairn_avalanche_quarry')) {
    d.passive.scalingAux = d.board.filter((c, i) => touchable(d, i) && (c.cairnTier ?? 0) > 0).length;
  }
  bumpSynergy(d, 'sticky', 1);
  bumpSynergy(d, 'marks', 1);
  emit(d, 'cairn_petrify', 1, 'Cairn T1', { slots: [slot] });
  return true;
};

/** Cairn Turtle: rule effect `chiselCairns(amount, resetErosion)` across all live Cairns on board. */
export const chiselAllCairns = (d: Draft, amount: number, resetErosion = false): boolean => {
  const slots = d.board
    .map((c, i) => (touchable(d, i) && (c.cairnTier ?? 0) > 0 ? i : -1))
    .filter(i => i >= 0);
  if (slots.length === 0) return false;
  const maxTier = cairnMaxTier(d);
  const stepBounty = Math.max(0, Math.round((tuning(d, 'cairn.stepBounty') || 16) * cairnBountyScale(d)));
  const stepPower = Math.max(0, Math.round(tuning(d, 'cairn.stepPower') || 4));
  const erosion = Math.max(1, Math.round(tuning(d, 'cairn.erosionSets') || 2));
  let chiseledAny = false;
  updateCards(d, slots, c => {
    const curTier = c.cairnTier ?? 1;
    const nextTier = Math.min(maxTier, curTier + Math.max(0, Math.round(amount))) as 1 | 2 | 3 | 4;
    const delta = nextTier - curTier;
    if (delta > 0) chiseledAny = true;
    const isCapstone = nextTier >= maxTier;
    return {
      ...c,
      cairnTier: nextTier,
      ...(delta > 0
        ? {
            bounty: (c.bounty ?? 0) + delta * stepBounty,
            bonusPoints: (c.bonusPoints ?? 0) + delta * stepPower,
            health: isCapstone ? undefined : Math.max(c.health ?? 1, 2),
            wasSticky: isCapstone ? true : undefined,
          }
        : {}),
      ...(resetErosion || delta > 0 ? { cairnErosion: erosion } : {}),
    };
  });
  if (chiseledAny) {
    if (hasScaling(d, 'cairn_bedrock_foundation')) {
      const crossSlots = [...new Set(slots.flatMap(s => [s, ...getAdjacentIndices(s, d.board.length)]))];
      empowerSlotsByIndices(d, crossSlots, spTune('cairn_bedrock_foundation', 'crossSlotPower', 2), {
        sourceRef: 'scaling_passive:cairn_bedrock_foundation',
      });
      if (consumeOncePerSetScaling(d, 'cairn_bedrock_foundation')) {
        compoundScalingPassive(d, 'cairn_bedrock_foundation', { emitLabel: 'Bedrock!' });
      }
    }
    bumpSynergy(d, 'sticky', slots.length);
    bumpSynergy(d, 'marks', slots.length);
    emit(d, 'cairn_chisel', amount, undefined, { slots });
    enqueue(d, 'cairnChiseled');
  }
  return chiseledAny || resetErosion;
};

/** Cinder Drake: true when an Ember is currently in its White-Hot window. */
export const isCardWhiteHotEmber = (c: Card, d: Pick<Draft, 'elapsedMs' | 'passives' | 'skillNodes' | 'weapons' | 'weaponEvolutions' | 'growth' | 'board' | 'blankEvolutionRules'>): boolean => {
  if (c.emberUntil !== undefined) {
    const raw = '_mods' in d ? tuning(d as Draft, 'ember.whiteHotMs') : passiveTuningOf(d as RunState, 'ember.whiteHotMs');
    const whMs = Math.max(1000, raw || 2500);
    return c.emberUntil - d.elapsedMs <= whMs;
  }
  return c.emberSetsLeft === 1;
};

/** Cinder Drake: freeze/extend all live Ember timers by `ms` (`freezeEmbers` rule effect). */
export const freezeAllEmbers = (d: Draft, ms: number): boolean => {
  if (ms <= 0) return false;
  const slots = d.board
    .map((c, i) => (touchable(d, i) && isCardEmber(c) ? i : -1))
    .filter(i => i >= 0);
  if (slots.length === 0) return false;
  updateCards(d, slots, c => ({
    ...c,
    ...(c.emberUntil !== undefined ? { emberUntil: c.emberUntil + ms } : {}),
    ...(c.emberSetsLeft !== undefined ? { emberSetsLeft: Math.min(3, c.emberSetsLeft + 1) } : {}),
  }));
  emit(d, 'freeze', ms, 'Embers Held!', { slots });
  return true;
};

/** Turn an expired Ember or crumbled Cairn into a temporary 1-Set Dud (hard-capped at 2 Ash Duds). */
const scorchCardToTempDud = (d: Draft, slot: number, isEmberOverflowDamage: boolean) => {
  const c = d.board[slot];
  if (!c) return;
  const liveAshDudSlots = d.board
    .map((x, i) => (i !== slot && x.isDud && (x.ashSetsLeft !== undefined || x.ashUntil !== undefined) ? i : -1))
    .filter(i => i >= 0);
  if (liveAshDudSlots.length >= 2) {
    // Hard deadlock cap: clear expired ember/cairn cleanly instead of creating a 3rd dud.
    // For expired Embers, refresh existing Ash Duds' clog timer instead of dealing uncapped heart-drain!
    updateCards(d, [slot], card => ({
      ...card,
      emberUntil: undefined,
      emberSetsLeft: undefined,
      cairnTier: undefined,
      cairnErosion: undefined,
      bounty: undefined,
      health: undefined,
      wasSticky: undefined,
    }));
    if (isEmberOverflowDamage) {
      updateCards(d, liveAshDudSlots, card => ({
        ...card,
        ...(card.ashUntil !== undefined ? { ashUntil: Math.max(card.ashUntil, d.elapsedMs + 6000) } : {}),
        ...(card.ashSetsLeft !== undefined ? { ashSetsLeft: Math.max(card.ashSetsLeft, 1) } : {}),
      }));
      emit(d, 'ember_ash', undefined, 'Ash Clog', { slots: [slot] });
    } else {
      emit(d, 'cairn_crumble', undefined, 'Crumbled', { slots: [slot] });
    }
    return;
  }

  const nextBoard = d.board.map((card, i) =>
    i === slot
      ? {
          ...card,
          emberUntil: undefined,
          emberSetsLeft: undefined,
          cairnTier: undefined,
          cairnErosion: undefined,
          bounty: undefined,
          health: undefined,
          wasSticky: undefined,
          isDud: true,
          ashSetsLeft: 1,
          ashUntil: d.elapsedMs + 6000,
        }
      : card
  );
  // Deadlock guarantee: only commit the temporary dud if at least 1 valid Set remains
  if (hasAnySet(nextBoard, d.attributes)) {
    d.board = nextBoard;
    emit(d, isEmberOverflowDamage ? 'ember_ash' : 'cairn_crumble', undefined, isEmberOverflowDamage ? 'Ash Dud' : 'Rubble', { slots: [slot] });
  } else {
    updateCards(d, [slot], card => ({
      ...card,
      emberUntil: undefined,
      emberSetsLeft: undefined,
      cairnTier: undefined,
      cairnErosion: undefined,
      bounty: undefined,
      health: undefined,
      wasSticky: undefined,
    }));
    emit(d, isEmberOverflowDamage ? 'ember_ash' : 'cairn_crumble', undefined, undefined, { slots: [slot] });
  }
};

/** Prism Frog: recompute Free Note safeguard (true when every valid Set on board matches `prismPrevDiff`). */
export const updatePrismFreeNote = (d: Draft) => {
  if (!hasPassive(d, 'chromatic_ladder') || d.passive.prismPrevDiff <= 0) {
    d.passive.prismFreeNote = false;
    return;
  }
  const available = d.board.filter(c => isSelectable(c) && !d.replacing.includes(c.id));
  const sets = allSets(available, d.attributes);
  d.passive.prismFreeNote =
    sets.length > 0 && sets.every(set => countDifferentAttributes(set, d.attributes) === d.passive.prismPrevDiff);
};

/** Mimic Octopus: check whether a card carries any special bonus/tag (avoids Plain Tell ×0.80 tax). */
export const isCardSpecialForMimic = (c: Card | undefined, bounty?: BountyState | null): boolean => {
  if (!c) return false;
  return Boolean(
    c.holo ||
      (c.bonusPoints ?? 0) > 0 ||
      (c.bonusMoney ?? 0) > 0 ||
      c.isWild ||
      c.veiled ||
      isCardMarked(c, bounty) ||
      isCardStickyOrCracked(c) ||
      isCardHazard(c) ||
      c.twinOf !== undefined ||
      c.decoyOf !== undefined ||
      c.fogFlipAt !== undefined ||
      c.fogBonus !== undefined ||
      c.rusted ||
      c.thawed
  );
};

/**
 * Crafty Platypus: enforce the veiled shell cap (`shellMax`, clamped to `board.length - 2` min 3)
 * without forcing face-up-only Sets — veiled cards stay selectable (`isSelectable` is true, so
 * `hasAnySet(board, attrs)` already prevents softlock) and skipped shells pile up for 3-at-a-time sweeps.
 */
export const enforceMimicFaceUpSet = (d: Draft): void => {
  if (!hasPassive(d, 'three_shell_finale')) return;
  const maxShells = Math.min(
    Math.max(1, Math.round(tuning(d, 'mimic.shellMax') || 9)),
    Math.max(3, d.board.length - 2)
  );
  while (true) {
    const veiledIndices = d.board
      .map((c, i) => (c.veiled && !d.replacing.includes(c.id) ? i : -1))
      .filter(i => i >= 0);
    if (veiledIndices.length <= maxShells) return;
    const oldest = veiledIndices[0];
    updateCards(d, [oldest], c => ({ ...c, veiled: false, veiledFlashUntilMs: undefined }));
    emit(d, 'shell_peek', undefined, 'Auto-Lift', { slots: [oldest] });
  }
};

/** Crafty Platypus: Free Peek action (`PEEK_SHELL`) — flips a veiled card face-up cleanly (with Grand Prestige decay / Shell Mirage 2s cost). */
export const peekVeiledShell = (d: Draft, cardId: string): boolean => {
  const idx = d.board.findIndex(c => c.id === cardId && c.veiled);
  if (idx < 0) return false;
  updateCards(d, [idx], c => ({ ...c, veiled: false, veiledFlashUntilMs: undefined }));
  if (hasScaling(d, 'octopus_grand_prestige') && (d.passive.scalingStacks ?? 0) > 0) {
    decayScalingPassive(d, 'octopus_grand_prestige', { kind: 'sub', amount: 1 });
  }
  if (hasScaling(d, 'octopus_ink_mirror')) {
    const costSec = Math.max(0, spTune('octopus_ink_mirror', 'peekCostSec', 2));
    if (d.timeLeft !== null && costSec > 0) {
      d.timeLeft = Math.max(0, d.timeLeft - costSec);
    } else if (d.movesLeft !== null && d.movesLeft > 0) {
      d.movesLeft = Math.max(0, d.movesLeft - 1);
    }
  }
  emit(d, 'shell_peek', undefined, 'Peek', { slots: [idx] });
  return true;
};

/** Crafty Platypus: rule effect `revealShells(ms, bonusPower)` — X-rays all Veiled shells without breaking blind bonus. */
export const revealAllShells = (d: Draft, ms: number, bonusPower = 0): boolean => {
  if (ms <= 0) return false;
  const slots = d.board
    .map((c, i) => (touchable(d, i) && c.veiled ? i : -1))
    .filter(i => i >= 0);
  if (slots.length === 0) return false;
  const until = d.elapsedMs + ms;
  updateCards(d, slots, c => ({
    ...c,
    veiledFlashUntilMs: Math.max(c.veiledFlashUntilMs ?? 0, until),
    ...(bonusPower > 0 ? { bonusPoints: (c.bonusPoints ?? 0) + bonusPower } : {}),
  }));
  if (bonusPower > 0) bumpSynergy(d, 'board_power', bonusPower * slots.length);
  emit(d, 'shell_peek', ms, 'X-Ray!', { slots });
  return true;
};

/** Crafty Platypus: spawn `refillShellCount` (base 1; 2 with Triple Sweep) previewing Shells on newly refilled slots after a manual match. */
export const onRefillPassives = (d: Draft, refilledSlots: readonly number[], scope?: string) => {
  enforceOneHpLock(d);
  if (hasPassive(d, 'three_shell_finale') && (scope === 'matched_slots' || scope === 'general')) {
    const maxShells = Math.min(
      Math.max(1, Math.round(tuning(d, 'mimic.shellMax') || 9)),
      Math.max(3, d.board.length - 2)
    );
    const refillCount = Math.max(1, Math.round(tuning(d, 'mimic.refillShellCount') || 1));
    const currentShells = d.board.filter(
      (c, i) => touchable(d, i) && (c.veiled || c.veiledFlashUntilMs !== undefined)
    ).length;
    const slotsToSpawn = Math.min(refillCount, Math.max(0, maxShells - currentShells));
    if (slotsToSpawn > 0) {
      const candidates = refilledSlots.filter(i => {
        const c = d.board[i];
        return c && touchable(d, i) && isSelectable(c) && !isCardHazard(c) && !c.veiled && c.veiledFlashUntilMs === undefined;
      });
      if (candidates.length > 0) {
        const chosen = d._rng.shuffle(candidates).slice(0, slotsToSpawn);
        const baseFlash = tuning(d, 'mimic.shellFlashMs') || tuning(d, 'mimic.flashMs') || 2500;
        const flashMs = Math.max(1000, baseFlash) + 500 * Math.max(0, d.attributes.length - 3);
        updateCards(d, chosen, c => ({ ...c, veiled: false, veiledFlashUntilMs: d.elapsedMs + flashMs }));
        emit(d, 'shell_veil', flashMs, undefined, { slots: chosen });
      }
    }
    enforceMimicFaceUpSet(d);
  }
  if (hasPassive(d, 'chromatic_ladder')) {
    updatePrismFreeNote(d);
  }
};

// ─── Storm Jellyfish (Voltaic Storm) ────────────────────────────────────────

const STORM_TRAIT_ORDER: readonly AttributeName[] = ['number', 'shading', 'background', 'shape', 'color'];

/** Assign random values of `attr` across board cards while guaranteeing >= 1 valid Set. */
const populateStormTraitOnBoard = (d: Draft, attr: AttributeName) => {
  const values = ATTRIBUTE_VALUES[attr] as readonly (string | number)[];
  const base = d.board;
  for (let attempt = 0; attempt < 20; attempt++) {
    d.board = base.map(c => ({ ...c, [attr]: d._rng.pick(values) }) as Card);
    if (hasAnySet(d.board, d.attributes)) return;
  }
  // Fallback: force a valid Set from previous attributes to share one value on `attr`
  const prevAttrs = d.attributes.filter(a => a !== attr);
  const sets = allSets(base.filter(isSelectable), prevAttrs);
  if (sets.length === 0) return;
  const ids = new Set(d._rng.pick(sets).map(c => c.id));
  const shared = d._rng.pick(values);
  d.board = d.board.map(c => (ids.has(c.id) ? ({ ...c, [attr]: shared } as Card) : c));
};

const injectNextStormTrait = (d: Draft): AttributeName | null => {
  const nextAttr = STORM_TRAIT_ORDER.find(a => !d.attributes.includes(a));
  if (!nextAttr) return null;
  d.attributes = [...d.attributes, nextAttr];
  d.passive.stormAddedAttrs = [...d.passive.stormAddedAttrs, nextAttr];
  populateStormTraitOnBoard(d, nextAttr);
  if (nextAttr === 'shading') bumpSynergy(d, 'shading', 1);
  reflashVeiledShells(d, 1500);
  return nextAttr;
};

/** End Storm Jellyfish's Voltaic Storm, cleanly restoring `d.attributes` and applying backlash if unsatisfied. */
export const endStorm = (d: Draft, opts: { backlash: boolean; silent?: boolean }): void => {
  const prevTier = d.passive.stormTier;
  const added = [...(d.passive.stormAddedAttrs ?? [])];
  if (added.length > 0) {
    const keepShading =
      d.level.rules.attributes.includes('shading') ||
      Boolean(d.surge?.active) ||
      (d.shadingOverrideUntilMs !== undefined && d.elapsedMs < d.shadingOverrideUntilMs);
    const toRemove = added.filter(a => !d.level.rules.attributes.includes(a) && !(a === 'shading' && keepShading));
    if (toRemove.length > 0) {
      d.attributes = d.attributes.filter(a => !toRemove.includes(a));
      d.board = d.board.map(c => {
        let next = c;
        if (toRemove.includes('shading') && next.shading !== 'solid') {
          next = { ...next, shading: 'solid' };
        }
        if (toRemove.includes('background') && next.background !== 'white') {
          next = { ...next, background: 'white' };
        }
        if (toRemove.includes('number') && next.number !== 1) {
          next = { ...next, number: 1 };
        }
        return next;
      });
      pruneSimplifiedAttributes(d, toRemove);
      reflashVeiledShells(d, 1500);
    }
  }
  d.passive.stormTier = 0;
  d.passive.stormMsLeft = 0;
  d.passive.stormSatisfied = false;
  d.passive.stormAddedAttrs = [];
  d.passive.stormSetsLeft = 0;

  if (opts.silent || prevTier === 0) return;

  if (opts.backlash) {
    const hearts = hasScaling(d, 'jellyfish_tempest_conductor')
      ? spTune('jellyfish_tempest_conductor', 'backlashHearts', 2)
      : 1;
    emit(d, 'storm_backlash', hearts, hearts > 1 ? `Lightning Backlash −${hearts}♥!` : 'Lightning Backlash!');
    hurt(d, hearts);
  } else {
    d._lastEndedStormTier = prevTier;
    if (hasScaling(d, 'jellyfish_tempest_conductor')) {
      const addMs = spTune('jellyfish_tempest_conductor', 'stormAddMs', 2000);
      const capMs = spTune('jellyfish_tempest_conductor', 'stormAddCapMs', 8000);
      d.passive.scalingAux = Math.min(capMs, (d.passive.scalingAux ?? 0) + addMs);
      compoundScalingPassive(d, 'jellyfish_tempest_conductor', { emitLabel: 'Monsoon!' });
    }
    emit(d, 'storm_end', prevTier, prevTier === 2 ? 'Supercell Clear!' : 'Storm Clear!');
    enqueue(d, 'stormChanged', undefined, undefined, { stormPhase: 'end' });
  }
};

/** Rule effect `extendStorm(ms, satisfy?)`. */
export const extendActiveStorm = (d: Draft, ms: number, satisfy = false): boolean => {
  if (d.passive.stormTier === 0 || ms <= 0) return false;
  const maxMs = Math.max(10000, tuning(d, 'storm.maxTimerMs') || 20000);
  d.passive.stormMsLeft = Math.min(maxMs, d.passive.stormMsLeft + ms);
  if (satisfy && !d.passive.stormSatisfied) {
    d.passive.stormSatisfied = true;
    emit(d, 'storm_satisfied', d.passive.stormTier, 'Storm Safe!');
    enqueue(d, 'stormChanged', undefined, undefined, { stormPhase: 'satisfied' });
  }
  return true;
};

// ─── Snap Viper & March Hare Helpers ────────────────────────────────────────

/** Rule effect `extendViperChain(ms)`. */
export const extendActiveViperChain = (d: Draft, ms: number): boolean => {
  if (d.passive.viperFlurryStep === 0 || ms <= 0) return false;
  d.passive.viperChainMsLeft += ms;
  return true;
};

/** Pure March Hare trait-scaled `[minMs, maxMs]` Beat Pocket window computation. */
export const beatPocketForValues = (
  baseMin: number,
  baseMax: number,
  traits: number,
  narrowPct = 0
): { minMs: number; maxMs: number } => {
  const base =
    traits <= 2
      ? { minMs: Math.max(1000, baseMin - 400), maxMs: Math.max(2500, baseMax - 400) }
      : traits === 3
        ? { minMs: Math.max(1200, baseMin), maxMs: Math.max(2800, baseMax) }
        : traits === 4
          ? { minMs: Math.max(1400, baseMin + 400), maxMs: Math.max(3200, baseMax + 900) }
          : { minMs: Math.max(1600, baseMin + 800), maxMs: Math.max(3600, baseMax + 1800) };
  if (narrowPct <= 0) return base;
  const clamped = Math.min(0.6, narrowPct);
  const mid = (base.minMs + base.maxMs) / 2;
  const half = ((base.maxMs - base.minMs) * (1 - clamped)) / 2;
  return { minMs: Math.round(mid - half), maxMs: Math.round(mid + half) };
};

/** March Hare: trait-scaled `[minMs, maxMs]` Beat Pocket window (narrowed 25% by Conductor's Encore). */
export const beatPocketFor = (d: Draft): { minMs: number; maxMs: number } =>
  beatPocketForValues(
    tuning(d, 'beat.minMs') || 2200,
    tuning(d, 'beat.maxMs') || 4400,
    d.attributes.length,
    hasScaling(d, 'hare_fermata_overture') ? spTune('hare_fermata_overture', 'pocketNarrowPct', 0.25) : 0
  );

/** Pure March Hare max Harmony cap (5 base, expanded up to 10 by Grand Crescendo). */
export const hareMaxHarmonyForValues = (
  baseMaxStacks: number,
  scalingPassive: ScalingPassiveId | null | undefined,
  scalingStacks: number
): number => {
  const baseMax = Math.max(1, Math.round(baseMaxStacks || 5));
  if (scalingPassive !== 'hare_symphonic_crescendo') return baseMax;
  const cap = spTune('hare_symphonic_crescendo', 'maxHarmonyCap', 10);
  return Math.min(Math.max(cap, baseMax), baseMax + Math.max(0, Math.round(scalingStacks)));
};

/** Live March Hare max Harmony cap for both engine `Draft` and HUD `RunState`. */
export const hareMaxHarmonyOf = (state: Draft | RunState): number => {
  const baseMax = '_mods' in state ? tuning(state, 'beat.maxStacks') : passiveTuningOf(state, 'beat.maxStacks');
  return hareMaxHarmonyForValues(baseMax, state.scalingPassive, state.passive.scalingStacks ?? 0);
};

/** Rule effect `addHarmony(amount)`. */
export const addHareHarmony = (d: Draft, amount: number): boolean => {
  if (amount <= 0) return false;
  const maxStacks = hareMaxHarmonyOf(d);
  const next = Math.min(maxStacks, d.passive.hareHarmony + Math.round(amount));
  if (next === d.passive.hareHarmony) return false;
  d.passive.hareHarmony = next;
  return true;
};

// ─── Unified Per-Set Evaluation for the 8 New Brotato Fighters ──────────────

export interface PassiveSetEvalInput {
  matched: Card[];
  slots: number[];
  diffCount: number;
  rainbow: boolean;
  graceUsed: boolean;
  auto: boolean;
  contraband: boolean;
  hinted: boolean;
  sameShape: boolean;
  setShape: Shape | null;
  parryKind: 'parry' | 'perfect' | 'stalled' | null;
  surgeMult: number;
  hadEmbersBeforeSet: boolean;
  prismFreeNoteBeforeSet: boolean;
}

export interface PassiveSetEvalResult {
  flat: number;
  mult: number;
  holoMultExtra: number;
  bonusCoins: number;
  flatItems: FightLogMathItem[];
  multItems: FightLogMathItem[];
  postRun: () => void;
}

/**
 * Evaluate all 8 Brotato fighters' passive bonuses, multipliers, and state updates
 * BEFORE `conditionalDamage`/`conditionalMultiplier` run in `applyMatch`, returning
 * a `postRun` callback to execute board/event mutations AFTER the Set hit lands.
 */
export const evaluateNewPassivesOnSet = (d: Draft, inp: PassiveSetEvalInput): PassiveSetEvalResult => {
  enforceOneHpLock(d);
  let flat = 0;
  let mult = 1;
  let holoMultExtra = 0;
  let bonusCoins = 0;
  const flatItems: FightLogMathItem[] = [];
  const multItems: FightLogMathItem[] = [];
  const postTasks: (() => void)[] = [];
  let cairnShatteredThisMatch = 0;
  let viperCoilUsedThisMatch = 1;
  let viperStepThisMatch = 0;
  let hareOnBeatThisMatch = false;
  const grudgeBeforeMatch = d.passive.grudge;

  const matchedIds = new Set(inp.matched.map(c => c.id));
  const addFlat = (
    label: string,
    amount: number,
    note?: string,
    sourceRef?: string,
    scalingTier: 'base' | 'scaling' = 'base'
  ) => {
    if (amount === 0) return;
    flat += amount;
    flatItems.push({
      label,
      amount: Math.round(amount * 10) / 10,
      ...(note ? { note } : {}),
      ...(sourceRef ? { sourceRef } : {}),
      scalingTier,
    });
  };
  const addMult = (
    label: string,
    factor: number,
    note?: string,
    sourceRef?: string,
    scalingTier: 'base' | 'scaling' = 'base'
  ) => {
    if (Math.abs(factor - 1) < 0.001) return;
    mult *= factor;
    multItems.push({
      label,
      amount: Math.round(factor * 1000) / 1000,
      ...(note ? { note } : {}),
      ...(sourceRef ? { sourceRef } : {}),
      scalingTier,
    });
  };

  // Clear expired temporary Ash/Rubble Duds from previous Sets on any manual Set
  if (!inp.auto) {
    const existingTempDudSlots = d.board
      .map((c, i) => (!matchedIds.has(c.id) && c.isDud && c.ashSetsLeft !== undefined ? i : -1))
      .filter(i => i >= 0);
    if (existingTempDudSlots.length > 0) {
      postTasks.push(() => {
        const toRecycle: number[] = [];
        updateCards(d, existingTempDudSlots, c => {
          const left = (c.ashSetsLeft ?? 1) - 1;
          if (left <= 0) return { ...c, isDud: false, ashSetsLeft: undefined, ashUntil: undefined };
          return { ...c, ashSetsLeft: left };
        });
        for (const s of existingTempDudSlots) {
          if (d.board[s] && !d.board[s].isDud) toRecycle.push(s);
        }
        if (toRecycle.length > 0) {
          recycle(d, toRecycle, { skipFoeDrawEffects: true, quiet: true });
          if (hasScaling(d, 'drake_ash_phoenix')) triggerAshPhoenix(d);
        }
      });
    }
  }

  // ── 0. Original 6 Fighters' Late-Term Scaling Passives (Set-time hooks) ──
  if (hasScaling(d, 'tabby_demolition_fervor') && !inp.auto) {
    const hasLinkedInSet = inp.slots.some(s => d._setCtx?.linkedSlotSet?.has(s));
    if (!hasLinkedInSet && (d.passive.scalingAux2 ?? 0) === 0) {
      addMult(
        'Catnip Detonator',
        spTune('tabby_demolition_fervor', 'taxMult', 0.85),
        'after a quiet match (0 extra cards destroyed)',
        'scaling_passive:tabby_demolition_fervor',
        'base'
      );
    }
    // Reset synchronously before fx/drain so blasts/burns/lasers on THIS Set prime the NEXT Set
    d.passive.scalingAux2 = 0;
  }

  if (hasScaling(d, 'fox_wildfire_sly') && !inp.auto && d.combo < 2) {
    addMult(
      'Wildfire Trail',
      spTune('fox_wildfire_sly', 'taxMult', 0.8),
      'below 2 Combo',
      'scaling_passive:fox_wildfire_sly',
      'base'
    );
  }

  if (hasScaling(d, 'fox_phantom_heist') && !inp.auto) {
    const maxSteps = Math.max(1, tuning(d, 'combo.max'));
    if (comboSteps(d) >= maxSteps) {
      const hasMarked = inp.matched.some(c => isCardMarked(c, d._setCtx?.bounty));
      if (hasMarked) {
        postTasks.push(() => {
          compoundScalingPassive(d, 'fox_phantom_heist', { emitLabel: 'Slipstream!' });
          d._hooks.autoSet(d, { source: 'scaling_passive:fox_phantom_heist' });
        });
      } else {
        d.combo = 1;
        d.bonusCombo = 0;
        d.passive.hotStreak = false;
        syncLiveSynergy(d);
      }
    }
  }

  if (hasScaling(d, 'panda_iron_karma')) {
    if (!inp.auto && d.passive.grudge === 0 && totalShields(d) === 0) {
      addMult(
        'Iron Karma',
        spTune('panda_iron_karma', 'taxMult', 0.85),
        '0 Grudge & 0 Shields',
        'scaling_passive:panda_iron_karma',
        'base'
      );
    }
    if (d.passive.grudge > 0) {
      const slotsSnap = [...inp.slots];
      postTasks.push(() => {
        compoundScalingPassive(d, 'panda_iron_karma', { emitLabel: 'Iron Karma!' });
        empowerSlotsByIndices(d, slotsSnap, spTune('panda_iron_karma', 'slotPower', 3), {
          sourceRef: 'scaling_passive:panda_iron_karma',
        });
      });
    }
  }

  if (hasScaling(d, 'panda_seismic_weight') && d.maxHearts !== null) {
    const prevPeak = d.passive.scalingAux ?? d.maxHearts;
    if (d.maxHearts > prevPeak) {
      d.passive.scalingAux = d.maxHearts;
      if (consumeOncePerSetScaling(d, 'panda_seismic_weight')) {
        const atFull = d.hearts !== null && d.hearts >= d.maxHearts;
        const step = atFull
          ? spTune('panda_seismic_weight', 'fullStep', 1.2)
          : spTune('panda_seismic_weight', 'step', 1.1);
        compoundScalingPassive(d, 'panda_seismic_weight', { factor: step, emitLabel: 'Tectonic!' });
      }
    }
  }

  if (hasScaling(d, 'panda_zen_counterweight') && !inp.auto) {
    if (d.passive.grudge > 0) {
      const perStack = spTune('panda_zen_counterweight', 'grudgeMultPerStack', 0.3);
      addMult(
        'Shattered Zen',
        1 + d.passive.grudge * perStack,
        `${d.passive.grudge} Grudge × +${perStack.toFixed(2)}×`,
        'scaling_passive:panda_zen_counterweight',
        'scaling'
      );
    } else {
      addMult(
        'Shattered Zen',
        spTune('panda_zen_counterweight', 'taxMult', 0.85),
        '0 Grudge on manual match',
        'scaling_passive:panda_zen_counterweight',
        'base'
      );
    }
  }

  if (hasScaling(d, 'penguin_glacial_epoch')) {
    const sinceReal = d._setCtx?.sinceLastRealMs ?? (d.realElapsedMs - d.lastMatchRealMs);
    if (!inp.auto && !inp.rainbow && sinceReal < patientWindowMs(d)) {
      addMult(
        'Glacial Epoch',
        spTune('penguin_glacial_epoch', 'taxMult', 0.8),
        'fast non-Rainbow match',
        'scaling_passive:penguin_glacial_epoch',
        'base'
      );
    }
  }

  if (hasScaling(d, 'penguin_aurora_refraction')) {
    const holoCount = inp.matched.filter(c => c.holo).length;
    if (!inp.auto && holoCount === 0) {
      addMult(
        'Aurora Refraction',
        spTune('penguin_aurora_refraction', 'taxMult', 0.85),
        '0 Holo cards in match',
        'scaling_passive:penguin_aurora_refraction',
        'base'
      );
    }
    if (holoCount > 0 && consumeOncePerSetScaling(d, 'penguin_aurora_refraction')) {
      postTasks.push(() => {
        const fs = ensureFightScaling(d);
        const step = spTune('penguin_aurora_refraction', 'holoMultStep', 0.1);
        const cap = spTune('penguin_aurora_refraction', 'holoMultCap', 0.6);
        fs.holoMultBonus = Math.min(cap, Math.round(((fs.holoMultBonus ?? 0) + step) * 100) / 100);
        compoundScalingPassive(d, 'penguin_aurora_refraction', { emitLabel: 'Aurora!' });
      });
    }
  }

  if (hasScaling(d, 'penguin_permafrost_canvas') && !inp.auto) {
    const sinceReal = d._setCtx?.sinceLastRealMs ?? (d.realElapsedMs - d.lastMatchRealMs);
    const rushMs = spTune('penguin_permafrost_canvas', 'rushThresholdMs', 2500);
    if (sinceReal < rushMs) {
      if ((d.passive.scalingStacks ?? 0) > 0) {
        decayScalingPassive(d, 'penguin_permafrost_canvas', { kind: 'sub', amount: 1 });
      }
    } else if (sinceReal >= patientWindowMs(d)) {
      const boosted = d.frozenMs > 0 || Boolean(d._setCtx?.shadingActive);
      const factor = boosted
        ? spTune('penguin_permafrost_canvas', 'boostStep', 1.25)
        : spTune('penguin_permafrost_canvas', 'step', 1.15);
      postTasks.push(() => {
        compoundScalingPassive(d, 'penguin_permafrost_canvas', {
          factor,
          emitLabel: boosted ? 'Permafrost!' : 'Patience+',
        });
      });
    }
  }

  if (hasScaling(d, 'corgi_royal_kennel') && !inp.auto && d.board.length <= 12) {
    addMult(
      'Grand Estate',
      spTune('corgi_royal_kennel', 'taxMult', 0.85),
      'board ≤ 12 cards',
      'scaling_passive:corgi_royal_kennel',
      'base'
    );
  }

  if (hasScaling(d, 'corgi_golden_retriever') && !inp.auto) {
    const hasBonus = inp.matched.some(c => (c.bonusPoints ?? 0) > 0 || (c.bonusMoney ?? 0) > 0 || Boolean(c.holo));
    if (!hasBonus) {
      addMult(
        'Golden Retriever',
        spTune('corgi_golden_retriever', 'taxMult', 0.8),
        'plain match pauses Zoomies',
        'scaling_passive:corgi_golden_retriever',
        'base'
      );
      d.passive.scalingAux2 = 1;
    } else {
      d.passive.scalingAux2 = 0;
    }
  }

  if (hasScaling(d, 'axolotl_coral_network') && !inp.auto) {
    const hasLink = inp.slots.some(s => d._setCtx?.linkedSlotSet?.has(s));
    if (!hasLink) {
      addMult(
        'Coral Conduit',
        spTune('axolotl_coral_network', 'taxMult', 0.85),
        '0 Linked slots',
        'scaling_passive:axolotl_coral_network',
        'base'
      );
    }
  }

  if (
    hasScaling(d, 'axolotl_prophetic_tide') &&
    !inp.auto &&
    !inp.hinted &&
    !inp.parryKind &&
    d.stats.hints >= 2
  ) {
    addMult(
      'Oracle Surge',
      spTune('axolotl_prophetic_tide', 'taxMult', 0.8),
      'unhinted match at 2+ Hints',
      'scaling_passive:axolotl_prophetic_tide',
      'base'
    );
  }

  // ── 1. Cairn Turtle (`living_monument`) ──
  if (hasPassive(d, 'living_monument')) {
    const maxTier = cairnMaxTier(d);
    const maxCount = cairnMaxCountOf(d);
    const bountyScale = cairnBountyScale(d);
    const baseBounty = Math.max(4, Math.round((tuning(d, 'cairn.baseBounty') || 14) * bountyScale));
    const stepBounty = Math.max(0, Math.round((tuning(d, 'cairn.stepBounty') || 16) * bountyScale));
    const stepPower = Math.max(0, Math.round(tuning(d, 'cairn.stepPower') || 4));
    const erosionSets = Math.max(1, Math.round(tuning(d, 'cairn.erosionSets') || 2));
    const cairnsInSet = inp.matched.filter(c => (c.cairnTier ?? 0) > 0);
    if (hasScaling(d, 'cairn_avalanche_quarry')) {
      d.passive.scalingAux = d.board.filter((c, i) => touchable(d, i) && (c.cairnTier ?? 0) > 0).length;
    }

    // Existing live Cairns on board BEFORE this Set (for erosion check & maxCount cap;
    // Sticky Cairns queued in `d.replacing` via a Link survive `replaceCards` rather than leaving the board!)
    const preExistingOtherCairnIds = d.board
      .filter(c => (c.cairnTier ?? 0) > 0 && !matchedIds.has(c.id) && (!d.replacing.includes(c.id) || isCardSticky(c)))
      .map(c => c.id);

    const isMonolithCrash = cairnsInSet.length >= 2;
    const isCapstoneShatter = cairnsInSet.some(c => (c.cairnTier ?? 0) >= maxTier);
    const willShatter = isMonolithCrash || isCapstoneShatter;

    if (d._setCtx) {
      d._setCtx.cairnsInSet = cairnsInSet.length;
      d._setCtx.cairnShatteredInSet = willShatter;
      d._setCtx.cairnMaxTierInSet = cairnsInSet.reduce((mx, c) => Math.max(mx, c.cairnTier ?? 0), 0);
    }

    if (willShatter) {
      const shattered = isMonolithCrash
        ? cairnsInSet
        : cairnsInSet.filter(c => (c.cairnTier ?? 0) >= maxTier);
      const shatterIds = new Set(shattered.map(c => c.id));
      const shatterSlots = shattered
        .map(c => d.board.findIndex(b => b.id === c.id))
        .filter(i => i >= 0);

      if (hasScaling(d, 'cairn_avalanche_quarry') && !isMonolithCrash) {
        addMult(
          'Continental Drift',
          spTune('cairn_avalanche_quarry', 'singleTaxMult', 0.85),
          'single-Cairn shatter',
          'scaling_passive:cairn_avalanche_quarry',
          'base'
        );
      }

      // Fold full stored bounty BEFORE multipliers and mark paid so generic Piñata loop doesn't double-pay
      cairnShatteredThisMatch = shattered.length;
      let totalBounty = 0;
      for (const c of shattered) totalBounty += c.bounty ?? 0;
      if (totalBounty > 0) {
        d.paidPinataIds = [...new Set([...(d.paidPinataIds ?? []), ...shatterIds])];
        d.fightMetrics.pinatasBroken += shattered.length;
        addFlat(
          isMonolithCrash ? 'Monolith Crash!' : 'Cairn Shatter',
          totalBounty,
          isMonolithCrash ? `${shattered.length} Cairns crashed together` : `Tier-${maxTier} Capstone shattered`
        );
      }
      // Strip Sticky health on Monolith Crash Cairns so `replaceCards` cleanly removes & refills them
      if (shatterSlots.length > 0) {
        updateCards(d, shatterSlots, c => ({
          ...c,
          health: undefined,
          wasSticky: true,
        }));
      }

      postTasks.push(() => {
        d.passive.cairnShatteredCount += shattered.length;
        const skipBlastForBedrock = hasScaling(d, 'cairn_bedrock_foundation');
        for (const slot of shatterSlots) {
          d._lastTriggerSlot = slot;
          if (skipBlastForBedrock) {
            const factor = spTune('cairn_bedrock_foundation', 'shatterSlotFactor', 1.5);
            const cap = spTune('cairn_bedrock_foundation', 'shatterSlotCap', 60);
            d._lastEventSlots = [slot];
            scaleSlotPower(d, factor, 'last_slot', {
              minAdd: 2,
              capPerSlot: cap,
              sourceRef: 'scaling_passive:cairn_bedrock_foundation',
            });
          } else {
            const blastArea = areaIndices(d, { shape: 'around_trigger', cols: 2, rows: 2 });
            const hitCount = destroyCards(d, blastArea, 'explosion');
            if (hitCount > 0) enqueue(d, 'weapon', 'explosion');
          }
          emit(d, 'cairn_shatter', shattered.length, isMonolithCrash ? 'Monolith Crash!' : 'Shatter!', { slots: [slot] });
          enqueue(d, 'cairnShattered');
        }
        if (hasScaling(d, 'cairn_tectonic_heirloom')) {
          compoundScalingPassive(d, 'cairn_tectonic_heirloom', {
            stacksDelta: shattered.length,
            emitLabel: 'Heirloom!',
          });
        }
        if (hasScaling(d, 'cairn_avalanche_quarry') && isMonolithCrash) {
          compoundScalingPassive(d, 'cairn_avalanche_quarry', { emitLabel: 'Continental Drift!' });
        }
      });
    } else if (cairnsInSet.length === 1) {
      // Chisel single Cairn up 1 Tier and keep it in place!
      const target = cairnsInSet[0];
      const nextTier = Math.min(maxTier, (target.cairnTier ?? 1) + 1) as 1 | 2 | 3 | 4;
      const isCapstoneNow = nextTier >= maxTier;
      const targetSlot = d.board.findIndex(b => b.id === target.id);
      // Remove from d.replacing so REPLACE never removes or decrements the chiseled Cairn
      d.replacing = d.replacing.filter(id => id !== target.id);
      if (targetSlot >= 0) {
        updateCards(d, [targetSlot], c => ({
          ...c,
          cairnTier: nextTier,
          bounty: (c.bounty ?? 0) + stepBounty,
          bonusPoints: (c.bonusPoints ?? 0) + stepPower,
          cairnErosion: erosionSets,
          health: isCapstoneNow ? undefined : 2,
          wasSticky: isCapstoneNow ? true : undefined,
          selected: false,
        }));
      }
      postTasks.push(() => {
        if (hasScaling(d, 'cairn_bedrock_foundation') && targetSlot >= 0) {
          const crossSlots = [targetSlot, ...getAdjacentIndices(targetSlot, d.board.length)];
          empowerSlotsByIndices(d, crossSlots, spTune('cairn_bedrock_foundation', 'crossSlotPower', 2), {
            sourceRef: 'scaling_passive:cairn_bedrock_foundation',
          });
          if (consumeOncePerSetScaling(d, 'cairn_bedrock_foundation')) {
            compoundScalingPassive(d, 'cairn_bedrock_foundation', { emitLabel: 'Bedrock!' });
          }
        }
        bumpSynergy(d, 'sticky', 1);
        bumpSynergy(d, 'marks', 1);
        emit(d, 'cairn_chisel', nextTier, `Cairn T${nextTier}`, targetSlot >= 0 ? { slots: [targetSlot] } : undefined);
        enqueue(d, 'cairnChiseled');
      });
    } else if (!inp.auto) {
      // Unanchored manual Set (0 Cairns in Set): ×0.80 (or ×0.70 with Heirloom) tax + petrify center-most matched card if under cap
      const unanchored = Math.min(1, Math.max(0.5, tuning(d, 'cairn.unanchoredMult') || 0.8));
      addMult('Unanchored', unanchored, 'no Cairn in match');

      const liveCairnCount = preExistingOtherCairnIds.length;
      if (liveCairnCount < maxCount && inp.slots.length > 0) {
        // Pick matched card closest to center column (col === 1), tie-break lowest slot index
        const pairs = inp.matched
          .map(c => ({ card: c, slot: d.board.findIndex(b => b.id === c.id) }))
          .filter(x => x.slot >= 0)
          .sort((a, b) => Math.abs((a.slot % GRID_COLS) - 1) - Math.abs((b.slot % GRID_COLS) - 1) || a.slot - b.slot);
        if (pairs.length > 0) {
          const chosen = pairs[0];
          d.replacing = d.replacing.filter(id => id !== chosen.card.id);
          updateCards(d, [chosen.slot], c => ({
            ...c,
            health: 2,
            wasSticky: undefined,
            cairnTier: 1,
            bounty: (c.bounty ?? 0) + baseBounty,
            cairnErosion: erosionSets,
            selected: false,
          }));
          postTasks.push(() => {
            if (hasScaling(d, 'cairn_avalanche_quarry')) {
              d.passive.scalingAux = d.board.filter((c, i) => touchable(d, i) && (c.cairnTier ?? 0) > 0).length;
            }
            bumpSynergy(d, 'sticky', 1);
            bumpSynergy(d, 'marks', 1);
            emit(d, 'cairn_petrify', 1, 'Cairn T1', { slots: [chosen.slot] });
          });
        }
      }
    }

    // Erosion on untouched pre-existing Cairns after any manual Set
    if (!inp.auto && preExistingOtherCairnIds.length > 0) {
      postTasks.push(() => {
        for (const id of preExistingOtherCairnIds) {
          const slot = d.board.findIndex(b => b.id === id);
          if (slot < 0 || !touchable(d, slot) || !(d.board[slot].cairnTier ?? 0)) continue;
          const nextErosion = (d.board[slot].cairnErosion ?? erosionSets) - 1;
          if (nextErosion <= 0) {
            scorchCardToTempDud(d, slot, false);
          } else {
            updateCards(d, [slot], c => ({ ...c, cairnErosion: nextErosion }));
          }
        }
      });
    }
  }

  // ── 2. Cinder Drake (`crucible_blaze`) ──
  if (hasPassive(d, 'crucible_blaze')) {
    const embersInSet = inp.matched.filter(isCardEmber);
    const whiteHotCount = embersInSet.filter(c => isCardWhiteHotEmber(c, d)).length;
    const smolderCount = embersInSet.length - whiteHotCount;
    const preExistingEmberIds = d.board
      .filter(c => isCardEmber(c) && !matchedIds.has(c.id) && !d.replacing.includes(c.id))
      .map(c => c.id);

    if (d._setCtx) {
      d._setCtx.embersInSet = embersInSet.length;
      d._setCtx.whiteHotEmbersInSet = whiteHotCount;
    }

    const isAllOrange = !inp.graceUsed && Boolean(d._setCtx?.sameColor && d._setCtx?.setColor === 'red');
    if (hasScaling(d, 'drake_ash_phoenix') && inp.matched.some(isCardHazard)) {
      postTasks.push(() => triggerAshPhoenix(d));
    }
    if (hasScaling(d, 'drake_solar_flare') && (isAllOrange || embersInSet.length >= 2)) {
      postTasks.push(() => {
        const fs = ensureFightScaling(d);
        const add = spTune('drake_solar_flare', 'burnBlastStep', 0.25);
        const cap = 1 + spTune('drake_solar_flare', 'burnBlastCap', 2.5);
        fs.burnMult = Math.min(cap, Math.round(((fs.burnMult ?? 1) + add) * 100) / 100);
        fs.blastMult = Math.min(cap, Math.round(((fs.blastMult ?? 1) + add) * 100) / 100);
        compoundScalingPassive(d, 'drake_solar_flare', { emitLabel: 'Solar Flare!' });
      });
    }

    if (embersInSet.length > 0) {
      const furnaceActive = hasScaling(d, 'drake_white_hot_furnace');
      const smolderFlat = furnaceActive ? 0 : Math.max(0, tuning(d, 'ember.smolderFlat') || 6);
      const furnaceScale = furnaceActive
        ? 1 + Math.min(spTune('drake_white_hot_furnace', 'whiteHotPctCap', 2.1), (d.passive.scalingStacks ?? 0) * spTune('drake_white_hot_furnace', 'whiteHotPctStep', 0.35))
        : 1;
      const whiteHotFlat = Math.max(0, Math.round((tuning(d, 'ember.whiteHotFlat') || 14) * furnaceScale));
      const perCardMult = Math.max(0, tuning(d, 'ember.perCardMult') || 0.2);
      const emberFlat = smolderCount * smolderFlat + whiteHotCount * whiteHotFlat;
      const emberMult = 1 + embersInSet.length * perCardMult;
      addFlat(
        whiteHotCount > 0 ? 'White-Hot Ember' : 'Ember Devour',
        emberFlat,
        whiteHotCount > 0 ? `${whiteHotCount} White-Hot, ${smolderCount} Smoldering` : `${embersInSet.length} Ember${embersInSet.length === 1 ? '' : 's'}`
      );
      addMult('Crucible Blaze', emberMult, `+${Math.round(perCardMult * 100)}% per devoured Ember`);

      const lastDevouredSlot =
        d.board.findIndex(b => b.id === embersInSet[embersInSet.length - 1].id);
      postTasks.push(() => {
        if (furnaceActive && whiteHotCount > 0) {
          compoundScalingPassive(d, 'drake_white_hot_furnace', { emitLabel: 'Crucible Furnace!' });
        }
        bumpSynergy(d, 'burn', embersInSet.length);
        d.fightMetrics.burns += 1;
        d.fightMetrics.cardsBurned += embersInSet.length;
        // Jump 1 fresh Ember to an orthogonal neighbor of the last devoured slot (manual Sets only, preventing infinite Echo ember loops)
        if (!inp.auto) {
          const adj = lastDevouredSlot >= 0
            ? getAdjacentIndices(lastDevouredSlot, d.board.length).filter(
                i => touchable(d, i) && isSelectable(d.board[i]) && !isCardEmber(d.board[i])
              )
            : [];
          if (adj.length > 0) {
            kindleEmberSlots(d, [d._rng.pick(adj)], { ignoreCap: false });
          } else {
            const fallback = d.board
              .map((c, i) => (touchable(d, i) && isSelectable(c) && !isCardEmber(c) ? i : -1))
              .filter(i => i >= 0);
            if (fallback.length > 0) kindleEmberSlots(d, [d._rng.pick(fallback)], { ignoreCap: false });
          }
        }
        emit(d, 'ember_devour', embersInSet.length, whiteHotCount > 0 ? 'WHITE-HOT!' : 'Devoured!');
        enqueue(d, 'emberDevoured', undefined, undefined, { whiteHot: whiteHotCount > 0 });
        for (let k = 0; k < embersInSet.length; k++) enqueue(d, 'cardBurned');
        enqueue(d, 'weapon', 'fire');
      });
    } else if (!inp.auto && inp.hadEmbersBeforeSet) {
      const coldMult = Math.min(1, Math.max(0.5, tuning(d, 'ember.coldBiteMult') || 0.75));
      addMult('Cold-Bite', coldMult, 'ignored live Embers');
    }

    if (!inp.auto) {
      const skipPassiveKindle = hasScaling(d, 'drake_solar_flare') && embersInSet.length === 0 && !isAllOrange;
      postTasks.push(() => {
        // Untimed parity: tick down older live Embers by 1 Set (2→1 White-Hot, 1→0 Ash Dud!)
        if (d.timeLeft === null && preExistingEmberIds.length > 0) {
          for (const id of preExistingEmberIds) {
            const slot = d.board.findIndex(b => b.id === id);
            if (slot < 0 || !touchable(d, slot)) continue;
            const cur = d.board[slot].emberSetsLeft;
            if (cur === undefined) continue;
            if (cur <= 1) {
              scorchCardToTempDud(d, slot, true);
            } else {
              updateCards(d, [slot], c => ({ ...c, emberSetsLeft: cur - 1 }));
            }
          }
        }
        // Every manual Set kindles 1 orthogonal neighbor (up to passiveCap) unless suppressed by Solar Conflagration
        if (!skipPassiveKindle) {
          const neighbors = [
            ...new Set(inp.slots.flatMap(s => getAdjacentIndices(s, d.board.length))),
          ].filter(i => touchable(d, i) && isSelectable(d.board[i]) && !isCardEmber(d.board[i]));
          if (neighbors.length > 0) {
            kindleEmberSlots(d, [d._rng.pick(neighbors)]);
          } else {
            const pool = d.board
              .map((c, i) => (touchable(d, i) && isSelectable(c) && !isCardEmber(c) ? i : -1))
              .filter(i => i >= 0);
            if (pool.length > 0) kindleEmberSlots(d, [d._rng.pick(pool)]);
          }
        }
      });
    }
  }

  // ── 3. Prism Frog (`chromatic_ladder`) ──
  if (hasPassive(d, 'chromatic_ladder')) {
    if (hasScaling(d, 'frog_four_trait_virtuoso')) {
      if (!inp.auto && d.attributes.length <= 3) {
        addMult(
          'Quadra Virtuoso',
          spTune('frog_four_trait_virtuoso', 'taxMult', 0.85),
          '≤3 active traits',
          'scaling_passive:frog_four_trait_virtuoso',
          'base'
        );
      }
      if (d._setCtx?.shadingActive || d.attributes.length >= 4) {
        const isFourTraitAllUnique = Boolean(d._setCtx?.allUnique) && d.attributes.length >= 4;
        if (isFourTraitAllUnique) {
          const factor = spTune('frog_four_trait_virtuoso', 'rainbowStep', 1.2);
          postTasks.push(() => {
            if (consumeOncePerSetScaling(d, 'frog_four_trait_virtuoso')) {
              compoundScalingPassive(d, 'frog_four_trait_virtuoso', {
                factor,
                emitLabel: 'Quadra Unique!',
              });
            }
          });
        } else {
          const everyShading = spTune('frog_four_trait_virtuoso', 'everyShading', 2);
          const nextShading = (d.passive.scalingAux2 ?? 0) + 1;
          d.passive.scalingAux2 = nextShading;
          if (nextShading % everyShading === 0) {
            const factor = spTune('frog_four_trait_virtuoso', 'step', 1.1);
            postTasks.push(() => {
              if (consumeOncePerSetScaling(d, 'frog_four_trait_virtuoso')) {
                compoundScalingPassive(d, 'frog_four_trait_virtuoso', {
                  factor,
                  emitLabel: 'Quadra!',
                });
              }
            });
          }
        }
      }
      if (!inp.auto) {
        const everyManual = spTune('frog_four_trait_virtuoso', 'everyManual', 3);
        const shadingMs = spTune('frog_four_trait_virtuoso', 'shadingMs', 12000);
        const nextCount = (d.passive.scalingAux ?? 0) + 1;
        d.passive.scalingAux = nextCount;
        if (nextCount % everyManual === 0) {
          postTasks.push(() => {
            triggerShading(d, shadingMs);
          });
        }
      }
    }

    const isSameNumber = !inp.graceUsed && d._setCtx?.numberMode === 'same';
    const is123 = !inp.graceUsed && d._setCtx?.numberMode === 'diff';
    const blockClimbForSpectrum = hasScaling(d, 'frog_spectrum_cascade') && !inp.auto && isSameNumber;
    if (blockClimbForSpectrum) {
      addMult(
        'Chromatic Echo',
        spTune('frog_spectrum_cascade', 'sameNumTaxMult', 0.75),
        'Same-Number match cannot climb',
        'scaling_passive:frog_spectrum_cascade',
        'base'
      );
    }
    if (hasScaling(d, 'frog_spectrum_cascade')) {
      const prevTriggered = Math.floor((d.passive.scalingAux2 ?? 0) / 100);
      const triggerCount = (d.passive.scalingAux2 ?? 0) % 100;
      const curTriggered = d.purityChainsTriggered;
      const newPurityStep = curTriggered > prevTriggered;
      if ((is123 || newPurityStep) && consumeOncePerSetScaling(d, 'frog_spectrum_cascade')) {
        const every = spTune('frog_spectrum_cascade', 'everyTriggers', 2);
        const nextCount = triggerCount + 1;
        if (nextCount >= every) {
          d.passive.scalingAux2 = curTriggered * 100;
          postTasks.push(() => {
            const stepPct = spTune('frog_spectrum_cascade', 'apexEchoPctStep', 10);
            const capPct = spTune('frog_spectrum_cascade', 'apexEchoPctCap', 40);
            d.passive.scalingAux = Math.min(capPct, (d.passive.scalingAux ?? 0) + stepPct);
            compoundScalingPassive(d, 'frog_spectrum_cascade', { emitLabel: 'Spectrum!' });
          });
        } else {
          d.passive.scalingAux2 = curTriggered * 100 + nextCount;
        }
      } else {
        d.passive.scalingAux2 = curTriggered * 100 + triggerCount;
      }
    }

    if (!inp.auto && !inp.graceUsed && inp.diffCount > 0) {
      const prev = d.passive.prismPrevDiff;
      const diff = inp.diffCount;
      const vaultSkip = tuning(d, 'ladder.vaultSkip') > 0;
      const reverseOctave = tuning(d, 'ladder.reverseOctave') > 0;

      if (!blockClimbForSpectrum && prev > 0 && diff > prev) {
        const nextRung =
          vaultSkip && prev === 1 && diff >= 3
            ? Math.min(4, Math.max(3, diff))
            : Math.min(4, Math.max(2, d.passive.prismRung + 1));
        d.passive.prismRung = nextRung;
        d.passive.prismPrevDiff = diff;
        if (d._setCtx) {
          d._setCtx.ladderRung = nextRung;
          d._setCtx.ladderRepeat = false;
        }
        if (nextRung === 2) {
          const flat2 = tuning(d, 'ladder.rung2Flat') || 8;
          const mult2 =
            d.attributes.length <= 2
              ? Math.max(1.35, (tuning(d, 'ladder.rung2Mult') || 1.25) + 0.1)
              : (tuning(d, 'ladder.rung2Mult') || 1.25);
          addFlat('Chromatic Rung 2', flat2, `${prev}→${diff} differing traits`);
          addMult('Chromatic Ladder', mult2, 'ascending step');
        } else if (nextRung === 3) {
          const flat3 = tuning(d, 'ladder.rung3Flat') || 18;
          const mult3 = tuning(d, 'ladder.rung3Mult') || 1.6;
          addFlat('Prism Apex (Rung 3)', flat3, `${prev}→${diff} Rainbow climb`);
          addMult('Chromatic Ladder', mult3, 'Rung 3 Apex!');
        } else {
          const flat4 = tuning(d, 'ladder.rung4Flat') || 30;
          const mult4 = tuning(d, 'ladder.rung4Mult') || 2.0;
          addFlat('Quadra Apex (Rung 4)', flat4, `${prev}→${diff} 4-trait climb`);
          addMult('Chromatic Ladder', mult4, 'Rung 4 Quadra Apex!');
        }
        postTasks.push(() => {
          if (nextRung >= 3) {
            bumpSynergy(d, 'prism', 2);
            const extraApex = hasScaling(d, 'frog_harmonic_crescendo')
              ? Math.min(spTune('frog_harmonic_crescendo', 'extraApexEvoCap', 3), d.passive.scalingStacks ?? 0)
              : 0;
            const ticks = Math.max(1, Math.round(tuning(d, 'ladder.apexEvoTicks') || 1)) + extraApex;
            d._hooks.chargeEvolutions?.(d, ticks);
            if (hasScaling(d, 'frog_harmonic_crescendo')) {
              compoundScalingPassive(d, 'frog_harmonic_crescendo', { emitLabel: 'Crescendo!' });
            }
            if (hasScaling(d, 'frog_spectrum_cascade') && (d.passive.scalingAux ?? 0) > 0) {
              if (d._rng.next() * 100 < (d.passive.scalingAux ?? 0)) {
                d._hooks.autoSet(d, { source: 'scaling_passive:frog_spectrum_cascade' });
              }
            }
          }
          if (nextRung >= 4) {
            grantBonusCards(d, 1, 'holo', matchedIds);
          }
          emit(d, 'ladder_climb', nextRung, `Rung ${nextRung}!`);
          enqueue(d, 'ladderClimb', undefined, undefined, { rung: nextRung });
        });
      } else if (prev > 0 && diff === prev) {
        d.passive.prismRung = 1;
        d.passive.prismPrevDiff = diff;
        if (d._setCtx) {
          d._setCtx.ladderRung = 1;
          d._setCtx.ladderRepeat = !inp.prismFreeNoteBeforeSet;
        }
        if (!inp.prismFreeNoteBeforeSet) {
          const repMult = Math.min(1, Math.max(0.5, tuning(d, 'ladder.repeatMult') || 0.75));
          addMult('Repeat Note', repMult, `back-to-back ${diff}-diff repeat`);
          if (hasScaling(d, 'frog_harmonic_crescendo') && (d.passive.scalingStacks ?? 0) > 0) {
            decayScalingPassive(d, 'frog_harmonic_crescendo', { kind: 'sub', amount: 1 });
          }
          postTasks.push(() => {
            emit(d, 'ladder_repeat', diff, `Repeat ×${repMult}`);
          });
        }
      } else if (!blockClimbForSpectrum && prev > 0 && diff < prev && reverseOctave) {
        const nextRung = Math.min(4, Math.max(2, d.passive.prismRung + 1));
        d.passive.prismRung = nextRung;
        d.passive.prismPrevDiff = diff;
        if (d._setCtx) {
          d._setCtx.ladderRung = nextRung;
          d._setCtx.ladderRepeat = false;
        }
        addFlat('Grand Symphony', 8, `descending octave ${prev}→${diff}`);
        addMult('Grand Symphony', 1.25, 'reverse climb');
        postTasks.push(() => {
          emit(d, 'ladder_climb', nextRung, `Octave Rung ${nextRung}!`);
          enqueue(d, 'ladderClimb', undefined, undefined, { rung: nextRung });
        });
      } else {
        d.passive.prismRung = 1;
        d.passive.prismPrevDiff = diff;
        if (d._setCtx) {
          d._setCtx.ladderRung = 1;
          d._setCtx.ladderRepeat = false;
        }
      }
    }
  }

  // ── 4. Bandit Raccoon (`counterfeit_stamp`) ──
  if (hasPassive(d, 'counterfeit_stamp')) {
    const hasMarkedInSet = inp.matched.some(c => isCardMarked(c, d._setCtx?.bounty));
    if (hasScaling(d, 'raccoon_compound_interest')) {
      const earned = Math.max(0, d.coinsEarnedThisFight ?? 0);
      const tiers = Math.floor(earned / 20);
      if (tiers > 0) {
        const step = spTune('raccoon_compound_interest', 'multPer20Coins', 0.05);
        const cap = spTune('raccoon_compound_interest', 'coinMultCap', 2.5);
        const coinMult = Math.min(cap, Math.round((1 + tiers * step) * 100) / 100);
        addMult(
          'Laundered Compound',
          coinMult,
          `${earned}¢ earned this fight`,
          'scaling_passive:raccoon_compound_interest',
          'scaling'
        );
      }
    }

    if (inp.contraband) {
      if (d._setCtx) d._setCtx.contraband = true;
      const baseFlat = tuning(d, 'contraband.flat') || 11;
      const traits = d.attributes.length;
      const traitShift = traits <= 2 ? -5 : traits === 3 ? 0 : traits === 4 ? 3 : 6;
      const contraFlat = Math.max(4, baseFlat + traitShift);
      let contraMult = Math.max(1, tuning(d, 'contraband.mult') || 1.3);
      if (hasScaling(d, 'raccoon_master_forger')) {
        const extra = Math.min(
          spTune('raccoon_master_forger', 'contrabandMultCap', 1.5),
          (d.passive.scalingStacks ?? 0) * spTune('raccoon_master_forger', 'contrabandMultStep', 0.15)
        );
        contraMult = Math.round((contraMult + extra) * 100) / 100;
      }
      addFlat('Contraband Match', contraFlat, '1-feature near-miss forged!');
      addMult('Counterfeit Stamp', contraMult, 'Contraband heist');
      postTasks.push(() => {
        if (hasScaling(d, 'raccoon_compound_interest')) {
          addCoins(d, spTune('raccoon_compound_interest', 'stealCoins', 10));
          compoundScalingPassive(d, 'raccoon_compound_interest', { emitLabel: 'Laundered!' });
        } else if (hasScaling(d, 'raccoon_master_forger')) {
          compoundScalingPassive(d, 'raccoon_master_forger', { emitLabel: 'Master Forger!' });
          if ((d.passive.scalingStacks ?? 0) % 2 === 0) {
            addShields(d, 1, 'fight');
          }
        } else if (hasScaling(d, 'raccoon_black_market_syndicate') && hasMarkedInSet) {
          const fs = ensureFightScaling(d);
          const step = spTune('raccoon_black_market_syndicate', 'markBountyStep', 0.35);
          const cap = 1 + spTune('raccoon_black_market_syndicate', 'markBountyCap', 2.1);
          fs.markMult = Math.min(cap, Math.round(((fs.markMult ?? 1) + step) * 100) / 100);
          compoundScalingPassive(d, 'raccoon_black_market_syndicate', { emitLabel: 'Black Market!' });
        }
        bumpSynergy(d, 'graces', 1);
        emit(d, 'contraband', contraFlat, 'CONTRABAND!');
        emit(d, 'grace');
        enqueue(d, 'graceUsed');
        enqueue(d, 'contrabandSet');
      });
    } else if (!inp.auto) {
      const honestTax = tuning(d, 'contraband.honestFlatTax');
      let honestMult = Math.min(1, Math.max(0.5, tuning(d, 'contraband.honestMult') || 0.9));
      const syndicate = hasScaling(d, 'raccoon_black_market_syndicate');
      if (syndicate) {
        honestMult = Math.min(honestMult, spTune('raccoon_black_market_syndicate', 'honestTaxMult', 0.75));
      }
      if (honestTax !== 0) addFlat('Honest Tax', honestTax, 'legal match toll');
      addMult('Honest Tax', honestMult, 'legal match tax');
      postTasks.push(() => {
        if (hasScaling(d, 'raccoon_compound_interest')) {
          const tax = spTune('raccoon_compound_interest', 'fenceTax', 2);
          if (d.coins > 0) d.coins = Math.max(0, d.coins - tax);
        }
        if (syndicate) {
          if (hasMarkedInSet && !d.passive.stampReady) {
            d.passive.stampReady = true;
            d.passive.stampProgress = 0;
            emit(d, 'stamp_ready', undefined, 'Syndicate Stamp!');
          }
        } else if (!d.passive.stampReady) {
          const every = Math.max(1, Math.round(tuning(d, 'contraband.stampEvery') || 3));
          d.passive.stampProgress += 1;
          if (d.passive.stampProgress >= every) {
            d.passive.stampReady = true;
            d.passive.stampProgress = 0;
            emit(d, 'stamp_ready', undefined, 'Stamp Ready!');
          }
        }
      });
    }
  }

  // ── 5. Crafty Platypus (`three_shell_finale` — Shell Game) ──
  // 100% card-order commutative & Echo-isolated: manual matches with >=1 face-down Veiled card
  // increment `platypusBlindChain` for ×(1 + step * chain) (`1.30×, 1.60×, 1.90×...`); skipping resets chain.
  if (hasPassive(d, 'three_shell_finale') && !inp.auto) {
    const veiledInSet = inp.matched.filter(c => Boolean(c.veiled));
    const veiledCount = veiledInSet.length;
    if (d._setCtx) {
      d._setCtx.veiledInSet = veiledCount;
    }

    if (veiledCount > 0) {
      const nextChain = (d.passive.platypusBlindChain ?? 0) + 1;
      d.passive.platypusBlindChain = nextChain;
      const glassBonus = hasOneHpLock(d) && hasGlassKeystone(d, 'glass.octopus') ? 0.30 : 0;
      const step = Math.max(0.05, (tuning(d, 'mimic.blindChainStep') || 0.30) + glassBonus);
      const blindMult = Math.round((1 + step * nextChain) * 100) / 100;
      addMult('Shell Game', blindMult, `blind chain #${nextChain}`, 'passive:three_shell_finale');

      const multiStep = Math.max(0, tuning(d, 'mimic.multiShellStep') || 0);
      if (veiledCount >= 2 && multiStep > 0) {
        const sweepMult = Math.round((1 + (veiledCount - 1) * multiStep) * 100) / 100;
        addMult('Multi-Shell Sweep', sweepMult, `${veiledCount} face-down cards swept`, 'passive:three_shell_finale');
      }

      const veiledSlots = veiledInSet
        .map(c => d.board.findIndex(b => b.id === c.id))
        .filter(i => i >= 0);

      postTasks.push(() => {
        if (hasScaling(d, 'octopus_grand_prestige')) {
          const factor =
            veiledCount >= 2
              ? spTune('octopus_grand_prestige', 'boostStep', 1.35)
              : spTune('octopus_grand_prestige', 'step', 1.15);
          compoundScalingPassive(d, 'octopus_grand_prestige', {
            factor,
            emitLabel: veiledCount >= 2 ? 'Grand Prestige!' : 'Prestige!',
          });
        } else if (hasScaling(d, 'octopus_ink_mirror')) {
          const slotPow = spTune('octopus_ink_mirror', 'slotPower', 2);
          if (slotPow > 0 && veiledSlots.length > 0) {
            empowerSlotsByIndices(d, veiledSlots, slotPow, {
              sourceRef: 'scaling_passive:octopus_ink_mirror',
            });
          }
          const factor =
            veiledCount >= 3
              ? spTune('octopus_ink_mirror', 'fullStep', 1.40)
              : spTune('octopus_ink_mirror', 'step', 1.15);
          compoundScalingPassive(d, 'octopus_ink_mirror', {
            factor,
            emitLabel: veiledCount >= 3 ? 'Triple Mirage!' : 'Shell Mirage!',
          });
        } else if (hasScaling(d, 'octopus_kraken_choreography') && veiledCount >= 2) {
          compoundScalingPassive(d, 'octopus_kraken_choreography', { emitLabel: 'Triple Sweep!' });
          d._hooks.autoSet(d, { source: 'scaling_passive:octopus_kraken_choreography' });
        }

        emit(
          d,
          'shell_match',
          veiledCount,
          `×${blindMult.toFixed(2)} (Chain ${nextChain})`,
          veiledSlots.length > 0 ? { slots: veiledSlots } : undefined
        );
        enqueue(d, 'blindShellMatched', undefined, undefined, { veiledCount });
      });
    } else if ((d.passive.platypusBlindChain ?? 0) > 0) {
      if (tuning(d, 'mimic.chainKeepSkip') > 0 && !d.ruleState.__shellChainSavedThisWave?.fired) {
        d.ruleState.__shellChainSavedThisWave = { fired: true };
        postTasks.push(() => {
          emit(d, 'rule', undefined, 'Shell Chain Saved!');
        });
      } else {
        d.passive.platypusBlindChain = 0;
      }
    }
  }

  // ── 5b. Monkey (`third_card_crown` — Third-Card Crown) ──
  // Echo-isolated: manual matches weight 1st & 2nd selected cards at `earlyW` (0.5×)
  // and 3rd selected card at `thirdW` (3.0×; 4.5× with Glass Crown) across damage, Holo shine, and Gold coins.
  if (hasPassive(d, 'third_card_crown') && !inp.auto && inp.matched.length === 3) {
    const [c0, c1, c2] = inp.matched;
    const slot0 = inp.slots[0];
    const slot1 = inp.slots[1];
    const slot2 = inp.slots[2];
    const m = mods(d);
    const bountySnap = d._setCtx?.bounty ?? d.gear.bounty;

    if (d._setCtx) {
      d._setCtx.focalCards = [c2];
      d._setCtx.focalSlot = slot2;
    }

    // Sticky Mischief (`monkey.thirdInstaCrack`): picking a Sticky/Armored card 3rd cracks it instantly
    if (isCardSticky(c2) && tuning(d, 'monkey.thirdInstaCrack') > 0) {
      const s3 = d.board.findIndex(b => b.id === c2.id);
      const snowHoloCrack = Boolean(m.stickyProtectsSnowball);
      if (s3 >= 0) {
        updateCards(d, [s3], c => ({
          ...c,
          health: undefined,
          wasSticky: true,
          ...(c.tar === 1 ? { tar: 2 as const } : {}),
          ...(snowHoloCrack ? { holo: true } : {}),
        }));
      }
    }

    const earlyW = Math.max(0, Math.min(1.5, tuning(d, 'monkey.earlyMult') || 0.50));
    const glassThirdBonus = hasOneHpLock(d) && hasGlassKeystone(d, 'glass.monkey') ? 1.50 : 0;
    const thirdW = Math.max(1, (tuning(d, 'monkey.thirdMult') || 3.00) + glassThirdBonus);

    const cardBase = BASE_RULES.cardBasePoints ?? 2;
    const holoFlat = BASE_RULES.holoCardBonus ?? 4;
    const cardPowerMult = Math.max(0.1, d.fightScaling?.cardPowerMult ?? 1);
    const slotPowerMult = Math.max(0.1, d.fightScaling?.slotPowerMult ?? 1);
    const goldenFinale = hasScaling(d, 'monkey_golden_finale');

    const rawBonusPts = (c: Card) => Math.round((c.bonusPoints ?? 0) * cardPowerMult * 10) / 10;
    const rawSlotPts = (sl: number | undefined) =>
      sl !== undefined && sl >= 0 ? Math.round((d.slotBonus?.[sl] ?? 0) * slotPowerMult * 10) / 10 : 0;

    // Effective card damage value contributed in run.ts (points + slotBonusTotal)
    const fullVal = (c: Card, sl: number | undefined) =>
      cardBase + (c.holo ? holoFlat : 0) + rawBonusPts(c) + rawSlotPts(sl);
    // Unweighted value including Gold coins for Triple Jackpot comparison
    const compareVal = (c: Card, sl: number | undefined) => fullVal(c, sl) + (c.bonusMoney ?? 0);

    const earlyDeltaFor = (c: Card, sl: number | undefined): number => {
      const bp = rawBonusPts(c);
      const baseNoBonus = cardBase + (c.holo ? holoFlat : 0) + rawSlotPts(sl);
      if (goldenFinale) {
        // Golden Finale zeroes 1st & 2nd bonusPoints completely before applying earlyW to remaining card/holo/slot value
        return baseNoBonus * (earlyW - 1) - bp;
      }
      return (baseNoBonus + bp) * (earlyW - 1);
    };

    const earlyDelta = Math.round((earlyDeltaFor(c0, slot0) + earlyDeltaFor(c1, slot1)) * 10) / 10;
    const thirdDelta = Math.round(fullVal(c2, slot2) * (thirdW - 1) * 10) / 10;

    const earlyDisp = Math.round(earlyW * 100) / 100;
    const thirdDisp = Math.round(thirdW * 100) / 100;
    if (earlyDelta !== 0) {
      addFlat(
        `1st & 2nd Card (×${earlyDisp})`,
        earlyDelta,
        goldenFinale ? 'first two cards halved, 0 bonus power' : 'first two cards halved',
        'passive:third_card_crown'
      );
    }
    if (thirdDelta !== 0) {
      addFlat(
        `Third-Card Crown (×${thirdDisp})`,
        thirdDelta,
        '3rd selected card boosted',
        'passive:third_card_crown'
      );
    }

    // Holo multiplier weighting (0.5× on early Holos, 3× on 3rd Holo — clamped >= 1.0 in run.ts)
    const perHoloMult = (BASE_RULES.holoCardMult ?? 0.2) + (d.fightScaling?.holoMultBonus ?? 0) + (m.holoMultBonus ?? 0);
    const earlyHolos = (c0.holo ? 1 : 0) + (c1.holo ? 1 : 0);
    const thirdHolo = c2.holo ? 1 : 0;
    if (earlyHolos > 0) holoMultExtra += earlyHolos * perHoloMult * (earlyW - 1);
    if (thirdHolo > 0) holoMultExtra += thirdHolo * perHoloMult * (thirdW - 1);
    holoMultExtra = Math.round(holoMultExtra * 1000) / 1000;

    // Gold card coin weighting (0.5× floored on 1st/2nd, 3× rounded on 3rd)
    for (const earlyCard of [c0, c1]) {
      const g = earlyCard.bonusMoney ?? 0;
      if (g > 0) bonusCoins += Math.floor(g * earlyW) - g;
    }
    const g3 = c2.bonusMoney ?? 0;
    if (g3 > 0) bonusCoins += Math.round(g3 * thirdW) - g3;

    const thirdHasSlotBonus = slot2 !== undefined && slot2 >= 0 && (d.slotBonus?.[slot2] ?? 0) > 0;
    const thirdIsSpecial = isCardSpecialForMimic(c2, bountySnap) || thirdHasSlotBonus;
    const thirdIsMarkedStickyOrHazard =
      isCardMarked(c2, bountySnap) || isCardStickyOrCracked(c2) || isCardHazard(c2);
    const thirdBeatsBoth = compareVal(c2, slot2) > compareVal(c0, slot0) && compareVal(c2, slot2) > compareVal(c1, slot1);

    // Monkey Scaling Passives
    if (goldenFinale) {
      const thirdIsPowerHoloOrGold =
        (c2.bonusPoints ?? 0) > 0 || Boolean(c2.holo) || (c2.bonusMoney ?? 0) > 0 || thirdHasSlotBonus;
      if (thirdIsPowerHoloOrGold) {
        postTasks.push(() => {
          compoundScalingPassive(d, 'monkey_golden_finale', { emitLabel: 'Golden Finale!' });
        });
      }
    } else if (hasScaling(d, 'monkey_bounty_king')) {
      if (thirdIsMarkedStickyOrHazard) {
        const slotPow = spTune('monkey_bounty_king', 'slotPower', 2);
        postTasks.push(() => {
          if (slotPow > 0 && slot2 !== undefined && slot2 >= 0) {
            empowerSlotsByIndices(d, [slot2], slotPow, { sourceRef: 'scaling_passive:monkey_bounty_king' });
          }
          compoundScalingPassive(d, 'monkey_bounty_king', { emitLabel: 'Showstopper!' });
        });
      } else if ((d.passive.scalingStacks ?? 0) > 0) {
        decayScalingPassive(d, 'monkey_bounty_king', { kind: 'sub', amount: 1 });
      }
    } else if (hasScaling(d, 'monkey_trickster_hoard')) {
      if (!thirdIsSpecial) {
        addMult(
          'Triple Jackpot',
          spTune('monkey_trickster_hoard', 'taxMult', 0.80),
          'ordinary 3rd card',
          'scaling_passive:monkey_trickster_hoard',
          'base'
        );
      }
      if (thirdBeatsBoth) {
        bonusCoins += spTune('monkey_trickster_hoard', 'bonusCoins', 2);
        postTasks.push(() => {
          compoundScalingPassive(d, 'monkey_trickster_hoard', { emitLabel: 'Triple Jackpot!' });
        });
      }
    }

    // Skill-tree exclusive hooks: Crown Spotlight (`monkey.thirdSlotPaint`) & Encore Tail (`monkey.thirdEchoOnce`)
    const thirdSlotPaint = Math.max(0, Math.round(tuning(d, 'monkey.thirdSlotPaint')));
    if (thirdSlotPaint > 0 && slot2 !== undefined && slot2 >= 0 && thirdIsSpecial) {
      postTasks.push(() => {
        empowerSlotsByIndices(d, [slot2], thirdSlotPaint, { sourceRef: 'node:monkey-x-3' });
      });
    }
    if (
      tuning(d, 'monkey.thirdEchoOnce') > 0 &&
      !d.ruleState.__monkeyThirdEchoThisWave?.fired &&
      (Boolean(c2.holo) || thirdIsMarkedStickyOrHazard)
    ) {
      d.ruleState.__monkeyThirdEchoThisWave = { fired: true };
      postTasks.push(() => {
        d._hooks.autoSet(d, { source: 'node:monkey-x-4' });
      });
    }

    if (thirdDelta > 0 && (thirdIsSpecial || thirdBeatsBoth)) {
      postTasks.push(() => {
        emit(
          d,
          'monkey_crown',
          thirdDelta,
          `${thirdDisp}× CROWN!`,
          slot2 !== undefined && slot2 >= 0 ? { slots: [slot2] } : undefined
        );
      });
    }
  }

  // ── 6. Storm Jellyfish (`voltaic_storm`) ──
  if (hasPassive(d, 'voltaic_storm')) {
    const isAllBolt = !inp.graceUsed && inp.sameShape && inp.setShape === 'squiggle';
    const curTier = d.passive.stormTier;
    const monsoonBonusMs = hasScaling(d, 'jellyfish_tempest_conductor') ? (d.passive.scalingAux ?? 0) : 0;
    const durationMs = Math.max(4000, (tuning(d, 'storm.durationMs') || 10000) + monsoonBonusMs);
    const maxTimerMs = Math.max(durationMs, (tuning(d, 'storm.maxTimerMs') || 20000) + monsoonBonusMs);

    if (curTier === 1) {
      const supercell = d.passive.stormAddedAttrs.length === 0;
      const t1Flat = (tuning(d, 'storm.tier1Flat') || 12) + (supercell ? 4 : 0);
      let t1Mult = (tuning(d, 'storm.tier1Mult') || 1.6) + (supercell ? 0.15 : 0);
      if (inp.surgeMult > 1) t1Mult = Math.min(t1Mult, 2.25 / inp.surgeMult);
      addFlat(supercell ? 'Supercell I' : 'Voltaic Storm I', t1Flat, '+1 trait storm active');
      addMult('Voltaic Storm I', t1Mult, 'Storm Tier 1');
    } else if (curTier === 2) {
      const supercell = d.passive.stormAddedAttrs.length < 2;
      const t2Flat = (tuning(d, 'storm.tier2Flat') || 24) + (supercell ? 4 : 0) + (isAllBolt ? 16 : 0);
      let t2Mult = (tuning(d, 'storm.tier2Mult') || 2.1) + (supercell ? 0.15 : 0);
      if (inp.surgeMult > 1) t2Mult = Math.min(t2Mult, 2.25 / inp.surgeMult);
      addFlat(
        isAllBolt ? 'Voltaic Arc!' : supercell ? 'Supercell II' : 'Voltaic Storm II',
        t2Flat,
        isAllBolt ? 'Tier 2 Storm + All-Bolt Arc' : '+2 traits storm active'
      );
      addMult('Voltaic Storm II', t2Mult, 'Storm Tier 2');
    } else if (!inp.auto && !isAllBolt) {
      const calmMult = Math.min(1, Math.max(0.5, tuning(d, 'storm.calmMult') || 0.85));
      addMult('Calm Damper', calmMult, 'outside Voltaic Storm');
      if (hasScaling(d, 'jellyfish_voltaic_conduit')) {
        addMult(
          'Arc Capacitor',
          spTune('jellyfish_voltaic_conduit', 'calmNonBoltTax', 0.85),
          'calm non-Bolt match',
          'scaling_passive:jellyfish_voltaic_conduit',
          'base'
        );
      }
    }

    if (hasScaling(d, 'jellyfish_eye_of_supercell') && !inp.auto && !inp.hinted && curTier >= 1) {
      const factor =
        curTier === 2
          ? spTune('jellyfish_eye_of_supercell', 'tier2Step', 1.24)
          : spTune('jellyfish_eye_of_supercell', 'step', 1.14);
      postTasks.push(() => {
        compoundScalingPassive(d, 'jellyfish_eye_of_supercell', {
          factor,
          emitLabel: curTier === 2 ? 'Supercell!' : 'Storm Surge!',
        });
      });
    }
    if (hasScaling(d, 'jellyfish_voltaic_conduit') && isAllBolt) {
      postTasks.push(() => triggerArcCapacitor(d));
    }

    if (!inp.auto) {
      const holoSatisfies = tuning(d, 'storm.holoSatisfiesHinted') > 0 && inp.matched.some(c => c.holo);
      const satisfies = !inp.hinted || holoSatisfies;

      if (isAllBolt && curTier === 0) {
        postTasks.push(() => {
          injectNextStormTrait(d);
          d.passive.stormTier = 1;
          d.passive.stormMsLeft = durationMs;
          d.passive.stormSatisfied = false;
          d.passive.stormSetsLeft = 2;
          bumpSynergy(d, 'shape_bolt', 1);
          emit(d, 'storm_start', 1, 'STORM T1!');
          enqueue(d, 'stormChanged', undefined, undefined, { stormPhase: 'start' });
        });
      } else if (isAllBolt && curTier === 1) {
        postTasks.push(() => {
          if (!d.passive.stormSatisfied) {
            d.passive.stormSatisfied = true;
            emit(d, 'storm_satisfied', 1, 'Storm Safe!');
            enqueue(d, 'stormChanged', undefined, undefined, { stormPhase: 'satisfied' });
          }
          injectNextStormTrait(d);
          d.passive.stormTier = 2;
          d.passive.stormMsLeft = Math.min(maxTimerMs, d.passive.stormMsLeft + durationMs);
          d.passive.stormSatisfied = false;
          d.passive.stormSetsLeft = 3;
          // Move-limited parity: Tier 2 escalation refunds +1 move (cap 2/wave)
          if (d.movesLeft !== null) {
            const used = d.ruleState.__stormMoveRefunds?.waveFirings ?? 0;
            if (used < 2) {
              d.movesLeft += 1;
              d.ruleState.__stormMoveRefunds = { waveFirings: used + 1 };
            }
          }
          bumpSynergy(d, 'shape_bolt', 1);
          emit(d, 'storm_escalate', 2, 'STORM T2! +10s');
          enqueue(d, 'stormChanged', undefined, undefined, { stormPhase: 'escalate' });
        });
      } else if (isAllBolt && curTier === 2) {
        postTasks.push(() => {
          if (!d.passive.stormSatisfied) {
            d.passive.stormSatisfied = true;
            emit(d, 'storm_satisfied', 2, 'Storm Safe!');
            enqueue(d, 'stormChanged', undefined, undefined, { stormPhase: 'satisfied' });
          }
          d.passive.stormMsLeft = Math.min(maxTimerMs, d.passive.stormMsLeft + durationMs);
          emit(d, 'storm_escalate', 2, 'STORM +10s');
        });
      } else if (curTier >= 1 && satisfies) {
        postTasks.push(() => {
          if (!d.passive.stormSatisfied) {
            d.passive.stormSatisfied = true;
            emit(d, 'storm_satisfied', curTier, 'Storm Safe!');
            enqueue(d, 'stormChanged', undefined, undefined, { stormPhase: 'satisfied' });
          }
        });
      }
    }
  }

  // ── 7. Snap Viper (`coiled_ambush`) ──
  if (hasPassive(d, 'coiled_ambush')) {
    const windowMs = Math.max(1500, tuning(d, 'viper.chainWindowMs') || 3000);
    if (!inp.auto) {
      const step = d.passive.viperFlurryStep;
      const maxCoilBase = Math.max(1.1, tuning(d, 'viper.coilMaxMult') || 1.5);
      const isParryStrike = inp.parryKind === 'parry' || inp.parryKind === 'perfect';
      if (hasScaling(d, 'viper_serpent_parry') && (isParryStrike || (d.parry === null && step === 2))) {
        postTasks.push(() => {
          d.passive.scalingAux = 1; // arm full Coil on next Fang 1
          if (d.passive.viperFlurryStep === 0) d.passive.viperCoilMult = maxCoilBase;
          addShields(d, 1, 'wave');
          compoundScalingPassive(d, 'viper_serpent_parry', { emitLabel: 'Fang Counter!' });
        });
      }

      if (step === 0) {
        let coilUsed = Math.max(1, d.passive.viperCoilMult);
        if (hasScaling(d, 'viper_serpent_parry') && (d.passive.scalingAux ?? 0) > 0) {
          coilUsed = Math.max(coilUsed, maxCoilBase);
          d.passive.scalingAux = 0;
        }
        if (hasScaling(d, 'viper_neurotoxin_fangs')) {
          d.passive.scalingAux = 0; // clear half-speed penalty once Fang 1 lands
        }
        if (hasScaling(d, 'viper_hydra_shedding')) {
          d.passive.scalingAux = 0; // fresh chain Echo tracker
        }
        if (d._setCtx) {
          d._setCtx.viperCoilUsed = coilUsed;
          d._setCtx.viperStep = 1;
        }
        viperCoilUsedThisMatch = coilUsed;
        viperStepThisMatch = 1;
        if (coilUsed > 1.005) {
          addMult('Coiled Ambush', coilUsed, 'patience coil strike');
        }
        d.passive.viperCoilMult = 1;
        d.passive.viperFlurryStep = 1;
        d.passive.viperChainMsLeft = windowMs;
        postTasks.push(() => {
          emit(d, 'viper_strike', 1, 'FANG 1 · 3s!');
          enqueue(d, 'viperStrike', undefined, undefined, { viperStep: 1 });
        });
      } else if (step === 1) {
        let m2 = Math.max(1, tuning(d, 'viper.secondStrikeMult') || 1.15);
        const hydraNoEcho = hasScaling(d, 'viper_hydra_shedding') && (d.passive.scalingAux ?? 0) === 0;
        if (hydraNoEcho) {
          m2 = spTune('viper_hydra_shedding', 'fang2TaxMult', 0.85);
        }
        if (d._setCtx) d._setCtx.viperStep = 2;
        viperStepThisMatch = 2;
        addMult(
          hydraNoEcho ? 'Shedding Skin' : 'Twin Fang',
          m2,
          hydraNoEcho ? 'Fang 2 without an Echo' : '2nd strike inside 3s chain',
          hydraNoEcho ? 'scaling_passive:viper_hydra_shedding' : undefined,
          'base'
        );
        d.passive.viperFlurryStep = 2;
        d.passive.viperChainMsLeft = windowMs;
        postTasks.push(() => {
          emit(d, 'viper_strike', 2, 'TWIN FANG!');
          enqueue(d, 'viperStrike', undefined, undefined, { viperStep: 2 });
        });
      } else if (step === 2) {
        const m3 = Math.max(1.5, tuning(d, 'viper.thirdStrikeMult') || 2.0);
        if (d._setCtx) d._setCtx.viperStep = 3;
        viperStepThisMatch = 3;
        addMult('Triple Deathstrike', m3, '3rd strike inside 3s chain!');
        if (d.movesLeft !== null) {
          const used = d.ruleState.__viperMoveRefunds?.waveFirings ?? 0;
          if (used < 2) {
            d.movesLeft += 1;
            d.ruleState.__viperMoveRefunds = { waveFirings: used + 1 };
          }
        }
        const fourth = tuning(d, 'viper.fourthStrikeMult') || 0;
        if (fourth > 0) {
          d.passive.viperFlurryStep = 3;
          d.passive.viperChainMsLeft = windowMs;
        } else {
          d.passive.viperFlurryStep = 0;
          d.passive.viperChainMsLeft = 0;
          d.passive.viperCoilMult = hasScaling(d, 'viper_serpent_parry') && (d.passive.scalingAux ?? 0) > 0 ? maxCoilBase : 1;
          if (hasScaling(d, 'viper_hydra_shedding')) d.passive.scalingAux = 0;
        }
        postTasks.push(() => {
          if (hasScaling(d, 'viper_neurotoxin_fangs')) {
            compoundScalingPassive(d, 'viper_neurotoxin_fangs', { emitLabel: 'Venomous!' });
          }
          emit(d, 'viper_strike', 3, 'DEATHSTRIKE ×2!');
          enqueue(d, 'viperStrike', undefined, undefined, { viperStep: 3 });
        });
      } else {
        const m4 = Math.max(2.0, tuning(d, 'viper.fourthStrikeMult') || 2.5);
        if (d._setCtx) d._setCtx.viperStep = 4;
        viperStepThisMatch = 4;
        addMult('Apex 4th Fang', m4, '4th strike inside 3s chain!');
        d.passive.viperFlurryStep = 0;
        d.passive.viperChainMsLeft = 0;
        d.passive.viperCoilMult = 1;
        if (hasScaling(d, 'viper_hydra_shedding')) d.passive.scalingAux = 0;
        postTasks.push(() => {
          emit(d, 'viper_strike', 4, 'APEX FANG ×2.5!');
          enqueue(d, 'viperStrike', undefined, undefined, { viperStep: 4 });
        });
      }
    } else if (tuning(d, 'viper.echoSatisfiesChain') > 0 && d.passive.viperFlurryStep === 1) {
      d.passive.viperFlurryStep = 2;
      d.passive.viperChainMsLeft = Math.max(d.passive.viperChainMsLeft, windowMs);
    }
  }

  // ── 8. March Hare (`four_four_pocket`) ──
  if (hasPassive(d, 'four_four_pocket') && !inp.auto) {
    const { minMs, maxMs } = beatPocketFor(d);
    const elapsed = d.passive.hareBeatElapsedMs;
    d.passive.hareBeatElapsedMs = 0;

    const isWaveOpener = d.setsThisWave === 0;
    const isParryOnBeat =
      inp.parryKind === 'perfect' ||
      (inp.parryKind === 'parry' && tuning(d, 'beat.anyParryOnBeat') > 0);
    const isHalfBeat =
      !isWaveOpener && tuning(d, 'beat.halfBeatEnabled') > 0 && elapsed >= 900 && elapsed <= 1300;
    const isMainPocket = elapsed >= minMs && elapsed <= maxMs;
    const isOnBeat = isWaveOpener || isParryOnBeat || isHalfBeat || isMainPocket;

    if (isOnBeat) {
      hareOnBeatThisMatch = true;
      const maxStacks = hareMaxHarmonyOf(d);
      d.passive.hareHarmony = Math.min(maxStacks, d.passive.hareHarmony + (isHalfBeat ? 2 : 1));
      const stacks = d.passive.hareHarmony;
      if (d._setCtx) d._setCtx.harmonyAfter = stacks;
      const flatPer = hasScaling(d, 'hare_double_time_echo') ? 0 : (tuning(d, 'beat.flatPerStack') || 4);
      const multPer = tuning(d, 'beat.multPerStack') || 0.1;
      if (flatPer > 0) {
        addFlat(
          isHalfBeat ? 'Double-Time Beat' : 'On-Beat Harmony',
          stacks * flatPer,
          `${stacks}/${maxStacks} Harmony`
        );
      }
      addMult('4/4 Pocket', 1 + stacks * multPer, `${stacks} Harmony stack${stacks === 1 ? '' : 's'}`);

      if (d.timeLeft === null && stacks >= 4) {
        const codaCount = (d.ruleState.__hareCoda?.matchCount ?? 0) + 1;
        d.ruleState.__hareCoda = { matchCount: codaCount };
        if (codaCount % 4 === 0) addFlat('Peak Coda!', 14, 'every 4th Peak Beat untimed');
      }

      const isSameNumOnBeat = !inp.graceUsed && d._setCtx?.numberMode === 'same';
      postTasks.push(() => {
        if (stacks >= 4) {
          if (hasScaling(d, 'hare_symphonic_crescendo')) {
            compoundScalingPassive(d, 'hare_symphonic_crescendo', { emitLabel: 'Crescendo!' });
          }
          if (tuning(d, 'beat.everyPeakDoubles') > 0) {
            d.doubleNext += 1;
            emit(d, 'double_ready', d.doubleNext);
          } else {
            d.passive.harePeakToggle = !d.passive.harePeakToggle;
            if (d.passive.harePeakToggle) {
              d.doubleNext += 1;
              emit(d, 'double_ready', d.doubleNext);
            }
          }
        }
        if (hasScaling(d, 'hare_double_time_echo') && (d.passive.scalingAux ?? 0) > 0) {
          if (d._rng.next() * 100 < (d.passive.scalingAux ?? 0)) {
            d._hooks.autoSet(d, { source: 'scaling_passive:hare_double_time_echo' });
          }
        }
        if (
          hasScaling(d, 'hare_fermata_overture') &&
          (inp.parryKind === 'perfect' || isSameNumOnBeat) &&
          consumeOncePerSetScaling(d, 'hare_fermata_overture')
        ) {
          d.passive.hareFermataShield = true;
          compoundScalingPassive(d, 'hare_fermata_overture', { emitLabel: 'Fermata!' });
        }
        if (inp.rainbow && tuning(d, 'beat.rainbowFermata') > 0) {
          d.passive.hareFermataShield = true;
        }
        emit(d, 'beat_hit', stacks, `Harmony ${stacks}`);
        enqueue(d, 'onBeat', undefined, undefined, { harmony: stacks });
      });
    } else if (d.passive.hareFermataShield) {
      d.passive.hareFermataShield = false;
      if (d._setCtx) d._setCtx.harmonyAfter = d.passive.hareHarmony;
      postTasks.push(() => {
        emit(d, 'rule', undefined, 'Fermata Saved!');
      });
    } else {
      const offMult = Math.min(1, Math.max(0.5, tuning(d, 'beat.offBeatMult') || 0.75));
      const label = elapsed < minMs ? 'Rushed!' : 'Dragged!';
      addMult(label, offMult, 'outside 4/4 beat pocket');
      d.passive.hareHarmony = 0;
      d.passive.harePeakToggle = false;
      if (hasScaling(d, 'hare_symphonic_crescendo') && (d.passive.scalingStacks ?? 0) > 0) {
        decayScalingPassive(d, 'hare_symphonic_crescendo', { kind: 'sub', amount: 2 });
      }
      if (d._setCtx) d._setCtx.harmonyAfter = 0;
      postTasks.push(() => {
        emit(d, 'beat_miss', undefined, label);
      });
    }
  }

  // ── 9. Additive 1-Max-HP Glass Cannon Keystones (1 per fighter, all 14) ──
  if (hasOneHpLock(d)) {
    enforceOneHpLock(d);

    // 1. Orange Tabby — Razor's Edge (`tabby-glass-1`): ×1.75 match damage; heals hit +12 & stack ×1.15 all fight
    if (hasGlassKeystone(d, 'glass.tabby')) {
      addMult("Razor's Edge", 1.75, '1-Max-HP Glass Cannon', 'node:tabby-glass-1', 'base');
    }

    // 2. Sly Fox — Glass Afterburner (`fox-glass-1`): Combo 2+ hits ×1.8; Hot Streak hits ×2.4
    if (hasGlassKeystone(d, 'glass.fox')) {
      const hotStreakThisMatch = !inp.auto && d.ruleState.__glassHotStreakMatch?.matchCount === d.matches;
      if (hotStreakThisMatch) {
        addMult('Glass Afterburner', 2.4, '1-HP Hot Streak!', 'node:fox-glass-1', 'scaling');
      } else if (d.combo >= 2) {
        addMult('Glass Afterburner', 1.8, '1-HP Combo 2+', 'node:fox-glass-1', 'base');
      }
    }

    // 3. Panda — Paper Fortress (`panda-glass-1`): +45% match damage per Shield held & ×2 Grudge release
    if (hasGlassKeystone(d, 'glass.panda')) {
      const shieldsHeld = totalShields(d);
      if (shieldsHeld > 0) {
        addMult(
          'Paper Fortress',
          Math.round((1 + shieldsHeld * 0.45) * 100) / 100,
          `${shieldsHeld} Shield${shieldsHeld === 1 ? '' : 's'} × +45%`,
          'node:panda-glass-1',
          'scaling'
        );
      }
      if (grudgeBeforeMatch > 0) {
        addMult('Paper Fortress', 2.0, '1-HP Grudge burst!', 'node:panda-glass-1', 'scaling');
      }
    }

    // 4. Emperor Penguin — Brittle Ice (`penguin-glass-1`): Patience matches hit ×2; Rainbow Patience hits ×2.5
    if (hasGlassKeystone(d, 'glass.penguin') && !inp.auto) {
      const sinceReal = d._setCtx?.sinceLastRealMs ?? (d.realElapsedMs - d.lastMatchRealMs);
      if (sinceReal >= patientWindowMs(d)) {
        addMult(
          'Brittle Ice',
          inp.rainbow ? 2.5 : 2.0,
          inp.rainbow ? '1-HP Rainbow Patience!' : '1-HP Patience snipe!',
          'node:penguin-glass-1',
          'scaling'
        );
      }
    }

    // 5. Corgi — Glass Fetch (`corgi-glass-1`): ×1.5 per Power, Gold, or Holo card in match
    if (hasGlassKeystone(d, 'glass.corgi')) {
      const bonusCards = inp.matched.filter(
        c => (c.bonusPoints ?? 0) > 0 || (c.bonusMoney ?? 0) > 0 || Boolean(c.holo)
      ).length;
      if (bonusCards > 0) {
        const factor = Math.round(Math.pow(1.5, bonusCards) * 1000) / 1000;
        addMult(
          'Glass Fetch',
          factor,
          `${bonusCards} bonus card${bonusCards === 1 ? '' : 's'} (×1.5 each)`,
          'node:corgi-glass-1',
          'scaling'
        );
      }
    }

    // 6. Axolotl — Glass Riposte (`axolotl-glass-1`): Echo Matches hit ×2; Parries hit ×2.5 & stack ×1.2 all fight
    if (hasGlassKeystone(d, 'glass.axolotl')) {
      if (inp.auto) {
        addMult('Glass Riposte', 2.0, '1-HP Echo Match!', 'node:axolotl-glass-1', 'scaling');
      }
      if (inp.parryKind === 'parry' || inp.parryKind === 'perfect') {
        addMult('Glass Riposte', 2.5, '1-HP Parry Riposte!', 'node:axolotl-glass-1', 'scaling');
        postTasks.push(() => {
          applyFightMult(d, {
            key: 'glass:axolotl',
            label: 'Glass Riposte',
            sourceRef: 'node:axolotl-glass-1',
            mode: 'multiply',
            amount: 1.2,
            cap: 6.0,
          });
          emit(d, 'power_up', 1, 'Glass Riposte ×1.2!');
        });
      }
    }

    // 7. Cairn Turtle — Fragile Colossus (`turtle-glass-1`): Cairn matches hit ×1.6 (×2.5 shatter) & shatters stack ×1.2
    if (hasGlassKeystone(d, 'glass.turtle')) {
      const hasCairn = inp.matched.some(c => (c.cairnTier ?? 0) > 0);
      if (cairnShatteredThisMatch > 0) {
        const count = cairnShatteredThisMatch;
        addMult('Fragile Colossus', 2.5, '1-HP Cairn shatter!', 'node:turtle-glass-1', 'scaling');
        postTasks.push(() => {
          applyFightMult(d, {
            key: 'glass:turtle',
            label: 'Fragile Colossus',
            sourceRef: 'node:turtle-glass-1',
            mode: 'multiply',
            amount: 1.2,
            times: count,
            cap: 6.0,
          });
          emit(d, 'power_up', count, 'Colossus ×1.2!');
        });
      } else if (hasCairn) {
        addMult('Fragile Colossus', 1.6, '1-HP Cairn match!', 'node:turtle-glass-1', 'base');
      }
    }

    // 8. Cinder Drake — White-Hot Glass (`drake-glass-1`): Embers hit ×1.75; White-Hot Embers hit ×2.75 (+ rule blast 2)
    if (hasGlassKeystone(d, 'glass.drake')) {
      const embers = inp.matched.filter(isCardEmber);
      const hasWhiteHot = embers.some(c => isCardWhiteHotEmber(c, d));
      if (hasWhiteHot) {
        addMult('White-Hot Glass', 2.75, '1-HP White-Hot Ember!', 'node:drake-glass-1', 'scaling');
      } else if (embers.length > 0) {
        addMult('White-Hot Glass', 1.75, '1-HP Ember match!', 'node:drake-glass-1', 'base');
      }
    }

    // 9. Prism Frog — Crystal Prism (`frog-glass-1`): Ladder step 2 hits ×1.6, step 3+ hits ×2.4 & Rainbows +25%
    if (hasGlassKeystone(d, 'glass.frog') && !inp.auto) {
      if (d.passive.prismRung >= 3) {
        addMult('Crystal Prism', 2.4, '1-HP Ladder step 3+!', 'node:frog-glass-1', 'scaling');
      } else if (d.passive.prismRung === 2) {
        addMult('Crystal Prism', 1.6, '1-HP Ladder step 2!', 'node:frog-glass-1', 'scaling');
      }
      if (inp.rainbow) {
        addMult('Crystal Prism', 1.25, '1-HP Rainbow bonus!', 'node:frog-glass-1', 'base');
      }
    }

    // 10. Bandit Raccoon — All-In Heist (`raccoon-glass-1`): Contraband hits ×2.25 & +10% per 10 battle coins
    if (hasGlassKeystone(d, 'glass.raccoon')) {
      if (inp.contraband) {
        addMult('All-In Heist', 2.25, '1-HP Contraband heist!', 'node:raccoon-glass-1', 'scaling');
      }
      const coinTens = Math.floor(Math.max(0, d.coins ?? 0) / 10);
      if (coinTens > 0) {
        const coinFactor = Math.min(2.5, Math.round((1 + coinTens * 0.1) * 100) / 100);
        addMult('All-In Heist', coinFactor, `${d.coins} coins (+10% per 10)`, 'node:raccoon-glass-1', 'scaling');
      }
    }

    // 11. Crafty Platypus — Glass Illusion (`octopus-glass-1`): blind chain steps +60% each (in core); 2+ face-down cards deal ×1.50
    if (hasGlassKeystone(d, 'glass.octopus') && !inp.auto) {
      const veiledCount = inp.matched.filter(c => Boolean(c.veiled)).length;
      if (veiledCount >= 2) {
        addMult('Glass Illusion', 1.5, `1-HP ${veiledCount}-shell sweep!`, 'node:octopus-glass-1', 'scaling');
      }
    }

    // 12. Storm Jellyfish — Glass Lightning (`jellyfish-glass-1`): Storm ×1.85 (×2.6 Tier 2) & All-Bolt +30%
    if (hasGlassKeystone(d, 'glass.jellyfish')) {
      if (d.passive.stormTier >= 2) {
        addMult('Glass Lightning', 2.6, '1-HP Tier 2 Storm!', 'node:jellyfish-glass-1', 'scaling');
      } else if (d.passive.stormTier === 1) {
        addMult('Glass Lightning', 1.85, '1-HP Tier 1 Storm!', 'node:jellyfish-glass-1', 'scaling');
      }
      if (inp.sameShape && inp.setShape === 'squiggle') {
        addMult('Glass Lightning', 1.3, '1-HP All-Bolt surge!', 'node:jellyfish-glass-1', 'base');
      }
    }

    // 13. Snap Viper — Glass Fang (`viper-glass-1`): Full Coil ×1.8, 2nd chain ×1.75, 3rd/4th chain ×2.5
    if (hasGlassKeystone(d, 'glass.viper') && !inp.auto) {
      if (viperStepThisMatch === 1 && viperCoilUsedThisMatch >= 1.48) {
        addMult('Glass Fang', 1.8, '1-HP Full Coil ambush!', 'node:viper-glass-1', 'scaling');
      } else if (viperStepThisMatch === 2) {
        addMult('Glass Fang', 1.75, '1-HP 2nd chain fang!', 'node:viper-glass-1', 'scaling');
      } else if (viperStepThisMatch >= 3) {
        addMult('Glass Fang', 2.5, '1-HP Deathstrike finisher!', 'node:viper-glass-1', 'scaling');
      }
    }

    // 14. March Hare — Glass Metronome (`hare-glass-1`): On-beat +35% per Harmony & ×1.5 at Peak Harmony (4+)
    if (hasGlassKeystone(d, 'glass.hare') && hareOnBeatThisMatch && d.passive.hareHarmony > 0) {
      const stacks = d.passive.hareHarmony;
      addMult(
        'Glass Metronome',
        Math.round((1 + stacks * 0.35) * 100) / 100,
        `${stacks} Harmony × +35%`,
        'node:hare-glass-1',
        'scaling'
      );
      if (stacks >= 4) {
        addMult('Glass Metronome', 1.5, '1-HP Peak Harmony!', 'node:hare-glass-1', 'scaling');
      }
    }

    // 15. Monkey — Glass Crown (`monkey-glass-1`): 3rd card hits 4.5× value (in core); special 3rd card adds ×1.50
    if (hasGlassKeystone(d, 'glass.monkey') && !inp.auto && inp.matched.length === 3) {
      const thirdCard = inp.matched[2];
      const slot2 = inp.slots[2];
      const thirdSpecial =
        isCardSpecialForMimic(thirdCard, d._setCtx?.bounty) ||
        (slot2 !== undefined && slot2 >= 0 && (d.slotBonus?.[slot2] ?? 0) > 0);
      if (thirdSpecial) {
        addMult('Glass Crown', 1.5, '1-HP special 3rd card!', 'node:monkey-glass-1', 'scaling');
      }
    }
  }

  return {
    flat,
    mult,
    holoMultExtra,
    bonusCoins,
    flatItems,
    multItems,
    postRun: () => {
      for (const fn of postTasks) fn();
      enforceOneHpLock(d);
    },
  };
};

// ─── After-Set Passives (original 6) ────────────────────────────────────────

const isPower = (c: Card) => (c.bonusPoints ?? 0) > 0;
const isGold = (c: Card) => (c.bonusMoney ?? 0) > 0;
const isHolo = (c: Card) => !!c.holo;

/** Turn up to `n` selectable non-snare ordinary cards (not in `skip`) into Power, Gold, or Holo cards. Returns the slots that changed. */
const grantBonusCards = (d: Draft, n: number, kind: 'power' | 'gold' | 'holo', skip: Set<string>): number[] => {
  if (n <= 0) return [];
  const has = kind === 'power' ? isPower : kind === 'gold' ? isGold : isHolo;
  const slots = d.board
    .map((c, i) => (touchable(d, i) && isSelectable(c) && !c.snare && !skip.has(c.id) && !has(c) ? i : -1))
    .filter(i => i >= 0);
  const chosen = d._rng.shuffle(slots).slice(0, n);
  const powerBonus = powerCardBonusFor(d);
  const goldBonus =
    BASE_RULES.coinCardValue +
    (hasScaling(d, 'corgi_golden_retriever')
      ? (d.passive.scalingStacks ?? 0) * spTune('corgi_golden_retriever', 'goldAdd', 2)
      : 0);
  updateCards(d, chosen, c =>
    kind === 'power'
      ? { ...c, bonusPoints: (c.bonusPoints ?? 0) + powerBonus }
      : kind === 'gold'
        ? { ...c, bonusMoney: goldBonus }
        : { ...c, holo: true }
  );
  if (kind === 'holo' && chosen.length > 0) syncLiveSynergy(d);
  return chosen;
};

/** Fetch: each kind of bonus card (Power, Gold, Holo) in the Set brings a new one onto the board. */
const fetchBonusCards = (d: Draft, matched: Card[]) => {
  const n = Math.max(0, tuning(d, 'fetch.count'));
  const ids = new Set(matched.map(c => c.id));
  const fetched: number[] = [];
  if (matched.some(isPower)) fetched.push(...grantBonusCards(d, n, 'power', ids));
  if (d.features.has('coins') && matched.some(isGold)) fetched.push(...grantBonusCards(d, n, 'gold', ids));
  if (matched.some(isHolo)) fetched.push(...grantBonusCards(d, n, 'holo', ids));
  if (fetched.length > 0) {
    emit(d, 'fetch', fetched.length, undefined, { slots: fetched });
    if (hasScaling(d, 'corgi_golden_retriever')) {
      const every = spTune('corgi_golden_retriever', 'everyFetched', 3);
      const powerAdd = spTune('corgi_golden_retriever', 'powerAdd', 2);
      d.passive.scalingAux = (d.passive.scalingAux ?? 0) + fetched.length;
      while ((d.passive.scalingAux ?? 0) >= every) {
        d.passive.scalingAux -= every;
        const fs = ensureFightScaling(d);
        fs.cardPowerBonus = (fs.cardPowerBonus ?? 0) + powerAdd;
        compoundScalingPassive(d, 'corgi_golden_retriever', { emitLabel: 'Golden Fetch!' });
      }
    }
  }
};

/** Advance Axolotl's Big Scoop countdown by `steps` (triggers an Echo Set immediately on reaching 0). */
export const advanceBigScoop = (d: Draft, steps: number): boolean => {
  if (!hasPassive(d, 'big_scoop') || steps <= 0) return false;
  d.passive.scoopIn -= steps;
  if (d.passive.scoopIn <= 0) {
    d.passive.scoopIn = Math.max(1, tuning(d, 'scoop.every'));
    if (hasScaling(d, 'axolotl_abyssal_undertow')) {
      d.passive.scalingAux = (d.passive.scalingAux ?? 0) + 1;
      if (d.passive.scalingAux % 2 === 0) {
        const fs = ensureFightScaling(d);
        const step = spTune('axolotl_abyssal_undertow', 'echoMultStep', 0.15);
        const cap = 1 + spTune('axolotl_abyssal_undertow', 'echoMultCap', 1.5);
        fs.echoDamageMult = Math.min(cap, Math.round(((fs.echoDamageMult ?? 1) + step) * 100) / 100);
        compoundScalingPassive(d, 'axolotl_abyssal_undertow', { emitLabel: 'Undertow!' });
      }
    }
    emit(d, 'scoop');
    d._hooks.autoSet(d, { source: 'passive:big_scoop' });
    return true;
  }
  return false;
};

/**
 * After a Set is scored: Deep Freeze on Rainbows, Zoomies (before Fetch!), Fetch, Tidal Counter, and Big Scoop.
 * `auto` Sets (scooped or echoed) don't count toward Zoomies, Tidal Counter, or Big Scoop.
 */
export const afterSetPassives = (d: Draft, matched: Card[], rainbow: boolean, auto: boolean, parried = false) => {
  enforceOneHpLock(d);
  if (rainbow && hasPassive(d, 'deep_freeze')) {
    const extraMs = hasScaling(d, 'penguin_glacial_epoch') ? (d.passive.scalingAux ?? 0) : 0;
    const ms = tuning(d, 'deepFreeze.ms') + extraMs;
    d.frozenMs = Math.max(d.frozenMs, ms);
    d.fightMetrics.freezes += 1;
    bumpSynergy(d, 'time', Math.max(1, Math.round(ms / 1000)));
    emit(d, 'freeze', ms);
  }
  if (hasScaling(d, 'penguin_glacial_epoch')) {
    const newFreezes = d.fightMetrics.freezes > (d.passive.scalingAux2 ?? 0);
    d.passive.scalingAux2 = d.fightMetrics.freezes;
    if ((rainbow || newFreezes) && consumeOncePerSetScaling(d, 'penguin_glacial_epoch')) {
      const addMs = spTune('penguin_glacial_epoch', 'freezeAddMs', 300);
      const maxMs = spTune('penguin_glacial_epoch', 'maxFreezeAddMs', 3000);
      d.passive.scalingAux = Math.min(maxMs, (d.passive.scalingAux ?? 0) + addMs);
      compoundScalingPassive(d, 'penguin_glacial_epoch', { emitLabel: 'Glacial Epoch!' });
    }
  }
  // Safe ordering bugfix: run Zoomies redeal BEFORE Fetch so newly Fetched bonus cards are never wiped
  if (hasPassive(d, 'zoomies') && !auto) {
    const pausedByRetriever = hasScaling(d, 'corgi_golden_retriever') && (d.passive.scalingAux2 ?? 0) > 0;
    if (!pausedByRetriever) {
      d.passive.zoomiesIn -= 1;
      if (d.passive.zoomiesIn <= 0) {
        d.passive.zoomiesIn = Math.max(1, tuning(d, 'zoomies.every'));
        redeal(d);
        grantBonusCards(d, tuning(d, 'zoomies.powerCards'), 'power', new Set());
        const extraZoomPower = hasScaling(d, 'corgi_zoomies_overdrive') ? (d.passive.scalingAux ?? 0) : 0;
        const zoomEmpower = Math.max(0, tuning(d, 'zoomies.empower')) + extraZoomPower;
        if (zoomEmpower > 0) {
          empowerBoard(
            d,
            zoomEmpower,
            extraZoomPower > 0 ? 'scaling_passive:corgi_zoomies_overdrive' : 'passive:zoomies'
          );
        }
        const zoomShield = Math.max(0, tuning(d, 'zoomies.shield'));
        if (zoomShield > 0) addShields(d, zoomShield, 'fight');
        if (hasScaling(d, 'corgi_royal_kennel')) {
          growBoard(d, 1);
          triggerCorgiEstate(d);
        } else if (hasScaling(d, 'corgi_zoomies_overdrive') && consumeOncePerSetScaling(d, 'corgi_zoomies_overdrive')) {
          const add = spTune('corgi_zoomies_overdrive', 'zoomPowerAdd', 3);
          const cap = spTune('corgi_zoomies_overdrive', 'zoomPowerCap', 24);
          d.passive.scalingAux = Math.min(cap, (d.passive.scalingAux ?? 0) + add);
          compoundScalingPassive(d, 'corgi_zoomies_overdrive', { emitLabel: 'Hyper-Zoomies!' });
        }
      }
    }
  }
  if (hasPassive(d, 'fetch')) fetchBonusCards(d, matched);
  if (parried && !auto && hasPassive(d, 'tidal_counter')) {
    d.passive.tidalCounters += 1;
    emit(d, 'tidal_counter', Math.max(0, tuning(d, 'tidalCounter.damage')));
  }
  if (hasPassive(d, 'big_scoop') && !auto) {
    const counterBoost =
      parried && hasPassive(d, 'tidal_counter') ? Math.max(0, tuning(d, 'tidalCounter.scoopAdvance')) : 0;
    advanceBigScoop(d, 1 + counterBoost);
  }
};

// ─── Mistakes & Time ────────────────────────────────────────────────────────

/** The combo, Hot Streak, and Chromatic Ladder break on a mistake. */
export const onMistakePassives = (d: Draft): void => {
  enforceOneHpLock(d);
  const prevCombo = d.combo;
  d.combo = 0;
  d.bonusCombo = 0;
  d.passive.hotStreak = false;
  if (prevCombo >= 2 && hasScaling(d, 'fox_afterburner') && (d.passive.scalingStacks ?? 0) > 0) {
    decayScalingPassive(d, 'fox_afterburner', { kind: 'halve' });
  }
  if (hasScaling(d, 'raccoon_master_forger')) {
    d.shields = 0;
    d.waveShields = 0;
    if ((d.passive.scalingStacks ?? 0) > 0) {
      decayScalingPassive(d, 'raccoon_master_forger', { kind: 'halve' });
    }
  }
  if (hasPassive(d, 'chromatic_ladder')) {
    d.passive.prismRung = 0;
    d.passive.prismPrevDiff = 0;
    d.passive.prismFreeNote = false;
  }
  if (hasPassive(d, 'four_four_pocket')) {
    d.passive.hareHarmony = 0;
    d.passive.harePeakToggle = false;
    d.passive.hareBeatElapsedMs = 0;
  }
  if (hasPassive(d, 'three_shell_finale')) {
    d.passive.platypusBlindChain = 0;
  }
  syncLiveSynergy(d);
};

/**
 * Tick hook for all time-based fighter passives:
 *  - `realMs`: advances even during Deep Freeze / `frozenMs` (Snap Viper Coil ramp!)
 *  - `activeMs`: pauses cleanly during `frozenMs`, modals, and wave intermissions
 *    (Snap Viper 3s Fang Chain, Storm Jellyfish 10s countdown, Cinder Drake Embers,
 *    Mimic Octopus shell flip/X-ray, March Hare Beat Pocket, temporary Ash/Rubble Duds).
 */
export const tickPassives = (d: Draft, activeMs = 0, realMs = activeMs) => {
  if (d.status !== 'playing' || d.caged) return;
  enforceOneHpLock(d);

  // Snap Viper: Coil ramps on realMs while idle (`viperFlurryStep === 0`)
  if (hasPassive(d, 'coiled_ambush')) {
    if (d.passive.viperFlurryStep === 0 && realMs > 0) {
      const chargeMs =
        Math.max(2000, tuning(d, 'viper.coilChargeMs') || 6000) +
        1500 * Math.max(0, d.attributes.length - 3);
      const baseMaxMult = Math.max(1.1, tuning(d, 'viper.coilMaxMult') || 1.5);
      const maxMult = hasScaling(d, 'viper_neurotoxin_fangs')
        ? Math.min(
            spTune('viper_neurotoxin_fangs', 'coilCeilingCap', 3.0),
            baseMaxMult + (d.passive.scalingStacks ?? 0) * spTune('viper_neurotoxin_fangs', 'coilCeilingStep', 0.25)
          )
        : baseMaxMult;
      let speedMult =
        tuning(d, 'viper.windupDoubleCoil') > 0 && d.parry?.phase === 'windup' ? 2 : 1;
      if (hasScaling(d, 'viper_neurotoxin_fangs') && (d.passive.scalingAux ?? 0) > 0) {
        speedMult *= 0.5;
      }
      if (hasScaling(d, 'viper_serpent_parry') && d.parry !== null && d.parry.phase !== 'windup') {
        speedMult *= spTune('viper_serpent_parry', 'coilSlowFactor', 0.7);
      }
      const gain = ((maxMult - 1) / chargeMs) * realMs * speedMult;
      d.passive.viperCoilMult = Math.min(maxMult, Math.round((d.passive.viperCoilMult + gain) * 1000) / 1000);
    } else if (d.passive.viperFlurryStep >= 1 && activeMs > 0) {
      d.passive.viperChainMsLeft = Math.max(0, d.passive.viperChainMsLeft - activeMs);
      if (d.passive.viperChainMsLeft <= 0) {
        const prevStep = d.passive.viperFlurryStep;
        const failedMandatory = prevStep === 1;
        d.passive.viperFlurryStep = 0;
        d.passive.viperChainMsLeft = 0;
        d.passive.viperCoilMult = 1;
        if (prevStep === 2 && hasScaling(d, 'viper_neurotoxin_fangs')) {
          d.passive.scalingAux = 1; // stopping at Fang 2 halves next Coil ramp speed
        }
        if (hasScaling(d, 'viper_hydra_shedding')) {
          d.passive.scalingAux = 0;
        }
        if (failedMandatory) {
          emit(d, 'viper_overextend', 1, 'Overextended! −1♥');
          hurt(d, 1);
        }
      }
    }
  }

  if (activeMs <= 0) return;

  // March Hare: Beat Pocket pendulum advances on activeMs
  if (hasPassive(d, 'four_four_pocket')) {
    d.passive.hareBeatElapsedMs += activeMs;
  }

  // Storm Jellyfish: 10s Storm countdown ticks down on activeMs
  if (hasPassive(d, 'voltaic_storm') && d.passive.stormTier > 0) {
    d.passive.stormMsLeft = Math.max(0, d.passive.stormMsLeft - activeMs);
    if (d.passive.stormMsLeft <= 0) {
      endStorm(d, { backlash: !d.passive.stormSatisfied });
    }
  }

  // Cinder Drake: timed Embers expire into temporary Ash Duds (cap 2, overflow −1♥)
  if (d.board.some(c => c.emberUntil !== undefined && d.elapsedMs >= c.emberUntil)) {
    const expiredSlots = d.board
      .map((c, i) => (touchable(d, i) && c.emberUntil !== undefined && d.elapsedMs >= c.emberUntil ? i : -1))
      .filter(i => i >= 0);
    for (const slot of expiredSlots) {
      scorchCardToTempDud(d, slot, true);
    }
  }

  // Temporary Ash / Rubble Duds auto-clear after ashUntil (6s)
  if (d.board.some(c => c.isDud && c.ashUntil !== undefined && d.elapsedMs >= c.ashUntil)) {
    const clearSlots = d.board
      .map((c, i) => (touchable(d, i) && c.isDud && c.ashUntil !== undefined && d.elapsedMs >= c.ashUntil ? i : -1))
      .filter(i => i >= 0);
    if (clearSlots.length > 0) {
      updateCards(d, clearSlots, c => ({ ...c, isDud: false, ashSetsLeft: undefined, ashUntil: undefined }));
      recycle(d, clearSlots, { skipFoeDrawEffects: true, quiet: true });
    }
  }

  // Mimic Octopus: newly dealt previews flip to `veiled: true`, and X-ray peeks finish cleanly
  if (d.board.some(c => c.veiledFlashUntilMs !== undefined && d.elapsedMs >= c.veiledFlashUntilMs)) {
    let flippedNew = false;
    d.board = d.board.map(c => {
      if (c.veiledFlashUntilMs === undefined || d.elapsedMs < c.veiledFlashUntilMs) return c;
      if (!c.veiled) {
        flippedNew = true;
        return { ...c, veiled: true, veiledFlashUntilMs: undefined };
      }
      return { ...c, veiledFlashUntilMs: undefined };
    });
    if (flippedNew) enforceMimicFaceUpSet(d);
  }
};

// ─── Cross-Engine Event Dispatcher for Late-Term Scaling Passives ────────────

/**
 * Invoked automatically from `run.ts` / `fight.ts` (`notifyScalingPassiveEvent`)
 * for canonical combat events across all 42 selectable Scaling Passives.
 */
export const onScalingEventPassives = (
  d: Draft,
  eventType: ScalingPassiveEventType,
  payload = 1
): void => {
  enforceOneHpLock(d);

  // Orange Tabby 1-HP Glass Cannon (`tabby-glass-1` Razor's Edge): heals/overheals hit +12 & stack ×1.15 all fight
  if ((eventType === 'healed' || eventType === 'overheal') && hasGlassKeystone(d, 'glass.tabby')) {
    const curMatch = d._setCtx?.matchNo ?? d.matches;
    if (d.ruleState.__glassTabbyHeal?.matchCount !== curMatch) {
      d.ruleState.__glassTabbyHeal = { matchCount: curMatch };
      const dealt = dealDamage(d, 12 * foeMultiplier(d));
      if (dealt > 0) emit(d, 'hit', dealt, "Razor's Edge!");
      applyFightMult(d, {
        key: 'glass:tabby',
        label: "Razor's Edge",
        sourceRef: 'node:tabby-glass-1',
        mode: 'multiply',
        amount: 1.15,
        cap: 6.0,
      });
    }
  }

  const sp = d.scalingPassive;
  if (!sp) return;

  switch (sp) {
    case 'tabby_scar_ledger': {
      if (eventType === 'hurt' || eventType === 'shieldBlocked' || eventType === 'overheal') {
        if (consumeOncePerSetScaling(d, sp)) {
          compoundScalingPassive(d, sp, { emitLabel: 'Nine Scars!' });
        }
      }
      return;
    }

    case 'tabby_demolition_fervor': {
      if (eventType === 'cardsDestroyed' && payload > 0) {
        d.passive.scalingAux2 = 1;
        d.passive.scalingAux = (d.passive.scalingAux ?? 0) + payload;
        const every = spTune(sp, 'everyCards', 6);
        const slotPower = spTune(sp, 'slotPower', 2);
        const targetSlots = d._setCtx?.slots?.length ? [...d._setCtx.slots] : [...d.gear.lastSetSlots];
        while ((d.passive.scalingAux ?? 0) >= every) {
          d.passive.scalingAux -= every;
          compoundScalingPassive(d, sp, { emitLabel: 'Catnip Detonator!' });
          if (targetSlots.length > 0) {
            empowerSlotsByIndices(d, targetSlots, slotPower, { sourceRef: `scaling_passive:${sp}` });
          }
        }
      }
      return;
    }

    case 'tabby_cataclysm_purr': {
      if (eventType === 'echoSet' || eventType === 'nineLives') {
        const fs = ensureFightScaling(d);
        const addPct = spTune(sp, 'echoChancePct', 5);
        const capPct = spTune(sp, 'maxEchoChancePct', 40);
        fs.echoChanceBonus = Math.min(capPct, (fs.echoChanceBonus ?? 0) + addPct);
        compoundScalingPassive(d, sp, { emitLabel: 'Apex Predator!' });
      }
      return;
    }

    case 'fox_wildfire_sly': {
      if (eventType === 'cardBurned' && payload > 0) {
        d.passive.scalingAux = (d.passive.scalingAux ?? 0) + payload;
        const every = spTune(sp, 'everyBurned', 5);
        const burnFlat = spTune(sp, 'burnFlat', 2);
        const step = spTune(sp, 'step', 1.16);
        const cap = spTune(sp, 'cap', 8.0);
        while ((d.passive.scalingAux ?? 0) >= every) {
          d.passive.scalingAux -= every;
          const fs = ensureFightScaling(d);
          fs.burnDamageBonus = (fs.burnDamageBonus ?? 0) + burnFlat;
          fs.burnMult = Math.min(cap, Math.round((fs.burnMult ?? 1) * step * 1000) / 1000);
          compoundScalingPassive(d, sp, { emitLabel: 'Wildfire!' });
        }
      }
      return;
    }

    case 'panda_iron_karma': {
      if (eventType === 'shieldBlocked') {
        const targetSlots = d._setCtx?.slots?.length
          ? [...d._setCtx.slots]
          : d.gear.lastSetSlots.length
            ? [...d.gear.lastSetSlots]
            : d.board.slice(0, 3).map((_, i) => i);
        empowerSlotsByIndices(d, targetSlots, spTune(sp, 'slotPower', 3), {
          sourceRef: `scaling_passive:${sp}`,
        });
        compoundScalingPassive(d, sp, { emitLabel: 'Iron Karma!' });
      }
      return;
    }

    case 'panda_seismic_weight': {
      if (eventType === 'healed' || eventType === 'overheal') {
        if (consumeOncePerSetScaling(d, sp)) {
          const atFull = d.hearts !== null && d.maxHearts !== null && d.hearts >= d.maxHearts;
          const factor = atFull ? spTune(sp, 'fullStep', 1.2) : spTune(sp, 'step', 1.1);
          compoundScalingPassive(d, sp, { factor, emitLabel: atFull ? 'Tectonic Full!' : 'Tectonic!' });
        }
      }
      return;
    }

    case 'panda_zen_counterweight': {
      if (eventType === 'graceUsed' || eventType === 'boardWipe') {
        empowerSlotsByIndices(
          d,
          d.board.map((_, i) => i),
          spTune(sp, 'allSlotPower', 2),
          { sourceRef: `scaling_passive:${sp}` }
        );
        compoundScalingPassive(d, sp, { emitLabel: 'Shattered Zen!' });
      }
      return;
    }

    case 'corgi_royal_kennel': {
      if (eventType === 'fieldGrew') {
        triggerCorgiEstate(d);
      }
      return;
    }

    case 'corgi_zoomies_overdrive': {
      if (eventType === 'boardWipe' && consumeOncePerSetScaling(d, sp)) {
        const add = spTune(sp, 'zoomPowerAdd', 3);
        const cap = spTune(sp, 'zoomPowerCap', 24);
        d.passive.scalingAux = Math.min(cap, (d.passive.scalingAux ?? 0) + add);
        compoundScalingPassive(d, sp, { emitLabel: 'Hyper-Zoomies!' });
      }
      return;
    }

    case 'axolotl_abyssal_undertow': {
      if (eventType === 'parry') {
        const stacksDelta = payload >= 2 ? 2 : 1;
        const fs = ensureFightScaling(d);
        const step = spTune(sp, 'echoMultStep', 0.15);
        const cap = 1 + spTune(sp, 'echoMultCap', 1.5);
        fs.echoDamageMult = Math.min(cap, Math.round(((fs.echoDamageMult ?? 1) + step * stacksDelta) * 100) / 100);
        compoundScalingPassive(d, sp, {
          stacksDelta,
          emitLabel: stacksDelta >= 2 ? 'Perfect Undertow!' : 'Undertow!',
        });
      } else if (eventType === 'parrySkipped' && (d.passive.scalingStacks ?? 0) > 0) {
        decayScalingPassive(d, sp, { kind: 'sub', amount: 2 });
      }
      return;
    }

    case 'axolotl_coral_network': {
      if (eventType === 'linkDestroyed' || eventType === 'echoSet') {
        d.passive.scalingAux = (d.passive.scalingAux ?? 0) + 1;
        const every = spTune(sp, 'everyLinksOrEchoes', 2);
        if ((d.passive.scalingAux ?? 0) >= every && consumeOncePerSetScaling(d, sp)) {
          d.passive.scalingAux = 0;
          const fs = ensureFightScaling(d);
          const step = spTune(sp, 'linkMultStep', 0.2);
          const cap = 1 + spTune(sp, 'linkMultCap', 2.0);
          fs.linkDamageMult = Math.min(cap, Math.round(((fs.linkDamageMult ?? 1) + step) * 100) / 100);
          compoundScalingPassive(d, sp, { emitLabel: 'Coral Conduit!' });
        }
      }
      return;
    }

    case 'axolotl_prophetic_tide': {
      if (eventType === 'hintUsed' || eventType === 'graceUsed' || eventType === 'evolutionStart') {
        // USE_HINT occurs between Set k and Set k+1, so key it to Set k+1 to avoid colliding with Set k's Grace/Evo
        const matchKey = eventType === 'hintUsed' ? d.manualMatches + 1 : undefined;
        if (consumeOncePerSetScaling(d, sp, matchKey)) {
          compoundScalingPassive(d, sp, { emitLabel: 'Oracle Surge!' });
          advanceBigScoop(d, spTune(sp, 'scoopAdvance', 2));
        }
      }
      return;
    }

    case 'cairn_avalanche_quarry': {
      if (eventType === 'boardWipe' && (d.passive.scalingAux ?? 0) > 0) {
        d.passive.scalingAux = 0;
        compoundScalingPassive(d, sp, { emitLabel: 'Continental Drift!' });
      }
      return;
    }

    case 'drake_ash_phoenix': {
      if (eventType === 'trapDefused' || eventType === 'boardWipe') {
        triggerAshPhoenix(d);
      }
      return;
    }

    case 'raccoon_black_market_syndicate': {
      if (eventType === 'chestOpened' || eventType === 'pinataBroken') {
        const fs = ensureFightScaling(d);
        const step = spTune(sp, 'markBountyStep', 0.35);
        const cap = 1 + spTune(sp, 'markBountyCap', 2.1);
        fs.markMult = Math.min(cap, Math.round(((fs.markMult ?? 1) + step) * 100) / 100);
        compoundScalingPassive(d, sp, { emitLabel: 'Syndicate Haul!' });
      }
      return;
    }

    case 'jellyfish_voltaic_conduit': {
      if (eventType === 'laserFired' && d.passive.stormTier >= 1) {
        triggerArcCapacitor(d);
      }
      return;
    }

    case 'jellyfish_tempest_conductor': {
      if (eventType === 'evolutionStart' && d.passive.stormTier >= 1) {
        const addMs = spTune(sp, 'stormAddMs', 2000);
        const capMs = spTune(sp, 'stormAddCapMs', 8000);
        d.passive.scalingAux = Math.min(capMs, (d.passive.scalingAux ?? 0) + addMs);
        compoundScalingPassive(d, sp, { emitLabel: 'Monsoon!' });
      }
      return;
    }

    case 'viper_hydra_shedding': {
      if (eventType === 'echoSet' && d.passive.viperFlurryStep >= 1) {
        d.passive.scalingAux = 1;
        extendActiveViperChain(d, spTune(sp, 'chainExtendMs', 1500));
        const targetSlots = d._setCtx?.slots?.length ? [...d._setCtx.slots] : [...d.gear.lastSetSlots];
        if (targetSlots.length > 0) {
          empowerSlotsByIndices(d, targetSlots, spTune(sp, 'slotPower', 3), {
            sourceRef: `scaling_passive:${sp}`,
          });
        }
        compoundScalingPassive(d, sp, { emitLabel: 'Shedding Skin!' });
      }
      return;
    }

    case 'hare_double_time_echo': {
      if (
        (eventType === 'doubleUsed' || (eventType === 'echoSet' && d.passive.hareHarmony > 0)) &&
        consumeOncePerSetScaling(d, sp)
      ) {
        const stepPct = spTune(sp, 'onBeatEchoPctStep', 5);
        const capPct = spTune(sp, 'onBeatEchoPctCap', 40);
        d.passive.scalingAux = Math.min(capPct, (d.passive.scalingAux ?? 0) + stepPct);
        compoundScalingPassive(d, sp, { emitLabel: 'Polyrhythm!' });
      }
      return;
    }

    case 'hare_fermata_overture': {
      if ((eventType === 'evolutionStart' || (eventType === 'parry' && payload >= 2)) && consumeOncePerSetScaling(d, sp)) {
        d.passive.hareFermataShield = true;
        compoundScalingPassive(d, sp, { emitLabel: 'Fermata!' });
      }
      return;
    }

    default:
      return;
  }
};
