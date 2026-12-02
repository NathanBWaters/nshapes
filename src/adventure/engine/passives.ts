/**
 * Fighter passives (spec §2). Each is a small hand-coded behaviour hooked into
 * the fight at a fixed point; every number comes from `tuning`, so skill nodes
 * can reshape them. The combo counter itself runs for every fighter (it feeds
 * the HUD, Synergy Streaks, and `comboReach` challenges); Sly Fox turns it into damage.
 */
import { comboWindowFor } from '../data/passives';
import type { Card } from '@/types';
import type { FightLogMathItem, PassiveId, PassiveState } from '../types';
import { BASE_RULES } from '../data/rules';
import {
  addShields, bumpSynergy, emit, empowerBoard, enqueue, hasPassive, mods, powerCardBonusFor,
  redeal, syncLiveSynergy, touchable, tuning, updateCards, type Draft,
} from './fight';
import { isSelectable } from './sets';

export const restingPassiveState = (): PassiveState => ({
  nineLivesLeft: 0,
  hotStreak: false,
  grudge: 0,
  zoomiesIn: 0,
  scoopIn: 0,
  tidalCounters: 0,
});

/** Fresh state for the start of a fight (call once the run's sources are known). */
export const initPassives = (d: Draft) => {
  const has = (id: PassiveId) => hasPassive(d, id);
  d.passive = {
    ...restingPassiveState(),
    nineLivesLeft: has('nine_lives') ? Math.max(0, tuning(d, 'nineLives.charges')) : 0,
    zoomiesIn: has('zoomies') ? Math.max(1, tuning(d, 'zoomies.every')) : 0,
    scoopIn: has('big_scoop') ? Math.max(1, tuning(d, 'scoop.every')) : 0,
  };
  // Wave-expiring Overshields (Panda Thick Hide per-wave Shield + Tabby Wave-1 Shield)
  const waveShields =
    (has('thick_hide') ? Math.max(0, tuning(d, 'thickHide.perWave')) : 0) +
    (has('nine_lives') ? Math.max(0, tuning(d, 'nineLives.waveShield')) : 0);
  d.waveShields = waveShields;
};

export const onWaveStartPassives = (d: Draft) => {
  d.waveShields = hasPassive(d, 'thick_hide') ? Math.max(0, tuning(d, 'thickHide.perWave')) : 0;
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

export const comboWindowMs = (d: Draft) => comboWindowFor(tuning(d, 'combo.windowMs'), d.attributes.length);

/** A Set extends the chain if it lands inside the window, else starts a new one. */
export const advanceCombo = (d: Draft) => {
  const prevSteps = comboSteps(d);
  d.combo = d.combo > 0 && d.elapsedMs - d.lastMatchAtMs <= comboWindowMs(d) ? d.combo + 1 : 1;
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

/** Hot Streak: returns the flat base bonus (+10/+16) AND multiplier (×1.35) for this manual Set, and disarms it. */
export const consumeHotStreak = (d: Draft): { mult: number; flat: number } => {
  if (!d.passive.hotStreak) return { mult: 1, flat: 0 };
  d.passive.hotStreak = false;
  return {
    mult: Math.max(1, tuning(d, 'hotStreak.multiplier') || 1.35),
    flat: Math.max(0, tuning(d, 'hotStreak.damage') || 0),
  };
};

// ─── Set scoring ────────────────────────────────────────────────────────────

export const BASE_PATIENCE_MS = 5000;
export const MIN_PATIENCE_MS = 2500;

/**
 * Unified Patience / Slow-Set window (5000ms base, shortened by Penguin skills, floor 2500ms).
 * Shared across `C.patient`, `timeSinceLastSetAtLeast`, `patient_sets`, and `fightMetrics.patientSets`.
 */
export const patientWindowMs = (d: Draft): number => {
  const pt = mods(d).passiveTuning;
  const directDelta = pt?.['patience.windowMs'] ?? 0;
  const legacyPerTraitDelta = pt?.['patience.msPerTrait'] ?? 0;
  return Math.max(MIN_PATIENCE_MS, BASE_PATIENCE_MS + directDelta + legacyPerTraitDelta * d.attributes.length);
};

/** Alias retained for callers importing `patienceMs`. */
export const patienceMs = patientWindowMs;

/** Flat damage the passives add to the Set being scored (Scrappy, Combo, Grudge, Patience). */
export const passiveSetDamageBreakdown = (d: Draft, sinceLastMs: number): { bonus: number; items: FightLogMathItem[] } => {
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
      items.push({ label: 'Scrappy', amount: add, note });
    }
  }
  if (hasPassive(d, 'combo')) {
    const steps = Math.min(comboSteps(d), tuning(d, 'combo.max'));
    const perStep = tuning(d, 'combo.perStep');
    const add = steps * perStep;
    if (add !== 0) {
      bonus += add;
      items.push({ label: 'Combo', amount: add, note: `${steps}-Set speed streak` });
    }
  } else if ((d.bonusCombo ?? 0) > 0) {
    const steps = Math.min(d.bonusCombo!, tuning(d, 'combo.max'));
    if (steps > 0) {
      bonus += steps;
      items.push({ label: 'Combo', amount: steps, note: `${steps} bonus Combo step${steps === 1 ? '' : 's'}` });
    }
  }
  if (hasPassive(d, 'grudge') && d.passive.grudge > 0) {
    const count = d.passive.grudge;
    const release = count * tuning(d, 'grudge.damage');
    emit(d, 'grudge_release', release);
    d.passive.grudge = 0;
    if (d._setCtx) d._setCtx.grudgeReleased = count;
    enqueue(d, 'grudgeRelease');
    bonus += release;
    if (release !== 0) {
      items.push({ label: 'Grudge release', amount: release, note: `${count} stored mistake${count === 1 ? '' : 's'}` });
    }
  }
  if (hasPassive(d, 'patience') && sinceLastMs >= patientWindowMs(d)) {
    const p = tuning(d, 'patience.damage');
    emit(d, 'patience', p);
    bonus += p;
    if (p !== 0) {
      items.push({ label: 'Patience', amount: p, note: 'slow careful Set bonus' });
    }
  }
  return { bonus, items };
};

export const passiveSetDamage = (d: Draft, sinceLastMs: number): number => passiveSetDamageBreakdown(d, sinceLastMs).bonus;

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
  updateCards(d, chosen, c =>
    kind === 'power'
      ? { ...c, bonusPoints: (c.bonusPoints ?? 0) + powerBonus }
      : kind === 'gold'
        ? { ...c, bonusMoney: BASE_RULES.coinCardValue }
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
  if (fetched.length > 0) emit(d, 'fetch', fetched.length, undefined, { slots: fetched });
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
      if (zoomEmpower > 0) empowerBoard(d, zoomEmpower);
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
    const counterBoost = parried && hasPassive(d, 'tidal_counter')
      ? Math.max(0, tuning(d, 'tidalCounter.scoopAdvance'))
      : 0;
    advanceBigScoop(d, 1 + counterBoost);
  }
};

// ─── Mistakes & time ────────────────────────────────────────────────────────

/** The combo and Hot Streak break on a mistake. Shield & Grudge handling run canonically via Overshield / `hurt`. */
export const onMistakePassives = (d: Draft): void => {
  d.combo = 0;
  d.bonusCombo = 0;
  d.passive.hotStreak = false;
  syncLiveSynergy(d);
};

/** Tick hook for time-based fighter passives (currently all fighter passives are action/event-driven). */
export const tickPassives = (_d: Draft) => {
  // No-op: auto-hint Keen Eye removed; Tidal Counter resolves on Parry timing & events.
};
