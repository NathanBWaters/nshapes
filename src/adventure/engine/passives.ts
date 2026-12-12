/**
 * Fighter passives (original 6 dual-passive fighters + 8 Brotato +/- single-root fighters).
 * Each is a deterministic behaviour hooked into the fight at fixed reducer points;
 * every number comes from `tuning`, so skill nodes reshape them cleanly.
 * The combo counter itself runs for every fighter (it feeds the HUD, Synergy Streaks,
 * and `comboReach` challenges); Sly Fox turns it into damage.
 */
import type { AttributeName, Card, Shape } from '@/types';
import { getAdjacentIndices } from '@/utils/weaponEffects';
import { comboWindowFor } from '../data/passives';
import type { FightLogMathItem, PassiveId, PassiveState, RunState } from '../types';
import { BASE_RULES } from '../data/rules';
import {
  activeLocksOf,
  defaultLockedValue,
  isPermanentlyUnlockedTrait,
  mutateBoardForTrait,
} from './dimensions';
import {
  addShields,
  areaIndices,
  bumpSynergy,
  destroyCards,
  emit,
  empowerBoard,
  enqueue,
  GRID_COLS,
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
  syncLiveSynergy,
  touchable,
  tuning,
  updateCards,
  type Draft,
} from './fight';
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
});

/** Fresh state for the start of a fight (call once the run's sources are known). */
export const initPassives = (d: Draft) => {
  const has = (id: PassiveId) => hasPassive(d, id);
  d.passive = {
    ...restingPassiveState(),
    nineLivesLeft: has('nine_lives') ? Math.max(0, tuning(d, 'nineLives.charges')) : 0,
    zoomiesIn: has('zoomies') ? Math.max(1, tuning(d, 'zoomies.every')) : 0,
    scoopIn: has('big_scoop') ? Math.max(1, tuning(d, 'scoop.every')) : 0,
    stampReady: has('counterfeit_stamp'),
    viperCoilMult: 1,
    hareFermataShield: has('four_four_pocket') && tuning(d, 'beat.waveStartFermata') > 0,
  };
  // Wave-expiring Overshields (Panda Thick Hide per-wave Shield + Tabby Wave-1 Shield)
  // Level 1-2 (`Red Clover`, Hearts intro): gate Orange Tabby's Wave-1 Shield OFF so a mistake
  // genuinely costs a Heart as taught without an unexplained blue Shield chip before Passives/Shields exist.
  const thickHideWave1 = has('thick_hide')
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
};

/** Cleanly restore any wave-scoped passive timers/traits on NEXT_WAVE. */
export const onWaveStartPassives = (d: Draft) => {
  d.waveShields = hasPassive(d, 'thick_hide') ? Math.max(0, tuning(d, 'thickHide.perWave')) : 0;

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
  const prevSteps = comboSteps(d);
  const continued = d.combo > 0 && d.elapsedMs - d.lastMatchAtMs <= comboWindowMs(d);
  d.combo = continued ? d.combo + 1 : 1;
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
    d.combo = 0;
    d.bonusCombo = 0;
    syncLiveSynergy(d);
  }
};

/** Hot Streak: returns the flat base bonus (+10/+16) AND multiplier (×1.35+) for this manual match, and disarms it. */
export const consumeHotStreak = (d: Draft): { mult: number; flat: number } => {
  if (!d.passive.hotStreak) return { mult: 1, flat: 0 };
  d.passive.hotStreak = false;
  const mult = Math.max(1, tuning(d, 'hotStreak.multiplier') || 1.35);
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
    const base = tuning(d, 'scrappy.base');
    const missing = Math.max(0, d.maxHearts - d.hearts);
    const perHeart = tuning(d, 'scrappy.perHeart');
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
    const release = count * tuning(d, 'grudge.damage');
    emit(d, 'grudge_release', release);
    d.passive.grudge = 0;
    if (d._setCtx) d._setCtx.grudgeReleased = count;
    enqueue(d, 'grudgeRelease');
    bonus += release;
    if (release !== 0) {
      items.push({ label: 'Grudge release', amount: release, note: `${count} stored mistake${count === 1 ? '' : 's'}`, scalingTier: 'base' });
    }
  }
  if (hasPassive(d, 'patience') && sinceLastMs >= patientWindowMs(d)) {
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

const cairnMaxCountOf = (d: Draft): number =>
  Math.max(1, Math.round(tuning(d, 'cairn.maxCount') || 2));

/** Cairn Turtle: petrify the board's center-most selectable card. */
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
  const baseBounty = Math.max(4, Math.round(tuning(d, 'cairn.baseBounty') || 14));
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
  const stepBounty = Math.max(0, Math.round(tuning(d, 'cairn.stepBounty') || 16));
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
    bumpSynergy(d, 'sticky', slots.length);
    bumpSynergy(d, 'marks', slots.length);
    emit(d, 'cairn_chisel', amount, undefined, { slots });
    enqueue(d, 'cairnChiseled');
  }
  return chiseledAny || resetErosion;
};

/** Cinder Drake: true when an Ember is currently in its White-Hot window. */
export const isCardWhiteHotEmber = (c: Card, d: Pick<Draft, 'elapsedMs' | 'passives' | 'weapons' | 'weaponEvolutions' | 'growth' | 'board' | 'blankEvolutionRules'>): boolean => {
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

/** Crafty Platypus: Free Peek action (`PEEK_SHELL`) — flips a veiled card face-up cleanly. */
export const peekVeiledShell = (d: Draft, cardId: string): boolean => {
  const idx = d.board.findIndex(c => c.id === cardId && c.veiled);
  if (idx < 0) return false;
  updateCards(d, [idx], c => ({ ...c, veiled: false, veiledFlashUntilMs: undefined }));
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

/** Crafty Platypus: spawn `refillShellCount` (base 1) previewing Shells on newly refilled slots after a manual match. */
export const onRefillPassives = (d: Draft, refilledSlots: readonly number[], scope?: string) => {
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
  mutateBoardForTrait(d, attr, { ensureVariation: true });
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
    const locks = activeLocksOf(d);
    const activeSurgeTrait = d.surge?.active ? (d.surge.surgeTrait ?? 'shading') : null;
    const overrideShading = d.shadingOverrideUntilMs !== undefined && d.elapsedMs < d.shadingOverrideUntilMs;
    const toRemove = added.filter(
      a =>
        !isPermanentlyUnlockedTrait(d, a) &&
        a !== activeSurgeTrait &&
        !(a === 'shading' && overrideShading)
    );
    if (toRemove.length > 0) {
      d.attributes = d.attributes.filter(a => !toRemove.includes(a));
      d.board = d.board.map(c => {
        let next = c;
        for (const attr of toRemove) {
          const lockedVal = defaultLockedValue(attr, locks);
          const curVal = attr === 'background' ? next.background ?? 'white' : next[attr];
          if (curVal !== lockedVal) {
            next = { ...next, [attr]: lockedVal } as Card;
          }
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
    emit(d, 'storm_backlash', 1, 'Lightning Backlash!');
    hurt(d, 1);
  } else {
    d._lastEndedStormTier = prevTier;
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

/** March Hare: trait-scaled `[minMs, maxMs]` Beat Pocket window. */
export const beatPocketFor = (d: Draft): { minMs: number; maxMs: number } =>
  beatPocketForValues(
    tuning(d, 'beat.minMs') || 2200,
    tuning(d, 'beat.maxMs') || 4400,
    d.attributes.length
  );

/** Live March Hare max Harmony cap for both engine `Draft` and HUD `RunState`. */
export const hareMaxHarmonyOf = (state: Draft | RunState): number => {
  const baseMax = '_mods' in state ? tuning(state, 'beat.maxStacks') : passiveTuningOf(state, 'beat.maxStacks');
  return Math.max(1, Math.round(baseMax || 5));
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
  let flat = 0;
  let mult = 1;
  let holoMultExtra = 0;
  let bonusCoins = 0;
  const flatItems: FightLogMathItem[] = [];
  const multItems: FightLogMathItem[] = [];
  const postTasks: (() => void)[] = [];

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
        }
      });
    }
  }

  // ── 1. Cairn Turtle (`living_monument`) ──
  if (hasPassive(d, 'living_monument')) {
    const maxTier = cairnMaxTier(d);
    const maxCount = cairnMaxCountOf(d);
    const baseBounty = Math.max(4, Math.round(tuning(d, 'cairn.baseBounty') || 14));
    const stepBounty = Math.max(0, Math.round(tuning(d, 'cairn.stepBounty') || 16));
    const stepPower = Math.max(0, Math.round(tuning(d, 'cairn.stepPower') || 4));
    const erosionSets = Math.max(1, Math.round(tuning(d, 'cairn.erosionSets') || 2));
    const cairnsInSet = inp.matched.filter(c => (c.cairnTier ?? 0) > 0);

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

      // Fold full stored bounty BEFORE multipliers and mark paid so generic Piñata loop doesn't double-pay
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
        for (const slot of shatterSlots) {
          d._lastTriggerSlot = slot;
          const blastArea = areaIndices(d, { shape: 'around_trigger', cols: 2, rows: 2 });
          const hitCount = destroyCards(d, blastArea, 'explosion');
          if (hitCount > 0) enqueue(d, 'weapon', 'explosion');
          emit(d, 'cairn_shatter', shattered.length, isMonolithCrash ? 'Monolith Crash!' : 'Shatter!', { slots: [slot] });
          enqueue(d, 'cairnShattered');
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
        bumpSynergy(d, 'sticky', 1);
        bumpSynergy(d, 'marks', 1);
        emit(d, 'cairn_chisel', nextTier, `Cairn T${nextTier}`, targetSlot >= 0 ? { slots: [targetSlot] } : undefined);
        enqueue(d, 'cairnChiseled');
      });
    } else if (!inp.auto) {
      // Unanchored manual Set (0 Cairns in Set): ×0.80 tax + petrify center-most matched card if under cap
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

    if (embersInSet.length > 0) {
      const smolderFlat = Math.max(0, tuning(d, 'ember.smolderFlat') || 6);
      const whiteHotFlat = Math.max(0, Math.round(tuning(d, 'ember.whiteHotFlat') || 14));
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
        // Every manual Set kindles 1 orthogonal neighbor (up to passiveCap)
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
      });
    }
  }

  // ── 3. Prism Frog (`chromatic_ladder`) ──
  if (hasPassive(d, 'chromatic_ladder')) {
    if (!inp.auto && !inp.graceUsed && inp.diffCount > 0) {
      const prev = d.passive.prismPrevDiff;
      const diff = inp.diffCount;
      const vaultSkip = tuning(d, 'ladder.vaultSkip') > 0;
      const reverseOctave = tuning(d, 'ladder.reverseOctave') > 0;

      if (prev > 0 && diff > prev) {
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
            const ticks = Math.max(1, Math.round(tuning(d, 'ladder.apexEvoTicks') || 1));
            d._hooks.chargeEvolutions?.(d, ticks);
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
          postTasks.push(() => {
            emit(d, 'ladder_repeat', diff, `Repeat ×${repMult}`);
          });
        }
      } else if (prev > 0 && diff < prev && reverseOctave) {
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
    if (inp.contraband) {
      if (d._setCtx) d._setCtx.contraband = true;
      const baseFlat = tuning(d, 'contraband.flat') || 11;
      const traits = d.attributes.length;
      const traitShift = traits <= 2 ? -5 : traits === 3 ? 0 : traits === 4 ? 3 : 6;
      const contraFlat = Math.max(4, baseFlat + traitShift);
      const contraMult = Math.max(1, tuning(d, 'contraband.mult') || 1.3);
      addFlat('Contraband Match', contraFlat, '1-feature near-miss forged!');
      addMult('Counterfeit Stamp', contraMult, 'Contraband heist');
      postTasks.push(() => {
        bumpSynergy(d, 'graces', 1);
        emit(d, 'contraband', contraFlat, 'CONTRABAND!');
        emit(d, 'grace');
        enqueue(d, 'graceUsed');
        enqueue(d, 'contrabandSet');
      });
    } else if (!inp.auto) {
      const honestTax = tuning(d, 'contraband.honestFlatTax');
      const honestMult = Math.min(1, Math.max(0.5, tuning(d, 'contraband.honestMult') || 0.9));
      if (honestTax !== 0) addFlat('Honest Tax', honestTax, 'legal match toll');
      addMult('Honest Tax', honestMult, 'legal match tax');
      postTasks.push(() => {
        if (!d.passive.stampReady) {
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
      const step = Math.max(0.05, tuning(d, 'mimic.blindChainStep') || 0.30);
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
    const thirdW = Math.max(1, tuning(d, 'monkey.thirdMult') || 3.00);

    const cardBase = BASE_RULES.cardBasePoints ?? 2;
    const holoFlat = BASE_RULES.holoCardBonus ?? 4;
    const cardPowerMult = Math.max(0.1, d.fightScaling?.cardPowerMult ?? 1);
    const slotPowerMult = Math.max(0.1, d.fightScaling?.slotPowerMult ?? 1);

    const rawBonusPts = (c: Card) => Math.round((c.bonusPoints ?? 0) * cardPowerMult * 10) / 10;
    const rawSlotPts = (sl: number | undefined) =>
      sl !== undefined && sl >= 0 ? Math.round((d.slotBonus?.[sl] ?? 0) * slotPowerMult * 10) / 10 : 0;

    // Effective card damage value contributed in run.ts (points + slotBonusTotal)
    const fullVal = (c: Card, sl: number | undefined) =>
      cardBase + (c.holo ? holoFlat : 0) + rawBonusPts(c) + rawSlotPts(sl);
    // Unweighted value including Gold coins for crown callout comparison
    const compareVal = (c: Card, sl: number | undefined) => fullVal(c, sl) + (c.bonusMoney ?? 0);

    const earlyDeltaFor = (c: Card, sl: number | undefined): number => {
      const bp = rawBonusPts(c);
      const baseNoBonus = cardBase + (c.holo ? holoFlat : 0) + rawSlotPts(sl);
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
        'first two cards halved',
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
    const thirdBeatsBoth = compareVal(c2, slot2) > compareVal(c0, slot0) && compareVal(c2, slot2) > compareVal(c1, slot1);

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
    const durationMs = Math.max(4000, tuning(d, 'storm.durationMs') || 7000);
    const maxTimerMs = Math.max(durationMs, tuning(d, 'storm.maxTimerMs') || 14000);

    if (curTier === 1) {
      const supercell = d.passive.stormAddedAttrs.length === 0;
      const t1Flat = Math.max(0, tuning(d, 'storm.tier1Flat')) + (supercell ? 4 : 0);
      const t1Mult = Math.max(1, tuning(d, 'storm.tier1Mult')) + (supercell ? 0.15 : 0);
      if (t1Flat > 0) {
        addFlat(supercell ? 'Supercell I' : 'Voltaic Storm I', t1Flat, '+1 trait storm bonus');
      }
      if (t1Mult > 1.005) {
        addMult(supercell ? 'Supercell I' : 'Voltaic Storm I', t1Mult, 'Storm Tier 1');
      }
    } else if (curTier === 2) {
      const supercell = d.passive.stormAddedAttrs.length < 2;
      const t2Flat = Math.max(0, tuning(d, 'storm.tier2Flat')) + (supercell ? 4 : 0);
      const t2Mult = Math.max(1, tuning(d, 'storm.tier2Mult')) + (supercell ? 0.15 : 0);
      if (t2Flat > 0) {
        addFlat(supercell ? 'Supercell II' : 'Voltaic Storm II', t2Flat, '+2 traits storm bonus');
      }
      if (t2Mult > 1.005) {
        addMult(supercell ? 'Supercell II' : 'Voltaic Storm II', t2Mult, 'Storm Tier 2');
      }
    } else if (!inp.auto && !isAllBolt) {
      const calmMult = Math.min(1, Math.max(0.30, tuning(d, 'storm.calmMult') || 0.45));
      addMult('Calm Damper', calmMult, 'outside Voltaic Storm');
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

      if (step === 0) {
        const coilUsed = Math.max(1, d.passive.viperCoilMult);
        if (d._setCtx) {
          d._setCtx.viperCoilUsed = coilUsed;
          d._setCtx.viperStep = 1;
        }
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
        const m2 = Math.max(1, tuning(d, 'viper.secondStrikeMult') || 1.15);
        if (d._setCtx) d._setCtx.viperStep = 2;
        addMult('Twin Fang', m2, '2nd strike inside 3s chain', undefined, 'base');
        d.passive.viperFlurryStep = 2;
        d.passive.viperChainMsLeft = windowMs;
        postTasks.push(() => {
          emit(d, 'viper_strike', 2, 'TWIN FANG!');
          enqueue(d, 'viperStrike', undefined, undefined, { viperStep: 2 });
        });
      } else if (step === 2) {
        const m3 = Math.max(1.5, tuning(d, 'viper.thirdStrikeMult') || 2.0);
        if (d._setCtx) d._setCtx.viperStep = 3;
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
          d.passive.viperCoilMult = 1;
        }
        postTasks.push(() => {
          emit(d, 'viper_strike', 3, 'DEATHSTRIKE ×2!');
          enqueue(d, 'viperStrike', undefined, undefined, { viperStep: 3 });
        });
      } else {
        const m4 = Math.max(2.0, tuning(d, 'viper.fourthStrikeMult') || 2.5);
        if (d._setCtx) d._setCtx.viperStep = 4;
        addMult('Apex 4th Fang', m4, '4th strike inside 3s chain!');
        d.passive.viperFlurryStep = 0;
        d.passive.viperChainMsLeft = 0;
        d.passive.viperCoilMult = 1;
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
      const maxStacks = hareMaxHarmonyOf(d);
      d.passive.hareHarmony = Math.min(maxStacks, d.passive.hareHarmony + (isHalfBeat ? 2 : 1));
      const stacks = d.passive.hareHarmony;
      if (d._setCtx) d._setCtx.harmonyAfter = stacks;
      const flatPer = tuning(d, 'beat.flatPerStack') || 4;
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

      postTasks.push(() => {
        if (stacks >= 4) {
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
      if (d._setCtx) d._setCtx.harmonyAfter = 0;
      postTasks.push(() => {
        emit(d, 'beat_miss', undefined, label);
      });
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
  const goldBonus = BASE_RULES.coinCardValue;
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
  }
};

/** Advance Axolotl's Big Scoop countdown by `steps` (triggers an Echo Set immediately on reaching 0). */
export const advanceBigScoop = (d: Draft, steps: number): boolean => {
  if (!hasPassive(d, 'big_scoop') || steps <= 0) return false;
  d.passive.scoopIn -= steps;
  if (d.passive.scoopIn <= 0) {
    d.passive.scoopIn = Math.max(1, tuning(d, 'scoop.every'));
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
  if (rainbow && hasPassive(d, 'deep_freeze')) {
    const ms = tuning(d, 'deepFreeze.ms');
    d.frozenMs = Math.max(d.frozenMs, ms);
    d.fightMetrics.freezes += 1;
    bumpSynergy(d, 'time', Math.max(1, Math.round(ms / 1000)));
    emit(d, 'freeze', ms);
  }
  // Safe ordering bugfix: run Zoomies redeal BEFORE Fetch so newly Fetched bonus cards are never wiped
  if (hasPassive(d, 'zoomies') && !auto) {
    d.passive.zoomiesIn -= 1;
    if (d.passive.zoomiesIn <= 0) {
      d.passive.zoomiesIn = Math.max(1, tuning(d, 'zoomies.every'));
      redeal(d);
      grantBonusCards(d, tuning(d, 'zoomies.powerCards'), 'power', new Set());
      const zoomEmpower = Math.max(0, tuning(d, 'zoomies.empower'));
      if (zoomEmpower > 0) {
        empowerBoard(d, zoomEmpower, 'passive:zoomies');
      }
      const zoomShield = Math.max(0, tuning(d, 'zoomies.shield'));
      if (zoomShield > 0) addShields(d, zoomShield, 'fight');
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
  d.combo = 0;
  d.bonusCombo = 0;
  d.passive.hotStreak = false;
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

  // Snap Viper: Coil ramps on realMs while idle (`viperFlurryStep === 0`)
  if (hasPassive(d, 'coiled_ambush')) {
    if (d.passive.viperFlurryStep === 0 && realMs > 0) {
      const chargeMs =
        Math.max(2000, tuning(d, 'viper.coilChargeMs') || 6000) +
        1500 * Math.max(0, d.attributes.length - 3);
      const maxMult = Math.max(1.1, tuning(d, 'viper.coilMaxMult') || 1.5);
      const speedMult =
        tuning(d, 'viper.windupDoubleCoil') > 0 && d.parry?.phase === 'windup' ? 2 : 1;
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
